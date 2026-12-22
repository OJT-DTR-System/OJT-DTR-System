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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { internsApi } from '@/lib/api/endpoints/interns'
import { officesApi } from '@/lib/api/endpoints/offices'
import { ApiError } from '@/lib/api/errors'
import { formatDurationMinutes } from '@/lib/date/manila'
import type { AccountStatus, OjtStatus, User } from '@/types/auth'

type AccountFilterValue = Extract<AccountStatus, 'active' | 'disabled'>

function formatFullName(user: User): string {
  const profile = user.intern_profile
  if (!profile) return user.name
  const middle = profile.middle_name ? ` ${profile.middle_name}` : ''
  return `${profile.last_name}, ${profile.first_name}${middle}`
}

export function InternsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [accountStatuses, setAccountStatuses] = useState<string[]>([])
  const [ojtStatuses, setOjtStatuses] = useState<string[]>([])
  const [officeIds, setOfficeIds] = useState<string[]>([])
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
  const officeParam = officeIds.length === 1 ? Number(officeIds[0]) : undefined
  const hasActiveFilters = Boolean(
    debouncedSearch ||
      accountStatuses.length > 0 ||
      ojtStatuses.length > 0 ||
      officeIds.length > 0,
  )

  const [perPage, setPerPage] = useState(15)

  const queryParams = {
    search: debouncedSearch || undefined,
    account_status: accountParam,
    ojt_status: ojtParam,
    office_id: officeParam,
    page,
    per_page: perPage,
  }

  const officesQuery = useQuery({
    queryKey: ['admin', 'offices'],
    queryFn: () => officesApi.listAdmin(),
    staleTime: 5 * 60 * 1000,
  })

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
    setOfficeIds([])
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
      {
        key: 'office_id',
        label: 'Office',
        mode: 'single',
        options: (officesQuery.data ?? []).map((office) => ({
          label: office.is_active ? office.name : `${office.name} (Inactive)`,
          value: String(office.id),
        })),
        selected: officeIds,
        onChange: (next) => {
          setOfficeIds(next)
          setPage(1)
        },
      },
    ],
    [accountStatuses, ojtStatuses, officeIds, officesQuery.data],
  )

  /* Sortable column definitions for the Interns directory (Option B: OJT Status primary, Disabled exception inline) */
  const columns = useMemo<DataTableColumn<User>[]>(
    () => [
      {
        key: 'name',
        header: 'Intern',
        sortable: true,
        sortValue: (row) => formatFullName(row),
        headerClassName: 'lg:w-[36%]',
        render: (row) => {
          const isArchived = row.account_status === 'disabled'
          return (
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
              <p title={row.email} className="truncate text-xs text-muted-foreground">
                {row.email}
              </p>
            </div>
          )
        },
      },
      {
        key: 'office',
        header: 'Office / Section',
        sortable: true,
        sortValue: (row) => row.intern_profile?.office?.name ?? '',
        headerClassName: 'lg:w-[30%]',
        render: (row) => (
          <div className="min-w-0">
            <p
              title={row.intern_profile?.office?.name ?? undefined}
              className="truncate text-[13px] text-foreground"
            >
              {row.intern_profile?.office?.name ?? 'Unassigned'}
            </p>
            <p
              title={row.intern_profile?.section_unit ?? undefined}
              className="truncate text-xs text-muted-foreground"
            >
              {row.intern_profile?.section_unit || 'Unassigned'}
            </p>
          </div>
        ),
      },
      {
        key: 'hours',
        header: 'OJT Hours',
        sortable: true,
        sortValue: (row) =>
          row.intern_profile?.progress_percent ?? row.intern_profile?.required_hours ?? 0,
        headerClassName: 'lg:w-[190px]',
        className: 'whitespace-nowrap tabular-nums',
        render: (row) => {
          const profile = row.intern_profile
          if (!profile) {
            return <span className="text-xs text-muted-foreground">—</span>
          }

          /* Render completed/required duration from backend minutes with remaining time and percentage */
          const requiredDuration = formatDurationMinutes(profile.required_minutes)
          if (profile.completed_minutes === undefined) {
            return (
              <p
                aria-label={requiredDuration.accessible}
                className="text-[13px] font-medium text-foreground"
              >
                {requiredDuration.short}
              </p>
            )
          }

          const percent = Math.min(100, Math.max(0, profile.progress_percent ?? 0))
          const completedDuration = formatDurationMinutes(profile.completed_minutes)
          const remainingDuration = formatDurationMinutes(profile.remaining_minutes ?? 0)

          return (
            <div>
              <p
                aria-label={`${completedDuration.accessible} of ${requiredDuration.accessible}`}
                className="text-[13px] font-medium text-foreground"
              >
                {completedDuration.short} / {requiredDuration.short}
              </p>
              <p
                aria-label={`${remainingDuration.accessible} left, ${Math.round(percent)} percent`}
                className="text-xs text-muted-foreground"
              >
                {remainingDuration.short} left · {Math.round(percent)}%
              </p>
            </div>
          )
        },
      },
      {
        key: 'ojt_status',
        header: 'OJT Status',
        sortable: true,
        sortValue: (row) => row.intern_profile?.ojt_status ?? '',
        headerClassName: 'lg:w-[130px]',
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
        headerClassName: 'w-16 pr-5',
        className: 'w-16 pr-5 whitespace-nowrap',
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

      {/* Compact intern DTR & OJT completion progress strip (TC-145) */}
      {internsQuery.data?.summary && (
        <section
          aria-label="Intern completion progress"
          data-testid="interns-progress-summary"
          className="grid gap-3 sm:grid-cols-2"
        >
          <div className="flex items-center justify-between rounded-xl border border-border/80 bg-card px-4 py-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Today&apos;s Completed DTR
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {internsQuery.data.summary.today_completed_dtr} /{' '}
                {internsQuery.data.summary.active_interns} Interns
              </p>
            </div>
            <Badge variant="outline" className="tabular-nums text-xs">
              {internsQuery.data.summary.today_incomplete_dtr} incomplete
            </Badge>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border/80 bg-card px-4 py-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                OJT Completed
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {internsQuery.data.summary.completed_ojt} /{' '}
                {internsQuery.data.summary.total_interns} Interns
              </p>
            </div>
            <CheckCircle2
              className="size-5 text-[var(--status-success)]"
              aria-hidden="true"
            />
          </div>
        </section>
      )}

      {/* Main directory surface powered by the global DataTable component */}
      <section className="overflow-hidden rounded-xl border border-border/80 bg-card">
        <DataTable
          columns={columns}
          data={internsQuery.data?.data ?? []}
          rowKey={(row) => row.id}
          fillHeight
          tableClassName="lg:table-fixed"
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
          perPage={perPage}
          onPerPageChange={(nextPerPage) => {
            setPerPage(nextPerPage)
            setPage(1)
          }}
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
