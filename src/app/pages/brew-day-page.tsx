import { useMemo, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Circle,
  Clock,
  Droplets,
  FlaskConical,
  Plus,
  Thermometer,
  X,
  Zap,
} from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { toast } from 'sonner'

import {
  BREW_STEPS,
  applyFinalizationToReservations,
  batchMeasurementTargetSchema,
  buildExpectedActualRows,
  calculateTheoreticalGravityPoints,
  findCurrentBrewStep,
  mapGravityTrend,
  normalizeGravityToSg,
  sgToPlato,
  type Batch,
  type BatchMeasurementTarget,
  type BatchMeasurementUnit,
  type BatchReservation,
  type BrewStepId,
} from '@/domain/batch'
import { convertUnit, srmToHex, type Recipe, type RecipeInput, type RecipeIngredientCategory } from '@/domain/recipe'
import { type EquipmentProfile } from '@/domain/equipment-profile'
import { type InventoryItem } from '@/domain/inventory'
import { useBatches } from '@/features/batches/use-batches'
import { useEquipmentProfiles } from '@/features/equipment-profiles/use-equipment-profiles'
import { useInventory } from '@/features/inventory/use-inventory'
import { useRecipes } from '@/features/recipes/use-recipes'

function round(value: number, decimals = 4): number {
  const factor = 10 ** decimals
  return Math.round((value + Number.EPSILON) * factor) / factor
}

function formatDate(value: Date | null): string {
  if (!value) {
    return 'Pending…'
  }

  return value.toISOString().slice(0, 10)
}

function formatQuantity(value: number): string {
  if (Number.isInteger(value)) {
    return String(value)
  }

  return value.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
}

function calcAbv(og: number, fg: number): number {
  return (og - fg) * 131.25
}

function calcAttenuation(og: number, fg: number): number {
  if (og <= 1 || fg <= 1 || og <= fg) {
    return 0
  }

  return ((og - fg) / (og - 1)) * 100
}

function toRecipeInput(recipe: Recipe): RecipeInput {
  return {
    name: recipe.name,
    style: recipe.style,
    tags: recipe.tags,
    batchSizeGallons: recipe.batchSizeGallons,
    brewhouseEfficiencyPercent: recipe.brewhouseEfficiencyPercent,
    attenuationPercent: recipe.attenuationPercent,
    malts: recipe.malts,
    hops: recipe.hops,
    yeasts: recipe.yeasts,
    chems: recipe.chems,
    notes: recipe.notes,
  }
}

function findLinkedInventoryItem(
  category: RecipeIngredientCategory,
  ingredientName: string,
  inventoryItemId: string | null | undefined,
  inventoryItems: InventoryItem[],
): InventoryItem | null {
  if (inventoryItemId) {
    const byId = inventoryItems.find((item) => item.id === inventoryItemId)
    if (byId) {
      return byId
    }
  }

  const normalizedIngredientName = ingredientName.trim().toLowerCase()
  if (!normalizedIngredientName) {
    return null
  }

  return (
    inventoryItems.find(
      (item) =>
        item.category === category &&
        item.name.trim().toLowerCase() === normalizedIngredientName,
    ) ?? null
  )
}

function buildBatchReservations(recipe: Recipe, targetBatchSizeGallons: number, inventoryItems: InventoryItem[]): BatchReservation[] {
  if (recipe.batchSizeGallons <= 0 || targetBatchSizeGallons <= 0) {
    return []
  }

  const scaleFactor = targetBatchSizeGallons / recipe.batchSizeGallons

  const ingredientRows: Array<{
    category: RecipeIngredientCategory
    name: string
    quantity: number
    unit: string
    inventoryItemId: string | null | undefined
  }> = [
    ...recipe.malts.map((malt) => ({
      category: 'malt' as const,
      name: malt.name,
      quantity: malt.quantity,
      unit: malt.unit,
      inventoryItemId: malt.inventoryItemId,
    })),
    ...recipe.hops.map((hop) => ({
      category: 'hop' as const,
      name: hop.name,
      quantity: hop.quantity,
      unit: hop.unit,
      inventoryItemId: hop.inventoryItemId,
    })),
    ...recipe.yeasts.map((yeast) => ({
      category: 'yeast' as const,
      name: yeast.name,
      quantity: yeast.quantity,
      unit: yeast.unit,
      inventoryItemId: yeast.inventoryItemId,
    })),
    ...recipe.chems.map((chem) => ({
      category: 'chem' as const,
      name: chem.name,
      quantity: chem.quantity,
      unit: chem.unit,
      inventoryItemId: chem.inventoryItemId,
    })),
  ]

  const aggregatedByItemId = new Map<string, BatchReservation>()

  for (const ingredient of ingredientRows) {
    const linkedItem = findLinkedInventoryItem(ingredient.category, ingredient.name, ingredient.inventoryItemId, inventoryItems)
    if (!linkedItem) {
      continue
    }

    const scaledQuantity = ingredient.quantity * scaleFactor
    const converted = convertUnit(scaledQuantity, ingredient.unit, linkedItem.unit)

    if (converted == null || converted <= 0) {
      continue
    }

    const roundedConverted = round(converted, 4)
    const existing = aggregatedByItemId.get(linkedItem.id)

    if (!existing) {
      aggregatedByItemId.set(linkedItem.id, {
        inventoryItemId: linkedItem.id,
        ingredientName: linkedItem.name,
        category: linkedItem.category,
        unit: linkedItem.unit,
        sourceQuantity: roundedConverted,
        sourceUnit: linkedItem.unit,
        reservedQuantity: roundedConverted,
        consumedQuantity: 0,
        returnedQuantity: 0,
      })
      continue
    }

    const sourceQuantity = round(existing.sourceQuantity + roundedConverted, 4)
    const reservedQuantity = round(existing.reservedQuantity + roundedConverted, 4)

    aggregatedByItemId.set(linkedItem.id, {
      ...existing,
      sourceQuantity,
      reservedQuantity,
    })
  }

  return [...aggregatedByItemId.values()].sort((a, b) => {
    if (a.category === b.category) {
      return a.ingredientName.localeCompare(b.ingredientName)
    }

    return a.category.localeCompare(b.category)
  })
}

