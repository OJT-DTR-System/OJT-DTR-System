import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, CheckCircle2, Clock, History, Plus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { EmptyState } from '@/components/common/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { schedulesApi } from '@/lib/api/endpoints/schedules'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDate, formatManilaDateTime } from '@/lib/date/manila'
import type { CreateSchedulePayload, WorkSchedule } from '@/types/schedule'

const WEEKDAYS = [
  { value: 1, short: 'Mon' },
  { value: 2, short: 'Tue' },
  { value: 3, short: 'Wed' },
  { value: 4, short: 'Thu' },
  { value: 5, short: 'Fri' },
  { value: 6, short: 'Sat' },
  { value: 7, short: 'Sun' },
] as const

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

function getTodayManilaDate(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  return formatter.format(new Date())
}

function buildInitialForm(base?: WorkSchedule): ScheduleFormState {
  return {
    name: '',
    effective_from: getTodayManilaDate(),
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
    min_scan_gap_minutes: String(base?.min_scan_gap_minutes ?? 10),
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

function formatWorkingDays(days: number[]): string {
  return WEEKDAYS.filter((day) => days.includes(day.value))
    .map((day) => day.short)
    .join(', ')
}

function formatMinutesAsHours(minutes: number | null): string {
  if (minutes === null) return 'No cap'
  const hours = minutes / 60
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)}h (${minutes}m)`
}

export function SchedulesPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [form, setForm] = useState<ScheduleFormState>(() => buildInitialForm())
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const schedulesQuery = useQuery({
    queryKey: ['admin', 'schedules', { page }],
    queryFn: () => schedulesApi.list({ page, per_page: 15 }),
  })

  const schedules = schedulesQuery.data?.data ?? []
  const currentScheduleId = schedulesQuery.data?.current_schedule_id ?? null
  const activeSchedule =
    schedules.find((item) => item.id === currentScheduleId) ?? schedules[0] ?? null
  const meta = schedulesQuery.data?.meta

  /* Create a new immutable schedule version effective from a chosen Manila date */
  const createMutation = useMutation({
    mutationFn: (payload: CreateSchedulePayload) => schedulesApi.create(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'schedules'] })
      setShowCreateForm(false)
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

  const openCreateForm = () => {
    setForm(buildInitialForm(activeSchedule ?? undefined))
    setFormError(null)
    setShowCreateForm(true)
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

    createMutation.mutate({
      name: form.name.trim(),
      effective_from: form.effective_from,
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
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Work Schedules"
        description="Manage versioned attendance windows and working days. Past schedule versions remain read-only so historical DTR records are never rewritten."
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
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="cursor-pointer rounded p-1 text-emerald-700 hover:bg-emerald-100"
            aria-label="Dismiss notice"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Currently active schedule summary */}
      {activeSchedule && (
        <Card className="border-primary/20 bg-card shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="size-4 text-primary" />
                <CardTitle className="text-base">{activeSchedule.name}</CardTitle>
                <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
                  Active Version
                </Badge>
              </div>
              <span className="text-xs text-muted-foreground">
                Effective {formatManilaDate(activeSchedule.effective_from)}
              </span>
            </div>
            <CardDescription>
              Working days: {formatWorkingDays(activeSchedule.working_days)} · Required:{' '}
              {formatMinutesAsHours(activeSchedule.required_minutes_per_day)} · Daily Cap:{' '}
              {formatMinutesAsHours(activeSchedule.max_minutes_per_day)} · Grace:{' '}
              {activeSchedule.grace_minutes} min · Scan Gap:{' '}
              {activeSchedule.min_scan_gap_minutes ?? 10} min
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground">Morning Time In</p>
                <p className="mt-1 font-semibold text-foreground">
                  {activeSchedule.morning_in_opens} – {activeSchedule.morning_in_late_after}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground">Morning Time Out</p>
                <p className="mt-1 font-semibold text-foreground">
                  {activeSchedule.morning_out_opens} – {activeSchedule.morning_out_closes}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground">Afternoon Time In</p>
                <p className="mt-1 font-semibold text-foreground">
                  Opens {activeSchedule.afternoon_in_opens} · Starts{' '}
                  {activeSchedule.afternoon_start ?? '13:00'} (late after{' '}
                  {activeSchedule.afternoon_in_late_after})
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground">Afternoon Out / Close</p>
                <p className="mt-1 font-semibold text-foreground">
                  {activeSchedule.afternoon_out_opens} – {activeSchedule.day_closes}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* New schedule version form */}
      {showCreateForm && (
        <Card className="border-border bg-card shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Create New Schedule Version</CardTitle>
                <CardDescription>
                  New versions apply starting on the chosen effective date without altering past
                  records.
                </CardDescription>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-muted"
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
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                >
                  {formError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="schedule-name"
                    className="mb-1.5 block text-sm font-medium text-foreground"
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
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="schedule-effective-from"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Effective From (Asia/Manila)
                  </label>
                  <input
                    id="schedule-effective-from"
                    type="date"
                    required
                    value={form.effective_from}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, effective_from: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-sm font-medium text-foreground">
                  Working Days
                </span>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS.map((day) => {
                    const active = form.working_days.includes(day.value)
                    return (
                      <button
                        key={day.value}
                        type="button"
                        onClick={() => toggleWorkingDay(day.value)}
                        aria-pressed={active}
                        className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-muted-foreground hover:bg-muted'
                        }`}
                      >
                        {day.short}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="morning-in-opens"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Morning Start (Credits From)
                  </label>
                  <input
                    id="morning-in-opens"
                    type="time"
                    required
                    value={form.morning_in_opens}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, morning_in_opens: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="morning-in-late-after"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Morning Late After
                  </label>
                  <input
                    id="morning-in-late-after"
                    type="time"
                    required
                    value={form.morning_in_late_after}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, morning_in_late_after: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="morning-out-opens"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Lunch Start (AM Out Cutoff)
                  </label>
                  <input
                    id="morning-out-opens"
                    type="time"
                    required
                    value={form.morning_out_opens}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, morning_out_opens: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="morning-out-closes"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Normal Morning Out Until
                  </label>
                  <input
                    id="morning-out-closes"
                    type="time"
                    required
                    value={form.morning_out_closes}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, morning_out_closes: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="afternoon-in-opens"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Afternoon In Opens
                  </label>
                  <input
                    id="afternoon-in-opens"
                    type="time"
                    required
                    value={form.afternoon_in_opens}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, afternoon_in_opens: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="afternoon-start"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Afternoon Start (Credits From)
                  </label>
                  <input
                    id="afternoon-start"
                    type="time"
                    required
                    value={form.afternoon_start}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, afternoon_start: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="afternoon-in-late-after"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Afternoon Late After
                  </label>
                  <input
                    id="afternoon-in-late-after"
                    type="time"
                    required
                    value={form.afternoon_in_late_after}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, afternoon_in_late_after: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="afternoon-out-opens"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Afternoon Out Opens
                  </label>
                  <input
                    id="afternoon-out-opens"
                    type="time"
                    required
                    value={form.afternoon_out_opens}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, afternoon_out_opens: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="day-closes"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Day Closes
                  </label>
                  <input
                    id="day-closes"
                    type="time"
                    required
                    value={form.day_closes}
                    onChange={(e) => setForm((prev) => ({ ...prev, day_closes: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="grace-minutes"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Grace Minutes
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
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="min-scan-gap-minutes"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Min Scan Gap (In → Out, min)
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
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="required-hours"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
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
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="max-hours"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Max Hours / Day (Optional)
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
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="schedule-reason"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Reason / Memo Reference
                  </label>
                  <input
                    id="schedule-reason"
                    type="text"
                    value={form.reason}
                    onChange={(e) => setForm((prev) => ({ ...prev, reason: e.target.value }))}
                    placeholder="Optional audit note"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateForm(false)}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed"
                >
                  {createMutation.isPending ? 'Saving...' : 'Save Schedule Version'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Read-only version history */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <History className="size-4 text-primary" />
            <CardTitle className="text-base">Version History</CardTitle>
          </div>
          <CardDescription>
            Read-only record of all schedule versions. Attendance dates resolve to the latest
            version effective on or before that date.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {schedulesQuery.isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading schedules...</p>
          ) : schedules.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="No schedule versions yet"
              description="Create an initial work schedule version to define scan windows and working days."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs font-semibold text-muted-foreground uppercase">
                    <th className="py-3 pr-4">Version</th>
                    <th className="py-3 pr-4">Effective From</th>
                    <th className="py-3 pr-4">Working Days</th>
                    <th className="py-3 pr-4">Morning</th>
                    <th className="py-3 pr-4">Afternoon</th>
                    <th className="py-3 pr-4">Daily Hours</th>
                    <th className="py-3">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {schedules.map((item) => {
                    const isCurrent = item.id === currentScheduleId
                    return (
                      <tr key={item.id} className="hover:bg-muted/30">
                        <td className="py-3 pr-4 font-medium text-foreground">
                          <div className="flex items-center gap-2">
                            <span>{item.name}</span>
                            {isCurrent && (
                              <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                                Active
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-foreground">
                          {formatManilaDate(item.effective_from)}
                        </td>
                        <td className="py-3 pr-4 text-muted-foreground">
                          {formatWorkingDays(item.working_days)}
                        </td>
                        <td className="py-3 pr-4 text-muted-foreground">
                          {item.morning_in_opens}–{item.morning_out_opens} (out until{' '}
                          {item.morning_out_closes}, late &gt; {item.morning_in_late_after})
                        </td>
                        <td className="py-3 pr-4 text-muted-foreground">
                          {item.afternoon_in_opens}–{item.day_closes} (out{' '}
                          {item.afternoon_out_opens})
                        </td>
                        <td className="py-3 pr-4 text-muted-foreground">
                          {formatMinutesAsHours(item.required_minutes_per_day)}
                        </td>
                        <td className="py-3 text-xs text-muted-foreground">
                          <div>{item.creator?.name ?? 'System'}</div>
                          <div>{formatManilaDateTime(item.created_at)}</div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {meta && meta.last_page > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-border pt-4 text-sm">
              <span className="text-muted-foreground">
                Page {meta.current_page} of {meta.last_page} ({meta.total} versions)
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="cursor-pointer disabled:cursor-not-allowed"
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= meta.last_page}
                  onClick={() => setPage((p) => p + 1)}
                  className="cursor-pointer disabled:cursor-not-allowed"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
