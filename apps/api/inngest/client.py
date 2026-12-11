"""Inngest client configuration and event emission utilities."""

from __future__ import annotations

import logging
from typing import Any

import inngest

from apps.api.config import get_settings

logger = logging.getLogger("blog_agent.inngest")
settings = get_settings()


def create_inngest_client() -> inngest.Inngest:
    """Initializes the Inngest client according to environment configuration."""
    current_settings = get_settings()
    is_prod = current_settings.is_production and not bool(current_settings.INNGEST_DEV)
    kwargs: dict[str, Any] = {
        "app_id": current_settings.INNGEST_APP_ID,
        "is_production": is_prod,
    }
    if current_settings.INNGEST_EVENT_KEY:
        kwargs["event_key"] = current_settings.INNGEST_EVENT_KEY
    if current_settings.INNGEST_SIGNING_KEY:
        kwargs["signing_key"] = current_settings.INNGEST_SIGNING_KEY
    if current_settings.INNGEST_BASE_URL:
        kwargs["api_base_url"] = current_settings.INNGEST_BASE_URL
        kwargs["event_api_base_url"] = current_settings.INNGEST_BASE_URL

    return inngest.Inngest(**kwargs)


inngest_client = create_inngest_client()


def send_inngest_event(name: str, data: dict[str, Any]) -> list[str]:
    """
    Synchronously dispatches an event to Inngest with identifier payload.
    Raises in production so callers fail closed; logs and degrades in local dev/testing.
    """
    event = inngest.Event(name=name, data=data)
    current_settings = get_settings()
    try:
        return inngest_client.send_sync(event)
    except Exception as exc:
        if current_settings.is_production and not current_settings.INNGEST_DEV:
            logger.exception("Failed to dispatch Inngest event '%s'", name)
            raise
        logger.warning(f"Could not send Inngest event '{name}': {exc}")
        return []
