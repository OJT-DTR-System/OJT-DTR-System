import { apiClient } from '@/lib/api/client'
import type { PaginatedResponse, ResourceEnvelope } from '@/types/api'
import type {
  ResetInternPasswordPayload,
  ResetInternPasswordResponse,
  User,
} from '@/types/auth'
import type {
  ListInternsParams,
  UpdateInternOfficePayload,
  UpdateInternPayload,
  UpdateInternStatusPayload,
} from '@/types/intern'

function buildQuery(params: ListInternsParams): string {
  const searchParams = new URLSearchParams()
  if (params.search?.trim()) searchParams.set('search', params.search.trim())
  if (params.account_status) searchParams.set('account_status', params.account_status)
  if (params.ojt_status) searchParams.set('ojt_status', params.ojt_status)
  if (params.office_id) searchParams.set('office_id', String(params.office_id))
  if (params.page && params.page > 1) searchParams.set('page', String(params.page))
  if (params.per_page) searchParams.set('per_page', String(params.per_page))
  const qs = searchParams.toString()
  return qs ? `?${qs}` : ''
}

export interface InternsProgressSummary {
  total_interns: number
  active_interns: number
  completed_ojt: number
  today_date: string
  today_completed_dtr: number
  today_incomplete_dtr: number
}

export interface PaginatedInternsResponse extends PaginatedResponse<User> {
  summary?: InternsProgressSummary
}

export const internsApi = {
  list: (params: ListInternsParams = {}) =>
    apiClient.get<PaginatedInternsResponse>(`/admin/interns${buildQuery(params)}`),

  get: async (internId: number): Promise<User> => {
    const response = await apiClient.get<ResourceEnvelope<User>>(`/admin/interns/${internId}`)
    return response.data
  },

  update: async (internId: number, payload: UpdateInternPayload): Promise<User> => {
    const response = await apiClient.patch<ResourceEnvelope<User>>(
      `/admin/interns/${internId}`,
      payload,
    )
    return response.data
  },

  updateStatus: async (internId: number, payload: UpdateInternStatusPayload): Promise<User> => {
    const response = await apiClient.patch<ResourceEnvelope<User>>(
      `/admin/interns/${internId}/status`,
      payload,
    )
    return response.data
  },

  updateOffice: async (internId: number, payload: UpdateInternOfficePayload): Promise<User> => {
    const response = await apiClient.patch<ResourceEnvelope<User>>(
      `/admin/interns/${internId}/office`,
      payload,
    )
    return response.data
  },

  uploadOwnPhoto: async (photo: File): Promise<User> => {
    const formData = new FormData()
    formData.append('photo', photo)
    const response = await apiClient.post<ResourceEnvelope<User>>('/intern/me/photo', formData)
    return response.data
  },

  updatePhoto: async (internId: number, photo: File, reason?: string): Promise<User> => {
    const formData = new FormData()
    formData.append('photo', photo)
    if (reason?.trim()) formData.append('reason', reason.trim())
    const response = await apiClient.post<ResourceEnvelope<User>>(
      `/admin/interns/${internId}/photo`,
      formData,
    )
    return response.data
  },

  resetPassword: (internId: number, payload: ResetInternPasswordPayload) =>
    apiClient.post<ResetInternPasswordResponse>(
      `/admin/interns/${internId}/reset-password`,
      payload,
    ),
}
