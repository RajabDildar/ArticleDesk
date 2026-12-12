import { ArrowRight, ArrowUp, BookOpen, CheckCircle2, FileSearch, Sparkles } from 'lucide-react'
import * as React from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { ArticleCard } from '@/components/ArticleCard'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useFeatureToggle } from '@/hooks/useFeatureToggle'
import { ApiError, galleryApi, runsApi } from '@/lib/api'
import { pickRandomTopics } from '@/lib/topics'
import type { GalleryItemResponse } from '@/types/api'

const MAX_INPUT_CHARS = 1000

const PIPELINE_STEPS = [
  {
    icon: FileSearch,
    title: 'Focused research',
    description: 'Evaluates topic clarity first, then gathers authoritative documentation and sources.',
  },
  {
    icon: BookOpen,
    title: 'Structured drafting',
    description: 'Plans cohesive sections, drafts prose and code blocks, and verifies inline citations.',
  },
  {
    icon: CheckCircle2,
    title: 'Editorial & visual checks',
    description: 'Reviews clarity, formats Markdown deterministically, and generates matching diagrams.',
  },
] as const

export function HomePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const composerRef = React.useRef<HTMLTextAreaElement | null>(null)

  const [input, setInput] = React.useState('')
  const [submitting, setSubmitting] = React.useState(false)
  const [submitError, setSubmitError] = React.useState<string | null>(null)
  const [suggestedTopics] = React.useState<string[]>(() => pickRandomTopics(4))

  const [featured, setFeatured] = React.useState<GalleryItemResponse[]>([])
  const [latest, setLatest] = React.useState<GalleryItemResponse[]>([])
  const [loadingArticles, setLoadingArticles] = React.useState(true)

  const handleHomeFeatureUpdated = React.useCallback(
    async (target: GalleryItemResponse, nextFeatured: boolean) => {
      setLatest((prev) =>
        prev.map((item) => (item.id === target.id ? { ...item, featured: nextFeatured } : item)),
      )
      setFeatured((prev) =>
        nextFeatured
          ? prev.some((item) => item.id === target.id)
            ? prev.map((item) => (item.id === target.id ? { ...item, featured: true } : item))
            : [{ ...target, featured: true }, ...prev].slice(0, 6)
          : prev.filter((item) => item.id !== target.id),
      )
      const refreshed = await galleryApi.featured().catch(() => null)
      if (refreshed) {
        setFeatured(refreshed.slice(0, 6))
      }
    },
    [],
  )

  const { canToggleFeatured, togglingId, featureError, toggleFeatured } =
    useFeatureToggle(handleHomeFeatureUpdated)

  React.useEffect(() => {
    let active = true
    async function loadPublicSections() {
      try {
        const [featuredItems, latestItems] = await Promise.all([
          galleryApi.featured().catch(() => []),
          galleryApi.list(1, 6).catch(() => []),
        ])
        if (!active) return
        setFeatured(featuredItems.slice(0, 6))
        setLatest(latestItems.slice(0, 6))
      } finally {
        if (active) setLoadingArticles(false)
      }
    }
    void loadPublicSections()
    return () => {
      active = false
    }
  }, [])

  React.useEffect(() => {
    if (!location.hash) return
    const id = location.hash.replace(/^#/, '')
    const target = document.getElementById(id)
    if (target) {
      target.scrollIntoView({ behavior: 'smooth' })
    }
  }, [location.hash])

  const submitTopic = async (topicText: string) => {
    const trimmed = topicText.trim()
    if (submitting) {
      return
    }
    if (!trimmed) {
      setSubmitError('Please describe the technical article topic you want to generate.')
      composerRef.current?.focus()
      return
    }
    if (trimmed.length > MAX_INPUT_CHARS) {
      setSubmitError(`Topic must be ${MAX_INPUT_CHARS} characters or fewer.`)
      return
    }

    setSubmitting(true)
    setSubmitError(null)
    try {
      const created = await runsApi.create(trimmed)
      navigate(`/runs/${created.id}`)
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message)
      } else {
        setSubmitError('Could not start article generation. Please try again.')
      }
      setSubmitting(false)
    }
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void submitTopic(input)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void submitTopic(input)
    }
  }

  const handleSuggestionClick = (topic: string) => {
    if (submitting) return
    setInput(topic)
    void submitTopic(topic)
  }

  return (
    <div className="pb-20">
      {/* Hero & Single Topic Composer */}
      <section className="mx-auto max-w-4xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-ink sm:text-5xl">
            Turn a technical idea into a researched article.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-ink-muted sm:text-lg">
            ArticleDesk researches, plans, writes, checks citations, reviews, and generates a
            complete technical publication from a single prompt.
          </p>
        </div>

        <form onSubmit={handleFormSubmit} className="mx-auto mt-9 max-w-2xl">
          <div className="rounded-2xl border border-rule-strong bg-surface p-3 shadow-[0_2px_12px_rgba(26,25,24,0.05)] transition-colors focus-within:border-accent">
            <label htmlFor="topic-composer" className="sr-only">
              Describe the technical article you want
            </label>
            <Textarea
              ref={composerRef}
              id="topic-composer"
              value={input}
              onChange={(e) => {
                setInput(e.target.value)
                if (submitError) setSubmitError(null)
              }}
              onKeyDown={handleKeyDown}
              placeholder="Describe the technical article you want (e.g., How PostgreSQL MVCC handles concurrent transactions)..."
              maxLength={MAX_INPUT_CHARS}
              disabled={submitting}
              rows={3}
              className="min-h-[88px] resize-none border-0 bg-transparent px-2 py-1.5 text-base shadow-none focus-visible:outline-none"
            />
            <div className="mt-2 flex items-center justify-between gap-3 border-t border-rule/70 px-1 pt-2.5">
              <span className="font-mono text-xs text-ink-subtle tabular-nums">
                {input.length}/{MAX_INPUT_CHARS}
              </span>
              <Button
                type="submit"
                variant="accent"
                size="sm"
                disabled={submitting}
                aria-label="Generate article"
                className="gap-1.5 rounded-xl px-4"
              >
                <span>{submitting ? 'Starting...' : 'Generate'}</span>
                <ArrowUp className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {submitError && (
            <Alert variant="danger" className="mt-4 text-left">
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          )}
        </form>

        {/* Try these topic chips */}
        <div className="mx-auto mt-6 max-w-2xl">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-subtle">
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              Try:
            </span>
            {suggestedTopics.map((topic) => (
              <button
                key={topic}
                type="button"
                disabled={submitting}
                onClick={() => handleSuggestionClick(topic)}
                className="cursor-pointer rounded-full border border-rule bg-ledger/80 px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-rule-strong hover:bg-ledger-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {topic}
              </button>
            ))}
          </div>
        </div>

        {/* Concise Pipeline Explanation */}
        <div className="mx-auto mt-14 grid max-w-3xl divide-y divide-rule border-y border-rule sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {PIPELINE_STEPS.map((step) => {
            const Icon = step.icon
            return (
              <div key={step.title} className="px-0 py-5 sm:px-6 sm:first:pl-0 sm:last:pr-0">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
                  <h2 className="font-serif text-base font-semibold text-ink">{step.title}</h2>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-ink-muted">{step.description}</p>
              </div>
            )
          })}
        </div>
      </section>

      {/* Featured Articles */}
      <section
        id="featured"
        aria-labelledby="featured-heading"
        className="mx-auto max-w-6xl border-t border-rule px-4 py-14 sm:px-6 lg:px-8"
      >
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <h2 id="featured-heading" className="font-serif text-2xl font-semibold text-ink sm:text-3xl">
              Featured articles
            </h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              Curated technical deep dives published from the ArticleDesk community.
            </p>
          </div>
          <Link
            to="/gallery"
            className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-ink-muted hover:text-accent transition-colors"
          >
            <span>Browse gallery</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {featureError && (
          <Alert variant="danger" className="mb-6">
            <AlertDescription>{featureError}</AlertDescription>
          </Alert>
        )}

        {loadingArticles ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <Skeleton key={idx} className="h-52 rounded-xl" />
            ))}
          </div>
        ) : featured.length > 0 ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                canToggleFeatured={canToggleFeatured}
                togglingFeatured={togglingId === article.id}
                onToggleFeatured={(target) => void toggleFeatured(target)}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-rule bg-ledger/45 p-8 text-center text-sm text-ink-muted">
            No featured articles have been curated yet. Check the latest public articles below or
            generate the first one above.
          </div>
        )}
      </section>

      {/* Latest Public Articles */}
      <section
        id="latest"
        aria-labelledby="latest-heading"
        className="mx-auto max-w-6xl border-t border-rule px-4 py-14 sm:px-6 lg:px-8"
      >
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <h2 id="latest-heading" className="font-serif text-2xl font-semibold text-ink sm:text-3xl">
              Latest articles
            </h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              Recently completed and publicly shared technical monographs.
            </p>
          </div>
          <Link
            to="/gallery"
            className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-ink-muted hover:text-accent transition-colors"
          >
            <span>View all</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {loadingArticles ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <Skeleton key={idx} className="h-52 rounded-xl" />
            ))}
          </div>
        ) : latest.length > 0 ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {latest.map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                canToggleFeatured={canToggleFeatured}
                togglingFeatured={togglingId === article.id}
                onToggleFeatured={(target) => void toggleFeatured(target)}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-rule bg-ledger/45 p-8 text-center text-sm text-ink-muted">
            No public articles published yet. Generate an article above and publish it to share
            with readers.
          </div>
        )}
      </section>
    </div>
  )
}
