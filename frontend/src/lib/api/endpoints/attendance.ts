import { apiClient, apiRequestBlob, type BlobDownloadResult } from '@/lib/api/client'
import type { PaginatedResponse, ResourceEnvelope } from '@/types/api'
import type {
  AdminAttendanceDay,
  AdminAttendanceListParams,
  AdminCorrectionRequestListParams,
  ApproveCorrectionRequestPayload,
  AttendanceCorrectionRequest,
  BulkApproveCorrectionRequestsResult,
  CorrectAttendancePayload,
  InternDtrData,
  InternDtrParams,
  LogbookImportResult,
  MissingAttendanceResponse,
  RejectCorrectionRequestPayload,
  StoreCorrectionRequestPayload,
  StoreManualAttendancePayload,
} from '@/types/attendance'

/* Build query string for admin attendance listing endpoint */
function buildAdminAttendanceQuery(params: AdminAttendanceListParams): string {
  const search = new URLSearchParams()
  if (params.search?.trim()) search.set('search', params.search.trim())
  if (params.date) search.set('date', params.date)
  if (params.from) search.set('from', params.from)
  if (params.to) search.set('to', params.to)
  if (params.status) search.set('status', params.status)
  if (params.incomplete_only) search.set('incomplete_only', 'true')
  if (params.intern_id) search.set('intern_id', String(params.intern_id))
  if (params.sort_by) search.set('sort_by', params.sort_by)
  if (params.sort_dir) search.set('sort_dir', params.sort_dir)
  if (params.page && params.page > 1) search.set('page', String(params.page))
  if (params.per_page) search.set('per_page', String(params.per_page))
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export const attendanceApi = {
  async getInternDtr(params: InternDtrParams = {}): Promise<InternDtrData> {
    const search = new URLSearchParams()
    if (params.from) search.set('from', params.from)
    if (params.to) search.set('to', params.to)

    const query = search.toString()
    const path = query ? `/intern/me/dtr?${query}` : '/intern/me/dtr'
    const response = await apiClient.get<ResourceEnvelope<InternDtrData>>(path)
    return response.data
  },

  listAdminAttendance(
    params: AdminAttendanceListParams = {},
  ): Promise<PaginatedResponse<AdminAttendanceDay>> {
    return apiClient.get<PaginatedResponse<AdminAttendanceDay>>(
      `/admin/attendance${buildAdminAttendanceQuery(params)}`,
    )
  },

  async getMissingAttendance(
    params: { date?: string; search?: string } = {},
  ): Promise<MissingAttendanceResponse> {
    const search = new URLSearchParams()
    if (params.date) search.set('date', params.date)
    if (params.search?.trim()) search.set('search', params.search.trim())
    const qs = search.toString()
    const path = qs ? `/admin/attendance/missing?${qs}` : '/admin/attendance/missing'
    const response = await apiClient.get<ResourceEnvelope<MissingAttendanceResponse>>(path)
    return response.data
  },

  async createManualAttendance(
    payload: StoreManualAttendancePayload,
  ): Promise<AdminAttendanceDay> {
    const response = await apiClient.post<ResourceEnvelope<AdminAttendanceDay>>(
      '/admin/attendance/manual',
      payload,
    )
    return response.data
  },

  async correctAttendanceScan(
    scanId: number,
    payload: CorrectAttendancePayload,
  ): Promise<AdminAttendanceDay> {
    const response = await apiClient.post<ResourceEnvelope<AdminAttendanceDay>>(
      `/admin/attendance/${scanId}/correct`,
      payload,
    )
    return response.data
  },

  async downloadLogbookTemplate(): Promise<BlobDownloadResult> {
    return apiRequestBlob('/admin/attendance/import-logbook/template', {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json',
      },
    })
  },

  async importLogbook(payload: {
    file: File
    dry_run?: boolean
    default_reason?: string
  }): Promise<LogbookImportResult> {
    const formData = new FormData()
    formData.append('file', payload.file)
    if (payload.dry_run) {
      formData.append('dry_run', '1')
    }
    if (payload.default_reason?.trim()) {
      formData.append('default_reason', payload.default_reason.trim())
    }
    const response = await apiClient.post<ResourceEnvelope<LogbookImportResult>>(
      '/admin/attendance/import-logbook',
      formData,
    )
    return response.data
  },

  listInternCorrectionRequests(
    page = 1,
  ): Promise<PaginatedResponse<AttendanceCorrectionRequest>> {
    const qs = page > 1 ? `?page=${page}` : ''
    return apiClient.get<PaginatedResponse<AttendanceCorrectionRequest>>(
      `/intern/me/correction-requests${qs}`,
    )
  },

  async submitCorrectionRequest(
    payload: StoreCorrectionRequestPayload,
  ): Promise<AttendanceCorrectionRequest> {
    const response = await apiClient.post<ResourceEnvelope<AttendanceCorrectionRequest>>(
      '/intern/me/correction-requests',
      payload,
    )
    return response.data
  },

  async cancelCorrectionRequest(id: number): Promise<void> {
    await apiClient.delete(`/intern/me/correction-requests/${id}`)
  },

  listAdminCorrectionRequests(
    params: AdminCorrectionRequestListParams = {},
  ): Promise<PaginatedResponse<AttendanceCorrectionRequest> & { pending_count?: number }> {
    const search = new URLSearchParams()
    if (params.status) search.set('status', params.status)
    if (params.search?.trim()) search.set('search', params.search.trim())
    if (params.page && params.page > 1) search.set('page', String(params.page))
    if (params.per_page) search.set('per_page', String(params.per_page))
    const qs = search.toString()
    return apiClient.get<PaginatedResponse<AttendanceCorrectionRequest> & { pending_count?: number }>(
      `/admin/attendance/correction-requests${qs ? `?${qs}` : ''}`,
    )
  },

  async approveCorrectionRequest(
    id: number,
    payload: ApproveCorrectionRequestPayload,
  ): Promise<AttendanceCorrectionRequest> {
    const response = await apiClient.post<ResourceEnvelope<AttendanceCorrectionRequest>>(
      `/admin/attendance/correction-requests/${id}/approve`,
      payload,
    )
    return response.data
  },

  async rejectCorrectionRequest(
    id: number,
    payload: RejectCorrectionRequestPayload,
  ): Promise<AttendanceCorrectionRequest> {
    const response = await apiClient.post<ResourceEnvelope<AttendanceCorrectionRequest>>(
      `/admin/attendance/correction-requests/${id}/reject`,
      payload,
    )
    return response.data
  },

  async bulkApproveCorrectionRequests(
    ids: number[],
  ): Promise<BulkApproveCorrectionRequestsResult> {
    const response = await apiClient.post<ResourceEnvelope<BulkApproveCorrectionRequestsResult>>(
      '/admin/attendance/correction-requests/bulk-approve',
      { ids },
    )
    return response.data
  },
}
