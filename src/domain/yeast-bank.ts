import { Timestamp } from 'firebase/firestore'
import { z } from 'zod'

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
const MAX_GENERATION = 24
const MAX_VOLUME_ML = 5_000

const STORAGE_DECAY_RATE: Record<YeastJarStorageType, number> = {
  fridge: 0.008,
  freezer: 0.003,
  'deep-freeze': 0.0015,
}

const STORAGE_BASE_VIABILITY: Record<YeastJarStorageType, number> = {
  fridge: 97,
  freezer: 99,
  'deep-freeze': 99,
}

const STRAIN_COLOR_PALETTE = ['#0d9488', '#0ea5e9', '#a78bfa', '#f59e0b', '#22c55e', '#ef4444'] as const

const optionalTrimmedText = z.string().trim().max(240, 'Value is too long.').nullable().optional()
const optionalDocId = z.string().trim().min(1).max(128).nullable().optional()
const optionalShortText = z.string().trim().min(1).max(96).nullable().optional()

export const yeastJarStorageTypeSchema = z.enum(['fridge', 'freezer', 'deep-freeze'])
export type YeastJarStorageType = z.infer<typeof yeastJarStorageTypeSchema>

export const yeastJarStatusSchema = z.enum(['available', 'reserved', 'used'])
export type YeastJarStatus = z.infer<typeof yeastJarStatusSchema>

export const yeastJarCreateInputSchema = z
  .object({
    label: z.string().trim().min(1, 'Jar label is required.').max(96, 'Jar label must be 96 characters or less.'),
    strain: z.string().trim().min(1, 'Strain is required.').max(96, 'Strain must be 96 characters or less.'),
    generation: z.number().int('Generation must be a whole number.').min(0, 'Generation cannot be negative.').max(MAX_GENERATION),
    storedDate: z.string().regex(ISO_DATE_PATTERN, 'Stored date must use YYYY-MM-DD format.'),
    storageType: yeastJarStorageTypeSchema,
    volumeMl: z.number().positive('Volume must be greater than zero.').max(MAX_VOLUME_ML),
    sourceBatchId: optionalDocId,
    sourceBatchName: optionalShortText,
    parentJarId: optionalDocId,
    notes: optionalTrimmedText,
    color: z.string().regex(HEX_COLOR_PATTERN, 'Color must be a hex value like #0d9488.').nullable().optional(),
  })
  .superRefine((value, ctx) => {
    const hasSourceBatchId = typeof value.sourceBatchId === 'string' && value.sourceBatchId.trim().length > 0
    const hasSourceBatchName = typeof value.sourceBatchName === 'string' && value.sourceBatchName.trim().length > 0

    if (hasSourceBatchId !== hasSourceBatchName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Batch id and batch name must be provided together.',
        path: hasSourceBatchId ? ['sourceBatchName'] : ['sourceBatchId'],
      })
    }
  })

export type YeastJarCreateInput = z.infer<typeof yeastJarCreateInputSchema>

export const yeastJarReserveInputSchema = z.object({
  jarId: z.string().trim().min(1, 'Jar id is required.'),
  batchId: z.string().trim().min(1, 'Batch id is required.'),
  batchName: z.string().trim().min(1, 'Batch name is required.').max(96),
})

export type YeastJarReserveInput = z.infer<typeof yeastJarReserveInputSchema>

export const yeastJarMarkUsedInputSchema = z.object({
  jarId: z.string().trim().min(1, 'Jar id is required.'),
  batchId: optionalDocId,
  batchName: optionalShortText,
})

export type YeastJarMarkUsedInput = z.infer<typeof yeastJarMarkUsedInputSchema>

const yeastJarDocSchema = z.object({
  ownerId: z.string().min(1),
  label: z.string(),
  strain: z.string(),
  generation: z.number(),
  storedDate: z.string(),
  storageType: yeastJarStorageTypeSchema,
  volumeMl: z.number(),
  status: yeastJarStatusSchema.optional(),
  sourceBatchId: z.string().nullable().optional(),
  sourceBatchName: z.string().nullable().optional(),
  parentJarId: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  reservedBatchId: z.string().nullable().optional(),
  reservedBatchName: z.string().nullable().optional(),
  reservedAt: z.unknown().nullable().optional(),
  usedBatchId: z.string().nullable().optional(),
  usedBatchName: z.string().nullable().optional(),
  usedAt: z.unknown().nullable().optional(),
  createdAt: z.unknown().optional(),
  updatedAt: z.unknown().optional(),
})

export interface YeastJar {
  id: string
  ownerId: string
  label: string
  strain: string
  generation: number
  storedDate: string
  storageType: YeastJarStorageType
  volumeMl: number
  status: YeastJarStatus
  sourceBatchId: string | null
  sourceBatchName: string | null
  parentJarId: string | null
  notes: string | null
  color: string
  reservedBatchId: string | null
  reservedBatchName: string | null
  reservedAt: Date | null
  usedBatchId: string | null
  usedBatchName: string | null
  usedAt: Date | null
  createdAt: Date | null
  updatedAt: Date | null
}

export interface YeastBankStats {
  total: number
  healthy: number
  reserved: number
  available: number
  used: number
  avgViability: number
}

function parseDate(value: unknown): Date | null {
  if (value instanceof Timestamp) {
    return value.toDate()
  }

  if (value instanceof Date) {
    return value
  }

  return null
}

function normalizeNullableText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value.trim()
  return normalized.length > 0 ? normalized : null
}

