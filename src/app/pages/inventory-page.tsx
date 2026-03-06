import { type ElementType, useMemo, useState } from 'react'
import {
  ArrowUpDown,
  Beaker,
  ChevronDown,
  Clock,
  FlaskConical,
  MoreHorizontal,
  Package,
  Plus,
  RotateCcw,
  Search,
  TrendingDown,
  Wheat,
  Hop,
} from 'lucide-react'
import { toast } from 'sonner'

import {
  DEFAULT_INVENTORY_ITEM_VALUES,
  availableQuantity,
  inventoryItemInputSchema,
  inventoryTransactionTypeSchema,
  isExpiryWithinDays,
  isItemLow,
  isTransactionUndoable,
  type InventoryCategory,
  type InventoryItem,
  type InventoryItemInput,
  type InventoryTransaction,
  type InventoryTransactionType,
} from '@/domain/inventory'
import { useInventory } from '@/features/inventory/use-inventory'

interface ItemFormState {
  category: InventoryCategory
  name: string
  unit: string
  onHand: string
  reserved: string
  lowThreshold: string
  costPerUnit: string
  location: string
  expiryDate: string
  brand: string
  form: string
  ingredientType: string
  use: string
  alphaAcidPercent: string
  colorLovibond: string
}

interface TransactionFormState {
  type: InventoryTransactionType
  quantity: string
  note: string
}

const TABS: { key: InventoryCategory; label: string; icon: ElementType }[] = [
  { key: 'malt', label: 'Malt', icon: Wheat },
  { key: 'hop', label: 'Hop', icon: Hop },
  { key: 'yeast', label: 'Yeast', icon: FlaskConical },
  { key: 'chem', label: 'Chem', icon: Beaker },
]

const DEFAULT_UNITS: Record<InventoryCategory, string> = {
  malt: 'lb',
  hop: 'oz',
  yeast: 'pack',
  chem: 'g',
}

const CATEGORY_CARD_THEME: Record<InventoryCategory, string> = {
  malt: 'bg-amber-500/10 text-amber-600',
  hop: 'bg-emerald-500/10 text-emerald-600',
  yeast: 'bg-sky-500/10 text-sky-600',
  chem: 'bg-violet-500/10 text-violet-600',
}

const TRANSACTION_TYPE_CONFIG: Record<
  InventoryTransactionType,
  {
    color: string
    label: string
    sign: string
    dotColor: string
  }
> = {
  purchase: {
    color: 'text-emerald-500',
    label: 'Received',
    sign: '+',
    dotColor: 'bg-emerald-500',
  },
  reserve: {
    color: 'text-amber-500',
    label: 'Reserved',
    sign: '−',
    dotColor: 'bg-amber-500',
  },
  consume: {
    color: 'text-sky-500',
    label: 'Consumed',
    sign: '−',
    dotColor: 'bg-sky-500',
  },
  return: {
    color: 'text-violet-500',
    label: 'Returned',
    sign: '+',
    dotColor: 'bg-violet-500',
  },
  waste: {
    color: 'text-red-500',
    label: 'Wasted',
    sign: '−',
    dotColor: 'bg-red-500',
  },
}

function formatQuantity(value: number): string {
  if (Number.isInteger(value)) {
    return String(value)
  }

  return value.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
}

function formatDate(value: Date | null): string {
  if (!value) {
    return 'Pending…'
  }

  return value.toISOString().slice(0, 10)
}

function toItemFormState(item?: InventoryItem): ItemFormState {
  const source = item ?? {
    ...DEFAULT_INVENTORY_ITEM_VALUES,
    unit: DEFAULT_UNITS[DEFAULT_INVENTORY_ITEM_VALUES.category],
  }

  return {
    category: source.category,
    name: source.name,
    unit: source.unit,
    onHand: String(source.onHand),
    reserved: String(source.reserved),
    lowThreshold: String(source.lowThreshold),
    costPerUnit: String(source.costPerUnit),
    location: source.location ?? '',
    expiryDate: source.expiryDate ?? '',
    brand: source.brand ?? '',
    form: source.form ?? '',
    ingredientType: source.ingredientType ?? '',
    use: source.use ?? '',
    alphaAcidPercent: source.alphaAcidPercent == null ? '' : String(source.alphaAcidPercent),
    colorLovibond: source.colorLovibond == null ? '' : String(source.colorLovibond),
  }
}

