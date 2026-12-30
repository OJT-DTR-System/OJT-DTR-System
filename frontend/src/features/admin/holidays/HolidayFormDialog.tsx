import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field-error'
import { holidaysApi } from '@/lib/api/endpoints/holidays'
import { ApiError } from '@/lib/api/errors'
import { shakeInvalidFields } from '@/lib/formShake'
import type { Holiday, HolidayCandidate, HolidayType } from '@/types/holiday'

export type HolidayFormMode = 'create' | 'edit' | 'confirm_candidate'

interface HolidayFormDialogProps {
  open: boolean
  mode: HolidayFormMode
  holiday?: Holiday | null
  candidate?: HolidayCandidate | null
  defaultDate?: string | null
  defaultName?: string | null
  defaultType?: HolidayType | null
  onClose: () => void
  onSaved: (holiday: Holiday, message: string) => void
}

const HOLIDAY_TYPE_OPTIONS: Array<{
  value: HolidayType
  label: string
  defaultAttendanceRequired: boolean
  defaultCountsTowardHours: boolean
}> = [
  {
    value: 'regular',
    label: 'Regular Holiday',
    defaultAttendanceRequired: false,
    defaultCountsTowardHours: false,
  },
  {
    value: 'special_non_working',
    label: 'Special Non-Working Holiday',
    defaultAttendanceRequired: false,
    defaultCountsTowardHours: false,
  },
  {
    value: 'special_working',
    label: 'Special Working Holiday',
    defaultAttendanceRequired: true,
    defaultCountsTowardHours: true,
  },
  {
    value: 'local',
    label: 'Local Holiday',
    defaultAttendanceRequired: false,
    defaultCountsTowardHours: false,
  },
  {
    value: 'office_suspension',
    label: 'Office Suspension',
    defaultAttendanceRequired: false,
    defaultCountsTowardHours: false,
  },
]

