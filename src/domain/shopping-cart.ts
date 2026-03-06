import { Timestamp } from 'firebase/firestore'
import { z } from 'zod'

import {
  availableQuantity,
  inventoryCategorySchema,
  type InventoryCategory,
  type InventoryItem,
  type InventoryTransactionCreateInput,
} from '@/domain/inventory'
import {
  convertUnit,
  recipeInputSchema,
  type Recipe,
  type RecipeInput,
} from '@/domain/recipe'

const MAX_AMOUNT = 1_000_000
const EPSILON = 1e-9

const optionalTrimmedText = z.string().trim().max(140, 'Value is too long.').nullable().optional()

export const shoppingCartItemInputSchema = z
  .object({
    matchKey: z.string().trim().min(1, 'Match key is required.').max(256, 'Match key is too long.'),
    category: inventoryCategorySchema,
    ingredientName: z.string().trim().min(1, 'Ingredient name is required.').max(96, 'Ingredient name is too long.'),
    unit: z.string().trim().min(1, 'Unit is required.').max(24, 'Unit is too long.'),
    requiredQuantity: z.number().min(0, 'Required quantity cannot be negative.').max(MAX_AMOUNT, 'Required quantity is too large.'),
    onHandQuantity: z.number().min(0, 'On-hand quantity cannot be negative.').max(MAX_AMOUNT, 'On-hand quantity is too large.'),
    missingQuantity: z.number().min(0, 'Missing quantity cannot be negative.').max(MAX_AMOUNT, 'Missing quantity is too large.'),
    quantityToBuy: z.number().min(0, 'Quantity to buy cannot be negative.').max(MAX_AMOUNT, 'Quantity to buy is too large.'),
    costPerUnit: z.number().min(0, 'Cost per unit cannot be negative.').max(MAX_AMOUNT, 'Cost per unit is too large.'),
    inventoryItemId: z.string().trim().min(1).max(128).nullable().optional(),
    inventoryItemName: z.string().trim().min(1).max(96).nullable().optional(),
    sourceRecipeIds: z.array(z.string().trim().min(1).max(128)).max(128, 'Too many source recipes.').default([]),
    sourceRecipeNames: z.array(z.string().trim().min(1).max(96)).max(128, 'Too many source recipes.').default([]),
    supplier: z.string().trim().max(96, 'Supplier is too long.').nullable().optional(),
    note: optionalTrimmedText,
  })
  .superRefine((input, ctx) => {
    if (input.missingQuantity - input.requiredQuantity > EPSILON) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Missing quantity cannot exceed required quantity.',
        path: ['missingQuantity'],
      })
    }

    if (input.quantityToBuy - input.requiredQuantity > EPSILON) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Quantity to buy cannot exceed required quantity.',
        path: ['quantityToBuy'],
      })
    }
  })

export type ShoppingCartItemInput = z.infer<typeof shoppingCartItemInputSchema>

export interface ShoppingCartItem extends ShoppingCartItemInput {
  id: string
  ownerId: string
  createdAt: Date | null
  updatedAt: Date | null
}

export interface ShoppingCartPurchaseSkip {
  cartItemId: string
  ingredientName: string
  reason: 'missing-inventory-item' | 'quantity-is-zero'
}

export interface ShoppingCartPurchaseConversion {
  cartItemId: string
  ingredientName: string
  input: InventoryTransactionCreateInput
}

export interface ShoppingCartPurchasePlan {
  conversions: ShoppingCartPurchaseConversion[]
  skipped: ShoppingCartPurchaseSkip[]
}

export const CATEGORY_LABELS: Record<InventoryCategory, string> = {
  malt: 'Malts',
  hop: 'Hops',
  yeast: 'Yeasts',
  chem: 'Chemicals',
}

export const DEFAULT_SUPPLIER_BY_CATEGORY: Record<InventoryCategory, string> = {
  malt: 'LHBS',
  hop: 'MoreBeer',
  yeast: 'MoreBeer',
  chem: 'MoreBeer',
}

