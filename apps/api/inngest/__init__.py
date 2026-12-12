"""Inngest background execution package for ArticleDesk."""

from __future__ import annotations

from apps.api.inngest.client import inngest_client, send_inngest_event

__all__ = ["inngest_client", "inngest_functions", "send_inngest_event"]


def __getattr__(name: str):
    if name == "inngest_functions":
        from apps.api.inngest.functions import inngest_functions

        return inngest_functions
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


def __dir__() -> list[str]:
    return sorted(__all__)
