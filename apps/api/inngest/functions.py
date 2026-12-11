"""Inngest functions defining durable execution steps for ArticleDesk runs and maintenance."""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FuturesTimeoutError
from datetime import UTC, datetime
from typing import Any

import inngest
from sqlalchemy import select, update

from apps.api.config import get_settings
from apps.api.db.models import Run, RunStatus
from apps.api.inngest.client import inngest_client
from apps.api.maintenance.cleanup_expired_runs import cleanup_expired_runs
from apps.api.services.article_repository import PostgresArticleRepository
from apps.api.services.diagnostics_sink import (
    PostgresDiagnosticsSink,
    WorkerSessionLocal,
)
from apps.api.services.quota_service import reserve_generation_quota_atomic
from blog_agent import resume as agent_resume
from blog_agent import run as agent_run
from blog_agent.schemas.models import IntentHumanResponse
from blog_agent.services.checkpointer import create_checkpointer
from blog_agent.services.cloudinary_storage import (
    CloudinaryImageStorage,
    is_cloudinary_configured,
)
from blog_agent.services.rate_limits import RateLimitRetryExhausted

logger = logging.getLogger("blog_agent.inngest_functions")
settings = get_settings()


def _get_interrupt_payload(checkpointer_handle, run_id: str) -> dict[str, Any] | None:
    """Inspects checkpointer state to extract pending interrupt payload if present."""
    from blog_agent.graph.main_graph import _thread_config, build_graph

    graph = build_graph(checkpointer_handle.saver)
    state = graph.get_state(_thread_config(run_id))
    tasks = getattr(state, "tasks", None)
    if tasks and getattr(tasks[0], "interrupts", None):
        first_interrupt = tasks[0].interrupts[0]
        val = getattr(first_interrupt, "value", first_interrupt)
        if isinstance(val, dict):
            return val
    return None


def _execute_with_timeout(
    fn: Callable[[], dict[str, Any]],
    timeout_seconds: int,
) -> dict[str, Any]:
    """Runs synchronous graph execution bounded by an application-level wall-clock ceiling."""
    if timeout_seconds <= 0:
        return fn()

    pool = ThreadPoolExecutor(max_workers=1)
    future = pool.submit(fn)
    try:
        return future.result(timeout=timeout_seconds)
    finally:
        pool.shutdown(wait=False, cancel_futures=True)


def _run_graph_lifecycle(
    *,
    run_id: str,
    sink: PostgresDiagnosticsSink,
    runner: Callable[[Any, Any], dict[str, Any]],
) -> dict[str, Any]:
    """Executes a start or resume graph run under checkpointer ownership and timeout protection."""
    current_settings = get_settings()
    timeout_seconds = current_settings.EXECUTOR_RUN_TIMEOUT_SECONDS
    started_at = time.monotonic()

    def _invoke() -> dict[str, Any]:
        handle = None
        try:
            handle = create_checkpointer(backend=current_settings.CHECKPOINT_BACKEND)
            img_storage = (
                CloudinaryImageStorage() if is_cloudinary_configured() else None
            )
            result = runner(handle, img_storage)
            _handle_run_outcome(run_id, result, handle)
            return {"status": "completed", "run_id": run_id}
        finally:
            if handle:
                handle.close()

    try:
        outcome = _execute_with_timeout(_invoke, timeout_seconds)
        elapsed = time.monotonic() - started_at
        logger.info("Run %s finished executor step in %.2fs", run_id, elapsed)
        return outcome
    except FuturesTimeoutError as exc:
        elapsed = time.monotonic() - started_at
        logger.error(
            "Run %s exceeded executor ceiling (%ss, elapsed=%.2fs); marking resumable timeout failure",
            run_id,
            timeout_seconds,
            elapsed,
        )
        sink.record_event(
            run_id,
            {
                "event": "finish_failure",
                "message": "Execution time limit reached; run remains resumable from the last saved checkpoint.",
            },
        )
        _handle_run_failure(
            run_id,
            exc,
            error_code="execution_timeout",
            error_message=(
                "Article generation reached the safe execution limit and stopped cleanly. "
                "You can resume from the last checkpoint."
            ),
        )
        return {"status": "failed", "run_id": run_id, "error": "execution_timeout"}
    except RateLimitRetryExhausted as exc:
        _handle_rate_limit_pause(run_id, exc)
        return {"status": "paused", "run_id": run_id}
    except Exception as exc:
        logger.exception(f"Run {run_id} failed")
        _handle_run_failure(run_id, exc)
        return {"status": "failed", "run_id": run_id, "error": str(exc)}


