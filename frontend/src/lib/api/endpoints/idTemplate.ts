import { apiClient } from '@/lib/api/client'
import type { ResourceEnvelope } from '@/types/api'
import type {
  IdTemplate,
  IdTemplatePreviewResponse,
  UpdateIdTemplatePayload,
} from '@/types/idTemplate'

/* Admin ID template API endpoints: fetch, update, custom logo upload/remove, reset, and print preview */
export const idTemplateApi = {
  get: async (): Promise<IdTemplate> => {
    const response = await apiClient.get<ResourceEnvelope<IdTemplate>>('/admin/id-template')
    return response.data
  },

  getForIntern: async (): Promise<IdTemplate> => {
    const response = await apiClient.get<ResourceEnvelope<IdTemplate>>('/intern/id-template')
    return response.data
  },

  update: async (payload: UpdateIdTemplatePayload): Promise<IdTemplate> => {
    const response = await apiClient.put<ResourceEnvelope<IdTemplate>>('/admin/id-template', payload)
    return response.data
  },

  uploadLogo: async (file: File): Promise<IdTemplate> => {
    const formData = new FormData()
    formData.append('logo', file)
    const response = await apiClient.post<ResourceEnvelope<IdTemplate>>(
      '/admin/id-template/logo',
      formData,
    )
    return response.data
  },

  removeLogo: async (): Promise<IdTemplate> => {
    const response = await apiClient.delete<ResourceEnvelope<IdTemplate>>('/admin/id-template/logo')
    return response.data
  },

  reset: async (): Promise<IdTemplate> => {
    const response = await apiClient.post<ResourceEnvelope<IdTemplate>>('/admin/id-template/reset')
    return response.data
  },

  preview: async (internIds: number[] = []): Promise<IdTemplatePreviewResponse['data']> => {
    const params = new URLSearchParams()
    for (const id of internIds) {
      params.append('intern_ids[]', String(id))
    }
    const qs = params.toString()
    const response = await apiClient.get<IdTemplatePreviewResponse>(
      `/admin/id-template/preview${qs ? `?${qs}` : ''}`,
    )
    return response.data
  },
}
