import { queryOptions } from '@tanstack/react-query'
import { apiClient, getAuthToken } from '@/lib/api/client'
import type { PaginatedResponse, ResourceEnvelope } from '@/types/api'
import type {
  FailedScanLogItem,
  ScannerBootstrap,
  ScannerSession,
  ScanResult,
} from '@/types/scanner'

export const KIOSK_LOCK_STORAGE_KEY = 'dswd_ojt_kiosk_locked'

/* Lock this tab (and dedicated kiosk browsers without a web session) to /scanner */
export function setKioskLocked(): void {
  window.sessionStorage.setItem(KIOSK_LOCK_STORAGE_KEY, '1')
  if (!getAuthToken()) {
    window.localStorage.setItem(KIOSK_LOCK_STORAGE_KEY, '1')
  }
}

export function isKioskLocked(): boolean {
  return (
    window.sessionStorage.getItem(KIOSK_LOCK_STORAGE_KEY) === '1' ||
    window.localStorage.getItem(KIOSK_LOCK_STORAGE_KEY) === '1'
  )
}

export function clearKioskLock(): void {
  window.sessionStorage.removeItem(KIOSK_LOCK_STORAGE_KEY)
  window.localStorage.removeItem(KIOSK_LOCK_STORAGE_KEY)
}

/* Fixed authenticated scanner URL helper */
export function buildFixedScannerUrl(): string {
  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'http://localhost:5173'
  return `${origin}/scanner`
}

export const scannerApi = {
  /* Load active work schedule and recent scans for the fixed /scanner kiosk */
  bootstrap: async (): Promise<ScannerBootstrap> => {
    const response = await apiClient.get<ResourceEnvelope<ScannerBootstrap>>(
      '/scanner/bootstrap',
    )
    return response.data
  },

  /* Submit a scanned QR token to the backend attendance endpoint */
  scan: async (token: string): Promise<ScanResult> => {
    const response = await apiClient.post<ResourceEnvelope<ScanResult>>(
      '/scanner/scan',
      { token },
    )
    return response.data
  },

  recent: async (): Promise<ScanResult[]> => {
    const response = await apiClient.get<ResourceEnvelope<ScanResult[]>>(
      '/scanner/recent',
    )
    return response.data
  },

  /* Read-only admin scanner status endpoint */
  getSession: async (): Promise<ScannerSession> => {
    const response = await apiClient.get<ResourceEnvelope<ScannerSession>>(
      '/admin/scanner/session',
    )
    return response.data
  },

  /* Fetch today's recent QR scans for the authenticated admin scanner monitor */
  adminRecent: async (): Promise<ScanResult[]> => {
    const response = await apiClient.get<ResourceEnvelope<ScanResult[]>>(
      '/admin/scanner/recent',
    )
    return response.data
  },

  /* Fetch persisted failed, invalid, or rate-limited QR scan attempts (TC-141) */
  listFailedScans: (params: { date?: string; reason?: string; per_page?: number } = {}) => {
    const searchParams = new URLSearchParams()
    if (params.date) searchParams.set('date', params.date)
    if (params.reason) searchParams.set('reason', params.reason)
    if (params.per_page) searchParams.set('per_page', String(params.per_page))
    const qs = searchParams.toString()
    return apiClient.get<PaginatedResponse<FailedScanLogItem>>(
      `/admin/scanner/failed-scans${qs ? `?${qs}` : ''}`,
    )
  },
}

/* Shared TanStack Query config for ScannerPage hydration */
export const scannerBootstrapQueryOptions = () =>
  queryOptions({
    queryKey: ['scanner', 'bootstrap'] as const,
    queryFn: () => scannerApi.bootstrap(),
    staleTime: 30_000,
  })

/* Shared TanStack Query config for live admin attendance scan logs */
export const adminScannerRecentQueryOptions = () =>
  queryOptions({
    queryKey: ['admin', 'scanner', 'recent'] as const,
    queryFn: () => scannerApi.adminRecent(),
    staleTime: 5_000,
  })

/* Shared TanStack Query config for persisted failed QR scan attempts */
export const adminFailedScansQueryOptions = (perPage = 10) =>
  queryOptions({
    queryKey: ['admin', 'scanner', 'failed-scans', { perPage }] as const,
    queryFn: () => scannerApi.listFailedScans({ per_page: perPage }),
    staleTime: 10_000,
  })
