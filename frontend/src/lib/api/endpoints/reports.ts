import { apiRequestBlob, type BlobDownloadResult } from '@/lib/api/client'

export type DtrReportFormat = 'pdf' | 'xlsx'

export interface ExportDtrReportParams {
  internIds: number[]
  from: string
  to: string
  format: DtrReportFormat
}

/* Build query string matching Laravel ExportDtrReportRequest (intern_ids[], from, to, format) */
function buildDtrExportQuery(params: ExportDtrReportParams): string {
  const searchParams = new URLSearchParams()
  for (const id of params.internIds) {
    searchParams.append('intern_ids[]', String(id))
  }
  searchParams.set('from', params.from)
  searchParams.set('to', params.to)
  searchParams.set('format', params.format)
  return `?${searchParams.toString()}`
}

/* Trigger browser file download from an in-memory Blob */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export const reportsApi = {
  exportDtr: async (params: ExportDtrReportParams): Promise<BlobDownloadResult> => {
    const query = buildDtrExportQuery(params)
    const accept =
      params.format === 'pdf'
        ? 'application/pdf, application/json'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json'

    return apiRequestBlob(`/admin/reports/dtr${query}`, {
      method: 'GET',
      headers: { Accept: accept },
    })
  },
}
