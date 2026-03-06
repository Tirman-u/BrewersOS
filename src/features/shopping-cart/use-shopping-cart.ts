import { useCallback, useEffect, useState } from 'react'

import { type InventoryItem } from '@/domain/inventory'
import {
  buildRecipeShoppingCartLines,
  mergeShoppingCartDraftLines,
  mergeShoppingCartItemWithDraft,
  shoppingCartItemInputSchema,
  type ShoppingCartItem,
  type ShoppingCartItemInput,
} from '@/domain/shopping-cart'
import { type Recipe } from '@/domain/recipe'
import { useAuth } from '@/contexts/auth-context'
import {
  clearShoppingCart,
  createShoppingCartItem,
  deleteShoppingCartItem,
  deleteShoppingCartItems,
  updateShoppingCartItem,
  watchShoppingCartItems,
} from '@/features/shopping-cart/shopping-cart-repository'
import { logError } from '@/lib/logger'

interface ShoppingCartState {
  items: ShoppingCartItem[]
  isLoading: boolean
  errorMessage: string | null
}

interface AddRecipeResult {
  created: number
  updated: number
  skipped: boolean
}

function toRoundedQuantity(value: number): number {
  return Number(Math.max(0, value).toFixed(4))
}

export function useShoppingCart() {
  const { user } = useAuth()

  const [state, setState] = useState<ShoppingCartState>({
    items: [],
    isLoading: true,
    errorMessage: null,
  })

  useEffect(() => {
    if (!user) {
      setState({ items: [], isLoading: false, errorMessage: null })
      return
    }

    setState((prev) => ({ ...prev, isLoading: true, errorMessage: null }))

    try {
      const unsubscribe = watchShoppingCartItems(
        user.uid,
        (items) => {
          setState({ items, isLoading: false, errorMessage: null })
        },
        (error) => {
          logError(error, {
            feature: 'shopping-cart-subscribe',
            details: { ownerId: user.uid },
          })

          setState((prev) => ({
            ...prev,
            isLoading: false,
            errorMessage: 'Failed to load shopping cart.',
          }))
        },
      )

      return () => unsubscribe()
    } catch (error) {
      logError(error, {
        feature: 'shopping-cart-subscribe-init',
        details: { ownerId: user.uid },
      })

      setState((prev) => ({
        ...prev,
        isLoading: false,
        errorMessage: error instanceof Error ? error.message : 'Failed to load shopping cart.',
      }))

      return
    }
  }, [user])

  const upsertDraftLines = useCallback(
    async (draftLines: ShoppingCartItemInput[]): Promise<AddRecipeResult> => {
      if (!user) {
        throw new Error('You must be signed in to modify shopping cart.')
      }

      const mergedLines = mergeShoppingCartDraftLines(draftLines)
      if (mergedLines.length === 0) {
        return { created: 0, updated: 0, skipped: true }
      }

      let created = 0
      let updated = 0

      for (const draftLine of mergedLines) {
        const existing = state.items.find((item) => item.matchKey === draftLine.matchKey)

        if (existing) {
          const mergedInput = mergeShoppingCartItemWithDraft(existing, draftLine)
          await updateShoppingCartItem(user.uid, existing.id, mergedInput)
          updated += 1
          continue
        }

        await createShoppingCartItem(user.uid, draftLine)
        created += 1
      }

      return {
        created,
        updated,
        skipped: false,
      }
    },
    [state.items, user],
  )

  const addRecipeToCart = useCallback(
    async (
      recipe: Recipe,
      inventoryItems: InventoryItem[],
      options?: {
        targetBatchSizeGallons?: number
      },
    ): Promise<AddRecipeResult> => {
      const draftLines = buildRecipeShoppingCartLines(recipe, inventoryItems, {
        targetBatchSizeGallons: options?.targetBatchSizeGallons,
      })

      return upsertDraftLines(draftLines)
    },
    [upsertDraftLines],
  )

  const updateItemQuantity = useCallback(
    async (itemId: string, quantityToBuy: number) => {
      if (!user) {
        throw new Error('You must be signed in to modify shopping cart.')
      }

      const item = state.items.find((entry) => entry.id === itemId)
      if (!item) {
        throw new Error('Shopping cart item not found.')
      }

      const nextInput = shoppingCartItemInputSchema.parse({
        ...item,
        quantityToBuy: Math.min(item.requiredQuantity, toRoundedQuantity(quantityToBuy)),
      })

      await updateShoppingCartItem(user.uid, itemId, nextInput)
    },
    [state.items, user],
  )

  const updateItemNote = useCallback(
    async (itemId: string, note: string | null) => {
      if (!user) {
        throw new Error('You must be signed in to modify shopping cart.')
      }

      const item = state.items.find((entry) => entry.id === itemId)
      if (!item) {
        throw new Error('Shopping cart item not found.')
      }

      const nextInput = shoppingCartItemInputSchema.parse({
        ...item,
        note,
      })

      await updateShoppingCartItem(user.uid, itemId, nextInput)
    },
    [state.items, user],
  )

  const removeItem = useCallback(async (itemId: string) => {
    return deleteShoppingCartItem(itemId)
  }, [])

  const removeItems = useCallback(async (itemIds: readonly string[]) => {
    return deleteShoppingCartItems(itemIds)
  }, [])

  const clearItems = useCallback(async () => {
    if (!user) {
      throw new Error('You must be signed in to clear shopping cart.')
    }

    return clearShoppingCart(user.uid)
  }, [user])

  return {
    items: state.items,
    isLoading: state.isLoading,
    errorMessage: state.errorMessage,
    addRecipeToCart,
    upsertDraftLines,
    updateItemQuantity,
    updateItemNote,
    removeItem,
    removeItems,
    clearItems,
  }
}
