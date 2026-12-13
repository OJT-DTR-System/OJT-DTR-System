import { CalendarClock } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { Skeleton } from '@/components/ui/skeleton'
import { formatManilaDate, formatManilaWeekday } from '@/lib/date/manila'
import { cn } from '@/lib/utils'
import type { DtrRecord, DtrScanSlot, TodayDisplayStatus } from '@/types/attendance'
import type { AttendanceArrangementType } from '@/types/schedule'

const DTR_STATUS_STYLES: Record<
  TodayDisplayStatus,
  { label: string; pill: string; dot: string }
> = {
  present: {
    label: 'Present',
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200/80',
    dot: 'bg-emerald-600',
  },
  late: {
    label: 'Late',
    pill: 'bg-amber-50 text-amber-800 border-amber-200/80',
    dot: 'bg-amber-500',
  },
  incomplete: {
    label: 'Incomplete',
    pill: 'bg-orange-50 text-orange-800 border-orange-200/80',
    dot: 'bg-orange-600',
  },
  absent: {
    label: 'Absent',
    pill: 'bg-rose-50 text-rose-800 border-rose-200/80',
    dot: 'bg-rose-600',
  },
  holiday: {
    label: 'Holiday',
    pill: 'bg-indigo-50 text-indigo-800 border-indigo-200/80',
    dot: 'bg-indigo-600',
  },
  in_progress: {
    label: 'In Progress',
    pill: 'bg-blue-50 text-blue-800 border-blue-200/80',
    dot: 'bg-blue-600',
  },
  not_started: {
    label: 'Not Started',
    pill: 'bg-slate-100 text-slate-700 border-slate-200/90',
    dot: 'bg-slate-500',
  },
  non_working_day: {
    label: 'Non-Working Day',
    pill: 'bg-slate-100 text-slate-700 border-slate-200/90',
    dot: 'bg-slate-400',
  },
}

const ARRANGEMENT_LABELS: Record<AttendanceArrangementType, string> = {
  full_day: 'Full Day',
  morning_only: 'Morning Only',
  afternoon_only: 'Afternoon Only',
}

interface DtrStatusBadgeProps {
  status: TodayDisplayStatus
  className?: string
}

/* Static WCAG AA status pill with semantic dot indicator for DTR and today states */
export function DtrStatusBadge({ status, className }: DtrStatusBadgeProps) {
  const config = DTR_STATUS_STYLES[status]

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium leading-4 whitespace-nowrap',
        config.pill,
        className,
      )}
    >
      <span
        className={cn('size-1.5 shrink-0 rounded-full', config.dot)}
        aria-hidden="true"
      />
      {config.label}
    </span>
  )
}

function isSlotExcluded(
  arrangement: AttendanceArrangementType,
  period: 'am' | 'pm',
): boolean {
  return (
    (arrangement === 'morning_only' && period === 'pm') ||
    (arrangement === 'afternoon_only' && period === 'am')
  )
}

/* Render a single scan slot time, late indicator, N/A for excluded half-day, or dash */
function ScanSlotCell({
  slot,
  excluded,
}: {
  slot: DtrScanSlot | null
  excluded: boolean
}) {
  if (excluded && !slot) {
    return <span className="text-xs text-muted-foreground/70">N/A</span>
  }

  if (!slot) {
    return <span className="text-muted-foreground">—</span>
  }

  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums text-foreground">
      <span>{slot.recorded_time}</span>
      {slot.is_late && (
        <span className="rounded border border-amber-200 bg-amber-50 px-1 py-0.5 text-[10px] font-medium leading-none text-amber-800">
          Late
        </span>
      )}
    </span>
  )
}

interface DtrTableProps {
  records: DtrRecord[]
  isLoading?: boolean
  emptyTitle?: string
  emptyDescription?: string
  skeletonRows?: number
}

