import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Eye, RotateCcw, ShieldCheck, X } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'
import { DataTable, type DataTableColumn } from '@/components/common/DataTable'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { auditApi } from '@/lib/api/endpoints/audit'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDate, formatManilaDateTime, formatManilaTime } from '@/lib/date/manila'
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
  'intern.password_reset': 'Intern Password Reset',
  'registration.approved': 'Registration Approved',
  'registration.rejected': 'Registration Rejected',
  'attendance.manual_created': 'Manual Attendance Added',
  'attendance.corrected': 'Attendance Corrected',
  'arrangement.set': 'Arrangement Updated',
  'auth.admin_login_succeeded': 'Admin Sign-In',
  'auth.admin_login_failed': 'Failed Admin Sign-In',
  'auth.password_reset_requested': 'Password Reset Requested',
  'auth.password_changed': 'Password Changed',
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
  'schedule.updated': 'Schedule Updated',
  'backup.created': 'Database Backup Created',
  'backup.downloaded': 'Database Backup Downloaded',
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

const FIELD_WORD_OVERRIDES: Record<string, string> = {
  qr: 'QR',
  id: 'ID',
  ip: 'IP',
  bg: 'Background',
  mm: '(mm)',
  pt: '(pt)',
  url: 'URL',
}

/* Convert snake_case payload keys into readable field labels */
function formatFieldName(key: string): string {
  return key
    .split('_')
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase()
      if (FIELD_WORD_OVERRIDES[lower]) return FIELD_WORD_OVERRIDES[lower]
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/* Flatten nested JSON payload objects into dot-separated leaf paths */
function flattenAuditObject(
  input: Record<string, unknown> | null | undefined,
  prefix = '',
): Record<string, unknown> {
  if (!input) return {}
  const result: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(input)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (isPlainObject(value) && Object.keys(value).length > 0) {
      Object.assign(result, flattenAuditObject(value, path))
    } else {
      result[path] = value
    }
  }

  return result
}

/* Compare two leaf audit values, treating null/undefined/empty-string as equivalent */
function valuesAreEqual(a: unknown, b: unknown): boolean {
  const normA = a === null || a === undefined || a === '' ? null : a
  const normB = b === null || b === undefined || b === '' ? null : b
  if (normA === normB) return true
  if (typeof normA === 'object' || typeof normB === 'object') {
    return JSON.stringify(normA) === JSON.stringify(normB)
  }
  return false
}

interface AuditDiffRow {
  path: string
  group: string | null
  label: string
  before: unknown
  after: unknown
  changed: boolean
}

/* Partition flattened old/new audit payloads into changed and unchanged leaf rows */
function buildAuditDiffRows(entry: AuditLog): {
  changedRows: AuditDiffRow[]
  unchangedRows: AuditDiffRow[]
} {
  const flatOld = flattenAuditObject(entry.old_values)
  const flatNew = flattenAuditObject(entry.new_values)
  const paths = Array.from(new Set([...Object.keys(flatOld), ...Object.keys(flatNew)]))

  const changedRows: AuditDiffRow[] = []
  const unchangedRows: AuditDiffRow[] = []

  for (const path of paths) {
    const before = flatOld[path]
    const after = flatNew[path]
    const segments = path.split('.')
    const leaf = segments[segments.length - 1] ?? path
    const parents = segments.slice(0, -1).map(formatFieldName)
    const row: AuditDiffRow = {
      path,
      group: parents.length > 0 ? parents.join(' › ') : null,
      label: formatFieldName(leaf),
      before,
      after,
      changed: !valuesAreEqual(before, after),
    }

    if (row.changed) {
      changedRows.push(row)
    } else {
      unchangedRows.push(row)
    }
  }

  return { changedRows, unchangedRows }
}

/* Format primitive or array audit values cleanly for display */
function formatFieldValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) {
    if (value.length === 0) return '—'
    return value.map(formatFieldValue).join(', ')
  }
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

/* Render formatted field value with an inline color swatch for hex codes */
function AuditFieldValue({ value }: { value: unknown }) {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) {
    const hex = value.trim().toUpperCase()
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs">
        <span
          aria-hidden="true"
          className="size-3 shrink-0 rounded-[3px] border border-border/80"
          style={{ backgroundColor: hex }}
        />
        <span>{hex}</span>
      </span>
    )
  }

  return <>{formatFieldValue(value)}</>
}

