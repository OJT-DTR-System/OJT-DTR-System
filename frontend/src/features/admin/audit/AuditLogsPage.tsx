import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Eye, RotateCcw, ShieldCheck, X } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'
import { DataTable, type DataTableColumn } from '@/components/common/DataTable'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { auditApi } from '@/lib/api/endpoints/audit'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDate, formatManilaDateTime } from '@/lib/date/manila'
import { cn } from '@/lib/utils'
import type { AuditLog } from '@/types/audit'

type ActionTone = 'success' | 'danger' | 'warning' | 'info'

const ACTION_TONE_STYLES: Record<ActionTone, { pill: string; dot: string }> = {
  success: {
    pill: 'bg-[var(--status-success)]/10 text-[color-mix(in_srgb,var(--status-success)_65%,var(--dswd-navy))] border-[var(--status-success)]/25',
    dot: 'bg-[var(--status-success)]',
  },
  danger: {
    pill: 'bg-[var(--status-danger)]/10 text-[color-mix(in_srgb,var(--status-danger)_75%,var(--dswd-navy))] border-[var(--status-danger)]/25',
    dot: 'bg-[var(--status-danger)]',
  },
  warning: {
    pill: 'bg-[var(--status-warning)]/12 text-[color-mix(in_srgb,var(--status-warning)_55%,var(--dswd-navy))] border-[var(--status-warning)]/30',
    dot: 'bg-[var(--status-warning)]',
  },
  info: {
    pill: 'bg-[var(--status-info)]/10 text-[color-mix(in_srgb,var(--status-info)_75%,var(--dswd-navy))] border-[var(--status-info)]/25',
    dot: 'bg-[var(--status-info)]',
  },
}

const KNOWN_ACTION_LABELS: Record<string, string> = {
  'intern.updated': 'Intern Updated',
  'intern.approved': 'Intern Approved',
  'intern.status_updated': 'Intern Status Updated',
  'registration.approved': 'Registration Approved',
  'registration.rejected': 'Registration Rejected',
  'attendance.manual_created': 'Manual Attendance Added',
  'attendance.corrected': 'Attendance Corrected',
  'arrangement.set': 'Arrangement Updated',
  'auth.admin_login_succeeded': 'Admin Sign-In',
  'auth.admin_login_failed': 'Failed Admin Sign-In',
  'holiday.created': 'Holiday Created',
  'holiday.updated': 'Holiday Updated',
  'holiday.deleted': 'Holiday Deleted',
  'holiday_candidate.confirmed': 'Holiday Confirmed',
  'holiday_candidate.dismissed': 'Holiday Dismissed',
  'id_template.updated': 'ID Template Updated',
  'id_template.logo_updated': 'ID Logo Updated',
  'id_template.logo_removed': 'ID Logo Removed',
  'id_template.reset': 'ID Template Reset',
  'qr.revoked': 'QR Code Revoked',
  'schedule.created': 'Schedule Created',
}

