import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type Unsubscribe,
} from 'firebase/firestore'

import {
  BREW_STEPS,
  appendStepCompletion,
  applyBatchMeasurement,
  applyFinalizationToReservations,
  batchCreateInputSchema,
  batchMeasurementInputSchema,
  findCurrentBrewStep,
  parseBatchDoc,
  toBatchDoc,
  type Batch,
  type BatchCreateInput,
  type BatchFinalizeInput,
  type BatchMeasurementInput,
  type BrewStepId,
} from '@/domain/batch'
import {
  applyInventoryDelta,
  buildInventoryDelta,
  parseInventoryItemDoc,
  toInventoryTransactionDoc,
} from '@/domain/inventory'
import { db } from '@/lib/firebase'
import { logError } from '@/lib/logger'

const BATCHES_COLLECTION = 'batches'
const INVENTORY_ITEMS_COLLECTION = 'inventoryItems'
const INVENTORY_TRANSACTIONS_COLLECTION = 'inventoryTransactions'

function requireDb() {
  if (!db) {
    throw new Error('Firestore is not configured. Check environment variables.')
  }

  return db
}

function formatBatchNote(recipeName: string, batchNumber: number, action: string): string {
  return `${action}: ${recipeName} #${batchNumber}`.slice(0, 140)
}

