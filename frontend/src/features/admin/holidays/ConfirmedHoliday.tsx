import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  Power,
  Trash2,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { DataTable, paginateItems, type DataTableColumn } from '@/components/common/DataTable'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { HOLIDAY_TYPE_BADGE } from '@/features/admin/holidays/holidayBadges'
import { formatManilaDate } from '@/lib/date/manila'
import type { Holiday, HolidayType } from '@/types/holiday'

interface ConfirmedHolidayProps {
  holidays: Holiday[]
  selectedYear: number
  typeFilter: HolidayType | ''
  isLoading: boolean
  isToggling?: boolean
  onYearChange: (year: number) => void
  onTypeFilterChange: (type: HolidayType | '') => void
  onToggleActive: (holiday: Holiday) => void
  onEditHoliday: (holiday: Holiday) => void
  onDeleteHoliday: (holiday: Holiday) => void
}

/* Viewport-bounded confirmed holidays DataTable with year switcher, type filter, inner scroll, and pagination */
export function ConfirmedHoliday({
  holidays,
  selectedYear,
  typeFilter,
  isLoading,
  isToggling = false,
  onYearChange,
  onTypeFilterChange,
  onToggleActive,
  onEditHoliday,
  onDeleteHoliday,
}: ConfirmedHolidayProps) {
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)

  const pagedHolidays = useMemo(
    () => paginateItems(holidays, page, perPage),
    [holidays, page, perPage],
  )

  const columns = useMemo<DataTableColumn<Holiday>[]>(
    () => [
      {
        key: 'holiday_date',
        header: 'Date',
        sortable: true,
        sortValue: (holiday) => holiday.holiday_date,
        className: 'whitespace-nowrap text-xs font-medium tabular-nums text-foreground',
        render: (holiday) => formatManilaDate(holiday.holiday_date),
      },
      {
        key: 'name',
        header: 'Holiday',
        sortable: true,
        sortValue: (holiday) => holiday.name,
        render: (holiday) => {
          const typeBadge = HOLIDAY_TYPE_BADGE[holiday.type]
          const isActive = holiday.is_active ?? true
          return (
            <div>
              <div
                className={`text-[13px] font-medium text-foreground ${isActive ? '' : 'line-through'}`}
              >
                {holiday.name}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <Badge className={typeBadge.className}>{typeBadge.label}</Badge>
                {!isActive && (
                  <Badge className="bg-slate-200 text-slate-700 hover:bg-slate-200">
                    Disabled
                  </Badge>
                )}
                {holiday.notes && (
                  <span className="text-xs text-muted-foreground">{holiday.notes}</span>
                )}
              </div>
            </div>
          )
        },
      },
      {
        key: 'rules',
        header: 'Rules',
        className: 'whitespace-nowrap text-xs text-foreground/80',
        render: (holiday) => {
          const isActive = holiday.is_active ?? true
          if (!isActive) {
            return <span className="text-muted-foreground">Inactive · Regular working day</span>
          }
          return (
            <>
              <div>
                Attendance:{' '}
                <span className="font-medium">
                  {holiday.attendance_required ? 'Required' : 'Exempt'}
                </span>
              </div>
              <div>
                OJT Hours:{' '}
                <span className="font-medium">
                  {holiday.counts_toward_hours ? 'Credited' : 'Excluded'}
                </span>
              </div>
            </>
          )
        },
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        className: 'whitespace-nowrap',
        render: (holiday) => {
          const isActive = holiday.is_active ?? true
          return (
            <div className="inline-flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isToggling}
                aria-label={`${isActive ? 'Disable' : 'Enable'} ${holiday.name}`}
                title={isActive ? 'Disable holiday' : 'Re-enable holiday'}
                onClick={() => onToggleActive(holiday)}
                className={`h-7 cursor-pointer px-2 text-xs disabled:cursor-not-allowed ${
                  isActive
                    ? 'text-slate-600 hover:text-amber-700'
                    : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                <Power className="mr-1 h-3 w-3" />
                {isActive ? 'Disable' : 'Enable'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={`Edit ${holiday.name}`}
                onClick={() => onEditHoliday(holiday)}
                className="h-7 w-7 cursor-pointer p-0"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={`Remove ${holiday.name}`}
                onClick={() => onDeleteHoliday(holiday)}
                className="h-7 w-7 cursor-pointer p-0 text-destructive hover:bg-red-50 hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          )
        },
      },
    ],
    [isToggling, onDeleteHoliday, onEditHoliday, onToggleActive],
  )

  return (
    <section className="flex min-h-[260px] flex-1 flex-col overflow-hidden rounded-xl border border-border/80 bg-card">
      {/* Header and year/type filter bar */}
      <div className="flex shrink-0 flex-col gap-2 border-b border-border/60 bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Confirmed Holidays ({selectedYear})
          </h2>
          <p className="text-xs text-muted-foreground">
            Applied to all interns&apos; attendance calendar and OJT hour totals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-border/80 bg-background">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Previous year"
              onClick={() => {
                onYearChange(selectedYear - 1)
                setPage(1)
              }}
              className="h-7 w-7 cursor-pointer rounded-r-none p-0 text-muted-foreground hover:text-foreground"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="px-2 text-xs font-semibold tabular-nums text-foreground">
              {selectedYear}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Next year"
              onClick={() => {
                onYearChange(selectedYear + 1)
                setPage(1)
              }}
              className="h-7 w-7 cursor-pointer rounded-l-none p-0 text-muted-foreground hover:text-foreground"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
          <select
            aria-label="Filter by holiday type"
            value={typeFilter}
            onChange={(e) => {
              onTypeFilterChange(e.target.value as HolidayType | '')
              setPage(1)
            }}
            className="h-7 cursor-pointer rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground focus:border-primary focus:outline-none"
          >
            <option value="">All types</option>
            <option value="regular">Regular Holiday</option>
            <option value="special_non_working">Special Non-Working</option>
            <option value="special_working">Special Working</option>
            <option value="local">Local Holiday</option>
            <option value="office_suspension">Office Suspension</option>
          </select>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={pagedHolidays.items}
        rowKey={(holiday) => holiday.id}
        rowClassName={(holiday) =>
          (holiday.is_active ?? true) ? undefined : 'bg-muted/30 opacity-75'
        }
        density="compact"
        fillHeight
        isLoading={isLoading}
        pagination={pagedHolidays.meta}
        onPageChange={setPage}
        perPage={perPage}
        onPerPageChange={(nextPerPage) => {
          setPerPage(nextPerPage)
          setPage(1)
        }}
        skeletonRows={8}
        emptyTitle={`No confirmed holidays for ${selectedYear}`}
        emptyDescription="Confirm pending candidates or add a holiday manually."
      />
    </section>
  )
}
