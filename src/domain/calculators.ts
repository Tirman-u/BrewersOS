const SG_MIN = 0.98
const SG_MAX = 1.2
const PLATO_MIN = 0
const PLATO_MAX = 40
const BRIX_MIN = 0
const BRIX_MAX = 45
const WCF_MIN = 0.8
const WCF_MAX = 1.2
const TEMP_F_MIN = 32
const TEMP_F_MAX = 100
const CO2_VOLUMES_MIN = 0
const CO2_VOLUMES_MAX = 6
const PRESSURE_PSI_MIN = 0
const PRESSURE_PSI_MAX = 60

const CARBONATION_A = -16.6999
const CARBONATION_B = -0.0101059
const CARBONATION_C = 0.00116512
const CARBONATION_D = 0.173354
const CARBONATION_E = 4.24267
const CARBONATION_F = -0.0684226

function assertFinite(name: string, value: number): void {
  if (!Number.isFinite(value)) {
    throw new Error(`${name} must be a finite number.`)
  }
}

function assertRange(name: string, value: number, min: number, max: number): void {
  assertFinite(name, value)

  if (value < min || value > max) {
    throw new Error(`${name} must be between ${min} and ${max}.`)
  }
}

function normalizeWortCorrectionFactor(wortCorrectionFactor: number): number {
  assertRange('Wort correction factor', wortCorrectionFactor, WCF_MIN, WCF_MAX)
  return wortCorrectionFactor
}

function sgToPoints(sg: number): number {
  return (sg - 1) * 1000
}

function pointsToSg(points: number): number {
  return 1 + points / 1000
}

export function sgToPlato(sg: number): number {
  assertRange('Specific gravity', sg, SG_MIN, SG_MAX)
  return -616.868 + 1111.14 * sg - 630.272 * sg * sg + 135.997 * sg * sg * sg
}

export function platoToSg(plato: number): number {
  assertRange('Plato', plato, PLATO_MIN, PLATO_MAX)
  return 1 + plato / (258.6 - (plato / 258.2) * 227.1)
}

export function sgToBrix(sg: number): number {
  return sgToPlato(sg) * 1.04
}

export function brixToSg(brix: number): number {
  assertRange('Brix', brix, BRIX_MIN, BRIX_MAX)
  return platoToSg(brix / 1.04)
}

export function refractometerBrixToSg(observedBrix: number, wortCorrectionFactor = 1.04): number {
  assertRange('Observed Brix', observedBrix, BRIX_MIN, BRIX_MAX)
  const correctedBrix = observedBrix / normalizeWortCorrectionFactor(wortCorrectionFactor)
  return brixToSg(correctedBrix)
}

export function correctedRefractometerSg(
  originalBrixReading: number,
  currentBrixReading: number,
  wortCorrectionFactor = 1.04,
): number {
  assertRange('Original Brix reading', originalBrixReading, BRIX_MIN, BRIX_MAX)
  assertRange('Current Brix reading', currentBrixReading, BRIX_MIN, BRIX_MAX)

  const wcf = normalizeWortCorrectionFactor(wortCorrectionFactor)
  const originalCorrectedBrix = originalBrixReading / wcf
  const currentCorrectedBrix = currentBrixReading / wcf

  return (
    1.001843 -
    0.002318474 * originalCorrectedBrix -
    0.000007775 * originalCorrectedBrix * originalCorrectedBrix -
    0.000000034 * originalCorrectedBrix * originalCorrectedBrix * originalCorrectedBrix +
    0.00574 * currentCorrectedBrix +
    0.00003344 * currentCorrectedBrix * currentCorrectedBrix +
    0.000000086 * currentCorrectedBrix * currentCorrectedBrix * currentCorrectedBrix
  )
}

export function calculateResidualCo2Volumes(beerTemperatureF: number): number {
  assertRange('Beer temperature (F)', beerTemperatureF, TEMP_F_MIN, TEMP_F_MAX)

  const residual = 3.0378 - 0.050062 * beerTemperatureF + 0.00026555 * beerTemperatureF * beerTemperatureF
  return Math.max(0, residual)
}

