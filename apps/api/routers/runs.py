"""Runs router implementing run creation, retrieval, ownership filtering, visibility updates, HITL input, resume, and SSE."""

import asyncio
import json
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from apps.api.config import get_settings
from apps.api.db.models import Run, RunEvent, RunStatus, User
from apps.api.dependencies import (
    get_anonymous_id,
    get_current_admin,
    get_current_user_optional,
    get_db,
    verify_csrf,
)
from apps.api.inngest import send_inngest_event
from apps.api.schemas.errors import error_response
from apps.api.schemas.runs import (
    HumanInputRequest,
    PublicRunResponse,
    RunCreateRequest,
    RunFeatureUpdateRequest,
    RunListItemResponse,
    RunResponse,
    RunVisibilityUpdateRequest,
)
from apps.api.services.diagnostics_sink import WorkerSessionLocal
from apps.api.services.quota_service import (
    QuotaExceededError,
    check_and_increment_abuse_limit,
    check_pre_generation_quota,
    hash_identifier,
)
from apps.api.services.run_service import (
    RunInvariantError,
    RunNotFoundError,
    authorize_run_access,
    create_run,
    list_runs,
    update_run_featured,
    update_run_visibility,
)
from blog_agent.schemas.interaction_types import InteractionType

router = APIRouter(prefix="/runs", tags=["runs"])
settings = get_settings()


DEFAULT_SAFE_ALTERNATIVES: tuple[str, ...] = (
    "Defensive API Security and Rate Limiting Patterns",
    "Threat Modeling Cloud Authentication Flows",
    "Zero-Trust Architecture for Modern Microservices",
)


def get_client_ip(request: Request) -> str | None:
    """Extracts the caller IP address, honoring forwarded proxy headers when enabled."""
    current_settings = get_settings()
    if current_settings.TRUST_PROXY_HEADERS:
        forwarded_for = request.headers.get("x-forwarded-for")
        if forwarded_for:
            first_ip = forwarded_for.split(",")[0].strip()
            if first_ip:
                return first_ip
        real_ip = request.headers.get("x-real-ip")
        if real_ip and real_ip.strip():
            return real_ip.strip()
    return request.client.host if request.client else None


def _is_run_resumable(run: Run) -> bool:
    """Returns True when the backend permits manual retry/resume for this run."""
    if run.status == RunStatus.PAUSED.value:
        return True
    if run.status == RunStatus.FAILED.value:
        return run.error_code not in ("send_failure", "quota_exceeded")
    return False


def _safe_alternatives_for_run(run: Run) -> list[str] | None:
    """Returns safe technical topic alternatives when a run was blocked by policy."""
    if run.status == RunStatus.BLOCKED.value:
        return list(DEFAULT_SAFE_ALTERNATIVES)
    return None


def _format_run_response(run: Run) -> RunResponse:
    res = RunResponse.model_validate(run)
    res.can_resume = _is_run_resumable(run)
    res.safe_alternatives = _safe_alternatives_for_run(run)
    res.run_url = f"/runs/{run.id}"
    return res


def _format_public_run_response(run: Run) -> PublicRunResponse:
    res = PublicRunResponse.model_validate(run)
    res.article_url = f"/articles/{run.id}"
    return res


def _format_list_item(run: Run) -> RunListItemResponse:
    item = RunListItemResponse.model_validate(run)
    item.can_resume = _is_run_resumable(run)
    item.run_url = f"/runs/{run.id}"
    return item


@router.post("", response_model=RunResponse, status_code=status.HTTP_202_ACCEPTED)
def create_new_run(
    payload: RunCreateRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
    _csrf: None = Depends(verify_csrf),
):
    """
    Submits a new technical article request.
    Creates a durable queued run in PostgreSQL and dispatches a ArticleDesk/run.start Inngest event without running generation in-process.
    """
    user_id = current_user.id if current_user else None
    anon_id = None if user_id else get_anonymous_id(request, response)
    client_ip = get_client_ip(request)

    # Abuse rate limit check (IP requests per hour)
    try:
        check_and_increment_abuse_limit(client_ip, db=db)
    except QuotaExceededError as e:
        raise error_response(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code="abuse_limit_exceeded",
            message=str(e),
        )

    # Pre-generation quota check
    try:
        check_pre_generation_quota(
            db,
            user_id=user_id,
            anonymous_session_id=anon_id,
            client_ip=client_ip,
        )
    except QuotaExceededError as e:
        raise error_response(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code="quota_exceeded",
            message=str(e),
        )

    client_ip_hash = hash_identifier(client_ip) if client_ip else None
    try:
        run = create_run(
            db,
            original_input=payload.input,
            user_id=user_id,
            anonymous_session_id=anon_id,
            client_ip_hash=client_ip_hash,
        )
    except RunInvariantError as e:
        raise error_response(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="invalid_input",
            message=str(e),
        )

    # Record initial event in run_events
    initial_event = RunEvent(
        run_id=run.id,
        sequence=1,
        event_type="run_queued",
        stage=None,
        message="Run queued for background generation",
        payload=None,
    )
    db.add(initial_event)
    db.commit()

    # Dispatch Inngest event with fail-safe handling (Task 7)
    try:
        send_inngest_event("ArticleDesk/run.start", {"run_id": run.id})
    except Exception as e:  # noqa: BLE001 - Any dispatch failure must persist a failed run.
        run.status = RunStatus.FAILED.value
        run.error_code = "send_failure"
        run.error_message = f"Failed to dispatch background job: {e}"
        db.commit()
        raise error_response(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="service_unavailable",
            message=f"Failed to queue run for background generation: {e}",
            run_id=run.id,
        )

    return _format_run_response(run)


