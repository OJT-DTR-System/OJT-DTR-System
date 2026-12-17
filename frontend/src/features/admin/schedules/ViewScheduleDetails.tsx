import { X } from 'lucide-react'
import { useEffect, useId } from 'react'
import { Button } from '@/components/ui/button'
import {
  formatHours,
  formatWorkingDays,
} from '@/features/admin/schedules/scheduleFormatters'
import { formatManilaDate, formatManilaDateTime } from '@/lib/date/manila'
import type { WorkSchedule } from '@/types/schedule'

/* Token-backed status pill for the currently active schedule version */
export function ActiveScheduleBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-success)]/25 bg-[var(--status-success)]/10 px-2 py-0.5 text-xs font-medium leading-4 whitespace-nowrap text-[color-mix(in_srgb,var(--status-success)_65%,var(--dswd-navy))]">
      <span className="size-1.5 shrink-0 rounded-full bg-[var(--status-success)]" aria-hidden="true" />
      Active
    </span>
  )
}

export interface ViewScheduleDetailsProps {
  schedule: WorkSchedule | null
  isCurrent: boolean
  onClose: () => void
}

/* Read-only modal showing full attendance windows, rules, and creation metadata */
export function ViewScheduleDetails({ schedule, isCurrent, onClose }: ViewScheduleDetailsProps) {
  const titleId = useId()

  useEffect(() => {
    if (!schedule) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [schedule, onClose])

  if (!schedule) return null

  const morningRows = [
    { label: 'Morning Start (Credits From)', value: schedule.morning_in_opens },
    { label: 'Morning Late After', value: schedule.morning_in_late_after },
    { label: 'Lunch Start (AM Out Opens)', value: schedule.morning_out_opens },
    { label: 'Normal Morning Out Until', value: schedule.morning_out_closes },
  ]

  const afternoonRows = [
    { label: 'Afternoon In Opens', value: schedule.afternoon_in_opens },
    { label: 'Afternoon Start (Credits From)', value: schedule.afternoon_start ?? '13:00' },
    { label: 'Afternoon Late After', value: schedule.afternoon_in_late_after },
    { label: 'Afternoon Out Opens', value: schedule.afternoon_out_opens },
    { label: 'Day Closes', value: schedule.day_closes },
  ]

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-border bg-card shadow-lg"
      >
        {/* Modal header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={titleId} className="text-base font-semibold text-foreground">
                {schedule.name}
              </h2>
              {isCurrent && <ActiveScheduleBadge />}
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              Effective {formatManilaDate(schedule.effective_from)} (Asia/Manila)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close schedule details"
            className="cursor-pointer rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="space-y-5 overflow-y-auto px-5 py-4 text-sm">
          {/* Core rules summary */}
          <dl className="grid gap-3 rounded-lg border border-border/80 bg-muted/25 p-3.5 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Working Days</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {formatWorkingDays(schedule.working_days)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Required / Day</dt>
              <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                {formatHours(schedule.required_minutes_per_day)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Daily Cap</dt>
              <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                {formatHours(schedule.max_minutes_per_day)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Grace Period</dt>
              <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                {schedule.grace_minutes} min
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Min Scan Gap</dt>
              <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                {schedule.min_scan_gap_minutes ?? 10} min
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Created</dt>
              <dd className="mt-0.5 text-foreground">
                <span className="font-medium">{schedule.creator?.name ?? 'System'}</span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {formatManilaDateTime(schedule.created_at)}
                </span>
              </dd>
            </div>
          </dl>

          {/* Morning and afternoon attendance windows */}
          <div className="grid gap-4 sm:grid-cols-2">
            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-foreground">Morning Session</h3>
              <dl className="divide-y divide-border/70 rounded-lg border border-border/80 bg-card">
                {morningRows.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-3 px-3 py-2">
                    <dt className="text-xs text-muted-foreground">{row.label}</dt>
                    <dd className="text-xs font-medium text-foreground tabular-nums">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-foreground">Afternoon Session</h3>
              <dl className="divide-y divide-border/70 rounded-lg border border-border/80 bg-card">
                {afternoonRows.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-3 px-3 py-2">
                    <dt className="text-xs text-muted-foreground">{row.label}</dt>
                    <dd className="text-xs font-medium text-foreground tabular-nums">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>

        {/* Modal footer */}
        <div className="flex items-center justify-end rounded-b-xl border-t border-border bg-muted/20 px-5 py-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose} className="cursor-pointer">
            Close
          </Button>
        </div>
      </div>
    </div>
  )
}