export function calculateKegPressurePsi(targetCo2Volumes: number, beerTemperatureF: number): number {
  assertRange('Target CO2 volumes', targetCo2Volumes, CO2_VOLUMES_MIN, CO2_VOLUMES_MAX)
  assertRange('Beer temperature (F)', beerTemperatureF, TEMP_F_MIN, TEMP_F_MAX)

  const pressure =
    CARBONATION_A +
    CARBONATION_B * beerTemperatureF +
    CARBONATION_C * beerTemperatureF * beerTemperatureF +
    CARBONATION_D * beerTemperatureF * targetCo2Volumes +
    CARBONATION_E * targetCo2Volumes +
    CARBONATION_F * targetCo2Volumes * targetCo2Volumes

  return Math.max(0, pressure)
}

export function calculateCarbonationVolumesFromPressure(beerTemperatureF: number, pressurePsi: number): number {
  assertRange('Beer temperature (F)', beerTemperatureF, TEMP_F_MIN, TEMP_F_MAX)
  assertRange('Pressure (psi)', pressurePsi, PRESSURE_PSI_MIN, PRESSURE_PSI_MAX)

  const a = CARBONATION_F
  const b = CARBONATION_D * beerTemperatureF + CARBONATION_E
  const c = CARBONATION_A + CARBONATION_B * beerTemperatureF + CARBONATION_C * beerTemperatureF * beerTemperatureF - pressurePsi

  const discriminant = b * b - 4 * a * c
  if (discriminant < 0) {
    throw new Error('No carbonation volume solution exists for these inputs.')
  }

  const sqrtDiscriminant = Math.sqrt(discriminant)
  const rootA = (-b + sqrtDiscriminant) / (2 * a)
  const rootB = (-b - sqrtDiscriminant) / (2 * a)

  const validRoots = [rootA, rootB].filter((value) => Number.isFinite(value) && value >= CO2_VOLUMES_MIN && value <= CO2_VOLUMES_MAX)

  if (validRoots.length === 0) {
    throw new Error('No valid carbonation volume was found for these inputs.')
  }

  return Math.min(...validRoots)
}

export function calculateWaterAdditionGallons(currentSg: number, currentVolumeGallons: number, targetSg: number): number {
  assertRange('Current SG', currentSg, SG_MIN, SG_MAX)
  assertRange('Current volume (gal)', currentVolumeGallons, 0, 1_000)
  assertRange('Target SG', targetSg, SG_MIN, SG_MAX)

  if (currentVolumeGallons <= 0 || targetSg >= currentSg) {
    return 0
  }

  const currentPoints = sgToPoints(currentSg)
  const targetPoints = sgToPoints(targetSg)

  if (targetPoints <= 0) {
    throw new Error('Target SG must be greater than 1.000 for dilution.')
  }

  const finalVolume = (currentPoints * currentVolumeGallons) / targetPoints
  return Math.max(0, finalVolume - currentVolumeGallons)
}

export function calculateBlendedSg(
  sourceASg: number,
  sourceAVolumeGallons: number,
  sourceBSg: number,
  sourceBVolumeGallons: number,
): number {
  assertRange('Source A SG', sourceASg, SG_MIN, SG_MAX)
  assertRange('Source A volume (gal)', sourceAVolumeGallons, 0, 1_000)
  assertRange('Source B SG', sourceBSg, SG_MIN, SG_MAX)
  assertRange('Source B volume (gal)', sourceBVolumeGallons, 0, 1_000)

  const totalVolume = sourceAVolumeGallons + sourceBVolumeGallons
  if (totalVolume <= 0) {
    throw new Error('Total blend volume must be greater than zero.')
  }

  const totalPoints = sgToPoints(sourceASg) * sourceAVolumeGallons + sgToPoints(sourceBSg) * sourceBVolumeGallons
  return pointsToSg(totalPoints / totalVolume)
}
