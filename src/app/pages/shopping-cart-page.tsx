import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Beaker,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FlaskConical,
  Hop,
  Minus,
  Package,
  Plus,
  ShoppingCart as CartIcon,
  Tag,
  Trash2,
  Wheat,
  X,
} from 'lucide-react'
import { jsPDF } from 'jspdf'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { type InventoryCategory } from '@/domain/inventory'
import {
  buildShoppingCartCsv,
  buildShoppingCartPurchasePlan,
  calculateShoppingCartTotal,
  groupShoppingCartItemsByCategory,
  CATEGORY_LABELS,
  type ShoppingCartItem,
} from '@/domain/shopping-cart'
import { type Recipe } from '@/domain/recipe'
import { useInventory } from '@/features/inventory/use-inventory'
import { useRecipes } from '@/features/recipes/use-recipes'
import { useShoppingCart } from '@/features/shopping-cart/use-shopping-cart'
import { logError } from '@/lib/logger'

interface CartNavigationState {
  addRecipeId?: string
  targetBatchSizeGallons?: number
  requestKey?: string
}

const categoryConfig: Record<
  InventoryCategory,
  {
    label: string
    icon: typeof Hop
    color: string
    bg: string
  }
> = {
  hop: {
    label: 'Hops',
    icon: Hop,
    color: 'text-emerald-600 dark:text-emerald-400',
    bg: 'bg-emerald-500/10',
  },
  malt: {
    label: 'Malts',
    icon: Wheat,
    color: 'text-amber-600 dark:text-amber-400',
    bg: 'bg-amber-500/10',
  },
  yeast: {
    label: 'Yeasts',
    icon: FlaskConical,
    color: 'text-sky-600 dark:text-sky-400',
    bg: 'bg-sky-500/10',
  },
  chem: {
    label: 'Chemicals',
    icon: Beaker,
    color: 'text-violet-600 dark:text-violet-400',
    bg: 'bg-violet-500/10',
  },
}

function formatQuantity(value: number): string {
  if (Number.isInteger(value)) {
    return String(value)
  }

  return value.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
}

function formatCurrency(value: number): string {
  return `$${value.toFixed(2)}`
}

function quantityStep(unit: string): number {
  const normalized = unit.trim().toLowerCase()

  if (normalized === 'g' || normalized === 'ml') {
    return 5
  }

  if (normalized === 'oz') {
    return 0.5
  }

  if (normalized === 'lb' || normalized === 'kg' || normalized === 'l') {
    return 0.25
  }

  return 1
}

function triggerFileDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')

  anchor.href = url
  anchor.download = fileName
  document.body.append(anchor)
  anchor.click()

  anchor.remove()
  URL.revokeObjectURL(url)
}

function buildShoppingCartPdf(items: ShoppingCartItem[], totalCost: number): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })

  doc.setFontSize(18)
  doc.text('BrewerOS Shopping Cart', 40, 44)

  doc.setFontSize(10)
  doc.setTextColor(100)
  doc.text(`Generated: ${new Date().toISOString().slice(0, 10)}`, 40, 62)

  let y = 88

  doc.setTextColor(30)
  doc.setFontSize(11)
  doc.text('Category', 40, y)
  doc.text('Ingredient', 130, y)
  doc.text('Buy', 320, y)
  doc.text('Unit Cost', 390, y)
  doc.text('Line Total', 470, y)

  y += 10
  doc.setDrawColor(220)
  doc.line(40, y, 555, y)
  y += 16

  for (const item of items) {
    if (y > 770) {
      doc.addPage()
      y = 44
    }

    const lineTotal = item.quantityToBuy * item.costPerUnit

    doc.setFontSize(10)
    doc.setTextColor(30)
    doc.text(CATEGORY_LABELS[item.category], 40, y)
    doc.text(item.ingredientName, 130, y)
    doc.text(`${formatQuantity(item.quantityToBuy)} ${item.unit}`, 320, y)
    doc.text(formatCurrency(item.costPerUnit), 390, y)
    doc.text(formatCurrency(lineTotal), 470, y)

    y += 14
  }

  y += 10
  if (y > 770) {
    doc.addPage()
    y = 44
  }

  doc.setDrawColor(220)
  doc.line(40, y, 555, y)
  y += 22

  doc.setFontSize(13)
  doc.setTextColor(15)
  doc.text(`Estimated Total: ${formatCurrency(totalCost)}`, 40, y)

  return doc
}