/* Convert raw dot/snake action keys into readable title-case labels */
function formatActionLabel(action: string): string {
  if (KNOWN_ACTION_LABELS[action]) return KNOWN_ACTION_LABELS[action]
  return action
    .replace(/[._]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

/* Infer semantic badge tone from the action verb */
function getActionTone(action: string): ActionTone {
  if (/(approved|created|confirmed|succeeded|restored)$/.test(action)) return 'success'
  if (/(rejected|deleted|revoked|failed|removed|dismissed)$/.test(action)) return 'danger'
  if (/(corrected|reset)$/.test(action)) return 'warning'
  return 'info'
}

/* Turn PHP class paths like App\Models\WorkSchedule into readable entity labels */
function formatSubjectType(subjectType: string): string {
  const parts = subjectType.split('\\')
  const base = parts[parts.length - 1] || subjectType
  return base.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
}

/* Convert snake_case payload keys into readable field labels */
function formatFieldName(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

/* Format primitive or nested audit values cleanly for display */
function formatFieldValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/* Build a concise single-line change summary for the table row */
function summarizeChangeFields(entry: AuditLog): string {
  const keys = Array.from(
    new Set([
      ...Object.keys(entry.old_values ?? {}),
      ...Object.keys(entry.new_values ?? {}),
    ]),
  )
  if (keys.length === 0) return '—'
  const visible = keys.slice(0, 2).map(formatFieldName).join(', ')
  return keys.length > 2 ? `${visible} +${keys.length - 2} more` : visible
}

const manilaTimeFormatter = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  hour: 'numeric',
  minute: '2-digit',
})

/* Format Asia/Manila clock time for compact two-line timestamp cells */
function formatManilaTime(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return manilaTimeFormatter.format(date)
}

/* Token-backed semantic pill badge for audit actions */
function AuditActionBadge({ action }: { action: string }) {
  const tone = getActionTone(action)
  const styles = ACTION_TONE_STYLES[tone]

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium leading-4 whitespace-nowrap',
        styles.pill,
      )}
    >
      <span className={cn('size-1.5 shrink-0 rounded-full', styles.dot)} aria-hidden="true" />
      {formatActionLabel(action)}
    </span>
  )
}

