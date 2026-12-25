import { useMutation, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import { attendanceApi } from '@/lib/api/endpoints/attendance'
import { ApiError } from '@/lib/api/errors'
import { getManilaTodayIso } from '@/lib/date/manila'
import type {
  AttendanceCorrectionRequest,
  AttendanceSessionType,
  CorrectionRequestType,
} from '@/types/attendance'

export interface CorrectionRequestPrefill {
  workDate: string
  scanType: AttendanceSessionType
  currentTimeDisplay: string | null
  hasExistingScan: boolean
}

interface SubmitCorrectionRequestDialogProps {
  open: boolean
  prefill?: CorrectionRequestPrefill | null
  onClose: () => void
  onSubmitted: (created?: AttendanceCorrectionRequest) => void
}

const SESSION_OPTIONS: Array<{ value: AttendanceSessionType; label: string; defaultTime: string }> = [
  { value: 'morning_in', label: 'Morning Time-In', defaultTime: '08:00' },
  { value: 'morning_out', label: 'Morning Time-Out', defaultTime: '12:00' },
  { value: 'afternoon_in', label: 'Afternoon Time-In', defaultTime: '13:00' },
  { value: 'afternoon_out', label: 'Afternoon Time-Out', defaultTime: '18:00' },
]

const QUICK_REASONS = [
  'Missed scan',
  'Accidental double scan',
  'Scanner error',
  'Forgot QR code',
] as const

export function SubmitCorrectionRequestDialog({
  open,
  prefill,
  onClose,
  onSubmitted,
}: SubmitCorrectionRequestDialogProps) {
  const queryClient = useQueryClient()
  const todayIso = getManilaTodayIso()
  const [workDate, setWorkDate] = useState(todayIso)
  const [scanType, setScanType] = useState<AttendanceSessionType>('afternoon_out')
  const [requestType, setRequestType] = useState<CorrectionRequestType>('change')
  const [requestedTime, setRequestedTime] = useState('18:00')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    if (prefill) {
      setWorkDate(prefill.workDate)
      setScanType(prefill.scanType)
      setRequestType(prefill.hasExistingScan ? 'change' : 'add')
      const option = SESSION_OPTIONS.find((item) => item.value === prefill.scanType)
      if (option) {
        setRequestedTime(option.defaultTime)
      }
    } else {
      setWorkDate(todayIso)
      setScanType('afternoon_out')
      setRequestType('change')
      setRequestedTime('18:00')
    }
    setReason('')
    setError(null)
  }, [open, prefill, todayIso])

  const submitMutation = useMutation({
    mutationFn: () =>
      attendanceApi.submitCorrectionRequest({
        work_date: workDate,
        scan_type: scanType,
        request_type: requestType,
        requested_time: requestType === 'void' ? null : requestedTime,
        reason: reason.trim(),
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['intern', 'me', 'correction-requests'] })
      setReason('')
      setError(null)
      toast.success({
        title: 'Correction request submitted',
        description: created.reference_number
          ? `Reference ${created.reference_number} is pending admin review.`
          : 'Your request is pending admin review.',
      })
      onSubmitted(created)
      onClose()
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? (err.errors ? Object.values(err.errors)[0]?.[0] : undefined) || err.message
          : 'Unable to submit correction request. Please try again.'
      setError(message)
      toast.error({ title: 'Submission failed', description: message })
    },
  })

  if (!open) {
    return null
  }

  function handleSessionChange(nextSession: AttendanceSessionType) {
    setScanType(nextSession)
    const option = SESSION_OPTIONS.find((item) => item.value === nextSession)
    if (option) {
      setRequestedTime(option.defaultTime)
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)

    if (!workDate) {
      setError('Please select the attendance date.')
      return
    }
    if (requestType !== 'void' && !requestedTime) {
      setError('Please enter the requested time.')
      return
    }
    if (reason.trim().length < 5) {
      setError('Please provide a clear reason (at least 5 characters).')
      return
    }

    submitMutation.mutate()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-correction-request-title"
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="submit-correction-request-title"
              className="text-base font-semibold text-foreground"
            >
              Request Attendance Correction
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Submit a missed, wrong, or accidental scan for Admin review. Official DTR updates only after approval.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close correction request dialog"
            className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {error}
            </div>
          )}

          {prefill?.currentTimeDisplay && (
            <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              Currently recorded:{' '}
              <span className="font-semibold tabular-nums text-foreground">
                {prefill.currentTimeDisplay}
              </span>
            </div>
          )}

          {/* Action type selector: Add Missing, Change Time, or Remove / Void */}
          <div className="space-y-1">
            <span className="block text-xs font-medium text-foreground">Action</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { value: 'add', label: 'Add Missing' },
                  { value: 'change', label: 'Change Time' },
                  { value: 'void', label: 'Remove / Void' },
                ] as const
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setRequestType(item.value)}
                  className={`cursor-pointer rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                    requestType === item.value
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="corr-req-date" className="block text-xs font-medium text-foreground">
              Attendance Date
            </label>
            <input
              id="corr-req-date"
              type="date"
              max={todayIso}
              value={workDate}
              onChange={(event) => setWorkDate(event.target.value)}
              required
              className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="corr-req-session" className="block text-xs font-medium text-foreground">
                Session
              </label>
              <select
                id="corr-req-session"
                value={scanType}
                onChange={(event) => handleSessionChange(event.target.value as AttendanceSessionType)}
                className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
              >
                {SESSION_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            {requestType !== 'void' && (
              <div className="space-y-1">
                <label htmlFor="corr-req-time" className="block text-xs font-medium text-foreground">
                  Requested Time
                </label>
                <input
                  id="corr-req-time"
                  type="time"
                  value={requestedTime}
                  onChange={(event) => setRequestedTime(event.target.value)}
                  required
                  className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm tabular-nums text-foreground focus:border-primary focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="corr-req-reason" className="block text-xs font-medium text-foreground">
              Reason / Explanation
            </label>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setReason(chip)}
                  className="cursor-pointer rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  {chip}
                </button>
              ))}
            </div>
            <textarea
              id="corr-req-reason"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Explain what happened..."
              required
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitMutation.isPending}
              className="cursor-pointer disabled:cursor-not-allowed"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitMutation.isPending}
              className="cursor-pointer disabled:cursor-not-allowed"
            >
              {submitMutation.isPending ? 'Submitting...' : 'Submit Request'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