function CartItemRow({
  item,
  onUpdate,
  onRemove,
}: {
  item: ShoppingCartItem
  onUpdate: (id: string, nextQty: number) => void
  onRemove: (id: string) => void
}) {
  const cfg = categoryConfig[item.category]
  const Icon = cfg.icon

  const step = quantityStep(item.unit)
  const isMissing = item.quantityToBuy > 0
  const total = item.quantityToBuy * item.costPerUnit

  return (
    <div
      className={`flex items-start gap-3 rounded-xl border p-3.5 transition-colors ${
        isMissing ? 'border-border bg-card' : 'border-emerald-500/20 bg-emerald-500/5'
      }`}
    >
      <div className={`shrink-0 rounded-xl p-2 ${cfg.bg}`}>
        <Icon size={16} className={cfg.color} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 500 }}>
              {item.ingredientName}
            </div>
            <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
              On hand: {formatQuantity(item.onHandQuantity)} {item.unit} · Need: {formatQuantity(item.requiredQuantity)} {item.unit}
            </div>
            {item.sourceRecipeNames.length > 0 && (
              <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
                Recipes: {item.sourceRecipeNames.join(', ')}
              </div>
            )}
          </div>
          <div className="shrink-0 text-right">
            <div className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
              {formatCurrency(total)}
            </div>
            <div className="text-muted-foreground" style={{ fontSize: '0.68rem' }}>
              {formatCurrency(item.costPerUnit)}/{item.unit}
            </div>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-muted p-0.5">
              <button
                onClick={() => onUpdate(item.id, Math.max(0, item.quantityToBuy - step))}
                className="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-card"
              >
                <Minus size={12} className="text-foreground" />
              </button>
              <span className="w-20 text-center text-foreground" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                {formatQuantity(item.quantityToBuy)} {item.unit}
              </span>
              <button
                onClick={() => onUpdate(item.id, Math.min(item.requiredQuantity, item.quantityToBuy + step))}
                className="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-card"
              >
                <Plus size={12} className="text-foreground" />
              </button>
            </div>
            <span className="rounded-lg bg-muted px-2 py-1 text-muted-foreground" style={{ fontSize: '0.7rem' }}>
              {item.supplier ?? 'Unassigned Supplier'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {item.quantityToBuy === 0 ? (
              <span
                className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-500"
                style={{ fontSize: '0.65rem' }}
              >
                <CheckCircle2 size={10} /> In Stock
              </span>
            ) : (
              <span
                className="flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-amber-500"
                style={{ fontSize: '0.65rem' }}
              >
                <AlertTriangle size={10} /> Missing
              </span>
            )}
            <button
              onClick={() => onRemove(item.id)}
              className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-red-500"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function GroupedCategory({
  category,
  items,
  onUpdate,
  onRemove,
}: {
  category: InventoryCategory
  items: ShoppingCartItem[]
  onUpdate: (id: string, nextQty: number) => void
  onRemove: (id: string) => void
}) {
  const [collapsed, setCollapsed] = useState(false)

  const cfg = categoryConfig[category]
  const Icon = cfg.icon

  const subtotal = calculateShoppingCartTotal(items)
  const missingCount = items.filter((item) => item.quantityToBuy > 0).length

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <button
        onClick={() => setCollapsed((value) => !value)}
        className="flex w-full items-center justify-between p-4 transition-colors hover:bg-accent"
      >
        <div className="flex items-center gap-3">
          <div className={`rounded-xl p-2 ${cfg.bg}`}>
            <Icon size={16} className={cfg.color} />
          </div>
          <div className="text-left">
            <div className="text-foreground" style={{ fontSize: '0.9rem', fontWeight: 600 }}>
              {cfg.label}
            </div>
            <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
              {items.length} items {missingCount > 0 ? `· ${missingCount} to buy` : ''}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
            {formatCurrency(subtotal)}
          </span>
          <ChevronDown size={16} className={`text-muted-foreground transition-transform ${collapsed ? '' : 'rotate-180'}`} />
        </div>
      </button>

      {!collapsed && (
        <div className="space-y-2 px-4 pb-4">
          {items.map((item) => (
            <CartItemRow key={item.id} item={item} onUpdate={onUpdate} onRemove={onRemove} />
          ))}
        </div>
      )}
    </div>
  )
}