function toTransactionFormState(type: InventoryTransactionType = 'purchase'): TransactionFormState {
  return {
    type,
    quantity: '',
    note: '',
  }
}

function parseNumber(value: string, fallback = 0): number {
  const parsed = Number(value)
  if (Number.isFinite(parsed)) {
    return parsed
  }

  return fallback
}

function parseNullableNumber(value: string): number | null {
  const normalized = value.trim()
  if (!normalized) {
    return null
  }

  const parsed = Number(normalized)
  if (Number.isFinite(parsed)) {
    return parsed
  }

  return null
}

function parseNullableText(value: string): string | null {
  const normalized = value.trim()
  return normalized.length > 0 ? normalized : null
}

function toInventoryItemInput(formState: ItemFormState): InventoryItemInput {
  return inventoryItemInputSchema.parse({
    category: formState.category,
    name: formState.name,
    unit: formState.unit,
    onHand: parseNumber(formState.onHand),
    reserved: parseNumber(formState.reserved),
    lowThreshold: parseNumber(formState.lowThreshold),
    costPerUnit: parseNumber(formState.costPerUnit),
    location: parseNullableText(formState.location),
    expiryDate: parseNullableText(formState.expiryDate),
    brand: parseNullableText(formState.brand),
    form: parseNullableText(formState.form),
    ingredientType: parseNullableText(formState.ingredientType),
    use: parseNullableText(formState.use),
    alphaAcidPercent: parseNullableNumber(formState.alphaAcidPercent),
    colorLovibond: parseNullableNumber(formState.colorLovibond),
  })
}

function TransactionTypeLabel({ type }: { type: InventoryTransactionType }) {
  if (type === 'purchase') {
    return 'Purchase'
  }

  if (type === 'reserve') {
    return 'Reserve'
  }

  if (type === 'consume') {
    return 'Consume'
  }

  if (type === 'return') {
    return 'Return'
  }

  return 'Waste'
}

