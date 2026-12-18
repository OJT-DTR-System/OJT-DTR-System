import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { attendanceApi } from '@/lib/api/endpoints/attendance'
import { ApiError } from '@/lib/api/errors'
import type { LogbookImportResult, LogbookImportRowResult } from '@/types/attendance'

interface ImportLogbookDialogProps {
  open: boolean
  onClose: () => void
  onImported: (result: LogbookImportResult) => void
}

const TEMPLATE_CSV = [
  'intern_code,work_date,morning_in,morning_out,afternoon_in,afternoon_out,reason',
  'OJT-2026-0001,2026-12-14,07:55,12:00,12:55,18:00,Physical logbook import',
].join('\n')

const ROW_STATUS_STYLE: Record<LogbookImportRowResult['status'], { label: string; className: string }> = {
  valid: { label: 'Valid', className: 'bg-emerald-100 text-emerald-800' },
  partial: { label: 'Partial', className: 'bg-amber-100 text-amber-800' },
  skipped: { label: 'Skipped', className: 'bg-slate-100 text-slate-700' },
  error: { label: 'Error', className: 'bg-red-100 text-red-800' },
}

/* Modal dialog for previewing and bulk-importing physical logbook attendance CSV files */
export function ImportLogbookDialog({
  open,
  onClose,
  onImported,
}: ImportLogbookDialogProps) {
  const queryClient = useQueryClient()
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [defaultReason, setDefaultReason] = useState('Physical logbook import')
  const [preview, setPreview] = useState<LogbookImportResult | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const importMutation = useMutation({
    mutationFn: (dryRun: boolean) => {
      if (!selectedFile) {
        throw new Error('Please choose a CSV file first.')
      }
      return attendanceApi.importLogbook({
        file: selectedFile,
        dry_run: dryRun,
        default_reason: defaultReason,
      })
    },
    onSuccess: (result) => {
      setErrorMessage(null)
      if (result.dry_run) {
        setPreview(result)
        return
      }
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance-missing'] })
      onImported(result)
      handleClose()
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setErrorMessage(error.message)
      } else if (error instanceof Error) {
        setErrorMessage(error.message)
      } else {
        setErrorMessage('Failed to process logbook CSV file.')
      }
    },
  })

  if (!open) {
    return null
  }

  /* Reset local dialog state when closing */
  function handleClose() {
    setSelectedFile(null)
    setPreview(null)
    setErrorMessage(null)
    onClose()
  }

  /* Trigger client-side download of a starter CSV template */
  function handleDownloadTemplate() {
    const blob = new Blob([TEMPLATE_CSV], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'dswd-logbook-import-template.csv'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const canConfirm = Boolean(preview && preview.imported_scans > 0 && !importMutation.isPending)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-logbook-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="size-5 text-primary" aria-hidden="true" />
            <div>
              <h2 id="import-logbook-title" className="text-base font-semibold text-foreground">
                Import Physical Logbook (CSV)
              </h2>
              <p className="text-xs text-muted-foreground">
                Imported entries preserve original paper dates/times, are tagged as Manual, and never overwrite existing QR scans.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close import dialog"
            className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-xs">
            <span className="text-muted-foreground">
              Required columns: <code className="font-mono text-foreground">intern_code</code>,{' '}
              <code className="font-mono text-foreground">work_date</code> + at least one time slot (
              <code className="font-mono text-foreground">morning_in</code>,{' '}
              <code className="font-mono text-foreground">morning_out</code>,{' '}
              <code className="font-mono text-foreground">afternoon_in</code>,{' '}
              <code className="font-mono text-foreground">afternoon_out</code>).
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadTemplate}
              className="cursor-pointer"
            >
              <Download className="size-3.5" />
              Download Template
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="logbook-csv-file" className="block text-xs font-medium text-foreground">
                Logbook CSV File
              </label>
              <input
                id="logbook-csv-file"
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => {
                  setSelectedFile(event.target.files?.[0] ?? null)
                  setPreview(null)
                  setErrorMessage(null)
                }}
                className="block w-full cursor-pointer rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground file:mr-2 file:cursor-pointer file:rounded file:border-0 file:bg-muted file:px-2 file:py-1 file:text-xs file:font-medium"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="logbook-default-reason" className="block text-xs font-medium text-foreground">
                Default Reason (when row reason is blank)
              </label>
              <input
                id="logbook-default-reason"
                type="text"
                value={defaultReason}
                maxLength={255}
                onChange={(event) => setDefaultReason(event.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground"
              />
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {preview && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">Total Rows</div>
                  <div className="text-base font-semibold tabular-nums text-foreground">{preview.total_rows}</div>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                  <div className="text-[11px] text-emerald-700">Scans to Import</div>
                  <div className="text-base font-semibold tabular-nums text-emerald-900">{preview.imported_scans}</div>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2">
                  <div className="text-[11px] text-amber-700">Skipped Conflicts</div>
                  <div className="text-base font-semibold tabular-nums text-amber-900">{preview.skipped_slots}</div>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50/70 px-3 py-2">
                  <div className="text-[11px] text-red-700">Error Rows</div>
                  <div className="text-base font-semibold tabular-nums text-red-900">{preview.error_rows}</div>
                </div>
              </div>

              <div className="max-h-60 overflow-auto rounded-lg border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-border bg-muted/60 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Row</th>
                      <th className="px-3 py-2 font-medium">Intern</th>
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {preview.rows.map((row) => {
                      const style = ROW_STATUS_STYLE[row.status]
                      return (
                        <tr key={row.row_number}>
                          <td className="px-3 py-2 tabular-nums text-muted-foreground">#{row.row_number}</td>
                          <td className="px-3 py-2">
                            <div className="font-medium text-foreground">{row.intern_code || '—'}</div>
                            {row.intern_name && (
                              <div className="text-[11px] text-muted-foreground">{row.intern_name}</div>
                            )}
                          </td>
                          <td className="px-3 py-2 tabular-nums whitespace-nowrap">{row.work_date || '—'}</td>
                          <td className="px-3 py-2">
                            <Badge className={`px-1.5 text-[11px] ${style.className}`}>{style.label}</Badge>
                          </td>
                          <td className="px-3 py-2 text-[11px]">
                            {row.errors.length > 0 && (
                              <div className="text-red-700">{row.errors.join(' ')}</div>
                            )}
                            {row.slots_to_import.length > 0 && (
                              <div className="text-emerald-700">
                                Import: {row.slots_to_import.join(', ')}
                              </div>
                            )}
                            {row.skipped_slots.length > 0 && (
                              <div className="text-amber-700">
                                Skipped: {row.skipped_slots.join('; ')}
                              </div>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
          <Button
            type="button"
            variant="outline"
            onClick={handleClose}
            disabled={importMutation.isPending}
            className="cursor-pointer disabled:cursor-not-allowed"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!selectedFile || importMutation.isPending}
            onClick={() => importMutation.mutate(true)}
            className="cursor-pointer disabled:cursor-not-allowed"
          >
            <Upload className="size-4" />
            {importMutation.isPending ? 'Validating...' : 'Preview Import'}
          </Button>
          <Button
            type="button"
            disabled={!canConfirm}
            onClick={() => importMutation.mutate(false)}
            className="cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed"
          >
            <CheckCircle2 className="size-4" />
            {importMutation.isPending ? 'Importing...' : `Confirm Import (${preview?.imported_scans ?? 0})`}
          </Button>
        </div>
      </div>
    </div>
  )
}