/* Responsive Daily Time Record view: semantic table on md+ screens, stacked cards on mobile */
export function DtrTable({
  records,
  isLoading = false,
  emptyTitle = 'No attendance records found',
  emptyDescription = 'Attendance records for the selected period will appear here once logged.',
  skeletonRows = 5,
}: DtrTableProps) {
  if (isLoading) {
    return (
      <div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Date</th>
                <th className="px-3 py-2.5 font-medium">AM In</th>
                <th className="px-3 py-2.5 font-medium">AM Out</th>
                <th className="px-3 py-2.5 font-medium">PM In</th>
                <th className="px-3 py-2.5 font-medium">PM Out</th>
                <th className="px-3 py-2.5 text-right font-medium">Hours</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {Array.from({ length: skeletonRows }).map((_, index) => (
                <tr key={index}>
                  <td className="px-4 py-3">
                    <Skeleton className="h-4 w-28" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-16" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-16" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-16" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-16" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="ml-auto h-4 w-14" />
                  </td>
                  <td className="px-4 py-3">
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 p-4 md:hidden" data-testid="dtr-mobile-cards">
          {Array.from({ length: Math.min(skeletonRows, 3) }).map((_, index) => (
            <div
              key={index}
              className="space-y-3 rounded-lg border border-border bg-card p-3.5"
            >
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (records.length === 0) {
    return (
      <EmptyState
        icon={CalendarClock}
        title={emptyTitle}
        description={emptyDescription}
      />
    )
  }

  return (
    <div>
      {/* Desktop semantic table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-muted-foreground">
              <th scope="col" className="px-4 py-2.5 font-medium">
                Date
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                AM In
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                AM Out
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                PM In
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                PM Out
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">
                Hours
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {records.map((record) => {
              const weekday = formatManilaWeekday(record.work_date)
              const excludeAm = isSlotExcluded(record.arrangement, 'am')
              const excludePm = isSlotExcluded(record.arrangement, 'pm')
              const hasUncreditedHours =
                !record.counts_toward_hours && record.rendered_minutes > 0

              return (
                <tr
                  key={record.work_date}
                  className="transition-colors hover:bg-muted/30"
                >
                  <td className="px-4 py-3 align-top">
                    <div className="font-medium tabular-nums text-foreground">
                      {formatManilaDate(record.work_date)}
                      {weekday && (
                        <span className="ml-1.5 font-normal text-muted-foreground">
                          ({weekday})
                        </span>
                      )}
                    </div>
                    {record.is_holiday && record.holiday_name && (
                      <div className="mt-0.5 text-[11px] text-indigo-700">
                        {record.holiday_name}
                      </div>
                    )}
                    {record.arrangement !== 'full_day' && (
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {ARRANGEMENT_LABELS[record.arrangement]}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 align-top">
                    <ScanSlotCell
                      slot={record.morning_in}
                      excluded={excludeAm}
                    />
                  </td>
                  <td className="px-3 py-3 align-top">
                    <ScanSlotCell
                      slot={record.morning_out}
                      excluded={excludeAm}
                    />
                  </td>
                  <td className="px-3 py-3 align-top">
                    <ScanSlotCell
                      slot={record.afternoon_in}
                      excluded={excludePm}
                    />
                  </td>
                  <td className="px-3 py-3 align-top">
                    <ScanSlotCell
                      slot={record.afternoon_out}
                      excluded={excludePm}
                    />
                  </td>
                  <td className="px-3 py-3 text-right align-top">
                    <div className="font-medium tabular-nums text-foreground">
                      {record.credited_hours.toFixed(2)} hrs
                    </div>
                    {hasUncreditedHours && (
                      <div className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                        {record.rendered_hours.toFixed(2)}h uncredited
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <DtrStatusBadge
                      status={record.display_status ?? record.status}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked DTR cards */}
      <div className="space-y-3 p-4 md:hidden" data-testid="dtr-mobile-cards">
        {records.map((record) => {
          const weekday = formatManilaWeekday(record.work_date)
          const excludeAm = isSlotExcluded(record.arrangement, 'am')
          const excludePm = isSlotExcluded(record.arrangement, 'pm')
          const hasUncreditedHours =
            !record.counts_toward_hours && record.rendered_minutes > 0

          return (
            <article
              key={record.work_date}
              className="rounded-lg border border-border bg-background/40 p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold tabular-nums text-foreground">
                    {formatManilaDate(record.work_date)}
                    {weekday && (
                      <span className="ml-1.5 font-normal text-muted-foreground">
                        {weekday}
                      </span>
                    )}
                  </div>
                  {(record.is_holiday && record.holiday_name) ||
                  record.arrangement !== 'full_day' ? (
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {record.is_holiday && record.holiday_name
                        ? record.holiday_name
                        : ARRANGEMENT_LABELS[record.arrangement]}
                    </div>
                  ) : null}
                </div>
                <DtrStatusBadge
                  status={record.display_status ?? record.status}
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border border-border/70 bg-card px-2.5 py-1.5">
                  <div className="text-[11px] text-muted-foreground">AM In</div>
                  <div className="mt-0.5">
                    <ScanSlotCell
                      slot={record.morning_in}
                      excluded={excludeAm}
                    />
                  </div>
                </div>
                <div className="rounded-md border border-border/70 bg-card px-2.5 py-1.5">
                  <div className="text-[11px] text-muted-foreground">
                    AM Out
                  </div>
                  <div className="mt-0.5">
                    <ScanSlotCell
                      slot={record.morning_out}
                      excluded={excludeAm}
                    />
                  </div>
                </div>
                <div className="rounded-md border border-border/70 bg-card px-2.5 py-1.5">
                  <div className="text-[11px] text-muted-foreground">PM In</div>
                  <div className="mt-0.5">
                    <ScanSlotCell
                      slot={record.afternoon_in}
                      excluded={excludePm}
                    />
                  </div>
                </div>
                <div className="rounded-md border border-border/70 bg-card px-2.5 py-1.5">
                  <div className="text-[11px] text-muted-foreground">
                    PM Out
                  </div>
                  <div className="mt-0.5">
                    <ScanSlotCell
                      slot={record.afternoon_out}
                      excluded={excludePm}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-2.5 text-xs">
                <span className="text-muted-foreground">Credited Hours</span>
                <div className="text-right">
                  <span className="font-semibold tabular-nums text-foreground">
                    {record.credited_hours.toFixed(2)} hrs
                  </span>
                  {hasUncreditedHours && (
                    <span className="ml-1.5 text-[11px] tabular-nums text-muted-foreground">
                      ({record.rendered_hours.toFixed(2)}h uncredited)
                    </span>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
