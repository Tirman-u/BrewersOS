import { type ElementType, type ReactElement, createElement, useState } from 'react'
import { ArrowUpDown, Beaker, Calculator, Droplets, FlaskConical } from 'lucide-react'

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

type ToolKey = 'gravity' | 'refractometer' | 'carbonation' | 'dilution' | 'blending'

interface ToolDefinition {
  key: ToolKey
  label: string
  icon: ElementType
  desc: string
}

const tools: ToolDefinition[] = [
  { key: 'gravity', label: 'Gravity Convert', icon: Calculator, desc: 'SG / Plato / Brix' },
  { key: 'refractometer', label: 'Refractometer', icon: FlaskConical, desc: 'Alcohol-corrected SG' },
  { key: 'carbonation', label: 'Carbonation', icon: Beaker, desc: 'Keg pressure + volumes' },
  { key: 'dilution', label: 'Dilution', icon: Droplets, desc: 'Water addition calc' },
  { key: 'blending', label: 'Blending', icon: ArrowUpDown, desc: 'Gravity blend result' },
]

function parseNumber(value: string, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function GravityConverterTool() {
  const [sgInput, setSgInput] = useState('1.052')
  const [platoInput, setPlatoInput] = useState('12.0')
  const [brixInput, setBrixInput] = useState('12.5')

  const sg = clamp(parseNumber(sgInput, 1.052), 0.98, 1.2)
  const plato = sgToPlato(sg)
  const brix = sgToBrix(sg)

  const sgFromPlato = platoToSg(clamp(parseNumber(platoInput, 12), 0, 40))
  const sgFromBrix = brixToSg(clamp(parseNumber(brixInput, 12.5), 0, 45))

  return (
    <div className="space-y-4">
      <div>
        <label className="mb-1.5 block text-muted-foreground" style={{ fontSize: '0.8rem' }}>
          Specific Gravity
        </label>
        <input
          type="number"
          value={sgInput}
          onChange={(event) => setSgInput(event.target.value)}
          step="0.001"
          className="w-full rounded-xl border border-border bg-muted px-4 py-3 text-center text-foreground transition-colors focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
          style={{ fontSize: '1.5rem', fontWeight: 700 }}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-muted/40 p-4 text-center">
          <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Degrees Plato
          </div>
          <div className="text-teal-500" style={{ fontSize: '1.2rem', fontWeight: 700 }}>
            {plato.toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl bg-muted/40 p-4 text-center">
          <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Brix
          </div>
          <div className="text-sky-500" style={{ fontSize: '1.2rem', fontWeight: 700 }}>
            {brix.toFixed(2)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5 rounded-xl border border-border bg-card p-3">
          <label className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Plato to SG
          </label>
          <input
            type="number"
            value={platoInput}
            onChange={(event) => setPlatoInput(event.target.value)}
            step="0.1"
            className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none"
            style={{ fontSize: '0.875rem' }}
          />
          <div className="text-foreground" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
            SG {sgFromPlato.toFixed(3)}
          </div>
        </div>

        <div className="space-y-1.5 rounded-xl border border-border bg-card p-3">
          <label className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Brix to SG
          </label>
          <input
            type="number"
            value={brixInput}
            onChange={(event) => setBrixInput(event.target.value)}
            step="0.1"
            className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none"
            style={{ fontSize: '0.875rem' }}
          />
          <div className="text-foreground" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
            SG {sgFromBrix.toFixed(3)}
          </div>
        </div>
      </div>
    </div>
  )
}

function RefractometerTool() {
  const [originalBrixInput, setOriginalBrixInput] = useState('13.5')
  const [currentBrixInput, setCurrentBrixInput] = useState('6.5')
  const [wcfInput, setWcfInput] = useState('1.04')

  const originalBrix = clamp(parseNumber(originalBrixInput, 13.5), 0, 45)
  const currentBrix = clamp(parseNumber(currentBrixInput, 6.5), 0, 45)
  const wcf = clamp(parseNumber(wcfInput, 1.04), 0.8, 1.2)

  const originalSg = refractometerBrixToSg(originalBrix, wcf)
  const correctedFg = correctedRefractometerSg(originalBrix, currentBrix, wcf)
  const correctedFgForPlato = clamp(correctedFg, 0.98, 1.2)

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
        <div className="text-muted-foreground" style={{ fontSize: '0.75rem' }}>
          Refractometer correction accounts for alcohol skew during fermentation.
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="mb-1.5 block text-muted-foreground" style={{ fontSize: '0.8rem' }}>
            OG Brix
          </label>
          <input
            type="number"
            value={originalBrixInput}
            onChange={(event) => setOriginalBrixInput(event.target.value)}
            step="0.1"
            className="w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            style={{ fontSize: '0.95rem', fontWeight: 600 }}
          />
        </div>
        <div>
          <label className="mb-1.5 block text-muted-foreground" style={{ fontSize: '0.8rem' }}>
            Current Brix
          </label>
          <input
            type="number"
            value={currentBrixInput}
            onChange={(event) => setCurrentBrixInput(event.target.value)}
            step="0.1"
            className="w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            style={{ fontSize: '0.95rem', fontWeight: 600 }}
          />
        </div>
        <div>
          <label className="mb-1.5 block text-muted-foreground" style={{ fontSize: '0.8rem' }}>
            WCF
          </label>
          <input
            type="number"
            value={wcfInput}
            onChange={(event) => setWcfInput(event.target.value)}
            step="0.01"
            min="0.8"
            max="1.2"
            className="w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            style={{ fontSize: '0.95rem', fontWeight: 600 }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-muted/40 p-4 text-center">
          <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
            Original SG
          </div>
          <div className="text-foreground" style={{ fontSize: '1.2rem', fontWeight: 700 }}>
            {originalSg.toFixed(3)}
          </div>
          <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
            {sgToPlato(originalSg).toFixed(1)} P
          </div>
        </div>
        <div className="rounded-xl bg-muted/40 p-4 text-center">
          <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
            Corrected FG
          </div>
          <div className="text-foreground" style={{ fontSize: '1.2rem', fontWeight: 700 }}>
            {correctedFg.toFixed(3)}
          </div>
          <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
            {sgToPlato(correctedFgForPlato).toFixed(1)} P
          </div>
        </div>
      </div>
    </div>
  )
}

function CarbonationTool() {
  const [targetVolumesInput, setTargetVolumesInput] = useState('2.5')
  const [temperatureInput, setTemperatureInput] = useState('38')
  const [pressureInput, setPressureInput] = useState('12')

  const targetVolumes = clamp(parseNumber(targetVolumesInput, 2.5), 0, 6)
  const beerTemperatureF = clamp(parseNumber(temperatureInput, 38), 32, 100)
  const pressurePsi = clamp(parseNumber(pressureInput, 12), 0, 60)

  const requiredPressurePsi = calculateKegPressurePsi(targetVolumes, beerTemperatureF)
  const estimatedVolumes = calculateCarbonationVolumesFromPressure(beerTemperatureF, pressurePsi)
  const residualVolumes = calculateResidualCo2Volumes(beerTemperatureF)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="mb-1.5 block text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Target CO2 vol
          </label>
          <input
            type="number"
            value={targetVolumesInput}
            onChange={(event) => setTargetVolumesInput(event.target.value)}
            step="0.1"
            className="w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            style={{ fontSize: '0.95rem', fontWeight: 600 }}
          />
        </div>

        <div>
          <label className="mb-1.5 block text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Beer Temp (F)
          </label>
          <input
            type="number"
            value={temperatureInput}
            onChange={(event) => setTemperatureInput(event.target.value)}
            step="1"
            className="w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            style={{ fontSize: '0.95rem', fontWeight: 600 }}
          />
        </div>

        <div>
          <label className="mb-1.5 block text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Regulator (psi)
          </label>
          <input
            type="number"
            value={pressureInput}
            onChange={(event) => setPressureInput(event.target.value)}
            step="0.5"
            className="w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            style={{ fontSize: '0.95rem', fontWeight: 600 }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-4 text-center">
          <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Required Keg Pressure
          </div>
          <div className="text-teal-600 dark:text-teal-400" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
            {requiredPressurePsi.toFixed(1)}
          </div>
          <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
            psi at {beerTemperatureF.toFixed(0)}F
          </div>
        </div>

        <div className="rounded-xl border border-sky-500/20 bg-sky-500/10 p-4 text-center">
          <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Temperature-Based CO2
          </div>
          <div className="text-sky-600 dark:text-sky-400" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
            {estimatedVolumes.toFixed(2)}
          </div>
          <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
            volumes at {pressurePsi.toFixed(1)} psi
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-muted/30 p-3">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground" style={{ fontSize: '0.8rem' }}>
            Residual CO2 at this temperature
          </span>
          <span className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
            {residualVolumes.toFixed(2)} vol
          </span>
        </div>
      </div>
    </div>
  )
}

function DilutionTool() {
  const [currentSgInput, setCurrentSgInput] = useState('1.070')
  const [currentVolumeInput, setCurrentVolumeInput] = useState('5.0')
  const [targetSgInput, setTargetSgInput] = useState('1.060')

  const currentSg = clamp(parseNumber(currentSgInput, 1.07), 0.98, 1.2)
  const currentVolumeGallons = clamp(parseNumber(currentVolumeInput, 5), 0, 1_000)
  const targetSg = clamp(parseNumber(targetSgInput, 1.06), 0.98, 1.2)

  const waterToAddGallons = calculateWaterAdditionGallons(currentSg, currentVolumeGallons, targetSg)
  const finalVolumeGallons = currentVolumeGallons + waterToAddGallons

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="mb-1.5 block text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Current SG
          </label>
          <input
            type="number"
            value={currentSgInput}
            onChange={(event) => setCurrentSgInput(event.target.value)}
            step="0.001"
            className="w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            style={{ fontSize: '0.95rem', fontWeight: 600 }}
          />
        </div>
        <div>
          <label className="mb-1.5 block text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Current Vol (gal)
          </label>
          <input
            type="number"
            value={currentVolumeInput}
            onChange={(event) => setCurrentVolumeInput(event.target.value)}
            step="0.1"
            className="w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            style={{ fontSize: '0.95rem', fontWeight: 600 }}
          />
        </div>
        <div>
          <label className="mb-1.5 block text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Target SG
          </label>
          <input
            type="number"
            value={targetSgInput}
            onChange={(event) => setTargetSgInput(event.target.value)}
            step="0.001"
            className="w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            style={{ fontSize: '0.95rem', fontWeight: 600 }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-sky-500/20 bg-sky-500/10 p-4 text-center">
          <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Water to Add
          </div>
          <div className="text-sky-600 dark:text-sky-400" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
            {waterToAddGallons.toFixed(2)}
          </div>
          <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
            gallons
          </div>
        </div>

        <div className="rounded-xl border border-teal-500/20 bg-teal-500/10 p-4 text-center">
          <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
            Final Volume
          </div>
          <div className="text-teal-600 dark:text-teal-400" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
            {finalVolumeGallons.toFixed(2)}
          </div>
          <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
            gallons
          </div>
        </div>
      </div>
    </div>
  )
}

