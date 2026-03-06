import { Timestamp } from 'firebase/firestore'
import { describe, expect, it } from 'vitest'

import type { InventoryItem } from '@/domain/inventory'
import type { Recipe } from '@/domain/recipe'
import {
  buildRecipeShoppingCartLines,
  buildShoppingCartCsv,
  buildShoppingCartPurchasePlan,
  calculateShoppingCartTotal,
  groupShoppingCartItemsByCategory,
  mergeShoppingCartDraftLines,
  mergeShoppingCartItemWithDraft,
  parseShoppingCartItemDoc,
  toShoppingCartItemDoc,
  type ShoppingCartItem,
  type ShoppingCartItemInput,
} from '@/domain/shopping-cart'

const inventory: InventoryItem[] = [
  {
    id: 'malt-1',
    ownerId: 'user-1',
    category: 'malt',
    name: 'Pale 2-Row',
    unit: 'lb',
    onHand: 5,
    reserved: 1,
    lowThreshold: 2,
    costPerUnit: 1.05,
    location: null,
    expiryDate: null,
    brand: null,
    form: null,
    ingredientType: null,
    use: null,
    alphaAcidPercent: null,
    colorLovibond: 2,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: 'hop-1',
    ownerId: 'user-1',
    category: 'hop',
    name: 'Citra',
    unit: 'oz',
    onHand: 1,
    reserved: 0,
    lowThreshold: 1,
    costPerUnit: 3.5,
    location: null,
    expiryDate: null,
    brand: null,
    form: null,
    ingredientType: null,
    use: null,
    alphaAcidPercent: 12,
    colorLovibond: null,
    createdAt: null,
    updatedAt: null,
  },
]

const recipe: Recipe = {
  id: 'recipe-1',
  ownerId: 'user-1',
  name: 'House IPA',
  style: 'American IPA',
  tags: [],
  batchSizeGallons: 5,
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
  hops: [
    {
      name: 'Citra',
      quantity: 2,
      unit: 'oz',
      alphaAcidPercent: 12,
      boilTimeMinutes: 60,
      use: 'Boil',
      inventoryItemId: null,
      costPerUnit: null,
    },
  ],
  yeasts: [],
  chems: [],
  notes: null,
  createdAt: null,
  updatedAt: null,
}

function makeCartItem(input: ShoppingCartItemInput): ShoppingCartItem {
  return {
    id: `item-${input.matchKey}`,
    ownerId: 'user-1',
    createdAt: null,
    updatedAt: null,
    ...input,
  }
}

describe('buildRecipeShoppingCartLines', () => {
  it('calculates missing quantities against inventory availability', () => {
    const lines = buildRecipeShoppingCartLines(recipe, inventory)

    expect(lines).toHaveLength(2)

    const malt = lines.find((line) => line.category === 'malt')
    const hop = lines.find((line) => line.category === 'hop')

    expect(malt?.requiredQuantity).toBe(10)
    expect(malt?.onHandQuantity).toBe(4)
    expect(malt?.missingQuantity).toBe(6)
    expect(malt?.quantityToBuy).toBe(6)

    expect(hop?.requiredQuantity).toBe(2)
    expect(hop?.onHandQuantity).toBe(1)
    expect(hop?.missingQuantity).toBe(1)
  })

  it('scales recipe quantities when a target batch is provided', () => {
    const lines = buildRecipeShoppingCartLines(recipe, inventory, { targetBatchSizeGallons: 10 })
    const malt = lines.find((line) => line.category === 'malt')

    expect(malt?.requiredQuantity).toBe(20)
    expect(malt?.missingQuantity).toBe(16)
  })
})

