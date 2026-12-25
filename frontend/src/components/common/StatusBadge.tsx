import { cn } from '@/lib/utils'
import type { AdminAttendanceStatus } from '@/types/attendance'
import type { AccountStatus, OjtStatus } from '@/types/auth'

type BadgeStatus = AccountStatus | OjtStatus | AdminAttendanceStatus

/* Token-backed status badge styles meeting WCAG AA contrast against soft semantic tints */
const STATUS_STYLES: Record<
  BadgeStatus,
  { label: string; pill: string; dot: string }
> = {
  pending: {
    label: 'Pending',
    pill: 'bg-[var(--status-warning)]/12 text-[color-mix(in_srgb,var(--status-warning)_55%,var(--dswd-navy))] border-[var(--status-warning)]/30',
    dot: 'bg-[var(--status-warning)]',
  },
  active: {
    label: 'Active',
    pill: 'bg-[var(--status-success)]/10 text-[color-mix(in_srgb,var(--status-success)_65%,var(--dswd-navy))] border-[var(--status-success)]/25',
    dot: 'bg-[var(--status-success)]',
  },
  rejected: {
    label: 'Rejected',
    pill: 'bg-[var(--status-danger)]/10 text-[color-mix(in_srgb,var(--status-danger)_75%,var(--dswd-navy))] border-[var(--status-danger)]/25',
    dot: 'bg-[var(--status-danger)]',
  },
  disabled: {
    label: 'Disabled',
    pill: 'bg-muted text-muted-foreground border-border',
    dot: 'bg-muted-foreground/70',
  },
  ongoing: {
    label: 'Ongoing',
    pill: 'bg-[var(--status-info)]/10 text-[color-mix(in_srgb,var(--status-info)_75%,var(--dswd-navy))] border-[var(--status-info)]/25',
    dot: 'bg-[var(--status-info)]',
  },
  completed: {
    label: 'Completed',
    pill: 'bg-[var(--status-success)]/10 text-[color-mix(in_srgb,var(--status-success)_65%,var(--dswd-navy))] border-[var(--status-success)]/25',
    dot: 'bg-[var(--status-success)]',
  },
  present: {
    label: 'Present',
    pill: 'bg-[var(--status-success)]/10 text-[color-mix(in_srgb,var(--status-success)_65%,var(--dswd-navy))] border-[var(--status-success)]/25',
    dot: 'bg-[var(--status-success)]',
  },
  late: {
    label: 'Late',
    pill: 'bg-[var(--status-warning)]/12 text-[color-mix(in_srgb,var(--status-warning)_55%,var(--dswd-navy))] border-[var(--status-warning)]/30',
    dot: 'bg-[var(--status-warning)]',
  },
  undertime: {
    label: 'Undertime',
    pill: 'bg-orange-500/12 text-orange-800 border-orange-500/30',
    dot: 'bg-orange-500',
  },
  half_day: {
    label: 'Half Day',
    pill: 'bg-[var(--status-info)]/10 text-[color-mix(in_srgb,var(--status-info)_75%,var(--dswd-navy))] border-[var(--status-info)]/25',
    dot: 'bg-[var(--status-info)]',
  },
  incomplete: {
    label: 'Incomplete',
    pill: 'bg-[var(--status-info)]/10 text-[color-mix(in_srgb,var(--status-info)_75%,var(--dswd-navy))] border-[var(--status-info)]/25',
    dot: 'bg-[var(--status-info)]',
  },
  absent: {
    label: 'Absent',
    pill: 'bg-[var(--status-danger)]/10 text-[color-mix(in_srgb,var(--status-danger)_75%,var(--dswd-navy))] border-[var(--status-danger)]/25',
    dot: 'bg-[var(--status-danger)]',
  },
  excused: {
    label: 'Excused',
    pill: 'bg-sky-500/12 text-sky-800 border-sky-500/30',
    dot: 'bg-sky-500',
  },
}

interface StatusBadgeProps {
  status: BadgeStatus
  className?: string
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = STATUS_STYLES[status]

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium leading-4',
        config.pill,
        className,
      )}
    >
      <span className={cn('size-1.5 shrink-0 rounded-full', config.dot)} aria-hidden="true" />
      {config.label}
    </span>
  )
}
