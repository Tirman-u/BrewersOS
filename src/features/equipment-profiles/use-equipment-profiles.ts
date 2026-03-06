import { useCallback, useEffect, useState } from 'react'

import { type EquipmentProfile, type EquipmentProfileInput } from '@/domain/equipment-profile'
import { useAuth } from '@/contexts/auth-context'
import {
  createEquipmentProfile,
  deleteEquipmentProfile,
  updateEquipmentProfile,
  watchEquipmentProfiles,
} from '@/features/equipment-profiles/equipment-profiles-repository'
import { logError } from '@/lib/logger'

interface EquipmentProfilesState {
  profiles: EquipmentProfile[]
  isLoading: boolean
  errorMessage: string | null
}

export function useEquipmentProfiles() {
  const { user } = useAuth()

  const [state, setState] = useState<EquipmentProfilesState>({
    profiles: [],
    isLoading: true,
    errorMessage: null,
  })

  useEffect(() => {
    if (!user) {
      setState({ profiles: [], isLoading: false, errorMessage: null })
      return
    }

    setState((prev) => ({ ...prev, isLoading: true, errorMessage: null }))

    try {
      const unsubscribe = watchEquipmentProfiles(
        user.uid,
        (profiles) => {
          setState({ profiles, isLoading: false, errorMessage: null })
        },
        (error) => {
          logError(error, {
            feature: 'equipment-profiles-subscribe',
            details: { ownerId: user.uid },
          })
          setState((prev) => ({
            ...prev,
            isLoading: false,
            errorMessage: 'Failed to load equipment profiles.',
          }))
        },
      )

      return () => unsubscribe()
    } catch (error) {
      logError(error, {
        feature: 'equipment-profiles-subscribe-init',
        details: { ownerId: user.uid },
      })
      setState((prev) => ({
        ...prev,
        isLoading: false,
        errorMessage: error instanceof Error ? error.message : 'Failed to load equipment profiles.',
      }))
      return
    }
  }, [user])

  const createProfile = useCallback(
    async (input: EquipmentProfileInput) => {
      if (!user) {
        throw new Error('You must be signed in to create equipment profiles.')
      }

      return createEquipmentProfile(user.uid, input)
    },
    [user],
  )

  const updateProfile = useCallback(
    async (profileId: string, input: EquipmentProfileInput) => {
      if (!user) {
        throw new Error('You must be signed in to update equipment profiles.')
      }

      return updateEquipmentProfile(user.uid, profileId, input)
    },
    [user],
  )

  const deleteProfile = useCallback(async (profileId: string) => {
    return deleteEquipmentProfile(profileId)
  }, [])

  return {
    profiles: state.profiles,
    isLoading: state.isLoading,
    errorMessage: state.errorMessage,
    createProfile,
    updateProfile,
    deleteProfile,
  }
}
