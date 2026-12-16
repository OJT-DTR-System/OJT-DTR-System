import { queryOptions } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import type { ResourceEnvelope } from '@/types/api'
import type {
  ScannerBootstrap,
  ScannerClaimResponse,
  ScannerHeartbeatStatus,
  ScannerSession,
  ScanResult,
} from '@/types/scanner'

export const KIOSK_TOKEN_STORAGE_KEY = 'dswd_ojt_kiosk_token'
export const KIOSK_SLUG_STORAGE_KEY = 'dswd_ojt_kiosk_slug'

export function getKioskToken(): string | null {
  return window.localStorage.getItem(KIOSK_TOKEN_STORAGE_KEY)
}

export function setKioskToken(token: string): void {
  window.localStorage.setItem(KIOSK_TOKEN_STORAGE_KEY, token)
}

export function getKioskSlug(): string | null {
  return window.localStorage.getItem(KIOSK_SLUG_STORAGE_KEY)
}

export function setKioskSlug(slug: string): void {
  window.localStorage.setItem(KIOSK_SLUG_STORAGE_KEY, slug)
}

export function isKioskLocked(): boolean {
  return Boolean(getKioskToken())
}

/* Generate an unpredictable URL-safe slug bound to this activated kiosk browser */
export function generateKioskSlug(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16)
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
}

export function clearKioskToken(): void {
  window.localStorage.removeItem(KIOSK_TOKEN_STORAGE_KEY)
  window.localStorage.removeItem(KIOSK_SLUG_STORAGE_KEY)
}

/* Authenticate /scanner strictly with the isolated kiosk token (never fall back to admin web session) */
function getScannerHeaders(): HeadersInit {
  const kioskToken = getKioskToken()
  return { Authorization: kioskToken ? `Bearer ${kioskToken}` : '' }
}

export const scannerApi = {
  /* Exchange a one-time URL fragment token for a device-bound scanner:kiosk token */
  claim: async (claimToken: string): Promise<ScannerClaimResponse> => {
    const response = await apiClient.post<ResourceEnvelope<ScannerClaimResponse>>(
      '/scanner/claim',
      undefined,
      { headers: { Authorization: `Bearer ${claimToken}` } },
    )
    return response.data
  },

  /* Lightweight heartbeat verifying the active kiosk token has not expired or been revoked */
  status: async (): Promise<ScannerHeartbeatStatus> => {
    const response = await apiClient.get<ResourceEnvelope<ScannerHeartbeatStatus>>(
      '/scanner/status',
      { headers: getScannerHeaders() },
    )
    return response.data
  },

  bootstrap: async (): Promise<ScannerBootstrap> => {
    const response = await apiClient.get<ResourceEnvelope<ScannerBootstrap>>(
      '/scanner/bootstrap',
      { headers: getScannerHeaders() },
    )
    return response.data
  },

  scan: async (token: string): Promise<ScanResult> => {
    const response = await apiClient.post<ResourceEnvelope<ScanResult>>(
      '/scanner/scan',
      { token },
      { headers: getScannerHeaders() },
    )
    return response.data
  },

  recent: async (): Promise<ScanResult[]> => {
    const response = await apiClient.get<ResourceEnvelope<ScanResult[]>>(
      '/scanner/recent',
      { headers: getScannerHeaders() },
    )
    return response.data
  },

  /* Admin kiosk session management endpoints (require full admin session token) */
  getSession: async (): Promise<ScannerSession> => {
    const response = await apiClient.get<ResourceEnvelope<ScannerSession>>(
      '/admin/scanner/session',
    )
    return response.data
  },

  createSession: async (durationDays: number | null): Promise<ScannerSession> => {
    const response = await apiClient.post<ResourceEnvelope<ScannerSession>>(
      '/admin/scanner/session',
      { duration_days: durationDays },
    )
    clearKioskToken()
    return response.data
  },

  revokeSession: async (reason?: string): Promise<ScannerSession> => {
    const response = await apiClient.delete<ResourceEnvelope<ScannerSession>>(
      '/admin/scanner/session',
      reason ? { body: { reason } } : undefined,
    )
    clearKioskToken()
    return response.data
  },

  /* Fetch today's recent QR scans for the authenticated admin scanner monitor */
  adminRecent: async (): Promise<ScanResult[]> => {
    const response = await apiClient.get<ResourceEnvelope<ScanResult[]>>(
      '/admin/scanner/recent',
    )
    return response.data
  },
}

/* Shared TanStack Query config for ScannerPage hydration */
export const scannerBootstrapQueryOptions = () =>
  queryOptions({
    queryKey: ['scanner', 'bootstrap'] as const,
    queryFn: () => scannerApi.bootstrap(),
    staleTime: 30_000,
  })

/* Shared TanStack Query config for prefetching admin scanner link status from Sidebar */
export const scannerSessionQueryOptions = () =>
  queryOptions({
    queryKey: ['admin', 'scanner', 'session'] as const,
    queryFn: () => scannerApi.getSession(),
    staleTime: 10_000,
  })

/* Shared TanStack Query config for live admin attendance scan logs */
export const adminScannerRecentQueryOptions = () =>
  queryOptions({
    queryKey: ['admin', 'scanner', 'recent'] as const,
    queryFn: () => scannerApi.adminRecent(),
    staleTime: 5_000,
  })
