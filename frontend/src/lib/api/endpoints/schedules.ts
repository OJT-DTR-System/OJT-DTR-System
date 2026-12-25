import { apiClient } from '@/lib/api/client'
import type { ResourceEnvelope } from '@/types/api'
import type {
  CreateSchedulePayload,
  SchedulesResponse,
  UpdateSchedulePayload,
  WorkSchedule,
} from '@/types/schedule'

export const schedulesApi = {
  list: (params: { page?: number; per_page?: number } = {}) => {
    const searchParams = new URLSearchParams()
    if (params.page && params.page > 1) searchParams.set('page', String(params.page))
    if (params.per_page) searchParams.set('per_page', String(params.per_page))
    const qs = searchParams.toString()
    return apiClient.get<SchedulesResponse>(`/admin/schedules${qs ? `?${qs}` : ''}`)
  },

  create: async (payload: CreateSchedulePayload): Promise<WorkSchedule> => {
    const response = await apiClient.post<ResourceEnvelope<WorkSchedule>>(
      '/admin/schedules',
      payload,
    )
    return response.data
  },

  update: async (scheduleId: number, payload: UpdateSchedulePayload): Promise<WorkSchedule> => {
    const response = await apiClient.patch<ResourceEnvelope<WorkSchedule>>(
      `/admin/schedules/${scheduleId}`,
      payload,
    )
    return response.data
  },
}
