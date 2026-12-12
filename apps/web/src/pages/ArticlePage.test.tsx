import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Layout } from '@/components/Layout'
import { AuthProvider } from '@/context/AuthContext'
import { ArticlePage } from '@/pages/ArticlePage'
import type { ArticleResponse } from '@/types/api'

function renderArticlePage(articleId = 'art-1') {
  return render(
    <MemoryRouter initialEntries={[`/articles/${articleId}`]}>
      <AuthProvider>
        <Layout>
          <Routes>
            <Route path="/articles/:articleId" element={<ArticlePage />} />
            <Route path="/gallery" element={<div>Gallery Target</div>} />
          </Routes>
        </Layout>
      </AuthProvider>
    </MemoryRouter>,
  )
}

function makeArticle(overrides: Partial<ArticleResponse> = {}): ArticleResponse {
  return {
    id: 'art-1',
    article_title: 'Understanding PostgreSQL MVCC',
    article_excerpt: 'How snapshot isolation works in Postgres.',
    article_markdown: [
      '# Understanding PostgreSQL MVCC',
      '',
      '## Snapshot Isolation',
      '',
      'Postgres stores tuple versions on heap pages.',
      '',
      '![MVCC Diagram](/articles/art-1/assets/mvcc.png)',
      '',
      '```sql',
      'SELECT xmin, xmax FROM accounts;',
      '```',
      '',
      'Unsafe inline script: <script>window.__xss = true;</script>',
      '',
      '[bad link](javascript:alert(1))',
      '',
      '## Sources',
      '',
      '- [PostgreSQL Documentation](https://www.postgresql.org/docs/current/mvcc.html)',
    ].join('\n'),
    topic: 'Understanding PostgreSQL MVCC',
    completed_at: '2026-10-03T12:00:00Z',
    visibility: 'private',
    featured: false,
    article_assets: [{ filename: 'mvcc.png' }],
    article_url: '/articles/art-1',
    is_owner: true,
    owner_requires_signin: false,
    ...overrides,
  }
}