/* Build a concise single-line change summary for the table row using only changed fields */
function summarizeChangeFields(entry: AuditLog): string {
  const { changedRows } = buildAuditDiffRows(entry)
  if (changedRows.length === 0) return '—'
  const visible = changedRows
    .slice(0, 2)
    .map((row) => row.label)
    .join(', ')
  return changedRows.length > 2 ? `${visible} +${changedRows.length - 2} more` : visible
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
  const [showUnchanged, setShowUnchanged] = useState(false)

  useEffect(() => {
    setShowUnchanged(false)
  }, [entry?.id])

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

  const { changedRows, unchangedRows } = buildAuditDiffRows(entry)
  const visibleRows = showUnchanged ? [...changedRows, ...unchangedRows] : changedRows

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
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-medium text-muted-foreground">Recorded Changes</h3>
                {changedRows.length > 0 && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                    {changedRows.length} changed
                  </span>
                )}
              </div>
              {unchangedRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowUnchanged((prev) => !prev)}
                  className="cursor-pointer rounded px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showUnchanged
                    ? 'Hide unchanged'
                    : `Show ${unchangedRows.length} unchanged`}
                </button>
              )}
            </div>

            {visibleRows.length === 0 ? (
              <p className="rounded-lg border border-border/70 bg-muted/20 px-3.5 py-3 text-xs text-muted-foreground">
                {unchangedRows.length > 0
                  ? 'No field values changed in this event.'
                  : 'No field changes were recorded for this event.'}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full table-fixed border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border bg-muted/35 text-xs font-medium text-muted-foreground">
                      <th scope="col" className="w-[38%] px-3.5 py-2">
                        Field
                      </th>
                      <th scope="col" className="w-[31%] px-3.5 py-2">
                        Before
                      </th>
                      <th scope="col" className="w-[31%] px-3.5 py-2">
                        After
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {visibleRows.map((row) => (
                      <tr key={row.path} className={cn(!row.changed && 'bg-muted/15 opacity-70')}>
                        <td className="px-3.5 py-2 align-top break-words">
                          {row.group && (
                            <span className="block text-[11px] leading-tight text-muted-foreground">
                              {row.group}
                            </span>
                          )}
                          <span className="font-medium text-foreground">{row.label}</span>
                        </td>
                        <td className="px-3.5 py-2 align-top break-words text-muted-foreground">
                          <AuditFieldValue value={row.before} />
                        </td>
                        <td className="px-3.5 py-2 align-top break-words text-foreground">
                          <AuditFieldValue value={row.after} />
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
  const [perPage, setPerPage] = useState(10)
  const [selectedEntry, setSelectedEntry] = useState<AuditLog | null>(null)

  const auditQuery = useQuery({
    queryKey: ['admin', 'audit-logs', { action, userId, fromDate, toDate, page, perPage }],
    queryFn: () =>
      auditApi.list({
        action: action || undefined,
        user_id: userId ? Number(userId) : undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
        page,
        per_page: perPage,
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
        sortable: true,
        sortValue: (entry) => entry.created_at ?? '',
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
        sortable: true,
        sortValue: (entry) => entry.actor?.name ?? 'System',
        className: 'max-w-[140px] truncate font-medium text-foreground',
        render: (entry) => (
          <span className="block truncate">{entry.actor?.name ?? 'System'}</span>
        ),
      },
      {
        key: 'action',
        header: 'Action',
        sortable: true,
        sortValue: (entry) => formatActionLabel(entry.action),
        className: 'whitespace-nowrap',
        render: (entry) => <AuditActionBadge action={entry.action} />,
      },
      {
        key: 'details',
        header: 'Reason & Changes',
        className: 'max-w-[360px]',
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
    <div className="flex flex-col gap-3 sm:h-[calc(100dvh-5.5rem)]">
      <div className="shrink-0">
        <PageHeader
          title="Audit Log"
          description="Read-only record of all administrative actions, attendance corrections, and system changes for accountability and traceability."
          actions={
            meta ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums">
                <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
                {meta.total} {meta.total === 1 ? 'record' : 'records'}
              </span>
            ) : undefined
          }
        />
      </div>

      {/* Unified compact filter toolbar and scrollable audit table card */}
      <section className="flex min-h-[260px] flex-1 flex-col overflow-hidden rounded-xl border border-border/80 bg-card">
        <div
          role="region"
          aria-label="Filter audit logs"
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border/60 bg-card px-3.5 py-2.5"
        >
          <div>
            <label htmlFor="audit-action-filter" className="sr-only">
              Action
            </label>
            <select
              id="audit-action-filter"
              value={action}
              onChange={(event) => {
                setAction(event.target.value)
                setPage(1)
              }}
              className="h-8 cursor-pointer rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground transition-colors focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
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
            <label htmlFor="audit-admin-filter" className="sr-only">
              Administrator
            </label>
            <select
              id="audit-admin-filter"
              value={userId}
              onChange={(event) => {
                setUserId(event.target.value)
                setPage(1)
              }}
              className="h-8 cursor-pointer rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground transition-colors focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <option value="">All admins</option>
              {admins.map((admin) => (
                <option key={admin.id} value={admin.id}>
                  {admin.name}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex items-center gap-1.5">
            <label
              htmlFor="audit-from-date"
              className="text-xs font-medium text-muted-foreground"
            >
              From
            </label>
            <input
              id="audit-from-date"
              type="date"
              aria-label="From Date"
              max={toDate || undefined}
              value={fromDate}
              onChange={(event) => handleFromDateChange(event.target.value)}
              className="h-8 rounded-lg border border-border/80 bg-background px-2 text-xs text-foreground tabular-nums transition-colors focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            />
          </div>

          <div className="inline-flex items-center gap-1.5">
            <label
              htmlFor="audit-to-date"
              className="text-xs font-medium text-muted-foreground"
            >
              To
            </label>
            <input
              id="audit-to-date"
              type="date"
              aria-label="To Date"
              min={fromDate || undefined}
              value={toDate}
              onChange={(event) => {
                setToDate(event.target.value)
                setPage(1)
              }}
              className="h-8 rounded-lg border border-border/80 bg-background px-2 text-xs text-foreground tabular-nums transition-colors focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            />
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>

        <DataTable
          columns={columns}
          data={logs}
          rowKey={(entry) => entry.id}
          density="compact"
          fillHeight
          isLoading={auditQuery.isLoading}
          error={errorMessage}
          onRetry={() => void auditQuery.refetch()}
          onRowClick={(entry) => setSelectedEntry(entry)}
          pagination={meta}
          onPageChange={(nextPage) => setPage(nextPage)}
          perPage={perPage}
          onPerPageChange={(nextPerPage) => {
            setPerPage(nextPerPage)
            setPage(1)
          }}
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
