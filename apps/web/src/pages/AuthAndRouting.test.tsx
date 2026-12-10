import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AppRoutes } from '@/App'
import { AuthProvider } from '@/context/AuthContext'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('Auth, My Generations, and Routing', () => {
  afterEach(() => {
    document.cookie = 'blog_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows Continue with Google when signed out and gates My Generations', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{}', { status: 401 }))),
    )

    renderAt('/my-generations')

    expect(
      await screen.findByRole('heading', { name: 'Sign in to view your generations' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'My Generations' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Continue with Google' }).length).toBeGreaterThan(0)
  })

  it('reflects signed-in user in header, lists own runs in My Generations, and logs out', async () => {
    document.cookie = 'blog_csrf=csrf-tok-99; path=/'
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/me')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: 'u-1',
              email: 'jane@example.com',
              display_name: 'Jane Doe',
              avatar_url: null,
              is_admin: false,
              created_at: '2026-10-01T00:00:00Z',
            }),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/runs?limit=')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: 'run-own-1',
                original_input: 'OpenTelemetry internals',
                topic: 'OpenTelemetry Collector Architecture',
                status: 'completed',
                visibility: 'private',
                featured: false,
                created_at: '2026-10-02T10:00:00Z',
                completed_at: '2026-10-02T10:05:00Z',
                resume_after: null,
                can_resume: false,
                article_title: 'OpenTelemetry Collector Architecture',
                run_url: '/runs/run-own-1',
              },
            ]),
            { status: 200 },
          ),
        )
      }
      if (url.endsWith('/auth/logout') && init?.method === 'POST') {
        return Promise.resolve(new Response(JSON.stringify({ detail: 'Logged out' }), { status: 200 }))
      }
      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderAt('/my-generations')

    expect(
      await screen.findByText('OpenTelemetry Collector Architecture'),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'My Generations' })).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Jane Doe/i }))
    await user.click(screen.getByRole('menuitem', { name: /Sign out/i }))

    await waitFor(() => {
      const logoutCall = fetchMock.mock.calls.find(([url]) =>
        String(url).endsWith('/auth/logout'),
      )
      expect(logoutCall).toBeDefined()
      expect(
        screen.getByRole('heading', { name: 'Sign in to view your generations' }),
      ).toBeInTheDocument()
    })
  })

  it('renders custom 404 page on unknown routes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{}', { status: 401 }))),
    )

    renderAt('/non-existent-route')
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Return to homepage' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Browse gallery' })).toHaveAttribute('href', '/gallery')
  })
})
