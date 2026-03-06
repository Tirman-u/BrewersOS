import { describe, expect, it } from 'vitest'

import {
  brixToSg,
  calculateBlendedSg,
  calculateCarbonationVolumesFromPressure,
  calculateKegPressurePsi,
  calculateResidualCo2Volumes,
  calculateWaterAdditionGallons,
  correctedRefractometerSg,
  platoToSg,
  refractometerBrixToSg,
  sgToBrix,
  sgToPlato,
} from '@/domain/calculators'

describe('gravity conversions', () => {
  it('converts SG to Plato with known reference values', () => {
    expect(sgToPlato(1.052)).toBeCloseTo(12.8616, 4)
    expect(sgToPlato(1.08)).toBeCloseTo(19.3310, 4)
  })

  it('converts Plato to SG and supports round-trips', () => {
    expect(platoToSg(12)).toBeCloseTo(1.0484, 4)

    const referenceSg = 1.072
    expect(platoToSg(sgToPlato(referenceSg))).toBeCloseTo(referenceSg, 3)
  })

  it('converts SG to Brix and back', () => {
    expect(sgToBrix(1.06)).toBeCloseTo(15.3310, 4)
    expect(brixToSg(14.5)).toBeCloseTo(1.0566, 4)

    const referenceSg = 1.048
    expect(brixToSg(sgToBrix(referenceSg))).toBeCloseTo(referenceSg, 3)
  })
})

describe('refractometer correction', () => {
  it('converts observed Brix into SG using default wort correction factor', () => {
    expect(refractometerBrixToSg(13.5)).toBeCloseTo(1.0504, 4)
  })

  it('calculates corrected fermentation SG from OG/current Brix readings', () => {
    expect(correctedRefractometerSg(13.5, 6.5)).toBeCloseTo(1.0076, 4)
    expect(correctedRefractometerSg(18, 7, 1)).toBeCloseTo(0.9992, 4)
  })
})

describe('carbonation calculators', () => {
  it('calculates keg pressure from target volumes and temperature', () => {
    expect(calculateKegPressurePsi(2.5, 38)).toBeCloseTo(11.25, 2)
  })

  it('calculates CO2 volumes from temperature and pressure', () => {
    expect(calculateCarbonationVolumesFromPressure(38, 12)).toBeCloseTo(2.5719, 3)

    const targetVolumes = 2.4
    const pressure = calculateKegPressurePsi(targetVolumes, 42)
    expect(calculateCarbonationVolumesFromPressure(42, pressure)).toBeCloseTo(targetVolumes, 3)
  })

  it('calculates residual dissolved CO2 by beer temperature', () => {
    expect(calculateResidualCo2Volumes(32)).toBeCloseTo(1.7077, 4)
    expect(calculateResidualCo2Volumes(68)).toBeCloseTo(0.8615, 4)
  })
})

describe('dilution calculator', () => {
  it('calculates water addition for target SG reduction', () => {
    expect(calculateWaterAdditionGallons(1.07, 5, 1.06)).toBeCloseTo(0.8333, 4)
    expect(calculateWaterAdditionGallons(1.08, 10, 1.05)).toBeCloseTo(6, 4)
  })

  it('returns zero when no dilution is possible or needed', () => {
    expect(calculateWaterAdditionGallons(1.05, 5, 1.05)).toBe(0)
    expect(calculateWaterAdditionGallons(1.05, 5, 1.06)).toBe(0)
  })
})

describe('blending calculator', () => {
  it('calculates blended SG from two sources', () => {
    expect(calculateBlendedSg(1.08, 2, 1.04, 3)).toBeCloseTo(1.056, 4)
    expect(calculateBlendedSg(1.065, 5, 1.0, 1)).toBeCloseTo(1.05417, 5)
  })

  it('throws when total blend volume is zero', () => {
    expect(() => calculateBlendedSg(1.05, 0, 1.06, 0)).toThrow('Total blend volume must be greater than zero.')
  })
})