describe('ArticlePage', () => {
  afterEach(() => {
    document.cookie = 'blog_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders headings, code blocks, generated images, sources, and neutralizes unsafe HTML/URLs', async () => {
    const article = makeArticle()
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
        if (url.endsWith('/articles/art-1')) {
          return Promise.resolve(new Response(JSON.stringify(article), { status: 200 }))
        }
        return Promise.resolve(new Response('{}', { status: 404 }))
      }),
    )

    const { container } = renderArticlePage()

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Understanding PostgreSQL MVCC' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Snapshot Isolation' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Sources' })).toBeInTheDocument()

    const img = screen.getByRole('img', { name: 'MVCC Diagram' })
    expect(img).toHaveAttribute('src', expect.stringContaining('/articles/art-1/assets/mvcc.png'))

    expect(screen.getByText(/SELECT xmin, xmax FROM accounts;/)).toBeInTheDocument()

    const sourceLink = screen.getByRole('link', { name: 'PostgreSQL Documentation' })
    expect(sourceLink).toHaveAttribute('href', 'https://www.postgresql.org/docs/current/mvcc.html')

    // Raw HTML script tag must not execute or appear in DOM
    expect(container.querySelector('script')).toBeNull()
    expect((window as unknown as { __xss?: boolean }).__xss).toBeUndefined()

    // javascript: URL must be neutralized
    const badLink = screen.getByText('bad link')
    expect(badLink.getAttribute('href') ?? '').not.toContain('javascript:')

    // No prompt composer on article page
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('does not nest figure inside paragraph when markdown image has italic caption', async () => {
    const captionedArticle = makeArticle({
      article_markdown:
        '# Understanding PostgreSQL MVCC\n\n## Snapshot Isolation\n\n![MVCC Diagram](/articles/art-1/assets/mvcc.png)\n*Tuple visibility timeline*\n\nBody text.',
    })

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
        if (url.endsWith('/articles/art-1')) {
          return Promise.resolve(new Response(JSON.stringify(captionedArticle), { status: 200 }))
        }
        return Promise.resolve(new Response('{}', { status: 404 }))
      }),
    )

    const { container } = renderArticlePage()
    expect(await screen.findByRole('img', { name: 'MVCC Diagram' })).toBeInTheDocument()
    expect(container.querySelector('figure')).not.toBeNull()
    expect(container.querySelector('p figure')).toBeNull()
  })

  it('shows friendly not found for private unauthorized articles', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
        return Promise.resolve(new Response('{"error":{"code":"not_found","message":"Article not found"}}', { status: 404 }))
      }),
    )

    renderArticlePage('secret-art')
    expect(await screen.findByRole('heading', { name: 'Article not found' })).toBeInTheDocument()
  })

  it('allows signed-in owner to publish and unpublish with CSRF header', async () => {
    document.cookie = 'blog_csrf=csrf-secret-123; path=/'
    const article = makeArticle({ visibility: 'private', is_owner: true, owner_requires_signin: false })

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/me')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: 'user-1',
              email: 'author@example.com',
              display_name: 'Author',
              avatar_url: null,
              is_admin: false,
              created_at: '2026-10-01T00:00:00Z',
            }),
            { status: 200 },
          ),
        )
      }
      if (url.endsWith('/articles/art-1')) {
        return Promise.resolve(new Response(JSON.stringify(article), { status: 200 }))
      }
      if (url.endsWith('/runs/art-1/visibility') && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { visibility: 'public' | 'private' }
        return Promise.resolve(
          new Response(
            JSON.stringify({ id: 'art-1', visibility: body.visibility, featured: false }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderArticlePage()
    const publishBtn = await screen.findByRole('button', { name: 'Publish to Gallery' })

    const user = userEvent.setup()
    await user.click(publishBtn)

    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        ([url, init]) => String(url).endsWith('/runs/art-1/visibility') && init?.method === 'PATCH',
      )
      expect(patchCall).toBeDefined()
      const headers = patchCall?.[1]?.headers as Headers
      expect(headers.get('X-CSRF-Token')).toBe('csrf-secret-123')
      expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument()
    })
  })

  it('opens Google sign-in modal when anonymous owner clicks Sign in to Publish', async () => {
    const anonArticle = makeArticle({
      visibility: 'private',
      is_owner: true,
      owner_requires_signin: true,
    })

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
        if (url.endsWith('/articles/art-1')) {
          return Promise.resolve(new Response(JSON.stringify(anonArticle), { status: 200 }))
        }
        return Promise.resolve(new Response('{}', { status: 404 }))
      }),
    )

    renderArticlePage()
    const signInPublishBtn = await screen.findByRole('button', { name: 'Sign in to Publish' })
    const user = userEvent.setup()
    await user.click(signInPublishBtn)

    expect(await screen.findByRole('heading', { name: 'Sign in to ArticleDesk' })).toBeInTheDocument()
  })

  it('allows signed-in admin to feature and unfeature another user public article in one click', async () => {
    document.cookie = 'blog_csrf=csrf-admin-456; path=/'
    const otherUserPublicArticle = makeArticle({
      visibility: 'public',
      featured: false,
      is_owner: false,
      owner_requires_signin: false,
    })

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
      if (url.endsWith('/articles/art-1')) {
        return Promise.resolve(new Response(JSON.stringify(otherUserPublicArticle), { status: 200 }))
      }
      if (url.endsWith('/runs/art-1/feature') && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { featured: boolean }
        return Promise.resolve(
          new Response(
            JSON.stringify({ id: 'art-1', visibility: 'public', featured: body.featured }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderArticlePage()
    const featureBtn = await screen.findByRole('button', { name: 'Feature' })
    expect(screen.queryByRole('button', { name: 'Publish to Gallery' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Unpublish' })).not.toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(featureBtn)

    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        ([url, init]) => String(url).endsWith('/runs/art-1/feature') && init?.method === 'PATCH',
      )
      expect(patchCall).toBeDefined()
      expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({ featured: true })
      const headers = patchCall?.[1]?.headers as Headers | undefined
      expect(headers?.get('X-CSRF-Token')).toBe('csrf-admin-456')
      expect(screen.getByRole('button', { name: 'Unfeature' })).toBeInTheDocument()
      expect(within(screen.getByRole('article')).getByText('Featured')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Unfeature' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Feature' })).toBeInTheDocument()
      expect(within(screen.getByRole('article')).queryByText('Featured')).not.toBeInTheDocument()
    })
  })

  it('hides admin feature button for non-admins and private articles', async () => {
    const privateAdminArticle = makeArticle({
      visibility: 'private',
      featured: false,
      is_owner: true,
    })

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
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
        if (url.endsWith('/articles/art-1')) {
          return Promise.resolve(new Response(JSON.stringify(privateAdminArticle), { status: 200 }))
        }
        return Promise.resolve(new Response('{}', { status: 404 }))
      }),
    )

    renderArticlePage()
    expect(await screen.findByRole('button', { name: 'Publish to Gallery' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Feature' })).not.toBeInTheDocument()
  })
})
