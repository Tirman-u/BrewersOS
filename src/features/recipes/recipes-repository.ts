import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore'

import {
  parseRecipeDoc,
  recipeInputSchema,
  toRecipeDoc,
  type Recipe,
  type RecipeInput,
} from '@/domain/recipe'
import { db } from '@/lib/firebase'
import { logError } from '@/lib/logger'

const RECIPES_COLLECTION = 'recipes'

function requireDb() {
  if (!db) {
    throw new Error('Firestore is not configured. Check environment variables.')
  }

  return db
}

export function watchRecipes(
  ownerId: string,
  onChange: (recipes: Recipe[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const firestore = requireDb()
  const recipesQuery = query(collection(firestore, RECIPES_COLLECTION), where('ownerId', '==', ownerId))

  return onSnapshot(
    recipesQuery,
    (snapshot) => {
      const recipes = snapshot.docs
        .map((snapshotDoc) => {
          try {
            return parseRecipeDoc(snapshotDoc.id, snapshotDoc.data())
          } catch (error) {
            logError(error, {
              feature: 'recipes-parse',
              details: { recipeId: snapshotDoc.id },
            })
            return null
          }
        })
        .filter((recipe): recipe is Recipe => recipe !== null)
        .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0))

      onChange(recipes)
    },
    (error) => {
      onError(error)
    },
  )
}

export async function createRecipe(ownerId: string, input: RecipeInput): Promise<string> {
  const firestore = requireDb()
  const parsedInput = recipeInputSchema.parse(input)

  const reference = await addDoc(collection(firestore, RECIPES_COLLECTION), {
    ...toRecipeDoc(ownerId, parsedInput),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return reference.id
}

export async function updateRecipe(ownerId: string, recipeId: string, input: RecipeInput): Promise<void> {
  const firestore = requireDb()
  const parsedInput = recipeInputSchema.parse(input)

  await updateDoc(doc(firestore, RECIPES_COLLECTION, recipeId), {
    ...toRecipeDoc(ownerId, parsedInput),
    updatedAt: serverTimestamp(),
  })
}

export async function deleteRecipe(recipeId: string): Promise<void> {
  const firestore = requireDb()

  await deleteDoc(doc(firestore, RECIPES_COLLECTION, recipeId))
}
