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
export const KIOSK_SCANNER_PATH_STORAGE_KEY = 'dswd_ojt_kiosk_scanner_path'

/* Lock this tab (and dedicated kiosk browsers without a web session) to /scanner (or /scanner/{code}) */
export function setKioskLocked(scannerPath?: string): void {
  window.sessionStorage.setItem(KIOSK_LOCK_STORAGE_KEY, '1')
  if (scannerPath) {
    window.sessionStorage.setItem(KIOSK_SCANNER_PATH_STORAGE_KEY, scannerPath)
    window.localStorage.setItem(KIOSK_SCANNER_PATH_STORAGE_KEY, scannerPath)
  }
  if (!getAuthToken()) {
    window.localStorage.setItem(KIOSK_LOCK_STORAGE_KEY, '1')
  }
}

export function getKioskScannerPath(): string {
  return (
    window.sessionStorage.getItem(KIOSK_SCANNER_PATH_STORAGE_KEY) ||
    window.localStorage.getItem(KIOSK_SCANNER_PATH_STORAGE_KEY) ||
    '/scanner'
  )
}

export function hasSavedKioskScannerPath(): boolean {
  return Boolean(
    window.sessionStorage.getItem(KIOSK_SCANNER_PATH_STORAGE_KEY) ||
      window.localStorage.getItem(KIOSK_SCANNER_PATH_STORAGE_KEY),
  )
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
  window.sessionStorage.removeItem(KIOSK_SCANNER_PATH_STORAGE_KEY)
  window.localStorage.removeItem(KIOSK_SCANNER_PATH_STORAGE_KEY)
}

/* Fixed scanner URL helper (appends secret kiosk code when available so no admin login is required) */
export function buildFixedScannerUrl(kioskCode?: string): string {
  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'http://localhost:5173'
  const trimmedCode = kioskCode?.trim()
  return trimmedCode
    ? `${origin}/scanner/${encodeURIComponent(trimmedCode)}`
    : `${origin}/scanner`
}

/* Attach X-Scanner-Code header for login-free coded kiosk requests */
function scannerCodeHeaders(code?: string): Record<string, string> | undefined {
  const trimmed = code?.trim()
  return trimmed ? { 'X-Scanner-Code': trimmed } : undefined
}

export const scannerApi = {
  /* Load active work schedule and recent scans for the fixed /scanner kiosk */
  bootstrap: async (code?: string): Promise<ScannerBootstrap> => {
    const response = await apiClient.get<ResourceEnvelope<ScannerBootstrap>>(
      '/scanner/bootstrap',
      { headers: scannerCodeHeaders(code) },
    )
    return response.data
  },

  /* Submit a scanned QR token to the backend attendance endpoint */
  scan: async (token: string, code?: string): Promise<ScanResult> => {
    const response = await apiClient.post<ResourceEnvelope<ScanResult>>(
      '/scanner/scan',
      { token },
      { headers: scannerCodeHeaders(code) },
    )
    return response.data
  },

  /* Upload a compressed WebP/JPEG snapshot linked to a just-recorded QR scan */
  uploadPhoto: async (scanId: number, photo: Blob, code?: string): Promise<void> => {
    const formData = new FormData()
    const ext = photo.type === 'image/webp' ? 'webp' : 'jpg'
    formData.append('photo', photo, `scan-${scanId}.${ext}`)
    await apiClient.post(`/scanner/scans/${scanId}/photo`, formData, {
      headers: scannerCodeHeaders(code),
    })
  },

  /* Record a missing-photo fallback when camera capture or upload fails (TC-168) */
  reportMissingPhoto: async (
    scanId: number,
    reason: string,
    code?: string,
  ): Promise<void> => {
    await apiClient.post(
      `/scanner/scans/${scanId}/photo`,
      { missing: true, missing_reason: reason },
      { headers: scannerCodeHeaders(code) },
    )
  },

  recent: async (code?: string): Promise<ScanResult[]> => {
    const response = await apiClient.get<ResourceEnvelope<ScanResult[]>>(
      '/scanner/recent',
      { headers: scannerCodeHeaders(code) },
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
export const scannerBootstrapQueryOptions = (code?: string) =>
  queryOptions({
    queryKey: ['scanner', 'bootstrap', code ?? 'auth'] as const,
    queryFn: () => scannerApi.bootstrap(code),
    staleTime: 30_000,
  })

/* Shared TanStack Query config for admin scanner kiosk session (includes secret kiosk_code) */
export const adminScannerSessionQueryOptions = () =>
  queryOptions({
    queryKey: ['admin', 'scanner', 'session'] as const,
    queryFn: () => scannerApi.getSession(),
    staleTime: 60_000,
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
