import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  ArrowDownToLine,
  BookUp2,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Replace,
  Sheet,
  TableProperties,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react'
import { AnimatedCheck } from '@/components/ui/animated-check'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import { attendanceApi } from '@/lib/api/endpoints/attendance'
import { triggerBlobDownload } from '@/lib/api/endpoints/reports'
import { ApiError } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import type { LogbookImportResult, LogbookImportRowResult } from '@/types/attendance'

interface ImportLogbookDialogProps {
  open: boolean
  onClose: () => void
  onImported: (result: LogbookImportResult) => void
}

type PreviewFilter = 'all' | 'error' | 'skipped'

const DEFAULT_REASON = 'Physical logbook import'

const SESSION_LABELS: Record<string, string> = {
  morning_in: 'AM In',
  morning_out: 'AM Out',
  afternoon_in: 'PM In',
  afternoon_out: 'PM Out',
}

const ROW_STATUS_STYLE: Record<
  LogbookImportRowResult['status'],
  { label: string; dot: string; text: string }
> = {
  valid: { label: 'Ready', dot: 'bg-emerald-500', text: 'text-emerald-700' },
  partial: { label: 'Partial', dot: 'bg-amber-500', text: 'text-amber-800' },
  skipped: { label: 'Skipped', dot: 'bg-muted-foreground/60', text: 'text-muted-foreground' },
  error: { label: 'Error', dot: 'bg-destructive', text: 'text-destructive' },
}

/* Format byte count concisely for the selected file card */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/* Convert backend snake_case session keys into readable DTR slot labels */
function formatSlotLabel(slot: string): string {
  return SESSION_LABELS[slot] ?? slot
}

/* Humanize backend conflict descriptions (e.g., "morning_in already recorded (qr)") */
function formatSkippedDetail(entry: string): string {
  return entry
    .replace(/\b(morning_in|morning_out|afternoon_in|afternoon_out)\b/g, (match) =>
      formatSlotLabel(match),
    )
    .replace(/\(qr\)/gi, '(QR)')
    .replace(/\(manual\)/gi, '(Manual)')
    .replace(/\(correction\)/gi, '(Correction)')
}

/* Extract a readable error string from API or generic errors */
function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message
  }
  return fallback
}