export interface ShoppingCartCategoryGroup {
  category: InventoryCategory
  label: string
  items: ShoppingCartItem[]
  subtotal: number
}

interface RecipeIngredientRow {
  category: InventoryCategory
  name: string
  quantity: number
  unit: string
  inventoryItemId: string | null
  costPerUnit: number | null
}

const shoppingCartItemDocSchema = z.object({
  ownerId: z.string().trim().min(1),
  matchKey: z.string().trim().min(1),
  category: inventoryCategorySchema,
  ingredientName: z.string(),
  unit: z.string(),
  requiredQuantity: z.number(),
  onHandQuantity: z.number(),
  missingQuantity: z.number(),
  quantityToBuy: z.number(),
  costPerUnit: z.number(),
  inventoryItemId: z.string().nullable().optional(),
  inventoryItemName: z.string().nullable().optional(),
  sourceRecipeIds: z.array(z.string()).optional(),
  sourceRecipeNames: z.array(z.string()).optional(),
  supplier: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  createdAt: z.unknown().optional(),
  updatedAt: z.unknown().optional(),
})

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
  if (value == null) {
    return null
  }

  const normalized = value.trim()
  return normalized.length > 0 ? normalized : null
}

function roundQuantity(value: number): number {
  return Number(value.toFixed(4))
}

function roundMoney(value: number): number {
  return Number(value.toFixed(2))
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase()
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))]
}

function createIngredientRows(recipe: RecipeInput): RecipeIngredientRow[] {
  return [
    ...recipe.malts.map((malt) => ({
      category: 'malt' as const,
      name: malt.name,
      quantity: malt.quantity,
      unit: malt.unit,
      inventoryItemId: malt.inventoryItemId ?? null,
      costPerUnit: malt.costPerUnit ?? null,
    })),
    ...recipe.hops.map((hop) => ({
      category: 'hop' as const,
      name: hop.name,
      quantity: hop.quantity,
      unit: hop.unit,
      inventoryItemId: hop.inventoryItemId ?? null,
      costPerUnit: hop.costPerUnit ?? null,
    })),
    ...recipe.yeasts.map((yeast) => ({
      category: 'yeast' as const,
      name: yeast.name,
      quantity: yeast.quantity,
      unit: yeast.unit,
      inventoryItemId: yeast.inventoryItemId ?? null,
      costPerUnit: yeast.costPerUnit ?? null,
    })),
    ...recipe.chems.map((chem) => ({
      category: 'chem' as const,
      name: chem.name,
      quantity: chem.quantity,
      unit: chem.unit,
      inventoryItemId: chem.inventoryItemId ?? null,
      costPerUnit: chem.costPerUnit ?? null,
    })),
  ]
}

function findLinkedInventoryItem(
  ingredientName: string,
  category: InventoryCategory,
  inventoryItemId: string | null | undefined,
  inventoryItems: InventoryItem[],
): InventoryItem | null {
  if (inventoryItemId) {
    const exactIdMatch = inventoryItems.find((item) => item.id === inventoryItemId)
    if (exactIdMatch) {
      return exactIdMatch
    }
  }

  const normalizedName = normalizeName(ingredientName)

  return (
    inventoryItems.find((item) => item.category === category && normalizeName(item.name) === normalizedName) ??
    null
  )
}

export function buildShoppingCartMatchKey(
  category: InventoryCategory,
  inventoryItemId: string | null | undefined,
  ingredientName: string,
  unit: string,
): string {
  if (inventoryItemId) {
    return `${category}:id:${inventoryItemId}`
  }

  return `${category}:name:${normalizeName(ingredientName)}:${unit.trim().toLowerCase()}`
}

