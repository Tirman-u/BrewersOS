import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore'

import {
  parseShoppingCartItemDoc,
  shoppingCartItemInputSchema,
  toShoppingCartItemDoc,
  type ShoppingCartItem,
  type ShoppingCartItemInput,
} from '@/domain/shopping-cart'
import { db } from '@/lib/firebase'
import { logError } from '@/lib/logger'

const SHOPPING_CART_COLLECTION = 'shoppingCartItems'

function requireDb() {
  if (!db) {
    throw new Error('Firestore is not configured. Check environment variables.')
  }

  return db
}

export function watchShoppingCartItems(
  ownerId: string,
  onChange: (items: ShoppingCartItem[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  const itemsQuery = query(collection(firestore, SHOPPING_CART_COLLECTION), where('ownerId', '==', ownerId))

  return onSnapshot(
    itemsQuery,
    (snapshot) => {
      const items = snapshot.docs
        .map((snapshotDoc) => {
          try {
            return parseShoppingCartItemDoc(snapshotDoc.id, snapshotDoc.data())
          } catch (error) {
            logError(error, {
              feature: 'shopping-cart-parse',
              details: { cartItemId: snapshotDoc.id },
            })
            return null
          }
        })
        .filter((item): item is ShoppingCartItem => item !== null)
        .sort((a, b) => {
          if (a.category === b.category) {
            return a.ingredientName.localeCompare(b.ingredientName)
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

export async function createShoppingCartItem(ownerId: string, input: ShoppingCartItemInput): Promise<string> {
  const firestore = requireDb()
  const parsedInput = shoppingCartItemInputSchema.parse(input)

  const reference = await addDoc(collection(firestore, SHOPPING_CART_COLLECTION), {
    ...toShoppingCartItemDoc(ownerId, parsedInput),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return reference.id
}

export async function updateShoppingCartItem(ownerId: string, itemId: string, input: ShoppingCartItemInput): Promise<void> {
  const firestore = requireDb()
  const parsedInput = shoppingCartItemInputSchema.parse(input)

  await updateDoc(doc(firestore, SHOPPING_CART_COLLECTION, itemId), {
    ...toShoppingCartItemDoc(ownerId, parsedInput),
    updatedAt: serverTimestamp(),
  })
}

export async function deleteShoppingCartItem(itemId: string): Promise<void> {
  const firestore = requireDb()
  await deleteDoc(doc(firestore, SHOPPING_CART_COLLECTION, itemId))
}

export async function deleteShoppingCartItems(itemIds: readonly string[]): Promise<void> {
  if (itemIds.length === 0) {
    return
  }

  const firestore = requireDb()
  const batch = writeBatch(firestore)

  for (const itemId of itemIds) {
    batch.delete(doc(firestore, SHOPPING_CART_COLLECTION, itemId))
  }

  await batch.commit()
}

export async function clearShoppingCart(ownerId: string): Promise<void> {
  const firestore = requireDb()
  const itemsQuery = query(collection(firestore, SHOPPING_CART_COLLECTION), where('ownerId', '==', ownerId))
  const snapshot = await getDocs(itemsQuery)

  if (snapshot.empty) {
    return
  }

  const batch = writeBatch(firestore)
  for (const snapshotDoc of snapshot.docs) {
    batch.delete(snapshotDoc.ref)
  }

  await batch.commit()
}
