import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FileEdit,
  IdCard,
  RefreshCw,
  RotateCcw,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAuth } from '@/app/providers/AuthProvider'
import { DtrTable, type DtrSortKey } from '@/components/attendance/DtrTable'
import { buildPageNumbers, paginateItems } from '@/components/common/DataTable'
import { EmptyState } from '@/components/common/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import {
  type CorrectionRequestPrefill,
  SubmitCorrectionRequestDialog,
} from '@/features/intern/dtr/SubmitCorrectionRequestDialog'
import { attendanceApi } from '@/lib/api/endpoints/attendance'
import { ApiError } from '@/lib/api/errors'
import {
  formatDurationMinutes,
  formatManilaDate,
  getManilaTodayIso,
} from '@/lib/date/manila'
import { cn } from '@/lib/utils'
import type { AttendanceSessionType, CorrectionRequestStatus } from '@/types/attendance'

const CORRECTION_SESSION_LABELS: Record<AttendanceSessionType, string> = {
  morning_in: 'Morning Time-In',
  morning_out: 'Morning Time-Out',
  afternoon_in: 'Afternoon Time-In',
  afternoon_out: 'Afternoon Time-Out',
}

const CORRECTION_STATUS_BADGE: Record<CorrectionRequestStatus, { label: string; className: string }> = {
  pending: {
    label: 'Pending – For In-Person Verification',
    className: 'bg-amber-100 text-amber-800 hover:bg-amber-100',
  },
  approved: {
    label: 'Approved – DTR Updated',
    className: 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100',
  },
  rejected: { label: 'Rejected', className: 'bg-red-100 text-red-800 hover:bg-red-100' },
  cancelled: { label: 'Cancelled', className: 'bg-slate-100 text-slate-700 hover:bg-slate-100' },
}

const MAX_RANGE_DAYS = 366
const DTR_PER_PAGE_OPTIONS = [5, 10, 25, 50, 100]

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
  { key: 'excused', label: 'Excused', dotToken: 'bg-sky-500' },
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

