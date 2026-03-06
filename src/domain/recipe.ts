import { Timestamp } from 'firebase/firestore'
import { z } from 'zod'

const MAX_AMOUNT = 1_000_000
const GALLON_TO_LITER = 3.785411784

const optionalTrimmedText = z.string().trim().max(280, 'Value is too long.').nullable().optional()
const optionalId = z.string().trim().min(1).max(128).nullable().optional()

export const recipeIngredientCategorySchema = z.enum(['malt', 'hop', 'yeast', 'chem'])
export type RecipeIngredientCategory = z.infer<typeof recipeIngredientCategorySchema>

export const recipeBrewabilityStatusSchema = z.enum(['brewable', 'with-swaps', 'missing'])
export type RecipeBrewabilityStatus = z.infer<typeof recipeBrewabilityStatusSchema>

const recipeTagSchema = z.string().trim().min(1, 'Tag cannot be empty.').max(24, 'Tag must be 24 characters or less.')

export const recipeMaltInputSchema = z.object({
  name: z.string().trim().min(1, 'Malt name is required.').max(96, 'Malt name must be 96 characters or less.'),
  quantity: z.number().positive('Malt quantity must be greater than zero.').max(MAX_AMOUNT, 'Malt quantity is too large.'),
  unit: z.string().trim().min(1, 'Malt unit is required.').max(24, 'Malt unit is too long.'),
  potentialPpg: z.number().min(20, 'Potential PPG is too low.').max(50, 'Potential PPG is too high.'),
  colorLovibond: z.number().min(0, 'Color cannot be negative.').max(MAX_AMOUNT, 'Color is too large.'),
  inventoryItemId: optionalId,
  costPerUnit: z.number().min(0, 'Cost per unit cannot be negative.').max(MAX_AMOUNT, 'Cost per unit is too large.').nullable().optional(),
})

export type RecipeMaltInput = z.infer<typeof recipeMaltInputSchema>

export const recipeHopInputSchema = z.object({
  name: z.string().trim().min(1, 'Hop name is required.').max(96, 'Hop name must be 96 characters or less.'),
  quantity: z.number().positive('Hop quantity must be greater than zero.').max(MAX_AMOUNT, 'Hop quantity is too large.'),
  unit: z.string().trim().min(1, 'Hop unit is required.').max(24, 'Hop unit is too long.'),
  alphaAcidPercent: z
    .number()
    .min(0, 'Alpha acid cannot be negative.')
    .max(30, 'Alpha acid percent is unrealistically high.')
    .nullable()
    .optional(),
  boilTimeMinutes: z.number().min(0, 'Boil time cannot be negative.').max(240, 'Boil time is too large.'),
  use: z.string().trim().max(48, 'Hop use label is too long.').nullable().optional(),
  inventoryItemId: optionalId,
  costPerUnit: z.number().min(0, 'Cost per unit cannot be negative.').max(MAX_AMOUNT, 'Cost per unit is too large.').nullable().optional(),
})

export type RecipeHopInput = z.infer<typeof recipeHopInputSchema>

export const recipeYeastInputSchema = z.object({
  name: z.string().trim().min(1, 'Yeast name is required.').max(96, 'Yeast name must be 96 characters or less.'),
  quantity: z.number().positive('Yeast quantity must be greater than zero.').max(MAX_AMOUNT, 'Yeast quantity is too large.'),
  unit: z.string().trim().min(1, 'Yeast unit is required.').max(24, 'Yeast unit is too long.'),
  attenuationPercent: z.number().min(40, 'Attenuation is unrealistically low.').max(100, 'Attenuation cannot exceed 100%.').nullable().optional(),
  inventoryItemId: optionalId,
  costPerUnit: z.number().min(0, 'Cost per unit cannot be negative.').max(MAX_AMOUNT, 'Cost per unit is too large.').nullable().optional(),
})

export type RecipeYeastInput = z.infer<typeof recipeYeastInputSchema>

export const recipeChemInputSchema = z.object({
  name: z.string().trim().min(1, 'Chemical name is required.').max(96, 'Chemical name must be 96 characters or less.'),
  quantity: z.number().positive('Chemical quantity must be greater than zero.').max(MAX_AMOUNT, 'Chemical quantity is too large.'),
  unit: z.string().trim().min(1, 'Chemical unit is required.').max(24, 'Chemical unit is too long.'),
  inventoryItemId: optionalId,
  costPerUnit: z.number().min(0, 'Cost per unit cannot be negative.').max(MAX_AMOUNT, 'Cost per unit is too large.').nullable().optional(),
})