function BlendingTool() {
  const [sourceASgInput, setSourceASgInput] = useState('1.080')
  const [sourceAVolumeInput, setSourceAVolumeInput] = useState('2.0')
  const [sourceBSgInput, setSourceBSgInput] = useState('1.040')
  const [sourceBVolumeInput, setSourceBVolumeInput] = useState('3.0')

  const sourceASg = clamp(parseNumber(sourceASgInput, 1.08), 0.98, 1.2)
  const sourceAVolume = clamp(parseNumber(sourceAVolumeInput, 2), 0, 1_000)
  const sourceBSg = clamp(parseNumber(sourceBSgInput, 1.04), 0.98, 1.2)
  const sourceBVolume = clamp(parseNumber(sourceBVolumeInput, 3), 0, 1_000)

  const totalVolume = sourceAVolume + sourceBVolume
  const blendedSg = totalVolume > 0 ? calculateBlendedSg(sourceASg, sourceAVolume, sourceBSg, sourceBVolume) : 1

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-3 rounded-xl border border-border bg-card p-3">
          <div className="text-muted-foreground" style={{ fontSize: '0.72rem', fontWeight: 500 }}>
            Source A
          </div>
          <input
            type="number"
            value={sourceASgInput}
            onChange={(event) => setSourceASgInput(event.target.value)}
            step="0.001"
            className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none"
            style={{ fontSize: '0.875rem' }}
            placeholder="SG"
          />
          <input
            type="number"
            value={sourceAVolumeInput}
            onChange={(event) => setSourceAVolumeInput(event.target.value)}
            step="0.1"
            className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none"
            style={{ fontSize: '0.875rem' }}
            placeholder="Volume gal"
          />
        </div>

        <div className="space-y-3 rounded-xl border border-border bg-card p-3">
          <div className="text-muted-foreground" style={{ fontSize: '0.72rem', fontWeight: 500 }}>
            Source B
          </div>
          <input
            type="number"
            value={sourceBSgInput}
            onChange={(event) => setSourceBSgInput(event.target.value)}
            step="0.001"
            className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none"
            style={{ fontSize: '0.875rem' }}
            placeholder="SG"
          />
          <input
            type="number"
            value={sourceBVolumeInput}
            onChange={(event) => setSourceBVolumeInput(event.target.value)}
            step="0.1"
            className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none"
            style={{ fontSize: '0.875rem' }}
            placeholder="Volume gal"
          />
        </div>
      </div>

      <div className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-4 text-center">
        <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
          Blended Gravity
        </div>
        <div className="text-teal-600 dark:text-teal-400" style={{ fontSize: '2rem', fontWeight: 700 }}>
          {blendedSg.toFixed(3)}
        </div>
        <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
          Total volume {totalVolume.toFixed(2)} gal
        </div>
      </div>
    </div>
  )
}

