import { useQuery } from '@tanstack/react-query'
import {
  AlertCircle,
  ArrowRight,
  Award,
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

/* Interactive full-width OJT progress card with DSWD navy hero band, clickable milestones, and cross-highlighted hour metrics */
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
    <section
      className={cn(
        'overflow-hidden rounded-xl border bg-card shadow-surface',
        isCompleted ? 'border-emerald-300/80' : 'border-primary/30',
      )}
    >
      {/* Tonal DSWD navy (or emerald when completed) hero well anchoring the dashboard */}
      <div
        className={cn(
          'relative overflow-hidden px-4 py-3.5 text-white',
          isCompleted
            ? 'bg-gradient-to-br from-[#047857] via-[#065F46] to-[#064E3B]'
            : 'bg-gradient-to-br from-[#003A9B] via-[#003388] to-[#0F2454]',
        )}
      >
        {/* Subtle decorative icon watermark */}
        <Award
          aria-hidden="true"
          className="pointer-events-none absolute -right-4 -top-4 size-28 text-white/[0.07]"
        />

        {/* Header row: title + status on left, interactive readout + percentage on right */}
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-white">
              OJT Progress
            </h2>
            <StatusBadge
              status={progress.ojt_status}
              className="border-white/80 bg-white/95 shadow-xs"
            />
            {progress.completed_at ? (
              <span className="text-xs tabular-nums text-emerald-100">
                Completed {formatManilaDate(progress.completed_at)}
              </span>
            ) : (
              startDate &&
              expectedEndDate && (
                <span className="hidden text-xs tabular-nums text-blue-100 sm:inline">
                  {formatManilaDate(startDate)} –{' '}
                  {formatManilaDate(expectedEndDate)}
                </span>
              )
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {selectedMilestone !== null && milestoneHours !== null && (
              <button
                type="button"
                onClick={() => setSelectedMilestone(null)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-white transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                title="Click to clear milestone selection"
              >
                <span>{selectedMilestone}% target</span>
                <span className="text-white/50">·</span>
                <span>
                  {milestoneDelta !== null && milestoneDelta <= 0
                    ? 'Reached'
                    : `${Math.max(0, milestoneDelta ?? 0).toFixed(1)}h left`}
                </span>
              </button>
            )}
            <span className="text-xl font-bold tabular-nums tracking-tight text-white">
              {progress.progress_percent.toFixed(1)}%
            </span>
          </div>
        </div>

        {/* Full-width interactive progress track with milestone markers */}
        <div className="relative mt-3">
          <div
            role="progressbar"
            aria-label="Overall OJT completion progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Number(clampedPercent.toFixed(1))}
            className={cn(
              'relative h-2.5 w-full overflow-hidden rounded-full border border-white/20 bg-white/20 transition-colors duration-200',
              hoveredSegment === 'remaining' &&
                'border-amber-200/80 bg-amber-300/35',
              hoveredSegment === 'required' && 'border-white/55 bg-white/30',
            )}
          >
            {/* Filled progress bar using DSWD gold on navy (or crisp white on emerald) */}
            <div
              style={{ width: `${clampedPercent}%` }}
              className={cn(
                'relative h-full rounded-full transition-all duration-500 ease-out',
                isCompleted
                  ? 'bg-gradient-to-r from-emerald-200 via-white to-white'
                  : 'bg-gradient-to-r from-[#FCD116] via-[#FDE047] to-[#FEF08A]',
                hoveredSegment === 'completed' && 'brightness-110',
                hoveredSegment === 'remaining' && 'opacity-55',
              )}
            >
              {clampedPercent > 2 && clampedPercent < 100 && (
                <span
                  aria-hidden="true"
                  className="absolute right-0.5 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-[#0F2454]/80"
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
                  clampedPercent >= mark ? 'bg-[#0F2454]/30' : 'bg-white/30',
                )}
              />
            ))}
          </div>

          {/* Interactive milestone buttons aligned beneath the track */}
          <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
            <span
              className={cn(
                'tabular-nums font-medium',
                isCompleted ? 'text-emerald-100' : 'text-blue-100',
              )}
            >
              0%
            </span>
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
                      'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                      active
                        ? 'border-white bg-white font-semibold text-[#0F2454] shadow-xs'
                        : reached
                          ? 'border-emerald-300/60 bg-emerald-400/20 text-white hover:bg-emerald-400/30'
                          : 'border-white/25 bg-white/10 text-white hover:border-white/45 hover:bg-white/20',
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
      </div>

      {/* Compact interactive metric footer strip cross-highlighting the progress track */}
      <dl className="grid grid-cols-3 divide-x divide-border/70 border-t border-border/80 bg-card">
        <div
          tabIndex={0}
          onMouseEnter={() => setHoveredSegment('completed')}
          onMouseLeave={() => setHoveredSegment(null)}
          onFocus={() => setHoveredSegment('completed')}
          onBlur={() => setHoveredSegment(null)}
          className={cn(
            'cursor-pointer px-4 py-2.5 transition-colors hover:bg-blue-50/80 focus-visible:bg-blue-50/80 focus-visible:outline-none',
            hoveredSegment === 'completed' && 'bg-blue-50/80',
          )}
        >
          <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
            <span
              className={cn(
                'size-2 rounded-full',
                isCompleted ? 'bg-emerald-600' : 'bg-primary',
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
            'cursor-pointer px-4 py-2.5 transition-colors hover:bg-amber-50/85 focus-visible:bg-amber-50/85 focus-visible:outline-none',
            hoveredSegment === 'remaining' && 'bg-amber-50/85',
          )}
        >
          <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
            <span
              className="size-2 rounded-full bg-amber-500"
              aria-hidden="true"
            />
            <span>Remaining</span>
          </dt>
          <dd className="mt-0.5 text-sm font-bold tabular-nums text-foreground sm:text-base">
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
            'cursor-pointer px-4 py-2.5 transition-colors hover:bg-slate-100/80 focus-visible:bg-slate-100/80 focus-visible:outline-none',
            hoveredSegment === 'required' && 'bg-slate-100/80',
          )}
        >
          <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
            <span
              className="size-2 rounded-full bg-slate-500"
              aria-hidden="true"
            />
            <span>Required</span>
          </dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-700 sm:text-base">
            {progress.required_hours.toFixed(2)} hrs
          </dd>
        </div>
      </dl>
    </section>
  )
}

