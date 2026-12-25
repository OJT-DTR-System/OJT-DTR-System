import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  ChevronUp,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { EmptyState } from '@/components/common/EmptyState'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { PaginationMeta } from '@/types/api'

/* Slice a full client-side array and produce matching PaginationMeta for DataTable */
export function paginateItems<T>(
  items: T[],
  page: number,
  perPage: number,
): { items: T[]; meta: PaginationMeta } {
  const total = items.length
  const safePerPage = Math.max(1, perPage)
  const lastPage = Math.max(1, Math.ceil(total / safePerPage))
  const currentPage = Math.min(Math.max(1, page), lastPage)
  const startIndex = (currentPage - 1) * safePerPage
  const pagedItems = items.slice(startIndex, startIndex + safePerPage)

  return {
    items: pagedItems,
    meta: {
      current_page: currentPage,
      last_page: lastPage,
      per_page: safePerPage,
      total,
      from: total === 0 ? null : startIndex + 1,
      to: total === 0 ? null : startIndex + pagedItems.length,
    },
  }
}

export interface DataTableColumn<T> {
  key: string
  header: string
  headerTitle?: string
  className?: string
  headerClassName?: string
  align?: 'left' | 'center' | 'right'
  sortable?: boolean
  sortValue?: (row: T) => string | number | null | undefined
  render: (row: T) => ReactNode
}

export interface DataTableFilterOption {
  label: string
  value: string
}

export interface DataTableFilter {
  key: string
  label: string
  options: DataTableFilterOption[]
  selected: string[]
  onChange: (next: string[]) => void
  mode?: 'single' | 'multiple'
}

export type SortDirection = 'asc' | 'desc'

export interface DataTableSortState {
  key: string
  direction: SortDirection
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[]
  data: T[]
  rowKey: (row: T) => string | number
  rowClassName?: (row: T) => string | undefined
  tableClassName?: string
  isLoading?: boolean
  error?: string | null
  onRetry?: () => void
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: ReactNode
  pagination?: PaginationMeta
  onPageChange?: (page: number) => void
  perPage?: number
  onPerPageChange?: (perPage: number) => void
  perPageOptions?: number[]
  sortState?: DataTableSortState | null
  onSortChange?: (next: DataTableSortState | null) => void
  manualSort?: boolean
  onRowClick?: (row: T) => void
  skeletonRows?: number
  density?: 'default' | 'compact'
  fillHeight?: boolean
  searchValue?: string
  onSearchChange?: (value: string) => void
  searchPlaceholder?: string
  filters?: DataTableFilter[]
  onResetFilters?: () => void
  toolbarActions?: ReactNode
  selectable?: boolean
  selectedKeys?: (string | number)[]
  onSelectionChange?: (keys: (string | number)[]) => void
}

