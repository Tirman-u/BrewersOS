import { Timestamp } from 'firebase/firestore'
import { z } from 'zod'

export const gravityUnitSchema = z.enum(['SG', 'Plato', 'Brix'])

export type GravityUnit = z.infer<typeof gravityUnitSchema>

export const equipmentProfileInputSchema = z.object({
  name: z.string().trim().min(1, 'Profile name is required.').max(64, 'Profile name must be 64 characters or less.'),
  boilOffRatePerHour: z.number().min(0, 'Boil-off rate cannot be negative.').max(20, 'Boil-off rate is too high.'),
  mashLossGallons: z.number().min(0, 'Mash loss cannot be negative.').max(10, 'Mash loss is too high.'),
  trubLossGallons: z.number().min(0, 'Trub loss cannot be negative.').max(10, 'Trub loss is too high.'),
  mashEfficiencyPercent: z
    .number()
    .min(40, 'Mash efficiency is unrealistically low.')
    .max(100, 'Mash efficiency cannot exceed 100%.'),
  brewhouseEfficiencyPercent: z
    .number()
    .min(40, 'Brewhouse efficiency is unrealistically low.')
    .max(100, 'Brewhouse efficiency cannot exceed 100%.'),
  hydrometerOffset: z.number().min(-0.02, 'Hydrometer offset is out of allowed range.').max(0.02, 'Hydrometer offset is out of allowed range.'),
  refractometerWcf: z.number().min(0.8, 'Refractometer WCF is too low.').max(1.2, 'Refractometer WCF is too high.'),
  defaultGravityUnit: gravityUnitSchema,
})

export type EquipmentProfileInput = z.infer<typeof equipmentProfileInputSchema>

export const DEFAULT_EQUIPMENT_PROFILE_VALUES: EquipmentProfileInput = {
  name: '',
  boilOffRatePerHour: 1,
  mashLossGallons: 0.25,
  trubLossGallons: 0.25,
  mashEfficiencyPercent: 75,
  brewhouseEfficiencyPercent: 70,
  hydrometerOffset: 0,
  refractometerWcf: 1.04,
  defaultGravityUnit: 'SG',
}

export interface EquipmentProfile extends EquipmentProfileInput {
  id: string
  ownerId: string
  createdAt: Date | null
  updatedAt: Date | null
}

function normalizeDate(value: unknown): Date | null {
  if (value instanceof Timestamp) {
    return value.toDate()
  }

  if (value instanceof Date) {
    return value
  }

  return null
}

const equipmentProfileDocSchema = z.object({
  ownerId: z.string().min(1),
  name: z.string(),
  boilOffRatePerHour: z.number(),
  mashLossGallons: z.number(),
  trubLossGallons: z.number(),
  mashEfficiencyPercent: z.number(),
  brewhouseEfficiencyPercent: z.number(),
  hydrometerOffset: z.number(),
  refractometerWcf: z.number(),
  defaultGravityUnit: gravityUnitSchema,
  createdAt: z.unknown().optional(),
  updatedAt: z.unknown().optional(),
})

export function parseEquipmentProfileDoc(id: string, data: unknown): EquipmentProfile {
  const parsed = equipmentProfileDocSchema.parse(data)
  const input = equipmentProfileInputSchema.parse({
    name: parsed.name,
    boilOffRatePerHour: parsed.boilOffRatePerHour,
    mashLossGallons: parsed.mashLossGallons,
    trubLossGallons: parsed.trubLossGallons,
    mashEfficiencyPercent: parsed.mashEfficiencyPercent,
    brewhouseEfficiencyPercent: parsed.brewhouseEfficiencyPercent,
    hydrometerOffset: parsed.hydrometerOffset,
    refractometerWcf: parsed.refractometerWcf,
    defaultGravityUnit: parsed.defaultGravityUnit,
  })

  return {
    id,
    ownerId: parsed.ownerId,
    ...input,
    createdAt: normalizeDate(parsed.createdAt),
    updatedAt: normalizeDate(parsed.updatedAt),
  }
}

export function toEquipmentProfileDoc(ownerId: string, input: EquipmentProfileInput) {
  return {
    ownerId,
    ...input,
  }
}