def execute_start_run(run_id: str) -> dict[str, Any]:
    """Synchronous execution step for starting a queued run."""
    with WorkerSessionLocal() as session:
        run_record = session.scalar(
            select(Run).where(Run.id == run_id).with_for_update()
        )
        if not run_record:
            logger.error(f"Run {run_id} not found in database.")
            return {"status": "error", "error": "not_found"}

        if run_record.status not in (RunStatus.QUEUED.value, RunStatus.RUNNING.value):
            logger.warning(
                f"Run {run_id} is in status '{run_record.status}', skipping start."
            )
            return {"status": "skipped", "current_status": run_record.status}

        run_record.status = RunStatus.RUNNING.value
        session.commit()
        original_input = run_record.original_input

    sink = PostgresDiagnosticsSink(run_id)
    return _run_graph_lifecycle(
        run_id=run_id,
        sink=sink,
        runner=lambda handle, img_storage: agent_run(
            original_input,
            run_id=run_id,
            diagnostics_sink=sink,
            checkpointer_handle=handle,
            article_repository=PostgresArticleRepository(),
            image_storage=img_storage,
        ),
    )


def execute_resume_run(
    run_id: str, human_response: dict[str, Any] | None = None
) -> dict[str, Any]:
    """Synchronous execution step for resuming an interrupted or paused run."""
    parsed_response = None
    if human_response:
        try:
            parsed_response = IntentHumanResponse.model_validate(human_response)
        except Exception as exc:
            logger.exception(f"Invalid human response payload for run {run_id}")
            _handle_run_failure(run_id, exc)
            return {
                "status": "error",
                "error": "invalid_human_response",
                "detail": str(exc),
            }

    with WorkerSessionLocal() as session:
        run_record = session.scalar(
            select(Run).where(Run.id == run_id).with_for_update()
        )
        if not run_record:
            logger.error(f"Run {run_id} not found in database.")
            return {"status": "error", "error": "not_found"}

        run_record.status = RunStatus.RUNNING.value
        session.commit()

    sink = PostgresDiagnosticsSink(run_id)
    return _run_graph_lifecycle(
        run_id=run_id,
        sink=sink,
        runner=lambda handle, img_storage: agent_resume(
            run_id=run_id,
            human_response=parsed_response,
            diagnostics_sink=sink,
            checkpointer_handle=handle,
            article_repository=PostgresArticleRepository(),
            image_storage=img_storage,
        ),
    )


def _handle_run_outcome(run_id: str, result: dict[str, Any], handle) -> None:
    """Maps core graph outcome to persistent database status and fields."""
    interrupt_payload = _get_interrupt_payload(handle, run_id)

    with WorkerSessionLocal() as session:
        run = session.scalar(select(Run).where(Run.id == run_id).with_for_update())
        if not run:
            return

        if interrupt_payload:
            run.status = RunStatus.AWAITING_INPUT.value
            run.pending_interaction = interrupt_payload
            session.commit()
            return

        intent_status = result.get("intent_status")

        if intent_status == "blocked":
            run.status = RunStatus.BLOCKED.value
            run.error_code = "input_blocked"
            run.error_message = (
                result.get("intent_message")
                or "The provided request violates content safety policy."
            )
            run.pending_interaction = None
            session.commit()
            return

        if intent_status == "invalid":
            run.status = RunStatus.INVALID.value
            run.error_code = "invalid_input"
            run.error_message = (
                result.get("intent_message")
                or "The provided topic is invalid or out of scope for technical blogging."
            )
            run.pending_interaction = None
            session.commit()
            return

        if intent_status == "cancelled":
            run.status = RunStatus.CANCELLED.value
            run.pending_interaction = None
            session.commit()
            return

        # Topic finalized - reserve quota if not yet reserved
        finalized_topic = result.get("topic")
        if finalized_topic:
            run.topic = finalized_topic

        run.pending_interaction = None

        if run.generation_started_at is None:
            quota_ok = reserve_generation_quota_atomic(session, run_id)
            if not quota_ok:
                return

        # Graph ran to completion
        run.status = RunStatus.COMPLETED.value
        run.completed_at = datetime.now(UTC)
        session.commit()