const toolComponents: Record<ToolKey, () => ReactElement> = {
  gravity: GravityConverterTool,
  refractometer: RefractometerTool,
  carbonation: CarbonationTool,
  dilution: DilutionTool,
  blending: BlendingTool,
}

export function WaterChemPage() {
  const [activeTool, setActiveTool] = useState<ToolKey>('gravity')
  const ActiveTool = toolComponents[activeTool]

  return (
    <div className="mx-auto max-w-7xl p-4 lg:p-8">
      <div className="mb-6">
        <h1 className="text-foreground" style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
          Water & Tools
        </h1>
        <p className="text-muted-foreground" style={{ fontSize: '0.85rem' }}>
          Gravity, refractometer, carbonation, dilution, and blending calculators
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4">
          <div className="text-muted-foreground" style={{ fontSize: '0.75rem', fontWeight: 500, letterSpacing: '0.05em' }}>
            CALCULATORS
          </div>

          <div className="grid grid-cols-2 gap-2">
            {tools.map(({ key, label, icon: Icon, desc }) => (
              <button
                key={key}
                onClick={() => setActiveTool(key)}
                className={`flex flex-col items-start gap-2 rounded-2xl border p-3.5 text-left transition-all ${
                  activeTool === key
                    ? 'border-teal-500 bg-teal-500/10 shadow-sm'
                    : 'border-border bg-card hover:bg-accent hover:shadow-sm'
                }`}
              >
                <div className={`rounded-xl p-2 ${activeTool === key ? 'bg-teal-500/20 text-teal-500' : 'bg-muted text-muted-foreground'}`}>
                  <Icon size={16} />
                </div>
                <div>
                  <div className={activeTool === key ? 'text-teal-600 dark:text-teal-400' : 'text-foreground'} style={{ fontSize: '0.8rem', fontWeight: 500 }}>
                    {label}
                  </div>
                  <div className="text-muted-foreground" style={{ fontSize: '0.65rem' }}>
                    {desc}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex items-center gap-3 border-b border-border p-5">
              <div className="rounded-xl bg-teal-500/10 p-2">
                {createElement(tools.find((tool) => tool.key === activeTool)?.icon ?? Calculator, {
                  size: 18,
                  className: 'text-teal-500',
                })}
              </div>
              <div>
                <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
                  {tools.find((tool) => tool.key === activeTool)?.label}
                </h2>
                <div className="text-muted-foreground" style={{ fontSize: '0.75rem' }}>
                  {tools.find((tool) => tool.key === activeTool)?.desc}
                </div>
              </div>
            </div>
            <div className="p-5">
              <ActiveTool />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
