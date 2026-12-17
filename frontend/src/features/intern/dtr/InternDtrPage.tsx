import { useQuery } from '@tanstack/react-query'
import { AlertCircle, Printer, RefreshCw, RotateCcw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { DtrTable } from '@/components/attendance/DtrTable'
import { EmptyState } from '@/components/common/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { attendanceApi } from '@/lib/api/endpoints/attendance'
import { ApiError } from '@/lib/api/errors'
import {
  formatDurationMinutes,
  formatManilaDate,
  getManilaTodayIso,
} from '@/lib/date/manila'
import { cn } from '@/lib/utils'

const MAX_RANGE_DAYS = 366

const SUMMARY_BREAKDOWN_ITEMS = [
  { key: 'present', label: 'Present', dotToken: 'bg-[var(--status-success)]' },
  { key: 'late', label: 'Late', dotToken: 'bg-[var(--status-warning)]' },
  { key: 'undertime', label: 'Undertime', dotToken: 'bg-orange-500' },
  { key: 'half_day', label: 'Half Day', dotToken: 'bg-[var(--status-info)]' },
  {
    key: 'incomplete',
    label: 'Incomplete',
    dotToken: 'bg-[var(--status-warning)]',
  },
  { key: 'absent', label: 'Absent', dotToken: 'bg-[var(--status-danger)]' },
  { key: 'holiday', label: 'Holiday', dotToken: 'bg-[var(--status-holiday)]' },
] as const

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

function formatMonthLabel(yearMonth: string): string {
  const [year, month] = yearMonth.split('-').map(Number)
  if (!year || !month) return yearMonth
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)))
}