export type RecipeChemInput = z.infer<typeof recipeChemInputSchema>

export const recipeInputSchema = z.object({
  name: z.string().trim().min(1, 'Recipe name is required.').max(96, 'Recipe name must be 96 characters or less.'),
  style: z.string().trim().min(1, 'Beer style is required.').max(96, 'Beer style must be 96 characters or less.'),
  tags: z.array(recipeTagSchema).max(12, 'You can add up to 12 tags.').default([]),
  batchSizeGallons: z.number().positive('Batch size must be greater than zero.').max(100, 'Batch size is too large.'),
  brewhouseEfficiencyPercent: z.number().min(40, 'Efficiency is unrealistically low.').max(100, 'Efficiency cannot exceed 100%.').default(72),
  attenuationPercent: z.number().min(40, 'Attenuation is unrealistically low.').max(100, 'Attenuation cannot exceed 100%.').default(75),
  malts: z.array(recipeMaltInputSchema).max(32, 'Too many malts.').default([]),
  hops: z.array(recipeHopInputSchema).max(48, 'Too many hop additions.').default([]),
  yeasts: z.array(recipeYeastInputSchema).max(12, 'Too many yeast additions.').default([]),
  chems: z.array(recipeChemInputSchema).max(32, 'Too many chemistry additions.').default([]),
  notes: optionalTrimmedText,
})

export type RecipeInput = z.infer<typeof recipeInputSchema>

export interface Recipe extends RecipeInput {
  id: string
  ownerId: string
  createdAt: Date | null
  updatedAt: Date | null
}

export interface RecipeInventoryItemSnapshot {
  id: string
  name: string
  category: RecipeIngredientCategory
  unit: string
  onHand: number
  reserved: number
  costPerUnit: number
  alphaAcidPercent: number | null
  colorLovibond: number | null
}

export interface RecipeIngredientAvailability {
  category: RecipeIngredientCategory
  ingredientName: string
  required: number
  available: number
  unit: string
  inventoryItemName: string | null
}

export interface RecipeSubstitution {
  ingredientName: string
  swapName: string
  match: 'High' | 'Good'
  note: string
}

export interface RecipeBrewabilityResult {
  status: RecipeBrewabilityStatus
  shortages: RecipeIngredientAvailability[]
  substitutions: RecipeSubstitution[]
}

export interface RecipeComputedMetrics {
  batchSizeGallons: number
  scaleFactor: number
  og: number
  fg: number
  abv: number
  ibu: number
  srm: number
  ebc: number
  costPerBatch: number
  costPerLiter: number
}

export const DEFAULT_RECIPE_VALUES: RecipeInput = {
  name: '',
  style: '',
  tags: [],
  batchSizeGallons: 5.5,
  brewhouseEfficiencyPercent: 72,
  attenuationPercent: 75,
  malts: [],
  hops: [],
  yeasts: [],
  chems: [],
  notes: null,
}

const recipeDocSchema = z.object({
  ownerId: z.string().min(1),
  name: z.string(),
  style: z.string(),
  tags: z.array(z.string()).optional(),
  batchSizeGallons: z.number(),
  brewhouseEfficiencyPercent: z.number().optional(),
  attenuationPercent: z.number().optional(),
  malts: z.array(recipeMaltInputSchema).optional(),
  hops: z.array(recipeHopInputSchema).optional(),
  yeasts: z.array(recipeYeastInputSchema).optional(),
  chems: z.array(recipeChemInputSchema).optional(),
  notes: z.string().nullable().optional(),
  createdAt: z.unknown().optional(),
  updatedAt: z.unknown().optional(),
})

const WEIGHT_TO_G: Record<string, number> = {
  g: 1,
  gram: 1,
  grams: 1,
  kg: 1000,
  kilogram: 1000,
  kilograms: 1000,
  oz: 28.349523125,
  ounce: 28.349523125,
  ounces: 28.349523125,
  lb: 453.59237,
  lbs: 453.59237,
  pound: 453.59237,
  pounds: 453.59237,
}