/* Read-only modal displaying full audit metadata and structured before/after diffs */
function AuditDetailDialog({
  entry,
  onClose,
}: {
  entry: AuditLog | null
  onClose: () => void
}) {
  const titleId = useId()

  useEffect(() => {
    if (!entry) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [entry, onClose])

  if (!entry) return null

  const diffKeys = Array.from(
    new Set([
      ...Object.keys(entry.old_values ?? {}),
      ...Object.keys(entry.new_values ?? {}),
    ]),
  )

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
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={titleId} className="text-base font-semibold text-foreground">
                Audit Entry #{entry.id}
              </h2>
              <AuditActionBadge action={entry.action} />
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              Recorded {formatManilaDateTime(entry.created_at)} (Asia/Manila)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audit entry details"
            className="cursor-pointer rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="space-y-5 overflow-y-auto px-5 py-4 text-sm">
          {/* Structured metadata */}
          <dl className="grid gap-3 rounded-lg border border-border/80 bg-muted/25 p-3.5 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Administrator</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {entry.actor?.name ?? 'System'}
                {entry.actor?.email && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {entry.actor.email}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Subject</dt>
              <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                {formatSubjectType(entry.subject_type)} #{entry.subject_id}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Event Key</dt>
              <dd className="mt-0.5 font-mono text-xs text-foreground">{entry.action}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">IP Address</dt>
              <dd className="mt-0.5 font-mono text-xs text-foreground tabular-nums">
                {entry.ip_address ?? '—'}
              </dd>
            </div>
          </dl>

          {/* Audit reason */}
          <div className="space-y-1">
            <h3 className="text-xs font-medium text-muted-foreground">Reason</h3>
            <p className="max-w-[65ch] text-sm leading-relaxed text-foreground">
              {entry.reason ?? 'No reason recorded.'}
            </p>
          </div>

          {/* Before / After field diff table */}
          <div className="space-y-2">
            <h3 className="text-xs font-medium text-muted-foreground">Recorded Changes</h3>
            {diffKeys.length === 0 ? (
              <p className="rounded-lg border border-border/70 bg-muted/20 px-3.5 py-3 text-xs text-muted-foreground">
                No field changes were recorded for this event.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border bg-muted/35 text-xs font-medium text-muted-foreground">
                      <th scope="col" className="px-3.5 py-2">
                        Field
                      </th>
                      <th scope="col" className="px-3.5 py-2">
                        Before
                      </th>
                      <th scope="col" className="px-3.5 py-2">
                        After
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {diffKeys.map((key) => (
                      <tr key={key}>
                        <td className="px-3.5 py-2 font-medium whitespace-nowrap text-foreground">
                          {formatFieldName(key)}
                        </td>
                        <td className="px-3.5 py-2 break-words text-muted-foreground">
                          {formatFieldValue(entry.old_values?.[key])}
                        </td>
                        <td className="px-3.5 py-2 break-words text-foreground">
                          {formatFieldValue(entry.new_values?.[key])}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Read-only footer */}
        <div className="flex items-center justify-between gap-3 rounded-b-xl border-t border-border bg-muted/20 px-5 py-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Read-only append-only record
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  )
}

export function AuditLogsPage() {
  const [action, setAction] = useState('')
  const [userId, setUserId] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [page, setPage] = useState(1)
  const [selectedEntry, setSelectedEntry] = useState<AuditLog | null>(null)

  const auditQuery = useQuery({
    queryKey: ['admin', 'audit-logs', { action, userId, fromDate, toDate, page }],
    queryFn: () =>
      auditApi.list({
        action: action || undefined,
        user_id: userId ? Number(userId) : undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
        page,
        per_page: 20,
      }),
    placeholderData: keepPreviousData,
  })

  const logs = auditQuery.data?.data ?? []
  const meta = auditQuery.data?.meta
  const actions = auditQuery.data?.filters?.actions ?? []
  const admins = auditQuery.data?.filters?.admins ?? []
  const hasFilters = Boolean(action || userId || fromDate || toDate)

  const errorMessage = auditQuery.isError
    ? auditQuery.error instanceof ApiError
      ? auditQuery.error.message
      : 'Unable to load audit logs. Please try again.'
    : null

  const clearFilters = () => {
    setAction('')
    setUserId('')
    setFromDate('')
    setToDate('')
    setPage(1)
  }

  /* Keep date range valid when From Date moves past To Date */
  const handleFromDateChange = (nextFrom: string) => {
    setFromDate(nextFrom)
    if (toDate && nextFrom && nextFrom > toDate) {
      setToDate(nextFrom)
    }
    setPage(1)
  }

  /* Compact single-scale table columns sized to avoid horizontal scroll */
  const columns = useMemo<DataTableColumn<AuditLog>[]>(
    () => [
      {
        key: 'created_at',
        header: 'Timestamp',
        className: 'w-[116px] whitespace-nowrap tabular-nums',
        render: (entry) => (
          <div className="leading-tight">
            <div className="text-[13px] text-foreground">{formatManilaDate(entry.created_at)}</div>
            <div className="text-xs text-muted-foreground">{formatManilaTime(entry.created_at)}</div>
          </div>
        ),
      },
      {
        key: 'actor',
        header: 'Admin',
        className: 'max-w-[140px] truncate font-medium text-foreground',
        render: (entry) => (
          <span className="block truncate">{entry.actor?.name ?? 'System'}</span>
        ),
      },
      {
        key: 'action',
        header: 'Action',
        className: 'whitespace-nowrap',
        render: (entry) => <AuditActionBadge action={entry.action} />,
      },
      {
        key: 'subject',
        header: 'Subject',
        className: 'max-w-[150px] text-foreground',
        render: (entry) => (
          <span className="flex items-baseline gap-1 truncate">
            <span className="truncate">{formatSubjectType(entry.subject_type)}</span>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              #{entry.subject_id}
            </span>
          </span>
        ),
      },
      {
        key: 'details',
        header: 'Reason & Changes',
        className: 'max-w-[260px]',
        render: (entry) => {
          const changedSummary = summarizeChangeFields(entry)
          return (
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[13px] text-foreground">
                {entry.reason ?? (changedSummary !== '—' ? `Updated ${changedSummary}` : '—')}
              </p>
              {entry.reason && changedSummary !== '—' && (
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {changedSummary}
                </p>
              )}
            </div>
          )
        },
      },
      {
        key: 'inspect',
        header: '',
        align: 'right',
        className: 'w-11 whitespace-nowrap',
        render: (entry) => (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Inspect audit entry #${entry.id}`}
            onClick={(event) => {
              event.stopPropagation()
              setSelectedEntry(entry)
            }}
            className="cursor-pointer text-muted-foreground hover:bg-primary/8 hover:text-primary"
          >
            <Eye className="size-4" aria-hidden="true" />
          </Button>
        ),
      },
    ],
    [],
  )

  return (
    <div className="space-y-5">
      <PageHeader
        title="Audit Log"
        description="Append-only record of all administrative actions. Entries are read-only and cannot be modified or deleted."
        actions={
          meta ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground tabular-nums">
              <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
              {meta.total} {meta.total === 1 ? 'record' : 'records'}
            </span>
          ) : undefined
        }
      />

      {/* Flat filter bar with accessible labels and visible keyboard focus rings */}
      <section
        aria-label="Filter audit logs"
        className="rounded-xl border border-border/80 bg-card p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="audit-action-filter"
              className="mb-1.5 block text-xs font-medium text-muted-foreground"
            >
              Action
            </label>
            <select
              id="audit-action-filter"
              value={action}
              onChange={(event) => {
                setAction(event.target.value)
                setPage(1)
              }}
              className="h-9 w-full cursor-pointer rounded-lg border border-border bg-background px-3 text-sm text-foreground transition-colors focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <option value="">All actions</option>
              {actions.map((item) => (
                <option key={item} value={item}>
                  {formatActionLabel(item)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="audit-admin-filter"
              className="mb-1.5 block text-xs font-medium text-muted-foreground"
            >
              Administrator
            </label>
            <select
              id="audit-admin-filter"
              value={userId}
              onChange={(event) => {
                setUserId(event.target.value)
                setPage(1)
              }}
              className="h-9 w-full cursor-pointer rounded-lg border border-border bg-background px-3 text-sm text-foreground transition-colors focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <option value="">All admins</option>
              {admins.map((admin) => (
                <option key={admin.id} value={admin.id}>
                  {admin.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="audit-from-date"
              className="mb-1.5 block text-xs font-medium text-muted-foreground"
            >
              From Date
            </label>
            <input
              id="audit-from-date"
              type="date"
              max={toDate || undefined}
              value={fromDate}
              onChange={(event) => handleFromDateChange(event.target.value)}
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground tabular-nums transition-colors focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            />
          </div>

          <div>
            <label
              htmlFor="audit-to-date"
              className="mb-1.5 block text-xs font-medium text-muted-foreground"
            >
              To Date
            </label>
            <input
              id="audit-to-date"
              type="date"
              min={fromDate || undefined}
              value={toDate}
              onChange={(event) => {
                setToDate(event.target.value)
                setPage(1)
              }}
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground tabular-nums transition-colors focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            />
          </div>
        </div>

        {hasFilters && (
          <div className="mt-3 flex items-center justify-end border-t border-border/60 pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={clearFilters}
              className="cursor-pointer"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Clear Filters
            </Button>
          </div>
        )}
      </section>

      {/* Main audit trail powered by the shared DataTable */}
      <section className="overflow-hidden rounded-xl border border-border/80 bg-card">
        <DataTable
          columns={columns}
          data={logs}
          rowKey={(entry) => entry.id}
          density="compact"
          isLoading={auditQuery.isLoading}
          error={errorMessage}
          onRetry={() => void auditQuery.refetch()}
          onRowClick={(entry) => setSelectedEntry(entry)}
          pagination={meta}
          onPageChange={(nextPage) => setPage(nextPage)}
          skeletonRows={8}
          emptyTitle={hasFilters ? 'No matching audit records' : 'No audit records found'}
          emptyDescription={
            hasFilters
              ? 'No administrative entries match your current filters. Try widening the date range or clearing filters.'
              : 'Administrative actions will appear here automatically.'
          }
          emptyAction={
            hasFilters ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={clearFilters}
                className="cursor-pointer"
              >
                Clear Filters
              </Button>
            ) : undefined
          }
        />
      </section>

      {/* Read-only full diff and metadata modal */}
      <AuditDetailDialog entry={selectedEntry} onClose={() => setSelectedEntry(null)} />
    </div>
  )
}