def _handle_rate_limit_pause(run_id: str, exc: RateLimitRetryExhausted) -> None:
    """Updates run to paused status with resume_after timestamp."""
    resume_after_dt = (
        datetime.fromtimestamp(exc.resume_after, tz=UTC)
        if getattr(exc, "resume_after", None)
        else None
    )
    with WorkerSessionLocal() as session:
        session.execute(
            update(Run)
            .where(Run.id == run_id)
            .values(
                status=RunStatus.PAUSED.value,
                resume_after=resume_after_dt,
                error_code="rate_limit_paused",
                error_message="Provider rate limit reached. Generation is paused and will resume automatically.",
            )
        )
        session.commit()


def _handle_run_failure(
    run_id: str,
    exc: Exception,
    *,
    error_code: str = "generation_failed",
    error_message: str = "An internal error occurred during article generation. Please try again.",
) -> None:
    """Updates run to failed status with sanitized user-facing error message."""
    with WorkerSessionLocal() as session:
        session.execute(
            update(Run)
            .where(Run.id == run_id)
            .values(
                status=RunStatus.FAILED.value,
                error_code=error_code,
                error_message=error_message,
            )
        )
        session.commit()


# ---------------------------------------------------------------------------
# Inngest Function Definitions
# ---------------------------------------------------------------------------


@inngest_client.create_function(
    fn_id="ArticleDesk-start-run",
    name="Start ArticleDesk Run",
    trigger=inngest.TriggerEvent(event="ArticleDesk/run.start"),
    concurrency=[inngest.Concurrency(limit=1)],
    retries=0,
)
def start_run_fn(ctx: inngest.ContextSync) -> dict[str, Any]:
    """Inngest function triggered on ArticleDesk/run.start to execute graph."""
    run_id = ctx.event.data.get("run_id")
    if not run_id:
        return {"status": "skipped", "reason": "missing_run_id"}
    return ctx.step.run("execute-graph", lambda: execute_start_run(run_id))


@inngest_client.create_function(
    fn_id="ArticleDesk-resume-run",
    name="Resume ArticleDesk Run",
    trigger=inngest.TriggerEvent(event="ArticleDesk/run.resume"),
    concurrency=[inngest.Concurrency(limit=1)],
    retries=0,
)
def resume_run_fn(ctx: inngest.ContextSync) -> dict[str, Any]:
    """Inngest function triggered on ArticleDesk/run.resume to resume graph."""
    run_id = ctx.event.data.get("run_id")
    if not run_id:
        return {"status": "skipped", "reason": "missing_run_id"}
    human_response = ctx.event.data.get("human_response")
    return ctx.step.run(
        "resume-graph", lambda: execute_resume_run(run_id, human_response)
    )


@inngest_client.create_function(
    fn_id="ArticleDesk-cleanup-expired-runs",
    name="Cleanup Expired Runs",
    trigger=inngest.TriggerCron(cron="0 * * * *"),
    retries=1,
)
def cleanup_expired_runs_fn(ctx: inngest.ContextSync) -> dict[str, Any]:
    """Inngest cron function running hourly UTC to clean up expired anonymous runs and rate limit buckets."""
    purged_count = ctx.step.run("purge-expired", lambda: cleanup_expired_runs())
    return {"status": "ok", "purged_count": purged_count}


inngest_functions = [start_run_fn, resume_run_fn, cleanup_expired_runs_fn]
