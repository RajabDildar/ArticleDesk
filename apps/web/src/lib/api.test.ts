import { afterEach, describe, expect, it, vi } from 'vitest'

import { apiFetch, getCsrfToken } from '@/lib/api'

describe('apiFetch CSRF fallback', () => {
  afterEach(() => {
    document.cookie = 'blog_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('captures X-CSRF-Token response header when cookie is absent and clears on logout', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/me')) {
        return Promise.resolve(
          new Response(JSON.stringify({ id: 'u-1' }), {
            status: 200,
            headers: { 'X-CSRF-Token': 'header-csrf-123' },
          }),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    await apiFetch('/auth/me')
    expect(getCsrfToken()).toBe('header-csrf-123')

    await apiFetch('/runs', { method: 'POST', body: JSON.stringify({ input: 'Rust async' }) })
    const postInit = fetchMock.mock.calls[1]?.[1] as RequestInit
    expect(new Headers(postInit.headers).get('X-CSRF-Token')).toBe('header-csrf-123')

    await apiFetch('/auth/logout', { method: 'POST' })
    expect(getCsrfToken()).toBeNull()
  })
})