/* Read-only Intern Daily Time Record page with Manila date range filtering and period summary */
export function InternDtrPage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)
  const [sortState, setSortState] = useState<{
    key: DtrSortKey
    direction: 'asc' | 'desc'
  } | null>(null)
  const [requestDialogOpen, setRequestDialogOpen] = useState(false)
  const [requestPrefill, setRequestPrefill] =
    useState<CorrectionRequestPrefill | null>(null)
  const [requestNotice, setRequestNotice] = useState<string | null>(null)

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

  const correctionRequestsQuery = useQuery({
    queryKey: ['intern', 'me', 'correction-requests'],
    queryFn: () => attendanceApi.listInternCorrectionRequests(),
  })

  const cancelRequestMutation = useMutation({
    mutationFn: (id: number) => attendanceApi.cancelCorrectionRequest(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['intern', 'me', 'correction-requests'],
      })
      setRequestNotice('Pending correction request cancelled.')
      toast.success({
        title: 'Request cancelled',
        description: 'Pending correction request cancelled.',
      })
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : 'Unable to cancel correction request.'
      toast.error({ title: 'Cancel failed', description: message })
    },
  })

  const pendingSlots = useMemo(() => {
    const set = new Set<string>()
    for (const item of correctionRequestsQuery.data?.data ?? []) {
      if (item.status === 'pending') {
        set.add(`${item.work_date}:${item.scan_type}`)
      }
    }
    return set
  }, [correctionRequestsQuery.data])

  function applyThisMonth() {
    const today = getManilaTodayIso()
    setFrom(`${today.slice(0, 7)}-01`)
    setTo(today)
    setPage(1)
  }

  function applyLast30Days() {
    const today = getManilaTodayIso()
    setFrom(shiftIsoDate(today, -29))
    setTo(today)
    setPage(1)
  }

  function resetFilter() {
    setFrom('')
    setTo('')
    setPage(1)
  }

  /* Toggle ascending/descending sort across all loaded DTR records using underlying values */
  function handleSort(columnKey: DtrSortKey) {
    setSortState((current) => {
      if (!current || current.key !== columnKey) {
        return { key: columnKey, direction: 'asc' }
      }
      if (current.direction === 'asc') {
        return { key: columnKey, direction: 'desc' }
      }
      return null
    })
    setPage(1)
  }

  const summary = dtrQuery.data?.summary
  const records = dtrQuery.data?.records ?? []
  const internCode =
    dtrQuery.data?.intern?.intern_code ?? user?.intern_profile?.intern_code ?? null
  const internName = dtrQuery.data?.intern?.full_name || user?.name || null

  const sortedRecords = useMemo(() => {
    if (!sortState) return records
    const factor = sortState.direction === 'asc' ? 1 : -1
    return [...records].sort((a, b) => {
      if (sortState.key === 'credited_minutes') {
        return (a.credited_minutes - b.credited_minutes) * factor
      }
      if (sortState.key === 'status') {
        return a.status.localeCompare(b.status) * factor
      }
      return a.work_date.localeCompare(b.work_date) * factor
    })
  }, [records, sortState])

  const pagedRecords = useMemo(
    () => paginateItems(sortedRecords, page, perPage),
    [sortedRecords, page, perPage],
  )

  const totalCreditedDuration = summary
    ? formatDurationMinutes(summary.total_credited_minutes)
    : null

  /* Derive active preset from either explicit filter or server default period */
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

  return (
    <div className="space-y-5">
      <PageHeader
        title="Daily Time Record"
        description="Review your daily time-in/time-out logs, credited hours, and attendance status."
        actions={
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setRequestPrefill(null)
              setRequestDialogOpen(true)
            }}
            className="cursor-pointer disabled:cursor-not-allowed"
          >
            <FileEdit className="size-3.5" aria-hidden="true" />
            Request Correction
          </Button>
        }
      />

      {requestNotice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
        >
          {requestNotice}
        </div>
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
                  onChange={(event) => {
                    setFrom(event.target.value)
                    setPage(1)
                  }}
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
                  onChange={(event) => {
                    setTo(event.target.value)
                    setPage(1)
                  }}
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

        {/* Intern identity bar showing official Intern ID number on DTR */}
        {internCode && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-muted/15 px-4 py-2.5 text-xs sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <IdCard className="size-3.5 text-primary" aria-hidden="true" />
              <span className="text-muted-foreground">Intern ID:</span>
              <span className="rounded bg-primary/10 px-2 py-0.5 font-mono font-semibold tabular-nums text-primary">
                {internCode}
              </span>
              {internName && (
                <>
                  <span className="text-muted-foreground" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-medium text-foreground">{internName}</span>
                </>
              )}
            </div>
          </div>
        )}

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
          <>
            <DtrTable
              records={validationError ? [] : pagedRecords.items}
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
              sortKey={sortState?.key ?? null}
              sortDirection={sortState?.direction ?? 'asc'}
              onSort={handleSort}
              pendingSlots={pendingSlots}
              onSelectSlot={({ workDate, session, slot }) => {
                setRequestPrefill({
                  workDate,
                  scanType: session,
                  currentTimeDisplay: slot?.recorded_time ?? null,
                  hasExistingScan: slot !== null,
                })
                setRequestDialogOpen(true)
              }}
            />

            {/* Consistent Show Entries & page-number pagination footer */}
            {!validationError && !dtrQuery.isPending && pagedRecords.meta.total > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/20 px-4 py-2 text-xs text-muted-foreground sm:px-5">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="tabular-nums">
                    Showing{' '}
                    <span className="font-medium text-foreground">
                      {pagedRecords.meta.from ?? 0}
                    </span>
                    –
                    <span className="font-medium text-foreground">
                      {pagedRecords.meta.to ?? 0}
                    </span>{' '}
                    of{' '}
                    <span className="font-medium text-foreground">
                      {pagedRecords.meta.total}
                    </span>
                  </p>
                  <label className="inline-flex items-center gap-1.5 text-xs">
                    <span>Show entries:</span>
                    <select
                      aria-label="Show entries"
                      value={perPage}
                      onChange={(event) => {
                        setPerPage(Number(event.target.value))
                        setPage(1)
                      }}
                      className="h-6 cursor-pointer rounded-md border border-border bg-card px-1.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {DTR_PER_PAGE_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {pagedRecords.meta.last_page > 1 && (
                  <nav aria-label="DTR pagination" className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={pagedRecords.meta.current_page <= 1}
                      onClick={() => setPage(pagedRecords.meta.current_page - 1)}
                      className="cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="size-3.5" aria-hidden="true" />
                      Prev
                    </Button>
                    {buildPageNumbers(
                      pagedRecords.meta.current_page,
                      pagedRecords.meta.last_page,
                    ).map((entry, idx) =>
                      entry === 'ellipsis' ? (
                        <span
                          key={`ellipsis-${idx}`}
                          aria-hidden="true"
                          className="px-1 text-xs text-muted-foreground"
                        >
                          …
                        </span>
                      ) : (
                        <Button
                          key={entry}
                          type="button"
                          variant={
                            entry === pagedRecords.meta.current_page
                              ? 'default'
                              : 'outline'
                          }
                          size="xs"
                          aria-label={`Page ${entry}`}
                          aria-current={
                            entry === pagedRecords.meta.current_page ? 'page' : undefined
                          }
                          onClick={() => setPage(entry)}
                          className="min-w-6 cursor-pointer px-1.5 tabular-nums disabled:cursor-not-allowed"
                        >
                          {entry}
                        </Button>
                      ),
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={pagedRecords.meta.current_page >= pagedRecords.meta.last_page}
                      onClick={() => setPage(pagedRecords.meta.current_page + 1)}
                      className="cursor-pointer disabled:cursor-not-allowed"
                    >
                      Next
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  </nav>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* Intern's submitted attendance correction requests */}
      <section
        aria-labelledby="my-correction-requests-heading"
        className="overflow-hidden rounded-xl border border-border bg-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-4 py-3.5 sm:px-5">
          <div>
            <h2
              id="my-correction-requests-heading"
              className="text-sm font-semibold text-foreground"
            >
              My Correction Requests
            </h2>
            <p className="text-xs text-muted-foreground">
              Track attendance correction requests submitted for Admin review.
            </p>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {correctionRequestsQuery.isPending ? (
            <p className="text-xs text-muted-foreground">Loading correction requests...</p>
          ) : correctionRequestsQuery.isError ? (
            <p className="text-xs text-destructive">
              Unable to load your correction requests right now.
            </p>
          ) : (correctionRequestsQuery.data?.data ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No correction requests submitted yet.
            </p>
          ) : (
            <div className="divide-y divide-border/70">
              {(correctionRequestsQuery.data?.data ?? []).map((item) => {
                const badge = CORRECTION_STATUS_BADGE[item.status]
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="space-y-0.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                        {item.reference_number && (
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {item.reference_number}
                          </Badge>
                        )}
                        <span>{formatManilaDate(item.work_date)}</span>
                        <span className="text-muted-foreground">·</span>
                        <span>{CORRECTION_SESSION_LABELS[item.scan_type]}</span>
                        <span className="text-muted-foreground">·</span>
                        <span className="tabular-nums">
                          {item.current_time_display ?? 'Missing'} →{' '}
                          {item.request_type === 'void'
                            ? 'Remove / Void'
                            : (item.requested_time_display ?? '—')}
                        </span>
                      </div>
                      <p className="text-muted-foreground">{item.reason}</p>
                      {item.admin_notes && (
                        <p className="text-foreground/80">
                          <span className="font-medium">Admin note:</span> {item.admin_notes}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge className={cn('w-fit shrink-0', badge.className)}>
                        {badge.label}
                      </Badge>
                      {item.status === 'pending' && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={cancelRequestMutation.isPending}
                          onClick={() => cancelRequestMutation.mutate(item.id)}
                          className="h-7 cursor-pointer px-2 text-xs text-destructive hover:text-destructive disabled:cursor-not-allowed"
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

      <SubmitCorrectionRequestDialog
        open={requestDialogOpen}
        prefill={requestPrefill}
        onClose={() => {
          setRequestDialogOpen(false)
          setRequestPrefill(null)
        }}
        onSubmitted={(created) =>
          setRequestNotice(
            created?.reference_number
              ? `Correction request ${created.reference_number} submitted (Pending – For In-Person Verification).`
              : 'Correction request submitted for Admin review.',
          )
        }
      />
    </div>
  )
}
