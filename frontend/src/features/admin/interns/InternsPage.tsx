import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, ArchiveRestore, CheckCircle2, Settings2, Users, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import {
  DataTable,
  type DataTableColumn,
  type DataTableFilter,
} from '@/components/common/DataTable'
import { RowActionsMenu } from '@/components/common/RowActionsMenu'
import { StatusBadge } from '@/components/common/StatusBadge'
import { PageHeader } from '@/components/layout/PageHeader'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { internsApi } from '@/lib/api/endpoints/interns'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDate } from '@/lib/date/manila'
import type { AccountStatus, OjtStatus, User } from '@/types/auth'

type AccountFilterValue = Extract<AccountStatus, 'active' | 'disabled'>

function formatFullName(user: User): string {
  const profile = user.intern_profile
  if (!profile) return user.name
  const middle = profile.middle_name ? ` ${profile.middle_name}` : ''
  return `${profile.last_name}, ${profile.first_name}${middle}`
}

function getInitials(user: User): string {
  const profile = user.intern_profile
  if (profile) {
    return `${profile.first_name[0] ?? ''}${profile.last_name[0] ?? ''}`.toUpperCase()
  }
  const parts = user.name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'IN'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function InternsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [accountStatuses, setAccountStatuses] = useState<string[]>([])
  const [ojtStatuses, setOjtStatuses] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [notice, setNotice] = useState<string | null>(null)
  const [statusTarget, setStatusTarget] = useState<{
    intern: User
    nextStatus: AccountFilterValue
  } | null>(null)
  const [statusReason, setStatusReason] = useState('')
  const [statusError, setStatusError] = useState<string | null>(null)

  /* Debounce search input before triggering API requests */
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  /* Map single-option filter selections to backend query params */
  const accountParam =
    accountStatuses.length === 1 ? (accountStatuses[0] as AccountFilterValue) : undefined
  const ojtParam = ojtStatuses.length === 1 ? (ojtStatuses[0] as OjtStatus) : undefined
  const hasActiveFilters = Boolean(
    debouncedSearch || accountStatuses.length > 0 || ojtStatuses.length > 0,
  )

  const queryParams = {
    search: debouncedSearch || undefined,
    account_status: accountParam,
    ojt_status: ojtParam,
    page,
    per_page: 15,
  }

  const internsQuery = useQuery({
    queryKey: ['admin', 'interns', queryParams],
    queryFn: () => internsApi.list(queryParams),
  })

  /* Archive (disable) or restore (activate) an intern account with required audit reason */
  const statusMutation = useMutation({
    mutationFn: ({
      internId,
      nextStatus,
      reason,
    }: {
      internId: number
      nextStatus: AccountFilterValue
      reason: string
    }) =>
      internsApi.updateStatus(internId, {
        account_status: nextStatus,
        reason,
      }),
    onSuccess: (updated, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'interns'] })
      setNotice(
        variables.nextStatus === 'disabled'
          ? `Archived ${updated.name}.`
          : `Restored ${updated.name} to active.`,
      )
      setStatusTarget(null)
      setStatusReason('')
      setStatusError(null)
    },
    onError: (err) => {
      setStatusError(err instanceof ApiError ? err.message : 'Failed to update intern status.')
    },
  })

  const clearFilters = () => {
    setSearchInput('')
    setDebouncedSearch('')
    setAccountStatuses([])
    setOjtStatuses([])
    setPage(1)
  }

  /* Single-select filter dropdown chips rendered inside the global DataTable toolbar */
  const filters = useMemo<DataTableFilter[]>(
    () => [
      {
        key: 'account_status',
        label: 'Account',
        mode: 'single',
        options: [
          { label: 'Active', value: 'active' },
          { label: 'Disabled', value: 'disabled' },
        ],
        selected: accountStatuses,
        onChange: (next) => {
          setAccountStatuses(next)
          setPage(1)
        },
      },
      {
        key: 'ojt_status',
        label: 'OJT Status',
        mode: 'single',
        options: [
          { label: 'Ongoing', value: 'ongoing' },
          { label: 'Completed', value: 'completed' },
        ],
        selected: ojtStatuses,
        onChange: (next) => {
          setOjtStatuses(next)
          setPage(1)
        },
      },
    ],
    [accountStatuses, ojtStatuses],
  )

  /* Sortable column definitions for the Interns directory (Option B: OJT Status primary, Disabled exception inline) */
  const columns = useMemo<DataTableColumn<User>[]>(
    () => [
      {
        key: 'name',
        header: 'Intern',
        sortable: true,
        sortValue: (row) => formatFullName(row),
        render: (row) => {
          const isArchived = row.account_status === 'disabled'
          const internCode = row.intern_profile?.intern_code
          return (
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar size="sm" className="ring-1 ring-border/70">
                <AvatarFallback className="bg-primary/8 text-[10px] font-semibold text-primary">
                  {getInitials(row)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Link
                    to={`/admin/interns/${row.id}`}
                    onClick={(event) => event.stopPropagation()}
                    className="truncate rounded-xs text-[13px] font-medium text-foreground transition-colors hover:text-primary group-hover/row:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {formatFullName(row)}
                  </Link>
                  {isArchived && <StatusBadge status="disabled" />}
                </div>
                <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  {internCode && (
                    <>
                      <span className="shrink-0 font-mono tabular-nums">{internCode}</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span className="truncate">{row.email}</span>
                </div>
              </div>
            </div>
          )
        },
      },
      {
        key: 'school',
        header: 'School & Course',
        sortable: true,
        sortValue: (row) => row.intern_profile?.school ?? '',
        render: (row) => (
          <div className="min-w-0 max-w-[260px]">
            <p
              title={row.intern_profile?.school ?? undefined}
              className="truncate text-[13px] text-foreground"
            >
              {row.intern_profile?.school ?? '—'}
            </p>
            <p
              title={row.intern_profile?.course ?? undefined}
              className="truncate text-xs text-muted-foreground"
            >
              {row.intern_profile?.course ?? '—'}
            </p>
          </div>
        ),
      },
      {
        key: 'hours',
        header: 'OJT Hours',
        sortable: true,
        sortValue: (row) => row.intern_profile?.required_hours ?? 0,
        className: 'whitespace-nowrap tabular-nums',
        render: (row) => (
          <div>
            <p className="text-[13px] font-medium text-foreground">
              {row.intern_profile ? `${row.intern_profile.required_hours} hrs` : '—'}
            </p>
            <p className="text-xs text-muted-foreground">
              {row.intern_profile?.start_date
                ? `Started ${formatManilaDate(row.intern_profile.start_date)}`
                : '—'}
            </p>
          </div>
        ),
      },
      {
        key: 'ojt_status',
        header: 'OJT Status',
        sortable: true,
        sortValue: (row) => row.intern_profile?.ojt_status ?? '',
        className: 'whitespace-nowrap',
        render: (row) =>
          row.intern_profile ? (
            <StatusBadge status={row.intern_profile.ojt_status} />
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          ),
      },
      {
        key: 'action',
        header: '',
        align: 'right',
        headerClassName: 'w-12',
        className: 'w-12 whitespace-nowrap',
        render: (row) => {
          const isArchived = row.account_status === 'disabled'
          return (
            <RowActionsMenu
              label={`Actions for ${formatFullName(row)}`}
              groups={[
                {
                  key: 'record',
                  label: 'Record',
                  items: [
                    {
                      key: 'manage',
                      label: 'Manage intern',
                      icon: Settings2,
                      to: `/admin/interns/${row.id}`,
                    },
                  ],
                },
                {
                  key: 'account',
                  label: 'Account',
                  items: [
                    isArchived
                      ? {
                          key: 'restore',
                          label: 'Restore intern',
                          icon: ArchiveRestore,
                          onClick: () => {
                            setStatusError(null)
                            setStatusReason('')
                            setStatusTarget({ intern: row, nextStatus: 'active' })
                          },
                        }
                      : {
                          key: 'archive',
                          label: 'Archive',
                          icon: Archive,
                          destructive: true,
                          onClick: () => {
                            setStatusError(null)
                            setStatusReason('')
                            setStatusTarget({ intern: row, nextStatus: 'disabled' })
                          },
                        },
                  ],
                },
              ]}
            />
          )
        },
      },
    ],
    [],
  )

  const totalInterns = internsQuery.data?.meta.total

  return (
    <div className="space-y-6">
      <PageHeader
        title="Interns"
        description="Search approved interns, update profile details, and manage account access."
        actions={
          totalInterns !== undefined ? (
            <Badge
              variant="outline"
              className="h-7 gap-1.5 rounded-lg bg-card px-2.5 text-xs font-medium tabular-nums text-muted-foreground"
            >
              <Users className="size-3.5 text-primary" aria-hidden="true" />
              <span>
                {totalInterns} {totalInterns === 1 ? 'intern' : 'interns'}
              </span>
            </Badge>
          ) : null
        }
      />

      {/* Transient success banner after archive or restore actions */}
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--status-success)]/30 bg-[var(--status-success)]/8 px-3.5 py-2 text-xs text-[color-mix(in_srgb,var(--status-success)_65%,var(--dswd-navy))]"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-3.5 shrink-0 text-[var(--status-success)]" aria-hidden="true" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="cursor-pointer rounded p-0.5 text-[color-mix(in_srgb,var(--status-success)_65%,var(--dswd-navy))] hover:bg-[var(--status-success)]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Main directory surface powered by the global DataTable component */}
      <section className="overflow-hidden rounded-xl border border-border/80 bg-card">
        <DataTable
          columns={columns}
          data={internsQuery.data?.data ?? []}
          rowKey={(row) => row.id}
          rowClassName={(row) => (row.account_status === 'disabled' ? 'bg-muted/25' : undefined)}
          isLoading={internsQuery.isPending}
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder="Search interns..."
          filters={filters}
          onResetFilters={clearFilters}
          error={
            internsQuery.isError
              ? internsQuery.error instanceof ApiError
                ? internsQuery.error.message
                : 'Could not load intern records.'
              : null
          }
          onRetry={() => void internsQuery.refetch()}
          onRowClick={(row) => navigate(`/admin/interns/${row.id}`)}
          emptyTitle={hasActiveFilters ? 'No matching interns' : 'No interns yet'}
          emptyDescription={
            hasActiveFilters
              ? 'Adjust your search term or status filters.'
              : 'Approved registrations will appear here automatically.'
          }
          emptyAction={
            hasActiveFilters ? (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : (
              <Link
                to="/admin/registrations"
                className="text-xs font-medium text-primary hover:underline"
              >
                Go to Registrations
              </Link>
            )
          }
          pagination={internsQuery.data?.meta}
          onPageChange={setPage}
        />
      </section>

      {/* Audit-logged confirmation dialog for archiving or restoring an intern */}
      <ConfirmDialog
        open={statusTarget !== null}
        title={statusTarget?.nextStatus === 'disabled' ? 'Archive intern' : 'Restore intern'}
        variant={statusTarget?.nextStatus === 'disabled' ? 'destructive' : 'default'}
        description={
          statusTarget ? (
            statusTarget.nextStatus === 'disabled' ? (
              <>
                Archive{' '}
                <span className="font-medium text-foreground">
                  {formatFullName(statusTarget.intern)}
                </span>
                ? Their account will be disabled and they will no longer be able to sign in.
              </>
            ) : (
              <>
                Restore{' '}
                <span className="font-medium text-foreground">
                  {formatFullName(statusTarget.intern)}
                </span>{' '}
                to active status so they can sign in again?
              </>
            )
          ) : null
        }
        confirmLabel={statusTarget?.nextStatus === 'disabled' ? 'Archive intern' : 'Restore intern'}
        isPending={statusMutation.isPending}
        error={statusError}
        reason={{
          label: 'Audit reason',
          placeholder:
            statusTarget?.nextStatus === 'disabled'
              ? 'Explain why this intern is being archived...'
              : 'Explain why this intern is being restored...',
          value: statusReason,
          onChange: setStatusReason,
          required: true,
          minLength: 5,
        }}
        onCancel={() => {
          setStatusTarget(null)
          setStatusReason('')
          setStatusError(null)
        }}
        onConfirm={() => {
          if (statusTarget) {
            statusMutation.mutate({
              internId: statusTarget.intern.id,
              nextStatus: statusTarget.nextStatus,
              reason: statusReason.trim(),
            })
          }
        }}
      />
    </div>
  )
}
