import { describe, expect, it } from 'vitest'

import {
  applyBatchMeasurement,
  applyFinalizationToReservations,
  appendStepCompletion,
  brixToSg,
  buildExpectedActualRows,
  calculateTheoreticalGravityPoints,
  createBatchMeasurement,
  createEmptyBatchActualState,
  normalizeGravityToSg,
  platoToSg,
  sgToBrix,
  sgToPlato,
  toBatchDoc,
  type BatchReservation,
} from '@/domain/batch'

import { type RecipeInput } from '@/domain/recipe'

const sampleRecipe: RecipeInput = {
  name: 'House IPA',
  style: 'American IPA',
  tags: [],
  batchSizeGallons: 5.5,
  brewhouseEfficiencyPercent: 72,
  attenuationPercent: 75,
  malts: [
    {
      name: 'Pale 2-Row',
      quantity: 10,
      unit: 'lb',
      potentialPpg: 36,
      colorLovibond: 2,
      inventoryItemId: 'malt-1',
      costPerUnit: null,
    },
  ],
  hops: [],
  yeasts: [],
  chems: [],
  notes: null,
}

describe('gravity conversions', () => {
  it('converts SG to Plato/Brix and back', () => {
    const sg = 1.052

    const plato = sgToPlato(sg)
    const brix = sgToBrix(sg)

    expect(plato).toBeCloseTo(12.86, 2)
    expect(platoToSg(plato)).toBeCloseTo(sg, 3)
    expect(brixToSg(brix)).toBeCloseTo(sg, 3)
  })

  it('normalizes mixed gravity units into SG', () => {
    expect(normalizeGravityToSg('SG', 1.048)).toBeCloseTo(1.048, 3)
    expect(normalizeGravityToSg('Plato', 12.0)).toBeCloseTo(1.048, 3)
    expect(normalizeGravityToSg('Brix', 12.5)).toBeCloseTo(1.048, 2)
  })
})

describe('calculateTheoreticalGravityPoints', () => {
  it('scales recipe points to target batch size', () => {
    const points = calculateTheoreticalGravityPoints(sampleRecipe, 11)

    // 10 lb * 36 ppg at 2x scale
    expect(points).toBeCloseTo(720, 2)
  })
})

describe('applyBatchMeasurement', () => {
  it('computes mash and brewhouse efficiency from logged measurements', () => {
    const theoreticalPoints = 360
    let actual = createEmptyBatchActualState()

    actual = applyBatchMeasurement(
      actual,
      {
        target: 'pre-boil-gravity',
        value: 1.044,
        unit: 'SG',
        stepId: 'lautering',
      },
      theoreticalPoints,
    )

    actual = applyBatchMeasurement(
      actual,
      {
        target: 'pre-boil-volume',
        value: 7,
        unit: 'gal',
        stepId: 'lautering',
      },
      theoreticalPoints,
    )

    actual = applyBatchMeasurement(
      actual,
      {
        target: 'original-gravity',
        value: 1.056,
        unit: 'SG',
        stepId: 'cool-transfer',
      },
      theoreticalPoints,
    )

    actual = applyBatchMeasurement(
      actual,
      {
        target: 'into-fermenter-volume',
        value: 5.5,
        unit: 'gal',
        stepId: 'cool-transfer',
      },
      theoreticalPoints,
    )

    expect(actual.mashEfficiencyPercent).toBeCloseTo(85.6, 1)
    expect(actual.brewhouseEfficiencyPercent).toBeCloseTo(85.6, 1)
  })

  it('routes temperature logs by step context', () => {
    const theoreticalPoints = 300
    let actual = createEmptyBatchActualState()

    actual = applyBatchMeasurement(
      actual,
      {
        target: 'temperature',
        value: 67,
        unit: 'C',
        stepId: 'mash-rest',
      },
      theoreticalPoints,
    )

    actual = applyBatchMeasurement(
      actual,
      {
        target: 'temperature',
        value: 100,
        unit: 'C',
        stepId: 'boil',
      },
      theoreticalPoints,
    )

    expect(actual.mashTemperatureF).toBeCloseTo(152.6, 1)
    expect(actual.boilTemperatureF).toBeCloseTo(212, 1)
  })
})

