import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type Unsubscribe,
} from 'firebase/firestore'
import { z } from 'zod'

import {
  parseYeastJarDoc,
  toYeastJarDoc,
  yeastJarCreateInputSchema,
  yeastJarMarkUsedInputSchema,
  yeastJarReserveInputSchema,
  type YeastJar,
  type YeastJarCreateInput,
  type YeastJarMarkUsedInput,
  type YeastJarReserveInput,
} from '@/domain/yeast-bank'
import { db } from '@/lib/firebase'
import { logError } from '@/lib/logger'

const YEAST_JARS_COLLECTION = 'yeastJars'
const YEAST_BATCH_RESERVATIONS_COLLECTION = 'yeastBatchReservations'

const yeastBatchReservationDocSchema = z.object({
  ownerId: z.string().min(1),
  batchId: z.string().min(1),
  batchName: z.string().min(1),
  jarId: z.string().min(1),
})

function requireDb() {
  if (!db) {
    throw new Error('Firestore is not configured. Check environment variables.')
  }

  return db
}

function normalizeNullableText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value.trim()
  return normalized.length > 0 ? normalized : null
}

export function watchYeastJars(
  ownerId: string,
  onChange: (jars: YeastJar[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  const jarsQuery = query(collection(firestore, YEAST_JARS_COLLECTION), where('ownerId', '==', ownerId))

  return onSnapshot(
    jarsQuery,
    (snapshot) => {
      const statusRank: Record<YeastJar['status'], number> = {
        available: 0,
        reserved: 1,
        used: 2,
      }

      const jars = snapshot.docs
        .map((snapshotDoc) => {
          try {
            return parseYeastJarDoc(snapshotDoc.id, snapshotDoc.data())
          } catch (error) {
            logError(error, {
              feature: 'yeast-jars-parse',
              details: { jarId: snapshotDoc.id },
            })

            return null
          }
        })
        .filter((jar): jar is YeastJar => jar !== null)
        .sort((a, b) => {
          if (a.status !== b.status) {
            return statusRank[a.status] - statusRank[b.status]
          }

          const aUpdated = a.updatedAt?.getTime() ?? 0
          const bUpdated = b.updatedAt?.getTime() ?? 0

          if (aUpdated !== bUpdated) {
            return bUpdated - aUpdated
          }

          return a.label.localeCompare(b.label)
        })

      onChange(jars)
    },
    (error) => {
      onError(error)
    },
  )
}

export async function createYeastJar(ownerId: string, input: YeastJarCreateInput): Promise<string> {
  const firestore = requireDb()
  const parsedInput = yeastJarCreateInputSchema.parse(input)

  const reference = await addDoc(collection(firestore, YEAST_JARS_COLLECTION), {
    ...toYeastJarDoc(ownerId, parsedInput),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return reference.id
}

export async function reserveYeastJarForBatch(ownerId: string, input: YeastJarReserveInput): Promise<void> {
  const firestore = requireDb()
  const parsedInput = yeastJarReserveInputSchema.parse(input)

  return runTransaction(firestore, async (transaction) => {
    const jarRef = doc(firestore, YEAST_JARS_COLLECTION, parsedInput.jarId)
    const batchReservationRef = doc(firestore, YEAST_BATCH_RESERVATIONS_COLLECTION, parsedInput.batchId)

    const [jarSnapshot, batchReservationSnapshot] = await Promise.all([
      transaction.get(jarRef),
      transaction.get(batchReservationRef),
    ])

    if (!jarSnapshot.exists()) {
      throw new Error('Yeast jar was not found.')
    }

    const jar = parseYeastJarDoc(jarSnapshot.id, jarSnapshot.data())

    if (jar.ownerId !== ownerId) {
      throw new Error('You are not allowed to reserve this yeast jar.')
    }

    if (jar.status === 'used') {
      throw new Error('This yeast jar is already marked as used.')
    }

    if (jar.status === 'reserved' && jar.reservedBatchId !== parsedInput.batchId) {
      throw new Error('This yeast jar is already reserved to another batch.')
    }

    if (batchReservationSnapshot.exists()) {
      const reservation = yeastBatchReservationDocSchema.parse(batchReservationSnapshot.data())

      if (reservation.ownerId !== ownerId) {
        throw new Error('You are not allowed to reserve yeast for this batch.')
      }

      if (reservation.jarId !== parsedInput.jarId) {
        throw new Error('This batch already has a reserved yeast jar.')
      }

      transaction.update(batchReservationRef, {
        batchName: parsedInput.batchName,
        updatedAt: serverTimestamp(),
      })
    } else {
      transaction.set(batchReservationRef, {
        ownerId,
        batchId: parsedInput.batchId,
        batchName: parsedInput.batchName,
        jarId: parsedInput.jarId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    }

    transaction.update(jarRef, {
      status: 'reserved',
      reservedBatchId: parsedInput.batchId,
      reservedBatchName: parsedInput.batchName,
      reservedAt: serverTimestamp(),
      usedBatchId: null,
      usedBatchName: null,
      usedAt: null,
      updatedAt: serverTimestamp(),
    })
  })
}

export async function releaseYeastJarReservation(ownerId: string, jarId: string): Promise<void> {
  const firestore = requireDb()

  return runTransaction(firestore, async (transaction) => {
    const jarRef = doc(firestore, YEAST_JARS_COLLECTION, jarId)
    const jarSnapshot = await transaction.get(jarRef)

    if (!jarSnapshot.exists()) {
      throw new Error('Yeast jar was not found.')
    }

    const jar = parseYeastJarDoc(jarSnapshot.id, jarSnapshot.data())

    if (jar.ownerId !== ownerId) {
      throw new Error('You are not allowed to change this yeast jar.')
    }

    if (jar.status !== 'reserved') {
      throw new Error('Only reserved yeast jars can be released.')
    }

    if (jar.reservedBatchId) {
      const batchReservationRef = doc(firestore, YEAST_BATCH_RESERVATIONS_COLLECTION, jar.reservedBatchId)
      const batchReservationSnapshot = await transaction.get(batchReservationRef)

      if (batchReservationSnapshot.exists()) {
        const reservation = yeastBatchReservationDocSchema.parse(batchReservationSnapshot.data())

        if (reservation.ownerId !== ownerId) {
          throw new Error('You are not allowed to modify this yeast reservation.')
        }

        if (reservation.jarId === jar.id) {
          transaction.delete(batchReservationRef)
        }
      }
    }

    transaction.update(jarRef, {
      status: 'available',
      reservedBatchId: null,
      reservedBatchName: null,
      reservedAt: null,
      updatedAt: serverTimestamp(),
    })
  })
}

export async function markYeastJarUsed(ownerId: string, input: YeastJarMarkUsedInput): Promise<void> {
  const firestore = requireDb()
  const parsedInput = yeastJarMarkUsedInputSchema.parse(input)

  return runTransaction(firestore, async (transaction) => {
    const jarRef = doc(firestore, YEAST_JARS_COLLECTION, parsedInput.jarId)
    const jarSnapshot = await transaction.get(jarRef)

    if (!jarSnapshot.exists()) {
      throw new Error('Yeast jar was not found.')
    }

    const jar = parseYeastJarDoc(jarSnapshot.id, jarSnapshot.data())

    if (jar.ownerId !== ownerId) {
      throw new Error('You are not allowed to update this yeast jar.')
    }

    if (jar.status === 'used') {
      throw new Error('This yeast jar has already been marked as used.')
    }

    const requestedBatchId = normalizeNullableText(parsedInput.batchId)
    const requestedBatchName = normalizeNullableText(parsedInput.batchName)

    if (jar.status === 'reserved' && requestedBatchId && requestedBatchId !== jar.reservedBatchId) {
      throw new Error('This yeast jar is reserved for a different batch.')
    }

    const resolvedBatchId = jar.reservedBatchId ?? requestedBatchId
    const resolvedBatchName = jar.reservedBatchName ?? requestedBatchName

    if (!resolvedBatchId) {
      throw new Error('Batch selection is required before marking a jar as used.')
    }

    const batchReservationRef = doc(firestore, YEAST_BATCH_RESERVATIONS_COLLECTION, resolvedBatchId)
    const batchReservationSnapshot = await transaction.get(batchReservationRef)

    if (batchReservationSnapshot.exists()) {
      const reservation = yeastBatchReservationDocSchema.parse(batchReservationSnapshot.data())

      if (reservation.ownerId !== ownerId) {
        throw new Error('You are not allowed to modify this yeast reservation.')
      }

      if (reservation.jarId !== jar.id) {
        throw new Error('Batch reservation belongs to another yeast jar.')
      }

      transaction.delete(batchReservationRef)
    }

    transaction.update(jarRef, {
      status: 'used',
      usedBatchId: resolvedBatchId,
      usedBatchName: resolvedBatchName ?? `Batch ${resolvedBatchId}`,
      usedAt: serverTimestamp(),
      reservedBatchId: null,
      reservedBatchName: null,
      reservedAt: null,
      updatedAt: serverTimestamp(),
    })
  })
}

export async function deleteYeastJar(ownerId: string, jarId: string): Promise<void> {
  const firestore = requireDb()

  return runTransaction(firestore, async (transaction) => {
    const jarRef = doc(firestore, YEAST_JARS_COLLECTION, jarId)
    const jarSnapshot = await transaction.get(jarRef)

    if (!jarSnapshot.exists()) {
      throw new Error('Yeast jar was not found.')
    }

    const jar = parseYeastJarDoc(jarSnapshot.id, jarSnapshot.data())

    if (jar.ownerId !== ownerId) {
      throw new Error('You are not allowed to delete this yeast jar.')
    }

    if (jar.status === 'reserved') {
      throw new Error('Release the jar reservation before deleting it.')
    }

    if (jar.reservedBatchId) {
      const batchReservationRef = doc(firestore, YEAST_BATCH_RESERVATIONS_COLLECTION, jar.reservedBatchId)
      const batchReservationSnapshot = await transaction.get(batchReservationRef)

      if (batchReservationSnapshot.exists()) {
        const reservation = yeastBatchReservationDocSchema.parse(batchReservationSnapshot.data())

        if (reservation.ownerId === ownerId && reservation.jarId === jar.id) {
          transaction.delete(batchReservationRef)
        }
      }
    }

    transaction.delete(jarRef)
  })
}

export async function clearYeastBatchReservation(ownerId: string, batchId: string): Promise<void> {
  const firestore = requireDb()

  return runTransaction(firestore, async (transaction) => {
    const reservationRef = doc(firestore, YEAST_BATCH_RESERVATIONS_COLLECTION, batchId)
    const reservationSnapshot = await transaction.get(reservationRef)

    if (!reservationSnapshot.exists()) {
      return
    }

    const reservation = yeastBatchReservationDocSchema.parse(reservationSnapshot.data())

    if (reservation.ownerId !== ownerId) {
      throw new Error('You are not allowed to modify this yeast reservation.')
    }

    const jarRef = doc(firestore, YEAST_JARS_COLLECTION, reservation.jarId)
    const jarSnapshot = await transaction.get(jarRef)

    if (jarSnapshot.exists()) {
      const jar = parseYeastJarDoc(jarSnapshot.id, jarSnapshot.data())

      if (jar.ownerId === ownerId && jar.status === 'reserved' && jar.reservedBatchId === batchId) {
        transaction.update(jarRef, {
          status: 'available',
          reservedBatchId: null,
          reservedBatchName: null,
          reservedAt: null,
          updatedAt: serverTimestamp(),
        })
      }
    }

    transaction.delete(reservationRef)
  })
}