export function buildRecipeShoppingCartLines(
  recipe: Recipe | RecipeInput,
  inventoryItems: InventoryItem[],
  options?: {
    targetBatchSizeGallons?: number
    includeInStock?: boolean
    supplierByCategory?: Partial<Record<InventoryCategory, string>>
  },
): ShoppingCartItemInput[] {
  const parsedRecipe = recipeInputSchema.parse(recipe)
  const includeInStock = options?.includeInStock ?? false
  const targetBatchSize =
    options?.targetBatchSizeGallons != null && options.targetBatchSizeGallons > 0
      ? options.targetBatchSizeGallons
      : parsedRecipe.batchSizeGallons
  const scaleFactor = targetBatchSize / parsedRecipe.batchSizeGallons

  const supplierByCategory: Record<InventoryCategory, string> = {
    ...DEFAULT_SUPPLIER_BY_CATEGORY,
    ...(options?.supplierByCategory ?? {}),
  }

  const lines: ShoppingCartItemInput[] = []

  for (const ingredient of createIngredientRows(parsedRecipe)) {
    const required = roundQuantity(ingredient.quantity * scaleFactor)
    const linkedInventoryItem = findLinkedInventoryItem(
      ingredient.name,
      ingredient.category,
      ingredient.inventoryItemId,
      inventoryItems,
    )

    let unit = ingredient.unit
    let requiredQuantity = required
    let onHandQuantity = 0

    if (linkedInventoryItem) {
      const convertedRequired = convertUnit(required, ingredient.unit, linkedInventoryItem.unit)

      if (convertedRequired != null) {
        unit = linkedInventoryItem.unit
        requiredQuantity = roundQuantity(convertedRequired)
        onHandQuantity = roundQuantity(
          availableQuantity({
            onHand: linkedInventoryItem.onHand,
            reserved: linkedInventoryItem.reserved,
          }),
        )
      }
    }

    const missingQuantity = roundQuantity(Math.max(requiredQuantity - onHandQuantity, 0))

    if (!includeInStock && missingQuantity <= 0) {
      continue
    }

    const line = shoppingCartItemInputSchema.parse({
      matchKey: buildShoppingCartMatchKey(
        ingredient.category,
        linkedInventoryItem?.id ?? ingredient.inventoryItemId,
        ingredient.name,
        unit,
      ),
      category: ingredient.category,
      ingredientName: ingredient.name,
      unit,
      requiredQuantity,
      onHandQuantity,
      missingQuantity,
      quantityToBuy: missingQuantity,
      costPerUnit: roundQuantity(linkedInventoryItem?.costPerUnit ?? ingredient.costPerUnit ?? 0),
      inventoryItemId: linkedInventoryItem?.id ?? ingredient.inventoryItemId ?? null,
      inventoryItemName: linkedInventoryItem?.name ?? null,
      sourceRecipeIds: 'id' in recipe ? [recipe.id] : [],
      sourceRecipeNames: [parsedRecipe.name],
      supplier: supplierByCategory[ingredient.category],
      note: null,
    })

    lines.push(line)
  }

  return lines
}

export function mergeShoppingCartDraftLines(lines: ShoppingCartItemInput[]): ShoppingCartItemInput[] {
  const byMatchKey = new Map<string, ShoppingCartItemInput>()

  for (const line of lines) {
    const existing = byMatchKey.get(line.matchKey)

    if (!existing) {
      byMatchKey.set(line.matchKey, line)
      continue
    }

    const requiredQuantity = roundQuantity(existing.requiredQuantity + line.requiredQuantity)
    const onHandQuantity = roundQuantity(Math.max(existing.onHandQuantity, line.onHandQuantity))
    const missingQuantity = roundQuantity(Math.max(requiredQuantity - onHandQuantity, 0))

    byMatchKey.set(
      line.matchKey,
      shoppingCartItemInputSchema.parse({
        ...existing,
        requiredQuantity,
        onHandQuantity,
        missingQuantity,
        quantityToBuy: missingQuantity,
        costPerUnit: existing.costPerUnit > 0 ? existing.costPerUnit : line.costPerUnit,
        inventoryItemId: existing.inventoryItemId ?? line.inventoryItemId,
        inventoryItemName: existing.inventoryItemName ?? line.inventoryItemName,
        sourceRecipeIds: uniqueStrings([...existing.sourceRecipeIds, ...line.sourceRecipeIds]),
        sourceRecipeNames: uniqueStrings([...existing.sourceRecipeNames, ...line.sourceRecipeNames]),
        supplier: existing.supplier ?? line.supplier,
        note: existing.note ?? line.note,
      }),
    )
  }

  return [...byMatchKey.values()]
}

