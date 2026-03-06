import { Timestamp } from 'firebase/firestore'
import { describe, expect, it } from 'vitest'

import {
  DEFAULT_EQUIPMENT_PROFILE_VALUES,
  equipmentProfileInputSchema,
  parseEquipmentProfileDoc,
} from '@/domain/equipment-profile'

describe('equipmentProfileInputSchema', () => {
  it('accepts valid profile input', () => {
    const parsed = equipmentProfileInputSchema.parse({
      name: '  BIAB 10-gal  ',
      boilOffRatePerHour: 1.1,
      mashLossGallons: 0.2,
      trubLossGallons: 0.3,
      mashEfficiencyPercent: 78,
      brewhouseEfficiencyPercent: 72,
      hydrometerOffset: -0.001,
      refractometerWcf: 1.04,
      defaultGravityUnit: 'SG',
    })

    expect(parsed.name).toBe('BIAB 10-gal')
    expect(parsed.brewhouseEfficiencyPercent).toBe(72)
  })

  it('rejects out-of-range calibration values', () => {
    expect(() =>
      equipmentProfileInputSchema.parse({
        ...DEFAULT_EQUIPMENT_PROFILE_VALUES,
        name: 'Invalid Calibration',
        hydrometerOffset: 0.2,
      }),
    ).toThrow()

    expect(() =>
      equipmentProfileInputSchema.parse({
        ...DEFAULT_EQUIPMENT_PROFILE_VALUES,
        name: 'Invalid WCF',
        refractometerWcf: 1.5,
      }),
    ).toThrow()
  })
})

describe('parseEquipmentProfileDoc', () => {
  it('maps firestore timestamp fields to Date values', () => {
    const createdAt = Timestamp.fromDate(new Date('2026-03-03T10:00:00Z'))
    const updatedAt = Timestamp.fromDate(new Date('2026-03-03T11:00:00Z'))

    const parsed = parseEquipmentProfileDoc('profile-1', {
      ownerId: 'user-1',
      name: '3-vessel HERMS',
      boilOffRatePerHour: 1.2,
      mashLossGallons: 0.25,
      trubLossGallons: 0.4,
      mashEfficiencyPercent: 82,
      brewhouseEfficiencyPercent: 76,
      hydrometerOffset: 0,
      refractometerWcf: 1.03,
      defaultGravityUnit: 'Plato',
      createdAt,
      updatedAt,
    })

    expect(parsed.id).toBe('profile-1')
    expect(parsed.createdAt?.toISOString()).toBe('2026-03-03T10:00:00.000Z')
    expect(parsed.updatedAt?.toISOString()).toBe('2026-03-03T11:00:00.000Z')
  })
})
