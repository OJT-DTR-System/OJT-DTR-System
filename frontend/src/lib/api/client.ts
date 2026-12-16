import { env } from '@/config/env'
import { ApiError, type ApiErrorPayload } from '@/lib/api/errors'

const AUTH_TOKEN_KEY = 'dswd_ojt_auth_token'

type UnauthorizedHandler = () => void
let unauthorizedHandler: UnauthorizedHandler | null = null

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler
}

export function getAuthToken(): string | null {
  return window.localStorage.getItem(AUTH_TOKEN_KEY)
}

export function setAuthToken(token: string): void {
  window.localStorage.setItem(AUTH_TOKEN_KEY, token)
}

export function clearAuthToken(): void {
  window.localStorage.removeItem(AUTH_TOKEN_KEY)
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
}

async function parseJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers: customHeaders, ...rest } = options
  const headers = new Headers(customHeaders)
  headers.set('Accept', 'application/json')

  const hasExplicitAuth = headers.has('Authorization')
  if (hasExplicitAuth && !headers.get('Authorization')) {
    headers.delete('Authorization')
  }
  const token = hasExplicitAuth ? null : getAuthToken()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  let serializedBody: BodyInit | undefined
  if (body !== undefined) {
    if (body instanceof FormData) {
      serializedBody = body
    } else {
      headers.set('Content-Type', 'application/json')
      serializedBody = JSON.stringify(body)
    }
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const response = await fetch(`${env.apiBaseUrl}${normalizedPath}`, {
    ...rest,
    headers,
    body: serializedBody,
  })

  const data = await parseJsonSafe(response)

  if (!response.ok) {
    if (response.status === 401 && token) {
      clearAuthToken()
      unauthorizedHandler?.()
    }

    const payload = (data && typeof data === 'object' ? data : undefined) as
      | ApiErrorPayload
      | undefined

    throw new ApiError(
      response.status,
      payload?.message ?? `Request failed with status ${response.status}`,
      payload,
    )
  }

  return data as T
}

/* Authenticated request returning raw text/HTML (e.g., server-rendered print templates) */
export async function apiRequestText(
  path: string,
  options: Omit<RequestOptions, 'body'> = {},
): Promise<string> {
  const { headers: customHeaders, ...rest } = options
  const headers = new Headers(customHeaders)
  if (!headers.has('Accept')) {
    headers.set('Accept', 'text/html, application/json')
  }

  const hasExplicitAuth = headers.has('Authorization')
  if (hasExplicitAuth && !headers.get('Authorization')) {
    headers.delete('Authorization')
  }
  const token = hasExplicitAuth ? null : getAuthToken()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const response = await fetch(`${env.apiBaseUrl}${normalizedPath}`, {
    ...rest,
    headers,
  })

  if (!response.ok) {
    const data = await parseJsonSafe(response)
    if (response.status === 401 && token) {
      clearAuthToken()
      unauthorizedHandler?.()
    }

    const payload = (data && typeof data === 'object' ? data : undefined) as
      | ApiErrorPayload
      | undefined

    throw new ApiError(
      response.status,
      payload?.message ?? `Request failed with status ${response.status}`,
      payload,
    )
  }

  return response.text()
}

export interface BlobDownloadResult {
  blob: Blob
  filename: string | null
  contentType: string | null
}

/* Parse filename from Content-Disposition header (supports filename* UTF-8 and quoted/unquoted filename) */
export function parseFilenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null

  const utf8Match = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i.exec(header)
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ''))
    } catch {
      return utf8Match[1].trim().replace(/^["']|["']$/g, '')
    }
  }

  const plainMatch = /filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\r\n]+)/i.exec(header)
  const raw = plainMatch?.[1] ?? plainMatch?.[2]
  return raw ? raw.trim() : null
}

/* Authenticated request returning a binary Blob plus parsed download filename */
export async function apiRequestBlob(
  path: string,
  options: Omit<RequestOptions, 'body'> = {},
): Promise<BlobDownloadResult> {
  const { headers: customHeaders, ...rest } = options
  const headers = new Headers(customHeaders)
  if (!headers.has('Accept')) {
    headers.set('Accept', '*/*')
  }

  const hasExplicitAuth = headers.has('Authorization')
  if (hasExplicitAuth && !headers.get('Authorization')) {
    headers.delete('Authorization')
  }
  const token = hasExplicitAuth ? null : getAuthToken()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const response = await fetch(`${env.apiBaseUrl}${normalizedPath}`, {
    ...rest,
    headers,
  })

  if (!response.ok) {
    const data = await parseJsonSafe(response)
    if (response.status === 401 && token) {
      clearAuthToken()
      unauthorizedHandler?.()
    }

    const payload = (data && typeof data === 'object' ? data : undefined) as
      | ApiErrorPayload
      | undefined

    throw new ApiError(
      response.status,
      payload?.message ?? `Request failed with status ${response.status}`,
      payload,
    )
  }

  const blob = await response.blob()
  const filename = parseFilenameFromContentDisposition(response.headers.get('Content-Disposition'))

  return {
    blob,
    filename,
    contentType: response.headers.get('Content-Type'),
  }
}

export const apiClient = {
  get: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),

  post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),

  patch: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),

  put: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),

  delete: <T>(path: string, options?: Omit<RequestOptions, 'method'>) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' }),
}