const VOLUME_TO_ML: Record<string, number> = {
  ml: 1,
  milliliter: 1,
  milliliters: 1,
  l: 1000,
  liter: 1000,
  liters: 1000,
  gal: 3785.411784,
  gallon: 3785.411784,
  gallons: 3785.411784,
}

const COUNT_UNITS: Record<string, string> = {
  pack: 'pack',
  packs: 'pack',
  vial: 'vial',
  vials: 'vial',
  packet: 'packet',
  packets: 'packet',
  each: 'each',
  unit: 'unit',
  units: 'unit',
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

function round(value: number, decimals = 4): number {
  const factor = 10 ** decimals
  return Math.round((value + Number.EPSILON) * factor) / factor
}

function normalizeUnit(unit: string): string {
  return unit.trim().toLowerCase()
}

function normalizeNullableText(value: string | null | undefined): string | null {
  if (value == null) {
    return null
  }

  const normalized = value.trim()
  return normalized.length > 0 ? normalized : null
}

function normalizeTags(tags: string[]): string[] {
  const deduped = new Set<string>()

  for (const tag of tags) {
    const normalized = tag.trim().toLowerCase()
    if (normalized) {
      deduped.add(normalized)
    }
  }

  return [...deduped]
}

function availableQuantity(item: RecipeInventoryItemSnapshot): number {
  return round(Math.max(0, item.onHand - item.reserved))
}

export function convertUnit(quantity: number, fromUnit: string, toUnit: string): number | null {
  const from = normalizeUnit(fromUnit)
  const to = normalizeUnit(toUnit)

  if (from === to) {
    return quantity
  }

  if (from in WEIGHT_TO_G && to in WEIGHT_TO_G) {
    const grams = quantity * WEIGHT_TO_G[from]
    return grams / WEIGHT_TO_G[to]
  }

  if (from in VOLUME_TO_ML && to in VOLUME_TO_ML) {
    const milliliters = quantity * VOLUME_TO_ML[from]
    return milliliters / VOLUME_TO_ML[to]
  }

  const fromCount = COUNT_UNITS[from]
  const toCount = COUNT_UNITS[to]
  if (fromCount && toCount && fromCount === toCount) {
    return quantity
  }

  return null
}

function findLinkedInventoryItem(
  ingredientName: string,
  category: RecipeIngredientCategory,
  inventoryItemId: string | null | undefined,
  inventoryItems: RecipeInventoryItemSnapshot[],
): RecipeInventoryItemSnapshot | null {
  if (inventoryItemId) {
    const exactIdMatch = inventoryItems.find((item) => item.id === inventoryItemId)
    if (exactIdMatch) {
      return exactIdMatch
    }
  }

  const normalizedName = ingredientName.trim().toLowerCase()
  return (
    inventoryItems.find(
      (item) =>
        item.category === category &&
        item.name.trim().toLowerCase() === normalizedName,
    ) ?? null
  )
}

function scaleQuantity(quantity: number, sourceBatchSize: number, targetBatchSize: number): number {
  if (sourceBatchSize <= 0 || targetBatchSize <= 0) {
    return 0
  }

  return quantity * (targetBatchSize / sourceBatchSize)
}

function ingredientCostContribution(
  category: RecipeIngredientCategory,
  ingredientName: string,
  ingredientQuantity: number,
  ingredientUnit: string,
  inventoryItemId: string | null | undefined,
  ingredientCostPerUnit: number | null | undefined,
  inventoryItems: RecipeInventoryItemSnapshot[],
): number {
  const linkedItem = findLinkedInventoryItem(ingredientName, category, inventoryItemId, inventoryItems)

  if (linkedItem) {
    const convertedQty = convertUnit(ingredientQuantity, ingredientUnit, linkedItem.unit)
    if (convertedQty != null) {
      return convertedQty * linkedItem.costPerUnit
    }
  }

  if (ingredientCostPerUnit != null) {
    return ingredientQuantity * ingredientCostPerUnit
  }

  return 0
}

function estimateAbv(og: number, fg: number): number {
  return (og - fg) * 131.25
}

function sgToPlato(sg: number): number {
  return -616.868 + 1111.14 * sg - 630.272 * sg * sg + 135.997 * sg * sg * sg
}

export function calcTinsethIbuContribution(alphaAcidPercent: number, hopOz: number, wortGallons: number, og: number, boilMinutes: number): number {
  if (wortGallons <= 0) {
    return 0
  }

  const bignessFactor = 1.65 * Math.pow(0.000125, og - 1)
  const boilTimeFactor = (1 - Math.exp(-0.04 * boilMinutes)) / 4.15
  const utilization = bignessFactor * boilTimeFactor

  return ((alphaAcidPercent / 100) * hopOz * 7490 * utilization) / wortGallons
}

export function srmToHex(srm: number): string {
  const clamped = Math.max(1, Math.min(40, Math.round(srm)))
  const map: Record<number, string> = {
    1: '#FFE699',
    2: '#FFD878',
    3: '#FFCA5A',
    4: '#FFBF42',
    5: '#FBB123',
    6: '#F8A600',
    7: '#F39C00',
    8: '#EA8F00',
    9: '#E58500',
    10: '#DE7C00',
    11: '#D77200',
    12: '#CF6900',
    13: '#CB6200',
    14: '#C35900',
    15: '#BB5100',
    16: '#B54C00',
    17: '#B04500',
    18: '#A63E00',
    19: '#A13700',
    20: '#9B3200',
    24: '#8D2200',
    29: '#7C1A00',
    35: '#6B1200',
    40: '#5A0C00',
  }

  if (clamped in map) {
    return map[clamped]
  }

  const nearest = Object.keys(map)
    .map((value) => Number(value))
    .sort((a, b) => Math.abs(a - clamped) - Math.abs(b - clamped))[0]

  return map[nearest]
}

export function formatSpecificGravity(value: number): string {
  return round(value, 3).toFixed(3)
}

export function formatPlato(value: number): string {
  return `${round(sgToPlato(value), 1).toFixed(1)}°P`
}

export function calculateRecipeMetrics(
  recipe: RecipeInput,
  inventoryItems: RecipeInventoryItemSnapshot[],
  targetBatchSizeGallons: number = recipe.batchSizeGallons,
): RecipeComputedMetrics {
  const parsedRecipe = recipeInputSchema.parse(recipe)
  const batchSizeGallons = targetBatchSizeGallons > 0 ? targetBatchSizeGallons : parsedRecipe.batchSizeGallons
  const scaleFactor = batchSizeGallons / parsedRecipe.batchSizeGallons

  const efficiency = parsedRecipe.brewhouseEfficiencyPercent / 100
  const attenuation = parsedRecipe.attenuationPercent / 100

  let totalGravityPoints = 0

  for (const malt of parsedRecipe.malts) {
    const qtyScaled = malt.quantity * scaleFactor
    const pounds = convertUnit(qtyScaled, malt.unit, 'lb')

    if (pounds == null) {
      continue
    }

    totalGravityPoints += pounds * malt.potentialPpg
  }

  const gravityPointsPerGallon = batchSizeGallons > 0 ? (totalGravityPoints * efficiency) / batchSizeGallons : 0
  const og = round(1 + gravityPointsPerGallon / 1000, 3)

  const fgPoints = gravityPointsPerGallon * (1 - attenuation)
  const fg = round(1 + fgPoints / 1000, 3)

  const abv = round(estimateAbv(og, fg), 1)

  let ibu = 0

  for (const hop of parsedRecipe.hops) {
    const qtyScaled = hop.quantity * scaleFactor
    const ounces = convertUnit(qtyScaled, hop.unit, 'oz')

    if (ounces == null) {
      continue
    }

    const fallbackInventory = findLinkedInventoryItem(hop.name, 'hop', hop.inventoryItemId, inventoryItems)
    const alphaAcidPercent = hop.alphaAcidPercent ?? fallbackInventory?.alphaAcidPercent ?? 0

    ibu += calcTinsethIbuContribution(alphaAcidPercent, ounces, batchSizeGallons, og, hop.boilTimeMinutes)
  }

  let mcu = 0

  for (const malt of parsedRecipe.malts) {
    const qtyScaled = malt.quantity * scaleFactor
    const pounds = convertUnit(qtyScaled, malt.unit, 'lb')

    if (pounds == null || batchSizeGallons <= 0) {
      continue
    }

    mcu += (pounds * malt.colorLovibond) / batchSizeGallons
  }

  const srm = mcu > 0 ? round(1.4922 * Math.pow(mcu, 0.6859), 1) : 0
  const ebc = round(srm * 1.97, 1)

  let costTotal = 0

  for (const malt of parsedRecipe.malts) {
    const qtyScaled = malt.quantity * scaleFactor
    costTotal += ingredientCostContribution(
      'malt',
      malt.name,
      qtyScaled,
      malt.unit,
      malt.inventoryItemId,
      malt.costPerUnit,
      inventoryItems,
    )
  }

  for (const hop of parsedRecipe.hops) {
    const qtyScaled = hop.quantity * scaleFactor
    costTotal += ingredientCostContribution(
      'hop',
      hop.name,
      qtyScaled,
      hop.unit,
      hop.inventoryItemId,
      hop.costPerUnit,
      inventoryItems,
    )
  }

  for (const yeast of parsedRecipe.yeasts) {
    const qtyScaled = yeast.quantity * scaleFactor
    costTotal += ingredientCostContribution(
      'yeast',
      yeast.name,
      qtyScaled,
      yeast.unit,
      yeast.inventoryItemId,
      yeast.costPerUnit,
      inventoryItems,
    )
  }

  for (const chem of parsedRecipe.chems) {
    const qtyScaled = chem.quantity * scaleFactor
    costTotal += ingredientCostContribution(
      'chem',
      chem.name,
      qtyScaled,
      chem.unit,
      chem.inventoryItemId,
      chem.costPerUnit,
      inventoryItems,
    )
  }

  const costPerBatch = round(costTotal, 2)

  const liters = batchSizeGallons * GALLON_TO_LITER
  const costPerLiter = liters > 0 ? round(costPerBatch / liters, 2) : 0

  return {
    batchSizeGallons: round(batchSizeGallons, 2),
    scaleFactor: round(scaleFactor, 4),
    og,
    fg,
    abv,
    ibu: round(ibu, 1),
    srm,
    ebc,
    costPerBatch,
    costPerLiter,
  }
}

function matchScoreForSubstitution(
  category: RecipeIngredientCategory,
  ingredient: { alphaAcidPercent?: number | null; colorLovibond?: number | null },
  candidate: RecipeInventoryItemSnapshot,
): 'High' | 'Good' {
  if (category === 'hop' && ingredient.alphaAcidPercent != null && candidate.alphaAcidPercent != null) {
    return Math.abs(ingredient.alphaAcidPercent - candidate.alphaAcidPercent) <= 2 ? 'High' : 'Good'
  }

  if (category === 'malt' && ingredient.colorLovibond != null && candidate.colorLovibond != null) {
    return Math.abs(ingredient.colorLovibond - candidate.colorLovibond) <= 6 ? 'High' : 'Good'
  }

  if (category === 'yeast') {
    return 'High'
  }

  return 'Good'
}

function substitutionNote(category: RecipeIngredientCategory, ingredientName: string, swapName: string): string {
  if (category === 'hop') {
    return `${swapName} keeps bitterness close to ${ingredientName}.`
  }

  if (category === 'malt') {
    return `${swapName} provides a similar color contribution.`
  }

  if (category === 'yeast') {
    return `${swapName} offers a comparable fermentation profile.`
  }

  return `${swapName} can replace ${ingredientName} for this batch.`
}

function buildSubstitutionSuggestions(
  shortage: RecipeIngredientAvailability,
  ingredient: { alphaAcidPercent?: number | null; colorLovibond?: number | null },
  inventoryItems: RecipeInventoryItemSnapshot[],
): RecipeSubstitution[] {
  const normalizedIngredientName = shortage.ingredientName.trim().toLowerCase()

  const alternatives = inventoryItems
    .filter((item) => {
      if (item.category !== shortage.category) {
        return false
      }

      if (item.name.trim().toLowerCase() === normalizedIngredientName) {
        return false
      }

      const convertedRequired = convertUnit(shortage.required, shortage.unit, item.unit)
      if (convertedRequired == null) {
        return false
      }

      return availableQuantity(item) >= convertedRequired
    })
    .sort((a, b) => availableQuantity(b) - availableQuantity(a))
    .slice(0, 2)

  return alternatives.map((candidate) => ({
    ingredientName: shortage.ingredientName,
    swapName: candidate.name,
    match: matchScoreForSubstitution(shortage.category, ingredient, candidate),
    note: substitutionNote(shortage.category, shortage.ingredientName, candidate.name),
  }))
}

export function calculateRecipeBrewability(
  recipe: RecipeInput,
  inventoryItems: RecipeInventoryItemSnapshot[],
  targetBatchSizeGallons: number = recipe.batchSizeGallons,
): RecipeBrewabilityResult {
  const parsedRecipe = recipeInputSchema.parse(recipe)
  const scaleFactor = targetBatchSizeGallons > 0 ? targetBatchSizeGallons / parsedRecipe.batchSizeGallons : 1

  const shortages: RecipeIngredientAvailability[] = []
  const allSubstitutions: RecipeSubstitution[] = []

  const inspectIngredient = (
    category: RecipeIngredientCategory,
    ingredient: {
      name: string
      quantity: number
      unit: string
      inventoryItemId?: string | null
      alphaAcidPercent?: number | null
      colorLovibond?: number | null
    },
  ) => {
    const required = round(ingredient.quantity * scaleFactor, 4)
    const linkedItem = findLinkedInventoryItem(ingredient.name, category, ingredient.inventoryItemId, inventoryItems)

    if (!linkedItem) {
      shortages.push({
        category,
        ingredientName: ingredient.name,
        required,
        available: 0,
        unit: ingredient.unit,
        inventoryItemName: null,
      })
      return
    }

    const requiredInInventoryUnit = convertUnit(required, ingredient.unit, linkedItem.unit)
    const available = availableQuantity(linkedItem)

    if (requiredInInventoryUnit == null || available < requiredInInventoryUnit) {
      shortages.push({
        category,
        ingredientName: ingredient.name,
        required,
        available,
        unit: linkedItem.unit,
        inventoryItemName: linkedItem.name,
      })
    }
  }

  for (const malt of parsedRecipe.malts) {
    inspectIngredient('malt', malt)
  }

  for (const hop of parsedRecipe.hops) {
    inspectIngredient('hop', hop)
  }

  for (const yeast of parsedRecipe.yeasts) {
    inspectIngredient('yeast', yeast)
  }

  for (const chem of parsedRecipe.chems) {
    inspectIngredient('chem', chem)
  }

  if (shortages.length === 0) {
    return {
      status: 'brewable',
      shortages: [],
      substitutions: [],
    }
  }

  const ingredientRows = [
    ...parsedRecipe.malts.map((row) => ({ category: 'malt' as const, ...row })),
    ...parsedRecipe.hops.map((row) => ({ category: 'hop' as const, ...row })),
    ...parsedRecipe.yeasts.map((row) => ({ category: 'yeast' as const, ...row })),
    ...parsedRecipe.chems.map((row) => ({ category: 'chem' as const, ...row })),
  ]

  for (const shortage of shortages) {
    const ingredient = ingredientRows.find(
      (row) => row.category === shortage.category && row.name.trim().toLowerCase() === shortage.ingredientName.trim().toLowerCase(),
    )

    const ingredientTraits: { alphaAcidPercent?: number | null; colorLovibond?: number | null } = {
      alphaAcidPercent:
        ingredient && 'alphaAcidPercent' in ingredient
          ? ingredient.alphaAcidPercent
          : undefined,
      colorLovibond:
        ingredient && 'colorLovibond' in ingredient
          ? ingredient.colorLovibond
          : undefined,
    }

    const substitutions = buildSubstitutionSuggestions(shortage, ingredientTraits, inventoryItems)
    allSubstitutions.push(...substitutions)
  }

  const substitutionCoverage = new Set(allSubstitutions.map((sub) => `${sub.ingredientName.toLowerCase()}`))
  const hasSwapForEveryShortage = shortages.every((shortage) => substitutionCoverage.has(shortage.ingredientName.toLowerCase()))

  return {
    status: hasSwapForEveryShortage ? 'with-swaps' : 'missing',
    shortages,
    substitutions: allSubstitutions,
  }
}

export function parseRecipeDoc(id: string, data: unknown): Recipe {
  const parsedDoc = recipeDocSchema.parse(data)

  const parsedInput = recipeInputSchema.parse({
    name: parsedDoc.name,
    style: parsedDoc.style,
    tags: normalizeTags(parsedDoc.tags ?? []),
    batchSizeGallons: parsedDoc.batchSizeGallons,
    brewhouseEfficiencyPercent: parsedDoc.brewhouseEfficiencyPercent ?? 72,
    attenuationPercent: parsedDoc.attenuationPercent ?? 75,
    malts: parsedDoc.malts ?? [],
    hops: parsedDoc.hops ?? [],
    yeasts: parsedDoc.yeasts ?? [],
    chems: parsedDoc.chems ?? [],
    notes: normalizeNullableText(parsedDoc.notes),
  })

  return {
    id,
    ownerId: parsedDoc.ownerId,
    ...parsedInput,
    createdAt: parseDate(parsedDoc.createdAt),
    updatedAt: parseDate(parsedDoc.updatedAt),
  }
}

export function toRecipeDoc(ownerId: string, input: RecipeInput) {
  const parsed = recipeInputSchema.parse(input)

  return {
    ownerId,
    name: parsed.name,
    style: parsed.style,
    tags: normalizeTags(parsed.tags),
    batchSizeGallons: round(parsed.batchSizeGallons, 2),
    brewhouseEfficiencyPercent: round(parsed.brewhouseEfficiencyPercent, 2),
    attenuationPercent: round(parsed.attenuationPercent, 2),
    malts: parsed.malts.map((malt) => ({
      name: malt.name,
      quantity: round(malt.quantity, 4),
      unit: malt.unit,
      potentialPpg: round(malt.potentialPpg, 2),
      colorLovibond: round(malt.colorLovibond, 2),
      inventoryItemId: normalizeNullableText(malt.inventoryItemId),
      costPerUnit: malt.costPerUnit == null ? null : round(malt.costPerUnit, 4),
    })),
    hops: parsed.hops.map((hop) => ({
      name: hop.name,
      quantity: round(hop.quantity, 4),
      unit: hop.unit,
      alphaAcidPercent: hop.alphaAcidPercent == null ? null : round(hop.alphaAcidPercent, 2),
      boilTimeMinutes: round(hop.boilTimeMinutes, 2),
      use: normalizeNullableText(hop.use),
      inventoryItemId: normalizeNullableText(hop.inventoryItemId),
      costPerUnit: hop.costPerUnit == null ? null : round(hop.costPerUnit, 4),
    })),
    yeasts: parsed.yeasts.map((yeast) => ({
      name: yeast.name,
      quantity: round(yeast.quantity, 4),
      unit: yeast.unit,
      attenuationPercent: yeast.attenuationPercent == null ? null : round(yeast.attenuationPercent, 2),
      inventoryItemId: normalizeNullableText(yeast.inventoryItemId),
      costPerUnit: yeast.costPerUnit == null ? null : round(yeast.costPerUnit, 4),
    })),
    chems: parsed.chems.map((chem) => ({
      name: chem.name,
      quantity: round(chem.quantity, 4),
      unit: chem.unit,
      inventoryItemId: normalizeNullableText(chem.inventoryItemId),
      costPerUnit: chem.costPerUnit == null ? null : round(chem.costPerUnit, 4),
    })),
    notes: normalizeNullableText(parsed.notes),
  }
}

export function scaleRecipeToBatchSize(recipe: RecipeInput, targetBatchSizeGallons: number): RecipeInput {
  const parsed = recipeInputSchema.parse(recipe)
  const batchSize = targetBatchSizeGallons > 0 ? targetBatchSizeGallons : parsed.batchSizeGallons

  return {
    ...parsed,
    batchSizeGallons: batchSize,
    malts: parsed.malts.map((malt) => ({
      ...malt,
      quantity: round(scaleQuantity(malt.quantity, parsed.batchSizeGallons, batchSize), 4),
    })),
    hops: parsed.hops.map((hop) => ({
      ...hop,
      quantity: round(scaleQuantity(hop.quantity, parsed.batchSizeGallons, batchSize), 4),
    })),
    yeasts: parsed.yeasts.map((yeast) => ({
      ...yeast,
      quantity: round(scaleQuantity(yeast.quantity, parsed.batchSizeGallons, batchSize), 4),
    })),
    chems: parsed.chems.map((chem) => ({
      ...chem,
      quantity: round(scaleQuantity(chem.quantity, parsed.batchSizeGallons, batchSize), 4),
    })),
  }
}