/* Read-only Intern Daily Time Record page with Manila date range filtering and period summary */
export function InternDtrPage() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [isPrinting, setIsPrinting] = useState(false)
  const [printError, setPrintError] = useState<string | null>(null)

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
  const totalCreditedDuration = summary
    ? formatDurationMinutes(summary.total_credited_minutes)
    : null

  /* Derive active preset and printable month from either explicit filter or server default period */
  const todayIso = getManilaTodayIso()
  const effectiveFrom = from || summary?.from || ''
  const effectiveTo = to || summary?.to || ''
  const isThisMonthActive =
    Boolean(effectiveFrom && effectiveTo) &&
    effectiveFrom === `${todayIso.slice(0, 7)}-01` &&
    effectiveTo === todayIso
  const isLast30DaysActive =
    Boolean(effectiveFrom && effectiveTo) &&
    effectiveFrom === shiftIsoDate(todayIso, -29) &&
    effectiveTo === todayIso
  const targetPrintMonth = (from || to || summary?.from || todayIso).slice(0, 7)
  const targetPrintMonthLabel = formatMonthLabel(targetPrintMonth)

  /* Fetch server-rendered OJT-DTR Blade template and open print preview in the same tab via hidden iframe */
  async function handlePrintDtr() {
    setPrintError(null)
    setIsPrinting(true)

    try {
      const html = await attendanceApi.getInternDtrPrintHtml(targetPrintMonth)

      document.getElementById('dtr-print-frame')?.remove()

      const iframe = document.createElement('iframe')
      iframe.id = 'dtr-print-frame'
      iframe.setAttribute('aria-hidden', 'true')
      iframe.style.position = 'fixed'
      iframe.style.right = '0'
      iframe.style.bottom = '0'
      iframe.style.width = '0'
      iframe.style.height = '0'
      iframe.style.border = '0'
      iframe.style.visibility = 'hidden'
      document.body.appendChild(iframe)

      const frameWindow = iframe.contentWindow
      const frameDoc = iframe.contentDocument ?? frameWindow?.document
      if (!frameWindow || !frameDoc) {
        iframe.remove()
        setPrintError('Unable to open print preview in this browser.')
        return
      }

      frameDoc.open()
      frameDoc.write(html)
      frameDoc.close()

      // Attach afterprint cleanup after document.open/close so the listener is not wiped on reset.
      const cleanup = () => {
        iframe.remove()
      }
      frameWindow.addEventListener('afterprint', cleanup, { once: true })

      frameWindow.focus()
      frameWindow.print()
    } catch (error) {
      setPrintError(
        error instanceof ApiError
          ? error.message
          : 'Unable to load printable DTR right now.',
      )
    } finally {
      setIsPrinting(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Daily Time Record"
        description="Review your daily time-in/time-out logs, credited hours, and attendance status."
        actions={
          <Button
            type="button"
            className="h-11 cursor-pointer px-3.5 disabled:cursor-not-allowed sm:h-9"
            disabled={isPrinting || Boolean(validationError)}
            title={`Print official DTR for ${targetPrintMonthLabel}`}
            onClick={() => void handlePrintDtr()}
          >
            <Printer className="size-4" aria-hidden="true" />
            {isPrinting ? 'Preparing DTR...' : 'Print DTR'}
          </Button>
        }
      />

      {printError && (
        <p
          role="alert"
          className="rounded-lg border border-[color-mix(in_srgb,var(--status-danger)_28%,transparent)] bg-[color-mix(in_srgb,var(--status-danger)_8%,white)] px-3.5 py-2.5 text-xs font-medium text-[color-mix(in_srgb,var(--status-danger)_82%,var(--dswd-navy))]"
        >
          {printError}
        </p>
      )}

      {/* Unified flat Civic Ledger surface: filters, period summary, and attendance table */}
      <section
        aria-labelledby="dtr-ledger-heading"
        className="overflow-hidden rounded-xl border border-border bg-card"
      >
        <h2 id="dtr-ledger-heading" className="sr-only">
          Attendance Period and Records
        </h2>

        {/* Filter toolbar */}
        <div className="border-b border-border/80 px-4 py-4 sm:px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-end">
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
                  aria-invalid={Boolean(validationError)}
                  aria-describedby={validationError ? 'dtr-range-error' : undefined}
                  onChange={(event) => setFrom(event.target.value)}
                  className={cn(
                    'h-11 w-full cursor-pointer rounded-md border bg-card px-2.5 text-xs tabular-nums text-foreground transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:h-9 sm:w-auto',
                    validationError
                      ? 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25'
                      : 'border-border hover:border-foreground/30',
                  )}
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
                  aria-invalid={Boolean(validationError)}
                  aria-describedby={validationError ? 'dtr-range-error' : undefined}
                  onChange={(event) => setTo(event.target.value)}
                  className={cn(
                    'h-11 w-full cursor-pointer rounded-md border bg-card px-2.5 text-xs tabular-nums text-foreground transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:h-9 sm:w-auto',
                    validationError
                      ? 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25'
                      : 'border-border hover:border-foreground/30',
                  )}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                aria-pressed={isThisMonthActive}
                className={cn(
                  'h-11 cursor-pointer px-3 text-xs disabled:cursor-not-allowed sm:h-9',
                  isThisMonthActive &&
                    'border-primary/35 bg-accent text-accent-foreground hover:bg-accent/90 hover:text-accent-foreground',
                )}
                onClick={applyThisMonth}
              >
                This Month
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-pressed={isLast30DaysActive}
                className={cn(
                  'h-11 cursor-pointer px-3 text-xs disabled:cursor-not-allowed sm:h-9',
                  isLast30DaysActive &&
                    'border-primary/35 bg-accent text-accent-foreground hover:bg-accent/90 hover:text-accent-foreground',
                )}
                onClick={applyLast30Days}
              >
                Last 30 Days
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-11 cursor-pointer px-2.5 text-xs text-muted-foreground hover:text-foreground disabled:cursor-not-allowed sm:h-9"
                onClick={resetFilter}
                disabled={!from && !to}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Reset
              </Button>
            </div>
          </div>

          {validationError && (
            <p
              id="dtr-range-error"
              role="alert"
              className="mt-3 rounded-lg border border-[color-mix(in_srgb,var(--status-danger)_28%,transparent)] bg-[color-mix(in_srgb,var(--status-danger)_8%,white)] px-3 py-2 text-xs font-medium text-[color-mix(in_srgb,var(--status-danger)_82%,var(--dswd-navy))]"
            >
              {validationError}
            </p>
          )}
        </div>

        {/* Integrated period summary strip */}
        {!validationError && summary && (
          <div className="border-b border-border/80 bg-muted/25 px-4 py-3.5 sm:px-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">
                  Showing period
                </div>
                <div className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                  {formatManilaDate(summary.from)} –{' '}
                  {formatManilaDate(summary.to)}
                </div>
              </div>

              <div className="sm:text-right">
                <div className="text-xs text-muted-foreground">
                  Total Credited Hours
                </div>
                <div
                  aria-label={totalCreditedDuration?.accessible}
                  className="mt-0.5 text-lg font-bold tabular-nums text-foreground"
                >
                  {totalCreditedDuration?.short}
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border/60 pt-2.5 text-xs">
              {SUMMARY_BREAKDOWN_ITEMS.map(({ key, label, dotToken }) => {
                const count = summary.counts[key] ?? 0
                const isNonZero = count > 0
                return (
                  <span
                    key={key}
                    className={cn(
                      'inline-flex items-center gap-1.5 tabular-nums',
                      isNonZero
                        ? 'font-semibold text-foreground'
                        : 'font-normal text-muted-foreground',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'size-1.5 shrink-0 rounded-full',
                        isNonZero ? dotToken : 'bg-border',
                      )}
                    />
                    {label}: {count}
                  </span>
                )
              })}
            </div>
          </div>
        )}

        {/* DTR table or error fallback */}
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
                className="h-9 cursor-pointer disabled:cursor-not-allowed"
                onClick={() => void dtrQuery.refetch()}
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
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
