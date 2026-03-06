import { useCallback, useEffect, useMemo, useState } from 'react'

import { type Batch, type BatchCreateInput, type BatchFinalizeInput, type BatchMeasurementInput, type BrewStepId } from '@/domain/batch'
import { useAuth } from '@/contexts/auth-context'
import {
  advanceBatchStep,
  createBatch,
  finalizeBatch,
  logBatchMeasurement,
  watchBatches,
} from '@/features/batches/batches-repository'
import { logError } from '@/lib/logger'

interface BatchesState {
  batches: Batch[]
  isLoading: boolean
  errorMessage: string | null
}

export function useBatches() {
  const { user } = useAuth()

  const [state, setState] = useState<BatchesState>({
    batches: [],
    isLoading: true,
    errorMessage: null,
  })

  useEffect(() => {
    if (!user) {
      setState({
        batches: [],
        isLoading: false,
        errorMessage: null,
      })
      return
    }

    setState((prev) => ({
      ...prev,
      isLoading: true,
      errorMessage: null,
    }))

    try {
      const unsubscribe = watchBatches(
        user.uid,
        (batches) => {
          setState({
            batches,
            isLoading: false,
            errorMessage: null,
          })
        },
        (error) => {
          logError(error, {
            feature: 'batches-subscribe',
            details: { ownerId: user.uid },
          })

          setState((prev) => ({
            ...prev,
            isLoading: false,
            errorMessage: 'Failed to load batches.',
          }))
        },
      )

      return () => unsubscribe()
    } catch (error) {
      logError(error, {
        feature: 'batches-subscribe-init',
        details: { ownerId: user.uid },
      })

      setState((prev) => ({
        ...prev,
        isLoading: false,
        errorMessage: error instanceof Error ? error.message : 'Failed to load batches.',
      }))

      return
    }
  }, [user])

  const createBatchEntry = useCallback(
    async (input: BatchCreateInput) => {
      if (!user) {
        throw new Error('You must be signed in to create batches.')
      }

      return createBatch(user.uid, input)
    },
    [user],
  )

  const advanceStep = useCallback(
    async (batchId: string, stepId: BrewStepId, note?: string) => {
      if (!user) {
        throw new Error('You must be signed in to update brew steps.')
      }

      return advanceBatchStep(user.uid, batchId, stepId, note)
    },
    [user],
  )

  const logMeasurement = useCallback(
    async (batchId: string, input: BatchMeasurementInput) => {
      if (!user) {
        throw new Error('You must be signed in to log measurements.')
      }

      return logBatchMeasurement(user.uid, batchId, input)
    },
    [user],
  )

  const finalizeBatchEntry = useCallback(
    async (batchId: string, input: BatchFinalizeInput) => {
      if (!user) {
        throw new Error('You must be signed in to finalize batches.')
      }

      return finalizeBatch(user.uid, batchId, input)
    },
    [user],
  )

  const activeBatch = useMemo(() => state.batches.find((batch) => batch.status === 'active') ?? null, [state.batches])

  return {
    batches: state.batches,
    activeBatch,
    isLoading: state.isLoading,
    errorMessage: state.errorMessage,
    createBatch: createBatchEntry,
    advanceStep,
    logMeasurement,
    finalizeBatch: finalizeBatchEntry,
  }
}
