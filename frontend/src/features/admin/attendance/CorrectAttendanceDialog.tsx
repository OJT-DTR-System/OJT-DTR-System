import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FileEdit, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field-error'
import { toast } from '@/components/ui/toast'
import { attendanceApi } from '@/lib/api/endpoints/attendance'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDate } from '@/lib/date/manila'
import { shakeInvalidFields } from '@/lib/formShake'
import type {
  AdminAttendanceDay,
  AdminScanSlot,
  AttendanceSessionType,
  CorrectAttendancePayload,
} from '@/types/attendance'

interface CorrectAttendanceDialogProps {
  open: boolean
  onClose: () => void
  onSaved: (day: AdminAttendanceDay) => void
  day: AdminAttendanceDay | null
  scan: AdminScanSlot | null
  session: AttendanceSessionType | null
}

const SESSION_LABELS: Record<AttendanceSessionType, string> = {
  morning_in: 'Morning Time-In',
  morning_out: 'Morning Time-Out',
  afternoon_in: 'Afternoon Time-In',
  afternoon_out: 'Afternoon Time-Out',
}

export function CorrectAttendanceDialog({
  open,
  onClose,
  onSaved,
  day,
  scan,
  session,
}: CorrectAttendanceDialogProps) {
  const queryClient = useQueryClient()
  const [isVoided, setIsVoided] = useState(false)
  const [recordedTime, setRecordedTime] = useState('')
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

  /* Prefill new time with current recorded time when modal opens */
  useEffect(() => {
    if (!open || !scan) return
    setIsVoided(false)
    setRecordedTime(scan.recorded_time_24)
    setReason('')
    setError(null)
    setFieldErrors({})
  }, [open, scan])

  const mutation = useMutation({
    mutationFn: (payload: CorrectAttendancePayload) =>
      attendanceApi.correctAttendanceScan(scan!.id, payload),
    onSuccess: (updatedDay) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance-missing'] })
      setError(null)
      toast.success({
        title: isVoided ? 'Attendance scan voided' : 'Attendance corrected',
        description: `Updated record for ${updatedDay.work_date}.`,
      })
      onSaved(updatedDay)
      onClose()
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? Object.values(err.errors ?? {})[0]?.[0] ?? err.message
          : 'Failed to save attendance correction.'
      setError(message)
      toast.error({ title: 'Correction failed', description: message })
    },
  })

  if (!open || !day || !scan || !session) return null

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    const nextErrors: Record<string, string> = {}
    if (!isVoided && !recordedTime) {
      nextErrors.recordedTime = 'Enter the corrected time.'
    }

    const trimmedReason = reason.trim()
    if (trimmedReason.length < 5) {
      nextErrors.reason = 'Reason is required and must be at least 5 characters.'
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      shakeInvalidFields(formRef.current, { focusFirst: true })
      return
    }

    setFieldErrors({})
    mutation.mutate({
      is_voided: isVoided,
      recorded_time: isVoided ? null : recordedTime,
      reason: trimmedReason,
    })
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="correct-attendance-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <FileEdit className="size-4 shrink-0 text-primary" />
            <div>
              <h2
                id="correct-attendance-dialog-title"
                className="text-sm font-semibold text-foreground"
              >
                Correct Attendance Scan
              </h2>
              <p className="text-xs text-muted-foreground">
                Appends an immutable correction record; original scan remains preserved.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted"
            aria-label="Close correction dialog"
          >
            <X className="size-4" />
          </button>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} noValidate>
          <div className="space-y-4 px-5 py-4">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {error}
              </div>
            )}

            {/* Current (Old) Values summary block */}
            <div className="rounded-lg border border-border bg-muted/40 p-3.5">
              <div className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Current (Old) Values
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                <div>
                  <span className="text-muted-foreground">Intern:</span>{' '}
                  <span className="font-medium text-foreground">{day.intern.full_name}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Work Date:</span>{' '}
                  <span className="font-medium text-foreground">
                    {formatManilaDate(day.work_date)}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">Session:</span>{' '}
                  <span className="font-medium text-foreground">{SESSION_LABELS[session]}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">Recorded:</span>
                  <span className="font-semibold text-foreground">{scan.recorded_time}</span>
                  {scan.is_late && (
                    <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Late</Badge>
                  )}
                </div>
                <div className="col-span-2">
                  <span className="text-muted-foreground">Source Method:</span>{' '}
                  <span className="font-medium text-foreground uppercase">{scan.method}</span>
                </div>
              </div>
            </div>

            {/* New Values input block */}
            <div className="space-y-3 rounded-lg border border-border p-3.5">
              <div className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                New Values
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={isVoided}
                  onChange={(e) => {
                    setIsVoided(e.target.checked)
                    clearFieldError('recordedTime')
                  }}
                  className="size-4 cursor-pointer rounded border-border accent-primary"
                />
                <span>Void this scan instead of changing time</span>
              </label>

              {!isVoided && (
                <div>
                  <label
                    htmlFor="correct-recorded-time"
                    className="mb-1 block text-xs font-medium text-foreground"
                  >
                    New Time (Asia/Manila)
                  </label>
                  <input
                    id="correct-recorded-time"
                    type="time"
                    aria-invalid={Boolean(fieldErrors.recordedTime)}
                    aria-describedby={
                      fieldErrors.recordedTime ? 'correct-recorded-time-error' : undefined
                    }
                    value={recordedTime}
                    onChange={(e) => {
                      setRecordedTime(e.target.value)
                      clearFieldError('recordedTime')
                    }}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                  />
                  <FieldError
                    id="correct-recorded-time-error"
                    message={fieldErrors.recordedTime}
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="correct-reason"
                  className="mb-1 block text-xs font-medium text-foreground"
                >
                  Reason for Correction <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="correct-reason"
                  rows={3}
                  aria-invalid={Boolean(fieldErrors.reason)}
                  aria-describedby={fieldErrors.reason ? 'correct-reason-error' : undefined}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value)
                    clearFieldError('reason')
                  }}
                  placeholder="e.g., Verified actual arrival time against office logbook."
                  className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                />
                <FieldError id="correct-reason-error" message={fieldErrors.reason} />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Minimum 5 characters. Both old and new values are saved in the audit log.
                </p>
              </div>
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
              {mutation.isPending
                ? 'Saving...'
                : isVoided
                  ? 'Confirm Void Scan'
                  : 'Save Correction'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
