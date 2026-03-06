import { Timestamp } from 'firebase/firestore'
import { z } from 'zod'

import {
  brixToSg as calculatorsBrixToSg,
  platoToSg as calculatorsPlatoToSg,
  sgToBrix as calculatorsSgToBrix,
  sgToPlato as calculatorsSgToPlato,
} from '@/domain/calculators'
import { gravityUnitSchema } from '@/domain/equipment-profile'
import { convertUnit, recipeInputSchema, type RecipeInput } from '@/domain/recipe'

const MAX_AMOUNT = 1_000_000
const MASH_PH_MIN = 4
const MASH_PH_MAX = 7
const CELSIUS_TO_FAHRENHEIT_FACTOR = 9 / 5
const GALLON_TO_LITER = 3.785411784

export const batchStatusSchema = z.enum(['active', 'finalized'])
export type BatchStatus = z.infer<typeof batchStatusSchema>

export const brewStepIdSchema = z.enum([
  'strike-water',
  'mash-in',
  'mash-rest',
  'lautering',
  'boil',
  'cool-transfer',
  'pitch-yeast',
])
export type BrewStepId = z.infer<typeof brewStepIdSchema>

export const BREW_STEPS: ReadonlyArray<{ id: BrewStepId; label: string; description: string }> = [
  {
    id: 'strike-water',
    label: 'Strike Water',
    description: 'Heat strike water to target temperature.',
  },
  {
    id: 'mash-in',
    label: 'Mash In',
    description: 'Add grain and stabilize mash temperature.',
  },
  {
    id: 'mash-rest',
    label: 'Mash Rest',
    description: 'Hold mash at target rest temperature.',
  },
  {
    id: 'lautering',
    label: 'Lautering',
    description: 'Recirculate and collect wort for boil.',
  },
  {
    id: 'boil',
    label: 'Boil',
    description: 'Run boil and manage hop additions.',
  },
  {
    id: 'cool-transfer',
    label: 'Cool & Transfer',
    description: 'Chill wort and transfer to fermenter.',
  },
  {
    id: 'pitch-yeast',
    label: 'Pitch Yeast',
    description: 'Pitch yeast and close out brew day.',
  },
] as const

export const batchMeasurementTargetSchema = z.enum([
  'pre-boil-gravity',
  'original-gravity',
  'mash-ph',
  'temperature',
  'pre-boil-volume',
  'post-boil-volume',
  'into-fermenter-volume',
  'boil-duration',
])
export type BatchMeasurementTarget = z.infer<typeof batchMeasurementTargetSchema>

export const batchMeasurementUnitSchema = z.enum(['SG', 'Plato', 'Brix', 'pH', 'F', 'C', 'gal', 'L', 'min'])
export type BatchMeasurementUnit = z.infer<typeof batchMeasurementUnitSchema>

export const batchRecipeSnapshotSchema = z.object({
  sourceRecipeId: z.string().trim().min(1, 'Recipe id is required.'),
  recipe: recipeInputSchema,
})

export type BatchRecipeSnapshot = z.infer<typeof batchRecipeSnapshotSchema>

const batchExpectedSchema = z.object({
  batchSizeGallons: z.number().positive('Batch size must be greater than zero.').max(100),
  og: z.number().min(1).max(1.2),
  fg: z.number().min(0.99).max(1.2),
  abv: z.number().min(0).max(30),
  ibu: z.number().min(0).max(200),
  mashEfficiencyPercent: z.number().min(0).max(100).nullable(),
  brewhouseEfficiencyPercent: z.number().min(0).max(100).nullable(),
  theoreticalGravityPoints: z.number().min(0).max(MAX_AMOUNT),
})

export type BatchExpected = z.infer<typeof batchExpectedSchema>

const batchActualSchema = z.object({
  preBoilGravitySg: z.number().min(1).max(1.2).nullable(),
  originalGravitySg: z.number().min(1).max(1.2).nullable(),
  mashPh: z.number().min(MASH_PH_MIN).max(MASH_PH_MAX).nullable(),
  mashTemperatureF: z.number().min(32).max(240).nullable(),
  boilTemperatureF: z.number().min(32).max(260).nullable(),
  preBoilVolumeGallons: z.number().min(0).max(MAX_AMOUNT).nullable(),
  postBoilVolumeGallons: z.number().min(0).max(MAX_AMOUNT).nullable(),
  intoFermenterVolumeGallons: z.number().min(0).max(MAX_AMOUNT).nullable(),
  boilDurationMinutes: z.number().min(0).max(600).nullable(),
  mashEfficiencyPercent: z.number().min(0).max(100).nullable(),
  brewhouseEfficiencyPercent: z.number().min(0).max(100).nullable(),
})