describe('step completion and finalization', () => {
  it('advances step index and keeps completed ids unique', () => {
    const result = appendStepCompletion(0, ['strike-water'], 'strike-water')

    expect(result.currentStepIndex).toBe(1)
    expect(result.completedStepIds).toEqual(['strike-water'])
  })

  it('maps consumed values and auto-calculates returned values', () => {
    const reservations: BatchReservation[] = [
      {
        inventoryItemId: 'malt-1',
        ingredientName: 'Pale Malt',
        category: 'malt',
        unit: 'lb',
        sourceQuantity: 10,
        sourceUnit: 'lb',
        reservedQuantity: 10,
        consumedQuantity: 0,
        returnedQuantity: 0,
      },
    ]

    const updated = applyFinalizationToReservations(reservations, {
      reservations: [
        {
          inventoryItemId: 'malt-1',
          consumedQuantity: 9.25,
        },
      ],
    })

    expect(updated[0].consumedQuantity).toBe(9.25)
    expect(updated[0].returnedQuantity).toBe(0.75)
  })
})

describe('serialization helpers', () => {
  it('builds expected-vs-actual rows with match flags', () => {
    const rows = buildExpectedActualRows(
      {
        batchSizeGallons: 5.5,
        og: 1.056,
        fg: 1.012,
        abv: 5.8,
        ibu: 42,
        mashEfficiencyPercent: 78,
        brewhouseEfficiencyPercent: 72,
        theoreticalGravityPoints: 360,
      },
      {
        preBoilGravitySg: 1.044,
        originalGravitySg: 1.056,
        mashPh: 5.3,
        mashTemperatureF: 152,
        boilTemperatureF: 212,
        preBoilVolumeGallons: 7,
        postBoilVolumeGallons: 6,
        intoFermenterVolumeGallons: 5.45,
        boilDurationMinutes: 60,
        mashEfficiencyPercent: 78,
        brewhouseEfficiencyPercent: 71.5,
      },
    )

    expect(rows.some((row) => row.label === 'Target OG' && row.match === true)).toBe(true)
    expect(rows.some((row) => row.label === 'Mash pH (5.2-5.6)' && row.match === true)).toBe(true)
  })

  it('creates batch docs with clean defaults', () => {
    const batchDoc = toBatchDoc('user-1', {
      recipeSnapshot: {
        sourceRecipeId: 'recipe-1',
        recipe: sampleRecipe,
      },
      recipeName: sampleRecipe.name,
      recipeStyle: sampleRecipe.style,
      batchNumber: 3,
      targetBatchSizeGallons: 5.5,
      equipmentProfileId: null,
      equipmentProfileName: null,
      reserveInventoryOnStart: true,
      expected: {
        batchSizeGallons: 5.5,
        og: 1.052,
        fg: 1.013,
        abv: 5.1,
        ibu: 0,
        mashEfficiencyPercent: 78,
        brewhouseEfficiencyPercent: 72,
        theoreticalGravityPoints: 360,
      },
      reservations: [],
    })

    expect(batchDoc.ownerId).toBe('user-1')
    expect(batchDoc.status).toBe('active')
    expect(batchDoc.currentStepIndex).toBe(0)
    expect(batchDoc.measurements).toEqual([])
  })

  it('creates measurement entities with deterministic ids', () => {
    const measurement = createBatchMeasurement(
      {
        target: 'mash-ph',
        value: 5.3,
        unit: 'pH',
        stepId: 'mash-rest',
      },
      'measurement-1',
      new Date('2026-03-04T10:00:00Z'),
    )

    expect(measurement.id).toBe('measurement-1')
    expect(measurement.recordedAt?.toISOString()).toBe('2026-03-04T10:00:00.000Z')
  })
})
