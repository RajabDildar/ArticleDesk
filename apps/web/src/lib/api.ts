import type {
  ApiErrorEnvelope,
  ArticleResponse,
  GalleryItemResponse,
  PublicRunResponse,
  RunListItemResponse,
  RunResponse,
  RunVisibility,
  UserResponse,
} from '@/types/api'

const RAW_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
  (import.meta.env.DEV ? 'http://localhost:8000' : '')

export const API_BASE_URL = RAW_BASE_URL.replace(/\/+$/, '')

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE_URL}${normalizedPath}`
}

let fallbackCsrfToken: string | null = null

export function getCsrfToken(): string | null {
  if (typeof document !== 'undefined') {
    const cookies = document.cookie.split(';')
    for (const cookie of cookies) {
      const trimmed = cookie.trim()
      if (trimmed.startsWith('blog_csrf=')) {
        return decodeURIComponent(trimmed.slice('blog_csrf='.length))
      }
    }
  }
  return fallbackCsrfToken
}

export class ApiError extends Error {
  status: number
  code: string
  runId: string | null

  constructor(status: number, code: string, message: string, runId: string | null = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.runId = runId
  }
}

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE'])

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)

  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  if (MUTATING_METHODS.has(method)) {
    const csrf = getCsrfToken()
    if (csrf && !headers.has('X-CSRF-Token')) {
      headers.set('X-CSRF-Token', csrf)
    }
  }

  const response = await fetch(apiUrl(path), {
    ...init,
    method,
    headers,
    credentials: 'include',
  })

  const responseCsrf = response.headers.get('X-CSRF-Token')
  if (responseCsrf) {
    fallbackCsrfToken = responseCsrf
  }
  if (path === '/auth/logout' && response.ok) {
    fallbackCsrfToken = null
  }

  if (!response.ok) {
    let code = 'request_failed'
    let message = `Request failed with status ${response.status}`
    let runId: string | null = null

    try {
      const data = (await response.json()) as Partial<ApiErrorEnvelope> & { detail?: string }
      if (data?.error) {
        code = data.error.code || code
        message = data.error.message || message
        runId = data.error.run_id ?? null
      } else if (typeof data?.detail === 'string') {
        message = data.detail
      }
    } catch {
      // Fall back to generic status message when error body is not JSON.
    }

    throw new ApiError(response.status, code, message, runId)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export const authApi = {
  me: () => apiFetch<UserResponse>('/auth/me'),
  loginWithGoogle: (credential: string) =>
    apiFetch<UserResponse>('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),
  logout: () => apiFetch<{ detail: string }>('/auth/logout', { method: 'POST' }),
}

export type HumanInputAction = 'select_option' | 'custom_input' | 'proceed' | 'cancel'

export const runsApi = {
  create: (input: string) =>
    apiFetch<RunResponse>('/runs', {
      method: 'POST',
      body: JSON.stringify({ input }),
    }),
  list: (limit = 50, offset = 0) =>
    apiFetch<RunListItemResponse[]>(`/runs?limit=${limit}&offset=${offset}`),
  get: (runId: string) => apiFetch<RunResponse | PublicRunResponse>(`/runs/${runId}`),
  submitInput: (runId: string, action: HumanInputAction, value?: string) =>
    apiFetch<RunResponse>(`/runs/${runId}/input`, {
      method: 'POST',
      body: JSON.stringify({ action, value: value ?? null }),
    }),
  resume: (runId: string) =>
    apiFetch<RunResponse>(`/runs/${runId}/resume`, {
      method: 'POST',
    }),
  updateVisibility: (runId: string, visibility: RunVisibility) =>
    apiFetch<RunResponse>(`/runs/${runId}/visibility`, {
      method: 'PATCH',
      body: JSON.stringify({ visibility }),
    }),
  updateFeatured: (runId: string, featured: boolean) =>
    apiFetch<RunResponse>(`/runs/${runId}/feature`, {
      method: 'PATCH',
      body: JSON.stringify({ featured }),
    }),
}

export const articlesApi = {
  get: (articleId: string) => apiFetch<ArticleResponse>(`/articles/${articleId}`),
}

export const galleryApi = {
  list: (page = 1, pageSize = 12) =>
    apiFetch<GalleryItemResponse[]>(`/gallery?page=${page}&page_size=${pageSize}`),
  featured: () => apiFetch<GalleryItemResponse[]>('/featured'),
}
