"""Idempotent initialization script for LangGraph PostgresSaver checkpoint tables."""

from __future__ import annotations

import logging

from blog_agent.services.checkpointer import create_checkpointer

logger = logging.getLogger("blog_agent.init_checkpointer")


def init_postgres_checkpointer(database_url: str | None = None) -> None:
    """Initialize LangGraph PostgresSaver tables outside Alembic."""
    with create_checkpointer(backend="postgres", database_url=database_url):
        logger.info("LangGraph PostgresSaver checkpoint tables initialized.")


if __name__ == "__main__":
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s"
    )
    init_postgres_checkpointer()
