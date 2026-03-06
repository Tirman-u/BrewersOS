import { useCallback, useEffect, useState } from 'react'

import {
  type InventoryItem,
  type InventoryItemInput,
  type InventoryTransaction,
  type InventoryTransactionCreateInput,
} from '@/domain/inventory'
import { useAuth } from '@/contexts/auth-context'
import {
  createInventoryItem,
  createInventoryTransaction,
  deleteInventoryItem,
  undoInventoryTransaction,
  updateInventoryItem,
  watchInventoryItems,
  watchInventoryTransactions,
} from '@/features/inventory/inventory-repository'
import { logError } from '@/lib/logger'

interface UseInventoryState {
  items: InventoryItem[]
  transactions: InventoryTransaction[]
  isItemsLoading: boolean
  isTransactionsLoading: boolean
  itemsErrorMessage: string | null
  transactionsErrorMessage: string | null
}

function createInventoryInitialState() {
  return {
    items: [],
    transactions: [],
  }
}

export function useInventory() {
  const { user } = useAuth()

  const [state, setState] = useState<UseInventoryState>({
    ...createInventoryInitialState(),
    isItemsLoading: true,
    isTransactionsLoading: true,
    itemsErrorMessage: null,
    transactionsErrorMessage: null,
  })

  useEffect(() => {
    if (!user) {
      setState({
        ...createInventoryInitialState(),
        isItemsLoading: false,
        isTransactionsLoading: false,
        itemsErrorMessage: null,
        transactionsErrorMessage: null,
      })
      return
    }

    setState((prev) => ({
      ...prev,
      isItemsLoading: true,
      itemsErrorMessage: null,
    }))

    try {
      const unsubscribe = watchInventoryItems(
        user.uid,
        (items) => {
          setState((prev) => ({
            ...prev,
            items,
            isItemsLoading: false,
            itemsErrorMessage: null,
          }))
        },
        (error) => {
          logError(error, {
            feature: 'inventory-items-subscribe',
            details: { ownerId: user.uid },
          })

          setState((prev) => ({
            ...prev,
            isItemsLoading: false,
            itemsErrorMessage: 'Failed to load inventory items.',
          }))
        },
      )

      return () => unsubscribe()
    } catch (error) {
      logError(error, {
        feature: 'inventory-items-subscribe-init',
        details: { ownerId: user.uid },
      })

      setState((prev) => ({
        ...prev,
        isItemsLoading: false,
        itemsErrorMessage: error instanceof Error ? error.message : 'Failed to load inventory items.',
      }))

      return
    }
  }, [user])

  useEffect(() => {
    if (!user) {
      setState((prev) => ({
        ...prev,
        transactions: [],
        isTransactionsLoading: false,
        transactionsErrorMessage: null,
      }))
      return
    }

    setState((prev) => ({
      ...prev,
      isTransactionsLoading: true,
      transactionsErrorMessage: null,
    }))

    try {
      const unsubscribe = watchInventoryTransactions(
        user.uid,
        (transactions) => {
          setState((prev) => ({
            ...prev,
            transactions,
            isTransactionsLoading: false,
            transactionsErrorMessage: null,
          }))
        },
        (error) => {
          logError(error, {
            feature: 'inventory-transactions-subscribe',
            details: { ownerId: user.uid },
          })

          setState((prev) => ({
            ...prev,
            isTransactionsLoading: false,
            transactionsErrorMessage: 'Failed to load inventory transactions.',
          }))
        },
      )

      return () => unsubscribe()
    } catch (error) {
      logError(error, {
        feature: 'inventory-transactions-subscribe-init',
        details: { ownerId: user.uid },
      })

      setState((prev) => ({
        ...prev,
        isTransactionsLoading: false,
        transactionsErrorMessage: error instanceof Error ? error.message : 'Failed to load inventory transactions.',
      }))

      return
    }
  }, [user])

  const createItem = useCallback(
    async (input: InventoryItemInput) => {
      if (!user) {
        throw new Error('You must be signed in to create inventory items.')
      }

      return createInventoryItem(user.uid, input)
    },
    [user],
  )

  const updateItem = useCallback(
    async (itemId: string, input: InventoryItemInput) => {
      if (!user) {
        throw new Error('You must be signed in to update inventory items.')
      }

      return updateInventoryItem(user.uid, itemId, input)
    },
    [user],
  )

  const deleteItem = useCallback(async (itemId: string) => {
    return deleteInventoryItem(itemId)
  }, [])

  const createTransaction = useCallback(
    async (input: InventoryTransactionCreateInput) => {
      if (!user) {
        throw new Error('You must be signed in to create inventory transactions.')
      }

      return createInventoryTransaction(user.uid, input)
    },
    [user],
  )

  const undoTransaction = useCallback(
    async (transactionId: string) => {
      if (!user) {
        throw new Error('You must be signed in to undo inventory transactions.')
      }

      return undoInventoryTransaction(user.uid, transactionId)
    },
    [user],
  )

  return {
    items: state.items,
    transactions: state.transactions,
    isLoading: state.isItemsLoading || state.isTransactionsLoading,
    errorMessage: state.itemsErrorMessage ?? state.transactionsErrorMessage,
    createItem,
    updateItem,
    deleteItem,
    createTransaction,
    undoTransaction,
  }
}
