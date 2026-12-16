import { apiClient } from '@/lib/api/client'
import type { ResourceEnvelope } from '@/types/api'
import type { InternDashboardData } from '@/types/attendance'
import type { AdminDashboardData } from '@/types/dashboard'

export const dashboardApi = {
  async getInternDashboard(): Promise<InternDashboardData> {
    const response = await apiClient.get<ResourceEnvelope<InternDashboardData>>(
      '/intern/me/dashboard',
    )
    return response.data
  },

  async getAdminDashboard(month?: string): Promise<AdminDashboardData> {
    const query = month ? `?month=${encodeURIComponent(month)}` : ''
    const response = await apiClient.get<ResourceEnvelope<AdminDashboardData>>(
      `/admin/dashboard${query}`,
    )
    return response.data
  },
}