export function mergeShoppingCartItemWithDraft(
  existingItem: ShoppingCartItem,
  draftLine: ShoppingCartItemInput,
): ShoppingCartItemInput {
  if (existingItem.matchKey !== draftLine.matchKey) {
    throw new Error('Cannot merge shopping cart items with different match keys.')
  }

  const requiredQuantity = roundQuantity(existingItem.requiredQuantity + draftLine.requiredQuantity)
  const onHandQuantity = roundQuantity(Math.max(existingItem.onHandQuantity, draftLine.onHandQuantity))
  const missingQuantity = roundQuantity(Math.max(requiredQuantity - onHandQuantity, 0))

  const manualDelta = roundQuantity(existingItem.quantityToBuy - existingItem.missingQuantity)
  const quantityToBuy = roundQuantity(Math.max(0, Math.min(requiredQuantity, missingQuantity + manualDelta)))

  return shoppingCartItemInputSchema.parse({
    ...existingItem,
    requiredQuantity,
    onHandQuantity,
    missingQuantity,
    quantityToBuy,
    costPerUnit: existingItem.costPerUnit > 0 ? existingItem.costPerUnit : draftLine.costPerUnit,
    inventoryItemId: existingItem.inventoryItemId ?? draftLine.inventoryItemId,
    inventoryItemName: existingItem.inventoryItemName ?? draftLine.inventoryItemName,
    sourceRecipeIds: uniqueStrings([...existingItem.sourceRecipeIds, ...draftLine.sourceRecipeIds]),
    sourceRecipeNames: uniqueStrings([...existingItem.sourceRecipeNames, ...draftLine.sourceRecipeNames]),
    supplier: existingItem.supplier ?? draftLine.supplier,
    note: existingItem.note ?? draftLine.note,
  })
}

export function calculateShoppingCartTotal(items: readonly Pick<ShoppingCartItemInput, 'quantityToBuy' | 'costPerUnit'>[]): number {
  const total = items.reduce((sum, item) => sum + item.quantityToBuy * item.costPerUnit, 0)
  return roundMoney(total)
}

export function groupShoppingCartItemsByCategory(items: ShoppingCartItem[]): ShoppingCartCategoryGroup[] {
  const categories: InventoryCategory[] = ['malt', 'hop', 'yeast', 'chem']

  return categories
    .map((category) => {
      const categoryItems = items
        .filter((item) => item.category === category)
        .sort((a, b) => a.ingredientName.localeCompare(b.ingredientName))

      if (categoryItems.length === 0) {
        return null
      }

      return {
        category,
        label: CATEGORY_LABELS[category],
        items: categoryItems,
        subtotal: calculateShoppingCartTotal(categoryItems),
      }
    })
    .filter((group): group is ShoppingCartCategoryGroup => group !== null)
}

function formatCsvNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(4).replace(/\.0000$/, '').replace(/(\.\d*?)0+$/, '$1')
}

