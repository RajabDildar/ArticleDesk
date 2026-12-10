import {
  AlertCircle,
  Ban,
  Check,
  Clock,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react'
import * as React from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { ProgressTimeline } from '@/components/ProgressTimeline'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError, apiUrl, runsApi, type HumanInputAction } from '@/lib/api'
import { isOwnerRun, resolveProgressIndex } from '@/lib/progress'
import type {
  ClarificationInteraction,
  ConfirmationInteraction,
  RunResponse,
  RunStreamEvent,
} from '@/types/api'

function isClarification(
  interaction: RunResponse['pending_interaction'],
): interaction is ClarificationInteraction {
  return Boolean(
    interaction &&
      (interaction.type === 'clarification_required' ||
        interaction.type === 'needs_clarification'),
  )
}

function isConfirmation(
  interaction: RunResponse['pending_interaction'],
): interaction is ConfirmationInteraction {
  return Boolean(
    interaction &&
      (interaction.type === 'topic_confirmation_required' ||
        interaction.type === 'proposed_topic_confirmation'),
  )
}

function formatResumeTime(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(date)
}

export function RunPage() {
  const { runId } = useParams<{ runId: string }>()
  const navigate = useNavigate()

  const [run, setRun] = React.useState<RunResponse | null>(null)
  const [events, setEvents] = React.useState<RunStreamEvent[]>([])
  const [loading, setLoading] = React.useState(true)
  const [notFound, setNotFound] = React.useState(false)
  const [actionBusy, setActionBusy] = React.useState(false)
  const [actionError, setActionError] = React.useState<string | null>(null)
  const [customFocus, setCustomFocus] = React.useState('')
  const [nowMs, setNowMs] = React.useState(() => Date.now())

  const loadRun = React.useCallback(async () => {
    if (!runId) {
      setNotFound(true)
      setLoading(false)
      return
    }
    try {
      const data = await runsApi.get(runId)
      if (!isOwnerRun(data)) {
        if (data.status === 'completed') {
          navigate(`/articles/${data.id}`, { replace: true })
          return
        }
        setNotFound(true)
        setLoading(false)
        return
      }
      if (data.status === 'completed') {
        navigate(`/articles/${data.id}`, { replace: true })
        return
      }
      setRun(data)
      setNotFound(false)
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true)
      } else {
        setActionError(err instanceof Error ? err.message : 'Unable to load run status.')
      }
    } finally {
      setLoading(false)
    }
  }, [runId, navigate])

  React.useEffect(() => {
    if (!runId) {
      return
    }
    let active = true
    runsApi
      .get(runId)
      .then((data) => {
        if (!active) return
        if (!isOwnerRun(data)) {
          if (data.status === 'completed') {
            navigate(`/articles/${data.id}`, { replace: true })
            return
          }
          setNotFound(true)
          return
        }
        if (data.status === 'completed') {
          navigate(`/articles/${data.id}`, { replace: true })
          return
        }
        setRun(data)
        setNotFound(false)
      })
      .catch((err) => {
        if (!active) return
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true)
        } else {
          setActionError(err instanceof Error ? err.message : 'Unable to load run status.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [runId, navigate])

  // Keep clock current while paused with resume_after
  React.useEffect(() => {
    if (run?.status !== 'paused' || !run.resume_after) {
      return
    }
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [run?.status, run?.resume_after])

  // Subscribe to SSE progress while run is active or queued
  const activeStatus = run?.status
  const shouldStream =
    activeStatus === 'queued' ||
    activeStatus === 'running' ||
    activeStatus === 'awaiting_input'

  React.useEffect(() => {
    if (!runId || !shouldStream || typeof EventSource === 'undefined') {
      return
    }

    const source = new EventSource(apiUrl(`/runs/${runId}/events`), {
      withCredentials: true,
    })

    const handleStreamEvent = (raw: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(raw.data) as RunStreamEvent
        setEvents((prev) => {
          if (prev.some((item) => item.sequence === parsed.sequence)) {
            return prev
          }
          return [...prev, parsed].sort((a, b) => a.sequence - b.sequence)
        })

        if (
          parsed.event_type === 'clarification_required' ||
          parsed.event_type === 'topic_confirmation_required' ||
          parsed.event_type === 'topic_finalized' ||
          parsed.event_type === 'run_paused' ||
          parsed.event_type === 'run_failed' ||
          parsed.event_type === 'run_finished'
        ) {
          void loadRun()
        }
      } catch {
        // Ignore malformed SSE payloads safely.
      }
    }

    const eventNames = [
      'run_queued',
      'intent_check',
      'clarification_required',
      'topic_confirmation_required',
      'topic_finalized',
      'node_started',
      'node_succeeded',
      'node_failed',
      'research',
      'planning',
      'writing',
      'citation_verification',
      'editorial_review',
      'revision',
      'article_validation',
      'image_planning',
      'image_generation',
      'final_validation',
      'saving',
      'run_paused',
      'run_failed',
      'run_finished',
    ]

    for (const name of eventNames) {
      source.addEventListener(name, handleStreamEvent as EventListener)
    }
    source.onmessage = handleStreamEvent

    return () => {
      source.close()
    }
  }, [runId, shouldStream, loadRun])

  // Fallback periodic sync during queued/running so state transitions never miss a beat
  React.useEffect(() => {
    if (!runId || (activeStatus !== 'queued' && activeStatus !== 'running')) {
      return
    }
    const interval = window.setInterval(() => {
      void loadRun()
    }, 2500)
    return () => window.clearInterval(interval)
  }, [runId, activeStatus, loadRun])

  const submitHumanResponse = async (action: HumanInputAction, value?: string) => {
    if (!runId || actionBusy) return
    setActionBusy(true)
    setActionError(null)
    try {
      const updated = await runsApi.submitInput(runId, action, value)
      setRun(updated)
      setCustomFocus('')
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Unable to submit response. Please retry.',
      )
    } finally {
      setActionBusy(false)
    }
  }

  const handleResume = async () => {
    if (!runId || actionBusy) return
    setActionBusy(true)
    setActionError(null)
    try {
      const updated = await runsApi.resume(runId)
      setRun(updated)
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to resume run.')
    } finally {
      setActionBusy(false)
    }
  }

  const handleAlternativeStart = async (alternativeTopic: string) => {
    if (actionBusy) return
    setActionBusy(true)
    setActionError(null)
    try {
      const created = await runsApi.create(alternativeTopic)
      navigate(`/runs/${created.id}`)
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to start new topic.')
      setActionBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="mt-4 h-12 w-3/4" />
        <Skeleton className="mt-8 h-72 w-full rounded-xl" />
      </div>
    )
  }

  if (notFound || !run) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6">
        <h1 className="font-serif text-3xl font-semibold text-ink">Run not found</h1>
        <p className="mt-3 text-sm text-ink-muted">
          This generation run does not exist, has expired, or is private to another session.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button asChild variant="accent">
            <Link to="/">Start a new article</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/gallery">Browse gallery</Link>
          </Button>
        </div>
      </div>
    )
  }

  const activeStageIndex = resolveProgressIndex(events, run.status, Boolean(run.topic))
  const rawLatestMessage =
    events.length > 0 ? events[events.length - 1]?.message ?? null : null
  const latestEventMessage =
    rawLatestMessage && !rawLatestMessage.includes('Interrupt(') ? rawLatestMessage : null

  const resumeAfterMs = run.resume_after ? new Date(run.resume_after).getTime() : null
  const isBackoffWaiting = Boolean(resumeAfterMs && nowMs < resumeAfterMs)
  const formattedResumeTime = formatResumeTime(run.resume_after)

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-[11px]">
              Run {run.id.slice(0, 8)}
            </Badge>
            <Badge
              variant={
                run.status === 'failed' || run.status === 'blocked'
                  ? 'danger'
                  : run.status === 'paused' || run.status === 'awaiting_input'
                    ? 'amber'
                    : 'default'
              }
            >
              {run.status.replace('_', ' ')}
            </Badge>
          </div>
          <h1 className="mt-3 font-serif text-2xl font-semibold text-ink sm:text-3xl">
            {run.topic || run.original_input}
          </h1>
          {run.topic && run.topic !== run.original_input && (
            <p className="mt-1.5 text-sm text-ink-muted">
              Finalized topic from your request: &ldquo;{run.original_input}&rdquo;
            </p>
          )}
        </div>
      </div>

      {actionError && (
        <Alert variant="danger" className="mb-6">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      {/* QUEUED or RUNNING: No composer or chat input after topic finalization */}
      {(run.status === 'queued' || run.status === 'running') && (
        <div className="space-y-6">
          {run.status === 'queued' && (
            <Alert>
              <Clock className="h-4 w-4" />
              <AlertTitle>Preparing pipeline</AlertTitle>
              <AlertDescription>
                Your request is queued and will begin processing momentarily.
              </AlertDescription>
            </Alert>
          )}
          <ProgressTimeline
            activeStageIndex={activeStageIndex}
            latestMessage={latestEventMessage}
            isCompleted={false}
          />
        </div>
      )}

      {/* AWAITING INPUT: Clarification Card */}
      {run.status === 'awaiting_input' && isClarification(run.pending_interaction) && (
        <Card>
          <CardHeader>
            <CardTitle>{run.pending_interaction.question}</CardTitle>
            <CardDescription>
              Choose one focus below or describe a specific technical angle so we can lock the
              article scope.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-col gap-2.5">
              {run.pending_interaction.options.map((option) => (
                <Button
                  key={option}
                  type="button"
                  variant="outline"
                  disabled={actionBusy}
                  onClick={() => void submitHumanResponse('select_option', option)}
                  className="h-auto justify-start whitespace-normal px-4 py-3 text-left font-normal"
                >
                  {option}
                </Button>
              ))}
            </div>

            {run.pending_interaction.allow_custom_input !== false && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (customFocus.trim()) {
                    void submitHumanResponse('custom_input', customFocus.trim())
                  }
                }}
                className="space-y-3 border-t border-rule pt-5"
              >
                <label
                  htmlFor="custom-clarification-input"
                  className="block text-sm font-medium text-ink"
                >
                  Or describe a different focus:
                </label>
                <Input
                  id="custom-clarification-input"
                  value={customFocus}
                  onChange={(e) => setCustomFocus(e.target.value)}
                  placeholder="Enter a specific technical focus..."
                  maxLength={1000}
                  disabled={actionBusy}
                />
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button
                    type="submit"
                    variant="accent"
                    disabled={actionBusy || customFocus.trim().length === 0}
                  >
                    Continue
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={actionBusy}
                    onClick={() => void submitHumanResponse('cancel')}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      {/* AWAITING INPUT: Topic Confirmation Card (Only Proceed / Cancel, zero free-form input) */}
      {run.status === 'awaiting_input' && isConfirmation(run.pending_interaction) && (
        <Card>
          <CardHeader>
            <CardTitle>Your request is still broad.</CardTitle>
            <CardDescription>
              {run.pending_interaction.message ||
                'Confirm whether you would like ArticleDesk to generate this focused article.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-xl border border-rule bg-ledger p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle">
                Proposed article topic
              </p>
              <p className="mt-1.5 font-serif text-lg font-medium text-ink">
                &ldquo;{run.pending_interaction.proposed_topic}&rdquo;
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="accent"
                disabled={actionBusy}
                onClick={() => void submitHumanResponse('proceed')}
                className="gap-1.5"
              >
                <Check className="h-4 w-4" />
                <span>Proceed</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={actionBusy}
                onClick={() => void submitHumanResponse('cancel')}
              >
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* PAUSED */}
      {run.status === 'paused' && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-amber">
              <Clock className="h-5 w-5" />
              <CardTitle>Generation temporarily paused</CardTitle>
            </div>
            <CardDescription>
              {run.error_message ||
                'A provider rate limit was reached. Your progress is safely checkpointed.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {formattedResumeTime && (
              <p className="text-sm text-ink-muted">
                {isBackoffWaiting
                  ? `Retry available after ${formattedResumeTime}.`
                  : `Cooldown ended (${formattedResumeTime}). Ready to resume.`}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {run.can_resume && (
                <Button
                  type="button"
                  variant="accent"
                  disabled={actionBusy || isBackoffWaiting}
                  onClick={() => void handleResume()}
                  className="gap-1.5"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>{isBackoffWaiting ? 'Waiting for cooldown...' : 'Retry generation'}</span>
                </Button>
              )}
              <Button asChild variant="outline">
                <Link to="/">Start another topic</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* FAILED */}
      {run.status === 'failed' && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-danger">
              <AlertCircle className="h-5 w-5" />
              <CardTitle>Generation could not complete</CardTitle>
            </div>
            <CardDescription>
              {run.error_message || 'An unexpected error interrupted this generation run.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="font-mono text-xs text-ink-subtle">Run ID: {run.id}</p>
            <div className="flex flex-wrap items-center gap-3">
              {run.can_resume && (
                <Button
                  type="button"
                  variant="accent"
                  disabled={actionBusy}
                  onClick={() => void handleResume()}
                  className="gap-1.5"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Retry</span>
                </Button>
              )}
              <Button asChild variant="outline">
                <Link to="/">Start another topic</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* BLOCKED */}
      {run.status === 'blocked' && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-danger">
              <ShieldAlert className="h-5 w-5" />
              <CardTitle>Request cannot be generated</CardTitle>
            </div>
            <CardDescription>
              {run.error_message ||
                'This request conflicts with content safety policies for technical publishing.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {run.safe_alternatives && run.safe_alternatives.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-sm font-medium text-ink">Safe technical alternatives:</p>
                <div className="flex flex-wrap gap-2">
                  {run.safe_alternatives.map((alt) => (
                    <Button
                      key={alt}
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={actionBusy}
                      onClick={() => void handleAlternativeStart(alt)}
                      className="h-auto whitespace-normal py-1.5 text-left"
                    >
                      {alt}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <Button asChild variant="outline">
              <Link to="/">Start another topic</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* INVALID / CANCELLED / EXPIRED */}
      {(run.status === 'invalid' || run.status === 'cancelled' || run.status === 'expired') && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-ink-muted">
              {run.status === 'cancelled' ? (
                <XCircle className="h-5 w-5" />
              ) : (
                <Ban className="h-5 w-5" />
              )}
              <CardTitle>
                {run.status === 'invalid'
                  ? 'Topic needs a clearer technical request'
                  : run.status === 'cancelled'
                    ? 'Generation cancelled'
                    : 'Anonymous run expired'}
              </CardTitle>
            </div>
            <CardDescription>
              {run.error_message ||
                (run.status === 'cancelled'
                  ? 'This run was cancelled before article generation began.'
                  : run.status === 'expired'
                    ? 'This temporary anonymous run has passed its retention window.'
                    : 'Please provide a specific technical topic on the homepage.')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="accent">
              <Link to="/">Return to homepage</Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
