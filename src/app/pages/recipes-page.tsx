import { useEffect, useMemo, useState } from 'react'
import {
  Book,
  CheckCircle2,
  Copy,
  FlaskConical,
  Hop,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Wheat,
  X,
  XCircle,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { useNavigate } from 'react-router-dom'

import {
  DEFAULT_RECIPE_VALUES,
  calculateRecipeBrewability,
  calculateRecipeMetrics,
  formatPlato,
  formatSpecificGravity,
  recipeInputSchema,
  srmToHex,
  type Recipe,
  type RecipeBrewabilityResult,
  type RecipeBrewabilityStatus,
  type RecipeChemInput,
  type RecipeComputedMetrics,
  type RecipeHopInput,
  type RecipeIngredientCategory,
  type RecipeInput,
  type RecipeInventoryItemSnapshot,
  type RecipeMaltInput,
  type RecipeYeastInput,
} from '@/domain/recipe'
import { type InventoryItem } from '@/domain/inventory'
import { useInventory } from '@/features/inventory/use-inventory'
import { useRecipes } from '@/features/recipes/use-recipes'

const brewabilityConfig: Record<
  RecipeBrewabilityStatus,
  {
    label: string
    color: string
    bg: string
    border: string
    icon: typeof CheckCircle2
  }
> = {
  brewable: {
    label: 'Brewable Now',
    color: 'text-emerald-600 dark:text-emerald-400',
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/30',
    icon: CheckCircle2,
  },
  'with-swaps': {
    label: 'With Swaps',
    color: 'text-amber-600 dark:text-amber-400',
    bg: 'bg-amber-500/10',
    border: 'border-amber-500/30',
    icon: Zap,
  },
  missing: {
    label: 'Missing Items',
    color: 'text-red-500 dark:text-red-400',
    bg: 'bg-red-500/10',
    border: 'border-red-500/30',
    icon: XCircle,
  },
}

interface MaltFormRow {
  rowId: string
  name: string
  quantity: string
  unit: string
  potentialPpg: string
  colorLovibond: string
  inventoryItemId: string
  costPerUnit: string
}

interface HopFormRow {
  rowId: string
  name: string
  quantity: string
  unit: string
  alphaAcidPercent: string
  boilTimeMinutes: string
  use: string
  inventoryItemId: string
  costPerUnit: string
}

interface YeastFormRow {
  rowId: string
  name: string
  quantity: string
  unit: string
  attenuationPercent: string
  inventoryItemId: string
  costPerUnit: string
}

interface ChemFormRow {
  rowId: string
  name: string
  quantity: string
  unit: string
  inventoryItemId: string
  costPerUnit: string
}

interface RecipeFormState {
  name: string
  style: string
  tags: string
  batchSizeGallons: string
  brewhouseEfficiencyPercent: string
  attenuationPercent: string
  notes: string
  malts: MaltFormRow[]
  hops: HopFormRow[]
  yeasts: YeastFormRow[]
  chems: ChemFormRow[]
}

interface RecipeWithDerived {
  recipe: Recipe
  metrics: RecipeComputedMetrics
  brewability: RecipeBrewabilityResult
}

function createRowId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }

  return `row-${Date.now()}-${Math.round(Math.random() * 1_000_000)}`
}

function formatQuantity(value: number): string {
  if (Number.isInteger(value)) {
    return String(value)
  }

  return value.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
}

function parseNumber(value: string, fallback = 0): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) {
    return fallback
  }

  return parsed
}

function parseNullableNumber(value: string): number | null {
  const normalized = value.trim()
  if (!normalized) {
    return null
  }

  const parsed = Number(normalized)
  if (!Number.isFinite(parsed)) {
    return null
  }

  return parsed
}

function parseNullableText(value: string): string | null {
  const normalized = value.trim()
  return normalized.length > 0 ? normalized : null
}

function toInventorySnapshot(items: InventoryItem[]): RecipeInventoryItemSnapshot[] {
  return items.map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    unit: item.unit,
    onHand: item.onHand,
    reserved: item.reserved,
    costPerUnit: item.costPerUnit,
    alphaAcidPercent: item.alphaAcidPercent ?? null,
    colorLovibond: item.colorLovibond ?? null,
  }))
}

function findInventoryMatchId(
  inventory: RecipeInventoryItemSnapshot[],
  category: RecipeIngredientCategory,
  name: string,
): string | null {
  const normalizedName = name.trim().toLowerCase()
  if (!normalizedName) {
    return null
  }

  const match = inventory.find(
    (item) => item.category === category && item.name.trim().toLowerCase() === normalizedName,
  )

  return match?.id ?? null
}

function createDefaultMaltRow(): MaltFormRow {
  return {
    rowId: createRowId(),
    name: '',
    quantity: '0',
    unit: 'lb',
    potentialPpg: '36',
    colorLovibond: '2',
    inventoryItemId: '',
    costPerUnit: '',
  }
}

function createDefaultHopRow(): HopFormRow {
  return {
    rowId: createRowId(),
    name: '',
    quantity: '0',
    unit: 'oz',
    alphaAcidPercent: '6',
    boilTimeMinutes: '60',
    use: 'Boil',
    inventoryItemId: '',
    costPerUnit: '',
  }
}

function createDefaultYeastRow(): YeastFormRow {
  return {
    rowId: createRowId(),
    name: '',
    quantity: '0',
    unit: 'pack',
    attenuationPercent: '',
    inventoryItemId: '',
    costPerUnit: '',
  }
}

function createDefaultChemRow(): ChemFormRow {
  return {
    rowId: createRowId(),
    name: '',
    quantity: '0',
    unit: 'g',
    inventoryItemId: '',
    costPerUnit: '',
  }
}