export function ShoppingCartPage() {
  const {
    items,
    isLoading,
    errorMessage,
    addRecipeToCart,
    updateItemQuantity,
    removeItem,
    removeItems,
    clearItems,
  } = useShoppingCart()
  const { items: inventoryItems, createTransaction } = useInventory()
  const { recipes, isLoading: isRecipesLoading } = useRecipes()

  const location = useLocation()
  const navigate = useNavigate()

  const [showExport, setShowExport] = useState(false)
  const [isConverting, setIsConverting] = useState(false)
  const [recipeActionId, setRecipeActionId] = useState<string | null>(null)

  const handledAutoRequest = useRef<string | null>(null)

  const navigationState = (location.state as CartNavigationState | null) ?? null

  const grouped = useMemo(() => groupShoppingCartItemsByCategory(items), [items])
  const totalCost = useMemo(() => calculateShoppingCartTotal(items), [items])

  const itemsToBuy = useMemo(() => items.filter((item) => item.quantityToBuy > 0), [items])

  const supplierTotals = useMemo(() => {
    const totals = new Map<string, { name: string; total: number; count: number }>()

    for (const item of itemsToBuy) {
      const supplierName = item.supplier ?? 'Unassigned Supplier'
      const current = totals.get(supplierName)
      const lineTotal = item.quantityToBuy * item.costPerUnit

      if (current) {
        totals.set(supplierName, {
          name: current.name,
          total: current.total + lineTotal,
          count: current.count + 1,
        })
      } else {
        totals.set(supplierName, {
          name: supplierName,
          total: lineTotal,
          count: 1,
        })
      }
    }

    return [...totals.values()].sort((a, b) => b.total - a.total)
  }, [itemsToBuy])

  const quickAddRecipes = useMemo(() => recipes.slice(0, 6), [recipes])

  const handleAddRecipe = useCallback(
    async (
      recipe: Recipe,
      options?: {
        targetBatchSizeGallons?: number
      },
    ) => {
      setRecipeActionId(recipe.id)

      try {
        const result = await addRecipeToCart(recipe, inventoryItems, options)

        if (result.skipped) {
          toast.info(`No missing items for ${recipe.name}.`)
          return
        }

        const touched = result.created + result.updated
        toast.success(`Added ${touched} cart line${touched === 1 ? '' : 's'} from ${recipe.name}.`)
      } catch (error) {
        logError(error, {
          feature: 'shopping-cart-add-recipe',
          details: { recipeId: recipe.id },
        })

        toast.error(error instanceof Error ? error.message : 'Failed to add recipe to cart.')
      } finally {
        setRecipeActionId(null)
      }
    },
    [addRecipeToCart, inventoryItems],
  )

  useEffect(() => {
    const requestKey = navigationState?.requestKey
    const addRecipeId = navigationState?.addRecipeId

    if (!requestKey || !addRecipeId) {
      return
    }

    if (handledAutoRequest.current === requestKey) {
      return
    }

    if (isRecipesLoading) {
      return
    }

    handledAutoRequest.current = requestKey

    const recipe = recipes.find((entry) => entry.id === addRecipeId)

    if (!recipe) {
      toast.error('Recipe was not found for cart action.')
      navigate('/cart', { replace: true, state: null })
      return
    }

    void handleAddRecipe(recipe, {
      targetBatchSizeGallons: navigationState?.targetBatchSizeGallons,
    }).finally(() => {
      navigate('/cart', { replace: true, state: null })
    })
  }, [handleAddRecipe, isRecipesLoading, navigate, navigationState?.addRecipeId, navigationState?.requestKey, navigationState?.targetBatchSizeGallons, recipes])

  const handleUpdateQty = async (id: string, quantity: number) => {
    try {
      await updateItemQuantity(id, quantity)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update quantity.')
    }
  }

  const handleRemove = async (id: string) => {
    try {
      await removeItem(id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to remove item.')
    }
  }

  const handleClearCart = async () => {
    if (items.length === 0) {
      return
    }

    const confirmed = window.confirm('Clear all items from shopping cart?')
    if (!confirmed) {
      return
    }

    try {
      await clearItems()
      toast.success('Shopping cart cleared.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to clear cart.')
    }
  }

  const handleExportCsv = () => {
    if (itemsToBuy.length === 0) {
      toast.info('No items to export.')
      return
    }

    const csv = buildShoppingCartCsv(itemsToBuy)
    const fileName = `breweros-cart-${new Date().toISOString().slice(0, 10)}.csv`

    triggerFileDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), fileName)
    toast.success('CSV export downloaded.')
  }

  const handleExportPdf = () => {
    if (itemsToBuy.length === 0) {
      toast.info('No items to export.')
      return
    }

    const doc = buildShoppingCartPdf(itemsToBuy, calculateShoppingCartTotal(itemsToBuy))
    const fileName = `breweros-cart-${new Date().toISOString().slice(0, 10)}.pdf`

    doc.save(fileName)
    toast.success('PDF export downloaded.')
  }

  const handleConvertToPurchases = async () => {
    const plan = buildShoppingCartPurchasePlan(items)

    if (plan.conversions.length === 0) {
      if (plan.skipped.length > 0) {
        toast.error('No convertible lines found. Link lines to inventory items and set quantity > 0.')
      } else {
        toast.info('Cart is empty.')
      }
      return
    }

    setIsConverting(true)

    const convertedIds: string[] = []
    const failedLines: string[] = []

    try {
      for (const conversion of plan.conversions) {
        try {
          await createTransaction(conversion.input)
          convertedIds.push(conversion.cartItemId)
        } catch (error) {
          logError(error, {
            feature: 'shopping-cart-convert-line',
            details: {
              cartItemId: conversion.cartItemId,
              inventoryItemId: conversion.input.itemId,
            },
          })
          failedLines.push(conversion.ingredientName)
        }
      }

      if (convertedIds.length > 0) {
        await removeItems(convertedIds)
      }

      if (convertedIds.length > 0) {
        toast.success(`Created ${convertedIds.length} purchase transaction${convertedIds.length === 1 ? '' : 's'}.`)
      }

      if (failedLines.length > 0) {
        toast.error(`Failed to convert ${failedLines.length} line${failedLines.length === 1 ? '' : 's'}: ${failedLines.join(', ')}`)
      }

      const skippedMissingInventory = plan.skipped.filter((entry) => entry.reason === 'missing-inventory-item').length
      if (skippedMissingInventory > 0) {
        toast.warning(`${skippedMissingInventory} line${skippedMissingInventory === 1 ? '' : 's'} skipped (no linked inventory item).`)
      }
    } finally {
      setIsConverting(false)
      setShowExport(false)
    }
  }

  return (
    <div className="mx-auto max-w-7xl p-4 lg:p-8">
      {showExport && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border p-5">
              <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
                Export Cart
              </h2>
              <button onClick={() => setShowExport(false)} className="rounded-lg p-2 transition-colors hover:bg-accent">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-3 p-5">
              {[
                {
                  icon: Download,
                  label: 'Download CSV',
                  desc: 'Spreadsheet format',
                  onClick: handleExportCsv,
                },
                {
                  icon: ExternalLink,
                  label: 'Download PDF',
                  desc: 'Printable shopping list',
                  onClick: handleExportPdf,
                },
                {
                  icon: Tag,
                  label: isConverting ? 'Converting…' : 'Convert to Purchases',
                  desc: 'Create inventory purchase transactions',
                  onClick: handleConvertToPurchases,
                  disabled: isConverting,
                },
              ].map(({ icon: Icon, label, desc, onClick, disabled }) => (
                <button
                  key={label}
                  onClick={onClick}
                  disabled={disabled}
                  className="flex w-full items-center gap-3 rounded-xl bg-muted/40 p-3.5 text-left transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <div className="rounded-lg bg-teal-500/10 p-2">
                    <Icon size={16} className="text-teal-500" />
                  </div>
                  <div>
                    <div className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 500 }}>
                      {label}
                    </div>
                    <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                      {desc}
                    </div>
                  </div>
                  <ChevronDown size={14} className="-rotate-90 text-muted-foreground" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-foreground" style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
            Shopping Cart
          </h1>
          <p className="text-muted-foreground" style={{ fontSize: '0.85rem' }}>
            {itemsToBuy.length} items to buy · {formatCurrency(totalCost)} est. total
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowExport(true)}
            className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-foreground transition-colors hover:bg-accent"
            style={{ fontSize: '0.85rem' }}
          >
            <Download size={16} />
            <span className="hidden sm:inline">Export</span>
          </button>
          <button
            onClick={handleConvertToPurchases}
            disabled={isConverting}
            className="flex items-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-70"
            style={{ fontSize: '0.85rem', fontWeight: 500 }}
          >
            <Plus size={16} />
            <span className="hidden sm:inline">Convert to Purchases</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-500/10 px-3 py-2 text-red-600" style={{ fontSize: '0.78rem' }}>
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {isLoading ? (
            <div className="rounded-2xl border border-border bg-card p-6 text-center text-muted-foreground">Loading shopping cart…</div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-12 text-center shadow-sm">
              <CartIcon size={40} className="mx-auto mb-3 text-muted-foreground opacity-30" />
              <div className="text-foreground" style={{ fontSize: '1rem', fontWeight: 500 }}>
                Cart is empty
              </div>
              <div className="text-muted-foreground" style={{ fontSize: '0.8rem' }}>
                Add items from recipe shortages.
              </div>
            </div>
          ) : (
            grouped.map((group) => (
              <GroupedCategory
                key={group.category}
                category={group.category}
                items={group.items}
                onUpdate={handleUpdateQty}
                onRemove={handleRemove}
              />
            ))
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h3 className="mb-4 text-foreground" style={{ fontSize: '0.95rem', fontWeight: 600 }}>
              Order Summary
            </h3>

            <div className="mb-4 space-y-2">
              {supplierTotals.length > 0 ? (
                supplierTotals.map(({ name, total, count }) => (
                  <div key={name} className="flex items-center justify-between rounded-xl bg-muted/30 p-3">
                    <div>
                      <div className="text-foreground" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
                        {name}
                      </div>
                      <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
                        {count} items
                      </div>
                    </div>
                    <div className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                      {formatCurrency(total)}
                    </div>
                  </div>
                ))
              ) : (
                <div className="rounded-xl bg-muted/30 p-3 text-muted-foreground" style={{ fontSize: '0.75rem' }}>
                  No items queued for purchase.
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-border pt-3">
              <div className="flex justify-between">
                <span className="text-muted-foreground" style={{ fontSize: '0.82rem' }}>
                  Subtotal
                </span>
                <span className="text-foreground" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                  {formatCurrency(totalCost)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground" style={{ fontSize: '0.82rem' }}>
                  Items in stock
                </span>
                <span className="text-emerald-500" style={{ fontSize: '0.875rem', fontWeight: 500 }}>
                  {items.filter((item) => item.quantityToBuy === 0).length} items
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground" style={{ fontSize: '0.82rem' }}>
                  Items to buy
                </span>
                <span className="text-amber-500" style={{ fontSize: '0.875rem', fontWeight: 500 }}>
                  {itemsToBuy.length} items
                </span>
              </div>
            </div>

            <div className="mt-4 border-t border-border pt-3">
              <div className="mb-3 flex justify-between">
                <span className="text-foreground" style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                  Total
                </span>
                <span className="text-teal-600 dark:text-teal-400" style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                  {formatCurrency(totalCost)}
                </span>
              </div>
              <button
                onClick={handleConvertToPurchases}
                disabled={isConverting}
                className="w-full rounded-xl bg-teal-500 py-2.5 text-white shadow-sm transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-70"
                style={{ fontSize: '0.875rem', fontWeight: 500 }}
              >
                {isConverting ? 'Converting…' : 'Convert to Purchase Transactions'}
              </button>
              <button
                onClick={handleClearCart}
                className="mt-2 w-full rounded-xl border border-border bg-card py-2.5 text-muted-foreground transition-colors hover:bg-accent"
                style={{ fontSize: '0.875rem' }}
              >
                Clear Cart
              </button>
            </div>
          </div>

          {itemsToBuy.length > 0 && (
            <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4">
              <div className="flex items-start gap-2">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-500" />
                <div>
                  <div className="text-amber-600 dark:text-amber-400" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
                    {itemsToBuy.length} items need purchasing
                  </div>
                  <div className="text-muted-foreground" style={{ fontSize: '0.72rem' }}>
                    These items are insufficient in inventory for planned recipes.
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h3 className="mb-3 text-foreground" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
              Add from Recipes
            </h3>
            <div className="space-y-2">
              {isRecipesLoading ? (
                <div className="rounded-xl bg-muted/40 p-3 text-muted-foreground" style={{ fontSize: '0.75rem' }}>
                  Loading recipes…
                </div>
              ) : quickAddRecipes.length > 0 ? (
                quickAddRecipes.map((recipe) => (
                  <button
                    key={recipe.id}
                    onClick={() => void handleAddRecipe(recipe)}
                    disabled={recipeActionId === recipe.id}
                    className="flex w-full items-center justify-between rounded-xl bg-muted/40 p-2.5 text-left transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="text-foreground" style={{ fontSize: '0.8rem' }}>
                      {recipe.name}
                    </span>
                    {recipeActionId === recipe.id ? (
                      <Package size={14} className="text-muted-foreground" />
                    ) : (
                      <Plus size={14} className="text-teal-500" />
                    )}
                  </button>
                ))
              ) : (
                <div className="rounded-xl bg-muted/40 p-3 text-muted-foreground" style={{ fontSize: '0.75rem' }}>
                  No recipes available yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
