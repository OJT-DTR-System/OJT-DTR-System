import { useQuery } from '@tanstack/react-query'
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  QrCode,
  RefreshCw,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DtrStatusBadge, DtrTable } from '@/components/attendance/DtrTable'
import { EmptyState } from '@/components/common/EmptyState'
import { StatusBadge } from '@/components/common/StatusBadge'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { dashboardApi } from '@/lib/api/endpoints/dashboard'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDate } from '@/lib/date/manila'
import { cn } from '@/lib/utils'
import type { DtrScanSlot, OjtProgressSummary } from '@/types/attendance'
import type { AttendanceArrangementType } from '@/types/schedule'

const ARRANGEMENT_LABELS: Record<AttendanceArrangementType, string> = {
  full_day: 'Full Day',
  morning_only: 'Morning Only',
  afternoon_only: 'Afternoon Only',
}

const METHOD_LABELS: Record<'manual' | 'correction', string> = {
  manual: 'Manual',
  correction: 'Correction',
}

const PROGRESS_MILESTONES = [25, 50, 75, 100] as const

type HighlightedSegment = 'completed' | 'remaining' | 'required' | null

/* Interactive full-width OJT progress card with clickable milestones and cross-highlighted hour metrics */
function OjtProgressCard({
  progress,
  startDate,
  expectedEndDate,
}: {
  progress: OjtProgressSummary
  startDate: string | null
  expectedEndDate: string | null
}) {
  const [selectedMilestone, setSelectedMilestone] = useState<number | null>(
    null,
  )
  const [hoveredSegment, setHoveredSegment] =
    useState<HighlightedSegment>(null)

  const clampedPercent = Math.min(100, Math.max(0, progress.progress_percent))
  const isCompleted =
    progress.ojt_status === 'completed' || clampedPercent >= 100

  const milestoneHours =
    selectedMilestone !== null
      ? (progress.required_hours * selectedMilestone) / 100
      : null
  const milestoneDelta =
    milestoneHours !== null ? milestoneHours - progress.completed_hours : null

  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-surface">
      {/* Header row: title + status on left, interactive readout + percentage on right */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            OJT Progress
          </h2>
          <StatusBadge status={progress.ojt_status} />
          {progress.completed_at ? (
            <span className="text-xs tabular-nums text-muted-foreground">
              Completed {formatManilaDate(progress.completed_at)}
            </span>
          ) : (
            startDate &&
            expectedEndDate && (
              <span className="hidden text-xs tabular-nums text-muted-foreground sm:inline">
                {formatManilaDate(startDate)} –{' '}
                {formatManilaDate(expectedEndDate)}
              </span>
            )
          )}
        </div>

        <div className="flex items-center gap-3">
          {selectedMilestone !== null && milestoneHours !== null && (
            <button
              type="button"
              onClick={() => setSelectedMilestone(null)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-primary/25 bg-primary/8 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-primary transition-colors hover:bg-primary/15"
              title="Click to clear milestone selection"
            >
              <span>{selectedMilestone}% target</span>
              <span className="text-primary/40">·</span>
              <span>
                {milestoneDelta !== null && milestoneDelta <= 0
                  ? 'Reached'
                  : `${Math.max(0, milestoneDelta ?? 0).toFixed(1)}h left`}
              </span>
            </button>
          )}
          <span
            className={cn(
              'text-lg font-bold tabular-nums tracking-tight',
              isCompleted ? 'text-emerald-600' : 'text-primary',
            )}
          >
            {progress.progress_percent.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* Full-width interactive progress track with milestone markers */}
      <div className="mt-3">
        <div
          role="progressbar"
          aria-label="Overall OJT completion progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Number(clampedPercent.toFixed(1))}
          className={cn(
            'relative h-3 w-full overflow-hidden rounded-full border border-border/70 bg-muted/70 transition-colors duration-200',
            hoveredSegment === 'remaining' &&
              'border-amber-300/80 bg-amber-100/70',
            hoveredSegment === 'required' &&
              'border-primary/40 bg-primary/10',
          )}
        >
          {/* Filled progress bar */}
          <div
            style={{ width: `${clampedPercent}%` }}
            className={cn(
              'relative h-full rounded-full transition-all duration-500 ease-out',
              isCompleted
                ? 'bg-gradient-to-r from-emerald-600 to-emerald-500'
                : 'bg-gradient-to-r from-[#003DA5] via-[#1455C0] to-[#2563EB]',
              hoveredSegment === 'completed' &&
                'brightness-110 shadow-[0_0_12px_rgba(0,61,165,0.35)]',
              hoveredSegment === 'remaining' && 'opacity-55',
            )}
          >
            {clampedPercent > 2 && clampedPercent < 100 && (
              <span
                aria-hidden="true"
                className="absolute right-0.5 top-1/2 size-2 -translate-y-1/2 rounded-full bg-white shadow-xs ring-2 ring-primary/30"
              />
            )}
          </div>

          {/* Subtle vertical tick marks at 25%, 50%, 75% */}
          {PROGRESS_MILESTONES.slice(0, 3).map((mark) => (
            <span
              key={mark}
              aria-hidden="true"
              style={{ left: `${mark}%` }}
              className={cn(
                'pointer-events-none absolute top-0 bottom-0 w-px -translate-x-1/2',
                clampedPercent >= mark ? 'bg-white/35' : 'bg-border',
              )}
            />
          ))}
        </div>

        {/* Interactive milestone buttons aligned beneath the track */}
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
          <span className="tabular-nums text-muted-foreground">0%</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {PROGRESS_MILESTONES.map((mark) => {
              const reached = clampedPercent >= mark
              const active = selectedMilestone === mark

              return (
                <button
                  key={mark}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setSelectedMilestone(active ? null : mark)
                  }
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active
                      ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                      : reached
                        ? 'border-emerald-200/90 bg-emerald-50/80 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-100/80'
                        : 'border-border bg-background/70 text-muted-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-foreground',
                  )}
                >
                  {reached && <Check className="size-2.5 shrink-0" />}
                  <span>{mark}%</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Compact interactive metric strip cross-highlighting the bar */}
      <dl className="mt-3 grid grid-cols-3 divide-x divide-border/70 overflow-hidden rounded-lg border border-border/70 bg-muted/20">
        <div
          tabIndex={0}
          onMouseEnter={() => setHoveredSegment('completed')}
          onMouseLeave={() => setHoveredSegment(null)}
          onFocus={() => setHoveredSegment('completed')}
          onBlur={() => setHoveredSegment(null)}
          className={cn(
            'cursor-pointer px-3 py-2 transition-colors hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:outline-none',
            hoveredSegment === 'completed' && 'bg-primary/5',
          )}
        >
          <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <span
              className={cn(
                'size-1.5 rounded-full',
                isCompleted ? 'bg-emerald-500' : 'bg-primary',
              )}
              aria-hidden="true"
            />
            <span>Completed</span>
          </dt>
          <dd className="mt-0.5 text-sm font-bold tabular-nums text-foreground sm:text-base">
            {progress.completed_hours.toFixed(2)} hrs
          </dd>
        </div>

        <div
          tabIndex={0}
          onMouseEnter={() => setHoveredSegment('remaining')}
          onMouseLeave={() => setHoveredSegment(null)}
          onFocus={() => setHoveredSegment('remaining')}
          onBlur={() => setHoveredSegment(null)}
          className={cn(
            'cursor-pointer px-3 py-2 transition-colors hover:bg-amber-50/70 focus-visible:bg-amber-50/70 focus-visible:outline-none',
            hoveredSegment === 'remaining' && 'bg-amber-50/70',
          )}
        >
          <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <span
              className="size-1.5 rounded-full bg-amber-400"
              aria-hidden="true"
            />
            <span>Remaining</span>
          </dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground sm:text-base">
            {progress.remaining_hours.toFixed(2)} hrs
          </dd>
        </div>

        <div
          tabIndex={0}
          onMouseEnter={() => setHoveredSegment('required')}
          onMouseLeave={() => setHoveredSegment(null)}
          onFocus={() => setHoveredSegment('required')}
          onBlur={() => setHoveredSegment(null)}
          className={cn(
            'cursor-pointer px-3 py-2 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none',
            hoveredSegment === 'required' && 'bg-muted/60',
          )}
        >
          <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <span
              className="size-1.5 rounded-full bg-slate-400"
              aria-hidden="true"
            />
            <span>Required</span>
          </dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums text-muted-foreground sm:text-base">
            {progress.required_hours.toFixed(2)} hrs
          </dd>
        </div>
      </dl>
    </section>
  )
}

/* Compact attendance slot cell for today's horizontal 4-slot strip */
function TodaySlotCell({
  label,
  slot,
  excluded,
}: {
  label: string
  slot: DtrScanSlot | null
  excluded: boolean
}) {
  const dotColor = slot
    ? slot.is_late
      ? 'bg-amber-500'
      : 'bg-emerald-500'
    : 'bg-border'

  return (
    <div className="flex flex-col justify-between bg-card px-3 py-2">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        {!excluded && (
          <span
            className={cn('size-1.5 shrink-0 rounded-full', dotColor)}
            aria-hidden="true"
          />
        )}
        <span>{label}</span>
      </div>
      <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold tabular-nums text-foreground">
        {excluded && !slot ? (
          <span className="text-xs font-normal text-muted-foreground/70">
            N/A
          </span>
        ) : slot ? (
          <>
            <span>{slot.recorded_time}</span>
            {slot.is_late && (
              <span className="rounded border border-amber-200 bg-amber-50 px-1 py-0.5 text-[10px] font-medium leading-none text-amber-800">
                Late
              </span>
            )}
          </>
        ) : (
          <span className="font-normal text-muted-foreground">—</span>
        )}
      </div>
    </div>
  )
}

/* Read-only intern dashboard displaying OJT hours progress, today's attendance, recent records, and activity */
export function InternDashboardPage() {
  const dashboardQuery = useQuery({
    queryKey: ['intern', 'me', 'dashboard'],
    queryFn: dashboardApi.getInternDashboard,
  })

  if (dashboardQuery.isPending) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border/80 pb-3">
          <div className="space-y-1.5">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-8 w-32 rounded-md" />
            <Skeleton className="h-8 w-24 rounded-md" />
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="mt-3 h-3 w-full rounded-full" />
          <div className="mt-3 grid grid-cols-3 gap-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <Skeleton className="h-4 w-44" />
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Skeleton className="h-64 rounded-xl lg:col-span-8" />
          <Skeleton className="h-64 rounded-xl lg:col-span-4" />
        </div>
      </div>
    )
  }

  if (dashboardQuery.isError || !dashboardQuery.data) {
    return (
      <div className="rounded-xl border border-border bg-card shadow-surface">
        <EmptyState
          icon={AlertCircle}
          tone="error"
          title="Unable to load your dashboard"
          description={
            dashboardQuery.error instanceof ApiError
              ? dashboardQuery.error.message
              : 'Your OJT progress and attendance summary could not be loaded right now.'
          }
          action={
            <Button
              variant="outline"
              size="sm"
              className="cursor-pointer disabled:cursor-not-allowed"
              onClick={() => void dashboardQuery.refetch()}
            >
              <RefreshCw className="size-3.5" />
              Try again
            </Button>
          }
        />
      </div>
    )
  }

  const data = dashboardQuery.data
  const { intern, progress, today, recent_records, recent_activity } = data
  const todayExcludeAm = today.arrangement === 'afternoon_only'
  const todayExcludePm = today.arrangement === 'morning_only'

  return (
    <div className="space-y-4">
      <PageHeader
        className="pb-3"
        title="My OJT Dashboard"
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {intern.intern_code && (
              <span className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-foreground">
                {intern.intern_code}
              </span>
            )}
            <span>{intern.school}</span>
            <span className="text-border">·</span>
            <span>{intern.course}</span>
          </span>
        }
        actions={
          <>
            <Link
              to="/intern/dtr"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CalendarDays className="size-3.5 text-muted-foreground" />
              Daily Time Record
            </Link>
            <Link
              to="/intern/profile"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <QrCode className="size-3.5" />
              My ID &amp; QR
            </Link>
          </>
        }
      />

      {/* Full-width interactive OJT Progress card */}
      <OjtProgressCard
        progress={progress}
        startDate={intern.start_date}
        expectedEndDate={intern.expected_end_date}
      />

      {/* Compact full-width Today's Attendance strip */}
      <section className="rounded-xl border border-border bg-card p-3.5 shadow-surface">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Today&apos;s Attendance
            </h2>
            <span className="text-xs tabular-nums text-muted-foreground">
              {formatManilaDate(today.work_date)}
            </span>
            <DtrStatusBadge status={today.display_status ?? today.status} />
            {today.arrangement !== 'full_day' && (
              <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
                {ARRANGEMENT_LABELS[today.arrangement]}
              </span>
            )}
          </div>
          <div className="text-xs text-muted-foreground">
            Credited today:{' '}
            <span className="font-semibold tabular-nums text-foreground">
              {today.credited_hours.toFixed(2)} hrs
            </span>
          </div>
        </div>

        {today.is_holiday && today.holiday_name && (
          <div className="mt-2.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs text-indigo-800">
            Holiday: <span className="font-medium">{today.holiday_name}</span>
          </div>
        )}

        <div className="mt-2.5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">
          <TodaySlotCell
            label="AM In"
            slot={today.morning_in}
            excluded={todayExcludeAm}
          />
          <TodaySlotCell
            label="AM Out"
            slot={today.morning_out}
            excluded={todayExcludeAm}
          />
          <TodaySlotCell
            label="PM In"
            slot={today.afternoon_in}
            excluded={todayExcludePm}
          />
          <TodaySlotCell
            label="PM Out"
            slot={today.afternoon_out}
            excluded={todayExcludePm}
          />
        </div>
      </section>

      {/* Lower 2-column grid: Latest Records + Recent Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface lg:col-span-8">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
            <h2 className="text-sm font-semibold text-foreground">
              Latest Records
            </h2>
            <Link
              to="/intern/dtr"
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              View full DTR
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
          <DtrTable
            records={recent_records}
            emptyTitle="No recent records"
            emptyDescription="Your daily attendance records will appear here once you start scanning in."
          />
        </section>

        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface lg:col-span-4">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
            <h2 className="text-sm font-semibold text-foreground">
              Recent Activity
            </h2>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {recent_activity.length > 0 ? `${recent_activity.length} latest` : ''}
            </span>
          </div>

          {recent_activity.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="No recent scans"
              description="Your recent QR scans and attendance updates will appear here."
            />
          ) : (
            <ul className="divide-y divide-border/70">
              {recent_activity.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-muted/30"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={cn(
                        'mt-1.5 size-1.5 shrink-0 rounded-full',
                        item.is_late ? 'bg-amber-500' : 'bg-primary',
                      )}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-foreground">
                          {item.session_label}
                        </span>
                        {item.is_late && (
                          <span className="rounded border border-amber-200 bg-amber-50 px-1 py-0.5 text-[10px] font-medium leading-none text-amber-800">
                            Late
                          </span>
                        )}
                        {item.method !== 'qr' && (
                          <span className="rounded border border-border bg-muted px-1 py-0.5 text-[10px] font-medium leading-none text-muted-foreground">
                            {METHOD_LABELS[item.method]}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                        {formatManilaDate(item.work_date)}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 font-semibold tabular-nums text-foreground">
                    {item.recorded_time}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