export function watchBatches(
  ownerId: string,
  onChange: (batches: Batch[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  const batchesQuery = query(collection(firestore, BATCHES_COLLECTION), where('ownerId', '==', ownerId))

  return onSnapshot(
    batchesQuery,
    (snapshot) => {
      const batches = snapshot.docs
        .map((snapshotDoc) => {
          try {
            return parseBatchDoc(snapshotDoc.id, snapshotDoc.data())
          } catch (error) {
            logError(error, {
              feature: 'batches-parse',
              details: { batchId: snapshotDoc.id },
            })

            return null
          }
        })
        .filter((batch): batch is Batch => batch !== null)
        .sort((a, b) => {
          const aTime = a.startedAt?.getTime() ?? 0
          const bTime = b.startedAt?.getTime() ?? 0
          return bTime - aTime
        })

      onChange(batches)
    },
    (error) => {
      onError(error)
    },
  )
}

export async function createBatch(ownerId: string, input: BatchCreateInput): Promise<string> {
  const firestore = requireDb()
  const parsedInput = batchCreateInputSchema.parse(input)

  return runTransaction(firestore, async (transaction) => {
    const batchRef = doc(collection(firestore, BATCHES_COLLECTION))

    if (parsedInput.reserveInventoryOnStart) {
      for (const reservation of parsedInput.reservations) {
        const itemRef = doc(firestore, INVENTORY_ITEMS_COLLECTION, reservation.inventoryItemId)
        const itemSnapshot = await transaction.get(itemRef)

        if (!itemSnapshot.exists()) {
          throw new Error(`Inventory item for ${reservation.ingredientName} was not found.`)
        }

        const item = parseInventoryItemDoc(itemSnapshot.id, itemSnapshot.data())

        if (item.ownerId !== ownerId) {
          throw new Error('You are not allowed to reserve this inventory item.')
        }

        const delta = buildInventoryDelta(
          {
            onHand: item.onHand,
            reserved: item.reserved,
          },
          'reserve',
          reservation.reservedQuantity,
        )

        const nextState = applyInventoryDelta(
          {
            onHand: item.onHand,
            reserved: item.reserved,
          },
          delta,
        )

        transaction.update(itemRef, {
          onHand: nextState.onHand,
          reserved: nextState.reserved,
          updatedAt: serverTimestamp(),
        })

        const transactionRef = doc(collection(firestore, INVENTORY_TRANSACTIONS_COLLECTION))

        transaction.set(transactionRef, {
          ...toInventoryTransactionDoc(
            ownerId,
            item,
            {
              itemId: item.id,
              type: 'reserve',
              quantity: reservation.reservedQuantity,
              note: formatBatchNote(parsedInput.recipeName, parsedInput.batchNumber, 'Reserve'),
            },
            delta,
          ),
          createdAt: serverTimestamp(),
        })
      }
    }

    transaction.set(batchRef, {
      ...toBatchDoc(ownerId, parsedInput),
      startedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })

    return batchRef.id
  })
}

export async function advanceBatchStep(ownerId: string, batchId: string, stepId: BrewStepId, note?: string): Promise<void> {
  const firestore = requireDb()

  return runTransaction(firestore, async (transaction) => {
    const batchRef = doc(firestore, BATCHES_COLLECTION, batchId)
    const batchSnapshot = await transaction.get(batchRef)

    if (!batchSnapshot.exists()) {
      throw new Error('Batch was not found.')
    }

    const batch = parseBatchDoc(batchSnapshot.id, batchSnapshot.data())

    if (batch.ownerId !== ownerId) {
      throw new Error('You are not allowed to modify this batch.')
    }

    if (batch.status !== 'active') {
      throw new Error('Only active batches can be updated.')
    }

    const currentStepId = findCurrentBrewStep(batch)

    if (currentStepId !== stepId && !batch.completedStepIds.includes(stepId)) {
      throw new Error('Only the active brew step can be completed.')
    }

    const nextSteps = appendStepCompletion(batch.currentStepIndex, batch.completedStepIds, stepId)

    transaction.update(batchRef, {
      currentStepIndex: nextSteps.currentStepIndex,
      completedStepIds: nextSteps.completedStepIds,
      stepLogs: [
        ...batch.stepLogs,
        {
          stepId,
          completedAt: new Date(),
          note: typeof note === 'string' ? note.trim().slice(0, 240) : null,
        },
      ],
      updatedAt: serverTimestamp(),
    })
  })
}

export async function logBatchMeasurement(ownerId: string, batchId: string, input: BatchMeasurementInput): Promise<void> {
  const firestore = requireDb()
  const parsedInput = batchMeasurementInputSchema.parse(input)

  return runTransaction(firestore, async (transaction) => {
    const batchRef = doc(firestore, BATCHES_COLLECTION, batchId)
    const batchSnapshot = await transaction.get(batchRef)

    if (!batchSnapshot.exists()) {
      throw new Error('Batch was not found.')
    }

    const batch = parseBatchDoc(batchSnapshot.id, batchSnapshot.data())

    if (batch.ownerId !== ownerId) {
      throw new Error('You are not allowed to modify this batch.')
    }

    if (batch.status !== 'active') {
      throw new Error('Only active batches can be updated.')
    }

    const measurementId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `measurement-${Date.now()}-${Math.round(Math.random() * 1_000_000)}`

    const recordedAt = new Date()

    const nextActual = applyBatchMeasurement(batch.actual, parsedInput, batch.expected.theoreticalGravityPoints)

    transaction.update(batchRef, {
      actual: nextActual,
      measurements: [
        ...batch.measurements,
        {
          id: measurementId,
          target: parsedInput.target,
          value: parsedInput.value,
          unit: parsedInput.unit,
          stepId: parsedInput.stepId,
          recordedAt,
        },
      ],
      updatedAt: serverTimestamp(),
    })
  })
}

export async function finalizeBatch(ownerId: string, batchId: string, input: BatchFinalizeInput): Promise<void> {
  const firestore = requireDb()

  return runTransaction(firestore, async (transaction) => {
    const batchRef = doc(firestore, BATCHES_COLLECTION, batchId)
    const batchSnapshot = await transaction.get(batchRef)

    if (!batchSnapshot.exists()) {
      throw new Error('Batch was not found.')
    }

    const batch = parseBatchDoc(batchSnapshot.id, batchSnapshot.data())

    if (batch.ownerId !== ownerId) {
      throw new Error('You are not allowed to modify this batch.')
    }

    if (batch.status !== 'active') {
      throw new Error('This batch has already been finalized.')
    }

    const finalizedReservations = applyFinalizationToReservations(batch.reservations, input)

    const itemStateById = new Map<
      string,
      {
        item: ReturnType<typeof parseInventoryItemDoc>
        onHand: number
        reserved: number
      }
    >()

    for (const reservation of finalizedReservations) {
      if (reservation.reservedQuantity <= 0) {
        continue
      }

      let state = itemStateById.get(reservation.inventoryItemId)

      if (!state) {
        const itemRef = doc(firestore, INVENTORY_ITEMS_COLLECTION, reservation.inventoryItemId)
        const itemSnapshot = await transaction.get(itemRef)

        if (!itemSnapshot.exists()) {
          throw new Error(`Inventory item for ${reservation.ingredientName} was not found.`)
        }

        const item = parseInventoryItemDoc(itemSnapshot.id, itemSnapshot.data())

        if (item.ownerId !== ownerId) {
          throw new Error('You are not allowed to finalize this inventory item.')
        }

        state = {
          item,
          onHand: item.onHand,
          reserved: item.reserved,
        }

        itemStateById.set(reservation.inventoryItemId, state)
      }

      if (reservation.consumedQuantity > 0) {
        const consumeDelta = buildInventoryDelta(
          {
            onHand: state.onHand,
            reserved: state.reserved,
          },
          'consume',
          reservation.consumedQuantity,
        )

        const consumedState = applyInventoryDelta(
          {
            onHand: state.onHand,
            reserved: state.reserved,
          },
          consumeDelta,
        )

        state.onHand = consumedState.onHand
        state.reserved = consumedState.reserved

        const consumeTransactionRef = doc(collection(firestore, INVENTORY_TRANSACTIONS_COLLECTION))
        transaction.set(consumeTransactionRef, {
          ...toInventoryTransactionDoc(
            ownerId,
            state.item,
            {
              itemId: state.item.id,
              type: 'consume',
              quantity: reservation.consumedQuantity,
              note: formatBatchNote(batch.recipeName, batch.batchNumber, 'Consume'),
            },
            consumeDelta,
          ),
          createdAt: serverTimestamp(),
        })
      }

      if (reservation.returnedQuantity > 0) {
        const returnDelta = buildInventoryDelta(
          {
            onHand: state.onHand,
            reserved: state.reserved,
          },
          'return',
          reservation.returnedQuantity,
        )

        const returnedState = applyInventoryDelta(
          {
            onHand: state.onHand,
            reserved: state.reserved,
          },
          returnDelta,
        )

        state.onHand = returnedState.onHand
        state.reserved = returnedState.reserved

        const returnTransactionRef = doc(collection(firestore, INVENTORY_TRANSACTIONS_COLLECTION))
        transaction.set(returnTransactionRef, {
          ...toInventoryTransactionDoc(
            ownerId,
            state.item,
            {
              itemId: state.item.id,
              type: 'return',
              quantity: reservation.returnedQuantity,
              note: formatBatchNote(batch.recipeName, batch.batchNumber, 'Return'),
            },
            returnDelta,
          ),
          createdAt: serverTimestamp(),
        })
      }
    }

    for (const [itemId, state] of itemStateById.entries()) {
      const itemRef = doc(firestore, INVENTORY_ITEMS_COLLECTION, itemId)

      transaction.update(itemRef, {
        onHand: state.onHand,
        reserved: state.reserved,
        updatedAt: serverTimestamp(),
      })
    }

    transaction.update(batchRef, {
      status: 'finalized',
      reservations: finalizedReservations,
      currentStepIndex: BREW_STEPS.length - 1,
      completedStepIds: BREW_STEPS.map((step) => step.id),
      finalizedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  })
}
