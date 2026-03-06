import { Timestamp } from 'firebase/firestore'
import { z } from 'zod'

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MAX_AMOUNT = 1_000_000

const optionalTrimmedText = z.string().trim().max(96, 'Value is too long.').nullable().optional()

export const inventoryCategorySchema = z.enum(['malt', 'hop', 'yeast', 'chem'])
export type InventoryCategory = z.infer<typeof inventoryCategorySchema>

export const inventoryTransactionTypeSchema = z.enum(['purchase', 'reserve', 'consume', 'return', 'waste'])
export type InventoryTransactionType = z.infer<typeof inventoryTransactionTypeSchema>

export const inventoryItemInputSchema = z
  .object({
    category: inventoryCategorySchema,
    name: z.string().trim().min(1, 'Item name is required.').max(96, 'Item name must be 96 characters or less.'),
    unit: z.string().trim().min(1, 'Unit is required.').max(24, 'Unit must be 24 characters or less.'),
    onHand: z.number().min(0, 'On-hand quantity cannot be negative.').max(MAX_AMOUNT, 'On-hand quantity is too large.'),
    reserved: z.number().min(0, 'Reserved quantity cannot be negative.').max(MAX_AMOUNT, 'Reserved quantity is too large.'),
    lowThreshold: z.number().min(0, 'Low threshold cannot be negative.').max(MAX_AMOUNT, 'Low threshold is too large.'),
    costPerUnit: z.number().min(0, 'Cost per unit cannot be negative.').max(MAX_AMOUNT, 'Cost per unit is too large.'),
    location: z.string().trim().max(96, 'Location is too long.').nullable().optional(),
    expiryDate: z
      .string()
      .regex(ISO_DATE_PATTERN, 'Expiry date must use YYYY-MM-DD format.')
      .nullable()
      .optional(),
    brand: optionalTrimmedText,
    form: optionalTrimmedText,
    ingredientType: optionalTrimmedText,
    use: optionalTrimmedText,
    alphaAcidPercent: z.number().min(0, 'Alpha acid cannot be negative.').max(100, 'Alpha acid cannot exceed 100%.').nullable().optional(),
    colorLovibond: z.number().min(0, 'Color cannot be negative.').max(MAX_AMOUNT, 'Color value is too large.').nullable().optional(),
  })
  .superRefine((input, ctx) => {
    if (input.reserved > input.onHand) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Reserved quantity cannot exceed on-hand quantity.',
        path: ['reserved'],
      })
    }
  })

export type InventoryItemInput = z.infer<typeof inventoryItemInputSchema>

export const DEFAULT_INVENTORY_ITEM_VALUES: InventoryItemInput = {
  category: 'malt',
  name: '',
  unit: 'lb',
  onHand: 0,
  reserved: 0,
  lowThreshold: 0,
  costPerUnit: 0,
  location: null,
  expiryDate: null,
  brand: null,
  form: null,
  ingredientType: null,
  use: null,
  alphaAcidPercent: null,
  colorLovibond: null,
}

export interface InventoryItem extends InventoryItemInput {
  id: string
  ownerId: string
  createdAt: Date | null
  updatedAt: Date | null
}

export const inventoryTransactionCreateInputSchema = z.object({
  itemId: z.string().trim().min(1, 'Item id is required.'),
  type: inventoryTransactionTypeSchema,
  quantity: z.number().positive('Quantity must be greater than zero.').max(MAX_AMOUNT, 'Quantity is too large.'),
  note: z.string().trim().max(140, 'Note must be 140 characters or less.').nullable().optional(),
})

export type InventoryTransactionCreateInput = z.infer<typeof inventoryTransactionCreateInputSchema>

export interface InventoryQuantityState {
  onHand: number
  reserved: number
}

export interface InventoryQuantityDelta {
  deltaOnHand: number
  deltaReserved: number
}

export interface InventoryTransaction {
  id: string
  ownerId: string
  itemId: string
  itemName: string
  itemUnit: string
  category: InventoryCategory
  type: InventoryTransactionType
  quantity: number
  note: string | null
  deltaOnHand: number
  deltaReserved: number
  createdAt: Date | null
  reversedAt: Date | null
  reversedByOwnerId: string | null
}

