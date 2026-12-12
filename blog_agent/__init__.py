"""Public entry points for ArticleDesk LangGraph execution."""

from __future__ import annotations

__all__ = [
    "resume",
    "run",
]


def __getattr__(name: str):
    if name in ("run", "resume"):
        from blog_agent.graph import main_graph

        return getattr(main_graph, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


def __dir__() -> list[str]:
    return sorted(__all__)