function escapeCsvValue(value: string): string {
  const escaped = value.replaceAll('"', '""')
  return /[",\n]/.test(escaped) ? `"${escaped}"` : escaped
}

export function buildShoppingCartCsv(items: ShoppingCartItem[]): string {
  const headers = [
    'Category',
    'Ingredient',
    'Unit',
    'Required',
    'On Hand',
    'Missing',
    'To Buy',
    'Cost Per Unit',
    'Line Total',
    'Inventory Item',
    'Recipes',
  ]

  const lines = items.map((item) => {
    const recipes = item.sourceRecipeNames.join(' | ')
    const values = [
      item.category,
      item.ingredientName,
      item.unit,
      formatCsvNumber(item.requiredQuantity),
      formatCsvNumber(item.onHandQuantity),
      formatCsvNumber(item.missingQuantity),
      formatCsvNumber(item.quantityToBuy),
      item.costPerUnit.toFixed(4),
      (item.quantityToBuy * item.costPerUnit).toFixed(2),
      item.inventoryItemName ?? '',
      recipes,
    ]

    return values.map((value) => escapeCsvValue(value)).join(',')
  })

  return [headers.join(','), ...lines].join('\n')
}

export function buildShoppingCartPurchasePlan(items: ShoppingCartItem[]): ShoppingCartPurchasePlan {
  const conversions: ShoppingCartPurchaseConversion[] = []
  const skipped: ShoppingCartPurchaseSkip[] = []

  for (const item of items) {
    if (item.quantityToBuy <= 0) {
      skipped.push({
        cartItemId: item.id,
        ingredientName: item.ingredientName,
        reason: 'quantity-is-zero',
      })
      continue
    }

    if (!item.inventoryItemId) {
      skipped.push({
        cartItemId: item.id,
        ingredientName: item.ingredientName,
        reason: 'missing-inventory-item',
      })
      continue
    }

    const notePrefix = item.sourceRecipeNames.length > 0 ? `Shopping cart (${item.sourceRecipeNames.join(', ')})` : 'Shopping cart'

    conversions.push({
      cartItemId: item.id,
      ingredientName: item.ingredientName,
      input: {
        itemId: item.inventoryItemId,
        type: 'purchase',
        quantity: roundQuantity(item.quantityToBuy),
        note: notePrefix,
      },
    })
  }

  return { conversions, skipped }
}

export function parseShoppingCartItemDoc(id: string, data: unknown): ShoppingCartItem {
  const parsedDoc = shoppingCartItemDocSchema.parse(data)

  const parsedInput = shoppingCartItemInputSchema.parse({
    matchKey: parsedDoc.matchKey,
    category: parsedDoc.category,
    ingredientName: parsedDoc.ingredientName,
    unit: parsedDoc.unit,
    requiredQuantity: parsedDoc.requiredQuantity,
    onHandQuantity: parsedDoc.onHandQuantity,
    missingQuantity: parsedDoc.missingQuantity,
    quantityToBuy: parsedDoc.quantityToBuy,
    costPerUnit: parsedDoc.costPerUnit,
    inventoryItemId: normalizeNullableText(parsedDoc.inventoryItemId),
    inventoryItemName: normalizeNullableText(parsedDoc.inventoryItemName),
    sourceRecipeIds: uniqueStrings(parsedDoc.sourceRecipeIds ?? []),
    sourceRecipeNames: uniqueStrings(parsedDoc.sourceRecipeNames ?? []),
    supplier: normalizeNullableText(parsedDoc.supplier),
    note: normalizeNullableText(parsedDoc.note),
  })

  return {
    id,
    ownerId: parsedDoc.ownerId,
    ...parsedInput,
    createdAt: parseDate(parsedDoc.createdAt),
    updatedAt: parseDate(parsedDoc.updatedAt),
  }
}

export function toShoppingCartItemDoc(ownerId: string, input: ShoppingCartItemInput) {
  const parsed = shoppingCartItemInputSchema.parse(input)

  return {
    ownerId,
    matchKey: parsed.matchKey,
    category: parsed.category,
    ingredientName: parsed.ingredientName,
    unit: parsed.unit,
    requiredQuantity: roundQuantity(parsed.requiredQuantity),
    onHandQuantity: roundQuantity(parsed.onHandQuantity),
    missingQuantity: roundQuantity(parsed.missingQuantity),
    quantityToBuy: roundQuantity(parsed.quantityToBuy),
    costPerUnit: roundQuantity(parsed.costPerUnit),
    inventoryItemId: normalizeNullableText(parsed.inventoryItemId),
    inventoryItemName: normalizeNullableText(parsed.inventoryItemName),
    sourceRecipeIds: uniqueStrings(parsed.sourceRecipeIds),
    sourceRecipeNames: uniqueStrings(parsed.sourceRecipeNames),
    supplier: normalizeNullableText(parsed.supplier),
    note: normalizeNullableText(parsed.note),
  }
}
