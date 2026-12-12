import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/context/AuthContext'
import { GalleryPage } from '@/pages/GalleryPage'

function renderGalleryPage() {
  return render(
    <MemoryRouter initialEntries={['/gallery']}>
      <AuthProvider>
        <Routes>
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/articles/:articleId" element={<div>Article Detail</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

const SAMPLE_ITEMS = [
  {
    id: 'pub-1',
    article_title: 'Raft Consensus Explained',
    article_excerpt: 'Leader election and log replication.',
    topic: 'Raft Consensus',
    featured: false,
    completed_at: '2026-10-02T10:00:00Z',
    article_url: '/articles/pub-1',
  },
  {
    id: 'pub-2',
    article_title: 'Zero-Trust Service Mesh',
    article_excerpt: 'mTLS identity across workloads.',
    topic: 'Service Mesh Security',
    featured: true,
    completed_at: '2026-10-01T10:00:00Z',
    article_url: '/articles/pub-2',
  },
]

describe('GalleryPage admin featuring', () => {
  afterEach(() => {
    document.cookie = 'blog_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('lets an admin feature and unfeature gallery articles in a single click', async () => {
    document.cookie = 'blog_csrf=csrf-gal-789; path=/'
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/me')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: 'admin-1',
              email: 'admin@example.com',
              display_name: 'Site Admin',
              avatar_url: null,
              is_admin: true,
              created_at: '2026-10-01T00:00:00Z',
            }),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/gallery?')) {
        return Promise.resolve(new Response(JSON.stringify(SAMPLE_ITEMS), { status: 200 }))
      }
      if (url.endsWith('/runs/pub-1/feature') && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { featured: boolean }
        return Promise.resolve(
          new Response(
            JSON.stringify({ id: 'pub-1', visibility: 'public', featured: body.featured }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderGalleryPage()

    const featureBtn = await screen.findByRole('button', {
      name: 'Feature Raft Consensus Explained',
    })
    const user = userEvent.setup()
    await user.click(featureBtn)

    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        ([url, init]) => String(url).endsWith('/runs/pub-1/feature') && init?.method === 'PATCH',
      )
      expect(patchCall).toBeDefined()
      expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({ featured: true })
      const headers = patchCall?.[1]?.headers as Headers | undefined
      expect(headers?.get('X-CSRF-Token')).toBe('csrf-gal-789')
      expect(
        screen.getByRole('button', { name: 'Unfeature Raft Consensus Explained' }),
      ).toHaveAttribute('aria-pressed', 'true')
    })

    await user.click(screen.getByRole('button', { name: 'Unfeature Raft Consensus Explained' }))
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Feature Raft Consensus Explained' }),
      ).toHaveAttribute('aria-pressed', 'false')
    })
  })

  it('hides feature toggle buttons for non-admin visitors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/auth/me')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                id: 'user-1',
                email: 'reader@example.com',
                display_name: 'Reader',
                avatar_url: null,
                is_admin: false,
                created_at: '2026-10-01T00:00:00Z',
              }),
              { status: 200 },
            ),
          )
        }
        if (url.includes('/gallery?')) {
          return Promise.resolve(new Response(JSON.stringify(SAMPLE_ITEMS), { status: 200 }))
        }
        return Promise.resolve(new Response('{}', { status: 404 }))
      }),
    )

    renderGalleryPage()
    expect(await screen.findByText('Raft Consensus Explained')).toBeInTheDocument()
    expect(screen.getByText('Featured')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Feature/i })).not.toBeInTheDocument()
  })
})
