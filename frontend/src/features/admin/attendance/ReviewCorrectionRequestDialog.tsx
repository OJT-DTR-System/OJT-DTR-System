import { useMutation, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field-error'
import { toast } from '@/components/ui/toast'
import { NOTIFICATIONS_QUERY_KEY } from '@/features/notifications/useNotifications'
import { attendanceApi } from '@/lib/api/endpoints/attendance'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDate } from '@/lib/date/manila'
import { shakeInvalidFields } from '@/lib/formShake'
import type { AttendanceCorrectionRequest, AttendanceSessionType } from '@/types/attendance'

interface ReviewCorrectionRequestDialogProps {
  request: AttendanceCorrectionRequest | null
  mode: 'approve' | 'reject' | null
  onClose: () => void
  onReviewed: (message: string) => void
}

const SESSION_LABELS: Record<AttendanceSessionType, string> = {
  morning_in: 'Morning Time-In',
  morning_out: 'Morning Time-Out',
  afternoon_in: 'Afternoon Time-In',
  afternoon_out: 'Afternoon Time-Out',
}

const REJECT_QUICK_REASONS = [
  'No logbook entry',
  'Insufficient proof',
  'Duplicate request',
  'Invalid time',
] as const

export function ReviewCorrectionRequestDialog({
  request,
  mode,
  onClose,
  onReviewed,
}: ReviewCorrectionRequestDialogProps) {
  const queryClient = useQueryClient()
  const [recordedTime, setRecordedTime] = useState('')
  const [adminNotes, setAdminNotes] = useState('')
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

  useEffect(() => {
    if (request) {
      setRecordedTime(request.requested_time ?? '')
      setAdminNotes('')
      setError(null)
      setFieldErrors({})
    }
  }, [request, mode])

  const reviewMutation = useMutation({
    mutationFn: async () => {
      if (!request || !mode) {
        throw new Error('No correction request selected.')
      }
      if (mode === 'approve') {
        return attendanceApi.approveCorrectionRequest(request.id, {
          recorded_time:
            request.request_type === 'void'
              ? undefined
              : recordedTime || undefined,
          admin_notes: adminNotes.trim() || undefined,
        })
      }
      return attendanceApi.rejectCorrectionRequest(request.id, {
        admin_notes: adminNotes.trim(),
      })
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'correction-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'attendance'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'attendance-missing'] }),
        queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEY }),
      ])
      const message =
        mode === 'approve'
          ? 'Correction request approved and attendance updated.'
          : 'Correction request rejected.'
      toast.success({
        title: mode === 'approve' ? 'Correction approved' : 'Correction rejected',
        description: message,
      })
      onReviewed(message)
      onClose()
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? (err.errors ? Object.values(err.errors)[0]?.[0] : undefined) || err.message
          : 'Unable to complete review. Please try again.'
      setError(message)
      toast.error({ title: 'Review failed', description: message })
    },
  })

  if (!request || !mode) {
    return null
  }

  const isApprove = mode === 'approve'

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)

    const nextErrors: Record<string, string> = {}
    if (isApprove && request && request.request_type !== 'void' && !recordedTime) {
      nextErrors.recordedTime = 'Please enter the approved time.'
    }
    if (!isApprove && adminNotes.trim().length < 5) {
      nextErrors.adminNotes = 'Please provide a rejection reason (at least 5 characters).'
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      shakeInvalidFields(formRef.current, { focusFirst: true })
      return
    }

    setFieldErrors({})
    reviewMutation.mutate()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-correction-request-title"
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="review-correction-request-title"
              className="text-base font-semibold text-foreground"
            >
              {isApprove ? 'Approve Correction Request' : 'Reject Correction Request'}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {request.intern?.full_name ?? 'Intern'} · {formatManilaDate(request.work_date)} ·{' '}
              {SESSION_LABELS[request.scan_type]}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review dialog"
            className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3 text-xs">
          <div className="font-medium text-foreground">Intern Reason:</div>
          <p className="mt-1 text-muted-foreground">{request.reason}</p>
        </div>

        {request.day_summary && (
          <div className="mt-2.5 rounded-lg border border-border/80 bg-muted/20 px-3 py-2 text-xs">
            <div className="text-[11px] font-medium text-muted-foreground">
              Day Attendance Slots
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
              {(
                [
                  { key: 'morning_in', label: 'AM In' },
                  { key: 'morning_out', label: 'AM Out' },
                  { key: 'afternoon_in', label: 'PM In' },
                  { key: 'afternoon_out', label: 'PM Out' },
                ] as const
              ).map((slotMeta) => {
                const isTarget = request.scan_type === slotMeta.key
                const value = request.day_summary?.[slotMeta.key] ?? '—'
                return (
                  <span
                    key={slotMeta.key}
                    className={
                      isTarget
                        ? 'rounded bg-primary/10 px-1.5 py-0.5 font-semibold text-primary'
                        : 'rounded bg-muted px-1.5 py-0.5 text-muted-foreground'
                    }
                  >
                    {slotMeta.label}: {value}
                  </span>
                )
              })}
            </div>
          </div>
        )}

        <form ref={formRef} onSubmit={handleSubmit} className="mt-4 space-y-3.5" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {error}
            </div>
          )}

          {isApprove && request.request_type === 'void' && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Approving will <span className="font-semibold">void / remove</span>{' '}
              the recorded scan (
              <span className="font-semibold tabular-nums">
                {request.current_time_display ?? 'recorded time'}
              </span>
              ) while keeping the original scan immutable in history.
            </div>
          )}

          {isApprove && request.request_type !== 'void' && (
            <div className="space-y-1">
              <label
                htmlFor="review-recorded-time"
                className="block text-xs font-medium text-foreground"
              >
                Approved Time (Asia/Manila)
              </label>
              <input
                id="review-recorded-time"
                type="time"
                aria-invalid={Boolean(fieldErrors.recordedTime)}
                aria-describedby={
                  fieldErrors.recordedTime ? 'review-recorded-time-error' : undefined
                }
                value={recordedTime}
                onChange={(event) => {
                  setRecordedTime(event.target.value)
                  clearFieldError('recordedTime')
                }}
                className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm tabular-nums text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
              />
              <FieldError id="review-recorded-time-error" message={fieldErrors.recordedTime} />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="review-admin-notes"
              className="block text-xs font-medium text-foreground"
            >
              {isApprove ? 'Admin Notes (Optional)' : 'Rejection Reason (Required)'}
            </label>
            {!isApprove && (
              <div className="flex flex-wrap gap-1.5">
                {REJECT_QUICK_REASONS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      setAdminNotes(chip)
                      clearFieldError('adminNotes')
                    }}
                    className="cursor-pointer rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:text-foreground"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
            <textarea
              id="review-admin-notes"
              rows={3}
              maxLength={500}
              aria-invalid={Boolean(fieldErrors.adminNotes)}
              aria-describedby={fieldErrors.adminNotes ? 'review-admin-notes-error' : undefined}
              value={adminNotes}
              onChange={(event) => {
                setAdminNotes(event.target.value)
                clearFieldError('adminNotes')
              }}
              placeholder={
                isApprove
                  ? 'Optional audit note (defaults to intern reason if left blank)...'
                  : 'Explain why this request is rejected...'
              }
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
            />
            <FieldError id="review-admin-notes-error" message={fieldErrors.adminNotes} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={reviewMutation.isPending}
              className="cursor-pointer disabled:cursor-not-allowed"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={isApprove ? 'default' : 'destructive'}
              disabled={reviewMutation.isPending}
              className="cursor-pointer disabled:cursor-not-allowed"
            >
              {reviewMutation.isPending
                ? 'Saving...'
                : isApprove
                  ? 'Approve & Apply'
                  : 'Reject Request'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