describe('mergeShoppingCartDraftLines', () => {
  it('merges same match keys and recalculates missing quantity from total requirement', () => {
    const first: ShoppingCartItemInput = {
      matchKey: 'hop:id:hop-1',
      category: 'hop',
      ingredientName: 'Citra',
      unit: 'oz',
      requiredQuantity: 2,
      onHandQuantity: 1,
      missingQuantity: 1,
      quantityToBuy: 1,
      costPerUnit: 3.5,
      inventoryItemId: 'hop-1',
      inventoryItemName: 'Citra',
      sourceRecipeIds: ['r1'],
      sourceRecipeNames: ['House IPA'],
      supplier: 'MoreBeer',
      note: null,
    }

    const second: ShoppingCartItemInput = {
      ...first,
      requiredQuantity: 3,
      missingQuantity: 2,
      quantityToBuy: 2,
      sourceRecipeIds: ['r2'],
      sourceRecipeNames: ['Hazy IPA'],
    }

    const merged = mergeShoppingCartDraftLines([first, second])

    expect(merged).toHaveLength(1)
    expect(merged[0].requiredQuantity).toBe(5)
    expect(merged[0].onHandQuantity).toBe(1)
    expect(merged[0].missingQuantity).toBe(4)
    expect(merged[0].quantityToBuy).toBe(4)
    expect(merged[0].sourceRecipeNames).toEqual(['House IPA', 'Hazy IPA'])
  })

  it('keeps manual quantity adjustment while merging into existing item', () => {
    const existing = makeCartItem({
      matchKey: 'malt:id:malt-1',
      category: 'malt',
      ingredientName: 'Pale 2-Row',
      unit: 'lb',
      requiredQuantity: 10,
      onHandQuantity: 4,
      missingQuantity: 6,
      quantityToBuy: 7,
      costPerUnit: 1.05,
      inventoryItemId: 'malt-1',
      inventoryItemName: 'Pale 2-Row',
      sourceRecipeIds: ['r1'],
      sourceRecipeNames: ['House IPA'],
      supplier: 'LHBS',
      note: null,
    })

    const draft: ShoppingCartItemInput = {
      matchKey: 'malt:id:malt-1',
      category: 'malt',
      ingredientName: 'Pale 2-Row',
      unit: 'lb',
      requiredQuantity: 3,
      onHandQuantity: 4,
      missingQuantity: 0,
      quantityToBuy: 0,
      costPerUnit: 1.05,
      inventoryItemId: 'malt-1',
      inventoryItemName: 'Pale 2-Row',
      sourceRecipeIds: ['r2'],
      sourceRecipeNames: ['Hazy IPA'],
      supplier: 'LHBS',
      note: null,
    }

    const merged = mergeShoppingCartItemWithDraft(existing, draft)

    expect(merged.requiredQuantity).toBe(13)
    expect(merged.missingQuantity).toBe(9)
    expect(merged.quantityToBuy).toBe(10)
    expect(merged.sourceRecipeNames).toEqual(['House IPA', 'Hazy IPA'])
  })
})

describe('shopping cart totals and exports', () => {
  const items: ShoppingCartItem[] = [
    makeCartItem({
      matchKey: 'malt:id:malt-1',
      category: 'malt',
      ingredientName: 'Pale 2-Row',
      unit: 'lb',
      requiredQuantity: 10,
      onHandQuantity: 4,
      missingQuantity: 6,
      quantityToBuy: 6,
      costPerUnit: 1.05,
      inventoryItemId: 'malt-1',
      inventoryItemName: 'Pale 2-Row',
      sourceRecipeIds: ['r1'],
      sourceRecipeNames: ['House IPA'],
      supplier: 'LHBS',
      note: null,
    }),
    makeCartItem({
      matchKey: 'hop:id:hop-1',
      category: 'hop',
      ingredientName: 'Citra',
      unit: 'oz',
      requiredQuantity: 2,
      onHandQuantity: 1,
      missingQuantity: 1,
      quantityToBuy: 1,
      costPerUnit: 3.5,
      inventoryItemId: 'hop-1',
      inventoryItemName: 'Citra',
      sourceRecipeIds: ['r1'],
      sourceRecipeNames: ['House IPA'],
      supplier: 'MoreBeer',
      note: null,
    }),
  ]

  it('calculates totals and category groups', () => {
    expect(calculateShoppingCartTotal(items)).toBe(9.8)

    const groups = groupShoppingCartItemsByCategory(items)

    expect(groups).toHaveLength(2)
    expect(groups[0].category).toBe('malt')
    expect(groups[0].subtotal).toBe(6.3)
    expect(groups[1].category).toBe('hop')
    expect(groups[1].subtotal).toBe(3.5)
  })

  it('builds CSV output', () => {
    const csv = buildShoppingCartCsv(items)

    expect(csv).toContain('Category,Ingredient,Unit,Required')
    expect(csv).toContain('malt,Pale 2-Row,lb,10')
    expect(csv).toContain('House IPA')
  })
})