function toRecipeFormState(recipe?: Recipe): RecipeFormState {
  const source = recipe ?? DEFAULT_RECIPE_VALUES

  return {
    name: source.name,
    style: source.style,
    tags: source.tags.join(', '),
    batchSizeGallons: String(source.batchSizeGallons),
    brewhouseEfficiencyPercent: String(source.brewhouseEfficiencyPercent),
    attenuationPercent: String(source.attenuationPercent),
    notes: source.notes ?? '',
    malts:
      source.malts.length > 0
        ? source.malts.map((malt) => ({
            rowId: createRowId(),
            name: malt.name,
            quantity: String(malt.quantity),
            unit: malt.unit,
            potentialPpg: String(malt.potentialPpg),
            colorLovibond: String(malt.colorLovibond),
            inventoryItemId: malt.inventoryItemId ?? '',
            costPerUnit: malt.costPerUnit == null ? '' : String(malt.costPerUnit),
          }))
        : [createDefaultMaltRow()],
    hops:
      source.hops.length > 0
        ? source.hops.map((hop) => ({
            rowId: createRowId(),
            name: hop.name,
            quantity: String(hop.quantity),
            unit: hop.unit,
            alphaAcidPercent: hop.alphaAcidPercent == null ? '' : String(hop.alphaAcidPercent),
            boilTimeMinutes: String(hop.boilTimeMinutes),
            use: hop.use ?? '',
            inventoryItemId: hop.inventoryItemId ?? '',
            costPerUnit: hop.costPerUnit == null ? '' : String(hop.costPerUnit),
          }))
        : [createDefaultHopRow()],
    yeasts:
      source.yeasts.length > 0
        ? source.yeasts.map((yeast) => ({
            rowId: createRowId(),
            name: yeast.name,
            quantity: String(yeast.quantity),
            unit: yeast.unit,
            attenuationPercent: yeast.attenuationPercent == null ? '' : String(yeast.attenuationPercent),
            inventoryItemId: yeast.inventoryItemId ?? '',
            costPerUnit: yeast.costPerUnit == null ? '' : String(yeast.costPerUnit),
          }))
        : [createDefaultYeastRow()],
    chems:
      source.chems.length > 0
        ? source.chems.map((chem) => ({
            rowId: createRowId(),
            name: chem.name,
            quantity: String(chem.quantity),
            unit: chem.unit,
            inventoryItemId: chem.inventoryItemId ?? '',
            costPerUnit: chem.costPerUnit == null ? '' : String(chem.costPerUnit),
          }))
        : [],
  }
}

function rowsToMalts(rows: MaltFormRow[], inventory: RecipeInventoryItemSnapshot[]): RecipeMaltInput[] {
  return rows
    .map((row) => ({
      name: row.name.trim(),
      quantity: parseNumber(row.quantity),
      unit: row.unit.trim(),
      potentialPpg: parseNumber(row.potentialPpg, 36),
      colorLovibond: parseNumber(row.colorLovibond, 2),
      inventoryItemId: parseNullableText(row.inventoryItemId) ?? findInventoryMatchId(inventory, 'malt', row.name),
      costPerUnit: parseNullableNumber(row.costPerUnit),
    }))
    .filter((row) => row.name.length > 0 && row.quantity > 0)
}

function rowsToHops(rows: HopFormRow[], inventory: RecipeInventoryItemSnapshot[]): RecipeHopInput[] {
  return rows
    .map((row) => ({
      name: row.name.trim(),
      quantity: parseNumber(row.quantity),
      unit: row.unit.trim(),
      alphaAcidPercent: parseNullableNumber(row.alphaAcidPercent),
      boilTimeMinutes: parseNumber(row.boilTimeMinutes, 60),
      use: parseNullableText(row.use),
      inventoryItemId: parseNullableText(row.inventoryItemId) ?? findInventoryMatchId(inventory, 'hop', row.name),
      costPerUnit: parseNullableNumber(row.costPerUnit),
    }))
    .filter((row) => row.name.length > 0 && row.quantity > 0)
}

function rowsToYeasts(rows: YeastFormRow[], inventory: RecipeInventoryItemSnapshot[]): RecipeYeastInput[] {
  return rows
    .map((row) => ({
      name: row.name.trim(),
      quantity: parseNumber(row.quantity),
      unit: row.unit.trim(),
      attenuationPercent: parseNullableNumber(row.attenuationPercent),
      inventoryItemId: parseNullableText(row.inventoryItemId) ?? findInventoryMatchId(inventory, 'yeast', row.name),
      costPerUnit: parseNullableNumber(row.costPerUnit),
    }))
    .filter((row) => row.name.length > 0 && row.quantity > 0)
}

function rowsToChems(rows: ChemFormRow[], inventory: RecipeInventoryItemSnapshot[]): RecipeChemInput[] {
  return rows
    .map((row) => ({
      name: row.name.trim(),
      quantity: parseNumber(row.quantity),
      unit: row.unit.trim(),
      inventoryItemId: parseNullableText(row.inventoryItemId) ?? findInventoryMatchId(inventory, 'chem', row.name),
      costPerUnit: parseNullableNumber(row.costPerUnit),
    }))
    .filter((row) => row.name.length > 0 && row.quantity > 0)
}

function toRecipeInput(
  formState: RecipeFormState,
  inventory: RecipeInventoryItemSnapshot[],
  { allowPlaceholders }: { allowPlaceholders: boolean },
): RecipeInput {
  const name = formState.name.trim()
  const style = formState.style.trim()

  const input = recipeInputSchema.parse({
    name: name.length > 0 ? name : allowPlaceholders ? 'Draft Recipe' : '',
    style: style.length > 0 ? style : allowPlaceholders ? 'Unknown Style' : '',
    tags: formState.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
    batchSizeGallons: parseNumber(formState.batchSizeGallons, 5.5),
    brewhouseEfficiencyPercent: parseNumber(formState.brewhouseEfficiencyPercent, 72),
    attenuationPercent: parseNumber(formState.attenuationPercent, 75),
    malts: rowsToMalts(formState.malts, inventory),
    hops: rowsToHops(formState.hops, inventory),
    yeasts: rowsToYeasts(formState.yeasts, inventory),
    chems: rowsToChems(formState.chems, inventory),
    notes: parseNullableText(formState.notes),
  })

  if (!allowPlaceholders) {
    const ingredientCount = input.malts.length + input.hops.length + input.yeasts.length + input.chems.length
    if (ingredientCount === 0) {
      throw new Error('Add at least one ingredient before saving.')
    }
  }

  return input
}

function StatBadge({ label, value, color }: { label: string; value: string | number; color?: string }) {
  return (
    <div className="min-w-[54px] rounded-xl bg-muted/50 px-3 py-2 text-center">
      <span className="text-muted-foreground" style={{ fontSize: '0.65rem' }}>
        {label}
      </span>
      <span className={color ?? 'text-foreground'} style={{ fontSize: '0.875rem', fontWeight: 600 }}>
        {value}
      </span>
    </div>
  )
}

