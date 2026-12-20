import { apiClient, apiRequestBlob } from '@/lib/api/client'
import type { PaginatedResponse, ResourceEnvelope } from '@/types/api'
import type { AdminScanPhotoItem, AdminScanPhotoListParams } from '@/types/attendance'

/* Admin Scan Photos API client (private image stream, filters, visual verification & flag) */
export const scanPhotosApi = {
  list: (params: AdminScanPhotoListParams = {}) => {
    const searchParams = new URLSearchParams()
    if (params.search) searchParams.set('search', params.search)
    if (params.date) searchParams.set('date', params.date)
    if (params.from) searchParams.set('from', params.from)
    if (params.to) searchParams.set('to', params.to)
    if (params.scan_type) searchParams.set('scan_type', params.scan_type)
    if (params.photo_status) searchParams.set('photo_status', params.photo_status)
    if (params.page) searchParams.set('page', String(params.page))
    if (params.per_page) searchParams.set('per_page', String(params.per_page))
    const qs = searchParams.toString()

    return apiClient.get<PaginatedResponse<AdminScanPhotoItem>>(
      `/admin/attendance/photos${qs ? `?${qs}` : ''}`,
    )
  },

  /* Fetch private scan photo bytes using authenticated Bearer token (never exposes URL token) */
  fetchImageBlob: async (scanId: number): Promise<Blob> => {
    const result = await apiRequestBlob(`/admin/attendance/photos/${scanId}/image`)
    return result.blob
  },

  /* Mark a captured photo as visually verified without changing attendance status */
  verify: async (scanId: number): Promise<AdminScanPhotoItem> => {
    const response = await apiClient.post<ResourceEnvelope<AdminScanPhotoItem>>(
      `/admin/attendance/photos/${scanId}/verify`,
    )
    return response.data
  },

  /* Flag or unflag a scan photo for identity review with an optional admin note */
  flag: async (
    scanId: number,
    payload: { flagged: boolean; review_note?: string | null },
  ): Promise<AdminScanPhotoItem> => {
    const response = await apiClient.post<ResourceEnvelope<AdminScanPhotoItem>>(
      `/admin/attendance/photos/${scanId}/flag`,
      payload,
    )
    return response.data
  },
}