export type BatchActual = z.infer<typeof batchActualSchema>

const batchReservationSchema = z
  .object({
    inventoryItemId: z.string().trim().min(1),
    ingredientName: z.string().trim().min(1).max(96),
    category: z.enum(['malt', 'hop', 'yeast', 'chem']),
    unit: z.string().trim().min(1).max(24),
    sourceQuantity: z.number().positive().max(MAX_AMOUNT),
    sourceUnit: z.string().trim().min(1).max(24),
    reservedQuantity: z.number().positive().max(MAX_AMOUNT),
    consumedQuantity: z.number().min(0).max(MAX_AMOUNT),
    returnedQuantity: z.number().min(0).max(MAX_AMOUNT),
  })
  .superRefine((value, ctx) => {
    if (value.consumedQuantity > value.reservedQuantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Consumed quantity cannot exceed reserved quantity.',
        path: ['consumedQuantity'],
      })
    }

    if (value.returnedQuantity > value.reservedQuantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Returned quantity cannot exceed reserved quantity.',
        path: ['returnedQuantity'],
      })
    }

    if (value.consumedQuantity + value.returnedQuantity > value.reservedQuantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Consumed and returned quantities exceed reserved quantity.',
        path: ['returnedQuantity'],
      })
    }
  })

export type BatchReservation = z.infer<typeof batchReservationSchema>

const batchStepLogSchema = z.object({
  stepId: brewStepIdSchema,
  completedAt: z.unknown(),
  note: z.string().trim().max(240).nullable(),
})

export interface BatchStepLog {
  stepId: BrewStepId
  completedAt: Date | null
  note: string | null
}

const batchMeasurementSchema = z.object({
  id: z.string().trim().min(1),
  target: batchMeasurementTargetSchema,
  value: z.number().min(-MAX_AMOUNT).max(MAX_AMOUNT),
  unit: batchMeasurementUnitSchema,
  stepId: brewStepIdSchema,
  recordedAt: z.unknown(),
})

export interface BatchMeasurement {
  id: string
  target: BatchMeasurementTarget
  value: number
  unit: BatchMeasurementUnit
  stepId: BrewStepId
  recordedAt: Date | null
}

export const batchCreateInputSchema = z.object({
  recipeSnapshot: batchRecipeSnapshotSchema,
  recipeName: z.string().trim().min(1).max(96),
  recipeStyle: z.string().trim().min(1).max(96),
  batchNumber: z.number().int().positive(),
  targetBatchSizeGallons: z.number().positive().max(100),
  equipmentProfileId: z.string().trim().max(128).nullable(),
  equipmentProfileName: z.string().trim().max(96).nullable(),
  reserveInventoryOnStart: z.boolean().default(true),
  expected: batchExpectedSchema,
  reservations: z.array(batchReservationSchema).max(256),
})

export type BatchCreateInput = z.infer<typeof batchCreateInputSchema>

export const batchFinalizeInputSchema = z.object({
  reservations: z
    .array(
      z.object({
        inventoryItemId: z.string().trim().min(1),
        consumedQuantity: z.number().min(0).max(MAX_AMOUNT),
      }),
    )
    .max(256),
})

export type BatchFinalizeInput = z.infer<typeof batchFinalizeInputSchema>

export const batchMeasurementInputSchema = z.object({
  target: batchMeasurementTargetSchema,
  value: z.number().min(-MAX_AMOUNT).max(MAX_AMOUNT),
  unit: batchMeasurementUnitSchema,
  stepId: brewStepIdSchema,
})

export type BatchMeasurementInput = z.infer<typeof batchMeasurementInputSchema>

const batchDocSchema = z.object({
  ownerId: z.string().min(1),
  status: batchStatusSchema,
  recipeSnapshot: batchRecipeSnapshotSchema,
  recipeName: z.string(),
  recipeStyle: z.string(),
  batchNumber: z.number(),
  targetBatchSizeGallons: z.number(),
  equipmentProfileId: z.string().nullable().optional(),
  equipmentProfileName: z.string().nullable().optional(),
  reserveInventoryOnStart: z.boolean().optional(),
  expected: batchExpectedSchema,
  actual: batchActualSchema,
  reservations: z.array(batchReservationSchema).optional(),
  currentStepIndex: z.number().int().min(0).optional(),
  completedStepIds: z.array(brewStepIdSchema).optional(),
  stepLogs: z.array(batchStepLogSchema).optional(),
  measurements: z.array(batchMeasurementSchema).optional(),
  startedAt: z.unknown().optional(),
  finalizedAt: z.unknown().nullable().optional(),
  createdAt: z.unknown().optional(),
  updatedAt: z.unknown().optional(),
})

