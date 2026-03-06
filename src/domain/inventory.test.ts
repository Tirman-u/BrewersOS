import { Timestamp } from 'firebase/firestore'
import { describe, expect, it } from 'vitest'

import {
  applyInventoryDelta,
  availableQuantity,
  buildInventoryDelta,
  inventoryItemInputSchema,
  invertInventoryDelta,
  parseInventoryItemDoc,
  parseInventoryTransactionDoc,
} from '@/domain/inventory'

describe('inventoryItemInputSchema', () => {
  it('accepts valid item input', () => {
    const parsed = inventoryItemInputSchema.parse({
      category: 'malt',
      name: '  Pale 2-Row  ',
      unit: 'lb',
      onHand: 30,
      reserved: 6,
      lowThreshold: 4,
      costPerUnit: 0.95,
      location: 'Bin A1',
      expiryDate: '2026-06-01',
      brand: 'Great Western',
      ingredientType: 'Base Malt',
      colorLovibond: 2,
    })

    expect(parsed.name).toBe('Pale 2-Row')
    expect(parsed.reserved).toBe(6)
  })

  it('rejects reserved quantities larger than on-hand', () => {
    expect(() =>
      inventoryItemInputSchema.parse({
        category: 'hop',
        name: 'Citra',
        unit: 'oz',
        onHand: 2,
        reserved: 3,
        lowThreshold: 1,
        costPerUnit: 3.2,
      }),
    ).toThrow('Reserved quantity cannot exceed on-hand quantity.')
  })
})

describe('inventory quantity deltas', () => {
  it('builds reserve delta and updates available quantity', () => {
    const state = { onHand: 10, reserved: 2 }
    const delta = buildInventoryDelta(state, 'reserve', 3)
    const next = applyInventoryDelta(state, delta)

    expect(next).toEqual({ onHand: 10, reserved: 5 })
    expect(availableQuantity(next)).toBe(5)
  })

  it('consumes reserved stock first', () => {
    const state = { onHand: 12, reserved: 4 }
    const delta = buildInventoryDelta(state, 'consume', 3)
    const next = applyInventoryDelta(state, delta)

    expect(delta).toEqual({ deltaOnHand: -3, deltaReserved: -3 })
    expect(next).toEqual({ onHand: 9, reserved: 1 })
  })

  it('returns reserved quantity before increasing on-hand', () => {
    const state = { onHand: 8, reserved: 2 }
    const delta = buildInventoryDelta(state, 'return', 5)
    const next = applyInventoryDelta(state, delta)

    expect(delta).toEqual({ deltaOnHand: 3, deltaReserved: -2 })
    expect(next).toEqual({ onHand: 11, reserved: 0 })
  })

  it('supports safe rollback via inverted delta', () => {
    const state = { onHand: 15, reserved: 5 }
    const delta = buildInventoryDelta(state, 'waste', 4)
    const next = applyInventoryDelta(state, delta)
    const rolledBack = applyInventoryDelta(next, invertInventoryDelta(delta))

    expect(rolledBack).toEqual(state)
  })

  it('rejects reserve when available quantity is too low', () => {
    expect(() => buildInventoryDelta({ onHand: 5, reserved: 4 }, 'reserve', 2)).toThrow(
      'Not enough available inventory to reserve this amount.',
    )
  })
})

describe('firestore document parsing', () => {
  it('maps item timestamps to Date values', () => {
    const createdAt = Timestamp.fromDate(new Date('2026-03-04T10:00:00Z'))
    const updatedAt = Timestamp.fromDate(new Date('2026-03-04T11:00:00Z'))

    const parsed = parseInventoryItemDoc('item-1', {
      ownerId: 'user-1',
      category: 'yeast',
      name: 'US-05',
      unit: 'pack',
      onHand: 4,
      reserved: 1,
      lowThreshold: 1,
      costPerUnit: 3.2,
      createdAt,
      updatedAt,
    })

    expect(parsed.createdAt?.toISOString()).toBe('2026-03-04T10:00:00.000Z')
    expect(parsed.updatedAt?.toISOString()).toBe('2026-03-04T11:00:00.000Z')
  })

  it('parses transaction reversal metadata', () => {
    const createdAt = Timestamp.fromDate(new Date('2026-03-04T12:00:00Z'))
    const reversedAt = Timestamp.fromDate(new Date('2026-03-04T12:30:00Z'))

    const parsed = parseInventoryTransactionDoc('tx-1', {
      ownerId: 'user-1',
      itemId: 'item-1',
      itemName: 'US-05',
      itemUnit: 'pack',
      category: 'yeast',
      type: 'reserve',
      quantity: 1,
      deltaOnHand: 0,
      deltaReserved: 1,
      note: 'Batch #42',
      createdAt,
      reversedAt,
      reversedByOwnerId: 'user-1',
    })

    expect(parsed.note).toBe('Batch #42')
    expect(parsed.reversedAt?.toISOString()).toBe('2026-03-04T12:30:00.000Z')
  })
})
