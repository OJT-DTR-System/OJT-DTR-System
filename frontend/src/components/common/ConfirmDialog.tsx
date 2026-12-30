import { AlertCircle, AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react'
import { useEffect, useId, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field-error'
import { cn } from '@/lib/utils'

interface ConfirmDialogProps {
  open: boolean
  title: string
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'default' | 'destructive'
  isPending?: boolean
  error?: string | null
  reason?: {
    label: string
    placeholder?: string
    value: string
    onChange: (value: string) => void
    required?: boolean
    minLength?: number
    error?: string | null
  }
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  isPending = false,
  error = null,
  reason,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId()
  const reasonId = useId()

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isPending) {
        onCancel()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, isPending, onCancel])

  if (!open) return null

  const trimmedReason = reason?.value.trim() ?? ''
  const reasonMinLength = reason?.minLength ?? 1
  const reasonTooShort =
    Boolean(reason?.required) && trimmedReason.length < reasonMinLength
  const isDestructive = variant === 'destructive'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[1px] animate-in fade-in-0 duration-150"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isPending) {
          onCancel()
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-[440px] overflow-hidden rounded-xl border border-border bg-card shadow-[0_12px_32px_-8px_rgba(23,37,84,0.16),0_2px_6px_rgba(23,37,84,0.06)] animate-in fade-in-0 zoom-in-[0.98] duration-150"
      >
        {/* Header with restrained semantic icon badge */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3.5">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                'mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg',
                isDestructive
                  ? 'bg-destructive/10 text-destructive'
                  : 'bg-primary/10 text-primary',
              )}
            >
              {isDestructive ? (
                <AlertTriangle className="size-4" />
              ) : (
                <CheckCircle2 className="size-4" />
              )}
            </span>
            <h2
              id={titleId}
              className="pt-1 text-[15px] font-semibold tracking-[-0.01em] text-foreground"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isPending}
            aria-label="Close dialog"
            className="cursor-pointer rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-3.5 px-5 pb-4">
          {description && (
            <div className="text-[13px] leading-relaxed text-muted-foreground">
              {description}
            </div>
          )}

          {reason && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={reasonId}
                  className="block text-xs font-medium text-foreground"
                >
                  {reason.label}
                  {reason.required && <span className="ml-0.5 text-destructive">*</span>}
                </label>
                {reason.required && reason.minLength && (
                  <span
                    className={cn(
                      'text-[11px] font-medium tabular-nums transition-colors',
                      reasonTooShort ? 'text-muted-foreground' : 'text-emerald-600',
                    )}
                  >
                    {trimmedReason.length}/{reason.minLength} min
                  </span>
                )}
              </div>
              <textarea
                id={reasonId}
                rows={3}
                value={reason.value}
                onChange={(event) => reason.onChange(event.target.value)}
                placeholder={reason.placeholder}
                disabled={isPending}
                aria-invalid={Boolean(reason.error)}
                aria-describedby={reason.error ? `${reasonId}-error` : undefined}
                className="w-full resize-none rounded-lg border border-input bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
              />
              {reason.error ? (
                <FieldError id={`${reasonId}-error`} message={reason.error} />
              ) : reason.minLength ? (
                <p className="text-[11px] text-muted-foreground">
                  Minimum {reason.minLength} characters required for audit log.
                </p>
              ) : null}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="animate-field-shake flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/25 px-5 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={isPending}
            className="cursor-pointer disabled:cursor-not-allowed"
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={isPending || reasonTooShort}
            onClick={onConfirm}
            className={cn(
              'cursor-pointer disabled:cursor-not-allowed',
              isDestructive &&
                'bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/30',
            )}
          >
            {isPending && <Loader2 className="size-3.5 animate-spin" />}
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
