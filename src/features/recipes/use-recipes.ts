import { useCallback, useEffect, useState } from 'react'

import { type Recipe, type RecipeInput } from '@/domain/recipe'
import { useAuth } from '@/contexts/auth-context'
import {
  createRecipe,
  deleteRecipe,
  updateRecipe,
  watchRecipes,
} from '@/features/recipes/recipes-repository'
import { logError } from '@/lib/logger'

interface RecipesState {
  recipes: Recipe[]
  isLoading: boolean
  errorMessage: string | null
}

export function useRecipes() {
  const { user } = useAuth()

  const [state, setState] = useState<RecipesState>({
    recipes: [],
    isLoading: true,
    errorMessage: null,
  })

  useEffect(() => {
    if (!user) {
      setState({ recipes: [], isLoading: false, errorMessage: null })
      return
    }

    setState((prev) => ({ ...prev, isLoading: true, errorMessage: null }))

    try {
      const unsubscribe = watchRecipes(
        user.uid,
        (recipes) => {
          setState({ recipes, isLoading: false, errorMessage: null })
        },
        (error) => {
          logError(error, {
            feature: 'recipes-subscribe',
            details: { ownerId: user.uid },
          })

          setState((prev) => ({
            ...prev,
            isLoading: false,
            errorMessage: 'Failed to load recipes.',
          }))
        },
      )

      return () => unsubscribe()
    } catch (error) {
      logError(error, {
        feature: 'recipes-subscribe-init',
        details: { ownerId: user.uid },
      })

      setState((prev) => ({
        ...prev,
        isLoading: false,
        errorMessage: error instanceof Error ? error.message : 'Failed to load recipes.',
      }))

      return
    }
  }, [user])

  const createRecipeEntry = useCallback(
    async (input: RecipeInput) => {
      if (!user) {
        throw new Error('You must be signed in to create recipes.')
      }

      return createRecipe(user.uid, input)
    },
    [user],
  )

  const updateRecipeEntry = useCallback(
    async (recipeId: string, input: RecipeInput) => {
      if (!user) {
        throw new Error('You must be signed in to update recipes.')
      }

      return updateRecipe(user.uid, recipeId, input)
    },
    [user],
  )

  const deleteRecipeEntry = useCallback(async (recipeId: string) => {
    return deleteRecipe(recipeId)
  }, [])

  return {
    recipes: state.recipes,
    isLoading: state.isLoading,
    errorMessage: state.errorMessage,
    createRecipe: createRecipeEntry,
    updateRecipe: updateRecipeEntry,
    deleteRecipe: deleteRecipeEntry,
  }
}
