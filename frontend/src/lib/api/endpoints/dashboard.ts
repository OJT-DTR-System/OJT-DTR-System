import { apiClient } from '@/lib/api/client'
import type { ResourceEnvelope } from '@/types/api'
import type { InternDashboardData } from '@/types/attendance'

export const dashboardApi = {
  async getInternDashboard(): Promise<InternDashboardData> {
    const response = await apiClient.get<ResourceEnvelope<InternDashboardData>>(
      '/intern/me/dashboard',
    )
    return response.data
  },
}