/* Return today's YYYY-MM-DD date string in Asia/Manila */
function getTodayManilaDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function HolidayFormDialog({
  open,
  mode,
  holiday = null,
  candidate = null,
  defaultDate = null,
  defaultName = null,
  defaultType = null,
  onClose,
  onSaved,
}: HolidayFormDialogProps) {
  const queryClient = useQueryClient()
  const [holidayDate, setHolidayDate] = useState(getTodayManilaDate)
  const [name, setName] = useState('')
  const [type, setType] = useState<HolidayType>('regular')
  const [attendanceRequired, setAttendanceRequired] = useState(false)
  const [countsTowardHours, setCountsTowardHours] = useState(false)
  const [isActive, setIsActive] = useState(true)
  const [notes, setNotes] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const formRef = useRef<HTMLFormElement>(null)

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  /* Sync form state whenever the dialog opens or switches target record */
  useEffect(() => {
    if (!open) return

    if (mode === 'edit' && holiday) {
      setHolidayDate(holiday.holiday_date)
      setName(holiday.name)
      setType(holiday.type)
      setAttendanceRequired(holiday.attendance_required)
      setCountsTowardHours(holiday.counts_toward_hours)
      setIsActive(holiday.is_active ?? true)
      setNotes(holiday.notes ?? '')
      setReason('')
    } else if (mode === 'confirm_candidate' && candidate) {
      const defaults =
        HOLIDAY_TYPE_OPTIONS.find((opt) => opt.value === candidate.suggested_type) ??
        HOLIDAY_TYPE_OPTIONS[0]
      setHolidayDate(candidate.holiday_date)
      setName(candidate.name)
      setType(candidate.suggested_type)
      setAttendanceRequired(defaults.defaultAttendanceRequired)
      setCountsTowardHours(defaults.defaultCountsTowardHours)
      setIsActive(true)
      setNotes('')
      setReason('')
    } else {
      const nextType = defaultType ?? 'regular'
      const defaults =
        HOLIDAY_TYPE_OPTIONS.find((opt) => opt.value === nextType) ?? HOLIDAY_TYPE_OPTIONS[0]
      setHolidayDate(defaultDate ?? getTodayManilaDate())
      setName(defaultName ?? '')
      setType(nextType)
      setAttendanceRequired(defaults.defaultAttendanceRequired)
      setCountsTowardHours(defaults.defaultCountsTowardHours)
      setIsActive(true)
      setNotes('')
      setReason('')
    }
    setError(null)
    setFieldErrors({})
  }, [open, mode, holiday, candidate, defaultDate, defaultName, defaultType])

  /* Update default attendance/credit flags when switching holiday type (admin can still override checkboxes) */
  function handleTypeChange(nextType: HolidayType) {
    setType(nextType)
    const option = HOLIDAY_TYPE_OPTIONS.find((opt) => opt.value === nextType)
    if (option) {
      setAttendanceRequired(option.defaultAttendanceRequired)
      setCountsTowardHours(option.defaultCountsTowardHours)
    }
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (mode === 'edit' && holiday) {
        return holidaysApi.update(holiday.id, {
          holiday_date: holidayDate,
          name: name.trim(),
          type,
          attendance_required: attendanceRequired,
          counts_toward_hours: countsTowardHours,
          is_active: isActive,
          notes: notes.trim() || null,
          reason: reason.trim() || null,
        })
      }

      if (mode === 'confirm_candidate' && candidate) {
        return holidaysApi.confirmCandidate(candidate.id, {
          holiday_date: holidayDate,
          name: name.trim(),
          type,
          attendance_required: attendanceRequired,
          counts_toward_hours: countsTowardHours,
          notes: notes.trim() || null,
        })
      }

      return holidaysApi.create({
        holiday_date: holidayDate,
        name: name.trim(),
        type,
        attendance_required: attendanceRequired,
        counts_toward_hours: countsTowardHours,
        notes: notes.trim() || null,
      })
    },
    onSuccess: (savedHoliday) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'holidays'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'holiday-candidates'] })
      const successMessage =
        mode === 'edit'
          ? `Updated "${savedHoliday.name}".`
          : mode === 'confirm_candidate'
            ? `Confirmed "${savedHoliday.name}" and added to the holiday calendar.`
            : `Added "${savedHoliday.name}" to the holiday calendar.`
      onSaved(savedHoliday, successMessage)
      onClose()
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setError(Object.values(err.errors ?? {}).flat()[0] ?? err.message)
      } else {
        setError('Unable to save holiday. Please try again.')
      }
    },
  })

  if (!open) return null

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    const nextErrors: Record<string, string> = {}
    if (!holidayDate) {
      nextErrors.holidayDate = 'Holiday date is required.'
    }
    if (name.trim().length < 2) {
      nextErrors.name = 'Holiday name must be at least 2 characters.'
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      shakeInvalidFields(formRef.current, { focusFirst: true })
      return
    }

    setFieldErrors({})
    mutation.mutate()
  }

  const title =
    mode === 'edit'
      ? 'Edit Holiday'
      : mode === 'confirm_candidate'
        ? 'Edit & Confirm Candidate'
        : 'Add Holiday'

  const submitLabel =
    mode === 'edit'
      ? 'Save Changes'
      : mode === 'confirm_candidate'
        ? 'Confirm Holiday'
        : 'Add Holiday'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="holiday-form-dialog-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
          <div className="flex items-center gap-2">
            <CalendarPlus className="h-5 w-5 text-[#003DA5]" />
            <h2 id="holiday-form-dialog-title" className="text-base font-semibold text-[#172554]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="cursor-pointer rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className="space-y-4 p-5" noValidate>
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="holiday-date"
                className="mb-1 block text-xs font-medium text-[#172554]"
              >
                Date
              </label>
              <input
                id="holiday-date"
                type="date"
                aria-invalid={Boolean(fieldErrors.holidayDate)}
                aria-describedby={fieldErrors.holidayDate ? 'holiday-date-error' : undefined}
                value={holidayDate}
                onChange={(e) => {
                  setHolidayDate(e.target.value)
                  clearFieldError('holidayDate')
                }}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172554] transition-colors focus:border-[#003DA5] focus:outline-none focus:ring-2 focus:ring-[#003DA5]/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
              />
              <FieldError id="holiday-date-error" message={fieldErrors.holidayDate} />
            </div>

            <div>
              <label
                htmlFor="holiday-type"
                className="mb-1 block text-xs font-medium text-[#172554]"
              >
                Holiday Type
              </label>
              <select
                id="holiday-type"
                value={type}
                onChange={(e) => handleTypeChange(e.target.value as HolidayType)}
                className="w-full cursor-pointer rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#003DA5] focus:outline-none focus:ring-2 focus:ring-[#003DA5]/15"
              >
                {HOLIDAY_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="holiday-name" className="mb-1 block text-xs font-medium text-[#172554]">
              Holiday Name
            </label>
            <input
              id="holiday-name"
              type="text"
              maxLength={160}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'holiday-name-error' : undefined}
              placeholder="e.g., Independence Day or Office Suspension"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                clearFieldError('name')
              }}
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172554] transition-colors focus:border-[#003DA5] focus:outline-none focus:ring-2 focus:ring-[#003DA5]/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
            />
            <FieldError id="holiday-name-error" message={fieldErrors.name} />
          </div>

          <div className="space-y-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[#172554]">
              <input
                type="checkbox"
                checked={attendanceRequired}
                onChange={(e) => setAttendanceRequired(e.target.checked)}
                className="mt-0.5 h-4 w-4 cursor-pointer rounded border-slate-300 text-[#003DA5]"
              />
              <span>
                <span className="font-medium">Attendance required</span>
                <span className="block text-xs text-[#64748B]">
                  Unchecked holidays never mark interns absent. Check for Special Working Holidays.
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[#172554]">
              <input
                type="checkbox"
                checked={countsTowardHours}
                onChange={(e) => setCountsTowardHours(e.target.checked)}
                className="mt-0.5 h-4 w-4 cursor-pointer rounded border-slate-300 text-[#003DA5]"
              />
              <span>
                <span className="font-medium">Counts toward OJT hours</span>
                <span className="block text-xs text-[#64748B]">
                  When unchecked, scans recorded on this date are excluded from OJT completion totals.
                </span>
              </span>
            </label>

            {mode === 'edit' && (
              <label className="flex cursor-pointer items-start gap-2.5 border-t border-[#E2E8F0] pt-2 text-sm text-[#172554]">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="mt-0.5 h-4 w-4 cursor-pointer rounded border-slate-300 text-[#003DA5]"
                />
                <span>
                  <span className="font-medium">Holiday enabled</span>
                  <span className="block text-xs text-[#64748B]">
                    Uncheck to disable this holiday so it is treated as a regular working day and not re-enabled on sync.
                  </span>
                </span>
              </label>
            )}
          </div>

          <div>
            <label
              htmlFor="holiday-notes"
              className="mb-1 block text-xs font-medium text-[#172554]"
            >
              Notes <span className="font-normal text-[#64748B]">(optional)</span>
            </label>
            <textarea
              id="holiday-notes"
              rows={2}
              maxLength={500}
              placeholder="Proclamation number, local memo, or suspension details..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#003DA5] focus:outline-none focus:ring-2 focus:ring-[#003DA5]/15"
            />
          </div>

          {mode === 'edit' && (
            <div>
              <label
                htmlFor="holiday-edit-reason"
                className="mb-1 block text-xs font-medium text-[#172554]"
              >
                Reason for edit <span className="font-normal text-[#64748B]">(optional, logged to audit trail)</span>
              </label>
              <input
                id="holiday-edit-reason"
                type="text"
                maxLength={500}
                placeholder="e.g., Updated per Malacanang proclamation"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#003DA5] focus:outline-none focus:ring-2 focus:ring-[#003DA5]/15"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={mutation.isPending}
              className="cursor-pointer disabled:cursor-not-allowed"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={mutation.isPending}
              className="cursor-pointer bg-[#003DA5] text-white hover:bg-[#002D7A] disabled:cursor-not-allowed"
            >
              {mutation.isPending ? 'Saving...' : submitLabel}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
