import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore'

import {
  applyInventoryDelta,
  buildInventoryDelta,
  inventoryItemInputSchema,
  inventoryTransactionCreateInputSchema,
  invertInventoryDelta,
  parseInventoryItemDoc,
  parseInventoryTransactionDoc,
  toInventoryItemDoc,
  toInventoryTransactionDoc,
  type InventoryItem,
  type InventoryItemInput,
  type InventoryTransaction,
  type InventoryTransactionCreateInput,
} from '@/domain/inventory'
import { db } from '@/lib/firebase'
import { logError } from '@/lib/logger'

const INVENTORY_ITEMS_COLLECTION = 'inventoryItems'
const INVENTORY_TRANSACTIONS_COLLECTION = 'inventoryTransactions'

function requireDb() {
  if (!db) {
    throw new Error('Firestore is not configured. Check environment variables.')
  }

  return db
}

export function watchInventoryItems(
  ownerId: string,
  onChange: (items: InventoryItem[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  const itemsQuery = query(collection(firestore, INVENTORY_ITEMS_COLLECTION), where('ownerId', '==', ownerId))

  return onSnapshot(
    itemsQuery,
    (snapshot) => {
      const items = snapshot.docs
        .map((snapshotDoc) => {
          try {
            return parseInventoryItemDoc(snapshotDoc.id, snapshotDoc.data())
          } catch (error) {
            logError(error, {
              feature: 'inventory-items-parse',
              details: { itemId: snapshotDoc.id },
            })
            return null
          }
        })
        .filter((item): item is InventoryItem => item !== null)
        .sort((a, b) => {
          if (a.category === b.category) {
            return a.name.localeCompare(b.name)
          }

          return a.category.localeCompare(b.category)
        })

      onChange(items)
    },
    (error) => {
      onError(error)
    },
  )
}

export function watchInventoryTransactions(
  ownerId: string,
  onChange: (transactions: InventoryTransaction[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  const transactionsQuery = query(collection(firestore, INVENTORY_TRANSACTIONS_COLLECTION), where('ownerId', '==', ownerId))

  return onSnapshot(
    transactionsQuery,
    (snapshot) => {
      const transactions = snapshot.docs
        .map((snapshotDoc) => {
          try {
            return parseInventoryTransactionDoc(snapshotDoc.id, snapshotDoc.data())
          } catch (error) {
            logError(error, {
              feature: 'inventory-transactions-parse',
              details: { transactionId: snapshotDoc.id },
            })
            return null
          }
        })
        .filter((transaction): transaction is InventoryTransaction => transaction !== null)
        .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))

      onChange(transactions)
    },
    (error) => {
      onError(error)
    },
  )
}

export async function createInventoryItem(ownerId: string, input: InventoryItemInput): Promise<string> {
  const firestore = requireDb()
  const parsedInput = inventoryItemInputSchema.parse(input)

  const reference = await addDoc(collection(firestore, INVENTORY_ITEMS_COLLECTION), {
    ...toInventoryItemDoc(ownerId, parsedInput),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return reference.id
}

export async function updateInventoryItem(ownerId: string, itemId: string, input: InventoryItemInput): Promise<void> {
  const firestore = requireDb()
  const parsedInput = inventoryItemInputSchema.parse(input)

  await updateDoc(doc(firestore, INVENTORY_ITEMS_COLLECTION, itemId), {
    ...toInventoryItemDoc(ownerId, parsedInput),
    updatedAt: serverTimestamp(),
  })
}

export async function deleteInventoryItem(itemId: string): Promise<void> {
  const firestore = requireDb()

  await deleteDoc(doc(firestore, INVENTORY_ITEMS_COLLECTION, itemId))
}

export async function createInventoryTransaction(ownerId: string, input: InventoryTransactionCreateInput): Promise<string> {
  const firestore = requireDb()
  const parsedInput = inventoryTransactionCreateInputSchema.parse(input)

  return runTransaction(firestore, async (transaction) => {
    const itemRef = doc(firestore, INVENTORY_ITEMS_COLLECTION, parsedInput.itemId)
    const itemSnapshot = await transaction.get(itemRef)

    if (!itemSnapshot.exists()) {
      throw new Error('Inventory item was not found.')
    }

    const item = parseInventoryItemDoc(itemSnapshot.id, itemSnapshot.data())

    if (item.ownerId !== ownerId) {
      throw new Error('You are not allowed to change this inventory item.')
    }

    const delta = buildInventoryDelta(
      {
        onHand: item.onHand,
        reserved: item.reserved,
      },
      parsedInput.type,
      parsedInput.quantity,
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
      ...toInventoryTransactionDoc(ownerId, item, parsedInput, delta),
      createdAt: serverTimestamp(),
    })

    return transactionRef.id
  })
}

export async function undoInventoryTransaction(ownerId: string, transactionId: string): Promise<void> {
  const firestore = requireDb()

  return runTransaction(firestore, async (firestoreTransaction) => {
    const inventoryTransactionRef = doc(firestore, INVENTORY_TRANSACTIONS_COLLECTION, transactionId)
    const transactionSnapshot = await firestoreTransaction.get(inventoryTransactionRef)

    if (!transactionSnapshot.exists()) {
      throw new Error('Transaction was not found.')
    }

    const inventoryTransaction = parseInventoryTransactionDoc(transactionSnapshot.id, transactionSnapshot.data())

    if (inventoryTransaction.ownerId !== ownerId) {
      throw new Error('You are not allowed to undo this transaction.')
    }

    if (inventoryTransaction.reversedAt) {
      throw new Error('This transaction has already been undone.')
    }

    const itemRef = doc(firestore, INVENTORY_ITEMS_COLLECTION, inventoryTransaction.itemId)
    const itemSnapshot = await firestoreTransaction.get(itemRef)

    if (!itemSnapshot.exists()) {
      throw new Error('Inventory item for this transaction no longer exists.')
    }

    const item = parseInventoryItemDoc(itemSnapshot.id, itemSnapshot.data())

    if (item.ownerId !== ownerId) {
      throw new Error('You are not allowed to modify this inventory item.')
    }

    const reverseDelta = invertInventoryDelta({
      deltaOnHand: inventoryTransaction.deltaOnHand,
      deltaReserved: inventoryTransaction.deltaReserved,
    })

    const rollbackState = applyInventoryDelta(
      {
        onHand: item.onHand,
        reserved: item.reserved,
      },
      reverseDelta,
    )

    firestoreTransaction.update(itemRef, {
      onHand: rollbackState.onHand,
      reserved: rollbackState.reserved,
      updatedAt: serverTimestamp(),
    })

    firestoreTransaction.update(inventoryTransactionRef, {
      reversedAt: serverTimestamp(),
      reversedByOwnerId: ownerId,
    })
  })
}
