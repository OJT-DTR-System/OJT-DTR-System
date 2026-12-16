import { apiClient } from '@/lib/api/client'
import type { ResourceEnvelope } from '@/types/api'
import type { CreateOfficePayload, Office, UpdateOfficePayload } from '@/types/office'

interface ListOfficesParams {
  search?: string
  is_active?: boolean
}

function buildAdminQuery(params: ListOfficesParams): string {
  const searchParams = new URLSearchParams()
  if (params.search?.trim()) searchParams.set('search', params.search.trim())
  if (params.is_active !== undefined) searchParams.set('is_active', String(params.is_active))
  const qs = searchParams.toString()
  return qs ? `?${qs}` : ''
}

export const officesApi = {
  /* Public endpoint returning active offices for registration dropdown */
  listPublic: async (): Promise<Office[]> => {
    const response = await apiClient.get<ResourceEnvelope<Office[]>>('/offices')
    return response.data
  },

  /* Admin endpoint returning all offices (active + inactive) with intern counts */
  listAdmin: async (params: ListOfficesParams = {}): Promise<Office[]> => {
    const response = await apiClient.get<ResourceEnvelope<Office[]>>(
      `/admin/offices${buildAdminQuery(params)}`,
    )
    return response.data
  },

  create: async (payload: CreateOfficePayload): Promise<Office> => {
    const response = await apiClient.post<ResourceEnvelope<Office>>('/admin/offices', payload)
    return response.data
  },

  update: async (officeId: number, payload: UpdateOfficePayload): Promise<Office> => {
    const response = await apiClient.patch<ResourceEnvelope<Office>>(
      `/admin/offices/${officeId}`,
      payload,
    )
    return response.data
  },
}