function normalizeHexColor(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value.trim()
  if (!HEX_COLOR_PATTERN.test(normalized)) {
    return null
  }

  return normalized.toLowerCase()
}

function hashString(value: string): number {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index)
    hash |= 0
  }

  return Math.abs(hash)
}

export function deriveYeastJarColor(strain: string): string {
  if (!strain.trim()) {
    return STRAIN_COLOR_PALETTE[0]
  }

  const index = hashString(strain.trim().toLowerCase()) % STRAIN_COLOR_PALETTE.length
  return STRAIN_COLOR_PALETTE[index]
}

export function yeastStorageTypeLabel(storageType: YeastJarStorageType): string {
  switch (storageType) {
    case 'fridge':
      return 'Fridge'
    case 'freezer':
      return 'Freezer'
    case 'deep-freeze':
      return 'Deep-Freeze'
    default:
      return storageType
  }
}

export function yeastJarStatusLabel(status: YeastJarStatus): string {
  switch (status) {
    case 'available':
      return 'Available'
    case 'reserved':
      return 'Reserved'
    case 'used':
      return 'Used'
    default:
      return status
  }
}

export function daysSinceYeastStored(storedDate: string, now = new Date()): number {
  const storedAt = new Date(`${storedDate}T00:00:00`)
  if (Number.isNaN(storedAt.getTime())) {
    return 0
  }

  const msPerDay = 1000 * 60 * 60 * 24
  const diff = (now.getTime() - storedAt.getTime()) / msPerDay
  return Math.max(0, Math.floor(diff))
}

export function estimateYeastViability(storedDate: string, storageType: YeastJarStorageType, now = new Date()): number {
  const daysStored = daysSinceYeastStored(storedDate, now)
  const decayRate = STORAGE_DECAY_RATE[storageType]
  const baseViability = STORAGE_BASE_VIABILITY[storageType]

  const viability = Math.round(baseViability * Math.exp(-decayRate * daysStored))
  return Math.min(100, Math.max(0, viability))
}

export function isYeastJarReservable(jar: Pick<YeastJar, 'status'>): boolean {
  return jar.status === 'available'
}

export function isYeastJarAvailableForHarvestParent(jar: Pick<YeastJar, 'status'>): boolean {
  return jar.status === 'used'
}

export function computeYeastBankStats(jars: YeastJar[], now = new Date()): YeastBankStats {
  if (jars.length === 0) {
    return {
      total: 0,
      healthy: 0,
      reserved: 0,
      available: 0,
      used: 0,
      avgViability: 0,
    }
  }

  const totalViability = jars.reduce((sum, jar) => sum + estimateYeastViability(jar.storedDate, jar.storageType, now), 0)

  return {
    total: jars.length,
    healthy: jars.filter((jar) => estimateYeastViability(jar.storedDate, jar.storageType, now) >= 75).length,
    reserved: jars.filter((jar) => jar.status === 'reserved').length,
    available: jars.filter((jar) => jar.status === 'available').length,
    used: jars.filter((jar) => jar.status === 'used').length,
    avgViability: Math.round(totalViability / jars.length),
  }
}

export function parseYeastJarDoc(id: string, doc: unknown): YeastJar {
  const parsed = yeastJarDocSchema.parse(doc)

  return {
    id,
    ownerId: parsed.ownerId,
    label: parsed.label,
    strain: parsed.strain,
    generation: parsed.generation,
    storedDate: parsed.storedDate,
    storageType: parsed.storageType,
    volumeMl: parsed.volumeMl,
    status: parsed.status ?? 'available',
    sourceBatchId: normalizeNullableText(parsed.sourceBatchId),
    sourceBatchName: normalizeNullableText(parsed.sourceBatchName),
    parentJarId: normalizeNullableText(parsed.parentJarId),
    notes: normalizeNullableText(parsed.notes),
    color: normalizeHexColor(parsed.color) ?? deriveYeastJarColor(parsed.strain),
    reservedBatchId: normalizeNullableText(parsed.reservedBatchId),
    reservedBatchName: normalizeNullableText(parsed.reservedBatchName),
    reservedAt: parseDate(parsed.reservedAt),
    usedBatchId: normalizeNullableText(parsed.usedBatchId),
    usedBatchName: normalizeNullableText(parsed.usedBatchName),
    usedAt: parseDate(parsed.usedAt),
    createdAt: parseDate(parsed.createdAt),
    updatedAt: parseDate(parsed.updatedAt),
  }
}

export function toYeastJarDoc(ownerId: string, input: YeastJarCreateInput) {
  const parsed = yeastJarCreateInputSchema.parse(input)

  return {
    ownerId,
    label: parsed.label.trim(),
    strain: parsed.strain.trim(),
    generation: parsed.generation,
    storedDate: parsed.storedDate,
    storageType: parsed.storageType,
    volumeMl: parsed.volumeMl,
    status: 'available' as YeastJarStatus,
    sourceBatchId: normalizeNullableText(parsed.sourceBatchId),
    sourceBatchName: normalizeNullableText(parsed.sourceBatchName),
    parentJarId: normalizeNullableText(parsed.parentJarId),
    notes: normalizeNullableText(parsed.notes),
    color: normalizeHexColor(parsed.color) ?? deriveYeastJarColor(parsed.strain),
    reservedBatchId: null,
    reservedBatchName: null,
    reservedAt: null,
    usedBatchId: null,
    usedBatchName: null,
    usedAt: null,
  }
}
