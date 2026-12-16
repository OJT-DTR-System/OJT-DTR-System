import { useQuery } from '@tanstack/react-query'
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  Search,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { internsApi } from '@/lib/api/endpoints/interns'
import {
  reportsApi,
  triggerBlobDownload,
  type DtrReportFormat,
} from '@/lib/api/endpoints/reports'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDate, getManilaTodayIso } from '@/lib/date/manila'
import { cn } from '@/lib/utils'
import type { User } from '@/types/auth'

/* Compute default Manila month-to-date range (YYYY-MM-01 to today) */
function getCurrentMonthRange(): { from: string; to: string } {
  const today = getManilaTodayIso()
  return {
    from: `${today.slice(0, 7)}-01`,
    to: today,
  }
}

/* Compute previous full calendar month in Asia/Manila */
function getPreviousMonthRange(): { from: string; to: string } {
  const today = getManilaTodayIso()
  const [yearStr, monthStr] = today.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const prevYear = month === 1 ? year - 1 : year
  const prevMonth = month === 1 ? 12 : month - 1
  const lastDay = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate()
  const mm = String(prevMonth).padStart(2, '0')
  const dd = String(lastDay).padStart(2, '0')
  return {
    from: `${prevYear}-${mm}-01`,
    to: `${prevYear}-${mm}-${dd}`,
  }
}

/* Compute last 15 days ending today in Asia/Manila */
function getLast15DaysRange(): { from: string; to: string } {
  const today = getManilaTodayIso()
  const end = new Date(`${today}T00:00:00+08:00`)
  const start = new Date(end.getTime() - 14 * 24 * 60 * 60 * 1000)
  const from = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(start)
  return { from, to: today }
}

function getInternProfileId(user: User): number | null {
  return user.intern_profile?.id ?? null
}