describe('purchase plan conversion', () => {
  it('creates purchase transactions and reports skipped rows', () => {
    const cartItems: ShoppingCartItem[] = [
      makeCartItem({
        matchKey: 'hop:id:hop-1',
        category: 'hop',
        ingredientName: 'Citra',
        unit: 'oz',
        requiredQuantity: 2,
        onHandQuantity: 1,
        missingQuantity: 1,
        quantityToBuy: 1,
        costPerUnit: 3.5,
        inventoryItemId: 'hop-1',
        inventoryItemName: 'Citra',
        sourceRecipeIds: ['r1'],
        sourceRecipeNames: ['House IPA'],
        supplier: 'MoreBeer',
        note: null,
      }),
      makeCartItem({
        matchKey: 'yeast:name:wy3068:pack',
        category: 'yeast',
        ingredientName: 'WY3068',
        unit: 'pack',
        requiredQuantity: 1,
        onHandQuantity: 0,
        missingQuantity: 1,
        quantityToBuy: 1,
        costPerUnit: 8.5,
        inventoryItemId: null,
        inventoryItemName: null,
        sourceRecipeIds: ['r2'],
        sourceRecipeNames: ['Hefeweizen'],
        supplier: 'MoreBeer',
        note: null,
      }),
      makeCartItem({
        matchKey: 'chem:id:chem-1',
        category: 'chem',
        ingredientName: 'Gypsum',
        unit: 'g',
        requiredQuantity: 10,
        onHandQuantity: 10,
        missingQuantity: 0,
        quantityToBuy: 0,
        costPerUnit: 0.02,
        inventoryItemId: 'chem-1',
        inventoryItemName: 'Gypsum',
        sourceRecipeIds: ['r1'],
        sourceRecipeNames: ['House IPA'],
        supplier: 'MoreBeer',
        note: null,
      }),
    ]

    const plan = buildShoppingCartPurchasePlan(cartItems)

    expect(plan.conversions).toHaveLength(1)
    expect(plan.conversions[0].input).toMatchObject({
      itemId: 'hop-1',
      type: 'purchase',
      quantity: 1,
    })

    expect(plan.skipped).toHaveLength(2)
    expect(plan.skipped.some((entry) => entry.reason === 'missing-inventory-item')).toBe(true)
    expect(plan.skipped.some((entry) => entry.reason === 'quantity-is-zero')).toBe(true)
  })
})

describe('shopping cart firestore mapping', () => {
  it('serializes and parses shopping cart documents', () => {
    const createdAt = Timestamp.fromDate(new Date('2026-03-05T09:00:00Z'))
    const updatedAt = Timestamp.fromDate(new Date('2026-03-05T10:00:00Z'))

    const doc = toShoppingCartItemDoc('user-1', {
      matchKey: 'hop:id:hop-1',
      category: 'hop',
      ingredientName: 'Citra',
      unit: 'oz',
      requiredQuantity: 2,
      onHandQuantity: 1,
      missingQuantity: 1,
      quantityToBuy: 1,
      costPerUnit: 3.5,
      inventoryItemId: 'hop-1',
      inventoryItemName: 'Citra',
      sourceRecipeIds: ['r1'],
      sourceRecipeNames: ['House IPA'],
      supplier: 'MoreBeer',
      note: 'urgent',
    })

    const parsed = parseShoppingCartItemDoc('cart-1', {
      ...doc,
      createdAt,
      updatedAt,
    })

    expect(parsed.ownerId).toBe('user-1')
    expect(parsed.createdAt?.toISOString()).toBe('2026-03-05T09:00:00.000Z')
    expect(parsed.updatedAt?.toISOString()).toBe('2026-03-05T10:00:00.000Z')
    expect(parsed.note).toBe('urgent')
  })
})