export interface Batch {
  id: string
  ownerId: string
  status: BatchStatus
  recipeSnapshot: BatchRecipeSnapshot
  recipeName: string
  recipeStyle: string
  batchNumber: number
  targetBatchSizeGallons: number
  equipmentProfileId: string | null
  equipmentProfileName: string | null
  reserveInventoryOnStart: boolean
  expected: BatchExpected
  actual: BatchActual
  reservations: BatchReservation[]
  currentStepIndex: number
  completedStepIds: BrewStepId[]
  stepLogs: BatchStepLog[]
  measurements: BatchMeasurement[]
  startedAt: Date | null
  finalizedAt: Date | null
  createdAt: Date | null
  updatedAt: Date | null
}

export interface BatchExpectedActualRow {
  label: string
  planned: string
  actual: string | null
  match: boolean | null
}

function round(value: number, decimals = 4): number {
  const factor = 10 ** decimals
  return Math.round((value + Number.EPSILON) * factor) / factor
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

function normalizeNullableText(value: string | null | undefined): string | null {
  if (value == null) {
    return null
  }

  const normalized = value.trim()
  return normalized.length > 0 ? normalized : null
}

function asPercent(value: number | null): string {
  if (value == null) {
    return '—'
  }

  return `${value.toFixed(1)}%`
}

function asGallons(value: number | null): string {
  if (value == null) {
    return '—'
  }

  return `${value.toFixed(2)} gal`
}

export function formatBatchDate(value: Date | null): string {
  if (!value) {
    return 'Pending…'
  }

  return value.toISOString().slice(0, 10)
}

export function sgToPlato(sg: number): number {
  return calculatorsSgToPlato(sg)
}

export function platoToSg(plato: number): number {
  return calculatorsPlatoToSg(plato)
}

export function sgToBrix(sg: number): number {
  return calculatorsSgToBrix(sg)
}

export function brixToSg(brix: number): number {
  return calculatorsBrixToSg(brix)
}

export function normalizeGravityToSg(unit: z.infer<typeof gravityUnitSchema>, value: number): number {
  if (unit === 'SG') {
    return round(value, 4)
  }

  if (unit === 'Plato') {
    return round(platoToSg(value), 4)
  }

  return round(brixToSg(value), 4)
}

export function calculateTheoreticalGravityPoints(recipe: RecipeInput, targetBatchSizeGallons: number): number {
  const parsedRecipe = recipeInputSchema.parse(recipe)

  if (parsedRecipe.batchSizeGallons <= 0 || targetBatchSizeGallons <= 0) {
    return 0
  }

  const scaleFactor = targetBatchSizeGallons / parsedRecipe.batchSizeGallons

  let points = 0

  for (const malt of parsedRecipe.malts) {
    const scaledQty = malt.quantity * scaleFactor
    const pounds = convertUnit(scaledQty, malt.unit, 'lb')

    if (pounds == null) {
      continue
    }

    points += pounds * malt.potentialPpg
  }

  return round(points, 2)
}

function gravityPoints(sg: number, volumeGallons: number): number {
  const pointsPerGallon = (sg - 1) * 1000
  return round(pointsPerGallon * volumeGallons, 2)
}

function toFahrenheit(value: number, unit: BatchMeasurementUnit): number {
  if (unit === 'F') {
    return value
  }

  if (unit === 'C') {
    return value * CELSIUS_TO_FAHRENHEIT_FACTOR + 32
  }

  return value
}

function toGallons(value: number, unit: BatchMeasurementUnit): number {
  if (unit === 'gal') {
    return value
  }

  if (unit === 'L') {
    return value / GALLON_TO_LITER
  }

  return value
}

function calculateMashEfficiency(theoreticalPoints: number, preBoilSg: number | null, preBoilVolumeGallons: number | null): number | null {
  if (theoreticalPoints <= 0 || preBoilSg == null || preBoilVolumeGallons == null || preBoilVolumeGallons <= 0) {
    return null
  }

  const value = (gravityPoints(preBoilSg, preBoilVolumeGallons) / theoreticalPoints) * 100
  return round(value, 1)
}

function calculateBrewhouseEfficiency(
  theoreticalPoints: number,
  originalGravitySg: number | null,
  intoFermenterVolumeGallons: number | null,
): number | null {
  if (theoreticalPoints <= 0 || originalGravitySg == null || intoFermenterVolumeGallons == null || intoFermenterVolumeGallons <= 0) {
    return null
  }

  const value = (gravityPoints(originalGravitySg, intoFermenterVolumeGallons) / theoreticalPoints) * 100
  return round(value, 1)
}

export function createEmptyBatchActualState(): BatchActual {
  return {
    preBoilGravitySg: null,
    originalGravitySg: null,
    mashPh: null,
    mashTemperatureF: null,
    boilTemperatureF: null,
    preBoilVolumeGallons: null,
    postBoilVolumeGallons: null,
    intoFermenterVolumeGallons: null,
    boilDurationMinutes: null,
    mashEfficiencyPercent: null,
    brewhouseEfficiencyPercent: null,
  }
}

function dedupeStepIds(stepIds: BrewStepId[]): BrewStepId[] {
  const seen = new Set<BrewStepId>()
  const result: BrewStepId[] = []

  for (const stepId of stepIds) {
    if (seen.has(stepId)) {
      continue
    }

    seen.add(stepId)
    result.push(stepId)
  }

  return result
}

function mapMeasurement(data: z.infer<typeof batchMeasurementSchema>): BatchMeasurement {
  return {
    id: data.id,
    target: data.target,
    value: round(data.value, 4),
    unit: data.unit,
    stepId: data.stepId,
    recordedAt: normalizeDate(data.recordedAt),
  }
}

function mapStepLog(data: z.infer<typeof batchStepLogSchema>): BatchStepLog {
  return {
    stepId: data.stepId,
    completedAt: normalizeDate(data.completedAt),
    note: normalizeNullableText(data.note),
  }
}

export function applyBatchMeasurement(
  actual: BatchActual,
  measurementInput: BatchMeasurementInput,
  theoreticalGravityPoints: number,
): BatchActual {
  const measurement = batchMeasurementInputSchema.parse(measurementInput)
  const next: BatchActual = {
    ...actual,
  }

  if (measurement.target === 'pre-boil-gravity') {
    if (measurement.unit !== 'SG' && measurement.unit !== 'Plato' && measurement.unit !== 'Brix') {
      throw new Error('Pre-boil gravity must use SG, Plato, or Brix.')
    }

    next.preBoilGravitySg = normalizeGravityToSg(measurement.unit, measurement.value)
  }

  if (measurement.target === 'original-gravity') {
    if (measurement.unit !== 'SG' && measurement.unit !== 'Plato' && measurement.unit !== 'Brix') {
      throw new Error('Original gravity must use SG, Plato, or Brix.')
    }

    next.originalGravitySg = normalizeGravityToSg(measurement.unit, measurement.value)
  }

  if (measurement.target === 'mash-ph') {
    if (measurement.unit !== 'pH') {
      throw new Error('Mash pH readings must use pH units.')
    }

    if (measurement.value < MASH_PH_MIN || measurement.value > MASH_PH_MAX) {
      throw new Error('Mash pH must be between 4.0 and 7.0.')
    }

    next.mashPh = round(measurement.value, 2)
  }

  if (measurement.target === 'temperature') {
    const temperatureF = round(toFahrenheit(measurement.value, measurement.unit), 1)
    if (measurement.stepId === 'boil' || measurement.stepId === 'cool-transfer') {
      next.boilTemperatureF = temperatureF
    } else {
      next.mashTemperatureF = temperatureF
    }
  }

  if (measurement.target === 'pre-boil-volume') {
    next.preBoilVolumeGallons = round(toGallons(measurement.value, measurement.unit), 3)
  }

  if (measurement.target === 'post-boil-volume') {
    next.postBoilVolumeGallons = round(toGallons(measurement.value, measurement.unit), 3)
  }

  if (measurement.target === 'into-fermenter-volume') {
    next.intoFermenterVolumeGallons = round(toGallons(measurement.value, measurement.unit), 3)
  }

  if (measurement.target === 'boil-duration') {
    if (measurement.unit !== 'min') {
      throw new Error('Boil duration must use minutes.')
    }

    next.boilDurationMinutes = round(measurement.value, 1)
  }

  next.mashEfficiencyPercent = calculateMashEfficiency(theoreticalGravityPoints, next.preBoilGravitySg, next.preBoilVolumeGallons)
  next.brewhouseEfficiencyPercent = calculateBrewhouseEfficiency(
    theoreticalGravityPoints,
    next.originalGravitySg,
    next.intoFermenterVolumeGallons ?? next.postBoilVolumeGallons,
  )

  return batchActualSchema.parse(next)
}

export function parseBatchDoc(id: string, data: unknown): Batch {
  const parsed = batchDocSchema.parse(data)

  return {
    id,
    ownerId: parsed.ownerId,
    status: parsed.status,
    recipeSnapshot: batchRecipeSnapshotSchema.parse(parsed.recipeSnapshot),
    recipeName: parsed.recipeName,
    recipeStyle: parsed.recipeStyle,
    batchNumber: parsed.batchNumber,
    targetBatchSizeGallons: round(parsed.targetBatchSizeGallons, 2),
    equipmentProfileId: normalizeNullableText(parsed.equipmentProfileId),
    equipmentProfileName: normalizeNullableText(parsed.equipmentProfileName),
    reserveInventoryOnStart: parsed.reserveInventoryOnStart ?? true,
    expected: batchExpectedSchema.parse(parsed.expected),
    actual: batchActualSchema.parse(parsed.actual),
    reservations: (parsed.reservations ?? []).map((entry) => batchReservationSchema.parse(entry)),
    currentStepIndex: Math.max(0, Math.min(BREW_STEPS.length - 1, parsed.currentStepIndex ?? 0)),
    completedStepIds: dedupeStepIds(parsed.completedStepIds ?? []),
    stepLogs: (parsed.stepLogs ?? []).map(mapStepLog),
    measurements: (parsed.measurements ?? []).map(mapMeasurement),
    startedAt: normalizeDate(parsed.startedAt),
    finalizedAt: normalizeDate(parsed.finalizedAt),
    createdAt: normalizeDate(parsed.createdAt),
    updatedAt: normalizeDate(parsed.updatedAt),
  }
}

export function toBatchDoc(ownerId: string, input: BatchCreateInput) {
  const parsed = batchCreateInputSchema.parse(input)

  return {
    ownerId,
    status: 'active' as BatchStatus,
    recipeSnapshot: parsed.recipeSnapshot,
    recipeName: parsed.recipeName,
    recipeStyle: parsed.recipeStyle,
    batchNumber: parsed.batchNumber,
    targetBatchSizeGallons: round(parsed.targetBatchSizeGallons, 2),
    equipmentProfileId: normalizeNullableText(parsed.equipmentProfileId),
    equipmentProfileName: normalizeNullableText(parsed.equipmentProfileName),
    reserveInventoryOnStart: parsed.reserveInventoryOnStart,
    expected: batchExpectedSchema.parse(parsed.expected),
    actual: createEmptyBatchActualState(),
    reservations: parsed.reservations.map((reservation) => ({
      ...reservation,
      consumedQuantity: 0,
      returnedQuantity: 0,
    })),
    currentStepIndex: 0,
    completedStepIds: [],
    stepLogs: [],
    measurements: [],
    finalizedAt: null,
  }
}

export function buildExpectedActualRows(expected: BatchExpected, actual: BatchActual): BatchExpectedActualRow[] {
  const withinTolerance = (planned: number | null, measured: number | null, tolerance: number): boolean | null => {
    if (planned == null || measured == null) {
      return null
    }

    return Math.abs(planned - measured) <= tolerance
  }

  const mashPhMatch = actual.mashPh == null ? null : actual.mashPh >= 5.2 && actual.mashPh <= 5.6

  return [
    {
      label: 'Target Batch Size',
      planned: `${expected.batchSizeGallons.toFixed(2)} gal`,
      actual: actual.intoFermenterVolumeGallons == null ? null : `${actual.intoFermenterVolumeGallons.toFixed(2)} gal`,
      match: withinTolerance(expected.batchSizeGallons, actual.intoFermenterVolumeGallons, 0.2),
    },
    {
      label: 'Target OG',
      planned: expected.og.toFixed(3),
      actual: actual.originalGravitySg == null ? null : actual.originalGravitySg.toFixed(3),
      match: withinTolerance(expected.og, actual.originalGravitySg, 0.002),
    },
    {
      label: 'Target Mash Eff.',
      planned: asPercent(expected.mashEfficiencyPercent),
      actual: actual.mashEfficiencyPercent == null ? null : asPercent(actual.mashEfficiencyPercent),
      match: withinTolerance(expected.mashEfficiencyPercent, actual.mashEfficiencyPercent, 2),
    },
    {
      label: 'Target Brewhouse Eff.',
      planned: asPercent(expected.brewhouseEfficiencyPercent),
      actual: actual.brewhouseEfficiencyPercent == null ? null : asPercent(actual.brewhouseEfficiencyPercent),
      match: withinTolerance(expected.brewhouseEfficiencyPercent, actual.brewhouseEfficiencyPercent, 2),
    },
    {
      label: 'Mash pH (5.2-5.6)',
      planned: '5.2-5.6',
      actual: actual.mashPh == null ? null : actual.mashPh.toFixed(2),
      match: mashPhMatch,
    },
    {
      label: 'Pre-Boil Volume',
      planned: asGallons(null),
      actual: actual.preBoilVolumeGallons == null ? null : `${actual.preBoilVolumeGallons.toFixed(2)} gal`,
      match: null,
    },
  ]
}

export function findCurrentBrewStep(batch: Batch): BrewStepId {
  return BREW_STEPS[Math.max(0, Math.min(BREW_STEPS.length - 1, batch.currentStepIndex))].id
}

export function createBatchMeasurement(
  input: BatchMeasurementInput,
  id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `measurement-${Date.now()}-${Math.round(Math.random() * 1_000_000)}`,
  recordedAt = new Date(),
): BatchMeasurement {
  const parsedInput = batchMeasurementInputSchema.parse(input)

  return {
    id,
    target: parsedInput.target,
    value: round(parsedInput.value, 4),
    unit: parsedInput.unit,
    stepId: parsedInput.stepId,
    recordedAt,
  }
}

export function appendStepCompletion(
  currentStepIndex: number,
  completedStepIds: BrewStepId[],
  stepId: BrewStepId,
): { currentStepIndex: number; completedStepIds: BrewStepId[] } {
  const nextCompleted = dedupeStepIds([...completedStepIds, stepId])

  const stepPosition = BREW_STEPS.findIndex((step) => step.id === stepId)
  const nextIndex = stepPosition >= BREW_STEPS.length - 1 ? BREW_STEPS.length - 1 : Math.max(currentStepIndex, stepPosition + 1)

  return {
    currentStepIndex: nextIndex,
    completedStepIds: nextCompleted,
  }
}

export function applyFinalizationToReservations(
  reservations: BatchReservation[],
  finalizeInput: BatchFinalizeInput,
): BatchReservation[] {
  const parsedInput = batchFinalizeInputSchema.parse(finalizeInput)
  const consumedByItemId = new Map(parsedInput.reservations.map((entry) => [entry.inventoryItemId, entry.consumedQuantity]))

  const updated = reservations.map((reservation) => {
    const consumedQuantity = consumedByItemId.get(reservation.inventoryItemId) ?? reservation.reservedQuantity

    if (consumedQuantity < 0 || consumedQuantity > reservation.reservedQuantity) {
      throw new Error(`Consumed quantity for ${reservation.ingredientName} is outside allowed range.`)
    }

    const roundedConsumed = round(consumedQuantity, 4)
    const returnedQuantity = round(reservation.reservedQuantity - roundedConsumed, 4)

    return batchReservationSchema.parse({
      ...reservation,
      consumedQuantity: roundedConsumed,
      returnedQuantity,
    })
  })

  return updated
}

export function mapGravityTrend(batch: Batch): Array<{ index: number; label: string; sg: number }> {
  const readings = batch.measurements
    .filter((measurement) => measurement.target === 'pre-boil-gravity' || measurement.target === 'original-gravity')
    .filter((measurement) => measurement.recordedAt != null)
    .sort((a, b) => (a.recordedAt?.getTime() ?? 0) - (b.recordedAt?.getTime() ?? 0))

  if (readings.length === 0) {
    return batch.actual.originalGravitySg == null
      ? []
      : [
          {
            index: 1,
            label: 'OG',
            sg: batch.actual.originalGravitySg,
          },
        ]
  }

  return readings.map((reading, index) => ({
    index: index + 1,
    label: index === 0 ? 'Start' : `Log ${index + 1}`,
    sg: normalizeGravityToSg(
      reading.unit === 'SG' || reading.unit === 'Plato' || reading.unit === 'Brix' ? reading.unit : 'SG',
      reading.value,
    ),
  }))
}
