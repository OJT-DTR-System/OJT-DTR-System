import { queryOptions } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import type { ResourceEnvelope } from '@/types/api'
import type { ScannerBootstrap, ScanResult } from '@/types/scanner'

export const scannerApi = {
  bootstrap: async (): Promise<ScannerBootstrap> => {
    const response = await apiClient.get<ResourceEnvelope<ScannerBootstrap>>(
      '/admin/scanner/bootstrap',
    )
    return response.data
  },

  scan: async (token: string): Promise<ScanResult> => {
    const response = await apiClient.post<ResourceEnvelope<ScanResult>>(
      '/admin/scanner/scan',
      { token },
    )
    return response.data
  },

  recent: async (): Promise<ScanResult[]> => {
    const response = await apiClient.get<ResourceEnvelope<ScanResult[]>>(
      '/admin/scanner/recent',
    )
    return response.data
  },
}

/* Shared TanStack Query config for ScannerPage hydration and Sidebar hover/focus prefetch */
export const scannerBootstrapQueryOptions = () =>
  queryOptions({
    queryKey: ['admin', 'scanner', 'bootstrap'] as const,
    queryFn: () => scannerApi.bootstrap(),
    staleTime: 30_000,
  })
