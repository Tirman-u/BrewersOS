import { Timestamp } from 'firebase/firestore'
import { describe, expect, it } from 'vitest'

import {
  calculateRecipeBrewability,
  calculateRecipeMetrics,
  parseRecipeDoc,
  toRecipeDoc,
  type RecipeInput,
  type RecipeInventoryItemSnapshot,
} from '@/domain/recipe'

const baseInventory: RecipeInventoryItemSnapshot[] = [
  {
    id: 'malt-1',
    name: 'Pale 2-Row',
    category: 'malt',
    unit: 'lb',
    onHand: 50,
    reserved: 0,
    costPerUnit: 1,
    alphaAcidPercent: null,
    colorLovibond: 2,
  },
  {
    id: 'hop-1',
    name: 'Centennial',
    category: 'hop',
    unit: 'oz',
    onHand: 10,
    reserved: 0,
    costPerUnit: 2,
    alphaAcidPercent: 10,
    colorLovibond: null,
  },
  {
    id: 'yeast-1',
    name: 'US-05',
    category: 'yeast',
    unit: 'pack',
    onHand: 3,
    reserved: 0,
    costPerUnit: 4,
    alphaAcidPercent: null,
    colorLovibond: null,
  },
]

const baseRecipe: RecipeInput = {
  name: 'House IPA',
  style: 'American IPA',
  tags: ['hoppy', 'house'],
  batchSizeGallons: 5.5,
  brewhouseEfficiencyPercent: 72,
  attenuationPercent: 75,
  malts: [
    {
      name: 'Pale 2-Row',
      quantity: 11,
      unit: 'lb',
      potentialPpg: 36,
      colorLovibond: 2,
      inventoryItemId: 'malt-1',
      costPerUnit: null,
    },
  ],
  hops: [
    {
      name: 'Centennial',
      quantity: 1,
      unit: 'oz',
      alphaAcidPercent: 10,
      boilTimeMinutes: 60,
      use: 'Boil',
      inventoryItemId: 'hop-1',
      costPerUnit: null,
    },
  ],
  yeasts: [
    {
      name: 'US-05',
      quantity: 1,
      unit: 'pack',
      attenuationPercent: 78,
      inventoryItemId: 'yeast-1',
      costPerUnit: null,
    },
  ],
  chems: [],
  notes: null,
}

describe('calculateRecipeMetrics', () => {
  it('computes OG, IBU, color, and cost metrics', () => {
    const metrics = calculateRecipeMetrics(baseRecipe, baseInventory)

    expect(metrics.og).toBeCloseTo(1.052, 3)
    expect(metrics.fg).toBeCloseTo(1.013, 3)
    expect(metrics.abv).toBeCloseTo(5.1, 1)
    expect(metrics.ibu).toBeCloseTo(30.9, 1)
    expect(metrics.srm).toBeCloseTo(3.9, 1)
    expect(metrics.ebc).toBeCloseTo(7.7, 1)
    expect(metrics.costPerBatch).toBe(17)
    expect(metrics.costPerLiter).toBeCloseTo(0.82, 2)
  })

  it('keeps gravity and bitterness stable when scaling batch size proportionally', () => {
    const metrics = calculateRecipeMetrics(baseRecipe, baseInventory, 11)

    expect(metrics.scaleFactor).toBeCloseTo(2, 5)
    expect(metrics.og).toBeCloseTo(1.052, 3)
    expect(metrics.ibu).toBeCloseTo(30.9, 1)
    expect(metrics.costPerBatch).toBe(34)
  })
})

describe('calculateRecipeBrewability', () => {
  it('marks recipe as brewable when inventory is sufficient', () => {
    const result = calculateRecipeBrewability(baseRecipe, baseInventory)

    expect(result.status).toBe('brewable')
    expect(result.shortages).toHaveLength(0)
  })

  it('marks recipe as with-swaps when shortages have alternatives', () => {
    const lowInventory: RecipeInventoryItemSnapshot[] = [
      {
        ...baseInventory[1],
        name: 'Centennial',
        id: 'hop-1',
        onHand: 0.5,
      },
      {
        ...baseInventory[1],
        name: 'Cascade',
        id: 'hop-2',
        onHand: 5,
      },
    ]

    const result = calculateRecipeBrewability(baseRecipe, [...baseInventory.filter((item) => item.category !== 'hop'), ...lowInventory])

    expect(result.status).toBe('with-swaps')
    expect(result.shortages.length).toBeGreaterThan(0)
    expect(result.substitutions.some((entry) => entry.swapName === 'Cascade')).toBe(true)
  })

  it('marks recipe as missing when no alternatives exist', () => {
    const emptyHopInventory: RecipeInventoryItemSnapshot[] = baseInventory.map((item) =>
      item.category === 'hop'
        ? {
            ...item,
            onHand: 0,
          }
        : item,
    )

    const result = calculateRecipeBrewability(baseRecipe, emptyHopInventory)

    expect(result.status).toBe('missing')
    expect(result.shortages.length).toBeGreaterThan(0)
    expect(result.substitutions).toHaveLength(0)
  })
})

describe('recipe Firestore mapping', () => {
  it('parses timestamp fields and normalizes tags', () => {
    const createdAt = Timestamp.fromDate(new Date('2026-03-04T10:00:00Z'))
    const updatedAt = Timestamp.fromDate(new Date('2026-03-04T11:00:00Z'))

    const parsed = parseRecipeDoc('recipe-1', {
      ownerId: 'user-1',
      name: 'House IPA',
      style: 'American IPA',
      tags: ['Hoppy', 'hoppy', ' House '],
      batchSizeGallons: 5.5,
      brewhouseEfficiencyPercent: 72,
      attenuationPercent: 75,
      malts: [],
      hops: [],
      yeasts: [],
      chems: [],
      notes: '  Test note  ',
      createdAt,
      updatedAt,
    })

    expect(parsed.tags).toEqual(['hoppy', 'house'])
    expect(parsed.notes).toBe('Test note')
    expect(parsed.createdAt?.toISOString()).toBe('2026-03-04T10:00:00.000Z')
    expect(parsed.updatedAt?.toISOString()).toBe('2026-03-04T11:00:00.000Z')
  })

  it('serializes normalized values for Firestore', () => {
    const doc = toRecipeDoc('user-1', {
      ...baseRecipe,
      tags: ['Hoppy', ' hoppy ', 'House'],
      notes: '  Keep fermentation at 19C ',
    })

    expect(doc.ownerId).toBe('user-1')
    expect(doc.tags).toEqual(['hoppy', 'house'])
    expect(doc.notes).toBe('Keep fermentation at 19C')
  })
})
