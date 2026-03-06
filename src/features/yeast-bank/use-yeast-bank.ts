import { useCallback, useEffect, useState } from 'react'

import { type YeastJar, type YeastJarCreateInput, type YeastJarMarkUsedInput, type YeastJarReserveInput } from '@/domain/yeast-bank'
import { useAuth } from '@/contexts/auth-context'
import {
  createYeastJar,
  deleteYeastJar,
  markYeastJarUsed,
  releaseYeastJarReservation,
  reserveYeastJarForBatch,
  watchYeastJars,
} from '@/features/yeast-bank/yeast-bank-repository'
import { logError } from '@/lib/logger'

interface YeastBankState {
  jars: YeastJar[]
  isLoading: boolean
  errorMessage: string | null
}

export function useYeastBank() {
  const { user } = useAuth()

  const [state, setState] = useState<YeastBankState>({
    jars: [],
    isLoading: true,
    errorMessage: null,
  })

  useEffect(() => {
    if (!user) {
      setState({
        jars: [],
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
      const unsubscribe = watchYeastJars(
        user.uid,
        (jars) => {
          setState({
            jars,
            isLoading: false,
            errorMessage: null,
          })
        },
        (error) => {
          logError(error, {
            feature: 'yeast-jars-subscribe',
            details: { ownerId: user.uid },
          })

          setState((prev) => ({
            ...prev,
            isLoading: false,
            errorMessage: 'Failed to load yeast jars.',
          }))
        },
      )

      return () => unsubscribe()
    } catch (error) {
      logError(error, {
        feature: 'yeast-jars-subscribe-init',
        details: { ownerId: user.uid },
      })

      setState((prev) => ({
        ...prev,
        isLoading: false,
        errorMessage: error instanceof Error ? error.message : 'Failed to load yeast jars.',
      }))

      return
    }
  }, [user])

  const createJar = useCallback(
    async (input: YeastJarCreateInput) => {
      if (!user) {
        throw new Error('You must be signed in to create yeast jars.')
      }

      return createYeastJar(user.uid, input)
    },
    [user],
  )

  const reserveJar = useCallback(
    async (input: YeastJarReserveInput) => {
      if (!user) {
        throw new Error('You must be signed in to reserve yeast jars.')
      }

      return reserveYeastJarForBatch(user.uid, input)
    },
    [user],
  )

  const releaseReservation = useCallback(
    async (jarId: string) => {
      if (!user) {
        throw new Error('You must be signed in to release yeast reservations.')
      }

      return releaseYeastJarReservation(user.uid, jarId)
    },
    [user],
  )

  const markUsed = useCallback(
    async (input: YeastJarMarkUsedInput) => {
      if (!user) {
        throw new Error('You must be signed in to mark yeast jars as used.')
      }

      return markYeastJarUsed(user.uid, input)
    },
    [user],
  )

  const removeJar = useCallback(
    async (jarId: string) => {
      if (!user) {
        throw new Error('You must be signed in to delete yeast jars.')
      }

      return deleteYeastJar(user.uid, jarId)
    },
    [user],
  )

  return {
    jars: state.jars,
    isLoading: state.isLoading,
    errorMessage: state.errorMessage,
    createJar,
    reserveJar,
    releaseReservation,
    markUsed,
    deleteJar: removeJar,
  }
}
