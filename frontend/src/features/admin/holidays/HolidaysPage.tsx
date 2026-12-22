import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  Calendar as CalendarIcon,
  CheckCircle2,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CalendarPage } from '@/features/admin/holidays/CalendarPage'
import { ConfirmedHoliday } from '@/features/admin/holidays/ConfirmedHoliday'
import { DeleteHolidayDialog } from '@/features/admin/holidays/DeleteHolidayDialog'
import {
  HolidayFormDialog,
  type HolidayFormMode,
} from '@/features/admin/holidays/HolidayFormDialog'
import { PendingHoliday } from '@/features/admin/holidays/PendingHoliday'
import type { ReferenceHoliday } from '@/features/admin/holidays/phReferenceHolidays'
import { holidaysApi } from '@/lib/api/endpoints/holidays'
import { ApiError } from '@/lib/api/errors'
import type { Holiday, HolidayCandidate, HolidayType } from '@/types/holiday'

type HolidayTab = 'calendar' | 'pending' | 'confirmed'

/* Return current year and 0-based month in Asia/Manila */
function getCurrentManilaYearMonth(): { year: number; month: number } {
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date())
  const [y, m] = formatted.split('-').map(Number)
  return { year: y, month: m - 1 }
}

export function HolidaysPage() {
  const queryClient = useQueryClient()
  const initialManila = useMemo(() => getCurrentManilaYearMonth(), [])
  const [activeTab, setActiveTab] = useState<HolidayTab>('calendar')
  const [selectedYear, setSelectedYear] = useState(initialManila.year)
  const [selectedMonth, setSelectedMonth] = useState(initialManila.month)
  const [typeFilter, setTypeFilter] = useState<HolidayType | ''>('')
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'error'
    text: string
  } | null>(null)

  const [formState, setFormState] = useState<{
    open: boolean
    mode: HolidayFormMode
    holiday: Holiday | null
    candidate: HolidayCandidate | null
    defaultDate: string | null
    defaultName: string | null
    defaultType: HolidayType | null
  }>({
    open: false,
    mode: 'create',
    holiday: null,
    candidate: null,
    defaultDate: null,
    defaultName: null,
    defaultType: null,
  })

  const [holidayToDelete, setHolidayToDelete] = useState<Holiday | null>(null)

  /* Fetch confirmed holidays for the selected year plus adjacent Dec/Jan spillover dates */
  const holidaysQuery = useQuery({
    queryKey: ['admin', 'holidays', 'window', selectedYear],
    queryFn: () =>
      holidaysApi.list({
        from: `${selectedYear - 1}-12-01`,
        to: `${selectedYear + 1}-01-31`,
      }),
  })

  const candidatesQuery = useQuery({
    queryKey: ['admin', 'holiday-candidates', 'pending'],
    queryFn: () => holidaysApi.listCandidates({ status: 'pending' }),
  })

  const detectMutation = useMutation({
    mutationFn: () => holidaysApi.detect(),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'holidays'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'holiday-candidates'] })
      if (result.status === 'failed') {
        setFeedback({
          tone: 'warning',
          text:
            result.errors[0] ??
            'Could not reach Nager.Date right now. You can still add holidays manually.',
        })
        return
      }

      const autoConfirmed = result.auto_confirmed ?? 0
      const parts: string[] = []
      if (autoConfirmed > 0) {
        parts.push(
          `auto-confirmed ${autoConfirmed} statutory regular holiday${autoConfirmed === 1 ? '' : 's'}`,
        )
      }
      if (result.inserted > 0) {
        parts.push(
          `found ${result.inserted} new Philippine holiday candidate${result.inserted === 1 ? '' : 's'}`,
        )
      }

      const summary =
        parts.length > 0
          ? `${parts[0].charAt(0).toUpperCase()}${parts[0].slice(1)}${parts.length > 1 ? ` and ${parts[1]}` : ''} (${result.skipped} already recorded).`
          : `Holiday check complete for ${result.years.join(' & ')}: no new holidays found (${result.skipped} already recorded).`

      setFeedback({
        tone: result.status === 'partial' ? 'warning' : 'success',
        text: summary,
      })
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to check for holidays.',
      })
    },
  })

  const quickConfirmMutation = useMutation({
    mutationFn: (candidate: HolidayCandidate) => holidaysApi.confirmCandidate(candidate.id, {}),
    onSuccess: (holiday) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'holidays'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'holiday-candidates'] })
      setFeedback({
        tone: 'success',
        text: `Confirmed "${holiday.name}" (${holiday.holiday_date}).`,
      })
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        text:
          err instanceof ApiError
            ? (Object.values(err.errors ?? {}).flat()[0] ?? err.message)
            : 'Unable to confirm candidate.',
      })
    },
  })

  const dismissMutation = useMutation({
    mutationFn: (candidate: HolidayCandidate) => holidaysApi.dismissCandidate(candidate.id),
    onSuccess: (candidate) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'holiday-candidates'] })
      setFeedback({
        tone: 'success',
        text: `Dismissed candidate "${candidate.name}".`,
      })
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        text:
          err instanceof ApiError
            ? (Object.values(err.errors ?? {}).flat()[0] ?? err.message)
            : 'Unable to dismiss candidate.',
      })
    },
  })

  const toggleActiveMutation = useMutation({
    mutationFn: (holiday: Holiday) => {
      const nextActive = !(holiday.is_active ?? true)
      return holidaysApi.update(holiday.id, {
        holiday_date: holiday.holiday_date,
        name: holiday.name,
        type: holiday.type,
        attendance_required: holiday.attendance_required,
        counts_toward_hours: holiday.counts_toward_hours,
        is_active: nextActive,
        notes: holiday.notes,
        reason: nextActive ? 'Re-enabled holiday by admin' : 'Disabled holiday by admin',
      })
    },
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'holidays'] })
      setFeedback({
        tone: 'success',
        text: `${(updated.is_active ?? true) ? 'Enabled' : 'Disabled'} "${updated.name}".`,
      })
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        text:
          err instanceof ApiError
            ? (Object.values(err.errors ?? {}).flat()[0] ?? err.message)
            : 'Unable to update holiday status.',
      })
    },
  })

  const holidays = useMemo(() => holidaysQuery.data ?? [], [holidaysQuery.data])
  const yearHolidays = useMemo(
    () => holidays.filter((holiday) => holiday.holiday_date.startsWith(`${selectedYear}-`)),
    [holidays, selectedYear],
  )
  const filteredYearHolidays = useMemo(
    () => (typeFilter ? yearHolidays.filter((holiday) => holiday.type === typeFilter) : yearHolidays),
    [yearHolidays, typeFilter],
  )
  const pendingCandidates = useMemo(() => candidatesQuery.data ?? [], [candidatesQuery.data])
  const isCandidateActionBusy = quickConfirmMutation.isPending || dismissMutation.isPending

  /* Dialog opener helpers shared across all holiday tabs */
  const openEditHoliday = (holiday: Holiday) => {
    setFormState({
      open: true,
      mode: 'edit',
      holiday,
      candidate: null,
      defaultDate: null,
      defaultName: null,
      defaultType: null,
    })
  }

  const openConfirmCandidate = (candidate: HolidayCandidate) => {
    setFormState({
      open: true,
      mode: 'confirm_candidate',
      holiday: null,
      candidate,
      defaultDate: null,
      defaultName: null,
      defaultType: null,
    })
  }

  const openCreateForDate = (dateStr: string | null) => {
    setFormState({
      open: true,
      mode: 'create',
      holiday: null,
      candidate: null,
      defaultDate: dateStr,
      defaultName: null,
      defaultType: null,
    })
  }

  const openCreateFromReference = (reference: ReferenceHoliday) => {
    setFormState({
      open: true,
      mode: 'create',
      holiday: null,
      candidate: null,
      defaultDate: reference.holiday_date,
      defaultName: reference.name,
      defaultType: reference.type,
    })
  }

  const isConfirmedTab = activeTab === 'confirmed'

  return (
    <div
      className={
        isConfirmedTab
          ? 'flex flex-col gap-3 sm:h-[calc(100dvh-5.5rem)]'
          : 'space-y-3'
      }
    >
      <div className="shrink-0">
        <PageHeader
          className="pb-2.5"
          title="Holidays"
          description="Confirm detected Philippine holidays or add local holidays and office suspensions."
        />
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-start justify-between gap-2.5 rounded-lg border px-3 py-2 text-xs ${
            feedback.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : feedback.tone === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="cursor-pointer rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Compact Tab Row: Tabs (Left) + Holiday Sync Actions (Right) */}
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(String(value) as HolidayTab)}
        className={isConfirmedTab ? 'flex min-h-0 flex-1 flex-col gap-3' : 'gap-3'}
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <TabsList className="h-9 p-0.5">
            <TabsTrigger
              value="calendar"
              className="cursor-pointer px-3 text-xs font-medium disabled:cursor-not-allowed"
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              Calendar
            </TabsTrigger>
            <TabsTrigger
              value="pending"
              className="cursor-pointer px-3 text-xs font-medium disabled:cursor-not-allowed"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Pending Holidays
              <Badge
                className={`ml-1 h-4 min-w-4 px-1.5 text-[10px] ${
                  pendingCandidates.length > 0
                    ? 'bg-amber-100 text-amber-800 hover:bg-amber-100'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {pendingCandidates.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="confirmed"
              className="cursor-pointer px-3 text-xs font-medium disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Confirmed Holidays
              <Badge className="ml-1 h-4 min-w-4 bg-[#E8F0FF] px-1.5 text-[10px] text-[#003DA5] hover:bg-[#E8F0FF]">
                {yearHolidays.length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => detectMutation.mutate()}
              disabled={detectMutation.isPending}
              className="h-8 cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed"
            >
              <RefreshCw
                className={`mr-1.5 h-3.5 w-3.5 ${detectMutation.isPending ? 'animate-spin' : ''}`}
              />
              {detectMutation.isPending ? 'Checking...' : 'Check for Holidays'}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => openCreateForDate(null)}
              className="h-8 cursor-pointer bg-[#003DA5] px-2.5 text-xs text-white hover:bg-[#002D7A] disabled:cursor-not-allowed"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Add Holiday
            </Button>
          </div>
        </div>

        <TabsContent value="calendar">
          <CalendarPage
            selectedYear={selectedYear}
            selectedMonth={selectedMonth}
            holidays={holidays}
            pendingCandidates={pendingCandidates}
            onDatesChange={(year, month) => {
              setSelectedYear(year)
              setSelectedMonth(month)
            }}
            onDateClick={(dateStr) => openCreateForDate(dateStr)}
            onEditHoliday={openEditHoliday}
            onEditCandidate={openConfirmCandidate}
            onAddReferenceHoliday={openCreateFromReference}
          />
        </TabsContent>

        <TabsContent value="pending">
          <PendingHoliday
            candidates={pendingCandidates}
            isLoading={candidatesQuery.isLoading}
            isBusy={isCandidateActionBusy}
            onConfirm={(candidate) => quickConfirmMutation.mutate(candidate)}
            onEditAndConfirm={openConfirmCandidate}
            onDismiss={(candidate) => dismissMutation.mutate(candidate)}
          />
        </TabsContent>

        <TabsContent value="confirmed" className="flex min-h-0 flex-1 flex-col">
          <ConfirmedHoliday
            holidays={filteredYearHolidays}
            selectedYear={selectedYear}
            typeFilter={typeFilter}
            isLoading={holidaysQuery.isLoading}
            isToggling={toggleActiveMutation.isPending}
            onYearChange={setSelectedYear}
            onTypeFilterChange={setTypeFilter}
            onToggleActive={(holiday) => toggleActiveMutation.mutate(holiday)}
            onEditHoliday={openEditHoliday}
            onDeleteHoliday={setHolidayToDelete}
          />
        </TabsContent>
      </Tabs>

      <HolidayFormDialog
        open={formState.open}
        mode={formState.mode}
        holiday={formState.holiday}
        candidate={formState.candidate}
        defaultDate={formState.defaultDate}
        defaultName={formState.defaultName}
        defaultType={formState.defaultType}
        onClose={() => setFormState((prev) => ({ ...prev, open: false }))}
        onSaved={(_holiday, message) => setFeedback({ tone: 'success', text: message })}
      />

      <DeleteHolidayDialog
        holiday={holidayToDelete}
        onClose={() => setHolidayToDelete(null)}
        onDeleted={(message) => setFeedback({ tone: 'success', text: message })}
      />
    </div>
  )
}
