import { useQuery } from '@tanstack/react-query'
import { AlertCircle, RefreshCw, RotateCcw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { DtrTable } from '@/components/attendance/DtrTable'
import { EmptyState } from '@/components/common/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { attendanceApi } from '@/lib/api/endpoints/attendance'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDate, getManilaTodayIso } from '@/lib/date/manila'

const MAX_RANGE_DAYS = 366

function computeInclusiveDays(from: string, to: string): number {
  const start = new Date(`${from}T00:00:00Z`)
  const end = new Date(`${to}T00:00:00Z`)
  return Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + deltaDays)
  return date.toISOString().slice(0, 10)
}

/* Read-only Intern Daily Time Record page with Manila date range filtering and period summary */
export function InternDtrPage() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const validationError = useMemo(() => {
    if (from && to && from > to) {
      return 'End date must be on or after the start date.'
    }
    if (from && to && computeInclusiveDays(from, to) > MAX_RANGE_DAYS) {
      return 'Date range cannot exceed 366 days.'
    }
    return null
  }, [from, to])

  const dtrQuery = useQuery({
    queryKey: ['intern', 'me', 'dtr', { from, to }],
    queryFn: () =>
      attendanceApi.getInternDtr({
        from: from || undefined,
        to: to || undefined,
      }),
    enabled: !validationError,
  })

  function applyThisMonth() {
    const today = getManilaTodayIso()
    setFrom(`${today.slice(0, 7)}-01`)
    setTo(today)
  }

  function applyLast30Days() {
    const today = getManilaTodayIso()
    setFrom(shiftIsoDate(today, -29))
    setTo(today)
  }

  function resetFilter() {
    setFrom('')
    setTo('')
  }

  const summary = dtrQuery.data?.summary
  const records = dtrQuery.data?.records ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Time Record"
        description="Review your daily time-in/time-out logs, credited hours, and attendance status."
      />

      {/* Filter Toolbar */}
      <section className="rounded-xl border border-border bg-card p-4 shadow-surface">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label
              htmlFor="dtr-from-date"
              className="block text-xs font-medium text-foreground"
            >
              From date
            </label>
            <input
              id="dtr-from-date"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className="h-9 cursor-pointer rounded-md border border-border bg-background px-2.5 text-xs tabular-nums text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="dtr-to-date"
              className="block text-xs font-medium text-foreground"
            >
              To date
            </label>
            <input
              id="dtr-to-date"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className="h-9 cursor-pointer rounded-md border border-border bg-background px-2.5 text-xs tabular-nums text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer disabled:cursor-not-allowed"
              onClick={applyThisMonth}
            >
              This Month
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer disabled:cursor-not-allowed"
              onClick={applyLast30Days}
            >
              Last 30 Days
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="cursor-pointer disabled:cursor-not-allowed"
              onClick={resetFilter}
              disabled={!from && !to}
            >
              <RotateCcw className="size-3.5" />
              Reset
            </Button>
          </div>
        </div>

        {validationError && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
          >
            {validationError}
          </p>
        )}
      </section>

      {/* Period Summary Strip */}
      {!validationError && summary && (
        <section className="rounded-xl border border-border bg-card p-4 shadow-surface">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-muted-foreground">
                Showing period
              </div>
              <div className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                {formatManilaDate(summary.from)} – {formatManilaDate(summary.to)}
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs text-muted-foreground">
                Total Credited Hours
              </div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {summary.total_credited_hours.toFixed(2)} hrs
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2 border-t border-border/70 pt-3 text-xs">
            <span className="rounded-md border border-emerald-200/80 bg-emerald-50 px-2.5 py-1 font-medium tabular-nums text-emerald-800">
              Present: {summary.counts.present}
            </span>
            <span className="rounded-md border border-amber-200/80 bg-amber-50 px-2.5 py-1 font-medium tabular-nums text-amber-800">
              Late: {summary.counts.late}
            </span>
            <span className="rounded-md border border-orange-200/80 bg-orange-50 px-2.5 py-1 font-medium tabular-nums text-orange-800">
              Incomplete: {summary.counts.incomplete}
            </span>
            <span className="rounded-md border border-rose-200/80 bg-rose-50 px-2.5 py-1 font-medium tabular-nums text-rose-800">
              Absent: {summary.counts.absent}
            </span>
            <span className="rounded-md border border-indigo-200/80 bg-indigo-50 px-2.5 py-1 font-medium tabular-nums text-indigo-800">
              Holiday: {summary.counts.holiday}
            </span>
          </div>
        </section>
      )}

      {/* DTR Table / Error State */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
        {!validationError && dtrQuery.isError ? (
          <EmptyState
            icon={AlertCircle}
            tone="error"
            title="Unable to load Daily Time Record"
            description={
              dtrQuery.error instanceof ApiError
                ? dtrQuery.error.message
                : 'Your attendance records could not be loaded right now.'
            }
            action={
              <Button
                variant="outline"
                size="sm"
                className="cursor-pointer disabled:cursor-not-allowed"
                onClick={() => void dtrQuery.refetch()}
              >
                <RefreshCw className="size-3.5" />
                Try again
              </Button>
            }
          />
        ) : (
          <DtrTable
            records={validationError ? [] : records}
            isLoading={!validationError && dtrQuery.isPending}
            emptyTitle={
              validationError
                ? 'Invalid date range selected'
                : 'No attendance records in this period'
            }
            emptyDescription={
              validationError
                ? validationError
                : 'Try expanding or resetting the date range filter to view your records.'
            }
            skeletonRows={6}
          />
        )}
      </section>
    </div>
  )
}
