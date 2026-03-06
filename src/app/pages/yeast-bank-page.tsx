import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Beaker,
  CheckCircle2,
  ChevronRight,
  FlaskConical,
  Info,
  MoreHorizontal,
  Plus,
  Snowflake,
  Star,
  Thermometer,
  TrendingDown,
  X,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'

import {
  computeYeastBankStats,
  daysSinceYeastStored,
  estimateYeastViability,
  yeastJarStatusLabel,
  yeastStorageTypeLabel,
  type YeastJar,
  type YeastJarStorageType,
} from '@/domain/yeast-bank'
import { type Batch } from '@/domain/batch'
import { useBatches } from '@/features/batches/use-batches'
import { useYeastBank } from '@/features/yeast-bank/use-yeast-bank'
import { logError } from '@/lib/logger'

type AddJarMode = 'manual' | 'harvest'

interface AddJarFormState {
  label: string
  strain: string
  generation: string
  storedDate: string
  storageType: YeastJarStorageType
  volumeMl: string
  notes: string
  sourceBatchId: string
  parentJarId: string
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

function formatDate(value: Date | null): string {
  if (!value) {
    return 'Pending…'
  }

  return value.toISOString().slice(0, 10)
}

function buildBatchLabel(batch: Batch): string {
  return `${batch.recipeName} #${batch.batchNumber}`
}

function initialAddJarFormState(): AddJarFormState {
  return {
    label: '',
    strain: '',
    generation: '1',
    storedDate: getTodayIsoDate(),
    storageType: 'fridge',
    volumeMl: '150',
    notes: '',
    sourceBatchId: '',
    parentJarId: '',
  }
}

function viabilityColor(value: number): string {
  if (value >= 80) {
    return '#0d9488'
  }

  if (value >= 60) {
    return '#f59e0b'
  }

  return '#ef4444'
}

function formatStorageBadgeText(storageType: YeastJarStorageType): string {
  switch (storageType) {
    case 'fridge':
      return '🧊 Fridge'
    case 'freezer':
      return '❄️ Freezer'
    case 'deep-freeze':
      return '❄️ Deep-Freeze'
    default:
      return yeastStorageTypeLabel(storageType)
  }
}

function ViabilityBar({ value }: { value: number }) {
  const color = viabilityColor(value)

  return (
    <div className="w-full">
      <div className="mb-1 flex justify-between">
        <span className="text-muted-foreground" style={{ fontSize: '0.65rem' }}>
          Viability
        </span>
        <span style={{ fontSize: '0.65rem', color, fontWeight: 600 }}>{value}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full transition-all" style={{ width: `${value}%`, background: color }} />
      </div>
    </div>
  )
}

function GenerationBadge({ generation }: { generation: number }) {
  const colorClass =
    generation <= 3
      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
      : generation <= 6
        ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
        : 'bg-red-500/10 text-red-500'

  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${colorClass}`} style={{ fontSize: '0.68rem', fontWeight: 500 }}>
      <Zap size={9} />
      Gen {generation}
    </span>
  )
}

function StorageBadge({ storageType }: { storageType: YeastJarStorageType }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-sky-600 dark:text-sky-400"
      style={{ fontSize: '0.68rem' }}
    >
      {formatStorageBadgeText(storageType)}
    </span>
  )
}

function StatusBadge({ status }: { status: YeastJar['status'] }) {
  if (status === 'available') {
    return null
  }

  if (status === 'reserved') {
    return (
      <span
        className="rounded-full bg-amber-500/10 px-2 py-0.5 text-amber-600 dark:text-amber-400"
        style={{ fontSize: '0.65rem', fontWeight: 500 }}
      >
        Reserved
      </span>
    )
  }

  return (
    <span className="rounded-full bg-slate-500/10 px-2 py-0.5 text-slate-600 dark:text-slate-300" style={{ fontSize: '0.65rem', fontWeight: 500 }}>
      Used
    </span>
  )
}

interface JarCardProps {
  jar: YeastJar
  selected: boolean
  onSelect: () => void
}

function JarCard({ jar, selected, onSelect }: JarCardProps) {
  const viability = estimateYeastViability(jar.storedDate, jar.storageType)
  const daysStored = daysSinceYeastStored(jar.storedDate)

  return (
    <button
      onClick={onSelect}
      className={`w-full rounded-2xl border bg-card p-4 text-left shadow-sm transition-all hover:shadow-md ${
        selected ? 'border-teal-500 ring-2 ring-teal-500/20' : 'border-border'
      }`}
    >
      <div className="mb-3 flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 shrink-0 rounded-xl shadow-sm" style={{ background: `${jar.color}20` }}>
            <div className="flex h-full w-full items-center justify-center">
              <Beaker size={20} style={{ color: jar.color }} />
            </div>
          </div>
          <div>
            <div className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 500, lineHeight: 1.3 }}>
              {jar.label}
            </div>
            <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
              {jar.strain}
            </div>
          </div>
        </div>
        <StatusBadge status={jar.status} />
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        <GenerationBadge generation={jar.generation} />
        <StorageBadge storageType={jar.storageType} />
      </div>

      <ViabilityBar value={viability} />

      <div className="mt-3 flex items-center justify-between">
        <div>
          <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
            {jar.volumeMl} ml · {daysStored}d ago
          </div>
          <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
            Source: {jar.sourceBatchName ?? 'Manual'}
          </div>
        </div>
        <ChevronRight size={14} className="text-muted-foreground" />
      </div>
    </button>
  )
}

interface JarDetailProps {
  jar: YeastJar
  onClose: () => void
  onReserve: () => void
  onMarkUsed: () => void
  onRelease: () => void
  onDelete: () => void
  onHarvest: () => void
  isBusy: boolean
  hasReservableBatches: boolean
}

function JarDetail({
  jar,
  onClose,
  onReserve,
  onMarkUsed,
  onRelease,
  onDelete,
  onHarvest,
  isBusy,
  hasReservableBatches,
}: JarDetailProps) {
  const viability = estimateYeastViability(jar.storedDate, jar.storageType)
  const daysStored = daysSinceYeastStored(jar.storedDate)

  const pitchRecommendations = [
    {
      batch: '5 gal ale',
      cells: '200 billion',
      starter: viability < 70 ? '1L starter recommended' : 'Direct pitch OK',
    },
    {
      batch: '5 gal lager',
      cells: '400 billion',
      starter: '2L starter recommended',
    },
    {
      batch: '10 gal ale',
      cells: '400 billion',
      starter: '2L starter recommended',
    },
  ]

  const sourceBatchLabel = jar.sourceBatchName ?? 'Manual entry'
  const assignedBatchLabel = jar.status === 'reserved' ? jar.reservedBatchName : jar.usedBatchName

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <div className="border-b border-border p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl shadow-sm" style={{ background: `${jar.color}20` }}>
              <div className="flex h-full w-full items-center justify-center">
                <Beaker size={24} style={{ color: jar.color }} />
              </div>
            </div>
            <div>
              <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
                {jar.label}
              </h2>
              <div className="text-muted-foreground" style={{ fontSize: '0.8rem' }}>
                {jar.strain}
              </div>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 transition-colors hover:bg-accent lg:hidden">
            <X size={18} />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <GenerationBadge generation={jar.generation} />
          <StorageBadge storageType={jar.storageType} />
          <StatusBadge status={jar.status} />
        </div>
      </div>

      <div className="border-b border-border p-5">
        <div className="mb-4 grid grid-cols-2 gap-3">
          {[
            {
              label: 'Viability',
              value: `${viability}%`,
              color: viability >= 80 ? 'text-emerald-500' : viability >= 60 ? 'text-amber-500' : 'text-red-500',
            },
            { label: 'Generation', value: `#${jar.generation}`, color: 'text-foreground' },
            { label: 'Volume', value: `${jar.volumeMl} ml`, color: 'text-foreground' },
            { label: 'Age', value: `${daysStored} days`, color: daysStored > 60 ? 'text-amber-500' : 'text-foreground' },
          ].map(({ label, value, color }) => (
            <div key={label} className="rounded-xl bg-muted/40 p-3">
              <div className="text-muted-foreground" style={{ fontSize: '0.65rem' }}>
                {label}
              </div>
              <div className={color} style={{ fontSize: '1rem', fontWeight: 700 }}>
                {value}
              </div>
            </div>
          ))}
        </div>

        <ViabilityBar value={viability} />

        {viability < 70 && (
          <div className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
            <div className="flex items-start gap-2">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-500" />
              <div>
                <div className="text-amber-600 dark:text-amber-400" style={{ fontSize: '0.78rem', fontWeight: 500 }}>
                  Low Viability Warning
                </div>
                <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Make a starter before pitching. Consider stepping up.
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3 border-b border-border p-5">
        {[
          { label: 'Source Batch', value: sourceBatchLabel },
          { label: 'Stored Date', value: jar.storedDate },
          { label: 'Storage Type', value: yeastStorageTypeLabel(jar.storageType) },
          { label: yeastJarStatusLabel(jar.status), value: assignedBatchLabel ?? 'Not linked' },
          { label: 'Reserved At', value: formatDate(jar.reservedAt) },
          { label: 'Used At', value: formatDate(jar.usedAt) },
          { label: 'Notes', value: jar.notes ?? 'No notes' },
        ].map(({ label, value }) => (
          <div key={label} className="flex justify-between gap-3">
            <span className="shrink-0 text-muted-foreground" style={{ fontSize: '0.8rem' }}>
              {label}
            </span>
            <span className="text-right text-foreground" style={{ fontSize: '0.8rem' }}>
              {value}
            </span>
          </div>
        ))}
      </div>

      <div className="border-b border-border p-5">
        <div className="mb-3 flex items-center gap-2">
          <Info size={14} className="text-teal-500" />
          <h3 className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
            Pitch Recommendations
          </h3>
        </div>
        <div className="space-y-2">
          {pitchRecommendations.map((recommendation) => (
            <div key={recommendation.batch} className="flex items-center justify-between rounded-xl bg-muted/30 p-2.5">
              <div>
                <div className="text-foreground" style={{ fontSize: '0.78rem', fontWeight: 500 }}>
                  {recommendation.batch}
                </div>
                <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
                  {recommendation.cells} cells needed
                </div>
              </div>
              <div
                className={`text-right ${recommendation.starter.includes('recommended') ? 'text-amber-500' : 'text-emerald-500'}`}
                style={{ fontSize: '0.68rem' }}
              >
                {recommendation.starter}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 p-4">
        {jar.status === 'used' ? (
          <button
            onClick={onHarvest}
            disabled={isBusy}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-500 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-60"
            style={{ fontSize: '0.875rem', fontWeight: 500 }}
          >
            <FlaskConical size={15} />
            Harvest to Jar
          </button>
        ) : (
          <button
            onClick={jar.status === 'reserved' ? onMarkUsed : onReserve}
            disabled={isBusy || (jar.status === 'available' && !hasReservableBatches)}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-500 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-60"
            style={{ fontSize: '0.875rem', fontWeight: 500 }}
          >
            <Zap size={15} />
            {jar.status === 'reserved' ? 'Mark as Used' : 'Reserve to Batch'}
          </button>
        )}

        {jar.status === 'reserved' ? (
          <button
            onClick={onRelease}
            disabled={isBusy}
            className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
            style={{ fontSize: '0.875rem' }}
          >
            <Thermometer size={15} />
            Release
          </button>
        ) : jar.status === 'available' ? (
          <button
            onClick={onMarkUsed}
            disabled={isBusy}
            className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
            style={{ fontSize: '0.875rem' }}
          >
            <FlaskConical size={15} />
            Mark Used
          </button>
        ) : (
          <button
            onClick={onDelete}
            disabled={isBusy}
            className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
            style={{ fontSize: '0.875rem' }}
          >
            <MoreHorizontal size={15} />
            Delete
          </button>
        )}
      </div>
    </div>
  )
}

export function YeastBankPage() {
  const { jars, isLoading, errorMessage, createJar, reserveJar, releaseReservation, markUsed, deleteJar } = useYeastBank()
  const { batches, errorMessage: batchesErrorMessage } = useBatches()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showDetail, setShowDetail] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [addMode, setAddMode] = useState<AddJarMode>('manual')
  const [addForm, setAddForm] = useState<AddJarFormState>(initialAddJarFormState)
  const [showReserveModal, setShowReserveModal] = useState(false)
  const [reserveBatchId, setReserveBatchId] = useState('')
  const [showMarkUsedModal, setShowMarkUsedModal] = useState(false)
  const [markUsedBatchId, setMarkUsedBatchId] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const batchesById = useMemo(() => new Map(batches.map((batch) => [batch.id, batch])), [batches])

  const reservableBatches = useMemo(() => batches.filter((batch) => batch.status === 'active'), [batches])
  const stats = useMemo(() => computeYeastBankStats(jars), [jars])

  useEffect(() => {
    if (jars.length === 0) {
      setSelectedId(null)
      return
    }

    if (!selectedId || !jars.some((jar) => jar.id === selectedId)) {
      setSelectedId(jars[0].id)
      setShowDetail(true)
    }
  }, [jars, selectedId])

  const selectedJar = useMemo(() => jars.find((jar) => jar.id === selectedId) ?? null, [jars, selectedId])

  const errorBanner = errorMessage ?? batchesErrorMessage

  const findLatestParentJarForBatch = (batchId: string): YeastJar | null => {
    const candidates = jars
      .filter((jar) => jar.status === 'used' && jar.usedBatchId === batchId)
      .sort((a, b) => (b.usedAt?.getTime() ?? 0) - (a.usedAt?.getTime() ?? 0))

    return candidates[0] ?? null
  }

  const openManualAddModal = () => {
    setAddMode('manual')
    setAddForm(initialAddJarFormState())
    setShowAddModal(true)
  }

  const openHarvestModal = (sourceBatchId?: string, parentJar?: YeastJar | null) => {
    const nextForm = initialAddJarFormState()

    if (sourceBatchId) {
      const sourceBatch = batchesById.get(sourceBatchId)
      nextForm.sourceBatchId = sourceBatchId
      nextForm.label = sourceBatch ? `Jar - ${buildBatchLabel(sourceBatch)}` : ''
      nextForm.parentJarId = parentJar?.id ?? ''
      nextForm.generation = parentJar ? String(Math.min(parentJar.generation + 1, 24)) : '1'
      nextForm.strain = parentJar?.strain ?? ''
    }

    setAddMode('harvest')
    setAddForm(nextForm)
    setShowAddModal(true)
  }

  const handleSourceBatchSelection = (batchId: string) => {
    const sourceBatch = batchesById.get(batchId)
    const parentJar = findLatestParentJarForBatch(batchId)

    setAddForm((previous) => ({
      ...previous,
      sourceBatchId: batchId,
      parentJarId: parentJar?.id ?? '',
      generation: parentJar ? String(Math.min(parentJar.generation + 1, 24)) : previous.generation,
      strain: previous.strain || parentJar?.strain || '',
      label: previous.label || (sourceBatch ? `Jar - ${buildBatchLabel(sourceBatch)}` : previous.label),
    }))
  }

  const handleCreateJar = async () => {
    try {
      setIsSubmitting(true)

      const generation = Number(addForm.generation)
      const volumeMl = Number(addForm.volumeMl)
      const sourceBatch = addMode === 'harvest' ? batchesById.get(addForm.sourceBatchId) ?? null : null

      if (addMode === 'harvest' && !sourceBatch) {
        throw new Error('Select a source batch to harvest from.')
      }

      await createJar({
        label: addForm.label,
        strain: addForm.strain,
        generation,
        storedDate: addForm.storedDate,
        storageType: addForm.storageType,
        volumeMl,
        sourceBatchId: sourceBatch?.id ?? null,
        sourceBatchName: sourceBatch ? buildBatchLabel(sourceBatch) : null,
        parentJarId: addForm.parentJarId || null,
        notes: addForm.notes.trim() || null,
      })

      toast.success(addMode === 'harvest' ? 'Yeast harvested to a new jar.' : 'Yeast jar created.')
      setShowAddModal(false)
      setAddForm(initialAddJarFormState())
    } catch (error) {
      logError(error, {
        feature: 'yeast-bank-create-jar',
        details: { mode: addMode },
      })

      toast.error(error instanceof Error ? error.message : 'Failed to create yeast jar.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const openReserveModal = () => {
    if (!selectedJar) {
      return
    }

    setReserveBatchId(selectedJar.reservedBatchId ?? reservableBatches[0]?.id ?? '')
    setShowReserveModal(true)
  }

  const handleReserveJar = async () => {
    if (!selectedJar) {
      return
    }

    const batch = batchesById.get(reserveBatchId)

    if (!batch) {
      toast.error('Select an active batch to reserve this jar.')
      return
    }

    try {
      setIsSubmitting(true)
      await reserveJar({
        jarId: selectedJar.id,
        batchId: batch.id,
        batchName: buildBatchLabel(batch),
      })
      toast.success('Yeast jar reserved for batch.')
      setShowReserveModal(false)
    } catch (error) {
      logError(error, {
        feature: 'yeast-bank-reserve',
        details: { jarId: selectedJar.id, batchId: batch.id },
      })

      toast.error(error instanceof Error ? error.message : 'Failed to reserve yeast jar.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleReleaseReservation = async () => {
    if (!selectedJar) {
      return
    }

    try {
      setIsSubmitting(true)
      await releaseReservation(selectedJar.id)
      toast.success('Reservation released.')
    } catch (error) {
      logError(error, {
        feature: 'yeast-bank-release-reservation',
        details: { jarId: selectedJar.id },
      })

      toast.error(error instanceof Error ? error.message : 'Failed to release reservation.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const openMarkUsedModal = () => {
    if (!selectedJar) {
      return
    }

    setMarkUsedBatchId(selectedJar.reservedBatchId ?? reservableBatches[0]?.id ?? '')
    setShowMarkUsedModal(true)
  }

  const handleMarkUsed = async () => {
    if (!selectedJar) {
      return
    }

    const batch = batchesById.get(markUsedBatchId)

    try {
      setIsSubmitting(true)
      await markUsed({
        jarId: selectedJar.id,
        batchId: selectedJar.reservedBatchId ?? batch?.id ?? null,
        batchName: selectedJar.reservedBatchName ?? (batch ? buildBatchLabel(batch) : null),
      })

      toast.success('Yeast jar marked as used.')
      setShowMarkUsedModal(false)
    } catch (error) {
      logError(error, {
        feature: 'yeast-bank-mark-used',
        details: { jarId: selectedJar.id, batchId: selectedJar.reservedBatchId ?? batch?.id ?? null },
      })

      toast.error(error instanceof Error ? error.message : 'Failed to mark jar as used.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDeleteJar = async () => {
    if (!selectedJar) {
      return
    }

    if (!window.confirm(`Delete ${selectedJar.label}?`)) {
      return
    }

    try {
      setIsSubmitting(true)
      await deleteJar(selectedJar.id)
      toast.success('Yeast jar deleted.')
    } catch (error) {
      logError(error, {
        feature: 'yeast-bank-delete',
        details: { jarId: selectedJar.id },
      })

      toast.error(error instanceof Error ? error.message : 'Failed to delete yeast jar.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-7xl p-4 lg:p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-foreground" style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
            Yeast Bank
          </h1>
          <p className="text-muted-foreground" style={{ fontSize: '0.85rem' }}>
            {stats.total} jars in storage
          </p>
        </div>
        <button
          onClick={openManualAddModal}
          className="flex items-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600"
          style={{ fontSize: '0.85rem', fontWeight: 500 }}
        >
          <Plus size={16} />
          <span className="hidden sm:inline">Add Jar</span>
        </button>
      </div>

      {errorBanner && (
        <div className="mb-4 rounded-xl border border-red-500/25 bg-red-500/5 px-4 py-3 text-red-600 dark:text-red-300" style={{ fontSize: '0.8rem' }}>
          {errorBanner}
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Total Jars', value: stats.total, color: 'bg-teal-500/10 text-teal-500', icon: Beaker },
          { label: 'Healthy (>75%)', value: stats.healthy, color: 'bg-emerald-500/10 text-emerald-500', icon: CheckCircle2 },
          { label: 'Reserved', value: stats.reserved, color: 'bg-amber-500/10 text-amber-500', icon: Star },
          { label: 'Avg Viability', value: `${stats.avgViability}%`, color: 'bg-sky-500/10 text-sky-500', icon: TrendingDown },
        ].map(({ label, value, color, icon: Icon }) => (
          <div key={label} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-sm">
            <div className={`rounded-xl p-2 ${color}`}>
              <Icon size={16} />
            </div>
            <div>
              <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                {label}
              </div>
              <div className="text-foreground" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                {value}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-2">
          {isLoading && (
            <div className="rounded-2xl border border-border bg-card p-4 text-muted-foreground" style={{ fontSize: '0.82rem' }}>
              Loading yeast jars…
            </div>
          )}

          {!isLoading && jars.length === 0 && (
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h2 className="text-foreground" style={{ fontSize: '0.92rem', fontWeight: 600 }}>
                No yeast jars yet
              </h2>
              <p className="mt-1 text-muted-foreground" style={{ fontSize: '0.78rem' }}>
                Add a jar manually or harvest from a completed batch.
              </p>
              <div className="mt-4 flex gap-2">
                <button
                  onClick={openManualAddModal}
                  className="rounded-xl bg-teal-500 px-3 py-2 text-white transition-colors hover:bg-teal-600"
                  style={{ fontSize: '0.78rem', fontWeight: 500 }}
                >
                  Add Manual Jar
                </button>
                <button
                  onClick={() => openHarvestModal()}
                  className="rounded-xl border border-border bg-card px-3 py-2 text-foreground transition-colors hover:bg-accent"
                  style={{ fontSize: '0.78rem', fontWeight: 500 }}
                >
                  Harvest from Batch
                </button>
              </div>
            </div>
          )}

          {!isLoading &&
            jars.map((jar) => (
              <JarCard
                key={jar.id}
                jar={jar}
                selected={jar.id === selectedId}
                onSelect={() => {
                  setSelectedId(jar.id)
                  setShowDetail(true)
                }}
              />
            ))}
        </div>

        <div className="lg:col-span-3">
          {selectedJar && showDetail && (
            <JarDetail
              jar={selectedJar}
              onClose={() => setShowDetail(false)}
              onReserve={openReserveModal}
              onMarkUsed={() => {
                if (selectedJar.status === 'reserved' && selectedJar.reservedBatchId) {
                  setMarkUsedBatchId(selectedJar.reservedBatchId)
                }
                openMarkUsedModal()
              }}
              onRelease={handleReleaseReservation}
              onDelete={handleDeleteJar}
              onHarvest={() => openHarvestModal(selectedJar.usedBatchId ?? undefined, selectedJar)}
              isBusy={isSubmitting}
              hasReservableBatches={reservableBatches.length > 0}
            />
          )}

          {!selectedJar && !isLoading && (
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <p className="text-muted-foreground" style={{ fontSize: '0.8rem' }}>
                Select a jar to see details.
              </p>
            </div>
          )}
        </div>
      </div>

      {showAddModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
                {addMode === 'manual' ? 'Add Yeast Jar' : 'Harvest Yeast from Batch'}
              </h2>
              <button
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="flex gap-2">
                <button
                  onClick={() => setAddMode('manual')}
                  className={`rounded-xl border px-3 py-1.5 transition-colors ${
                    addMode === 'manual' ? 'border-teal-500 bg-teal-500/10 text-teal-600' : 'border-border text-muted-foreground hover:bg-accent'
                  }`}
                  style={{ fontSize: '0.78rem', fontWeight: 500 }}
                >
                  Manual
                </button>
                <button
                  onClick={() => setAddMode('harvest')}
                  className={`rounded-xl border px-3 py-1.5 transition-colors ${
                    addMode === 'harvest'
                      ? 'border-teal-500 bg-teal-500/10 text-teal-600'
                      : 'border-border text-muted-foreground hover:bg-accent'
                  }`}
                  style={{ fontSize: '0.78rem', fontWeight: 500 }}
                >
                  Harvest
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {addMode === 'harvest' && (
                  <label className="space-y-1 md:col-span-2">
                    <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                      Source Batch
                    </span>
                    <select
                      value={addForm.sourceBatchId}
                      onChange={(event) => handleSourceBatchSelection(event.target.value)}
                      className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                      style={{ fontSize: '0.875rem' }}
                    >
                      <option value="">Select source batch</option>
                      {batches.map((batch) => (
                        <option key={batch.id} value={batch.id}>
                          {buildBatchLabel(batch)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="space-y-1">
                  <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Label
                  </span>
                  <input
                    value={addForm.label}
                    onChange={(event) => setAddForm((previous) => ({ ...previous, label: event.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                    style={{ fontSize: '0.875rem' }}
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Strain
                  </span>
                  <input
                    value={addForm.strain}
                    onChange={(event) => setAddForm((previous) => ({ ...previous, strain: event.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                    style={{ fontSize: '0.875rem' }}
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Generation
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="24"
                    step="1"
                    value={addForm.generation}
                    onChange={(event) => setAddForm((previous) => ({ ...previous, generation: event.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                    style={{ fontSize: '0.875rem' }}
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Stored Date
                  </span>
                  <input
                    type="date"
                    value={addForm.storedDate}
                    onChange={(event) => setAddForm((previous) => ({ ...previous, storedDate: event.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                    style={{ fontSize: '0.875rem' }}
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Storage
                  </span>
                  <select
                    value={addForm.storageType}
                    onChange={(event) =>
                      setAddForm((previous) => ({
                        ...previous,
                        storageType: event.target.value as YeastJarStorageType,
                      }))
                    }
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                    style={{ fontSize: '0.875rem' }}
                  >
                    <option value="fridge">Fridge</option>
                    <option value="freezer">Freezer</option>
                    <option value="deep-freeze">Deep-Freeze</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Volume (ml)
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="5000"
                    step="1"
                    value={addForm.volumeMl}
                    onChange={(event) => setAddForm((previous) => ({ ...previous, volumeMl: event.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                    style={{ fontSize: '0.875rem' }}
                  />
                </label>

                <label className="space-y-1 md:col-span-2">
                  <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Notes
                  </span>
                  <textarea
                    value={addForm.notes}
                    onChange={(event) => setAddForm((previous) => ({ ...previous, notes: event.target.value }))}
                    className="min-h-[84px] w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground"
                    style={{ fontSize: '0.875rem' }}
                  />
                </label>
              </div>

              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <div className="mb-1 flex items-center gap-2 text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  <Snowflake size={14} />
                  <span>Viability estimate</span>
                </div>
                <div className="text-foreground" style={{ fontSize: '0.85rem', fontWeight: 500 }}>
                  Estimated now:{' '}
                  {estimateYeastViability(
                    addForm.storedDate || getTodayIsoDate(),
                    addForm.storageType,
                  )}%
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
              <button
                onClick={() => setShowAddModal(false)}
                className="rounded-xl border border-border bg-card px-3 py-2 text-foreground transition-colors hover:bg-accent"
                style={{ fontSize: '0.8rem', fontWeight: 500 }}
              >
                Cancel
              </button>
              <button
                onClick={() => void handleCreateJar()}
                disabled={isSubmitting}
                className="rounded-xl bg-teal-500 px-3 py-2 text-white transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-60"
                style={{ fontSize: '0.8rem', fontWeight: 500 }}
              >
                {isSubmitting ? 'Saving…' : addMode === 'harvest' ? 'Harvest Jar' : 'Create Jar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showReserveModal && selectedJar && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
                Reserve Jar for Batch
              </h2>
              <button
                onClick={() => setShowReserveModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 p-5">
              <div className="rounded-xl bg-muted/40 p-3">
                <div className="text-foreground" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                  {selectedJar.label}
                </div>
                <div className="text-muted-foreground" style={{ fontSize: '0.74rem' }}>
                  {selectedJar.strain}
                </div>
              </div>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Active Batch
                </span>
                <select
                  value={reserveBatchId}
                  onChange={(event) => setReserveBatchId(event.target.value)}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                >
                  <option value="">Select batch</option>
                  {reservableBatches.map((batch) => (
                    <option key={batch.id} value={batch.id}>
                      {buildBatchLabel(batch)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-amber-700 dark:text-amber-300" style={{ fontSize: '0.74rem' }}>
                Double reservation is blocked: one batch can only have one reserved yeast jar.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
              <button
                onClick={() => setShowReserveModal(false)}
                className="rounded-xl border border-border bg-card px-3 py-2 text-foreground transition-colors hover:bg-accent"
                style={{ fontSize: '0.8rem', fontWeight: 500 }}
              >
                Cancel
              </button>
              <button
                onClick={() => void handleReserveJar()}
                disabled={isSubmitting}
                className="rounded-xl bg-teal-500 px-3 py-2 text-white transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-60"
                style={{ fontSize: '0.8rem', fontWeight: 500 }}
              >
                {isSubmitting ? 'Reserving…' : 'Reserve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showMarkUsedModal && selectedJar && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
                Mark Jar as Used
              </h2>
              <button
                onClick={() => setShowMarkUsedModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 p-5">
              <div className="rounded-xl bg-muted/40 p-3">
                <div className="text-foreground" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                  {selectedJar.label}
                </div>
                <div className="text-muted-foreground" style={{ fontSize: '0.74rem' }}>
                  {selectedJar.strain}
                </div>
              </div>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Batch
                </span>
                <select
                  value={markUsedBatchId}
                  onChange={(event) => setMarkUsedBatchId(event.target.value)}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                  disabled={selectedJar.status === 'reserved' && Boolean(selectedJar.reservedBatchId)}
                >
                  <option value="">Select batch</option>
                  {batches.map((batch) => (
                    <option key={batch.id} value={batch.id}>
                      {buildBatchLabel(batch)}
                    </option>
                  ))}
                </select>
              </label>

              {selectedJar.status === 'reserved' && selectedJar.reservedBatchName && (
                <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-3 text-sky-700 dark:text-sky-300" style={{ fontSize: '0.74rem' }}>
                  This jar is reserved for {selectedJar.reservedBatchName}. It will be marked used for that batch.
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
              <button
                onClick={() => setShowMarkUsedModal(false)}
                className="rounded-xl border border-border bg-card px-3 py-2 text-foreground transition-colors hover:bg-accent"
                style={{ fontSize: '0.8rem', fontWeight: 500 }}
              >
                Cancel
              </button>
              <button
                onClick={() => void handleMarkUsed()}
                disabled={isSubmitting}
                className="rounded-xl bg-teal-500 px-3 py-2 text-white transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-60"
                style={{ fontSize: '0.8rem', fontWeight: 500 }}
              >
                {isSubmitting ? 'Saving…' : 'Mark Used'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