const inventoryItemDocSchema = z.object({
  ownerId: z.string().min(1),
  category: inventoryCategorySchema,
  name: z.string(),
  unit: z.string(),
  onHand: z.number(),
  reserved: z.number(),
  lowThreshold: z.number(),
  costPerUnit: z.number(),
  location: z.string().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
  brand: z.string().nullable().optional(),
  form: z.string().nullable().optional(),
  ingredientType: z.string().nullable().optional(),
  use: z.string().nullable().optional(),
  alphaAcidPercent: z.number().nullable().optional(),
  colorLovibond: z.number().nullable().optional(),
  createdAt: z.unknown().optional(),
  updatedAt: z.unknown().optional(),
})

const inventoryTransactionDocSchema = z.object({
  ownerId: z.string().min(1),
  itemId: z.string().min(1),
  itemName: z.string(),
  itemUnit: z.string(),
  category: inventoryCategorySchema,
  type: inventoryTransactionTypeSchema,
  quantity: z.number(),
  note: z.string().nullable().optional(),
  deltaOnHand: z.number(),
  deltaReserved: z.number(),
  createdAt: z.unknown().optional(),
  reversedAt: z.unknown().optional(),
  reversedByOwnerId: z.string().nullable().optional(),
})

function roundQuantity(value: number): number {
  return Number(value.toFixed(4))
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
  if (value == null) {
    return null
  }

  const normalized = value.trim()
  return normalized.length > 0 ? normalized : null
}

export function availableQuantity(state: InventoryQuantityState): number {
  return roundQuantity(state.onHand - state.reserved)
}

export function isItemLow(state: InventoryQuantityState, lowThreshold: number): boolean {
  return availableQuantity(state) <= lowThreshold
}

export function isExpiryWithinDays(expiryDate: string | null | undefined, days: number, now = new Date()): boolean {
  if (!expiryDate) {
    return false
  }

  const target = new Date(`${expiryDate}T00:00:00`)
  if (Number.isNaN(target.getTime())) {
    return false
  }

  const msPerDay = 1000 * 60 * 60 * 24
  const diffInDays = Math.ceil((target.getTime() - now.getTime()) / msPerDay)

  return diffInDays <= days
}

export function applyInventoryDelta(state: InventoryQuantityState, delta: InventoryQuantityDelta): InventoryQuantityState {
  const nextOnHand = roundQuantity(state.onHand + delta.deltaOnHand)
  const nextReserved = roundQuantity(state.reserved + delta.deltaReserved)

  if (nextOnHand < 0) {
    throw new Error('Operation would make on-hand quantity negative.')
  }

  if (nextReserved < 0) {
    throw new Error('Operation would make reserved quantity negative.')
  }

  if (nextReserved > nextOnHand) {
    throw new Error('Operation would make reserved quantity exceed on-hand quantity.')
  }

  return {
    onHand: nextOnHand,
    reserved: nextReserved,
  }
}

export function invertInventoryDelta(delta: InventoryQuantityDelta): InventoryQuantityDelta {
  return {
    deltaOnHand: -delta.deltaOnHand,
    deltaReserved: -delta.deltaReserved,
  }
}

export function buildInventoryDelta(
  state: InventoryQuantityState,
  type: InventoryTransactionType,
  quantity: number,
): InventoryQuantityDelta {
  const qty = roundQuantity(quantity)

  if (qty <= 0) {
    throw new Error('Quantity must be greater than zero.')
  }

  switch (type) {
    case 'purchase':
      return {
        deltaOnHand: qty,
        deltaReserved: 0,
      }
    case 'reserve':
      if (availableQuantity(state) < qty) {
        throw new Error('Not enough available inventory to reserve this amount.')
      }

      return {
        deltaOnHand: 0,
        deltaReserved: qty,
      }
    case 'consume': {
      if (state.onHand < qty) {
        throw new Error('Not enough on-hand inventory to consume this amount.')
      }

      const reservedPortion = Math.min(state.reserved, qty)
      const unreservedPortion = roundQuantity(qty - reservedPortion)

      if (availableQuantity(state) < unreservedPortion) {
        throw new Error('Not enough unreserved inventory to consume this amount.')
      }

      return {
        deltaOnHand: -qty,
        deltaReserved: -reservedPortion,
      }
    }
    case 'return': {
      const reservedPortion = Math.min(state.reserved, qty)
      const addedBackToStock = roundQuantity(qty - reservedPortion)

      return {
        deltaOnHand: addedBackToStock,
        deltaReserved: -reservedPortion,
      }
    }
    case 'waste': {
      if (state.onHand < qty) {
        throw new Error('Not enough on-hand inventory to waste this amount.')
      }

      const reservedPortion = Math.min(state.reserved, qty)
      const unreservedPortion = roundQuantity(qty - reservedPortion)

      if (availableQuantity(state) < unreservedPortion) {
        throw new Error('Not enough unreserved inventory to waste this amount.')
      }

      return {
        deltaOnHand: -qty,
        deltaReserved: -reservedPortion,
      }
    }
  }
}

