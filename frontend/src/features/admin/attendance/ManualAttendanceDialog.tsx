import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ClipboardPlus, X } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import { attendanceApi } from '@/lib/api/endpoints/attendance'
import { internsApi } from '@/lib/api/endpoints/interns'
import { ApiError } from '@/lib/api/errors'
import type {
  AdminAttendanceDay,
  AttendanceSessionType,
  StoreManualAttendancePayload,
} from '@/types/attendance'

interface ManualAttendanceDialogProps {
  open: boolean
  onClose: () => void
  onSaved: (day: AdminAttendanceDay) => void
  defaultInternId?: number | null
  defaultDate?: string | null
  defaultSession?: AttendanceSessionType | null
}

const SESSION_OPTIONS: Array<{ value: AttendanceSessionType; label: string; defaultTime: string }> = [
  { value: 'morning_in', label: 'Morning Time-In', defaultTime: '08:00' },
  { value: 'morning_out', label: 'Morning Time-Out', defaultTime: '12:00' },
  { value: 'afternoon_in', label: 'Afternoon Time-In', defaultTime: '13:00' },
  { value: 'afternoon_out', label: 'Afternoon Time-Out', defaultTime: '17:00' },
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

export function ManualAttendanceDialog({
  open,
  onClose,
  onSaved,
  defaultInternId = null,
  defaultDate = null,
  defaultSession = null,
}: ManualAttendanceDialogProps) {
  const queryClient = useQueryClient()
  const [internProfileId, setInternProfileId] = useState('')
  const [workDate, setWorkDate] = useState(getTodayManilaDate)
  const [scanType, setScanType] = useState<AttendanceSessionType>('morning_in')
  const [recordedTime, setRecordedTime] = useState('08:00')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  /* Sync form defaults whenever the modal opens with prefilled context */
  useEffect(() => {
    if (!open) return
    const nextSession = defaultSession ?? 'morning_in'
    const sessionDefault =
      SESSION_OPTIONS.find((item) => item.value === nextSession)?.defaultTime ?? '08:00'

    setInternProfileId(defaultInternId ? String(defaultInternId) : '')
    setWorkDate(defaultDate || getTodayManilaDate())
    setScanType(nextSession)
    setRecordedTime(sessionDefault)
    setReason('')
    setError(null)
  }, [open, defaultInternId, defaultDate, defaultSession])

  /* Load active approved interns for selection */
  const internsQuery = useQuery({
    queryKey: ['admin', 'interns', 'active-options'],
    queryFn: () => internsApi.list({ account_status: 'active', per_page: 100 }),
    enabled: open,
  })

  const interns = useMemo(
    () => (internsQuery.data?.data ?? []).filter((user) => user.intern_profile !== null),
    [internsQuery.data?.data],
  )

  const mutation = useMutation({
    mutationFn: (payload: StoreManualAttendancePayload) =>
      attendanceApi.createManualAttendance(payload),
    onSuccess: (day) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance-missing'] })
      setError(null)
      toast.success({
        title: 'Manual attendance recorded',
        description: `Saved scan for ${day.intern?.full_name ?? 'intern'} on ${day.work_date}.`,
      })
      onSaved(day)
      onClose()
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? Object.values(err.errors ?? {})[0]?.[0] ?? err.message
          : 'Failed to record manual attendance.'
      setError(message)
      toast.error({ title: 'Manual attendance failed', description: message })
    },
  })

  if (!open) return null

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    if (!internProfileId) {
      setError('Select an active intern.')
      return
    }

    if (!workDate) {
      setError('Select a work date.')
      return
    }

    if (!recordedTime) {
      setError('Enter the recorded time.')
      return
    }

    const trimmedReason = reason.trim()
    if (trimmedReason.length < 5) {
      setError('Reason is required and must be at least 5 characters.')
      return
    }

    mutation.mutate({
      intern_profile_id: Number(internProfileId),
      work_date: workDate,
      scan_type: scanType,
      recorded_time: recordedTime,
      reason: trimmedReason,
    })
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-attendance-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <ClipboardPlus className="size-4 shrink-0 text-primary" />
            <div>
              <h2
                id="manual-attendance-dialog-title"
                className="text-sm font-semibold text-foreground"
              >
                Add Manual Attendance Entry
              </h2>
              <p className="text-xs text-muted-foreground">
                Record a missed scan on behalf of an intern. All entries are audit-logged.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted"
            aria-label="Close manual attendance dialog"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="space-y-4 px-5 py-4">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="manual-intern"
                className="mb-1 block text-xs font-medium text-foreground"
              >
                Intern
              </label>
              <select
                id="manual-intern"
                value={internProfileId}
                onChange={(e) => setInternProfileId(e.target.value)}
                className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
              >
                <option value="">Select an active intern...</option>
                {interns.map((user) => (
                  <option key={user.intern_profile!.id} value={user.intern_profile!.id}>
                    {user.name}
                    {user.intern_profile?.intern_code ? ` (${user.intern_profile.intern_code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="manual-work-date"
                  className="mb-1 block text-xs font-medium text-foreground"
                >
                  Work Date
                </label>
                <input
                  id="manual-work-date"
                  type="date"
                  value={workDate}
                  onChange={(e) => setWorkDate(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="manual-recorded-time"
                  className="mb-1 block text-xs font-medium text-foreground"
                >
                  Time (Asia/Manila)
                </label>
                <input
                  id="manual-recorded-time"
                  type="time"
                  value={recordedTime}
                  onChange={(e) => setRecordedTime(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="manual-session"
                className="mb-1 block text-xs font-medium text-foreground"
              >
                Session
              </label>
              <select
                id="manual-session"
                value={scanType}
                onChange={(e) => {
                  const next = e.target.value as AttendanceSessionType
                  setScanType(next)
                }}
                className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
              >
                {SESSION_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="manual-reason"
                className="mb-1 block text-xs font-medium text-foreground"
              >
                Reason <span className="text-red-600">*</span>
              </label>
              <textarea
                id="manual-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., QR scanner offline during morning arrival; verified on supervisor logbook."
                className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Minimum 5 characters. Recorded permanently in the audit log.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={mutation.isPending}
              className="cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed"
            >
              {mutation.isPending ? 'Saving...' : 'Save Manual Entry'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