/* State-tinted compact attendance slot tile for today's horizontal 4-slot strip */
function TodaySlotCell({
  label,
  slot,
  excluded,
}: {
  label: string
  slot: DtrScanSlot | null
  excluded: boolean
}) {
  const isExcludedEmpty = excluded && !slot
  const isLate = Boolean(slot?.is_late)
  const isLogged = Boolean(slot)

  const tileStyle = isExcludedEmpty
    ? 'border-border/80 bg-slate-100/80'
    : isLate
      ? 'border-amber-300/90 bg-amber-50/80'
      : isLogged
        ? 'border-emerald-200/95 bg-emerald-50/70'
        : 'border-dashed border-slate-300 bg-slate-50/75'

  const labelStyle = isExcludedEmpty
    ? 'text-slate-600'
    : isLate
      ? 'text-amber-900'
      : isLogged
        ? 'text-emerald-900'
        : 'text-slate-600'

  const dotColor = isLate
    ? 'bg-amber-600'
    : isLogged
      ? 'bg-emerald-600'
      : 'bg-slate-400'

  return (
    <div
      className={cn(
        'flex flex-col justify-between rounded-lg border px-3 py-2 transition-colors',
        tileStyle,
      )}
    >
      <div className={cn('flex items-center gap-1.5 text-[11px] font-semibold', labelStyle)}>
        {!excluded && (
          <span
            className={cn('size-1.5 shrink-0 rounded-full', dotColor)}
            aria-hidden="true"
          />
        )}
        <span>{label}</span>
      </div>
      <div className="mt-1 flex items-center gap-1.5 text-sm font-bold tabular-nums">
        {isExcludedEmpty ? (
          <span className="text-xs font-medium text-slate-600">N/A</span>
        ) : slot ? (
          <>
            <span className={isLate ? 'text-amber-950' : 'text-emerald-950'}>
              {slot.recorded_time}
            </span>
            {slot.is_late && (
              <span className="rounded border border-amber-300 bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-amber-950">
                Late
              </span>
            )}
          </>
        ) : (
          <span className="font-medium text-slate-500">—</span>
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
              <span className="rounded border border-primary/25 bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-primary">
                {intern.intern_code}
              </span>
            )}
            <span className="text-slate-700">{intern.school}</span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-600">{intern.course}</span>
          </span>
        }
        actions={
          <>
            <Link
              to="/intern/dtr"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CalendarDays className="size-3.5 text-primary" />
              Daily Time Record
            </Link>
            <Link
              to="/intern/profile"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

      {/* Compact full-width Today's Attendance card with tinted header and state-coded slot tiles */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-slate-50/85 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
              <Clock className="size-3.5" aria-hidden="true" />
            </div>
            <h2 className="text-sm font-semibold text-foreground">
              Today&apos;s Attendance
            </h2>
            <span className="text-xs font-medium tabular-nums text-slate-600">
              {formatManilaDate(today.work_date)}
            </span>
            <DtrStatusBadge status={today.display_status ?? today.status} />
            {today.arrangement !== 'full_day' && (
              <span className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800">
                {ARRANGEMENT_LABELS[today.arrangement]}
              </span>
            )}
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border/90 bg-white px-2.5 py-0.5 text-xs text-slate-600 shadow-2xs">
            <span>Credited today:</span>
            <span className="font-bold tabular-nums text-foreground">
              {today.credited_hours.toFixed(2)} hrs
            </span>
          </div>
        </div>

        <div className="p-3.5">
          {today.is_holiday && today.holiday_name && (
            <div className="mb-2.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs text-indigo-900">
              Holiday: <span className="font-semibold">{today.holiday_name}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
        </div>
      </section>

      {/* Lower 2-column grid: Latest Records + Recent Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface lg:col-span-8">
          <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-slate-50/85 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
                <CalendarDays className="size-3.5" aria-hidden="true" />
              </div>
              <h2 className="text-sm font-semibold text-foreground">
                Latest Records
              </h2>
            </div>
            <Link
              to="/intern/dtr"
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-slate-50/85 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
                <Clock className="size-3.5" aria-hidden="true" />
              </div>
              <h2 className="text-sm font-semibold text-foreground">
                Recent Activity
              </h2>
            </div>
            {recent_activity.length > 0 && (
              <span className="rounded-full border border-border/90 bg-white px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-700">
                {recent_activity.length} latest
              </span>
            )}
          </div>

          {recent_activity.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="No recent scans"
              description="Your recent QR scans and attendance updates will appear here."
            />
          ) : (
            <ul className="divide-y divide-border/70">
              {recent_activity.map((item, idx) => {
                const isLast = idx === recent_activity.length - 1

                return (
                  <li
                    key={item.id}
                    className="relative flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-slate-50/90"
                  >
                    <div className="relative flex min-w-0 items-start gap-2.5">
                      {/* Vertical timeline rail connecting scan nodes */}
                      <div className="relative mt-1 flex flex-col items-center self-stretch">
                        <span
                          className={cn(
                            'size-2 shrink-0 rounded-full ring-2 ring-white',
                            item.is_late ? 'bg-amber-500' : 'bg-primary',
                          )}
                          aria-hidden="true"
                        />
                        {!isLast && (
                          <span
                            aria-hidden="true"
                            className="mt-1 w-px flex-1 bg-border"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-foreground">
                            {item.session_label}
                          </span>
                          {item.is_late && (
                            <span className="rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-amber-950">
                              Late
                            </span>
                          )}
                          {item.method !== 'qr' && (
                            <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-slate-700">
                              {METHOD_LABELS[item.method]}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] tabular-nums text-slate-600">
                          {formatManilaDate(item.work_date)}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 rounded-md border border-border/80 bg-slate-100/90 px-2 py-0.5 font-semibold tabular-nums text-foreground">
                      {item.recorded_time}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