interface GravityTooltipProps {
  active?: boolean
  payload?: Array<{ value?: number }>
  label?: string | number
}

function GravityTooltip({ active, payload, label }: GravityTooltipProps) {
  if (active && payload && payload.length > 0) {
    const value = payload[0]?.value

    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return null
    }

    return (
      <div className="rounded-xl border border-border bg-card px-3 py-2 shadow-lg">
        <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
          {label ?? 'Reading'}
        </div>
        <div className="text-teal-500" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
          SG {value.toFixed(3)}
        </div>
        <div className="text-sky-500" style={{ fontSize: '0.75rem' }}>
          {sgToPlato(value).toFixed(1)}°P
        </div>
      </div>
    )
  }

  return null
}

interface StartBatchModalProps {
  recipes: Recipe[]
  inventoryItems: InventoryItem[]
  profiles: EquipmentProfile[]
  batches: Batch[]
  onClose: () => void
  onStart: (input: {
    recipe: Recipe
    targetBatchSizeGallons: number
    equipmentProfile: EquipmentProfile | null
    reserveInventoryOnStart: boolean
    reservations: BatchReservation[]
    batchNumber: number
  }) => Promise<void>
}

function StartBatchModal({ recipes, inventoryItems, profiles, batches, onClose, onStart }: StartBatchModalProps) {
  const [step, setStep] = useState(1)
  const [selectedRecipeId, setSelectedRecipeId] = useState(recipes[0]?.id ?? null)
  const [targetBatchSize, setTargetBatchSize] = useState(recipes[0]?.batchSizeGallons?.toString() ?? '5.5')
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(profiles[0]?.id ?? null)
  const [reserveInventoryOnStart, setReserveInventoryOnStart] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const selectedRecipe = useMemo(() => recipes.find((recipe) => recipe.id === selectedRecipeId) ?? null, [recipes, selectedRecipeId])
  const selectedProfile = useMemo(
    () => profiles.find((profile) => profile.id === selectedProfileId) ?? null,
    [profiles, selectedProfileId],
  )

  const parsedTargetBatchSize = Number(targetBatchSize)
  const targetBatchSizeGallons = Number.isFinite(parsedTargetBatchSize) && parsedTargetBatchSize > 0 ? parsedTargetBatchSize : null

  const reservations = useMemo(() => {
    if (!selectedRecipe || targetBatchSizeGallons == null) {
      return []
    }

    return buildBatchReservations(selectedRecipe, targetBatchSizeGallons, inventoryItems)
  }, [selectedRecipe, targetBatchSizeGallons, inventoryItems])

  const nextBatchNumber = useMemo(() => {
    if (!selectedRecipe) {
      return 1
    }

    const maxNumber = batches
      .filter((batch) => batch.recipeSnapshot.sourceRecipeId === selectedRecipe.id)
      .reduce((max, batch) => Math.max(max, batch.batchNumber), 0)

    return maxNumber + 1
  }, [batches, selectedRecipe])

  const expectedMetrics = useMemo(() => {
    if (!selectedRecipe || targetBatchSizeGallons == null) {
      return null
    }

    const recipeInput = toRecipeInput(selectedRecipe)
    const theoreticalPoints = calculateTheoreticalGravityPoints(recipeInput, targetBatchSizeGallons)

    const scaledOg = theoreticalPoints <= 0 ? 1 : 1 + (theoreticalPoints * (selectedRecipe.brewhouseEfficiencyPercent / 100)) / targetBatchSizeGallons / 1000
    const fgPoints = ((scaledOg - 1) * 1000) * (1 - selectedRecipe.attenuationPercent / 100)
    const scaledFg = 1 + fgPoints / 1000

    const hopRows = selectedRecipe.hops
      .filter((hop) => hop.boilTimeMinutes > 0)
      .map((hop) => {
        const scaledQty = hop.quantity * (targetBatchSizeGallons / selectedRecipe.batchSizeGallons)
        const ounces = convertUnit(scaledQty, hop.unit, 'oz') ?? 0
        const alpha = hop.alphaAcidPercent ?? 0
        const bignessFactor = 1.65 * Math.pow(0.000125, scaledOg - 1)
        const boilTimeFactor = (1 - Math.exp(-0.04 * hop.boilTimeMinutes)) / 4.15
        const utilization = bignessFactor * boilTimeFactor

        return ((alpha / 100) * ounces * 7490 * utilization) / targetBatchSizeGallons
      })

    const ibu = hopRows.reduce((total, value) => total + value, 0)

    return {
      theoreticalGravityPoints: round(theoreticalPoints, 2),
      og: round(scaledOg, 3),
      fg: round(scaledFg, 3),
      abv: round(calcAbv(scaledOg, scaledFg), 1),
      ibu: round(ibu, 1),
    }
  }, [selectedRecipe, targetBatchSizeGallons])

  const handleStart = async () => {
    if (!selectedRecipe) {
      toast.error('Select a recipe before starting a batch.')
      return
    }

    if (targetBatchSizeGallons == null) {
      toast.error('Batch size must be greater than zero.')
      return
    }

    if (!expectedMetrics) {
      toast.error('Unable to compute expected batch metrics.')
      return
    }

    setIsSubmitting(true)

    try {
      await onStart({
        recipe: selectedRecipe,
        targetBatchSizeGallons,
        equipmentProfile: selectedProfile,
        reserveInventoryOnStart,
        reservations,
        batchNumber: nextBatchNumber,
      })
      onClose()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border p-5">
          <div>
            <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
              Start New Batch
            </h2>
            <div className="text-muted-foreground" style={{ fontSize: '0.75rem' }}>
              Step {step} of 3
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 transition-colors hover:bg-accent">
            <X size={18} />
          </button>
        </div>

        <div className="flex gap-1.5 bg-muted/20 px-5 py-3">
          {[1, 2, 3].map((currentStep) => (
            <div
              key={currentStep}
              className={`h-1.5 flex-1 rounded-full transition-colors ${currentStep <= step ? 'bg-teal-500' : 'bg-muted'}`}
            />
          ))}
        </div>

        <div className="p-5">
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-foreground" style={{ fontSize: '0.85rem', fontWeight: 500 }}>
                  Select Recipe
                </label>
                <div className="space-y-2">
                  {recipes.map((recipe) => {
                    const color = srmToHex(Math.max(1, recipe.hops.length + recipe.malts.length))

                    return (
                      <button
                        key={recipe.id}
                        type="button"
                        onClick={() => {
                          setSelectedRecipeId(recipe.id)
                          setTargetBatchSize(recipe.batchSizeGallons.toString())
                        }}
                        className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-all ${
                          selectedRecipeId === recipe.id ? 'border-teal-500 bg-teal-500/5' : 'border-border hover:bg-accent'
                        }`}
                      >
                        <div className="h-8 w-8 shrink-0 rounded-lg" style={{ background: color }} />
                        <div className="flex-1">
                          <div className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 500 }}>
                            {recipe.name}
                          </div>
                          <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                            {recipe.style} · OG {(expectedMetrics?.og ?? 1).toFixed(3)}
                          </div>
                        </div>
                        {selectedRecipeId === recipe.id ? <CheckCircle2 size={16} className="shrink-0 text-teal-500" /> : null}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-foreground" style={{ fontSize: '0.85rem', fontWeight: 500 }}>
                  Equipment Profile
                </label>
                <select
                  value={selectedProfileId ?? ''}
                  onChange={(event) => setSelectedProfileId(event.target.value || null)}
                  className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-foreground transition-colors focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                  style={{ fontSize: '0.875rem' }}
                >
                  <option value="">No profile</option>
                  {profiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-foreground" style={{ fontSize: '0.85rem', fontWeight: 500 }}>
                  Batch Size (gal)
                </label>
                <input
                  type="number"
                  value={targetBatchSize}
                  onChange={(event) => setTargetBatchSize(event.target.value)}
                  className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-foreground transition-colors focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                  style={{ fontSize: '0.875rem' }}
                  step="0.25"
                  min="0"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Target OG', value: expectedMetrics ? expectedMetrics.og.toFixed(3) : '—' },
                  { label: 'Target FG', value: expectedMetrics ? expectedMetrics.fg.toFixed(3) : '—' },
                  { label: 'Est. ABV', value: expectedMetrics ? `${expectedMetrics.abv.toFixed(1)}%` : '—' },
                  { label: 'Est. IBU', value: expectedMetrics ? expectedMetrics.ibu.toFixed(1) : '—' },
                ].map(({ label, value }) => (
                  <div key={label} className="rounded-xl bg-muted/40 p-3">
                    <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                      {label}
                    </div>
                    <div className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
                      {value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 3 && selectedRecipe && (
            <div className="space-y-4">
              <div className="space-y-2 rounded-xl bg-muted/30 p-4">
                <div className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                  Batch Summary
                </div>
                {[
                  { label: 'Recipe', value: selectedRecipe.name },
                  { label: 'Equipment', value: selectedProfile?.name ?? 'No profile' },
                  {
                    label: 'Batch Size',
                    value: `${targetBatchSizeGallons != null ? targetBatchSizeGallons.toFixed(2) : '0.00'} gal`,
                  },
                  { label: 'Batch #', value: `#${nextBatchNumber}` },
                  {
                    label: 'To Reserve',
                    value: `${reservations.length} linked items`,
                  },
                ].map(({ label, value }) => (
                  <div key={label} className="flex justify-between gap-4">
                    <span className="text-muted-foreground" style={{ fontSize: '0.8rem' }}>
                      {label}
                    </span>
                    <span className="text-right text-foreground" style={{ fontSize: '0.8rem', fontWeight: 500 }}>
                      {value}
                    </span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setReserveInventoryOnStart((value) => !value)}
                className={`flex w-full cursor-pointer items-center justify-between rounded-xl border p-3.5 text-left transition-all ${
                  reserveInventoryOnStart ? 'border-teal-500 bg-teal-500/5' : 'border-border'
                }`}
              >
                <div>
                  <div className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 500 }}>
                    Reserve Ingredients
                  </div>
                  <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Reserve linked inventory when batch starts.
                  </div>
                </div>
                <div className={`relative h-6 w-10 rounded-full transition-colors ${reserveInventoryOnStart ? 'bg-teal-500' : 'bg-muted'}`}>
                  <div className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all ${reserveInventoryOnStart ? 'left-5' : 'left-1'}`} />
                </div>
              </button>
            </div>
          )}
        </div>

        <div className="flex gap-3 border-t border-border p-5">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((currentStep) => Math.max(1, currentStep - 1))}
              className="flex-1 rounded-xl border border-border bg-card py-2.5 text-foreground transition-colors hover:bg-accent"
              style={{ fontSize: '0.875rem' }}
            >
              Back
            </button>
          ) : null}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((currentStep) => Math.min(3, currentStep + 1))}
              className="flex-1 rounded-xl bg-teal-500 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600"
              style={{ fontSize: '0.875rem', fontWeight: 500 }}
              disabled={!selectedRecipe}
            >
              Continue
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStart}
              className="flex-1 rounded-xl bg-teal-500 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-60"
              style={{ fontSize: '0.875rem', fontWeight: 500 }}
              disabled={isSubmitting || !selectedRecipe || targetBatchSizeGallons == null}
            >
              {isSubmitting ? 'Starting…' : 'Start Brew Day'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

interface FinalizeBatchModalProps {
  batch: Batch
  onClose: () => void
  onSubmit: (reservations: Array<{ inventoryItemId: string; consumedQuantity: number }>) => Promise<void>
}

function FinalizeBatchModal({ batch, onClose, onSubmit }: FinalizeBatchModalProps) {
  const [consumedValues, setConsumedValues] = useState<Record<string, string>>(() => {
    const initialState: Record<string, string> = {}

    for (const reservation of batch.reservations) {
      initialState[reservation.inventoryItemId] = reservation.reservedQuantity.toString()
    }

    return initialState
  })
  const [isSubmitting, setIsSubmitting] = useState(false)

  const previewReservations = useMemo(() => {
    return applyFinalizationToReservations(batch.reservations, {
      reservations: batch.reservations.map((reservation) => ({
        inventoryItemId: reservation.inventoryItemId,
        consumedQuantity: Number(consumedValues[reservation.inventoryItemId] ?? reservation.reservedQuantity),
      })),
    })
  }, [batch.reservations, consumedValues])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    try {
      const payload = batch.reservations.map((reservation) => {
        const value = Number(consumedValues[reservation.inventoryItemId] ?? reservation.reservedQuantity)

        if (!Number.isFinite(value)) {
          throw new Error(`Consumed quantity for ${reservation.ingredientName} is invalid.`)
        }

        return {
          inventoryItemId: reservation.inventoryItemId,
          consumedQuantity: value,
        }
      })

      setIsSubmitting(true)
      await onSubmit(payload)
      onClose()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border p-5">
          <div>
            <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
              Finalize Batch
            </h2>
            <div className="text-muted-foreground" style={{ fontSize: '0.75rem' }}>
              Consumes reserved amounts and auto-returns unused quantities.
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 transition-colors hover:bg-accent">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="max-h-[60vh] space-y-3 overflow-y-auto p-5">
            {batch.reservations.length === 0 ? (
              <div className="rounded-xl border border-border bg-muted/30 p-3 text-muted-foreground" style={{ fontSize: '0.82rem' }}>
                This batch has no reserved inventory. Finalization will only mark the batch completed.
              </div>
            ) : null}

            {previewReservations.map((reservation) => (
              <div key={reservation.inventoryItemId} className="rounded-xl border border-border p-3">
                <div className="mb-2 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-foreground" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                      {reservation.ingredientName}
                    </p>
                    <p className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                      Reserved {formatQuantity(reservation.reservedQuantity)} {reservation.unit}
                    </p>
                  </div>
                  <span className="rounded-lg bg-muted px-2 py-1 text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                    {reservation.category}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                      Consumed
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={reservation.reservedQuantity}
                      step="0.0001"
                      value={consumedValues[reservation.inventoryItemId] ?? reservation.reservedQuantity}
                      onChange={(event) =>
                        setConsumedValues((prev) => ({
                          ...prev,
                          [reservation.inventoryItemId]: event.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                    />
                  </div>
                  <div className="rounded-xl bg-muted/30 px-3 py-2">
                    <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                      Auto Return
                    </div>
                    <div className="text-foreground" style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                      {formatQuantity(reservation.returnedQuantity)} {reservation.unit}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-3 border-t border-border p-5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-border bg-card py-2.5 text-foreground transition-colors hover:bg-accent"
              style={{ fontSize: '0.875rem' }}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 rounded-xl bg-teal-500 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-60"
              style={{ fontSize: '0.875rem', fontWeight: 500 }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Finalizing…' : 'Finalize Batch'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

const measurementTargetOptions: Array<{
  value: BatchMeasurementTarget
  label: string
  description: string
  units: BatchMeasurementUnit[]
}> = [
  {
    value: 'pre-boil-gravity',
    label: 'Pre-Boil Gravity',
    description: 'Gravity before boil',
    units: ['SG', 'Plato', 'Brix'],
  },
  {
    value: 'original-gravity',
    label: 'Original Gravity',
    description: 'Gravity into fermenter',
    units: ['SG', 'Plato', 'Brix'],
  },
  {
    value: 'mash-ph',
    label: 'Mash pH',
    description: 'Mash acidity reading',
    units: ['pH'],
  },
  {
    value: 'temperature',
    label: 'Temperature',
    description: 'Mash/boil temperature',
    units: ['F', 'C'],
  },
  {
    value: 'pre-boil-volume',
    label: 'Pre-Boil Volume',
    description: 'Kettle volume before boil',
    units: ['gal', 'L'],
  },
  {
    value: 'post-boil-volume',
    label: 'Post-Boil Volume',
    description: 'Kettle volume after boil',
    units: ['gal', 'L'],
  },
  {
    value: 'into-fermenter-volume',
    label: 'Into Fermenter',
    description: 'Final transfer volume',
    units: ['gal', 'L'],
  },
  {
    value: 'boil-duration',
    label: 'Boil Duration',
    description: 'Actual boil time',
    units: ['min'],
  },
]

export function BrewDayPage() {
  const { recipes, isLoading: recipesLoading, errorMessage: recipesError } = useRecipes()
  const { items: inventoryItems, isLoading: inventoryLoading, errorMessage: inventoryError } = useInventory()
  const { profiles, isLoading: profilesLoading, errorMessage: profilesError } = useEquipmentProfiles()
  const {
    batches,
    activeBatch,
    isLoading: batchesLoading,
    errorMessage: batchesError,
    createBatch,
    advanceStep,
    logMeasurement,
    finalizeBatch,
  } = useBatches()

  const [startModalOpen, setStartModalOpen] = useState(false)
  const [finalizeModalOpen, setFinalizeModalOpen] = useState(false)
  const [measurementTarget, setMeasurementTarget] = useState<BatchMeasurementTarget>('pre-boil-gravity')
  const [measurementUnit, setMeasurementUnit] = useState<BatchMeasurementUnit>('SG')
  const [measurementValue, setMeasurementValue] = useState('')
  const [isMeasurementSubmitting, setIsMeasurementSubmitting] = useState(false)
  const [isStepSubmitting, setIsStepSubmitting] = useState(false)
  const [isFinalizeSubmitting, setIsFinalizeSubmitting] = useState(false)

  const loading = recipesLoading || inventoryLoading || profilesLoading || batchesLoading
  const errorMessage = recipesError ?? inventoryError ?? profilesError ?? batchesError

  const selectedMeasurementTarget = useMemo(
    () => measurementTargetOptions.find((option) => option.value === measurementTarget) ?? measurementTargetOptions[0],
    [measurementTarget],
  )

  const measurementUnits = selectedMeasurementTarget.units

  const currentMeasurementUnit = useMemo(() => {
    if (measurementUnits.includes(measurementUnit)) {
      return measurementUnit
    }

    return measurementUnits[0]
  }, [measurementUnit, measurementUnits])

  const activeStepId = useMemo(() => {
    if (!activeBatch) {
      return BREW_STEPS[0].id
    }

    return findCurrentBrewStep(activeBatch)
  }, [activeBatch])

  const gravityData = useMemo(() => (activeBatch ? mapGravityTrend(activeBatch) : []), [activeBatch])

  const expectedRows = useMemo(() => {
    if (!activeBatch) {
      return []
    }

    return buildExpectedActualRows(activeBatch.expected, activeBatch.actual)
  }, [activeBatch])

  const displayedCurrentGravity = useMemo(() => {
    if (!activeBatch) {
      return null
    }

    if (gravityData.length > 0) {
      return gravityData[gravityData.length - 1].sg
    }

    return activeBatch.actual.originalGravitySg ?? activeBatch.actual.preBoilGravitySg ?? activeBatch.expected.og
  }, [activeBatch, gravityData])

  const displayedOg = activeBatch?.actual.originalGravitySg ?? activeBatch?.expected.og ?? null
  const estimatedAbv = displayedOg != null && displayedCurrentGravity != null ? calcAbv(displayedOg, displayedCurrentGravity) : null
  const attenuation = displayedOg != null && displayedCurrentGravity != null ? calcAttenuation(displayedOg, displayedCurrentGravity) : null

  const handleStartBatch = async ({
    recipe,
    targetBatchSizeGallons,
    equipmentProfile,
    reserveInventoryOnStart,
    reservations,
    batchNumber,
  }: {
    recipe: Recipe
    targetBatchSizeGallons: number
    equipmentProfile: EquipmentProfile | null
    reserveInventoryOnStart: boolean
    reservations: BatchReservation[]
    batchNumber: number
  }) => {
    try {
      const recipeInput = toRecipeInput(recipe)
      const theoreticalGravityPoints = calculateTheoreticalGravityPoints(recipeInput, targetBatchSizeGallons)

      const scaledOg = theoreticalGravityPoints <= 0 ? 1 : 1 + (theoreticalGravityPoints * (recipe.brewhouseEfficiencyPercent / 100)) / targetBatchSizeGallons / 1000
      const fgPoints = ((scaledOg - 1) * 1000) * (1 - recipe.attenuationPercent / 100)
      const scaledFg = 1 + fgPoints / 1000

      let ibu = 0
      for (const hop of recipe.hops) {
        const scaledQuantity = hop.quantity * (targetBatchSizeGallons / recipe.batchSizeGallons)
        const ounces = convertUnit(scaledQuantity, hop.unit, 'oz')

        if (ounces == null || ounces <= 0) {
          continue
        }

        const alphaAcid = hop.alphaAcidPercent ?? 0
        const bignessFactor = 1.65 * Math.pow(0.000125, scaledOg - 1)
        const boilTimeFactor = (1 - Math.exp(-0.04 * hop.boilTimeMinutes)) / 4.15
        const utilization = bignessFactor * boilTimeFactor

        ibu += ((alphaAcid / 100) * ounces * 7490 * utilization) / targetBatchSizeGallons
      }

      await createBatch({
        recipeSnapshot: {
          sourceRecipeId: recipe.id,
          recipe: recipeInput,
        },
        recipeName: recipe.name,
        recipeStyle: recipe.style,
        batchNumber,
        targetBatchSizeGallons,
        equipmentProfileId: equipmentProfile?.id ?? null,
        equipmentProfileName: equipmentProfile?.name ?? null,
        reserveInventoryOnStart,
        expected: {
          batchSizeGallons: round(targetBatchSizeGallons, 2),
          og: round(scaledOg, 3),
          fg: round(scaledFg, 3),
          abv: round(calcAbv(scaledOg, scaledFg), 1),
          ibu: round(ibu, 1),
          mashEfficiencyPercent: equipmentProfile?.mashEfficiencyPercent ?? null,
          brewhouseEfficiencyPercent: equipmentProfile?.brewhouseEfficiencyPercent ?? recipe.brewhouseEfficiencyPercent,
          theoreticalGravityPoints: round(theoreticalGravityPoints, 2),
        },
        reservations: reserveInventoryOnStart ? reservations : [],
      })

      toast.success('Batch started successfully.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to start batch.')
      throw error
    }
  }

  const handleCompleteStep = async (stepId: BrewStepId) => {
    if (!activeBatch || isStepSubmitting) {
      return
    }

    setIsStepSubmitting(true)

    try {
      await advanceStep(activeBatch.id, stepId)
      toast.success('Brew step completed.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to complete step.')
    } finally {
      setIsStepSubmitting(false)
    }
  }

  const handleLogMeasurement = async () => {
    if (!activeBatch || isMeasurementSubmitting) {
      return
    }

    const value = Number(measurementValue)
    if (!Number.isFinite(value)) {
      toast.error('Enter a valid measurement value.')
      return
    }

    if (batchMeasurementTargetSchema.safeParse(measurementTarget).success === false) {
      toast.error('Measurement target is invalid.')
      return
    }

    setIsMeasurementSubmitting(true)

    try {
      await logMeasurement(activeBatch.id, {
        target: measurementTarget,
        value,
        unit: currentMeasurementUnit,
        stepId: activeStepId,
      })

      setMeasurementValue('')
      toast.success('Measurement logged.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to log measurement.')
    } finally {
      setIsMeasurementSubmitting(false)
    }
  }

  const handleFinalizeBatch = async (reservations: Array<{ inventoryItemId: string; consumedQuantity: number }>) => {
    if (!activeBatch || isFinalizeSubmitting) {
      return
    }

    setIsFinalizeSubmitting(true)

    try {
      await finalizeBatch(activeBatch.id, { reservations })
      toast.success('Batch finalized. Inventory consumed and unused reservations returned.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to finalize batch.')
      throw error
    } finally {
      setIsFinalizeSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-7xl p-4 lg:p-8">
      {startModalOpen ? (
        <StartBatchModal
          recipes={recipes}
          inventoryItems={inventoryItems}
          profiles={profiles}
          batches={batches}
          onClose={() => setStartModalOpen(false)}
          onStart={handleStartBatch}
        />
      ) : null}

      {activeBatch && finalizeModalOpen ? (
        <FinalizeBatchModal
          batch={activeBatch}
          onClose={() => setFinalizeModalOpen(false)}
          onSubmit={handleFinalizeBatch}
        />
      ) : null}

      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-foreground" style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
            Brew Day
          </h1>
          <p className="text-muted-foreground" style={{ fontSize: '0.85rem' }}>
            Active batches & measurements
          </p>
        </div>

        <button
          type="button"
          onClick={() => setStartModalOpen(true)}
          className="flex items-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600"
          style={{ fontSize: '0.85rem', fontWeight: 500 }}
        >
          <Plus size={16} />
          <span className="hidden sm:inline">Start Batch</span>
        </button>
      </div>

      {errorMessage ? (
        <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-red-700 dark:text-red-300" style={{ fontSize: '0.8rem' }}>
          {errorMessage}
        </div>
      ) : null}

      {loading ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-muted-foreground" style={{ fontSize: '0.85rem' }}>
          Loading brew workflow...
        </div>
      ) : null}

      {!loading && !activeBatch ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
          <FlaskConical size={28} className="mx-auto mb-3 text-teal-500" />
          <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
            No Active Batch
          </h2>
          <p className="mx-auto mt-1 max-w-md text-muted-foreground" style={{ fontSize: '0.82rem' }}>
            Start a new batch to snapshot recipe targets, reserve inventory, and begin brew step logging.
          </p>
          <button
            type="button"
            onClick={() => setStartModalOpen(true)}
            className="mx-auto mt-4 inline-flex items-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600"
            style={{ fontSize: '0.85rem', fontWeight: 500 }}
          >
            <Plus size={16} />
            Start Batch
          </button>
        </div>
      ) : null}

      {!loading && activeBatch ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-3 animate-pulse rounded-full bg-teal-500" />
                    <span className="text-teal-600 dark:text-teal-400" style={{ fontSize: '0.75rem', fontWeight: 500 }}>
                      {activeBatch.status === 'active' ? 'Active' : 'Finalized'}
                    </span>
                  </div>
                  <h2 className="mt-1 text-foreground" style={{ fontSize: '1.1rem', fontWeight: 600 }}>
                    {activeBatch.recipeName} #{activeBatch.batchNumber}
                  </h2>
                  <div className="text-muted-foreground" style={{ fontSize: '0.8rem' }}>
                    Started {formatDate(activeBatch.startedAt)} · {activeBatch.recipeStyle}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFinalizeModalOpen(true)}
                    className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-foreground transition-colors hover:bg-accent"
                    style={{ fontSize: '0.8rem' }}
                  >
                    Finalize
                  </button>
                  <button
                    type="button"
                    className="flex items-center gap-1.5 rounded-xl border border-border bg-muted/40 px-3 py-2 text-foreground transition-colors hover:bg-accent"
                    style={{ fontSize: '0.8rem' }}
                  >
                    <BarChart3 size={14} />
                    Log Reading
                  </button>
                </div>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  {
                    label: 'OG',
                    value: displayedOg == null ? '—' : displayedOg.toFixed(3),
                    sub: displayedOg == null ? '—' : `${sgToPlato(displayedOg).toFixed(1)}°P`,
                    color: 'text-teal-500',
                  },
                  {
                    label: 'Current',
                    value: displayedCurrentGravity == null ? '—' : displayedCurrentGravity.toFixed(3),
                    sub: displayedCurrentGravity == null ? '—' : `${sgToPlato(displayedCurrentGravity).toFixed(1)}°P`,
                    color: 'text-sky-500',
                  },
                  {
                    label: 'Est. ABV',
                    value: estimatedAbv == null ? '—' : `${estimatedAbv.toFixed(1)}%`,
                    sub: 'at current SG',
                    color: 'text-violet-500',
                  },
                  {
                    label: 'Attenuation',
                    value: attenuation == null ? '—' : `${attenuation.toFixed(0)}%`,
                    sub: 'apparent',
                    color: 'text-amber-500',
                  },
                ].map(({ label, value, sub, color }) => (
                  <div key={label} className="rounded-xl bg-muted/30 p-3 text-center">
                    <div className="text-muted-foreground" style={{ fontSize: '0.65rem' }}>
                      {label}
                    </div>
                    <div className={color} style={{ fontSize: '1rem', fontWeight: 700 }}>
                      {value}
                    </div>
                    <div className="text-muted-foreground" style={{ fontSize: '0.62rem' }}>
                      {sub}
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <div className="mb-2 text-muted-foreground" style={{ fontSize: '0.75rem', fontWeight: 500 }}>
                  GRAVITY PROGRESSION
                </div>
                <ResponsiveContainer width="100%" height={160}>
                  <LineChart data={gravityData} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[1.0, 1.09]}
                      tickFormatter={(value: number) => value.toFixed(2)}
                      tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<GravityTooltip />} />
                    <ReferenceLine
                      y={activeBatch.expected.fg}
                      stroke="#f59e0b"
                      strokeDasharray="4 4"
                      label={{ value: 'FG', fill: '#f59e0b', fontSize: 10, position: 'right' }}
                    />
                    <Line
                      type="monotone"
                      dataKey="sg"
                      stroke="#0d9488"
                      strokeWidth={2.5}
                      dot={{ fill: '#0d9488', r: 3, strokeWidth: 0 }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <h3 className="mb-3 text-foreground" style={{ fontSize: '0.95rem', fontWeight: 600 }}>
                Planned vs Actual
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="px-2 py-2 text-left text-muted-foreground" style={{ fontSize: '0.7rem', fontWeight: 500 }}>
                        PARAMETER
                      </th>
                      <th className="px-2 py-2 text-center text-muted-foreground" style={{ fontSize: '0.7rem', fontWeight: 500 }}>
                        PLANNED
                      </th>
                      <th className="px-2 py-2 text-center text-muted-foreground" style={{ fontSize: '0.7rem', fontWeight: 500 }}>
                        ACTUAL
                      </th>
                      <th className="px-2 py-2 text-center text-muted-foreground" style={{ fontSize: '0.7rem', fontWeight: 500 }}>
                        DIFF
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {expectedRows.map((row) => (
                      <tr key={row.label} className="border-b border-border last:border-0">
                        <td className="px-2 py-2.5 text-foreground" style={{ fontSize: '0.82rem' }}>
                          {row.label}
                        </td>
                        <td className="px-2 py-2.5 text-center text-muted-foreground" style={{ fontSize: '0.82rem' }}>
                          {row.planned}
                        </td>
                        <td
                          className={`px-2 py-2.5 text-center ${row.actual == null ? 'text-muted-foreground' : 'text-foreground'}`}
                          style={{ fontSize: '0.82rem', fontWeight: row.actual == null ? 400 : 500 }}
                        >
                          {row.actual ?? '—'}
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          {row.actual != null ? (
                            row.match === true ? (
                              <CheckCircle2 size={14} className="mx-auto text-emerald-500" />
                            ) : row.match === false ? (
                              <AlertCircle size={14} className="mx-auto text-amber-500" />
                            ) : (
                              <span className="text-muted-foreground" style={{ fontSize: '0.75rem' }}>
                                —
                              </span>
                            )
                          ) : (
                            <span className="text-muted-foreground" style={{ fontSize: '0.75rem' }}>
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <h3 className="mb-4 text-foreground" style={{ fontSize: '0.95rem', fontWeight: 600 }}>
                Brew Steps
              </h3>
              <div className="space-y-1">
                {BREW_STEPS.map((step) => {
                  const isDone = activeBatch.completedStepIds.includes(step.id)
                  const isActive = activeStepId === step.id
                  const StepIcon =
                    step.id === 'strike-water' || step.id === 'lautering'
                      ? Droplets
                      : step.id === 'boil'
                        ? FlaskConical
                        : step.id === 'mash-rest'
                          ? Clock
                          : step.id === 'pitch-yeast'
                            ? Zap
                            : Thermometer

                  return (
                    <div
                      key={step.id}
                      className={`flex items-start gap-3 rounded-xl p-3 transition-all ${
                        isActive
                          ? 'border border-teal-500/30 bg-teal-500/10'
                          : isDone
                            ? 'opacity-60'
                            : 'cursor-pointer hover:bg-accent'
                      }`}
                    >
                      <div className="mt-0.5 shrink-0">
                        {isDone ? (
                          <CheckCircle2 size={18} className="text-teal-500" />
                        ) : isActive ? (
                          <div className="flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-teal-500">
                            <div className="h-2 w-2 animate-pulse rounded-full bg-teal-500" />
                          </div>
                        ) : (
                          <Circle size={18} className="text-muted-foreground" />
                        )}
                      </div>

                      <div className="flex-1">
                        <div
                          className={`${isActive ? 'text-teal-600 dark:text-teal-400' : isDone ? 'text-muted-foreground line-through' : 'text-foreground'}`}
                          style={{ fontSize: '0.82rem', fontWeight: isActive ? 500 : 400 }}
                        >
                          {step.label}
                        </div>
                        {(isActive || !isDone) && (
                          <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                            {step.description}
                          </div>
                        )}
                      </div>

                      {isActive ? (
                        <button
                          type="button"
                          onClick={() => handleCompleteStep(step.id)}
                          className="shrink-0 rounded-lg bg-teal-500 px-2.5 py-1 text-white transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-60"
                          style={{ fontSize: '0.7rem', fontWeight: 500 }}
                          disabled={isStepSubmitting}
                        >
                          Done
                        </button>
                      ) : null}

                      <StepIcon size={14} className="shrink-0 text-muted-foreground" />
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <BarChart3 size={16} className="text-teal-500" />
                <h3 className="text-foreground" style={{ fontSize: '0.95rem', fontWeight: 600 }}>
                  Measurement Input
                </h3>
              </div>

              <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
                {measurementTargetOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setMeasurementTarget(option.value)
                      setMeasurementUnit(option.units[0])
                      setMeasurementValue('')
                    }}
                    className={`rounded-lg px-2 py-1.5 text-left transition-all ${
                      option.value === measurementTarget ? 'bg-card text-teal-600 shadow-sm dark:text-teal-400' : 'text-muted-foreground hover:text-foreground'
                    }`}
                    style={{ fontSize: '0.68rem', fontWeight: option.value === measurementTarget ? 500 : 400 }}
                  >
                    <div>{option.label}</div>
                  </button>
                ))}
              </div>

              <div className="mb-3 rounded-xl bg-muted/30 p-2 text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                {selectedMeasurementTarget.description} · step: {BREW_STEPS.find((step) => step.id === activeStepId)?.label}
              </div>

              <div className="mb-4 flex gap-1 rounded-xl bg-muted p-1">
                {measurementUnits.map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setMeasurementUnit(unit)}
                    className={`flex-1 rounded-lg py-1.5 transition-all ${
                      currentMeasurementUnit === unit ? 'bg-card text-teal-600 shadow-sm dark:text-teal-400' : 'text-muted-foreground hover:text-foreground'
                    }`}
                    style={{ fontSize: '0.78rem', fontWeight: currentMeasurementUnit === unit ? 500 : 400 }}
                  >
                    {unit}
                  </button>
                ))}
              </div>

              <div className="mb-4">
                <label className="mb-1.5 block text-muted-foreground" style={{ fontSize: '0.75rem' }}>
                  {selectedMeasurementTarget.label}
                </label>
                <input
                  type="number"
                  value={measurementValue}
                  onChange={(event) => setMeasurementValue(event.target.value)}
                  placeholder={
                    currentMeasurementUnit === 'SG'
                      ? '1.052'
                      : currentMeasurementUnit === 'Plato'
                        ? '13.0'
                        : currentMeasurementUnit === 'Brix'
                          ? '13.5'
                          : currentMeasurementUnit === 'pH'
                            ? '5.3'
                            : currentMeasurementUnit === 'F'
                              ? '152'
                              : currentMeasurementUnit === 'C'
                                ? '67'
                                : currentMeasurementUnit === 'gal'
                                  ? '6.8'
                                  : currentMeasurementUnit === 'L'
                                    ? '25.7'
                                    : '60'
                  }
                  step={currentMeasurementUnit === 'SG' ? '0.001' : '0.1'}
                  className="w-full rounded-xl border border-border bg-muted px-4 py-3 text-center text-foreground placeholder:text-muted-foreground transition-colors focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                  style={{ fontSize: '1.3rem', fontWeight: 600 }}
                />
              </div>

              {measurementTarget === 'pre-boil-gravity' || measurementTarget === 'original-gravity' ? (
                <div className="mb-3 grid grid-cols-2 gap-2">
                  {(() => {
                    const parsed = Number(measurementValue)

                    if (!Number.isFinite(parsed)) {
                      return null
                    }

                    const sg = normalizeGravityToSg(
                      currentMeasurementUnit === 'SG' || currentMeasurementUnit === 'Plato' || currentMeasurementUnit === 'Brix'
                        ? currentMeasurementUnit
                        : 'SG',
                      parsed,
                    )

                    return [
                      { label: 'SG', value: sg.toFixed(3) },
                      { label: 'Plato', value: `${sgToPlato(sg).toFixed(1)}°P` },
                      { label: 'Brix', value: (sgToPlato(sg) * 1.04).toFixed(1) },
                    ].map((entry) => (
                      <div key={entry.label} className="rounded-xl border border-border bg-muted/30 p-2.5">
                        <div className="text-muted-foreground" style={{ fontSize: '0.65rem' }}>
                          {entry.label}
                        </div>
                        <div className="text-foreground" style={{ fontSize: '0.95rem', fontWeight: 600 }}>
                          {entry.value}
                        </div>
                      </div>
                    ))
                  })()}
                </div>
              ) : null}

              <button
                type="button"
                onClick={handleLogMeasurement}
                className="w-full rounded-xl bg-teal-500 py-2.5 text-white transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-60"
                style={{ fontSize: '0.875rem', fontWeight: 500 }}
                disabled={!activeBatch || isMeasurementSubmitting}
              >
                {isMeasurementSubmitting ? 'Logging…' : 'Log Reading'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
