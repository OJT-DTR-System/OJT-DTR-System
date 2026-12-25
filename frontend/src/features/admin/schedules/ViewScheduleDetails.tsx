import { Pencil, X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { Button } from '@/components/ui/button'
import {
  formatHours,
  formatMinutes,
  formatScheduleTime,
  formatWorkingDays,
} from '@/features/admin/schedules/scheduleFormatters'
import { formatManilaDate, formatManilaDateTime } from '@/lib/date/manila'
import type { WorkSchedule } from '@/types/schedule'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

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
  onEdit?: (schedule: WorkSchedule) => void
}

/* Read-only modal showing full attendance windows, rules, and creation metadata */
export function ViewScheduleDetails({
  schedule,
  isCurrent,
  onClose,
  onEdit,
}: ViewScheduleDetailsProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  /* Manage dialog focus trap, Escape dismissal, background scroll lock, and focus restoration */
  useEffect(() => {
    if (!schedule) return

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }

      if (event.key !== 'Tab' || !dialogRef.current) return

      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      )
      if (focusables.length === 0) {
        event.preventDefault()
        return
      }

      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const active = document.activeElement

      if (event.shiftKey) {
        if (active === first || active === dialogRef.current) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previouslyFocused?.focus()
    }
  }, [schedule])

  if (!schedule) return null

  const morningRows = [
    { label: 'Hours count from', value: formatScheduleTime(schedule.morning_in_opens) },
    { label: 'Marked late after', value: formatScheduleTime(schedule.morning_in_late_after) },
    { label: 'Lunch break starts', value: formatScheduleTime(schedule.morning_out_opens) },
    { label: 'On-time out until', value: formatScheduleTime(schedule.morning_out_closes) },
  ]

  const afternoonRows = [
    { label: 'Time-in opens', value: formatScheduleTime(schedule.afternoon_in_opens) },
    { label: 'Hours count from', value: formatScheduleTime(schedule.afternoon_start ?? '13:00') },
    { label: 'Marked late after', value: formatScheduleTime(schedule.afternoon_in_late_after) },
    { label: 'Time-out opens', value: formatScheduleTime(schedule.afternoon_out_opens) },
    { label: 'Scanner closes', value: formatScheduleTime(schedule.day_closes) },
  ]

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--dswd-navy)]/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-border bg-card shadow-lg focus:outline-none"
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
              Effective {formatManilaDate(schedule.effective_from)} · Philippine Time (PHT)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close schedule details"
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="space-y-5 overflow-y-auto px-5 py-4 text-sm">
          {/* Core rules summary */}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-border/80 bg-muted/25 p-3.5 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Working Days</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {formatWorkingDays(schedule.working_days)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Daily Target</dt>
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
                {formatMinutes(schedule.grace_minutes)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Minimum Scan Gap</dt>
              <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                {formatMinutes(schedule.min_scan_gap_minutes ?? 2)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Created By</dt>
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
                  <div key={row.label} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <dt className="text-xs text-muted-foreground">{row.label}</dt>
                    <dd className="shrink-0 whitespace-nowrap text-xs font-medium text-foreground tabular-nums">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-foreground">Afternoon Session</h3>
              <dl className="divide-y divide-border/70 rounded-lg border border-border/80 bg-card">
                {afternoonRows.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <dt className="text-xs text-muted-foreground">{row.label}</dt>
                    <dd className="shrink-0 whitespace-nowrap text-xs font-medium text-foreground tabular-nums">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>

        {/* Modal footer */}
        <div className="flex items-center justify-end gap-2 rounded-b-xl border-t border-border bg-muted/20 px-5 py-3">
          {isCurrent && onEdit && (
            <Button
              type="button"
              size="sm"
              onClick={() => onEdit(schedule)}
              className="cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Pencil className="size-3.5" />
              Edit Schedule
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" onClick={onClose} className="cursor-pointer">
            Close
          </Button>
        </div>
      </div>
    </div>
  )
}
