import { Timestamp } from 'firebase/firestore'
import { describe, expect, it } from 'vitest'

import {
  computeYeastBankStats,
  daysSinceYeastStored,
  estimateYeastViability,
  isYeastJarReservable,
  parseYeastJarDoc,
  toYeastJarDoc,
  yeastJarCreateInputSchema,
} from '@/domain/yeast-bank'

describe('yeastJarCreateInputSchema', () => {
  it('accepts manual jar creation input', () => {
    const parsed = yeastJarCreateInputSchema.parse({
      label: 'Jar #1 - House Ale',
      strain: 'US-05',
      generation: 2,
      storedDate: '2026-03-01',
      storageType: 'fridge',
      volumeMl: 180,
      notes: '  Strong starter  ',
    })

    expect(parsed.label).toBe('Jar #1 - House Ale')
    expect(parsed.notes).toBe('Strong starter')
  })

  it('requires batch id and batch name together for harvested jars', () => {
    expect(() =>
      yeastJarCreateInputSchema.parse({
        label: 'Jar #2',
        strain: 'WLP001',
        generation: 3,
        storedDate: '2026-03-01',
        storageType: 'fridge',
        volumeMl: 150,
        sourceBatchId: 'batch-1',
      }),
    ).toThrow('Batch id and batch name must be provided together.')
  })
})

describe('viability estimation', () => {
  it('decreases with time and keeps freezer viability above fridge for same age', () => {
    const now = new Date('2026-03-04T12:00:00Z')
    const storedDate = '2026-01-01'

    const fridge = estimateYeastViability(storedDate, 'fridge', now)
    const freezer = estimateYeastViability(storedDate, 'freezer', now)
    const deepFreeze = estimateYeastViability(storedDate, 'deep-freeze', now)

    expect(fridge).toBeLessThan(freezer)
    expect(freezer).toBeLessThanOrEqual(deepFreeze)
    expect(fridge).toBeGreaterThan(0)
  })

  it('returns stable day count for valid dates', () => {
    const now = new Date('2026-03-04T00:00:00Z')
    expect(daysSinceYeastStored('2026-03-01', now)).toBe(3)
  })
})

describe('yeast jar mapping and stats', () => {
  it('maps timestamps from Firestore documents', () => {
    const createdAt = Timestamp.fromDate(new Date('2026-03-03T10:00:00Z'))
    const updatedAt = Timestamp.fromDate(new Date('2026-03-04T11:30:00Z'))

    const jar = parseYeastJarDoc('jar-1', {
      ownerId: 'user-1',
      label: 'Jar #1',
      strain: 'US-05',
      generation: 1,
      storedDate: '2026-03-01',
      storageType: 'fridge',
      volumeMl: 175,
      status: 'available',
      createdAt,
      updatedAt,
    })

    expect(jar.createdAt?.toISOString()).toBe('2026-03-03T10:00:00.000Z')
    expect(jar.updatedAt?.toISOString()).toBe('2026-03-04T11:30:00.000Z')
  })

  it('builds default doc shape and computes summary stats', () => {
    const firstDoc = toYeastJarDoc('owner-1', {
      label: 'Jar #1',
      strain: 'US-05',
      generation: 1,
      storedDate: '2026-03-01',
      storageType: 'fridge',
      volumeMl: 175,
      notes: null,
    })

    const secondDoc = toYeastJarDoc('owner-1', {
      label: 'Jar #2',
      strain: 'WLP001',
      generation: 2,
      storedDate: '2025-10-01',
      storageType: 'deep-freeze',
      volumeMl: 120,
      sourceBatchId: 'batch-2',
      sourceBatchName: 'House IPA #2',
      notes: 'Frozen culture',
    })

    const now = new Date('2026-03-04T00:00:00Z')

    const stats = computeYeastBankStats(
      [
        parseYeastJarDoc('jar-a', {
          ...firstDoc,
          ownerId: 'owner-1',
          status: 'available',
        }),
        parseYeastJarDoc('jar-b', {
          ...secondDoc,
          ownerId: 'owner-1',
          status: 'reserved',
          reservedBatchId: 'batch-2',
          reservedBatchName: 'House IPA #2',
        }),
      ],
      now,
    )

    expect(stats.total).toBe(2)
    expect(stats.reserved).toBe(1)
    expect(stats.available).toBe(1)
    expect(stats.avgViability).toBeGreaterThan(0)
  })

  it('marks only available jars as reservable', () => {
    expect(isYeastJarReservable({ status: 'available' })).toBe(true)
    expect(isYeastJarReservable({ status: 'reserved' })).toBe(false)
    expect(isYeastJarReservable({ status: 'used' })).toBe(false)
  })
})