/* Accessible single- or multi-select filter chip backed by shadcn DropdownMenu */
function FilterDropdown({ filter }: { filter: DataTableFilter }) {
  const mode = filter.mode ?? 'multiple'
  const selectedCount = filter.selected.length
  const singleSelectedLabel =
    mode === 'single' && selectedCount === 1
      ? filter.options.find((opt) => opt.value === filter.selected[0])?.label
      : undefined

  function toggleValue(value: string) {
    const exists = filter.selected.includes(value)
    if (mode === 'single') {
      filter.onChange(exists ? [] : [value])
      return
    }
    filter.onChange(
      exists ? filter.selected.filter((item) => item !== value) : [...filter.selected, value],
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          selectedCount > 0
            ? 'border-primary/40 bg-primary/5 text-foreground'
            : 'border-border/80 bg-background text-foreground/85 hover:bg-muted/50',
        )}
      >
        <span>{filter.label}</span>
        {singleSelectedLabel ? (
          <span className="rounded bg-primary/12 px-1.5 py-0.5 text-[11px] font-semibold text-primary">
            {singleSelectedLabel}
          </span>
        ) : (
          selectedCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded bg-primary/12 px-1 text-[11px] font-semibold tabular-nums text-primary">
              {selectedCount}
            </span>
          )
        )}
        <ChevronDown
          aria-hidden="true"
          className="size-3.5 text-muted-foreground transition-transform duration-150 in-data-popup-open:rotate-180"
        />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-48">
        <div className="max-h-56 space-y-0.5 overflow-y-auto">
          {filter.options.map((option) => {
            const checked = filter.selected.includes(option.value)
            return (
              <DropdownMenuItem
                key={option.value}
                closeOnClick={mode === 'single'}
                onClick={() => toggleValue(option.value)}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex size-3.5 shrink-0 items-center justify-center border transition-colors',
                    mode === 'single' ? 'rounded-full' : 'rounded-[4px]',
                    checked
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-input bg-background',
                  )}
                >
                  {checked && <Check className="size-2.5 stroke-[3]" />}
                </span>
                <span className="truncate">{option.label}</span>
              </DropdownMenuItem>
            )
          })}
        </div>

        {selectedCount > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => filter.onChange([])}
              className="text-muted-foreground"
            >
              Clear selection
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  rowClassName,
  tableClassName,
  isLoading = false,
  error = null,
  onRetry,
  emptyTitle = 'No records found',
  emptyDescription,
  emptyAction,
  pagination,
  onPageChange,
  perPage,
  onPerPageChange,
  perPageOptions = [5, 10, 25, 50, 100],
  sortState: controlledSortState,
  onSortChange,
  manualSort = false,
  onRowClick,
  skeletonRows = 5,
  density = 'default',
  fillHeight = false,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search...',
  filters,
  onResetFilters,
  toolbarActions,
  selectable = false,
  selectedKeys = [],
  onSelectionChange,
}: DataTableProps<T>) {
  const [internalSortState, setInternalSortState] = useState<DataTableSortState | null>(null)
  const sortState = controlledSortState !== undefined ? controlledSortState : internalSortState

  /* Toggle ascending, descending, and cleared sort order on sortable columns */
  function handleSort(columnKey: string) {
    const next: DataTableSortState | null =
      !sortState || sortState.key !== columnKey
        ? { key: columnKey, direction: 'asc' }
        : sortState.direction === 'asc'
          ? { key: columnKey, direction: 'desc' }
          : null

    if (onSortChange) {
      onSortChange(next)
    }
    if (controlledSortState === undefined) {
      setInternalSortState(next)
    }
  }

  /* Sort rows client-side when a sortable column is active and not server-sorted */
  const displayRows = useMemo(() => {
    if (manualSort || !sortState) return data
    const activeColumn = columns.find((col) => col.key === sortState.key)
    if (!activeColumn?.sortValue) return data

    const getVal = activeColumn.sortValue
    const factor = sortState.direction === 'asc' ? 1 : -1

    return [...data].sort((a, b) => {
      const valA = getVal(a)
      const valB = getVal(b)

      if (valA == null && valB == null) return 0
      if (valA == null) return 1
      if (valB == null) return -1

      if (typeof valA === 'number' && typeof valB === 'number') {
        return (valA - valB) * factor
      }

      return String(valA).localeCompare(String(valB), undefined, { numeric: true }) * factor
    })
  }, [columns, data, manualSort, sortState])

  /* Row selection helpers for optional multi-select checkboxes */
  const allVisibleKeys = useMemo(() => displayRows.map((row) => rowKey(row)), [displayRows, rowKey])
  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys])
  const allSelected =
    selectable && allVisibleKeys.length > 0 && allVisibleKeys.every((key) => selectedSet.has(key))

  function toggleAllRows() {
    if (!onSelectionChange) return
    onSelectionChange(allSelected ? [] : allVisibleKeys)
  }

  function toggleSingleRow(key: string | number) {
    if (!onSelectionChange) return
    onSelectionChange(
      selectedSet.has(key)
        ? selectedKeys.filter((item) => item !== key)
        : [...selectedKeys, key],
    )
  }

  /* Toolbar visibility and active filter state */
  const hasSelection = selectable && selectedKeys.length > 0
  const hasToolbar =
    onSearchChange !== undefined ||
    (filters !== undefined && filters.length > 0) ||
    toolbarActions !== undefined ||
    hasSelection

  const hasActiveFilters =
    Boolean(searchValue?.trim()) ||
    Boolean(filters?.some((filter) => filter.selected.length > 0))

  const cellPad = density === 'compact' ? 'px-3.5 py-2.5' : 'px-4 py-3.5'
  const headPad = density === 'compact' ? 'px-3.5 py-2.5' : 'px-4 py-3'

  if (error) {
    return (
      <EmptyState
        icon={AlertCircle}
        tone="error"
        title="Unable to load records"
        description={error}
        className={cn(fillHeight && 'flex-1')}
        action={
          onRetry ? (
            <Button variant="outline" size="sm" onClick={onRetry} className="cursor-pointer">
              <RefreshCw className="size-3.5" />
              Try again
            </Button>
          ) : undefined
        }
      />
    )
  }

  return (
    <div className={cn('flex flex-col', fillHeight && 'min-h-0 flex-1')}>
      {/* Optional search, filter chips, reset button, and right-side actions toolbar */}
      {hasToolbar && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-border/60 bg-card px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {onSearchChange && (
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="search"
                  value={searchValue ?? ''}
                  onChange={(event) => onSearchChange(event.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="h-8 w-44 rounded-lg border border-border/80 bg-background pr-7 pl-8 text-xs text-foreground placeholder:text-muted-foreground transition-colors focus:border-primary/60 focus:outline-none focus:ring-2 focus:ring-primary/15 sm:w-52"
                />
                {searchValue && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => onSearchChange('')}
                    className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            )}

            {filters?.map((filter) => (
              <FilterDropdown key={filter.key} filter={filter} />
            ))}

            {hasActiveFilters && onResetFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="h-8 cursor-pointer rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Reset filters
              </button>
            )}

            {hasSelection && (
              <div className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/5 px-2.5 text-xs font-medium text-primary">
                <span className="tabular-nums">{selectedKeys.length} selected</span>
                {onSelectionChange && (
                  <button
                    type="button"
                    onClick={() => onSelectionChange([])}
                    className="cursor-pointer rounded px-1 py-0.5 text-xs text-primary/80 transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
          </div>

          {toolbarActions && <div className="flex items-center gap-2">{toolbarActions}</div>}
        </div>
      )}

      {/* Empty state when data finishes loading with zero rows */}
      {!isLoading && displayRows.length === 0 ? (
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
          action={emptyAction}
          className={cn(fillHeight && 'flex-1')}
        />
      ) : (
        <div className={cn('overflow-x-auto', fillHeight && 'min-h-0 flex-1 overflow-y-auto')}>
          <table className={cn('w-full border-collapse text-left text-[13px]', tableClassName)}>
            {/* Clean title-case header row with optional sort controls */}
            <thead className={cn(fillHeight && 'sticky top-0 z-10 bg-card')}>
              <tr
                className={cn(
                  'border-b border-border/70 bg-muted/25',
                  fillHeight && 'shadow-[inset_0_-1px_0_var(--border)]',
                )}
              >
                {selectable && (
                  <th scope="col" className={cn('w-10', headPad)}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={allSelected}
                      aria-label="Select all rows"
                      onClick={toggleAllRows}
                      className="flex size-6 cursor-pointer items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex size-4 items-center justify-center rounded-[4px] border transition-colors',
                          allSelected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-input bg-background hover:border-primary/60',
                        )}
                      >
                        {allSelected && <Check className="size-2.5 stroke-[3]" />}
                      </span>
                    </button>
                  </th>
                )}

                {columns.map((col) => {
                  const isSorted = sortState?.key === col.key
                  const canSort = Boolean(col.sortable && (col.sortValue || manualSort))
                  const alignClass =
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'

                  return (
                    <th
                      key={col.key}
                      scope="col"
                      title={col.headerTitle}
                      aria-sort={
                        isSorted
                          ? sortState.direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                      className={cn(
                        'text-xs font-medium whitespace-nowrap text-muted-foreground',
                        headPad,
                        alignClass,
                        col.headerClassName,
                      )}
                    >
                      {canSort ? (
                        <button
                          type="button"
                          onClick={() => handleSort(col.key)}
                          className={cn(
                            'inline-flex cursor-pointer items-center gap-1 rounded py-0.5 font-medium transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isSorted && 'text-foreground',
                            col.align === 'right' && 'flex-row-reverse',
                          )}
                        >
                          <span>{col.header}</span>
                          {isSorted ? (
                            sortState.direction === 'asc' ? (
                              <ChevronUp className="size-3 text-primary" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="size-3 text-primary" aria-hidden="true" />
                            )
                          ) : (
                            <ChevronsUpDown
                              className="size-3 text-muted-foreground/60"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      ) : (
                        col.header
                      )}
                    </th>
                  )
                })}
              </tr>
            </thead>

            {/* Loading skeletons or interactive data rows */}
            <tbody className="divide-y divide-border/60 bg-card">
              {isLoading
                ? Array.from({ length: skeletonRows }).map((_, rowIdx) => (
                    <tr key={`skeleton-${rowIdx}`}>
                      {selectable && (
                        <td className={cellPad}>
                          <Skeleton className="size-4 rounded-[4px]" />
                        </td>
                      )}
                      {columns.map((col) => (
                        <td key={col.key} className={cellPad}>
                          <Skeleton className="h-3.5 w-3/4 rounded" />
                        </td>
                      ))}
                    </tr>
                  ))
                : displayRows.map((row) => {
                    const key = rowKey(row)
                    const isSelected = selectable && selectedSet.has(key)

                    return (
                      <tr
                        key={key}
                        onClick={onRowClick ? () => onRowClick(row) : undefined}
                        className={cn(
                          'group/row transition-colors hover:bg-muted/35',
                          isSelected && 'bg-primary/[0.04]',
                          onRowClick && 'cursor-pointer',
                          rowClassName?.(row),
                        )}
                      >
                        {selectable && (
                          <td
                            className={cellPad}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={isSelected}
                              aria-label={`Select row ${key}`}
                              onClick={() => toggleSingleRow(key)}
                              className="flex size-6 cursor-pointer items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'flex size-4 items-center justify-center rounded-[4px] border transition-colors',
                                  isSelected
                                    ? 'border-primary bg-primary text-primary-foreground'
                                    : 'border-input bg-background hover:border-primary/60',
                                )}
                              >
                                {isSelected && <Check className="size-2.5 stroke-[3]" />}
                              </span>
                            </button>
                          </td>
                        )}

                        {columns.map((col) => (
                          <td
                            key={col.key}
                            className={cn(
                              'align-middle text-foreground',
                              cellPad,
                              col.align === 'right' && 'text-right',
                              col.align === 'center' && 'text-center',
                              col.className,
                            )}
                          >
                            {col.render(row)}
                          </td>
                        ))}
                      </tr>
                    )
                  })}
            </tbody>
          </table>
        </div>
      )}

      {/* Optional pagination footer */}
      {pagination && !isLoading && pagination.total > 0 && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/20 px-3.5 py-1.5 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <p className="tabular-nums">
              Showing <span className="font-medium text-foreground">{pagination.from ?? 0}</span>–
              <span className="font-medium text-foreground">{pagination.to ?? 0}</span> of{' '}
              <span className="font-medium text-foreground">{pagination.total}</span>
            </p>
            {onPerPageChange && (
              <label className="inline-flex items-center gap-1.5 text-xs">
                <span>Show entries:</span>
                <select
                  aria-label="Show entries"
                  value={perPage ?? pagination.per_page}
                  onChange={(e) => onPerPageChange(Number(e.target.value))}
                  className="h-6 cursor-pointer rounded-md border border-border bg-card px-1.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {perPageOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {pagination.last_page > 1 && onPageChange && (
            <nav aria-label="Pagination" className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="xs"
                disabled={pagination.current_page <= 1}
                onClick={() => onPageChange(pagination.current_page - 1)}
                className="cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="size-3.5" />
                Prev
              </Button>
              <span className="px-1.5 text-xs tabular-nums text-foreground">
                {pagination.current_page} / {pagination.last_page}
              </span>
              <Button
                variant="outline"
                size="xs"
                disabled={pagination.current_page >= pagination.last_page}
                onClick={() => onPageChange(pagination.current_page + 1)}
                className="cursor-pointer disabled:cursor-not-allowed"
              >
                Next
                <ChevronRight className="size-3.5" />
              </Button>
            </nav>
          )}
        </div>
      )}
    </div>
  )
}