@router.get("", response_model=list[RunListItemResponse])
def get_user_runs(
    request: Request,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    """Lists runs owned by the active user or anonymous session."""
    user_id = current_user.id if current_user else None
    anon_id = (
        request.cookies.get(settings.ANONYMOUS_COOKIE_NAME) if not user_id else None
    )

    runs = list_runs(
        db, user_id=user_id, anonymous_session_id=anon_id, limit=limit, offset=offset
    )
    return [_format_list_item(r) for r in runs]


@router.get("/{run_id}", response_model=RunResponse | PublicRunResponse)
def get_run(
    run_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    """Fetches a run by ID if the caller is authorized."""
    user_id = current_user.id if current_user else None
    anon_id = (
        request.cookies.get(settings.ANONYMOUS_COOKIE_NAME) if not user_id else None
    )

    run = db.scalar(select(Run).where(Run.id == run_id))
    if not run:
        raise error_response(
            status_code=status.HTTP_404_NOT_FOUND,
            code="run_not_found",
            message=f"Run '{run_id}' not found",
            run_id=run_id,
        )

    access = authorize_run_access(
        run,
        user_id=user_id,
        anonymous_session_id=anon_id,
    )
    if access == "owner":
        return _format_run_response(run)
    elif access == "public":
        return _format_public_run_response(run)
    else:
        raise error_response(
            status_code=status.HTTP_404_NOT_FOUND,
            code="run_not_found",
            message=f"Run '{run_id}' not found",
            run_id=run_id,
        )


@router.patch("/{run_id}/visibility", response_model=RunResponse)
def change_run_visibility(
    run_id: str,
    payload: RunVisibilityUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
    _csrf: None = Depends(verify_csrf),
):
    """Updates visibility of a run. Only completed runs can be made public."""
    user_id = current_user.id if current_user else None
    anon_id = (
        request.cookies.get(settings.ANONYMOUS_COOKIE_NAME) if not user_id else None
    )

    try:
        run = update_run_visibility(
            db,
            run_id=run_id,
            visibility=payload.visibility,
            user_id=user_id,
            anonymous_session_id=anon_id,
        )
    except RunNotFoundError:
        raise error_response(
            status_code=status.HTTP_404_NOT_FOUND,
            code="run_not_found",
            message=f"Run '{run_id}' not found",
            run_id=run_id,
        )
    except PermissionError as e:
        raise error_response(
            status_code=status.HTTP_403_FORBIDDEN,
            code="forbidden",
            message=str(e),
            run_id=run_id,
        )
    except RunInvariantError as e:
        raise error_response(
            status_code=status.HTTP_409_CONFLICT,
            code="invalid_state_transition",
            message=str(e),
            run_id=run_id,
        )

    return _format_run_response(run)


@router.patch("/{run_id}/feature", response_model=RunResponse)
def feature_run(
    run_id: str,
    payload: RunFeatureUpdateRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
    _csrf: None = Depends(verify_csrf),
):
    """Admin-only endpoint to feature a public completed article."""
    try:
        run = update_run_featured(
            db,
            run_id=run_id,
            featured=payload.featured,
            is_admin=admin.is_admin,
        )
    except RunNotFoundError:
        raise error_response(
            status_code=status.HTTP_404_NOT_FOUND,
            code="run_not_found",
            message=f"Run '{run_id}' not found",
            run_id=run_id,
        )
    except PermissionError as e:
        raise error_response(
            status_code=status.HTTP_403_FORBIDDEN,
            code="forbidden",
            message=str(e),
            run_id=run_id,
        )
    except RunInvariantError as e:
        raise error_response(
            status_code=status.HTTP_409_CONFLICT,
            code="invalid_state_transition",
            message=str(e),
            run_id=run_id,
        )

    return _format_run_response(run)


# --- Phase 4 Operational Endpoints ---


@router.post(
    "/{run_id}/input", response_model=RunResponse, status_code=status.HTTP_202_ACCEPTED
)
def submit_human_input(
    run_id: str,
    payload: HumanInputRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
    _csrf: None = Depends(verify_csrf),
):
    """
    Submits user response to clarification or confirmation interrupt.
    Atomically clears interaction to prevent duplicate resume and dispatches a ArticleDesk/run.resume Inngest event.
    """
    user_id = current_user.id if current_user else None
    anon_id = (
        request.cookies.get(settings.ANONYMOUS_COOKIE_NAME) if not user_id else None
    )
    client_ip = get_client_ip(request)

    try:
        check_and_increment_abuse_limit(client_ip, db=db)
    except QuotaExceededError as e:
        raise error_response(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code="abuse_limit_exceeded",
            message=str(e),
        )

    run = db.scalar(select(Run).where(Run.id == run_id).with_for_update())
    if not run:
        raise error_response(
            status_code=status.HTTP_404_NOT_FOUND,
            code="run_not_found",
            message=f"Run '{run_id}' not found",
            run_id=run_id,
        )

    # Caller authorization: hide existence from non-owners (404)
    if (
        authorize_run_access(run, user_id=user_id, anonymous_session_id=anon_id)
        != "owner"
    ):
        raise error_response(
            status_code=status.HTTP_404_NOT_FOUND,
            code="run_not_found",
            message=f"Run '{run_id}' not found",
            run_id=run_id,
        )

    # Status & pending interaction check
    if run.status != RunStatus.AWAITING_INPUT.value or not run.pending_interaction:
        raise error_response(
            status_code=status.HTTP_409_CONFLICT,
            code="invalid_state_transition",
            message="Run is not awaiting user clarification or confirmation",
            run_id=run_id,
        )

    interaction = run.pending_interaction
    itype = interaction.get("type") if isinstance(interaction, dict) else None

    if itype in (InteractionType.CLARIFICATION_REQUIRED.value, "needs_clarification"):
        if payload.action == "select_option":
            options = interaction.get("options", [])
            if payload.value not in options:
                raise error_response(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="invalid_input",
                    message=f"Selected option '{payload.value}' does not match any offered option: {options}",
                    run_id=run_id,
                )
        elif payload.action == "custom_input":
            if not payload.value or not payload.value.strip():
                raise error_response(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="invalid_input",
                    message="Custom input value cannot be empty",
                    run_id=run_id,
                )
        else:
            raise error_response(
                status_code=status.HTTP_400_BAD_REQUEST,
                code="invalid_input",
                message=f"Invalid action '{payload.action}' for clarification. Must be 'select_option' or 'custom_input'",
                run_id=run_id,
            )
    elif itype in (
        InteractionType.TOPIC_CONFIRMATION_REQUIRED.value,
        "proposed_topic_confirmation",
    ):
        if payload.action not in ("proceed", "cancel"):
            raise error_response(
                status_code=status.HTTP_400_BAD_REQUEST,
                code="invalid_input",
                message=f"Invalid action '{payload.action}' for confirmation. Must be 'proceed' or 'cancel'",
                run_id=run_id,
            )
    else:
        if payload.action not in ("select_option", "custom_input", "proceed", "cancel"):
            raise error_response(
                status_code=status.HTTP_400_BAD_REQUEST,
                code="invalid_input",
                message=f"Unsupported action '{payload.action}'",
                run_id=run_id,
            )

    # Atomically clear pending_interaction and update status
    human_response_payload = {"action": payload.action, "value": payload.value or ""}
    run.status = RunStatus.QUEUED.value
    run.pending_interaction = None
    db.commit()

    # Dispatch Inngest resume event with fail-safe rollback (Task 7)
    try:
        send_inngest_event(
            "ArticleDesk/run.resume",
            {"run_id": run_id, "human_response": human_response_payload},
        )
    except Exception as e:  # noqa: BLE001 - Any dispatch failure must restore the pending interaction.
        run.status = RunStatus.AWAITING_INPUT.value
        run.pending_interaction = interaction
        db.commit()
        raise error_response(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="service_unavailable",
            message=f"Failed to dispatch resume event: {e}",
            run_id=run_id,
        )

    return _format_run_response(run)


@router.post(
    "/{run_id}/resume", response_model=RunResponse, status_code=status.HTTP_202_ACCEPTED
)
def resume_paused_run(
    run_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
    _csrf: None = Depends(verify_csrf),
):
    """
    Enqueues a resume job for a failed or paused run.
    Validates ownership, terminal boundaries, and rate-limit backoff timers.
    """
    user_id = current_user.id if current_user else None
    anon_id = (
        request.cookies.get(settings.ANONYMOUS_COOKIE_NAME) if not user_id else None
    )

    run = db.scalar(select(Run).where(Run.id == run_id).with_for_update())
    if not run:
        raise error_response(
            status_code=status.HTTP_404_NOT_FOUND,
            code="run_not_found",
            message=f"Run '{run_id}' not found",
            run_id=run_id,
        )

    if (
        authorize_run_access(run, user_id=user_id, anonymous_session_id=anon_id)
        != "owner"
    ):
        raise error_response(
            status_code=status.HTTP_404_NOT_FOUND,
            code="run_not_found",
            message=f"Run '{run_id}' not found",
            run_id=run_id,
        )

    if run.status not in (RunStatus.PAUSED.value, RunStatus.FAILED.value):
        raise error_response(
            status_code=status.HTTP_409_CONFLICT,
            code="invalid_state_transition",
            message=f"Run '{run_id}' in status '{run.status}' cannot be resumed. Resume is only allowed for 'paused' or 'failed' runs.",
            run_id=run_id,
        )

    if run.status == RunStatus.PAUSED.value and run.resume_after:
        now = datetime.now(UTC)
        if now < run.resume_after:
            raise error_response(
                status_code=status.HTTP_409_CONFLICT,
                code="rate_limit_backoff_active",
                message=f"Rate limit backoff active until {run.resume_after.isoformat()}. Please wait before resuming.",
                run_id=run_id,
            )

    prev_status = run.status
    run.status = RunStatus.QUEUED.value
    db.commit()

    # Dispatch Inngest resume event with fail-safe rollback (Task 7)
    try:
        send_inngest_event(
            "ArticleDesk/run.resume", {"run_id": run_id, "human_response": None}
        )
    except Exception as e:  # noqa: BLE001 - Any dispatch failure must restore the prior run status.
        run.status = prev_status
        db.commit()
        raise error_response(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="service_unavailable",
            message=f"Failed to dispatch resume event: {e}",
            run_id=run_id,
        )

    return _format_run_response(run)


@router.get("/{run_id}/events")
async def stream_run_events(
    run_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    """
    Streams Server-Sent Events (SSE) for live generation progress.
    Supports Last-Event-ID reconnection, monotonic sequence ordering, and clean termination.
    """
    user_id = current_user.id if current_user else None
    anon_id = (
        request.cookies.get(settings.ANONYMOUS_COOKIE_NAME) if not user_id else None
    )

    run = db.scalar(select(Run).where(Run.id == run_id))
    if not run:
        raise error_response(
            status_code=status.HTTP_404_NOT_FOUND,
            code="run_not_found",
            message=f"Run '{run_id}' not found",
            run_id=run_id,
        )

    if (
        authorize_run_access(run, user_id=user_id, anonymous_session_id=anon_id)
        != "owner"
    ):
        raise error_response(
            status_code=status.HTTP_404_NOT_FOUND,
            code="run_not_found",
            message=f"Run '{run_id}' not found",
            run_id=run_id,
        )

    last_event_id_header = request.headers.get("Last-Event-ID")
    initial_last_seq = 0
    if last_event_id_header:
        try:
            initial_last_seq = int(last_event_id_header)
        except ValueError:
            initial_last_seq = 0

    async def event_generator():
        last_seq = initial_last_seq
        idle_counter = 0
        terminal_statuses = {
            RunStatus.COMPLETED.value,
            RunStatus.FAILED.value,
            RunStatus.BLOCKED.value,
            RunStatus.INVALID.value,
            RunStatus.CANCELLED.value,
            RunStatus.EXPIRED.value,
        }

        while True:
            if await request.is_disconnected():
                break

            with WorkerSessionLocal() as session:
                events = session.scalars(
                    select(RunEvent)
                    .where(RunEvent.run_id == run_id, RunEvent.sequence > last_seq)
                    .order_by(RunEvent.sequence.asc())
                ).all()

                current_status = session.scalar(
                    select(Run.status).where(Run.id == run_id)
                )

            if events:
                idle_counter = 0
                for ev in events:
                    last_seq = ev.sequence
                    event_data = {
                        "sequence": ev.sequence,
                        "event_type": ev.event_type,
                        "stage": ev.stage,
                        "message": ev.message,
                        "payload": ev.payload,
                        "created_at": ev.created_at.isoformat()
                        if ev.created_at
                        else None,
                    }
                    yield f"id: {ev.sequence}\nevent: {ev.event_type}\ndata: {json.dumps(event_data)}\n\n"
            else:
                idle_counter += 1
                if idle_counter >= 20:  # ~10 seconds at 0.5s intervals
                    yield ": heartbeat\n\n"
                    idle_counter = 0

            # If run reached terminal status and all events sent, close stream cleanly
            if current_status in terminal_statuses and not events:
                break

            await asyncio.sleep(0.5)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
