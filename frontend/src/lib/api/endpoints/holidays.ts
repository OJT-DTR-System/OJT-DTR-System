import { apiClient, apiRequest } from '@/lib/api/client'
import type { ResourceEnvelope } from '@/types/api'
import type {
  ConfirmCandidatePayload,
  Holiday,
  HolidayCandidate,
  HolidayCandidateStatus,
  HolidayDetectionResult,
  HolidayType,
  StoreHolidayPayload,
  UpdateHolidayPayload,
} from '@/types/holiday'

export const holidaysApi = {
  list: async (params: {
    year?: number
    from?: string
    to?: string
    type?: HolidayType | ''
  } = {}): Promise<Holiday[]> => {
    const searchParams = new URLSearchParams()
    if (params.year) searchParams.set('year', String(params.year))
    if (params.from) searchParams.set('from', params.from)
    if (params.to) searchParams.set('to', params.to)
    if (params.type) searchParams.set('type', params.type)
    const qs = searchParams.toString()
    const response = await apiClient.get<ResourceEnvelope<Holiday[]>>(
      `/admin/holidays${qs ? `?${qs}` : ''}`,
    )
    return response.data
  },

  create: async (payload: StoreHolidayPayload): Promise<Holiday> => {
    const response = await apiClient.post<ResourceEnvelope<Holiday>>('/admin/holidays', payload)
    return response.data
  },

  update: async (id: number, payload: UpdateHolidayPayload): Promise<Holiday> => {
    const response = await apiClient.patch<ResourceEnvelope<Holiday>>(
      `/admin/holidays/${id}`,
      payload,
    )
    return response.data
  },

  remove: async (id: number, reason: string): Promise<{ message: string }> => {
    // Use apiRequest directly so the required audit reason is sent in the DELETE JSON body.
    return apiRequest<{ message: string }>(`/admin/holidays/${id}`, {
      method: 'DELETE',
      body: { reason },
    })
  },

  listCandidates: async (params: {
    status?: HolidayCandidateStatus | 'all'
    year?: number
  } = {}): Promise<HolidayCandidate[]> => {
    const searchParams = new URLSearchParams()
    if (params.status) searchParams.set('status', params.status)
    if (params.year) searchParams.set('year', String(params.year))
    const qs = searchParams.toString()
    const response = await apiClient.get<ResourceEnvelope<HolidayCandidate[]>>(
      `/admin/holidays/candidates${qs ? `?${qs}` : ''}`,
    )
    return response.data
  },

  detect: async (): Promise<HolidayDetectionResult> => {
    const response = await apiClient.post<ResourceEnvelope<HolidayDetectionResult>>(
      '/admin/holidays/detect',
    )
    return response.data
  },

  confirmCandidate: async (
    id: number,
    payload: ConfirmCandidatePayload = {},
  ): Promise<Holiday> => {
    const response = await apiClient.post<ResourceEnvelope<Holiday>>(
      `/admin/holidays/candidates/${id}/confirm`,
      payload,
    )
    return response.data
  },

  dismissCandidate: async (id: number, reason?: string): Promise<HolidayCandidate> => {
    const response = await apiClient.post<ResourceEnvelope<HolidayCandidate>>(
      `/admin/holidays/candidates/${id}/dismiss`,
      reason ? { reason } : {},
    )
    return response.data
  },
}
