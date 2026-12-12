import { expect, test } from '@playwright/test'

function sseBody(events: Array<{ id: number; event: string; data: Record<string, unknown> }>) {
  return events
    .map((ev) => `id: ${ev.id}\nevent: ${ev.event}\ndata: ${JSON.stringify(ev.data)}\n\n`)
    .join('')
}

test.describe('ArticleDesk Critical E2E Flows', () => {
  test('clear topic -> run progress -> completed -> article page (no chat composer)', async ({
    page,
  }) => {
    let runState = 'running'

    await page.route('**/auth/me', (route) =>
      route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
    )
    await page.route('**/featured', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    )
    await page.route('**/gallery?*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    )

    await page.route('**/runs', async (route) => {
      if (route.request().method() === 'POST') {
        return route.fulfill({
          status: 202,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'e2e-clear-1',
            user_id: null,
            original_input: 'PostgreSQL MVCC Internals',
            topic: 'PostgreSQL MVCC Internals',
            status: 'running',
            visibility: 'private',
            featured: false,
            pending_interaction: null,
            created_at: '2026-10-05T10:00:00Z',
            updated_at: '2026-10-05T10:00:00Z',
            can_resume: false,
          }),
        })
      }
      return route.continue()
    })

    await page.route('http://localhost:8000/runs/e2e-clear-1', async (route) => {
      const current = runState
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-clear-1',
          user_id: null,
          original_input: 'PostgreSQL MVCC Internals',
          topic: 'PostgreSQL MVCC Internals',
          status: current,
          visibility: 'private',
          featured: false,
          pending_interaction: null,
          created_at: '2026-10-05T10:00:00Z',
          updated_at: '2026-10-05T10:01:00Z',
          can_resume: false,
        }),
      })
    })

    await page.route('**/runs/e2e-clear-1/events', async (route) => {
      runState = 'completed'
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: sseBody([
          {
            id: 1,
            event: 'node_started',
            data: {
              sequence: 1,
              event_type: 'node_started',
              stage: 'research',
              message: 'Researching PostgreSQL MVCC documentation',
              payload: null,
              created_at: '2026-10-05T10:00:05Z',
            },
          },
          {
            id: 2,
            event: 'run_finished',
            data: {
              sequence: 2,
              event_type: 'run_finished',
              stage: 'save',
              message: 'Article finalized',
              payload: null,
              created_at: '2026-10-05T10:01:00Z',
            },
          },
        ]),
      })
    })

    await page.route('http://localhost:8000/articles/e2e-clear-1', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-clear-1',
          article_title: 'PostgreSQL MVCC Internals',
          article_excerpt: 'How multi-version concurrency control avoids read locks.',
          article_markdown:
            '# PostgreSQL MVCC Internals\n\n## Snapshot Isolation\n\nReaders never block writers.\n\n```sql\nBEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ;\n```\n\n## Sources\n\n- [Postgres Docs](https://www.postgresql.org/docs/)',
          topic: 'PostgreSQL MVCC Internals',
          completed_at: '2026-10-05T10:01:00Z',
          visibility: 'private',
          featured: false,
          article_assets: [],
          article_url: '/articles/e2e-clear-1',
          is_owner: true,
          owner_requires_signin: true,
        }),
      }),
    )

    await page.goto('/')
    await page.getByLabel('Describe the technical article you want').fill('PostgreSQL MVCC Internals')
    await page.getByRole('button', { name: 'Generate article' }).click()

    await page.waitForURL('**/articles/e2e-clear-1', { timeout: 15_000 })
    await expect(
      page.getByRole('heading', { level: 1, name: 'PostgreSQL MVCC Internals' }),
    ).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Snapshot Isolation' })).toBeVisible()
    await expect(page.getByRole('textbox')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Sign in to Publish' })).toBeVisible()
  })

  test('vague topic -> clarification -> option select -> input disappears -> article page', async ({
    page,
  }) => {
    let phase: 'clarify' | 'running' | 'completed' = 'clarify'

    await page.route('**/auth/me', (route) =>
      route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
    )
    await page.route('**/featured', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    )
    await page.route('**/gallery?*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    )

    await page.route('**/runs', (route) => {
      if (route.request().method() === 'POST') {
        return route.fulfill({
          status: 202,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'e2e-vague-1',
            user_id: null,
            original_input: 'AI',
            topic: null,
            status: 'awaiting_input',
            visibility: 'private',
            featured: false,
            pending_interaction: {
              type: 'clarification_required',
              question: 'AI is broad. What kind of article do you want?',
              options: ['AI for beginners', 'AI in finance', 'AI for software development'],
              allow_custom_input: true,
            },
            created_at: '2026-10-05T10:00:00Z',
            updated_at: '2026-10-05T10:00:00Z',
            can_resume: false,
          }),
        })
      }
      return route.continue()
    })

    await page.route('http://localhost:8000/runs/e2e-vague-1', (route) => {
      if (phase === 'clarify') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'e2e-vague-1',
            user_id: null,
            original_input: 'AI',
            topic: null,
            status: 'awaiting_input',
            visibility: 'private',
            featured: false,
            pending_interaction: {
              type: 'clarification_required',
              question: 'AI is broad. What kind of article do you want?',
              options: ['AI for beginners', 'AI in finance', 'AI for software development'],
              allow_custom_input: true,
            },
            created_at: '2026-10-05T10:00:00Z',
            updated_at: '2026-10-05T10:00:00Z',
            can_resume: false,
          }),
        })
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-vague-1',
          user_id: null,
          original_input: 'AI',
          topic: 'AI in Financial Engineering',
          status: phase,
          visibility: 'private',
          featured: false,
          pending_interaction: null,
          created_at: '2026-10-05T10:00:00Z',
          updated_at: '2026-10-05T10:01:00Z',
          can_resume: false,
        }),
      })
    })

    await page.route('**/runs/e2e-vague-1/input', (route) => {
      phase = 'running'
      return route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-vague-1',
          user_id: null,
          original_input: 'AI',
          topic: 'AI in Financial Engineering',
          status: 'running',
          visibility: 'private',
          featured: false,
          pending_interaction: null,
          created_at: '2026-10-05T10:00:00Z',
          updated_at: '2026-10-05T10:00:30Z',
          can_resume: false,
        }),
      })
    })

    await page.route('**/runs/e2e-vague-1/events', (route) => {
      if (phase === 'clarify') {
        return route.fulfill({
          status: 200,
          contentType: 'text/event-stream',
          body: ': heartbeat\n\n',
        })
      }
      phase = 'completed'
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: sseBody([
          {
            id: 1,
            event: 'topic_finalized',
            data: {
              sequence: 1,
              event_type: 'topic_finalized',
              stage: 'intent_gateway',
              message: 'Topic locked: AI in Financial Engineering',
              payload: null,
              created_at: '2026-10-05T10:00:30Z',
            },
          },
          {
            id: 2,
            event: 'run_finished',
            data: {
              sequence: 2,
              event_type: 'run_finished',
              stage: 'save',
              message: 'Completed',
              payload: null,
              created_at: '2026-10-05T10:01:00Z',
            },
          },
        ]),
      })
    })

    await page.route('http://localhost:8000/articles/e2e-vague-1', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-vague-1',
          article_title: 'AI in Financial Engineering',
          article_excerpt: 'Risk modeling and inference systems.',
          article_markdown: '# AI in Financial Engineering\n\n## Overview\n\nProduction systems.',
          topic: 'AI in Financial Engineering',
          completed_at: '2026-10-05T10:01:00Z',
          visibility: 'private',
          featured: false,
          article_assets: [],
          article_url: '/articles/e2e-vague-1',
          is_owner: true,
          owner_requires_signin: true,
        }),
      }),
    )

    await page.goto('/')
    await page.getByLabel('Describe the technical article you want').fill('AI')
    await page.getByRole('button', { name: 'Generate article' }).click()

    await expect(
      page.getByText('AI is broad. What kind of article do you want?'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'AI in finance' }).click()

    await expect(page.getByRole('textbox')).toHaveCount(0)
    await page.waitForURL('**/articles/e2e-vague-1', { timeout: 15_000 })
    await expect(
      page.getByRole('heading', { level: 1, name: 'AI in Financial Engineering' }),
    ).toBeVisible()
  })

  test('unknown route renders 404 and homepage stays responsive at 375px, 768px, and 1280px', async ({
    page,
  }) => {
    await page.route('**/auth/me', (route) =>
      route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
    )
    await page.route('**/featured', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    )
    await page.route('**/gallery?*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    )

    for (const width of [375, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/')
      await expect(
        page.getByRole('heading', { name: 'Turn a technical idea into a researched article.' }),
      ).toBeVisible()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      expect(overflow).toBe(false)
    }

    await page.goto('/does-not-exist')
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  })

  test('still-vague confirmation, blocked alternatives, and gallery view', async ({ page }) => {
    await page.route('**/auth/me', (route) =>
      route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
    )
    await page.route('**/gallery?*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'gal-1',
            article_title: 'Idempotent Queues in Production',
            article_excerpt: 'Handling duplicate deliveries safely.',
            topic: 'Idempotent Queues',
            featured: true,
            completed_at: '2026-10-01T10:00:00Z',
            article_url: '/articles/gal-1',
          },
        ]),
      }),
    )

    let confirmSubmitted = false
    await page.route('http://localhost:8000/runs/e2e-confirm-1', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-confirm-1',
          user_id: null,
          original_input: 'tech',
          topic: confirmSubmitted ? 'Modern Distributed Systems Architecture' : null,
          status: confirmSubmitted ? 'completed' : 'awaiting_input',
          visibility: 'private',
          featured: false,
          pending_interaction: confirmSubmitted
            ? null
            : {
                type: 'topic_confirmation_required',
                proposed_topic: 'Modern Distributed Systems Architecture',
                message: 'Your request is still broad.',
              },
          created_at: '2026-10-05T10:00:00Z',
          updated_at: '2026-10-05T10:00:00Z',
          can_resume: false,
        }),
      }),
    )
    await page.route('http://localhost:8000/runs/e2e-confirm-1/input', (route) => {
      confirmSubmitted = true
      return route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-confirm-1',
          user_id: null,
          original_input: 'tech',
          topic: 'Modern Distributed Systems Architecture',
          status: 'running',
          visibility: 'private',
          featured: false,
          pending_interaction: null,
          created_at: '2026-10-05T10:00:00Z',
          updated_at: '2026-10-05T10:00:10Z',
          can_resume: false,
        }),
      })
    })
    await page.route('http://localhost:8000/runs/e2e-confirm-1/events', (route) =>
      route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': heartbeat\n\n' }),
    )
    await page.route('http://localhost:8000/articles/e2e-confirm-1', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-confirm-1',
          article_title: 'Modern Distributed Systems Architecture',
          article_excerpt: 'Distributed architectures.',
          article_markdown: '# Modern Distributed Systems Architecture\n\n## Core Concepts\n\nContent.',
          topic: 'Modern Distributed Systems Architecture',
          completed_at: '2026-10-05T10:01:00Z',
          visibility: 'private',
          featured: false,
          article_assets: [],
          article_url: '/articles/e2e-confirm-1',
          is_owner: true,
          owner_requires_signin: true,
        }),
      }),
    )

    await page.goto('/runs/e2e-confirm-1')
    await expect(page.getByRole('heading', { name: 'Your request is still broad.' })).toBeVisible()
    await expect(page.getByRole('textbox')).toHaveCount(0)
    await page.getByRole('button', { name: 'Proceed' }).click()
    await page.waitForURL('**/articles/e2e-confirm-1', { timeout: 15_000 })

    // Blocked run shows safe_alternatives
    await page.route('http://localhost:8000/runs/e2e-blocked-1', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-blocked-1',
          user_id: null,
          original_input: 'blocked topic',
          topic: null,
          status: 'blocked',
          visibility: 'private',
          featured: false,
          pending_interaction: null,
          error_code: 'input_blocked',
          error_message: 'Blocked by content safety policy.',
          safe_alternatives: ['Defensive API Security Patterns'],
          created_at: '2026-10-05T10:00:00Z',
          updated_at: '2026-10-05T10:00:00Z',
          can_resume: false,
        }),
      }),
    )
    await page.goto('/runs/e2e-blocked-1')
    await expect(page.getByText('Blocked by content safety policy.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Defensive API Security Patterns' })).toBeVisible()

    // Gallery renders public article
    await page.goto('/gallery')
    await expect(page.getByText('Idempotent Queues in Production')).toBeVisible()
  })
})
