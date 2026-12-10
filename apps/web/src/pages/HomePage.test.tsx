import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/context/AuthContext'
import { pickRandomTopics, TOPIC_POOL } from '@/lib/topics'
import { HomePage } from '@/pages/HomePage'

function renderHomePage() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/runs/:runId" element={<div>Run Route Target</div>} />
          <Route path="/articles/:articleId" element={<div>Article Route Target</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('HomePage & Topic Pool', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('picks 4 distinct topics from TOPIC_POOL with no duplicates', () => {
    for (let i = 0; i < 20; i += 1) {
      const subset = pickRandomTopics(4)
      expect(subset).toHaveLength(4)
      expect(new Set(subset).size).toBe(4)
      for (const topic of subset) {
        expect(TOPIC_POOL).toContain(topic)
      }
    }
  })

  it('renders featured and latest public articles and navigates on single submit without duplicate requests', async () => {
    let resolveCreate: ((value: Response) => void) | undefined
    const createPromise = new Promise<Response>((resolve) => {
      resolveCreate = resolve
    })

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/me')) {
        return Promise.resolve(new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'No session', run_id: null } }), { status: 401 }))
      }
      if (url.endsWith('/featured')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: 'feat-1',
                article_title: 'Featured Consensus Guide',
                article_excerpt: 'Raft and Paxos trade-offs explained.',
                topic: 'Distributed Consensus',
                featured: true,
                completed_at: '2026-10-01T10:00:00Z',
                article_url: '/articles/feat-1',
              },
            ]),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/gallery?')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: 'lat-1',
                article_title: 'Latest Rust Lifetimes',
                article_excerpt: 'Practical ownership patterns.',
                topic: 'Rust Lifetimes',
                featured: false,
                completed_at: '2026-10-02T10:00:00Z',
                article_url: '/articles/lat-1',
              },
            ]),
            { status: 200 },
          ),
        )
      }
      if (url.endsWith('/runs') && init?.method === 'POST') {
        return createPromise
      }
      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderHomePage()

    expect(await screen.findByText('Featured Consensus Guide')).toBeInTheDocument()
    expect(await screen.findByText('Latest Rust Lifetimes')).toBeInTheDocument()

    const user = userEvent.setup()
    const composer = screen.getByLabelText('Describe the technical article you want')
    await user.type(composer, 'How PostgreSQL B-tree indexes work')

    const generateButton = screen.getByRole('button', { name: 'Generate article' })
    await user.click(generateButton)
    await user.click(generateButton)

    const postCalls = fetchMock.mock.calls.filter(
      ([url, init]) => String(url).endsWith('/runs') && init?.method === 'POST',
    )
    expect(postCalls).toHaveLength(1)

    resolveCreate?.(
      new Response(
        JSON.stringify({
          id: 'run-created-1',
          user_id: null,
          original_input: 'How PostgreSQL B-tree indexes work',
          topic: null,
          status: 'queued',
          mode: null,
          visibility: 'private',
          featured: false,
          pending_interaction: null,
          created_at: '2026-10-02T10:00:00Z',
          updated_at: '2026-10-02T10:00:00Z',
          generation_started_at: null,
          completed_at: null,
          expires_at: null,
          resume_after: null,
          diagnostics_summary: null,
          article_markdown: null,
          article_assets: null,
          article_title: null,
          article_excerpt: null,
          error_code: null,
          error_message: null,
          can_resume: false,
          safe_alternatives: null,
          run_url: '/runs/run-created-1',
        }),
        { status: 202 },
      ),
    )

    await waitFor(() => {
      expect(screen.getByText('Run Route Target')).toBeInTheDocument()
    })
  })

  it('submits when clicking a hardcoded suggestion chip', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/me')) {
        return Promise.resolve(new Response('{}', { status: 401 }))
      }
      if (url.endsWith('/featured') || url.includes('/gallery?')) {
        return Promise.resolve(new Response('[]', { status: 200 }))
      }
      if (url.endsWith('/runs') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { input: string }
        expect(TOPIC_POOL).toContain(body.input)
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: 'run-chip-1',
              original_input: body.input,
              status: 'queued',
              visibility: 'private',
              featured: false,
              created_at: '2026-10-02T10:00:00Z',
              updated_at: '2026-10-02T10:00:00Z',
              can_resume: false,
            }),
            { status: 202 },
          ),
        )
      }
      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderHomePage()
    const chipButtons = screen
      .getAllByRole('button')
      .filter((btn) => TOPIC_POOL.includes(btn.textContent ?? ''))
    expect(chipButtons).toHaveLength(4)

    const user = userEvent.setup()
    await user.click(chipButtons[0])

    await waitFor(() => {
      expect(screen.getByText('Run Route Target')).toBeInTheDocument()
    })
  })
})