function InventoryRow({
  item,
  expanded,
  onToggle,
  onAdjust,
  onReserve,
  onEdit,
  onDelete,
}: {
  item: InventoryItem
  expanded: boolean
  onToggle: () => void
  onAdjust: () => void
  onReserve: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const available = availableQuantity({ onHand: item.onHand, reserved: item.reserved })
  const low = isItemLow({ onHand: item.onHand, reserved: item.reserved }, item.lowThreshold)
  const expiringSoon = isExpiryWithinDays(item.expiryDate, 30)

  return (
    <>
      <tr className="cursor-pointer border-b border-border transition-colors hover:bg-accent/40" onClick={onToggle}>
        <td className="px-4 py-3">
          <div className="flex items-center gap-3">
            <div className={`h-2 w-2 shrink-0 rounded-full ${low ? 'bg-red-500' : 'bg-emerald-500'}`} />
            <div>
              <div className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 500 }}>
                {item.name}
              </div>
              {item.brand && (
                <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                  {item.brand}
                </div>
              )}
              {item.form && item.alphaAcidPercent != null && (
                <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                  {item.form} · {formatQuantity(item.alphaAcidPercent)}% AA
                </div>
              )}
              {item.ingredientType && item.colorLovibond != null && (
                <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                  {item.ingredientType} · {formatQuantity(item.colorLovibond)}°L
                </div>
              )}
              {item.use && (
                <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                  {item.use}
                </div>
              )}
            </div>
          </div>
        </td>
        <td className="px-4 py-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1">
              <span className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 500 }}>
                {formatQuantity(item.onHand)} {item.unit}
              </span>
            </div>
            {item.reserved > 0 && (
              <div className="text-amber-500" style={{ fontSize: '0.7rem' }}>
                −{formatQuantity(item.reserved)} reserved
              </div>
            )}
            <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
              {formatQuantity(available)} available
            </div>
          </div>
        </td>
        <td className="hidden px-4 py-3 md:table-cell">
          <div className="w-full max-w-[120px]">
            <div className="mb-1 flex justify-between">
              <span className="text-muted-foreground" style={{ fontSize: '0.65rem' }}>
                Available
              </span>
              <span className="text-muted-foreground" style={{ fontSize: '0.65rem' }}>
                {formatQuantity(item.onHand)} {item.unit}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${low ? 'bg-red-500' : 'bg-teal-500'}`}
                style={{ width: `${Math.max(0, Math.min(100, item.onHand === 0 ? 0 : (available / item.onHand) * 100))}%` }}
              />
            </div>
          </div>
        </td>
        <td className="hidden px-4 py-3 lg:table-cell">
          <div className="flex flex-col gap-0.5">
            {low && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-red-500"
                style={{ fontSize: '0.65rem' }}
              >
                <TrendingDown size={10} /> Low
              </span>
            )}
            {expiringSoon && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-amber-500"
                style={{ fontSize: '0.65rem' }}
              >
                <Clock size={10} /> Expiring
              </span>
            )}
            {!low && !expiringSoon && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-500"
                style={{ fontSize: '0.65rem' }}
              >
                OK
              </span>
            )}
          </div>
        </td>
        <td className="hidden px-4 py-3 xl:table-cell">
          <div className="text-foreground" style={{ fontSize: '0.8rem' }}>
            ${formatQuantity(item.costPerUnit)}/{item.unit}
          </div>
          {item.location && (
            <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
              {item.location}
            </div>
          )}
        </td>
        <td className="px-4 py-3">
          <ChevronDown size={16} className={`text-muted-foreground transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </td>
      </tr>
      {expanded && (
        <tr className="border-b border-border bg-muted/20">
          <td colSpan={6} className="px-4 py-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                { label: 'On Hand', value: `${formatQuantity(item.onHand)} ${item.unit}`, color: 'text-foreground' },
                { label: 'Reserved', value: `${formatQuantity(item.reserved)} ${item.unit}`, color: 'text-amber-500' },
                { label: 'Available', value: `${formatQuantity(available)} ${item.unit}`, color: 'text-emerald-500' },
                { label: 'Cost/Unit', value: `$${formatQuantity(item.costPerUnit)}`, color: 'text-foreground' },
              ].map(({ label, value, color }) => (
                <div key={label} className="rounded-xl border border-border bg-card p-3">
                  <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                    {label}
                  </div>
                  <div className={color} style={{ fontSize: '0.95rem', fontWeight: 600 }}>
                    {value}
                  </div>
                </div>
              ))}
            </div>
            {item.expiryDate && (
              <div className="mt-3 flex items-center gap-2 text-muted-foreground" style={{ fontSize: '0.75rem' }}>
                <Clock size={13} />
                Expires: {item.expiryDate}
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={(event) => {
                  event.stopPropagation()
                  onAdjust()
                }}
                className="rounded-lg bg-teal-500 px-3 py-1.5 text-white transition-colors hover:bg-teal-600"
                style={{ fontSize: '0.78rem' }}
              >
                Adjust Quantity
              </button>
              <button
                onClick={(event) => {
                  event.stopPropagation()
                  onReserve()
                }}
                className="rounded-lg border border-border bg-card px-3 py-1.5 text-foreground transition-colors hover:bg-accent"
                style={{ fontSize: '0.78rem' }}
              >
                Reserve
              </button>
              <button
                onClick={(event) => {
                  event.stopPropagation()
                  onEdit()
                }}
                className="rounded-lg border border-border bg-card px-3 py-1.5 text-foreground transition-colors hover:bg-accent"
                style={{ fontSize: '0.78rem' }}
              >
                Edit Item
              </button>
              <button
                onClick={(event) => {
                  event.stopPropagation()
                  onDelete()
                }}
                className="rounded-lg border border-red-200 bg-red-500/10 px-3 py-1.5 text-red-600 transition-colors hover:bg-red-500/20"
                style={{ fontSize: '0.78rem' }}
              >
                Delete
              </button>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

export function InventoryPage() {
  const { items, transactions, isLoading, errorMessage, createItem, updateItem, deleteItem, createTransaction, undoTransaction } = useInventory()

  const [activeTab, setActiveTab] = useState<InventoryCategory>('malt')
  const [search, setSearch] = useState('')
  const [filterLow, setFilterLow] = useState(false)
  const [filterExpiring, setFilterExpiring] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [showTransactions, setShowTransactions] = useState(false)

  const [itemFormOpen, setItemFormOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null)
  const [itemFormState, setItemFormState] = useState<ItemFormState>(() => toItemFormState())
  const [itemFormSaving, setItemFormSaving] = useState(false)

  const [transactionFormOpen, setTransactionFormOpen] = useState(false)
  const [transactionTarget, setTransactionTarget] = useState<InventoryItem | null>(null)
  const [transactionTypeLocked, setTransactionTypeLocked] = useState<InventoryTransactionType | null>(null)
  const [transactionFormState, setTransactionFormState] = useState<TransactionFormState>(() => toTransactionFormState())
  const [transactionSaving, setTransactionSaving] = useState(false)

  const itemsByCategory = useMemo(() => {
    return {
      malt: items.filter((item) => item.category === 'malt'),
      hop: items.filter((item) => item.category === 'hop'),
      yeast: items.filter((item) => item.category === 'yeast'),
      chem: items.filter((item) => item.category === 'chem'),
    }
  }, [items])

  const filteredItems = useMemo(() => {
    return itemsByCategory[activeTab].filter((item) => {
      if (search) {
        const query = search.toLowerCase()
        const fields = [item.name, item.brand ?? '', item.location ?? '', item.ingredientType ?? '', item.use ?? '']

        if (!fields.some((value) => value.toLowerCase().includes(query))) {
          return false
        }
      }

      if (filterLow && !isItemLow({ onHand: item.onHand, reserved: item.reserved }, item.lowThreshold)) {
        return false
      }

      if (filterExpiring && !isExpiryWithinDays(item.expiryDate, 30)) {
        return false
      }

      return true
    })
  }, [activeTab, filterExpiring, filterLow, itemsByCategory, search])

  const totalItemCount = items.length

  const summaryCards = useMemo(
    () =>
      TABS.map((tab) => {
        const categoryItems = itemsByCategory[tab.key]
        const lowCount = categoryItems.filter((item) => isItemLow({ onHand: item.onHand, reserved: item.reserved }, item.lowThreshold)).length

        return {
          ...tab,
          count: categoryItems.length,
          lowCount,
          theme: CATEGORY_CARD_THEME[tab.key],
        }
      }),
    [itemsByCategory],
  )

  const openCreateItemModal = () => {
    setEditingItem(null)
    setItemFormState(
      toItemFormState({
        ...DEFAULT_INVENTORY_ITEM_VALUES,
        category: activeTab,
        unit: DEFAULT_UNITS[activeTab],
        onHand: 0,
        reserved: 0,
        lowThreshold: 0,
        costPerUnit: 0,
        id: '',
        ownerId: '',
        createdAt: null,
        updatedAt: null,
      }),
    )
    setItemFormOpen(true)
  }

  const openEditItemModal = (item: InventoryItem) => {
    setEditingItem(item)
    setItemFormState(toItemFormState(item))
    setItemFormOpen(true)
  }

  const openTransactionModal = (item: InventoryItem, lockedType?: InventoryTransactionType) => {
    const type = lockedType ?? 'purchase'
    setTransactionTarget(item)
    setTransactionTypeLocked(lockedType ?? null)
    setTransactionFormState(toTransactionFormState(type))
    setTransactionFormOpen(true)
  }

  const handleSaveItem = async () => {
    setItemFormSaving(true)

    try {
      const input = toInventoryItemInput(itemFormState)

      if (editingItem) {
        await updateItem(editingItem.id, input)
        toast.success('Inventory item updated.')
      } else {
        await createItem(input)
        toast.success('Inventory item created.')
      }

      setItemFormOpen(false)
      setEditingItem(null)
      setItemFormState(toItemFormState())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save inventory item.')
    } finally {
      setItemFormSaving(false)
    }
  }

  const handleDeleteItem = async (item: InventoryItem) => {
    const confirmed = window.confirm(`Delete ${item.name}? This removes the item but keeps ledger history records.`)
    if (!confirmed) {
      return
    }

    try {
      await deleteItem(item.id)
      toast.success('Inventory item deleted.')
      if (expandedId === item.id) {
        setExpandedId(null)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete inventory item.')
    }
  }

  const handleSaveTransaction = async () => {
    if (!transactionTarget) {
      return
    }

    setTransactionSaving(true)

    try {
      const parsedType = inventoryTransactionTypeSchema.parse(transactionFormState.type)
      const parsedQuantity = parseNumber(transactionFormState.quantity)

      await createTransaction({
        itemId: transactionTarget.id,
        type: parsedType,
        quantity: parsedQuantity,
        note: parseNullableText(transactionFormState.note),
      })

      toast.success('Transaction recorded.')
      setTransactionFormOpen(false)
      setTransactionTarget(null)
      setTransactionTypeLocked(null)
      setTransactionFormState(toTransactionFormState())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to record transaction.')
    } finally {
      setTransactionSaving(false)
    }
  }

  const handleUndoTransaction = async (transaction: InventoryTransaction) => {
    const confirmed = window.confirm('Undo this transaction? This will safely roll back inventory quantities.')
    if (!confirmed) {
      return
    }

    try {
      await undoTransaction(transaction.id)
      toast.success('Transaction undone.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to undo transaction.')
    }
  }

  return (
    <div className="mx-auto max-w-7xl p-4 lg:p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-foreground" style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
            Inventory
          </h1>
          <p className="text-muted-foreground" style={{ fontSize: '0.85rem' }}>
            {totalItemCount} total items
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowTransactions((previous) => !previous)}
            className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-foreground transition-colors hover:bg-accent"
            style={{ fontSize: '0.85rem' }}
          >
            <ArrowUpDown size={16} />
            <span className="hidden sm:inline">Transactions</span>
          </button>
          <button
            onClick={openCreateItemModal}
            className="flex items-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600"
            style={{ fontSize: '0.85rem', fontWeight: 500 }}
          >
            <Plus size={16} />
            <span className="hidden sm:inline">Add Item</span>
          </button>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summaryCards.map(({ key, label, count, lowCount, theme }) => (
          <div key={key} className="rounded-2xl border border-border bg-card p-3 shadow-sm">
            <div className="text-muted-foreground" style={{ fontSize: '0.75rem' }}>
              {label === 'Chem' ? 'Chemicals' : `${label}s`}
            </div>
            <div className="text-foreground" style={{ fontSize: '1.2rem', fontWeight: 700 }}>
              {count}{' '}
              <span className="text-muted-foreground" style={{ fontSize: '0.75rem', fontWeight: 400 }}>
                items
              </span>
            </div>
            {lowCount > 0 && (
              <div className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${theme}`} style={{ fontSize: '0.65rem' }}>
                <TrendingDown size={10} /> {lowCount} low
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className={showTransactions ? 'lg:col-span-2' : 'lg:col-span-3'}>
          <div className="mb-4 flex border-b border-border">
            {TABS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-3 transition-colors ${
                  activeTab === key
                    ? 'border-teal-500 text-teal-600 dark:text-teal-400'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
                style={{ fontSize: '0.875rem', fontWeight: activeTab === key ? 500 : 400 }}
              >
                <Icon size={15} />
                {label}
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-muted-foreground" style={{ fontSize: '0.65rem' }}>
                  {itemsByCategory[key].length}
                </span>
              </button>
            ))}
          </div>

          <div className="mb-4 flex flex-wrap gap-2">
            <div className="relative min-w-0 flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder={`Search ${activeTab}s…`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-4 text-foreground placeholder:text-muted-foreground transition-colors focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                style={{ fontSize: '0.875rem' }}
              />
            </div>
            <button
              onClick={() => setFilterLow((previous) => !previous)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                filterLow
                  ? 'border-red-500 bg-red-500/10 text-red-500'
                  : 'border-border bg-card text-muted-foreground hover:bg-accent'
              }`}
              style={{ fontSize: '0.8rem' }}
            >
              <TrendingDown size={14} />
              Low
            </button>
            <button
              onClick={() => setFilterExpiring((previous) => !previous)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                filterExpiring
                  ? 'border-amber-500 bg-amber-500/10 text-amber-500'
                  : 'border-border bg-card text-muted-foreground hover:bg-accent'
              }`}
              style={{ fontSize: '0.8rem' }}
            >
              <Clock size={14} />
              Expiring
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="px-4 py-3 text-left text-muted-foreground" style={{ fontSize: '0.72rem', fontWeight: 500 }}>
                      ITEM
                    </th>
                    <th className="px-4 py-3 text-left text-muted-foreground" style={{ fontSize: '0.72rem', fontWeight: 500 }}>
                      QUANTITY
                    </th>
                    <th
                      className="hidden px-4 py-3 text-left text-muted-foreground md:table-cell"
                      style={{ fontSize: '0.72rem', fontWeight: 500 }}
                    >
                      AVAILABILITY
                    </th>
                    <th
                      className="hidden px-4 py-3 text-left text-muted-foreground lg:table-cell"
                      style={{ fontSize: '0.72rem', fontWeight: 500 }}
                    >
                      STATUS
                    </th>
                    <th
                      className="hidden px-4 py-3 text-left text-muted-foreground xl:table-cell"
                      style={{ fontSize: '0.72rem', fontWeight: 500 }}
                    >
                      COST & LOCATION
                    </th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => (
                    <InventoryRow
                      key={item.id}
                      item={item}
                      expanded={expandedId === item.id}
                      onToggle={() => setExpandedId(expandedId === item.id ? null : item.id)}
                      onAdjust={() => openTransactionModal(item)}
                      onReserve={() => openTransactionModal(item, 'reserve')}
                      onEdit={() => openEditItemModal(item)}
                      onDelete={() => void handleDeleteItem(item)}
                    />
                  ))}
                </tbody>
              </table>
              {isLoading && (
                <div className="py-12 text-center text-muted-foreground" style={{ fontSize: '0.875rem' }}>
                  Loading inventory…
                </div>
              )}
              {!isLoading && filteredItems.length === 0 && (
                <div className="py-12 text-center text-muted-foreground">
                  <Package size={32} className="mx-auto mb-2 opacity-30" />
                  <div style={{ fontSize: '0.875rem' }}>No items match your filters</div>
                </div>
              )}
            </div>
          </div>

          {errorMessage && (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-500/10 px-3 py-2 text-red-600" style={{ fontSize: '0.8rem' }}>
              {errorMessage}
            </div>
          )}
        </div>

        {showTransactions && (
          <div className="h-fit rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-foreground" style={{ fontSize: '0.95rem', fontWeight: 600 }}>
                Transaction History
              </h3>
              <span className="text-muted-foreground" style={{ fontSize: '0.75rem' }}>
                {transactions.length} entries
              </span>
            </div>
            <div className="relative">
              <div className="absolute bottom-0 left-4 top-0 w-px bg-border" />
              <div className="space-y-4 pl-8">
                {transactions.slice(0, 24).map((transaction) => {
                  const config = TRANSACTION_TYPE_CONFIG[transaction.type]
                  const undoable = isTransactionUndoable(transaction)

                  return (
                    <div key={transaction.id} className={`relative ${undoable ? '' : 'opacity-70'}`}>
                      <div className={`absolute -left-[1.65rem] h-3 w-3 rounded-full border-2 border-card ${config.dotColor}`} />
                      <div className="rounded-xl bg-muted/40 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-foreground" style={{ fontSize: '0.8rem', fontWeight: 500 }}>
                              {transaction.itemName}
                            </div>
                            <div className={config.color} style={{ fontSize: '0.72rem' }}>
                              {config.sign}
                              {formatQuantity(Math.abs(transaction.quantity))} {transaction.itemUnit} · {config.label}
                            </div>
                            {transaction.note && (
                              <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                                {transaction.note}
                              </div>
                            )}
                            <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
                              {formatDate(transaction.createdAt)}
                              {!undoable ? ` · Undone ${formatDate(transaction.reversedAt)}` : ''}
                            </div>
                          </div>
                          {undoable && (
                            <button
                              onClick={() => void handleUndoTransaction(transaction)}
                              className="shrink-0 rounded-lg p-1.5 transition-colors hover:bg-accent"
                              title="Undo"
                            >
                              <RotateCcw size={12} className="text-muted-foreground" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
                {!isLoading && transactions.length === 0 && (
                  <div className="rounded-xl bg-muted/40 p-3 text-muted-foreground" style={{ fontSize: '0.8rem' }}>
                    No transactions yet.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {itemFormOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
                {editingItem ? 'Edit Inventory Item' : 'Add Inventory Item'}
              </h2>
              <button
                onClick={() => setItemFormOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <MoreHorizontal size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 p-5 md:grid-cols-2">
              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Category
                </span>
                <select
                  value={itemFormState.category}
                  onChange={(event) =>
                    setItemFormState((previous) => {
                      const nextCategory = event.target.value as InventoryCategory
                      const unitWasCategoryDefault = previous.unit === DEFAULT_UNITS[previous.category]

                      return {
                        ...previous,
                        category: nextCategory,
                        unit: unitWasCategoryDefault ? DEFAULT_UNITS[nextCategory] : previous.unit,
                      }
                    })
                  }
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                >
                  {TABS.map((tab) => (
                    <option key={tab.key} value={tab.key}>
                      {tab.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Name
                </span>
                <input
                  value={itemFormState.name}
                  onChange={(event) => setItemFormState((previous) => ({ ...previous, name: event.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                />
              </label>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Unit
                </span>
                <input
                  value={itemFormState.unit}
                  onChange={(event) => setItemFormState((previous) => ({ ...previous, unit: event.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                />
              </label>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Brand
                </span>
                <input
                  value={itemFormState.brand}
                  onChange={(event) => setItemFormState((previous) => ({ ...previous, brand: event.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                />
              </label>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  On Hand
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={itemFormState.onHand}
                  onChange={(event) => setItemFormState((previous) => ({ ...previous, onHand: event.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                />
              </label>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Reserved
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={itemFormState.reserved}
                  onChange={(event) => setItemFormState((previous) => ({ ...previous, reserved: event.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                />
              </label>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Low Threshold
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={itemFormState.lowThreshold}
                  onChange={(event) => setItemFormState((previous) => ({ ...previous, lowThreshold: event.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                />
              </label>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Cost / Unit
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={itemFormState.costPerUnit}
                  onChange={(event) => setItemFormState((previous) => ({ ...previous, costPerUnit: event.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                />
              </label>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Location
                </span>
                <input
                  value={itemFormState.location}
                  onChange={(event) => setItemFormState((previous) => ({ ...previous, location: event.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                />
              </label>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Expiry Date
                </span>
                <input
                  type="date"
                  value={itemFormState.expiryDate}
                  onChange={(event) => setItemFormState((previous) => ({ ...previous, expiryDate: event.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                />
              </label>

              {(itemFormState.category === 'malt' || itemFormState.category === 'yeast') && (
                <label className="space-y-1">
                  <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Type
                  </span>
                  <input
                    value={itemFormState.ingredientType}
                    onChange={(event) => setItemFormState((previous) => ({ ...previous, ingredientType: event.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                    style={{ fontSize: '0.875rem' }}
                  />
                </label>
              )}

              {itemFormState.category === 'hop' && (
                <>
                  <label className="space-y-1">
                    <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                      Form
                    </span>
                    <input
                      value={itemFormState.form}
                      onChange={(event) => setItemFormState((previous) => ({ ...previous, form: event.target.value }))}
                      className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                      style={{ fontSize: '0.875rem' }}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                      Alpha Acid %
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={itemFormState.alphaAcidPercent}
                      onChange={(event) =>
                        setItemFormState((previous) => ({
                          ...previous,
                          alphaAcidPercent: event.target.value,
                        }))
                      }
                      className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                      style={{ fontSize: '0.875rem' }}
                    />
                  </label>
                </>
              )}

              {itemFormState.category === 'malt' && (
                <label className="space-y-1">
                  <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Color (°L)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={itemFormState.colorLovibond}
                    onChange={(event) => setItemFormState((previous) => ({ ...previous, colorLovibond: event.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                    style={{ fontSize: '0.875rem' }}
                  />
                </label>
              )}

              {itemFormState.category === 'chem' && (
                <label className="space-y-1 md:col-span-2">
                  <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    Use
                  </span>
                  <input
                    value={itemFormState.use}
                    onChange={(event) => setItemFormState((previous) => ({ ...previous, use: event.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                    style={{ fontSize: '0.875rem' }}
                  />
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
              <button
                onClick={() => setItemFormOpen(false)}
                className="rounded-xl border border-border bg-card px-3 py-2 text-foreground transition-colors hover:bg-accent"
                style={{ fontSize: '0.82rem' }}
              >
                Cancel
              </button>
              <button
                onClick={() => void handleSaveItem()}
                disabled={itemFormSaving}
                className="rounded-xl bg-teal-500 px-3 py-2 text-white transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-70"
                style={{ fontSize: '0.82rem', fontWeight: 500 }}
              >
                {itemFormSaving ? 'Saving…' : editingItem ? 'Save Changes' : 'Create Item'}
              </button>
            </div>
          </div>
        </div>
      )}

      {transactionFormOpen && transactionTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
                Log Transaction · {transactionTarget.name}
              </h2>
              <button
                onClick={() => setTransactionFormOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <MoreHorizontal size={16} />
              </button>
            </div>

            <div className="space-y-3 p-5">
              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Type
                </span>
                <select
                  value={transactionFormState.type}
                  disabled={transactionTypeLocked != null}
                  onChange={(event) =>
                    setTransactionFormState((previous) => ({
                      ...previous,
                      type: event.target.value as InventoryTransactionType,
                    }))
                  }
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground disabled:cursor-not-allowed disabled:opacity-70"
                  style={{ fontSize: '0.875rem' }}
                >
                  {(['purchase', 'reserve', 'consume', 'return', 'waste'] as const).map((type) => (
                    <option key={type} value={type}>
                      <TransactionTypeLabel type={type} />
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Quantity ({transactionTarget.unit})
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={transactionFormState.quantity}
                  onChange={(event) =>
                    setTransactionFormState((previous) => ({
                      ...previous,
                      quantity: event.target.value,
                    }))
                  }
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                />
              </label>

              <label className="space-y-1">
                <span className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                  Note (optional)
                </span>
                <input
                  value={transactionFormState.note}
                  onChange={(event) => setTransactionFormState((previous) => ({ ...previous, note: event.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-card px-3 text-foreground"
                  style={{ fontSize: '0.875rem' }}
                />
              </label>

              <div className="rounded-xl border border-border bg-muted/30 p-3 text-muted-foreground" style={{ fontSize: '0.75rem' }}>
                For consume and waste operations, reserved quantity is reduced first to keep stock states consistent.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
              <button
                onClick={() => setTransactionFormOpen(false)}
                className="rounded-xl border border-border bg-card px-3 py-2 text-foreground transition-colors hover:bg-accent"
                style={{ fontSize: '0.82rem' }}
              >
                Cancel
              </button>
              <button
                onClick={() => void handleSaveTransaction()}
                disabled={transactionSaving}
                className="rounded-xl bg-teal-500 px-3 py-2 text-white transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-70"
                style={{ fontSize: '0.82rem', fontWeight: 500 }}
              >
                {transactionSaving ? 'Saving…' : 'Record'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
