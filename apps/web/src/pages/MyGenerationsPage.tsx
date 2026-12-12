import { ArrowUpRight, Globe, Lock, RefreshCw } from 'lucide-react'
import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/context/auth-context'
import { ApiError, runsApi } from '@/lib/api'
import { formatPublicationDate } from '@/lib/date'
import type { RunListItemResponse } from '@/types/api'

function statusBadgeVariant(status: RunListItemResponse['status']) {
  if (status === 'completed') return 'verified' as const
  if (status === 'failed' || status === 'blocked') return 'danger' as const
  if (status === 'paused' || status === 'awaiting_input') return 'amber' as const
  return 'default' as const
}

export function MyGenerationsPage() {
  const { user, loading: authLoading, openSignInModal } = useAuth()
  const navigate = useNavigate()

  const [runs, setRuns] = React.useState<RunListItemResponse[]>([])
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [nowMs, setNowMs] = React.useState(() => Date.now())

  React.useEffect(() => {
    if (authLoading || !user) {
      return
    }
    let active = true
    void (async () => {
      setLoading(true)
      setError(null)
      try {
        const data = await runsApi.list()
        if (!active) return
        setRuns(data)
        setNowMs(Date.now())
      } catch (err) {
        if (!active) return
        setError(err instanceof ApiError ? err.message : 'Unable to load your generations.')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [authLoading, user])

  const handleToggleVisibility = async (run: RunListItemResponse) => {
    if (busyId) return
    const nextVis = run.visibility === 'public' ? 'private' : 'public'
    setBusyId(run.id)
    setError(null)
    try {
      const updated = await runsApi.updateVisibility(run.id, nextVis)
      setRuns((prev) =>
        prev.map((item) =>
          item.id === run.id
            ? { ...item, visibility: updated.visibility, featured: updated.featured }
            : item,
        ),
      )
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update visibility.')
    } finally {
      setBusyId(null)
    }
  }

  const handleRetry = async (run: RunListItemResponse) => {
    if (busyId) return
    setBusyId(run.id)
    setError(null)
    try {
      await runsApi.resume(run.id)
      navigate(`/runs/${run.id}`)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to resume run.')
      setBusyId(null)
    }
  }

  if (authLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="mt-6 h-40 w-full rounded-xl" />
      </div>
    )
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle>Sign in to view your generations</CardTitle>
            <CardDescription>
              Your generation history, private drafts, and publication controls are linked to your
              Google account.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button type="button" variant="accent" onClick={() => openSignInModal()}>
              Continue with Google
            </Button>
            <Button asChild variant="outline">
              <Link to="/">Back to homepage</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-6">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-ink sm:text-4xl">
            My Generations
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Track active runs, revisit completed drafts, and manage public visibility.
          </p>
        </div>
        <Button asChild variant="accent" size="sm">
          <Link to="/">New article</Link>
        </Button>
      </div>

      {error && (
        <Alert variant="danger" className="mb-6">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((idx) => (
            <Skeleton key={idx} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : runs.length === 0 ? (
        <div className="rounded-xl border border-rule bg-ledger/45 p-10 text-center">
          <p className="text-sm text-ink-muted">You haven&apos;t generated any articles yet.</p>
          <Button asChild variant="accent" size="sm" className="mt-4">
            <Link to="/">Create your first article</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {runs.map((run) => {
            const label = run.article_title || run.topic || run.original_input
            const isCompleted = run.status === 'completed'
            const backoffActive = Boolean(
              run.status === 'paused' &&
                run.resume_after &&
                new Date(run.resume_after).getTime() > nowMs,
            )
            const targetHref = isCompleted ? `/articles/${run.id}` : `/runs/${run.id}`

            return (
              <div
                key={run.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-rule bg-surface p-5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={statusBadgeVariant(run.status)}>
                      {run.status.replace('_', ' ')}
                    </Badge>
                    <Badge variant="outline">
                      {run.visibility === 'public' ? (
                        <>
                          <Globe className="h-3 w-3" />
                          Public
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" />
                          Private
                        </>
                      )}
                    </Badge>
                    <span className="text-xs text-ink-subtle">
                      Created {formatPublicationDate(run.created_at)}
                    </span>
                  </div>

                  <h2 className="mt-2 font-serif text-lg font-semibold text-ink truncate">
                    <Link to={targetHref} className="hover:text-accent transition-colors">
                      {label}
                    </Link>
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {isCompleted && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyId === run.id}
                      onClick={() => void handleToggleVisibility(run)}
                    >
                      {run.visibility === 'public' ? 'Unpublish' : 'Publish'}
                    </Button>
                  )}

                  {run.can_resume && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busyId === run.id || backoffActive}
                      onClick={() => void handleRetry(run)}
                      className="gap-1.5"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>{backoffActive ? 'Cooldown...' : 'Retry'}</span>
                    </Button>
                  )}

                  <Button asChild variant="default" size="sm" className="gap-1">
                    <Link to={targetHref}>
                      <span>{isCompleted ? 'Open article' : 'Open run'}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
