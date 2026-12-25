import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Eye, Pencil, Plus, X } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { DataTable, type DataTableColumn } from '@/components/common/DataTable'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  formatHours,
  formatWorkingDays,
  WEEKDAYS,
} from '@/features/admin/schedules/scheduleFormatters'
import {
  ActiveScheduleBadge,
  ViewScheduleDetails,
} from '@/features/admin/schedules/ViewScheduleDetails'
import { schedulesApi } from '@/lib/api/endpoints/schedules'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDate } from '@/lib/date/manila'
import { cn } from '@/lib/utils'
import type { CreateSchedulePayload, UpdateSchedulePayload, WorkSchedule } from '@/types/schedule'

interface ScheduleFormState {
  name: string
  effective_from: string
  working_days: number[]
  morning_in_opens: string
  morning_in_late_after: string
  morning_out_opens: string
  morning_out_closes: string
  afternoon_in_opens: string
  afternoon_start: string
  afternoon_in_late_after: string
  afternoon_out_opens: string
  day_closes: string
  grace_minutes: string
  min_scan_gap_minutes: string
  required_hours_per_day: string
  max_hours_per_day: string
  reason: string
}

/* Return today's YYYY-MM-DD date string in Asia/Manila */
function getTodayManilaDate(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  return formatter.format(new Date())
}

/* Seed the schedule form from the active schedule or sensible defaults */
function buildInitialForm(
  base?: WorkSchedule,
  mode: 'create' | 'edit' = 'create',
): ScheduleFormState {
  return {
    name: mode === 'edit' && base ? base.name : '',
    effective_from: mode === 'edit' && base ? base.effective_from : getTodayManilaDate(),
    working_days: base?.working_days ?? [1, 2, 3, 4],
    morning_in_opens: base?.morning_in_opens ?? '07:00',
    morning_in_late_after: base?.morning_in_late_after ?? '08:00',
    morning_out_opens: base?.morning_out_opens ?? '12:00',
    morning_out_closes: base?.morning_out_closes ?? '12:20',
    afternoon_in_opens: base?.afternoon_in_opens ?? '12:45',
    afternoon_start: base?.afternoon_start ?? '13:00',
    afternoon_in_late_after: base?.afternoon_in_late_after ?? '13:15',
    afternoon_out_opens: base?.afternoon_out_opens ?? '18:00',
    day_closes: base?.day_closes ?? '19:00',
    grace_minutes: String(base?.grace_minutes ?? 0),
    min_scan_gap_minutes: String(base?.min_scan_gap_minutes ?? 2),
    required_hours_per_day: String(
      base ? Number((base.required_minutes_per_day / 60).toFixed(2)) : 10,
    ),
    max_hours_per_day:
      base?.max_minutes_per_day !== null && base?.max_minutes_per_day !== undefined
        ? String(Number((base.max_minutes_per_day / 60).toFixed(2)))
        : '10',
    reason: '',
  }
}

const INPUT_CLASS =
  'h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/30'

const TIME_INPUT_CLASS =
  'h-8 w-36 shrink-0 rounded-md border border-input bg-card px-2.5 text-sm text-foreground tabular-nums transition-colors focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/30'

