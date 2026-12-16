import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Building2,
  CheckCircle2,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Search,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { EmptyState } from '@/components/common/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { officesApi } from '@/lib/api/endpoints/offices'
import { ApiError } from '@/lib/api/errors'
import type { Office } from '@/types/office'

const INPUT_CLASS =
  'h-9 w-full rounded-lg border border-input bg-card px-3 text-[13px] text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15'

export function OfficesPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [notice, setNotice] = useState<string | null>(null)
  const [pageError, setPageError] = useState<string | null>(null)

  /* Create office modal state */
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)

  /* Rename office modal state */
  const [editTarget, setEditTarget] = useState<Office | null>(null)
  const [editName, setEditName] = useState('')
  const [editError, setEditError] = useState<string | null>(null)

  const officesQuery = useQuery({
    queryKey: ['admin', 'offices'],
    queryFn: () => officesApi.listAdmin(),
  })

  const createMutation = useMutation({
    mutationFn: (name: string) => officesApi.create({ name }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'offices'] })
      void queryClient.invalidateQueries({ queryKey: ['public', 'offices'] })
      setNotice(`Added "${created.name}".`)
      setCreateOpen(false)
      setNewName('')
      setCreateError(null)
    },
    onError: (err) => {
      setCreateError(err instanceof ApiError ? err.message : 'Failed to create office.')
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ officeId, name, is_active }: { officeId: number; name?: string; is_active?: boolean }) =>
      officesApi.update(officeId, { name, is_active }),
    onSuccess: (updated, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'offices'] })
      void queryClient.invalidateQueries({ queryKey: ['public', 'offices'] })
      setPageError(null)
      if (vars.name !== undefined) {
        setNotice(`Renamed office to "${updated.name}".`)
        setEditTarget(null)
        setEditName('')
        setEditError(null)
      } else if (vars.is_active !== undefined) {
        setNotice(
          updated.is_active
            ? `Activated "${updated.name}".`
            : `Deactivated "${updated.name}". It is now hidden from registration.`,
        )
      }
    },
    onError: (err, vars) => {
      const msg = err instanceof ApiError ? err.message : 'Failed to update office.'
      if (vars.name !== undefined) {
        setEditError(msg)
      } else {
        setPageError(msg)
      }
    },
  })

  const filteredOffices = useMemo(() => {
    const items = officesQuery.data ?? []
    const q = search.trim().toLowerCase()
    return items.filter((office) => {
      if (statusFilter === 'active' && !office.is_active) return false
      if (statusFilter === 'inactive' && office.is_active) return false
      if (q && !office.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [officesQuery.data, search, statusFilter])

  const activeCount = (officesQuery.data ?? []).filter((o) => o.is_active).length
  const totalCount = (officesQuery.data ?? []).length

  return (
    <div className="space-y-5">
      <PageHeader
        title="Offices & Divisions"
        description="Manage DSWD Region 10 offices available during intern registration. Deactivating an office hides it from new registrations while preserving existing intern assignments."
        actions={
          <Button
            size="sm"
            className="cursor-pointer"
            onClick={() => {
              setCreateError(null)
              setNewName('')
              setCreateOpen(true)
            }}
          >
            <Plus className="size-3.5" />
            Add Office
          </Button>
        }
      />

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="cursor-pointer rounded p-0.5 hover:bg-emerald-100"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {pageError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs font-medium text-destructive"
        >
          <span>{pageError}</span>
          <button
            type="button"
            onClick={() => setPageError(null)}
            aria-label="Dismiss error"
            className="cursor-pointer rounded p-0.5 hover:bg-destructive/10"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Search and status filter toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 shadow-surface">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search offices..."
            className={`${INPUT_CLASS} pl-8`}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground tabular-nums">
            {activeCount} active / {totalCount} total
          </span>
          <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
            {(['all', 'active', 'inactive'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`cursor-pointer rounded-md px-2.5 py-1 font-medium capitalize transition-colors ${
                  statusFilter === tab
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Offices table */}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
        {officesQuery.isPending ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-10 animate-pulse rounded-lg bg-muted/60" />
            ))}
          </div>
        ) : filteredOffices.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No offices found"
            description={
              search || statusFilter !== 'all'
                ? 'Try adjusting your search or status filter.'
                : 'Add an office to make it available for intern registration.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-border bg-muted/30 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Office / Division</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Assigned Interns</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Status</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filteredOffices.map((office) => (
                  <tr key={office.id} className="transition-colors hover:bg-muted/20">
                    <td className="px-4 py-3 font-medium text-foreground">{office.name}</td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">
                      {office.interns_count ?? 0}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={office.is_active ? 'default' : 'secondary'}>
                        {office.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 cursor-pointer px-2.5 text-xs"
                          onClick={() => {
                            setEditError(null)
                            setEditTarget(office)
                            setEditName(office.name)
                          }}
                        >
                          <Pencil className="size-3" />
                          Rename
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={updateMutation.isPending}
                          className={`h-7 cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed ${
                            office.is_active
                              ? 'border-amber-300 text-amber-700 hover:bg-amber-50'
                              : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                          }`}
                          onClick={() =>
                            updateMutation.mutate({
                              officeId: office.id,
                              is_active: !office.is_active,
                            })
                          }
                        >
                          {office.is_active ? (
                            <>
                              <PowerOff className="size-3" />
                              Deactivate
                            </>
                          ) : (
                            <>
                              <Power className="size-3" />
                              Activate
                            </>
                          )}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Office Dialog */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-office-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-xl">
            <h2 id="create-office-title" className="text-sm font-semibold text-foreground">
              Add Office / Division
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              New offices are active immediately and appear in the intern registration dropdown.
            </p>
            <form
              className="mt-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                if (!newName.trim()) {
                  setCreateError('Office name is required.')
                  return
                }
                createMutation.mutate(newName.trim())
              }}
            >
              <div>
                <label htmlFor="new-office-name" className="mb-1 block text-xs font-medium text-foreground">
                  Office / Division Name
                </label>
                <input
                  id="new-office-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Regional ICT Management Section"
                  className={INPUT_CLASS}
                  autoFocus
                />
                {createError && <p className="mt-1 text-xs font-medium text-destructive">{createError}</p>}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="cursor-pointer"
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={createMutation.isPending}
                  className="cursor-pointer disabled:cursor-not-allowed"
                >
                  {createMutation.isPending ? 'Saving...' : 'Add Office'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename Office Dialog */}
      {editTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-office-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-xl">
            <h2 id="rename-office-title" className="text-sm font-semibold text-foreground">
              Rename Office / Division
            </h2>
            <form
              className="mt-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                if (!editName.trim()) {
                  setEditError('Office name is required.')
                  return
                }
                updateMutation.mutate({ officeId: editTarget.id, name: editName.trim() })
              }}
            >
              <div>
                <label htmlFor="edit-office-name" className="mb-1 block text-xs font-medium text-foreground">
                  Office / Division Name
                </label>
                <input
                  id="edit-office-name"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className={INPUT_CLASS}
                  autoFocus
                />
                {editError && <p className="mt-1 text-xs font-medium text-destructive">{editError}</p>}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="cursor-pointer"
                  onClick={() => setEditTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={updateMutation.isPending}
                  className="cursor-pointer disabled:cursor-not-allowed"
                >
                  {updateMutation.isPending ? 'Saving...' : 'Save Name'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
