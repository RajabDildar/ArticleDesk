import type { RunStatus, RunStreamEvent } from '@/types/api'

export interface ProgressStage {
  id: string
  label: string
}

export const PROGRESS_STAGES: readonly ProgressStage[] = [
  { id: 'understanding', label: 'Understanding topic' },
  { id: 'researching', label: 'Researching' },
  { id: 'planning', label: 'Planning' },
  { id: 'writing', label: 'Writing' },
  { id: 'citations', label: 'Checking citations' },
  { id: 'editorial', label: 'Editorial review' },
  { id: 'validating', label: 'Validating article' },
  { id: 'images', label: 'Creating images' },
  { id: 'final_validation', label: 'Final validation' },
  { id: 'saving', label: 'Saving' },
  { id: 'complete', label: 'Complete' },
]

const STAGE_KEY_TO_INDEX: Record<string, number> = {
  run_queued: 0,
  intent_gateway: 0,
  intent_check: 0,
  clarification_required: 0,
  topic_confirmation_required: 0,
  topic_finalized: 0,
  router: 0,
  research: 1,
  orchestrator: 2,
  planning: 2,
  worker: 3,
  merge: 3,
  writing: 3,
  citation_verifier: 4,
  citation_verification: 4,
  editor: 5,
  revision: 5,
  mark_revision: 5,
  editorial_review: 5,
  article_validator: 6,
  repair: 6,
  article_validation: 6,
  image_planner: 7,
  image_generator: 7,
  image_planning: 7,
  image_generation: 7,
  validator: 8,
  final_validation: 8,
  save: 9,
  saving: 9,
  run_finished: 10,
}

export function resolveProgressIndex(
  events: readonly RunStreamEvent[],
  status: RunStatus,
  hasTopic: boolean,
): number {
  if (status === 'completed') {
    return PROGRESS_STAGES.length - 1
  }

  let maxIndex = hasTopic ? 1 : 0
  for (const event of events) {
    if (event.payload && 'previous_failure' in event.payload) {
      maxIndex = hasTopic ? 1 : 0
      continue
    }
    if (event.event_type === 'run_finished' && event.payload?.status === 'failed') {
      continue
    }
    const stageKey = (event.stage ?? '').toLowerCase()
    const eventKey = (event.event_type ?? '').toLowerCase()
    const candidate = STAGE_KEY_TO_INDEX[stageKey] ?? STAGE_KEY_TO_INDEX[eventKey]
    if (typeof candidate === 'number' && candidate > maxIndex) {
      maxIndex = candidate
    }
  }
  return maxIndex
}

export function isOwnerRun(run: unknown): run is import('@/types/api').RunResponse {
  return Boolean(run && typeof run === 'object' && 'original_input' in run)
}
