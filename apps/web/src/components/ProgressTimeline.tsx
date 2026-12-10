import { CheckCircle2, Circle, Loader2 } from 'lucide-react'

import { PROGRESS_STAGES } from '@/lib/progress'
import { cn } from '@/lib/utils'

export function ProgressTimeline({
  activeStageIndex,
  latestMessage,
  isCompleted,
}: {
  activeStageIndex: number
  latestMessage: string | null
  isCompleted: boolean
}) {
  return (
    <div className="rounded-xl border border-rule bg-surface p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-4">
        <div>
          <h2 className="font-serif text-lg font-semibold text-ink">Generation progress</h2>
          <p className="mt-0.5 text-sm text-ink-muted" aria-live="polite">
            {latestMessage || PROGRESS_STAGES[activeStageIndex]?.label || 'Preparing pipeline'}
          </p>
        </div>
        <span className="font-mono text-xs text-ink-subtle tabular-nums">
          Step {Math.min(activeStageIndex + 1, PROGRESS_STAGES.length)} of {PROGRESS_STAGES.length}
        </span>
      </div>

      <ol className="space-y-3" aria-label="Article generation stages">
        {PROGRESS_STAGES.map((stage, index) => {
          const isDone = isCompleted || index < activeStageIndex
          const isCurrent = !isCompleted && index === activeStageIndex
          return (
            <li
              key={stage.id}
              aria-current={isCurrent ? 'step' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
                isCurrent && 'bg-accent-soft/60 text-ink font-medium',
                isDone && 'text-ink-muted',
                !isDone && !isCurrent && 'text-ink-subtle',
              )}
            >
              {isDone ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-verified" aria-hidden="true" />
              ) : isCurrent ? (
                <Loader2
                  className="h-4 w-4 shrink-0 animate-spin text-accent motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-rule-strong" aria-hidden="true" />
              )}
              <span>{stage.label}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