export function SchedulesPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [formMode, setFormMode] = useState<'closed' | 'create' | 'edit'>('closed')
  const [editingSchedule, setEditingSchedule] = useState<WorkSchedule | null>(null)
  const [selectedSchedule, setSelectedSchedule] = useState<WorkSchedule | null>(null)
  const [form, setForm] = useState<ScheduleFormState>(() => buildInitialForm())
  const [formError, setFormError] = useState<string | null>(null)
  const [perPage, setPerPage] = useState(10)
  const [notice, setNotice] = useState<string | null>(null)

  const schedulesQuery = useQuery({
    queryKey: ['admin', 'schedules', { page, perPage }],
    queryFn: () => schedulesApi.list({ page, per_page: perPage }),
    placeholderData: keepPreviousData,
  })

  const schedules = schedulesQuery.data?.data ?? []
  const currentScheduleId = schedulesQuery.data?.current_schedule_id ?? null
  const activeSchedule =
    schedules.find((item) => item.id === currentScheduleId) ?? schedules[0] ?? null
  const meta = schedulesQuery.data?.meta
  const loadError = schedulesQuery.isError
    ? schedulesQuery.error instanceof ApiError
      ? schedulesQuery.error.message
      : 'Unable to load work schedules.'
    : null

  /* Create a new immutable schedule version effective from a chosen Manila date */
  const createMutation = useMutation({
    mutationFn: (payload: CreateSchedulePayload) => schedulesApi.create(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'schedules'] })
      setFormMode('closed')
      setEditingSchedule(null)
      setFormError(null)
      setNotice(
        `Created schedule version "${created.name}" effective ${formatManilaDate(created.effective_from)}.`,
      )
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const firstFieldError = Object.values(err.errors ?? {})[0]?.[0]
        setFormError(firstFieldError ?? err.message)
        return
      }
      setFormError('Failed to save schedule version.')
    },
  })

  /* Update the currently active schedule in place with audit logging */
  const updateMutation = useMutation({
    mutationFn: ({
      scheduleId,
      payload,
    }: {
      scheduleId: number
      payload: UpdateSchedulePayload
    }) => schedulesApi.update(scheduleId, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'schedules'] })
      setFormMode('closed')
      setEditingSchedule(null)
      setFormError(null)
      setNotice(`Updated current schedule "${updated.name}".`)
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const firstFieldError = Object.values(err.errors ?? {})[0]?.[0]
        setFormError(firstFieldError ?? err.message)
        return
      }
      setFormError('Failed to update current schedule.')
    },
  })

  const closeForm = () => {
    setFormMode('closed')
    setEditingSchedule(null)
    setFormError(null)
  }

  const openCreateForm = () => {
    setEditingSchedule(null)
    setForm(buildInitialForm(activeSchedule ?? undefined, 'create'))
    setFormError(null)
    setFormMode('create')
  }

  const openEditForm = (schedule: WorkSchedule) => {
    setSelectedSchedule(null)
    setEditingSchedule(schedule)
    setForm(buildInitialForm(schedule, 'edit'))
    setFormError(null)
    setFormMode('edit')
  }

  const toggleWorkingDay = (day: number) => {
    setForm((prev) => {
      const exists = prev.working_days.includes(day)
      const next = exists
        ? prev.working_days.filter((d) => d !== day)
        : [...prev.working_days, day].sort((a, b) => a - b)
      return { ...prev, working_days: next }
    })
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)

    if (form.working_days.length === 0) {
      setFormError('Select at least one working day.')
      return
    }

    const requiredMinutes = Math.round(Number(form.required_hours_per_day) * 60)
    const maxMinutes =
      form.max_hours_per_day.trim() === '' ? null : Math.round(Number(form.max_hours_per_day) * 60)

    if (!Number.isFinite(requiredMinutes) || requiredMinutes < 60) {
      setFormError('Required daily hours must be at least 1 hour.')
      return
    }

    const sharedPayload: UpdateSchedulePayload = {
      name: form.name.trim(),
      working_days: form.working_days,
      morning_in_opens: form.morning_in_opens,
      morning_in_late_after: form.morning_in_late_after,
      morning_out_opens: form.morning_out_opens,
      morning_out_closes: form.morning_out_closes,
      afternoon_in_opens: form.afternoon_in_opens,
      afternoon_start: form.afternoon_start,
      afternoon_in_late_after: form.afternoon_in_late_after,
      afternoon_out_opens: form.afternoon_out_opens,
      day_closes: form.day_closes,
      grace_minutes: Number(form.grace_minutes) || 0,
      min_scan_gap_minutes: Number(form.min_scan_gap_minutes) || 0,
      required_minutes_per_day: requiredMinutes,
      max_minutes_per_day: maxMinutes,
      reason: form.reason.trim() || null,
    }

    if (formMode === 'edit' && editingSchedule) {
      updateMutation.mutate({
        scheduleId: editingSchedule.id,
        payload: sharedPayload,
      })
      return
    }

    createMutation.mutate({
      ...sharedPayload,
      effective_from: form.effective_from,
    })
  }

  const isEditing = formMode === 'edit'
  const isSaving = createMutation.isPending || updateMutation.isPending

  /* Distilled table columns: only essential scan fields; full window details live in the View modal */
  const columns = useMemo<DataTableColumn<WorkSchedule>[]>(
    () => [
      {
        key: 'name',
        header: 'Version',
        sortable: true,
        sortValue: (row) => row.name,
        render: (row) => (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{row.name}</span>
            {row.id === currentScheduleId && <ActiveScheduleBadge />}
          </div>
        ),
      },
      {
        key: 'effective_from',
        header: 'Effective From',
        sortable: true,
        sortValue: (row) => row.effective_from,
        className: 'whitespace-nowrap tabular-nums text-foreground',
        render: (row) => formatManilaDate(row.effective_from),
      },
      {
        key: 'working_days',
        header: 'Working Days',
        className: 'whitespace-nowrap text-muted-foreground',
        render: (row) => formatWorkingDays(row.working_days),
      },
      {
        key: 'required_minutes_per_day',
        header: 'Daily Target',
        align: 'right',
        sortable: true,
        sortValue: (row) => row.required_minutes_per_day,
        className: 'whitespace-nowrap tabular-nums text-foreground',
        render: (row) => formatHours(row.required_minutes_per_day),
      },
      {
        key: 'actions',
        header: '',
        align: 'right',
        headerClassName: 'w-36',
        className: 'whitespace-nowrap',
        render: (row) => (
          <div className="flex items-center justify-end gap-1">
            {row.id === currentScheduleId && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={(event) => {
                  event.stopPropagation()
                  openEditForm(row)
                }}
                aria-label={`Edit current schedule ${row.name}`}
                className="cursor-pointer text-primary hover:bg-primary/10 hover:text-primary"
              >
                <Pencil className="size-3.5" />
                Edit
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={(event) => {
                event.stopPropagation()
                setSelectedSchedule(row)
              }}
              aria-label={`View details for ${row.name}`}
              className="cursor-pointer text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Eye className="size-3.5" />
              View
            </Button>
          </div>
        ),
      },
    ],
    [currentScheduleId],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Work Schedules"
        description="Manage versioned attendance windows and working days. Past versions remain read-only."
        actions={
          <Button
            type="button"
            onClick={openCreateForm}
            className="cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="size-4" />
            New Schedule Version
          </Button>
        }
      />

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--status-success)]/30 bg-[var(--status-success)]/10 px-4 py-3 text-sm text-[color-mix(in_srgb,var(--status-success)_60%,var(--dswd-navy))]"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-[var(--status-success)]" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="cursor-pointer rounded p-1 text-current transition-colors hover:bg-[var(--status-success)]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Dismiss notice"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Create or edit schedule form */}
      {formMode !== 'closed' && (
        <Card className="border-border bg-card shadow-none">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  {isEditing ? 'Edit Current Schedule' : 'Create New Schedule Version'}
                </CardTitle>
                <CardDescription>
                  {isEditing
                    ? 'Updates the currently active schedule in place. Stored past hours stay unchanged; new scans use the updated windows.'
                    : 'Applies starting on the chosen effective date without altering past records.'}
                </CardDescription>
              </div>
              <button
                type="button"
                onClick={closeForm}
                className="cursor-pointer rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Close form"
              >
                <X className="size-4" />
              </button>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[var(--status-danger)]/30 bg-[var(--status-danger)]/10 px-3 py-2 text-sm text-[color-mix(in_srgb,var(--status-danger)_75%,var(--dswd-navy))]"
                >
                  {formError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="schedule-name"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Version Name
                  </label>
                  <input
                    id="schedule-name"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="e.g., Standard Mon–Fri 8h Schedule"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label
                    htmlFor="schedule-effective-from"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Effective From (Asia/Manila)
                  </label>
                  <input
                    id="schedule-effective-from"
                    type="date"
                    required
                    disabled={isEditing}
                    value={form.effective_from}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, effective_from: e.target.value }))
                    }
                    className={cn(
                      INPUT_CLASS,
                      'tabular-nums',
                      isEditing && 'disabled:cursor-not-allowed disabled:opacity-60',
                    )}
                  />
                </div>
              </div>

              <fieldset>
                <legend className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Working Days
                </legend>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS.map((day) => {
                    const active = form.working_days.includes(day.value)
                    return (
                      <button
                        key={day.value}
                        type="button"
                        onClick={() => toggleWorkingDay(day.value)}
                        aria-pressed={active}
                        className={cn(
                          'cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-muted-foreground hover:bg-muted',
                        )}
                      >
                        {day.short}
                      </button>
                    )
                  })}
                </div>
              </fieldset>

              {/* Morning and afternoon attendance window groups */}
              <div className="grid items-start gap-6 border-t border-border pt-5 lg:grid-cols-2">
                <section className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-foreground">Morning Session</h3>
                  <div className="divide-y divide-border/70 rounded-lg border border-border bg-card">
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <label htmlFor="morning-in-opens" className="text-sm text-muted-foreground">
                        Hours count from
                      </label>
                      <input
                        id="morning-in-opens"
                        type="time"
                        required
                        value={form.morning_in_opens}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, morning_in_opens: e.target.value }))
                        }
                        className={TIME_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <label
                        htmlFor="morning-in-late-after"
                        className="text-sm text-muted-foreground"
                      >
                        Marked late after
                      </label>
                      <input
                        id="morning-in-late-after"
                        type="time"
                        required
                        value={form.morning_in_late_after}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, morning_in_late_after: e.target.value }))
                        }
                        className={TIME_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <label htmlFor="morning-out-opens" className="text-sm text-muted-foreground">
                        Lunch break starts
                      </label>
                      <input
                        id="morning-out-opens"
                        type="time"
                        required
                        value={form.morning_out_opens}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, morning_out_opens: e.target.value }))
                        }
                        className={TIME_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <label
                        htmlFor="morning-out-closes"
                        className="text-sm text-muted-foreground"
                      >
                        On-time out until
                      </label>
                      <input
                        id="morning-out-closes"
                        type="time"
                        required
                        value={form.morning_out_closes}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, morning_out_closes: e.target.value }))
                        }
                        className={TIME_INPUT_CLASS}
                      />
                    </div>
                  </div>
                </section>

                <section className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-foreground">Afternoon Session</h3>
                  <div className="divide-y divide-border/70 rounded-lg border border-border bg-card">
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <label htmlFor="afternoon-in-opens" className="text-sm text-muted-foreground">
                        Time-in opens
                      </label>
                      <input
                        id="afternoon-in-opens"
                        type="time"
                        required
                        value={form.afternoon_in_opens}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, afternoon_in_opens: e.target.value }))
                        }
                        className={TIME_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <label htmlFor="afternoon-start" className="text-sm text-muted-foreground">
                        Hours count from
                      </label>
                      <input
                        id="afternoon-start"
                        type="time"
                        required
                        value={form.afternoon_start}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, afternoon_start: e.target.value }))
                        }
                        className={TIME_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <label
                        htmlFor="afternoon-in-late-after"
                        className="text-sm text-muted-foreground"
                      >
                        Marked late after
                      </label>
                      <input
                        id="afternoon-in-late-after"
                        type="time"
                        required
                        value={form.afternoon_in_late_after}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, afternoon_in_late_after: e.target.value }))
                        }
                        className={TIME_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <label
                        htmlFor="afternoon-out-opens"
                        className="text-sm text-muted-foreground"
                      >
                        Time-out opens
                      </label>
                      <input
                        id="afternoon-out-opens"
                        type="time"
                        required
                        value={form.afternoon_out_opens}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, afternoon_out_opens: e.target.value }))
                        }
                        className={TIME_INPUT_CLASS}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <label htmlFor="day-closes" className="text-sm text-muted-foreground">
                        Scanner closes
                      </label>
                      <input
                        id="day-closes"
                        type="time"
                        required
                        value={form.day_closes}
                        onChange={(e) => setForm((prev) => ({ ...prev, day_closes: e.target.value }))}
                        className={TIME_INPUT_CLASS}
                      />
                    </div>
                  </div>
                </section>
              </div>

              {/* Daily hour targets and scan rules */}
              <section className="space-y-3 border-t border-border pt-5">
                <h3 className="text-sm font-semibold text-foreground">Hours &amp; Rules</h3>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex flex-col justify-end">
                    <label
                      htmlFor="required-hours"
                      className="mb-1.5 block text-xs font-medium text-muted-foreground"
                    >
                      Required Hours / Day
                    </label>
                    <input
                      id="required-hours"
                      type="number"
                      min={1}
                      max={24}
                      step={0.5}
                      required
                      value={form.required_hours_per_day}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, required_hours_per_day: e.target.value }))
                      }
                      className={cn(INPUT_CLASS, 'tabular-nums')}
                    />
                  </div>
                  <div className="flex flex-col justify-end">
                    <label
                      htmlFor="max-hours"
                      className="mb-1.5 block text-xs font-medium text-muted-foreground"
                    >
                      Max Hours / Day
                    </label>
                    <input
                      id="max-hours"
                      type="number"
                      min={1}
                      max={24}
                      step={0.5}
                      value={form.max_hours_per_day}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, max_hours_per_day: e.target.value }))
                      }
                      placeholder="No cap"
                      className={cn(INPUT_CLASS, 'tabular-nums')}
                    />
                  </div>
                  <div className="flex flex-col justify-end">
                    <label
                      htmlFor="grace-minutes"
                      className="mb-1.5 block text-xs font-medium text-muted-foreground"
                    >
                      Grace Period (min)
                    </label>
                    <input
                      id="grace-minutes"
                      type="number"
                      min={0}
                      max={120}
                      required
                      value={form.grace_minutes}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, grace_minutes: e.target.value }))
                      }
                      className={cn(INPUT_CLASS, 'tabular-nums')}
                    />
                  </div>
                  <div className="flex flex-col justify-end">
                    <label
                      htmlFor="min-scan-gap-minutes"
                      className="mb-1.5 block text-xs font-medium text-muted-foreground"
                    >
                      Min Scan Gap (min)
                    </label>
                    <input
                      id="min-scan-gap-minutes"
                      type="number"
                      min={0}
                      max={60}
                      required
                      value={form.min_scan_gap_minutes}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, min_scan_gap_minutes: e.target.value }))
                      }
                      className={cn(INPUT_CLASS, 'tabular-nums')}
                    />
                  </div>
                </div>
              </section>

              <div>
                <label
                  htmlFor="schedule-reason"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Reason / Memo Reference
                </label>
                <input
                  id="schedule-reason"
                  type="text"
                  value={form.reason}
                  onChange={(e) => setForm((prev) => ({ ...prev, reason: e.target.value }))}
                  placeholder="Optional audit note"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closeForm}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSaving}
                  className="cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed"
                >
                  {isSaving
                    ? 'Saving...'
                    : isEditing
                      ? 'Save Changes'
                      : 'Save Schedule Version'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Clean version history table */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <DataTable
          columns={columns}
          data={schedules}
          rowKey={(row) => row.id}
          fillHeight
          isLoading={schedulesQuery.isLoading}
          error={loadError}
          onRetry={() => void schedulesQuery.refetch()}
          onRowClick={(row) => setSelectedSchedule(row)}
          pagination={meta}
          onPageChange={setPage}
          perPage={perPage}
          onPerPageChange={(nextPerPage) => {
            setPerPage(nextPerPage)
            setPage(1)
          }}
          emptyTitle="No schedule versions yet"
          emptyDescription="Create an initial work schedule version to define scan windows and working days."
        />
      </div>

      <ViewScheduleDetails
        schedule={selectedSchedule}
        isCurrent={selectedSchedule !== null && selectedSchedule.id === currentScheduleId}
        onClose={() => setSelectedSchedule(null)}
        onEdit={openEditForm}
      />
    </div>
  )
}
