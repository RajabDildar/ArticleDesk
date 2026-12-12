export type RunStatus =
  | 'queued'
  | 'running'
  | 'awaiting_input'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'blocked'
  | 'invalid'
  | 'cancelled'
  | 'expired'

export type RunVisibility = 'private' | 'public'

export interface UserResponse {
  id: string
  email: string
  display_name: string | null
  avatar_url: string | null
  is_admin: boolean
  created_at: string
}

export interface ClarificationInteraction {
  type: 'clarification_required' | 'needs_clarification'
  question: string
  options: string[]
  allow_custom_input?: boolean
}

export interface ConfirmationInteraction {
  type: 'topic_confirmation_required' | 'proposed_topic_confirmation'
  proposed_topic: string
  message?: string
  actions?: string[]
}

export type PendingInteraction = ClarificationInteraction | ConfirmationInteraction

export interface RunResponse {
  id: string
  user_id: string | null
  original_input: string
  topic: string | null
  status: RunStatus
  mode: string | null
  visibility: RunVisibility
  featured: boolean
  pending_interaction: PendingInteraction | null
  created_at: string
  updated_at: string
  generation_started_at: string | null
  completed_at: string | null
  expires_at: string | null
  resume_after: string | null
  diagnostics_summary: Record<string, unknown> | null
  article_markdown: string | null
  article_assets: Array<Record<string, unknown>> | null
  article_title: string | null
  article_excerpt: string | null
  error_code: string | null
  error_message: string | null
  can_resume: boolean
  safe_alternatives: string[] | null
  run_url: string | null
}

export interface PublicRunResponse {
  id: string
  status: RunStatus
  topic: string | null
  article_title: string | null
  article_excerpt: string | null
  article_url: string | null
  visibility: RunVisibility
  completed_at: string | null
}

export interface RunListItemResponse {
  id: string
  original_input: string
  topic: string | null
  status: RunStatus
  visibility: RunVisibility
  featured: boolean
  created_at: string
  completed_at: string | null
  resume_after: string | null
  can_resume: boolean
  article_title: string | null
  run_url: string | null
}

export interface ArticleResponse {
  id: string
  article_title: string | null
  article_excerpt: string | null
  article_markdown: string | null
  topic: string | null
  completed_at: string | null
  visibility: RunVisibility
  featured: boolean
  article_assets: Array<Record<string, unknown>> | null
  article_url: string | null
  is_owner: boolean
  owner_requires_signin: boolean
}

export interface GalleryItemResponse {
  id: string
  article_title: string | null
  article_excerpt: string | null
  topic: string | null
  featured: boolean
  completed_at: string | null
  article_url: string | null
}

export interface RunStreamEvent {
  sequence: number
  event_type: string
  stage: string | null
  message: string | null
  payload: Record<string, unknown> | null
  created_at: string | null
}

export interface ApiErrorEnvelope {
  error: {
    code: string
    message: string
    run_id: string | null
  }
}