export function parseInventoryItemDoc(id: string, data: unknown): InventoryItem {
  const parsed = inventoryItemDocSchema.parse(data)

  const input = inventoryItemInputSchema.parse({
    category: parsed.category,
    name: parsed.name,
    unit: parsed.unit,
    onHand: parsed.onHand,
    reserved: parsed.reserved,
    lowThreshold: parsed.lowThreshold,
    costPerUnit: parsed.costPerUnit,
    location: parsed.location ?? null,
    expiryDate: parsed.expiryDate ?? null,
    brand: parsed.brand ?? null,
    form: parsed.form ?? null,
    ingredientType: parsed.ingredientType ?? null,
    use: parsed.use ?? null,
    alphaAcidPercent: parsed.alphaAcidPercent ?? null,
    colorLovibond: parsed.colorLovibond ?? null,
  })

  return {
    id,
    ownerId: parsed.ownerId,
    ...input,
    createdAt: parseDate(parsed.createdAt),
    updatedAt: parseDate(parsed.updatedAt),
  }
}

export function parseInventoryTransactionDoc(id: string, data: unknown): InventoryTransaction {
  const parsed = inventoryTransactionDocSchema.parse(data)

  return {
    id,
    ownerId: parsed.ownerId,
    itemId: parsed.itemId,
    itemName: parsed.itemName,
    itemUnit: parsed.itemUnit,
    category: parsed.category,
    type: parsed.type,
    quantity: roundQuantity(parsed.quantity),
    note: normalizeNullableText(parsed.note),
    deltaOnHand: roundQuantity(parsed.deltaOnHand),
    deltaReserved: roundQuantity(parsed.deltaReserved),
    createdAt: parseDate(parsed.createdAt),
    reversedAt: parseDate(parsed.reversedAt),
    reversedByOwnerId: normalizeNullableText(parsed.reversedByOwnerId),
  }
}

export function toInventoryItemDoc(ownerId: string, input: InventoryItemInput) {
  const parsed = inventoryItemInputSchema.parse(input)

  return {
    ownerId,
    category: parsed.category,
    name: parsed.name,
    unit: parsed.unit,
    onHand: roundQuantity(parsed.onHand),
    reserved: roundQuantity(parsed.reserved),
    lowThreshold: roundQuantity(parsed.lowThreshold),
    costPerUnit: roundQuantity(parsed.costPerUnit),
    location: normalizeNullableText(parsed.location),
    expiryDate: parsed.expiryDate ?? null,
    brand: normalizeNullableText(parsed.brand),
    form: normalizeNullableText(parsed.form),
    ingredientType: normalizeNullableText(parsed.ingredientType),
    use: normalizeNullableText(parsed.use),
    alphaAcidPercent: parsed.alphaAcidPercent == null ? null : roundQuantity(parsed.alphaAcidPercent),
    colorLovibond: parsed.colorLovibond == null ? null : roundQuantity(parsed.colorLovibond),
  }
}

export function toInventoryTransactionDoc(
  ownerId: string,
  item: InventoryItem,
  input: InventoryTransactionCreateInput,
  delta: InventoryQuantityDelta,
) {
  const parsed = inventoryTransactionCreateInputSchema.parse(input)

  return {
    ownerId,
    itemId: item.id,
    itemName: item.name,
    itemUnit: item.unit,
    category: item.category,
    type: parsed.type,
    quantity: roundQuantity(parsed.quantity),
    note: normalizeNullableText(parsed.note),
    deltaOnHand: roundQuantity(delta.deltaOnHand),
    deltaReserved: roundQuantity(delta.deltaReserved),
    reversedAt: null,
    reversedByOwnerId: null,
  }
}

export function isTransactionUndoable(transaction: InventoryTransaction): boolean {
  return transaction.reversedAt == null
}
