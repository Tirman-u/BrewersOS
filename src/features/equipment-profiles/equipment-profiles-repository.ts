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
  equipmentProfileInputSchema,
  parseEquipmentProfileDoc,
  toEquipmentProfileDoc,
  type EquipmentProfile,
  type EquipmentProfileInput,
} from '@/domain/equipment-profile'
import { db } from '@/lib/firebase'
import { logError } from '@/lib/logger'

function requireDb() {
  if (!db) {
    throw new Error('Firestore is not configured. Check environment variables.')
  }

  return db
}

export function watchEquipmentProfiles(
  ownerId: string,
  onChange: (profiles: EquipmentProfile[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const firestore = requireDb()

  const profilesQuery = query(collection(firestore, 'equipmentProfiles'), where('ownerId', '==', ownerId))

  return onSnapshot(
    profilesQuery,
    (snapshot) => {
      const profiles = snapshot.docs
        .map((snapshotDoc) => {
          try {
            return parseEquipmentProfileDoc(snapshotDoc.id, snapshotDoc.data())
          } catch (error) {
            logError(error, {
              feature: 'equipment-profiles-parse',
              details: { profileId: snapshotDoc.id },
            })
            return null
          }
        })
        .filter((profile): profile is EquipmentProfile => profile !== null)
        .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0))

      onChange(profiles)
    },
    (error) => {
      onError(error)
    },
  )
}

export async function createEquipmentProfile(ownerId: string, input: EquipmentProfileInput): Promise<string> {
  const firestore = requireDb()
  const parsedInput = equipmentProfileInputSchema.parse(input)

  const reference = await addDoc(collection(firestore, 'equipmentProfiles'), {
    ...toEquipmentProfileDoc(ownerId, parsedInput),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return reference.id
}

export async function updateEquipmentProfile(ownerId: string, profileId: string, input: EquipmentProfileInput): Promise<void> {
  const firestore = requireDb()
  const parsedInput = equipmentProfileInputSchema.parse(input)

  await updateDoc(doc(firestore, 'equipmentProfiles', profileId), {
    ...toEquipmentProfileDoc(ownerId, parsedInput),
    updatedAt: serverTimestamp(),
  })
}

export async function deleteEquipmentProfile(profileId: string): Promise<void> {
  const firestore = requireDb()

  await deleteDoc(doc(firestore, 'equipmentProfiles', profileId))
}