export function ReportsPage() {
  const initialRange = useMemo(() => getCurrentMonthRange(), [])
  const [from, setFrom] = useState(initialRange.from)
  const [to, setTo] = useState(initialRange.to)
  const [format, setFormat] = useState<DtrReportFormat>('pdf')
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [isExporting, setIsExporting] = useState(false)
  const [isPreviewing, setIsPreviewing] = useState(false)
  const [previewState, setPreviewState] = useState<{
    url: string
    blob: Blob
    filename: string
  } | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [lastDownloadName, setLastDownloadName] = useState<string | null>(null)

  /* Clean up object URL when preview closes or component unmounts */
  useEffect(() => {
    return () => {
      if (previewState?.url) {
        URL.revokeObjectURL(previewState.url)
      }
    }
  }, [previewState])

  /* Fetch active/approved interns for single or batch DTR export selection */
  const internsQuery = useQuery({
    queryKey: ['admin', 'reports', 'interns'],
    queryFn: () => internsApi.list({ per_page: 100 }),
  })

  const selectableInterns = useMemo(() => {
    const items = internsQuery.data?.data ?? []
    return items.filter((u) => getInternProfileId(u) !== null)
  }, [internsQuery.data])

  const filteredInterns = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return selectableInterns
    return selectableInterns.filter((u) => {
      const code = u.intern_profile?.intern_code?.toLowerCase() ?? ''
      const school = u.intern_profile?.school?.toLowerCase() ?? ''
      return (
        u.name.toLowerCase().includes(term) ||
        code.includes(term) ||
        school.includes(term)
      )
    })
  }, [selectableInterns, search])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const isDateRangeInvalid = Boolean(from && to && to < from)
  const isBusy = isExporting || isPreviewing
  const canExport =
    selectedIds.length > 0 && Boolean(from) && Boolean(to) && !isDateRangeInvalid && !isBusy

  /* Toggle a single intern profile ID in the export selection */
  function toggleIntern(profileId: number) {
    setSelectedIds((prev) =>
      prev.includes(profileId) ? prev.filter((id) => id !== profileId) : [...prev, profileId],
    )
    setErrorMessage(null)
  }

  /* Select all currently filtered interns */
  function handleSelectAllVisible() {
    const visibleIds = filteredInterns
      .map(getInternProfileId)
      .filter((id): id is number => id !== null)
    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])))
    setErrorMessage(null)
  }

  /* Clear all selected interns */
  function handleClearSelection() {
    setSelectedIds([])
    setErrorMessage(null)
  }

  /* Request DTR export blob from backend and trigger browser file download */
  async function handleExport() {
    if (!canExport) return
    setIsExporting(true)
    setErrorMessage(null)
    setLastDownloadName(null)

    try {
      const result = await reportsApi.exportDtr({
        internIds: selectedIds,
        from,
        to,
        format,
      })

      const fallbackName =
        selectedIds.length === 1
          ? `DTR-${from}_to_${to}.${format}`
          : `DTR-Batch-${selectedIds.length}-Interns-${from}_to_${to}.${format}`
      const filename = result.filename ?? fallbackName

      triggerBlobDownload(result.blob, filename)
      setLastDownloadName(filename)
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message)
      } else {
        setErrorMessage('Failed to generate DTR report. Please try again.')
      }
    } finally {
      setIsExporting(false)
    }
  }

  /* Fetch PDF blob and open inline preview modal before downloading */
  async function handlePreviewPdf() {
    if (!canExport || format !== 'pdf') return
    setIsPreviewing(true)
    setErrorMessage(null)

    try {
      const result = await reportsApi.exportDtr({
        internIds: selectedIds,
        from,
        to,
        format: 'pdf',
      })

      const fallbackName =
        selectedIds.length === 1
          ? `DTR-${from}_to_${to}.pdf`
          : `DTR-Batch-${selectedIds.length}-Interns-${from}_to_${to}.pdf`
      const filename = result.filename ?? fallbackName
      const url = URL.createObjectURL(result.blob)

      setPreviewState((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url)
        return { url, blob: result.blob, filename }
      })
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message)
      } else {
        setErrorMessage('Failed to preview PDF report. Please try again.')
      }
    } finally {
      setIsPreviewing(false)
    }
  }

  /* Download already-loaded PDF blob from the preview modal */
  function handleDownloadFromPreview() {
    if (!previewState) return
    triggerBlobDownload(previewState.blob, previewState.filename)
    setLastDownloadName(previewState.filename)
  }

  function handleClosePreview() {
    setPreviewState((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url)
      return null
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="DTR Reports"
        description="Generate official printable PDF or Excel Daily Time Records for one or multiple interns."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left column: Intern selector */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-[var(--dswd-navy)]" />
              <h2 className="text-base font-semibold text-slate-900">Select Interns</h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                {selectedIds.length} selected
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSelectAllVisible}
                disabled={filteredInterns.length === 0}
                className="cursor-pointer disabled:cursor-not-allowed"
              >
                Select All
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleClearSelection}
                disabled={selectedIds.length === 0}
                className="cursor-pointer disabled:cursor-not-allowed"
              >
                Clear
              </Button>
            </div>
          </div>

          <div className="relative mt-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by intern name, ID code, or school..."
              aria-label="Search interns"
              className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--dswd-navy)] focus:outline-none focus:ring-2 focus:ring-[var(--dswd-navy)]/15"
            />
          </div>

          <div className="mt-4 max-h-[420px] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {internsQuery.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading interns...
              </div>
            ) : internsQuery.isError ? (
              <div className="flex items-center gap-2 p-4 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                Could not load interns list.
              </div>
            ) : filteredInterns.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No matching interns found.
              </div>
            ) : (
              filteredInterns.map((intern) => {
                const profileId = getInternProfileId(intern)!
                const checked = selectedSet.has(profileId)
                return (
                  <label
                    key={profileId}
                    className={cn(
                      'flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50',
                      checked && 'bg-blue-50/50',
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleIntern(profileId)}
                        className="h-4 w-4 cursor-pointer rounded border-slate-300 text-[var(--dswd-navy)] focus:ring-[var(--dswd-navy)]"
                      />
                      <div>
                        <p className="text-sm font-medium text-slate-900">{intern.name}</p>
                        <p className="text-xs text-slate-500">
                          {intern.intern_profile?.intern_code ?? '—'} ·{' '}
                          {intern.intern_profile?.school ?? '—'}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-600">
                      {intern.intern_profile?.ojt_status ?? intern.account_status}
                    </span>
                  </label>
                )
              })
            )}
          </div>
        </section>

        {/* Right column: Date range, format, and export action */}
        <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Report Options</h2>
            <p className="mt-1 text-xs text-slate-500">
              All dates and rendered hours are computed in Asia/Manila timezone.
            </p>
          </div>

          {/* Date range inputs and quick presets */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="report-from"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  From Date
                </label>
                <input
                  id="report-from"
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[var(--dswd-navy)] focus:outline-none focus:ring-2 focus:ring-[var(--dswd-navy)]/15"
                />
              </div>
              <div>
                <label
                  htmlFor="report-to"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  To Date
                </label>
                <input
                  id="report-to"
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[var(--dswd-navy)] focus:outline-none focus:ring-2 focus:ring-[var(--dswd-navy)]/15"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const range = getCurrentMonthRange()
                  setFrom(range.from)
                  setTo(range.to)
                }}
                className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
              >
                This Month
              </button>
              <button
                type="button"
                onClick={() => {
                  const range = getPreviousMonthRange()
                  setFrom(range.from)
                  setTo(range.to)
                }}
                className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
              >
                Last Month
              </button>
              <button
                type="button"
                onClick={() => {
                  const range = getLast15DaysRange()
                  setFrom(range.from)
                  setTo(range.to)
                }}
                className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
              >
                Last 15 Days
              </button>
            </div>

            {isDateRangeInvalid && (
              <p className="text-xs font-medium text-red-600">
                End date must be on or after the start date.
              </p>
            )}
          </div>

          {/* Export format picker */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700">Export Format</span>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFormat('pdf')}
                aria-pressed={format === 'pdf'}
                className={cn(
                  'flex cursor-pointer flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors',
                  format === 'pdf'
                    ? 'border-[var(--dswd-navy)] bg-[var(--dswd-navy)]/5 text-[var(--dswd-navy)]'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50',
                )}
              >
                <FileText className="h-5 w-5" />
                <span className="text-sm font-semibold">PDF (.pdf)</span>
                <span className="text-xs text-slate-500">Printable official DTR</span>
              </button>

              <button
                type="button"
                onClick={() => setFormat('xlsx')}
                aria-pressed={format === 'xlsx'}
                className={cn(
                  'flex cursor-pointer flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors',
                  format === 'xlsx'
                    ? 'border-[var(--dswd-navy)] bg-[var(--dswd-navy)]/5 text-[var(--dswd-navy)]'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50',
                )}
              >
                <FileSpreadsheet className="h-5 w-5" />
                <span className="text-sm font-semibold">Excel (.xlsx)</span>
                <span className="text-xs text-slate-500">Spreadsheet with totals</span>
              </button>
            </div>
          </div>

          {/* Export summary */}
          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <p>
              <span className="font-medium text-slate-800">Interns:</span>{' '}
              {selectedIds.length === 0
                ? 'None selected'
                : `${selectedIds.length} intern${selectedIds.length === 1 ? '' : 's'}`}
            </p>
            <p className="mt-1">
              <span className="font-medium text-slate-800">Period:</span>{' '}
              {from && to ? `${formatManilaDate(from)} – ${formatManilaDate(to)}` : '—'}
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {lastDownloadName && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Downloaded <span className="font-semibold">{lastDownloadName}</span>
              </span>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {format === 'pdf' && (
              <Button
                type="button"
                variant="outline"
                onClick={handlePreviewPdf}
                disabled={!canExport}
                className="w-full cursor-pointer border-[var(--dswd-navy)]/30 text-[var(--dswd-navy)] hover:bg-[var(--dswd-navy)]/5 disabled:cursor-not-allowed"
              >
                {isPreviewing ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Loading Preview...
                  </>
                ) : (
                  <>
                    <Eye className="mr-2 h-4 w-4" />
                    Preview PDF
                  </>
                )}
              </Button>
            )}

            <Button
              type="button"
              onClick={handleExport}
              disabled={!canExport}
              className="w-full cursor-pointer bg-[var(--dswd-navy)] text-white hover:bg-[var(--dswd-navy)]/90 disabled:cursor-not-allowed"
            >
              {isExporting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generating {format.toUpperCase()}...
                </>
              ) : (
                <>
                  <Download className="mr-2 h-4 w-4" />
                  Download {format.toUpperCase()} Report
                </>
              )}
            </Button>
          </div>
        </section>
      </div>

      {/* Inline PDF preview modal */}
      {previewState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="PDF Report Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2 backdrop-blur-xs sm:p-3"
        >
          <div className="flex h-[95vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-slate-900">
                  {previewState.filename}
                </h3>
                <p className="text-xs text-slate-500">PDF Preview</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleDownloadFromPreview}
                  className="cursor-pointer bg-[var(--dswd-navy)] text-white hover:bg-[var(--dswd-navy)]/90"
                >
                  <Download className="mr-1.5 h-4 w-4" />
                  Download PDF
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClosePreview}
                  aria-label="Close preview"
                  className="cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <iframe
              title="DTR PDF Preview"
              src={previewState.url}
              className="h-full w-full flex-1 bg-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  )
}