/* Modern 2-step modal for uploading physical logbook spreadsheets with live validation */
export function ImportLogbookDialog({
  open,
  onClose,
  onImported,
}: ImportLogbookDialogProps) {
  const queryClient = useQueryClient()
  const titleId = useId()
  const fileInputId = useId()
  const reasonInputId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewSeqRef = useRef(0)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [defaultReason, setDefaultReason] = useState(DEFAULT_REASON)
  const [editingReason, setEditingReason] = useState(false)
  const [preview, setPreview] = useState<LogbookImportResult | null>(null)
  const [activeFilter, setActiveFilter] = useState<PreviewFilter>('all')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [errorSeq, setErrorSeq] = useState(0)

  const showError = useCallback((message: string) => {
    setErrorMessage(message)
    setErrorSeq((seq) => seq + 1)
  }, [])

  /* Reset local dialog state and DOM file input value when closing */
  const handleClose = useCallback(() => {
    previewSeqRef.current += 1
    setSelectedFile(null)
    setIsDragging(false)
    setDefaultReason(DEFAULT_REASON)
    setEditingReason(false)
    setPreview(null)
    setActiveFilter('all')
    setErrorMessage(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    onClose()
  }, [onClose])

  /* Download the pre-formatted Excel workbook template with Active Interns lookup */
  const templateMutation = useMutation({
    mutationFn: () => attendanceApi.downloadLogbookTemplate(),
    onSuccess: ({ blob, filename }) => {
      setErrorMessage(null)
      triggerBlobDownload(blob, filename ?? 'dswd-logbook-import-template.xlsx')
    },
    onError: (error) => {
      showError(extractErrorMessage(error, 'Could not download the Excel template.'))
    },
  })

  /* Auto-validate an uploaded spreadsheet via dry-run without saving to DB */
  const previewMutation = useMutation({
    mutationFn: ({ file, reason }: { file: File; reason: string; seq: number }) =>
      attendanceApi.importLogbook({ file, dry_run: true, default_reason: reason }),
    onSuccess: (result, variables) => {
      // Ignore stale responses if the user swapped or cleared the file mid-request.
      if (variables.seq !== previewSeqRef.current) return
      setErrorMessage(null)
      setPreview(result)
      setActiveFilter(result.error_rows > 0 && result.imported_scans === 0 ? 'error' : 'all')
    },
    onError: (error, variables) => {
      if (variables.seq !== previewSeqRef.current) return
      setPreview(null)
      showError(
        extractErrorMessage(error, 'Could not read that file. Check the format and try again.'),
      )
    },
  })

  /* Persist validated logbook rows */
  const confirmMutation = useMutation({
    mutationFn: () => {
      if (!selectedFile) {
        throw new Error('Choose an Excel or CSV file first.')
      }
      return attendanceApi.importLogbook({
        file: selectedFile,
        dry_run: false,
        default_reason: defaultReason.trim() || DEFAULT_REASON,
      })
    },
    onSuccess: (result) => {
      setErrorMessage(null)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance-missing'] })
      toast.success({
        title: 'Logbook imported',
        description: `Saved ${result.imported_scans} scan${result.imported_scans === 1 ? '' : 's'} across ${result.valid_rows} row${result.valid_rows === 1 ? '' : 's'}.`,
      })
      onImported(result)
      handleClose()
    },
    onError: (error) => {
      showError(extractErrorMessage(error, 'Import failed. Please try again.'))
    },
  })

  const isChecking = previewMutation.isPending
  const isImporting = confirmMutation.isPending

  /* Allow Escape dismissal whenever an import write is not in flight */
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isImporting) {
        handleClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, isImporting, handleClose])

  /* Filter preview rows when focusing Errors or Skipped */
  const filteredRows = useMemo(() => {
    if (!preview) return []
    if (activeFilter === 'error') {
      return preview.rows.filter((row) => row.status === 'error')
    }
    if (activeFilter === 'skipped') {
      return preview.rows.filter((row) => row.status === 'skipped' || row.skipped_slots.length > 0)
    }
    return preview.rows
  }, [preview, activeFilter])

  /* Compute proportional widths for the compact 3px validation breakdown bar */
  const rowBreakdown = useMemo(() => {
    if (!preview || preview.total_rows === 0) return null
    let readyCount = 0
    let skippedCount = 0
    let errorCount = 0
    for (const row of preview.rows) {
      if (row.status === 'error') errorCount += 1
      else if (row.status === 'skipped') skippedCount += 1
      else readyCount += 1
    }
    const total = preview.total_rows
    return {
      readyPct: (readyCount / total) * 100,
      skippedPct: (skippedCount / total) * 100,
      errorPct: (errorCount / total) * 100,
    }
  }, [preview])

  if (!open) {
    return null
  }

  /* Select a file and immediately validate it in the background */
  function handleFileSelected(file: File | null) {
    if (!file) return
    const lowerName = file.name.toLowerCase()
    if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.csv')) {
      showError('Please upload an Excel (.xlsx) or CSV (.csv) file.')
      return
    }
    previewSeqRef.current += 1
    const seq = previewSeqRef.current
    setSelectedFile(file)
    setPreview(null)
    setActiveFilter('all')
    setErrorMessage(null)
    previewMutation.mutate({
      file,
      reason: defaultReason.trim() || DEFAULT_REASON,
      seq,
    })
  }

  /* Clear selected file and DOM input value so re-selecting a fixed file fires onChange */
  function clearSelectedFile() {
    previewSeqRef.current += 1
    setSelectedFile(null)
    setPreview(null)
    setActiveFilter('all')
    setErrorMessage(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  function openFilePicker() {
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
      fileInputRef.current.click()
    }
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setIsDragging(false)
    if (isImporting) return
    handleFileSelected(event.dataTransfer.files?.[0] ?? null)
  }

  const isExcelFile = selectedFile?.name.toLowerCase().endsWith('.xlsx') ?? false
  const canImport = Boolean(preview && preview.imported_scans > 0 && !isChecking && !isImporting)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 animate-in fade-in-0 duration-150"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isImporting) {
          handleClose()
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[0_12px_32px_-8px_rgba(23,37,84,0.16),0_2px_6px_rgba(23,37,84,0.06)] animate-in fade-in-0 zoom-in-[0.98] duration-150"
      >
        {/* Header with ledger-import emblem */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15"
            >
              <BookUp2 className="size-4.5" />
            </span>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-[15px] font-semibold tracking-[-0.01em] text-foreground"
              >
                Import Logbook
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Upload paper attendance from Excel or CSV.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isImporting}
            aria-label="Close import dialog"
            className="cursor-pointer rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto px-5 py-4">
          <input
            ref={fileInputRef}
            id={fileInputId}
            type="file"
            aria-label="Logbook File (.xlsx or .csv)"
            disabled={isImporting}
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(event) => {
              const next = event.target.files?.[0] ?? null
              if (next) {
                handleFileSelected(next)
              }
            }}
            className="sr-only"
          />

          {/* Focal hero dropzone (before selection) or compact active file card */}
          {!selectedFile ? (
            <label
              htmlFor={fileInputId}
              onDragOver={(event) => {
                event.preventDefault()
                if (!isImporting) setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={cn(
                'group relative flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-all duration-150',
                'bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:16px_16px]',
                isDragging
                  ? 'border-primary bg-accent/60 ring-2 ring-primary/15'
                  : 'border-border bg-muted/15 hover:border-primary/60 hover:bg-accent/30',
                isImporting && 'pointer-events-none opacity-60',
              )}
            >
              {/* Layered ledger-sheet emblem that subtly lifts on hover or drag */}
              <div
                aria-hidden="true"
                className={cn(
                  'relative mb-3.5 flex size-13 items-center justify-center transition-transform duration-150',
                  isDragging ? '-translate-y-1 scale-105' : 'group-hover:-translate-y-0.5',
                )}
              >
                <span className="absolute inset-0 -rotate-6 rounded-xl border border-border bg-muted/70" />
                <span className="relative flex size-12 items-center justify-center rounded-xl border border-border bg-card text-primary shadow-xs">
                  <TableProperties className="size-5.5" />
                </span>
                <span className="absolute -right-1.5 -bottom-1.5 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-card">
                  <FileUp className="size-3.5" />
                </span>
              </div>

              <span className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                {isDragging ? 'Release to check file' : 'Drop your logbook spreadsheet here'}
              </span>
              <span className="mt-1 text-xs text-muted-foreground">
                or{' '}
                <span className="font-medium text-primary underline decoration-primary/40 underline-offset-2 group-hover:decoration-primary">
                  click to browse
                </span>{' '}
                from this computer
              </span>

              <div className="mt-3.5 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <span className="rounded-md border border-border bg-card px-2 py-0.5 text-foreground">
                  .XLSX
                </span>
                <span className="rounded-md border border-border bg-card px-2 py-0.5 text-foreground">
                  .CSV
                </span>
                <span className="px-1 text-muted-foreground">Up to 5 MB</span>
              </div>
            </label>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 px-3.5 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'inline-flex size-9 shrink-0 items-center justify-center rounded-lg ring-1',
                      isExcelFile
                        ? 'bg-emerald-50 text-emerald-700 ring-emerald-200/80'
                        : 'bg-primary/10 text-primary ring-primary/15',
                    )}
                  >
                    {isChecking ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : isExcelFile ? (
                      <Sheet className="size-4.5" />
                    ) : (
                      <FileSpreadsheet className="size-4.5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-foreground">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {formatFileSize(selectedFile.size)}
                      {isChecking ? ' · Checking rows...' : ''}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isImporting}
                    onClick={openFilePicker}
                    className="cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Replace className="size-3.5" aria-hidden="true" />
                    Replace
                  </Button>
                  <button
                    type="button"
                    onClick={clearSelectedFile}
                    disabled={isImporting}
                    aria-label="Remove selected file"
                    className="cursor-pointer rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Collapsible audit note */}
              {!editingReason ? (
                <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
                  <span className="truncate">
                    Audit note:{' '}
                    <span className="font-medium text-foreground">
                      {defaultReason.trim() || DEFAULT_REASON}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => setEditingReason(true)}
                    className="ml-2 shrink-0 cursor-pointer font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Edit
                  </button>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label htmlFor={reasonInputId} className="text-xs font-medium text-foreground">
                      Audit note
                    </label>
                    <button
                      type="button"
                      onClick={() => setEditingReason(false)}
                      className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      Done
                    </button>
                  </div>
                  <input
                    id={reasonInputId}
                    type="text"
                    value={defaultReason}
                    maxLength={255}
                    disabled={isImporting}
                    onChange={(event) => setDefaultReason(event.target.value)}
                    placeholder={DEFAULT_REASON}
                    className="h-9 w-full rounded-lg border border-input bg-card px-3 text-[13px] text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60"
                  />
                </div>
              )}
            </div>
          )}

          {/* Error alert */}
          {errorMessage && (
            <div
              key={errorSeq}
              role="alert"
              className="animate-field-shake flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Auto-validated preview */}
          {preview && (
            <div className="space-y-2.5" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {preview.imported_scans > 0 && <AnimatedCheck size="xs" />}
                  <span className="tabular-nums text-foreground">
                    {preview.imported_scans} scan{preview.imported_scans === 1 ? '' : 's'} ready
                  </span>
                  {preview.skipped_slots > 0 && (
                    <span className="tabular-nums text-amber-800">
                      · {preview.skipped_slots} skipped
                    </span>
                  )}
                  {preview.error_rows > 0 && (
                    <span className="tabular-nums text-destructive">
                      · {preview.error_rows} error{preview.error_rows === 1 ? '' : 's'}
                    </span>
                  )}
                </div>

                {(preview.error_rows > 0 || preview.skipped_slots > 0) && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-pressed={activeFilter === 'all'}
                      onClick={() => setActiveFilter('all')}
                      className={cn(
                        'cursor-pointer rounded-md px-2 py-1 text-xs font-medium transition-colors',
                        activeFilter === 'all'
                          ? 'bg-accent text-primary'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                      )}
                    >
                      All ({preview.total_rows})
                    </button>
                    {preview.error_rows > 0 && (
                      <button
                        type="button"
                        aria-pressed={activeFilter === 'error'}
                        onClick={() => setActiveFilter('error')}
                        className={cn(
                          'cursor-pointer rounded-md px-2 py-1 text-xs font-medium transition-colors',
                          activeFilter === 'error'
                            ? 'bg-destructive/10 text-destructive'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                        )}
                      >
                        Errors ({preview.error_rows})
                      </button>
                    )}
                    {preview.skipped_slots > 0 && (
                      <button
                        type="button"
                        aria-pressed={activeFilter === 'skipped'}
                        onClick={() => setActiveFilter('skipped')}
                        className={cn(
                          'cursor-pointer rounded-md px-2 py-1 text-xs font-medium transition-colors',
                          activeFilter === 'skipped'
                            ? 'bg-amber-100 text-amber-900'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                        )}
                      >
                        Skipped
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Thin proportional breakdown bar */}
              {rowBreakdown && (
                <div
                  aria-hidden="true"
                  className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted"
                >
                  {rowBreakdown.readyPct > 0 && (
                    <span
                      className="bg-emerald-500 transition-all duration-300"
                      style={{ width: `${rowBreakdown.readyPct}%` }}
                    />
                  )}
                  {rowBreakdown.skippedPct > 0 && (
                    <span
                      className="bg-amber-400 transition-all duration-300"
                      style={{ width: `${rowBreakdown.skippedPct}%` }}
                    />
                  )}
                  {rowBreakdown.errorPct > 0 && (
                    <span
                      className="bg-destructive transition-all duration-300"
                      style={{ width: `${rowBreakdown.errorPct}%` }}
                    />
                  )}
                </div>
              )}

              {preview.imported_scans === 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                  <AlertCircle
                    className="mt-0.5 size-3.5 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <span>No new scans to import. Fix the errors below and click Replace.</span>
                </div>
              )}

              <div className="max-h-56 overflow-auto rounded-lg border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-border bg-muted/70 text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">#</th>
                      <th scope="col" className="px-3 py-2 font-medium">Intern</th>
                      <th scope="col" className="px-3 py-2 font-medium">Date</th>
                      <th scope="col" className="px-3 py-2 font-medium">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredRows.map((row) => {
                      const style = ROW_STATUS_STYLE[row.status]
                      return (
                        <tr key={row.row_number} className="align-top transition-colors hover:bg-muted/25">
                          <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                            {row.row_number}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium tabular-nums text-foreground">
                              {row.intern_code || '—'}
                            </div>
                            {row.intern_name && (
                              <div className="text-xs text-muted-foreground">{row.intern_name}</div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-foreground">
                            {row.work_date || '—'}
                          </td>
                          <td className="space-y-1 px-3 py-2.5">
                            <div className={cn('inline-flex items-center gap-1.5 font-medium', style.text)}>
                              <span
                                aria-hidden="true"
                                className={cn('size-1.5 rounded-full', style.dot)}
                              />
                              {style.label}
                            </div>
                            {row.errors.length > 0 && (
                              <div className="text-destructive">{row.errors.join(' ')}</div>
                            )}
                            {row.slots_to_import.length > 0 && (
                              <div className="text-muted-foreground">
                                {row.slots_to_import.map(formatSlotLabel).join(', ')}
                              </div>
                            )}
                            {row.skipped_slots.length > 0 && (
                              <div className="text-amber-800">
                                {row.skipped_slots.map(formatSkippedDetail).join('; ')}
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

          {/* Excel template attachment card placed cleanly beneath the hero dropzone */}
          {!selectedFile && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80"
                >
                  <Sheet className="size-4.5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-foreground">
                    DSWD Logbook Template (.xlsx)
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    Pre-formatted columns with Active Interns lookup
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Download Excel template (.xlsx)"
                disabled={templateMutation.isPending}
                onClick={() => templateMutation.mutate()}
                className="shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                {templateMutation.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowDownToLine className="size-3.5" aria-hidden="true" />
                )}
                {templateMutation.isPending ? 'Preparing...' : 'Download'}
              </Button>
            </div>
          )}
        </div>

        {/* Clean 2-button footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-border bg-muted/25 px-5 py-3 sm:flex-row sm:items-center sm:justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClose}
            disabled={isImporting}
            className="cursor-pointer disabled:cursor-not-allowed"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!canImport}
            onClick={() => confirmMutation.mutate()}
            className="cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed"
          >
            {isImporting ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
            )}
            {isImporting
              ? 'Importing...'
              : preview && preview.imported_scans > 0
                ? `Import ${preview.imported_scans} Scan${preview.imported_scans === 1 ? '' : 's'}`
                : 'Import'}
          </Button>
        </div>
      </div>
    </div>
  )
}