function RecipeCard({
  item,
  selected,
  onSelect,
}: {
  item: RecipeWithDerived
  selected: boolean
  onSelect: () => void
}) {
  const cfg = brewabilityConfig[item.brewability.status]
  const CfgIcon = cfg.icon
  const srmHex = srmToHex(item.metrics.srm)

  return (
    <div
      onClick={onSelect}
      className={`cursor-pointer rounded-2xl border bg-card p-4 shadow-sm transition-all hover:shadow-md ${
        selected ? 'border-teal-500 ring-2 ring-teal-500/20' : 'border-border'
      }`}
    >
      <div className="mb-3 flex items-start gap-3">
        <div className="relative h-10 w-10 shrink-0 rounded-xl shadow-sm" style={{ background: srmHex }}>
          <div className="absolute inset-0 rounded-xl bg-black/10" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-foreground" style={{ fontSize: '0.9rem', fontWeight: 500 }}>
                {item.recipe.name}
              </div>
              <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                {item.recipe.style} · {formatQuantity(item.recipe.batchSizeGallons)} gal
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full border px-2 py-0.5 ${cfg.bg} ${cfg.color} ${cfg.border} inline-flex items-center gap-1`}
              style={{ fontSize: '0.65rem', fontWeight: 500 }}
            >
              <CfgIcon size={10} />
              {cfg.label}
            </span>
          </div>
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <StatBadge label="OG" value={formatSpecificGravity(item.metrics.og)} />
        <StatBadge label="FG" value={formatSpecificGravity(item.metrics.fg)} />
        <StatBadge label="ABV" value={`${item.metrics.abv}%`} color="text-teal-600 dark:text-teal-400" />
        <StatBadge label="IBU" value={formatQuantity(item.metrics.ibu)} color="text-amber-600 dark:text-amber-400" />
        <StatBadge label="SRM" value={formatQuantity(item.metrics.srm)} />
      </div>

      <div className="mt-3 flex items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          {item.recipe.tags.map((tag) => (
            <span key={tag} className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground" style={{ fontSize: '0.65rem' }}>
              {tag}
            </span>
          ))}
        </div>
        <span className="text-teal-500" style={{ fontSize: '0.75rem', fontWeight: 500 }}>
          ${item.metrics.costPerBatch.toFixed(2)}
        </span>
      </div>
    </div>
  )
}

function IngredientRow({
  icon,
  iconClass,
  name,
  value,
  sub,
}: {
  icon: React.ReactNode
  iconClass: string
  name: string
  value: string
  sub?: string
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-muted/30 p-2.5">
      <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${iconClass}`}>{icon}</div>
      <div className="flex-1">
        <div className="flex items-center justify-between">
          <span className="text-foreground" style={{ fontSize: '0.82rem' }}>
            {name}
          </span>
          <span className="text-foreground" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
            {value}
          </span>
        </div>
        {sub && (
          <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
            {sub}
          </div>
        )}
      </div>
    </div>
  )
}

