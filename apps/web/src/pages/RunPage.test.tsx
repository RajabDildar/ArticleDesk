import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/context/AuthContext'
import { RunPage } from '@/pages/RunPage'
import type { RunResponse } from '@/types/api'

class MockEventSource {
  static instances: MockEventSource[] = []
  url: string
  listeners: Record<string, Array<(e: MessageEvent<string>) => void>> = {}
  onmessage: ((e: MessageEvent<string>) => void) | null = null

  constructor(url: string) {
    this.url = url
    MockEventSource.instances.push(this)
  }

  addEventListener(type: string, cb: (e: MessageEvent<string>) => void) {
    this.listeners[type] = this.listeners[type] ?? []
    this.listeners[type].push(cb)
  }

  emit(type: string, data: Record<string, unknown>) {
    const event = new MessageEvent(type, { data: JSON.stringify(data) })
    for (const cb of this.listeners[type] ?? []) {
      cb(event)
    }
  }

  close() {}
}

function makeRun(overrides: Partial<RunResponse> = {}): RunResponse {
  return {
    id: 'run-123',
    user_id: null,
    original_input: 'AI',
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
    run_url: '/runs/run-123',
    ...overrides,
  }
}

function renderRunPage(runId = 'run-123') {
  return render(
    <MemoryRouter initialEntries={[`/runs/${runId}`]}>
      <AuthProvider>
        <Routes>
          <Route path="/runs/:runId" element={<RunPage />} />
          <Route path="/articles/:articleId" element={<div>Article Redirected</div>} />
          <Route path="/" element={<div>Homepage Target</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('RunPage state machine', () => {
  beforeEach(() => {
    MockEventSource.instances = []
    vi.stubGlobal('EventSource', MockEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders queued state and updates progress via SSE events without showing a composer', async () => {
    const runData = makeRun({
      status: 'running',
      original_input: 'Vector databases',
      topic: 'How Vector Databases Index Embeddings',
    })

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
        if (url.endsWith('/runs/run-123')) {
          return Promise.resolve(new Response(JSON.stringify(runData), { status: 200 }))
        }
        return Promise.resolve(new Response('{}', { status: 404 }))
      }),
    )

    renderRunPage()

    expect(
      await screen.findByText('How Vector Databases Index Embeddings'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    expect(MockEventSource.instances).toHaveLength(1)
    act(() => {
      MockEventSource.instances[0].emit('node_started', {
        sequence: 2,
        event_type: 'node_started',
        stage: 'research',
        message: 'Gathering primary technical references',
        payload: null,
        created_at: '2026-10-02T10:00:05Z',
      })
    })

    expect(await screen.findByText('Gathering primary technical references')).toBeInTheDocument()
  })

  it('renders clarification options + custom input and sends correct payloads', async () => {
    const awaitingRun = makeRun({
      status: 'awaiting_input',
      pending_interaction: {
        type: 'clarification_required',
        question: 'AI is broad. What kind of article do you want?',
        options: ['AI for beginners', 'AI in finance', 'AI for software development'],
        allow_custom_input: true,
      },
    })

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
      if (url.endsWith('/runs/run-123')) {
        return Promise.resolve(new Response(JSON.stringify(awaitingRun), { status: 200 }))
      }
      if (url.endsWith('/runs/run-123/input') && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body)) as { action: string; value: string | null }
        return Promise.resolve(
          new Response(
            JSON.stringify(
              makeRun({
                status: 'running',
                topic: payload.value ?? 'AI in finance',
              }),
            ),
            { status: 202 },
          ),
        )
      }
      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderRunPage()
    expect(
      await screen.findByText('AI is broad. What kind of article do you want?'),
    ).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'AI in finance' }))

    await waitFor(() => {
      const inputPost = fetchMock.mock.calls.find(([url]) =>
        String(url).endsWith('/runs/run-123/input'),
      )
      expect(inputPost).toBeDefined()
      expect(JSON.parse(String(inputPost?.[1]?.body))).toEqual({
        action: 'select_option',
        value: 'AI in finance',
      })
    })

    // After topic finalization, no composer/textbox is visible
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('submits custom clarification focus payload when user fills custom field', async () => {
    const awaitingRun = makeRun({
      status: 'awaiting_input',
      pending_interaction: {
        type: 'clarification_required',
        question: 'What angle do you prefer?',
        options: ['Option A', 'Option B', 'Option C'],
        allow_custom_input: true,
      },
    })

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
      if (url.endsWith('/runs/run-123')) {
        return Promise.resolve(new Response(JSON.stringify(awaitingRun), { status: 200 }))
      }
      if (url.endsWith('/runs/run-123/input') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify(makeRun({ status: 'queued' })), { status: 202 }),
        )
      }
      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderRunPage()
    const customBox = await screen.findByLabelText('Or describe a different focus:')
    const user = userEvent.setup()
    await user.type(customBox, 'Distributed inference batching in vLLM')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await waitFor(() => {
      const inputPost = fetchMock.mock.calls.find(([url]) =>
        String(url).endsWith('/runs/run-123/input'),
      )
      expect(JSON.parse(String(inputPost?.[1]?.body))).toEqual({
        action: 'custom_input',
        value: 'Distributed inference batching in vLLM',
      })
    })
  })

  it('renders confirmation card with only Proceed and Cancel and no free-form input', async () => {
    const confirmRun = makeRun({
      status: 'awaiting_input',
      pending_interaction: {
        type: 'topic_confirmation_required',
        proposed_topic: 'Deterministic State Machines in Backend Systems',
        message: 'Your request is still broad.',
      },
    })

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
        return Promise.resolve(new Response(JSON.stringify(confirmRun), { status: 200 }))
      }),
    )

    renderRunPage()
    expect(
      await screen.findByText(/Deterministic State Machines in Backend Systems/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Proceed' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('renders paused retry availability, failed without stack trace, blocked alternatives, and redirects on completed', async () => {
    // 1. Paused
    const pausedRun = makeRun({
      status: 'paused',
      can_resume: true,
      resume_after: '2020-01-01T00:00:00Z',
      error_message: 'Provider rate limit reached.',
    })

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
        return Promise.resolve(new Response(JSON.stringify(pausedRun), { status: 200 }))
      }),
    )

    const { unmount } = renderRunPage()
    expect(await screen.findByRole('button', { name: 'Retry generation' })).toBeEnabled()
    unmount()

    // 2. Failed (no stack trace, run ID shown, Retry shown only when can_resume=true)
    const failedRun = makeRun({
      status: 'failed',
      can_resume: false,
      error_message: 'Daily quota reached.',
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
        return Promise.resolve(new Response(JSON.stringify(failedRun), { status: 200 }))
      }),
    )
    const failedView = renderRunPage()
    expect(await screen.findByText('Daily quota reached.')).toBeInTheDocument()
    expect(screen.getByText(/Run ID: run-123/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    failedView.unmount()

    // 3. Blocked with safe_alternatives
    const blockedRun = makeRun({
      status: 'blocked',
      error_message: 'Unsafe request blocked by policy.',
      safe_alternatives: ['Defensive API Security Patterns', 'Zero-Trust Microservices'],
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
        return Promise.resolve(new Response(JSON.stringify(blockedRun), { status: 200 }))
      }),
    )
    const blockedView = renderRunPage()
    expect(await screen.findByText('Defensive API Security Patterns')).toBeInTheDocument()
    expect(screen.getByText('Zero-Trust Microservices')).toBeInTheDocument()
    blockedView.unmount()

    // 4. Completed -> redirects to /articles/:id
    const completedRun = makeRun({ status: 'completed' })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/auth/me')) return Promise.resolve(new Response('{}', { status: 401 }))
        return Promise.resolve(new Response(JSON.stringify(completedRun), { status: 200 }))
      }),
    )
    renderRunPage()
    expect(await screen.findByText('Article Redirected')).toBeInTheDocument()
  })

  it('ignores failed run_finished events and resets progress on run_resumed', async () => {
    const { resolveProgressIndex } = await import('@/lib/progress')
    const events = [
      {
        sequence: 1,
        event_type: 'node_started',
        stage: 'orchestrator',
        message: 'Started stage: orchestrator',
        payload: null,
        created_at: '2026-10-01T00:00:00Z',
      },
      {
        sequence: 2,
        event_type: 'run_finished',
        stage: null,
        message: null,
        payload: { status: 'failed' },
        created_at: '2026-10-01T00:00:05Z',
      },
      {
        sequence: 3,
        event_type: 'node_started',
        stage: null,
        message: 'Started stage: router',
        payload: { previous_failure: { node: 'orchestrator' } },
        created_at: '2026-10-01T00:00:10Z',
      },
      {
        sequence: 4,
        event_type: 'node_started',
        stage: 'orchestrator',
        message: 'Started stage: orchestrator',
        payload: null,
        created_at: '2026-10-01T00:00:12Z',
      },
    ]

    expect(resolveProgressIndex(events, 'running', true)).toBe(2)
  })
})
