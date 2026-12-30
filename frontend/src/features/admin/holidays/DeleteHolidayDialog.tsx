import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field-error'
import { holidaysApi } from '@/lib/api/endpoints/holidays'
import { ApiError } from '@/lib/api/errors'
import { shakeInvalidFields } from '@/lib/formShake'
import type { Holiday } from '@/types/holiday'

interface DeleteHolidayDialogProps {
  holiday: Holiday | null
  onClose: () => void
  onDeleted: (message: string) => void
}

export function DeleteHolidayDialog({ holiday, onClose, onDeleted }: DeleteHolidayDialogProps) {
  const queryClient = useQueryClient()
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (holiday) {
      setReason('')
      setReasonError(null)
      setError(null)
    }
  }, [holiday])

  const mutation = useMutation({
    mutationFn: async () => {
      if (!holiday) throw new Error('No holiday selected')
      return holidaysApi.remove(holiday.id, reason.trim())
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'holidays'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'holiday-candidates'] })
      const removedName = holiday?.name ?? 'Holiday'
      onDeleted(`Removed "${removedName}" from the holiday calendar.`)
      onClose()
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setError(Object.values(err.errors ?? {}).flat()[0] ?? err.message)
      } else {
        setError('Unable to remove holiday. Please try again.')
      }
    },
  })

  if (!holiday) return null

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (reason.trim().length < 5) {
      setReasonError('Please provide a reason (at least 5 characters).')
      shakeInvalidFields(formRef.current, { focusFirst: true })
      return
    }
    setReasonError(null)
    mutation.mutate()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-holiday-dialog-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-[#DC2626]" />
            <h2 id="delete-holiday-dialog-title" className="text-base font-semibold text-[#172554]">
              Remove Holiday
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
          <p className="text-sm text-[#334155]">
            Remove <span className="font-semibold text-[#172554]">{holiday.name}</span> (
            {holiday.holiday_date})? Affected interns&apos; OJT progress will be recalculated and
            this action will be recorded in the audit log.
          </p>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="delete-holiday-reason"
              className="mb-1 block text-xs font-medium text-[#172554]"
            >
              Reason for removal <span className="text-[#DC2626]">*</span>
            </label>
            <textarea
              id="delete-holiday-reason"
              rows={3}
              maxLength={500}
              aria-invalid={Boolean(reasonError)}
              aria-describedby={reasonError ? 'delete-holiday-reason-error' : undefined}
              placeholder="Explain why this confirmed holiday is being removed..."
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
                if (reasonError) setReasonError(null)
              }}
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172554] transition-colors focus:border-[#DC2626] focus:outline-none focus:ring-2 focus:ring-red-200 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/20"
            />
            <FieldError id="delete-holiday-reason-error" message={reasonError} />
          </div>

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
              className="cursor-pointer bg-[#DC2626] text-white hover:bg-[#B91C1C] disabled:cursor-not-allowed"
            >
              {mutation.isPending ? 'Removing...' : 'Remove Holiday'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