function RecipeDetail({
  item,
  metrics,
  brewability,
  batchSizeGallons,
  onBatchSizeChange,
  onEdit,
  onDelete,
  onDuplicate,
  onAddToCart,
}: {
  item: Recipe
  metrics: RecipeComputedMetrics
  brewability: RecipeBrewabilityResult
  batchSizeGallons: string
  onBatchSizeChange: (value: string) => void
  onEdit: () => void
  onDelete: () => void
  onDuplicate: () => void
  onAddToCart: () => void
}) {
  const [activeSection, setActiveSection] = useState<'ingredients' | 'stats' | 'subs'>('ingredients')

  const cfg = brewabilityConfig[brewability.status]
  const CfgIcon = cfg.icon
  const srmHex = srmToHex(metrics.srm)
  const scaleFactor = metrics.scaleFactor

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <div className="border-b border-border p-5">
        <div className="flex items-start gap-4">
          <div className="relative h-14 w-14 shrink-0 rounded-2xl shadow-md" style={{ background: srmHex }}>
            <div className="absolute inset-0 rounded-2xl bg-black/10" />
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-foreground" style={{ fontSize: '1.1rem', fontWeight: 600 }}>
                  {item.name}
                </h2>
                <div className="text-muted-foreground" style={{ fontSize: '0.8rem' }}>
                  {item.style}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 ${cfg.bg} ${cfg.color} ${cfg.border}`}
                  style={{ fontSize: '0.72rem', fontWeight: 500 }}
                >
                  <CfgIcon size={12} />
                  {cfg.label}
                </span>
                <button
                  onClick={onEdit}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-foreground transition-colors hover:bg-accent"
                  style={{ fontSize: '0.72rem' }}
                >
                  <Pencil size={12} /> Edit
                </button>
                <button
                  onClick={onDelete}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-500/10 px-2 py-1 text-red-600 transition-colors hover:bg-red-500/20"
                  style={{ fontSize: '0.72rem' }}
                >
                  <Trash2 size={12} /> Delete
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <label className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
                  Batch Size (gal)
                </label>
                <input
                  value={batchSizeGallons}
                  onChange={(event) => onBatchSizeChange(event.target.value)}
                  type="number"
                  min="0.1"
                  step="0.1"
                  className="mt-1 w-28 rounded-lg border border-border bg-card px-2 py-1.5 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                  style={{ fontSize: '0.82rem' }}
                />
              </div>
              <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                Base recipe: {formatQuantity(item.batchSizeGallons)} gal
              </div>
              <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                Scale factor: {scaleFactor.toFixed(2)}x
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2">
          {[
            { label: 'OG', value: formatSpecificGravity(metrics.og), sub: formatPlato(metrics.og) },
            { label: 'FG', value: formatSpecificGravity(metrics.fg), sub: formatPlato(metrics.fg) },
            { label: 'ABV', value: `${metrics.abv}%`, sub: `${item.brewhouseEfficiencyPercent}% eff` },
            { label: 'IBU', value: formatQuantity(metrics.ibu), sub: 'tinseth' },
          ].map(({ label, value, sub }) => (
            <div key={label} className="rounded-xl bg-muted/40 p-2.5 text-center">
              <div className="text-muted-foreground" style={{ fontSize: '0.65rem' }}>
                {label}
              </div>
              <div className="text-foreground" style={{ fontSize: '1rem', fontWeight: 700 }}>
                {value}
              </div>
              <div className="text-muted-foreground" style={{ fontSize: '0.62rem' }}>
                {sub}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between">
          <span className="text-muted-foreground" style={{ fontSize: '0.8rem' }}>
            Est. batch cost
          </span>
          <div className="text-right">
            <div className="text-teal-600 dark:text-teal-400" style={{ fontSize: '1rem', fontWeight: 600 }}>
              ${metrics.costPerBatch.toFixed(2)}
            </div>
            <div className="text-muted-foreground" style={{ fontSize: '0.65rem' }}>
              ${metrics.costPerLiter.toFixed(2)}/L
            </div>
          </div>
        </div>
      </div>

      <div className="flex border-b border-border">
        {(['ingredients', 'stats', 'subs'] as const).map((section) => (
          <button
            key={section}
            onClick={() => setActiveSection(section)}
            className={`-mb-px flex-1 border-b-2 py-2.5 capitalize transition-colors ${
              activeSection === section
                ? 'border-teal-500 text-teal-600 dark:text-teal-400'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
            style={{ fontSize: '0.8rem', fontWeight: activeSection === section ? 500 : 400 }}
          >
            {section === 'subs' ? 'Substitutions' : section}
          </button>
        ))}
      </div>

      <div className="p-4">
        {activeSection === 'ingredients' && (
          <div className="space-y-4">
            <div>
              <div className="mb-2 flex items-center gap-2">
                <Wheat size={14} className="text-amber-500" />
                <span className="text-muted-foreground" style={{ fontSize: '0.75rem', fontWeight: 500 }}>
                  MALTS
                </span>
              </div>
              <div className="space-y-1.5">
                {item.malts.map((malt, index) => (
                  <IngredientRow
                    key={`${malt.name}-${index}`}
                    icon={<Wheat size={12} className="text-amber-500" />}
                    iconClass="bg-amber-500/10"
                    name={malt.name}
                    value={`${formatQuantity(malt.quantity * scaleFactor)} ${malt.unit}`}
                    sub={`${formatQuantity(malt.colorLovibond)}°L · ${formatQuantity(malt.potentialPpg)} ppg`}
                  />
                ))}
                {item.malts.length === 0 && (
                  <div className="rounded-xl bg-muted/30 p-3 text-muted-foreground" style={{ fontSize: '0.78rem' }}>
                    No malts configured.
                  </div>
                )}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center gap-2">
                <Hop size={14} className="text-emerald-500" />
                <span className="text-muted-foreground" style={{ fontSize: '0.75rem', fontWeight: 500 }}>
                  HOPS
                </span>
              </div>
              <div className="space-y-1.5">
                {item.hops.map((hop, index) => (
                  <IngredientRow
                    key={`${hop.name}-${index}`}
                    icon={<Hop size={12} className="text-emerald-500" />}
                    iconClass="bg-emerald-500/10"
                    name={hop.name}
                    value={`${formatQuantity(hop.quantity * scaleFactor)} ${hop.unit}`}
                    sub={`${hop.use ?? 'Addition'} ${hop.boilTimeMinutes > 0 ? `@ ${formatQuantity(hop.boilTimeMinutes)} min` : '(dry hop)'}`}
                  />
                ))}
                {item.hops.length === 0 && (
                  <div className="rounded-xl bg-muted/30 p-3 text-muted-foreground" style={{ fontSize: '0.78rem' }}>
                    No hops configured.
                  </div>
                )}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center gap-2">
                <FlaskConical size={14} className="text-sky-500" />
                <span className="text-muted-foreground" style={{ fontSize: '0.75rem', fontWeight: 500 }}>
                  YEAST
                </span>
              </div>
              <div className="space-y-1.5">
                {item.yeasts.map((yeast, index) => (
                  <IngredientRow
                    key={`${yeast.name}-${index}`}
                    icon={<FlaskConical size={12} className="text-sky-500" />}
                    iconClass="bg-sky-500/10"
                    name={yeast.name}
                    value={`${formatQuantity(yeast.quantity * scaleFactor)} ${yeast.unit}`}
                    sub={yeast.attenuationPercent == null ? undefined : `${formatQuantity(yeast.attenuationPercent)}% attenuation`}
                  />
                ))}
                {item.yeasts.length === 0 && (
                  <div className="rounded-xl bg-muted/30 p-3 text-muted-foreground" style={{ fontSize: '0.78rem' }}>
                    No yeast configured.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeSection === 'stats' && (
          <div className="space-y-3">
            {[
              { label: 'Original Gravity', value: formatSpecificGravity(metrics.og), sub: formatPlato(metrics.og), color: 'text-teal-500' },
              { label: 'Final Gravity', value: formatSpecificGravity(metrics.fg), sub: formatPlato(metrics.fg), color: 'text-sky-500' },
              { label: 'ABV', value: `${metrics.abv}%`, color: 'text-violet-500' },
              { label: 'IBU (Tinseth)', value: formatQuantity(metrics.ibu), color: 'text-amber-500' },
              { label: 'SRM Color', value: formatQuantity(metrics.srm), color: 'text-foreground' },
              { label: 'EBC Color', value: formatQuantity(metrics.ebc), color: 'text-foreground' },
              { label: 'Brewhouse Efficiency', value: `${formatQuantity(item.brewhouseEfficiencyPercent)}%`, color: 'text-emerald-500' },
              { label: 'Batch Size', value: `${formatQuantity(metrics.batchSizeGallons)} gal`, color: 'text-foreground' },
              { label: 'Cost per Batch', value: `$${metrics.costPerBatch.toFixed(2)}`, color: 'text-teal-500' },
              { label: 'Cost per Liter', value: `$${metrics.costPerLiter.toFixed(2)}`, color: 'text-teal-500' },
            ].map(({ label, value, sub, color }) => (
              <div key={label} className="flex items-center justify-between rounded-xl bg-muted/30 p-3">
                <span className="text-muted-foreground" style={{ fontSize: '0.82rem' }}>
                  {label}
                </span>
                <div className="text-right">
                  <span className={color} style={{ fontSize: '0.95rem', fontWeight: 600 }}>
                    {value}
                  </span>
                  {sub && (
                    <div className="text-muted-foreground" style={{ fontSize: '0.65rem' }}>
                      {sub}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {activeSection === 'subs' && (
          <div className="space-y-3">
            {brewability.status !== 'brewable' ? (
              <>
                <div className="mb-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
                  <div className="text-amber-600 dark:text-amber-400" style={{ fontSize: '0.8rem', fontWeight: 500 }}>
                    Missing Ingredients
                  </div>
                  <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Suggested substitutions based on current inventory.
                  </div>
                </div>

                {brewability.shortages.map((shortage) => (
                  <div key={`${shortage.category}:${shortage.ingredientName}`} className="rounded-xl border border-border p-3">
                    <div className="text-red-500" style={{ fontSize: '0.75rem' }}>
                      Missing: {shortage.ingredientName}
                    </div>
                    <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                      Need {formatQuantity(shortage.required)} {shortage.unit} · Available {formatQuantity(shortage.available)} {shortage.unit}
                    </div>
                  </div>
                ))}

                {brewability.substitutions.length > 0 ? (
                  brewability.substitutions.map((substitution, index) => (
                    <div key={`${substitution.ingredientName}-${substitution.swapName}-${index}`} className="rounded-xl border border-border p-3">
                      <div className="mb-2 flex items-start justify-between gap-2">
                        <div>
                          <div className="text-red-500" style={{ fontSize: '0.75rem' }}>
                            Missing: {substitution.ingredientName}
                          </div>
                          <div className="text-foreground" style={{ fontSize: '0.85rem', fontWeight: 500 }}>
                            → {substitution.swapName}
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 ${
                            substitution.match === 'High'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                          }`}
                          style={{ fontSize: '0.65rem' }}
                        >
                          {substitution.match} match
                        </span>
                      </div>
                      <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                        {substitution.note}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-xl border border-border bg-muted/30 p-3 text-muted-foreground" style={{ fontSize: '0.78rem' }}>
                    No direct substitution was found for one or more missing ingredients.
                  </div>
                )}
              </>
            ) : (
              <div className="py-8 text-center text-muted-foreground">
                <CheckCircle2 size={32} className="mx-auto mb-2 text-emerald-500" />
                <div style={{ fontSize: '0.875rem' }}>All ingredients are in stock</div>
                <div style={{ fontSize: '0.75rem' }}>No substitutions needed</div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex gap-2 border-t border-border bg-muted/20 p-4">
        <button
          onClick={() => toast.info('Batch workflow is implemented in Epic 6.')}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-500 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600"
          style={{ fontSize: '0.875rem', fontWeight: 500 }}
        >
          <FlaskConical size={16} />
          Start Batch
        </button>
        <button
          onClick={onAddToCart}
          className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-foreground transition-colors hover:bg-accent"
          style={{ fontSize: '0.875rem' }}
        >
          <ShoppingCart size={16} />
          Add to Cart
        </button>
        <button
          onClick={onDuplicate}
          className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-foreground transition-colors hover:bg-accent"
          style={{ fontSize: '0.875rem' }}
        >
          <Copy size={16} />
        </button>
      </div>
    </div>
  )
}

function FieldLabel({ label }: { label: string }) {
  return (
    <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
      {label}
    </span>
  )
}

function RecipeFormModal({
  formState,
  setFormState,
  isSaving,
  title,
  inventory,
  metrics,
  onClose,
  onSave,
}: {
  formState: RecipeFormState
  setFormState: React.Dispatch<React.SetStateAction<RecipeFormState>>
  isSaving: boolean
  title: string
  inventory: RecipeInventoryItemSnapshot[]
  metrics: RecipeComputedMetrics | null
  onClose: () => void
  onSave: () => void
}) {
  const inventoryByCategory = useMemo(
    () => ({
      malt: inventory.filter((item) => item.category === 'malt'),
      hop: inventory.filter((item) => item.category === 'hop'),
      yeast: inventory.filter((item) => item.category === 'yeast'),
      chem: inventory.filter((item) => item.category === 'chem'),
    }),
    [inventory],
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-6xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
            {title}
          </h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[calc(92vh-132px)] overflow-y-auto p-4">
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-6">
            {[
              { label: 'OG', value: metrics ? formatSpecificGravity(metrics.og) : '—', color: 'text-teal-600 dark:text-teal-400' },
              { label: 'IBU', value: metrics ? formatQuantity(metrics.ibu) : '—', color: 'text-amber-600 dark:text-amber-400' },
              { label: 'SRM', value: metrics ? formatQuantity(metrics.srm) : '—', color: 'text-foreground' },
              { label: 'EBC', value: metrics ? formatQuantity(metrics.ebc) : '—', color: 'text-foreground' },
              { label: 'Batch Cost', value: metrics ? `$${metrics.costPerBatch.toFixed(2)}` : '—', color: 'text-teal-600 dark:text-teal-400' },
              { label: 'Cost/L', value: metrics ? `$${metrics.costPerLiter.toFixed(2)}` : '—', color: 'text-teal-600 dark:text-teal-400' },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border border-border bg-muted/30 p-2.5 text-center">
                <div className="text-muted-foreground" style={{ fontSize: '0.62rem' }}>
                  {card.label}
                </div>
                <div className={card.color} style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                  {card.value}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <FieldLabel label="Recipe Name" />
              <input
                value={formState.name}
                onChange={(event) => setFormState((prev) => ({ ...prev, name: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                style={{ fontSize: '0.875rem' }}
              />
            </div>
            <div className="lg:col-span-2">
              <FieldLabel label="Style" />
              <input
                value={formState.style}
                onChange={(event) => setFormState((prev) => ({ ...prev, style: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                style={{ fontSize: '0.875rem' }}
              />
            </div>
            <div>
              <FieldLabel label="Batch Size (gal)" />
              <input
                type="number"
                value={formState.batchSizeGallons}
                onChange={(event) => setFormState((prev) => ({ ...prev, batchSizeGallons: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                style={{ fontSize: '0.875rem' }}
              />
            </div>
            <div>
              <FieldLabel label="Brewhouse Efficiency (%)" />
              <input
                type="number"
                value={formState.brewhouseEfficiencyPercent}
                onChange={(event) => setFormState((prev) => ({ ...prev, brewhouseEfficiencyPercent: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                style={{ fontSize: '0.875rem' }}
              />
            </div>
            <div>
              <FieldLabel label="Attenuation (%)" />
              <input
                type="number"
                value={formState.attenuationPercent}
                onChange={(event) => setFormState((prev) => ({ ...prev, attenuationPercent: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                style={{ fontSize: '0.875rem' }}
              />
            </div>
            <div>
              <FieldLabel label="Tags (comma-separated)" />
              <input
                value={formState.tags}
                onChange={(event) => setFormState((prev) => ({ ...prev, tags: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                style={{ fontSize: '0.875rem' }}
              />
            </div>
          </div>

          <div className="mt-4">
            <FieldLabel label="Notes" />
            <textarea
              value={formState.notes}
              onChange={(event) => setFormState((prev) => ({ ...prev, notes: event.target.value }))}
              rows={2}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              style={{ fontSize: '0.85rem' }}
            />
          </div>

          <div className="mt-5 space-y-5">
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-foreground" style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                  Malts
                </h3>
                <button
                  onClick={() => setFormState((prev) => ({ ...prev, malts: [...prev.malts, createDefaultMaltRow()] }))}
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-foreground transition-colors hover:bg-accent"
                  style={{ fontSize: '0.72rem' }}
                >
                  + Add Malt
                </button>
              </div>
              <div className="space-y-2">
                {formState.malts.map((row) => (
                  <div key={row.rowId} className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/20 p-2 lg:grid-cols-8">
                    <input
                      value={row.name}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          malts: prev.malts.map((item) => (item.rowId === row.rowId ? { ...item, name: event.target.value } : item)),
                        }))
                      }
                      placeholder="Name"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      type="number"
                      value={row.quantity}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          malts: prev.malts.map((item) => (item.rowId === row.rowId ? { ...item, quantity: event.target.value } : item)),
                        }))
                      }
                      placeholder="Qty"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      value={row.unit}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          malts: prev.malts.map((item) => (item.rowId === row.rowId ? { ...item, unit: event.target.value } : item)),
                        }))
                      }
                      placeholder="Unit"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      type="number"
                      value={row.potentialPpg}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          malts: prev.malts.map((item) =>
                            item.rowId === row.rowId ? { ...item, potentialPpg: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="PPG"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      type="number"
                      value={row.colorLovibond}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          malts: prev.malts.map((item) =>
                            item.rowId === row.rowId ? { ...item, colorLovibond: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Color °L"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <select
                      value={row.inventoryItemId}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          malts: prev.malts.map((item) =>
                            item.rowId === row.rowId ? { ...item, inventoryItemId: event.target.value } : item,
                          ),
                        }))
                      }
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    >
                      <option value="">Auto match</option>
                      {inventoryByCategory.malt.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={row.costPerUnit}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          malts: prev.malts.map((item) =>
                            item.rowId === row.rowId ? { ...item, costPerUnit: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Cost/Unit"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <button
                      onClick={() =>
                        setFormState((prev) => ({
                          ...prev,
                          malts: prev.malts.filter((item) => item.rowId !== row.rowId),
                        }))
                      }
                      className="rounded-lg border border-red-200 bg-red-500/10 px-2 py-1.5 text-red-600 transition-colors hover:bg-red-500/20"
                      style={{ fontSize: '0.78rem' }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-foreground" style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                  Hops
                </h3>
                <button
                  onClick={() => setFormState((prev) => ({ ...prev, hops: [...prev.hops, createDefaultHopRow()] }))}
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-foreground transition-colors hover:bg-accent"
                  style={{ fontSize: '0.72rem' }}
                >
                  + Add Hop
                </button>
              </div>
              <div className="space-y-2">
                {formState.hops.map((row) => (
                  <div key={row.rowId} className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/20 p-2 lg:grid-cols-9">
                    <input
                      value={row.name}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          hops: prev.hops.map((item) => (item.rowId === row.rowId ? { ...item, name: event.target.value } : item)),
                        }))
                      }
                      placeholder="Name"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      type="number"
                      value={row.quantity}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          hops: prev.hops.map((item) => (item.rowId === row.rowId ? { ...item, quantity: event.target.value } : item)),
                        }))
                      }
                      placeholder="Qty"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      value={row.unit}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          hops: prev.hops.map((item) => (item.rowId === row.rowId ? { ...item, unit: event.target.value } : item)),
                        }))
                      }
                      placeholder="Unit"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      type="number"
                      value={row.alphaAcidPercent}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          hops: prev.hops.map((item) =>
                            item.rowId === row.rowId ? { ...item, alphaAcidPercent: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="AA%"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      type="number"
                      value={row.boilTimeMinutes}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          hops: prev.hops.map((item) =>
                            item.rowId === row.rowId ? { ...item, boilTimeMinutes: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Minutes"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      value={row.use}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          hops: prev.hops.map((item) => (item.rowId === row.rowId ? { ...item, use: event.target.value } : item)),
                        }))
                      }
                      placeholder="Use"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <select
                      value={row.inventoryItemId}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          hops: prev.hops.map((item) =>
                            item.rowId === row.rowId ? { ...item, inventoryItemId: event.target.value } : item,
                          ),
                        }))
                      }
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    >
                      <option value="">Auto match</option>
                      {inventoryByCategory.hop.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={row.costPerUnit}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          hops: prev.hops.map((item) =>
                            item.rowId === row.rowId ? { ...item, costPerUnit: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Cost/Unit"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <button
                      onClick={() =>
                        setFormState((prev) => ({
                          ...prev,
                          hops: prev.hops.filter((item) => item.rowId !== row.rowId),
                        }))
                      }
                      className="rounded-lg border border-red-200 bg-red-500/10 px-2 py-1.5 text-red-600 transition-colors hover:bg-red-500/20"
                      style={{ fontSize: '0.78rem' }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-foreground" style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                  Yeast
                </h3>
                <button
                  onClick={() => setFormState((prev) => ({ ...prev, yeasts: [...prev.yeasts, createDefaultYeastRow()] }))}
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-foreground transition-colors hover:bg-accent"
                  style={{ fontSize: '0.72rem' }}
                >
                  + Add Yeast
                </button>
              </div>
              <div className="space-y-2">
                {formState.yeasts.map((row) => (
                  <div key={row.rowId} className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/20 p-2 lg:grid-cols-7">
                    <input
                      value={row.name}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          yeasts: prev.yeasts.map((item) => (item.rowId === row.rowId ? { ...item, name: event.target.value } : item)),
                        }))
                      }
                      placeholder="Name"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      type="number"
                      value={row.quantity}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          yeasts: prev.yeasts.map((item) => (item.rowId === row.rowId ? { ...item, quantity: event.target.value } : item)),
                        }))
                      }
                      placeholder="Qty"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      value={row.unit}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          yeasts: prev.yeasts.map((item) => (item.rowId === row.rowId ? { ...item, unit: event.target.value } : item)),
                        }))
                      }
                      placeholder="Unit"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      type="number"
                      value={row.attenuationPercent}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          yeasts: prev.yeasts.map((item) =>
                            item.rowId === row.rowId ? { ...item, attenuationPercent: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Atten %"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <select
                      value={row.inventoryItemId}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          yeasts: prev.yeasts.map((item) =>
                            item.rowId === row.rowId ? { ...item, inventoryItemId: event.target.value } : item,
                          ),
                        }))
                      }
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    >
                      <option value="">Auto match</option>
                      {inventoryByCategory.yeast.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={row.costPerUnit}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          yeasts: prev.yeasts.map((item) =>
                            item.rowId === row.rowId ? { ...item, costPerUnit: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Cost/Unit"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <button
                      onClick={() =>
                        setFormState((prev) => ({
                          ...prev,
                          yeasts: prev.yeasts.filter((item) => item.rowId !== row.rowId),
                        }))
                      }
                      className="rounded-lg border border-red-200 bg-red-500/10 px-2 py-1.5 text-red-600 transition-colors hover:bg-red-500/20"
                      style={{ fontSize: '0.78rem' }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-foreground" style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                  Chemistry (optional)
                </h3>
                <button
                  onClick={() => setFormState((prev) => ({ ...prev, chems: [...prev.chems, createDefaultChemRow()] }))}
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-foreground transition-colors hover:bg-accent"
                  style={{ fontSize: '0.72rem' }}
                >
                  + Add Chemical
                </button>
              </div>
              <div className="space-y-2">
                {formState.chems.map((row) => (
                  <div key={row.rowId} className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/20 p-2 lg:grid-cols-6">
                    <input
                      value={row.name}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          chems: prev.chems.map((item) => (item.rowId === row.rowId ? { ...item, name: event.target.value } : item)),
                        }))
                      }
                      placeholder="Name"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      type="number"
                      value={row.quantity}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          chems: prev.chems.map((item) => (item.rowId === row.rowId ? { ...item, quantity: event.target.value } : item)),
                        }))
                      }
                      placeholder="Qty"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <input
                      value={row.unit}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          chems: prev.chems.map((item) => (item.rowId === row.rowId ? { ...item, unit: event.target.value } : item)),
                        }))
                      }
                      placeholder="Unit"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <select
                      value={row.inventoryItemId}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          chems: prev.chems.map((item) =>
                            item.rowId === row.rowId ? { ...item, inventoryItemId: event.target.value } : item,
                          ),
                        }))
                      }
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    >
                      <option value="">Auto match</option>
                      {inventoryByCategory.chem.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={row.costPerUnit}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          chems: prev.chems.map((item) =>
                            item.rowId === row.rowId ? { ...item, costPerUnit: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Cost/Unit"
                      className="rounded-lg border border-border bg-card px-2 py-1.5 text-foreground"
                      style={{ fontSize: '0.78rem' }}
                    />
                    <button
                      onClick={() =>
                        setFormState((prev) => ({
                          ...prev,
                          chems: prev.chems.filter((item) => item.rowId !== row.rowId),
                        }))
                      }
                      className="rounded-lg border border-red-200 bg-red-500/10 px-2 py-1.5 text-red-600 transition-colors hover:bg-red-500/20"
                      style={{ fontSize: '0.78rem' }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <button
            onClick={onClose}
            className="rounded-xl border border-border bg-card px-3.5 py-2 text-foreground transition-colors hover:bg-accent"
            style={{ fontSize: '0.82rem' }}
          >
            Cancel
          </button>
          <button
            disabled={isSaving}
            onClick={onSave}
            className="rounded-xl bg-teal-500 px-3.5 py-2 text-white transition-colors hover:bg-teal-600 disabled:opacity-60"
            style={{ fontSize: '0.82rem', fontWeight: 500 }}
          >
            {isSaving ? 'Saving…' : 'Save Recipe'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function RecipesPage() {
  const { recipes, isLoading, errorMessage, createRecipe, updateRecipe, deleteRecipe } = useRecipes()
  const { items: inventoryItems } = useInventory()
  const navigate = useNavigate()

  const inventorySnapshot = useMemo(() => toInventorySnapshot(inventoryItems), [inventoryItems])

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | RecipeBrewabilityStatus>('all')
  const [tagFilter, setTagFilter] = useState<string>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [batchSizeGallons, setBatchSizeGallons] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null)
  const [formState, setFormState] = useState<RecipeFormState>(() => toRecipeFormState())
  const [isSaving, setIsSaving] = useState(false)

  const derivedRecipes = useMemo<RecipeWithDerived[]>(() => {
    return recipes.map((recipe) => ({
      recipe,
      metrics: calculateRecipeMetrics(recipe, inventorySnapshot),
      brewability: calculateRecipeBrewability(recipe, inventorySnapshot),
    }))
  }, [recipes, inventorySnapshot])

  const tags = useMemo(
    () => [...new Set(recipes.flatMap((recipe) => recipe.tags))].sort((a, b) => a.localeCompare(b)),
    [recipes],
  )

  const filtered = useMemo(() => {
    return derivedRecipes.filter((entry) => {
      if (search) {
        const query = search.toLowerCase()
        const matches = entry.recipe.name.toLowerCase().includes(query) || entry.recipe.style.toLowerCase().includes(query)
        if (!matches) {
          return false
        }
      }

      if (filter !== 'all' && entry.brewability.status !== filter) {
        return false
      }

      if (tagFilter !== 'all' && !entry.recipe.tags.includes(tagFilter)) {
        return false
      }

      return true
    })
  }, [derivedRecipes, filter, search, tagFilter])

  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedId(null)
      return
    }

    if (!selectedId || !filtered.some((entry) => entry.recipe.id === selectedId)) {
      setSelectedId(filtered[0].recipe.id)
    }
  }, [filtered, selectedId])

  const selected = useMemo(() => filtered.find((entry) => entry.recipe.id === selectedId) ?? null, [filtered, selectedId])
  const selectedBaseBatchSize = selected?.recipe.batchSizeGallons ?? null

  useEffect(() => {
    if (selectedBaseBatchSize == null) {
      setBatchSizeGallons('')
      return
    }

    setBatchSizeGallons(String(selectedBaseBatchSize))
  }, [selectedBaseBatchSize, selectedId])

  const selectedMetrics = useMemo(() => {
    if (!selected) {
      return null
    }

    const target = parseNumber(batchSizeGallons, selected.recipe.batchSizeGallons)
    return calculateRecipeMetrics(selected.recipe, inventorySnapshot, target)
  }, [batchSizeGallons, inventorySnapshot, selected])

  const selectedBrewability = useMemo(() => {
    if (!selected) {
      return null
    }

    const target = parseNumber(batchSizeGallons, selected.recipe.batchSizeGallons)
    return calculateRecipeBrewability(selected.recipe, inventorySnapshot, target)
  }, [batchSizeGallons, inventorySnapshot, selected])

  const draftMetrics = useMemo(() => {
    if (!formOpen) {
      return null
    }

    try {
      const draft = toRecipeInput(formState, inventorySnapshot, { allowPlaceholders: true })
      return calculateRecipeMetrics(draft, inventorySnapshot)
    } catch {
      return null
    }
  }, [formOpen, formState, inventorySnapshot])

  const openCreate = () => {
    setEditingRecipe(null)
    setFormState(toRecipeFormState())
    setFormOpen(true)
  }

  const openEdit = (recipe: Recipe) => {
    setEditingRecipe(recipe)
    setFormState(toRecipeFormState(recipe))
    setFormOpen(true)
  }

  const handleSave = async () => {
    setIsSaving(true)

    try {
      const input = toRecipeInput(formState, inventorySnapshot, { allowPlaceholders: false })

      if (editingRecipe) {
        await updateRecipe(editingRecipe.id, input)
        toast.success('Recipe updated.')
      } else {
        const id = await createRecipe(input)
        setSelectedId(id)
        toast.success('Recipe created.')
      }

      setFormOpen(false)
      setEditingRecipe(null)
      setFormState(toRecipeFormState())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save recipe.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (recipe: Recipe) => {
    const confirmed = window.confirm(`Delete ${recipe.name}? This cannot be undone.`)
    if (!confirmed) {
      return
    }

    try {
      await deleteRecipe(recipe.id)
      toast.success('Recipe deleted.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete recipe.')
    }
  }

  const handleDuplicate = async (recipe: Recipe) => {
    try {
      const input = recipeInputSchema.parse({
        ...recipe,
        name: `${recipe.name} Copy`,
      })

      const id = await createRecipe(input)
      setSelectedId(id)
      toast.success('Recipe duplicated.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to duplicate recipe.')
    }
  }

  const handleAddToCart = (recipe: Recipe) => {
    const targetBatchSizeGallons = parseNumber(batchSizeGallons, recipe.batchSizeGallons)

    navigate('/cart', {
      state: {
        addRecipeId: recipe.id,
        targetBatchSizeGallons,
        requestKey: `${recipe.id}-${Date.now()}`,
      },
    })
  }

  return (
    <div className="mx-auto max-w-7xl p-4 lg:p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-foreground" style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
            Recipes
          </h1>
          <p className="text-muted-foreground" style={{ fontSize: '0.85rem' }}>
            {recipes.length} recipes in your library
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => toast.info('BeerXML import will be delivered in Epic 10.')}
            className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-foreground transition-colors hover:bg-accent"
            style={{ fontSize: '0.85rem' }}
          >
            <Book size={16} />
            <span className="hidden sm:inline">Import BeerXML</span>
          </button>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600"
            style={{ fontSize: '0.85rem', fontWeight: 500 }}
          >
            <Plus size={16} />
            <span className="hidden sm:inline">New Recipe</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-2">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search recipes…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-4 text-foreground placeholder:text-muted-foreground transition-colors focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              style={{ fontSize: '0.875rem' }}
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['all', 'brewable', 'with-swaps', 'missing'] as const).map((value) => (
              <button
                key={value}
                onClick={() => setFilter(value)}
                className={`rounded-xl border px-3 py-1.5 capitalize transition-colors ${
                  filter === value
                    ? 'border-teal-500 bg-teal-500/10 text-teal-600 dark:text-teal-400'
                    : 'border-border bg-card text-muted-foreground hover:bg-accent'
                }`}
                style={{ fontSize: '0.78rem' }}
              >
                {value === 'all' ? 'All' : brewabilityConfig[value].label}
                <span className="ml-1.5 text-muted-foreground" style={{ fontSize: '0.65rem' }}>
                  {value === 'all' ? derivedRecipes.length : derivedRecipes.filter((entry) => entry.brewability.status === value).length}
                </span>
              </button>
            ))}
          </div>

          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setTagFilter('all')}
                className={`rounded-full border px-2.5 py-1 transition-colors ${
                  tagFilter === 'all'
                    ? 'border-teal-500 bg-teal-500/10 text-teal-600 dark:text-teal-400'
                    : 'border-border bg-card text-muted-foreground hover:bg-accent'
                }`}
                style={{ fontSize: '0.72rem' }}
              >
                All tags
              </button>
              {tags.map((tag) => (
                <button
                  key={tag}
                  onClick={() => setTagFilter(tag)}
                  className={`rounded-full border px-2.5 py-1 transition-colors ${
                    tagFilter === tag
                      ? 'border-teal-500 bg-teal-500/10 text-teal-600 dark:text-teal-400'
                      : 'border-border bg-card text-muted-foreground hover:bg-accent'
                  }`}
                  style={{ fontSize: '0.72rem' }}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl border border-red-200 bg-red-500/10 px-3 py-2 text-red-600" style={{ fontSize: '0.78rem' }}>
              {errorMessage}
            </div>
          )}

          <div className="space-y-2">
            {isLoading ? (
              <div className="rounded-xl border border-border bg-card p-4 text-muted-foreground" style={{ fontSize: '0.82rem' }}>
                Loading recipes…
              </div>
            ) : filtered.length > 0 ? (
              filtered.map((entry) => (
                <RecipeCard
                  key={entry.recipe.id}
                  item={entry}
                  selected={entry.recipe.id === selectedId}
                  onSelect={() => setSelectedId(entry.recipe.id)}
                />
              ))
            ) : (
              <div className="rounded-xl border border-border bg-card p-4 text-center text-muted-foreground" style={{ fontSize: '0.82rem' }}>
                No recipes match current filters.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-3">
          {selected && selectedMetrics && selectedBrewability ? (
            <RecipeDetail
              key={selected.recipe.id}
              item={selected.recipe}
              metrics={selectedMetrics}
              brewability={selectedBrewability}
              batchSizeGallons={batchSizeGallons}
              onBatchSizeChange={setBatchSizeGallons}
              onEdit={() => openEdit(selected.recipe)}
              onDelete={() => handleDelete(selected.recipe)}
              onDuplicate={() => handleDuplicate(selected.recipe)}
              onAddToCart={() => handleAddToCart(selected.recipe)}
            />
          ) : (
            <div className="flex min-h-[360px] items-center justify-center rounded-2xl border border-border bg-card text-center text-muted-foreground">
              <div>
                <div style={{ fontSize: '0.95rem', fontWeight: 500 }}>No recipe selected</div>
                <div style={{ fontSize: '0.8rem' }}>Create a recipe or change filters to begin.</div>
                <button
                  onClick={openCreate}
                  className="mt-3 inline-flex items-center gap-2 rounded-xl bg-teal-500 px-3 py-2 text-white transition-colors hover:bg-teal-600"
                  style={{ fontSize: '0.8rem' }}
                >
                  <Plus size={14} /> New Recipe
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {formOpen && (
        <RecipeFormModal
          formState={formState}
          setFormState={setFormState}
          isSaving={isSaving}
          title={editingRecipe ? `Edit Recipe · ${editingRecipe.name}` : 'New Recipe'}
          inventory={inventorySnapshot}
          metrics={draftMetrics}
          onClose={() => {
            setFormOpen(false)
            setEditingRecipe(null)
          }}
          onSave={handleSave}
        />
      )}
    </div>
  )
}
