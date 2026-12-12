import logging
from collections.abc import Callable

import httpx
from google.genai import errors as genai_errors
from langchain_core.exceptions import OutputParserException
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_google_genai.chat_models import ChatGoogleGenerativeAIError
from langchain_groq import ChatGroq

from blog_agent.config.settings import (
    GEMINI_FALLBACK_MODEL,
    GEMINI_MODEL,
    GROQ_INTENT_MODEL,
    REVISION_MODEL,
    WRITER_MODEL,
    rate_limiter,
)
from blog_agent.services.run_diagnostics import get_current_diagnostics

logger = logging.getLogger(__name__)

_FALLBACK_GEMINI_STATUS_CODES = {404, 408, 429, 500, 502, 503, 504}


def _is_gemini_fallback_error(exc: Exception) -> bool:
    """Return True when Gemini failed due to service outage, quota, model availability, or transport."""
    visited: set[int] = set()
    current: BaseException | None = exc
    while current is not None and id(current) not in visited:
        visited.add(id(current))
        if isinstance(current, genai_errors.ServerError):
            return True

        if isinstance(current, OutputParserException):
            return True

        if (
            isinstance(current, genai_errors.ClientError)
            and getattr(current, "code", None) in _FALLBACK_GEMINI_STATUS_CODES
        ):
            return True

        if isinstance(current, ChatGoogleGenerativeAIError):
            text = str(current).lower()
            if any(
                marker in text
                for marker in (
                    "503",
                    "502",
                    "504",
                    "500",
                    "429",
                    "404",
                    "unavailable",
                    "resource_exhausted",
                    "not_found",
                    "deadline_exceeded",
                    "timed out",
                    "timeout",
                )
            ):
                return True

        if isinstance(
            current,
            (
                ConnectionError,
                TimeoutError,
                httpx.ConnectError,
                httpx.ReadError,
                httpx.RemoteProtocolError,
                httpx.TimeoutException,
            ),
        ):
            return True

        current = current.__cause__ or current.__context__

    return False


class InstrumentedRunnable:
    def __init__(
        self,
        runnable,
        provider: str,
        *,
        fallback=None,
        fallback_provider: str | None = None,
        fallbacks: list[tuple[str, object]] | None = None,
        fallback_on: Callable[[Exception], bool] | None = None,
    ):
        self._runnable = runnable
        self._provider = provider
        if fallbacks is not None:
            self._fallbacks = list(fallbacks)
        elif fallback is not None:
            self._fallbacks = [(fallback_provider or provider, fallback)]
        else:
            self._fallbacks = []
        self._fallback_on = fallback_on

    def invoke(self, *args, **kwargs):
        diagnostics = get_current_diagnostics()
        if diagnostics is not None:
            diagnostics.record_provider_call(self._provider)
        try:
            return self._runnable.invoke(*args, **kwargs)
        except Exception as exc:
            if (
                not self._fallbacks
                or self._fallback_on is None
                or not self._fallback_on(exc)
            ):
                raise

            last_exc: Exception = exc
            for fb_provider, fb_runnable in self._fallbacks:
                logger.warning(
                    "Provider '%s' failed (%s); falling back to '%s': %s",
                    self._provider,
                    type(last_exc).__name__,
                    fb_provider,
                    last_exc,
                )
                if diagnostics is not None:
                    diagnostics.record_provider_call(fb_provider)
                try:
                    return fb_runnable.invoke(*args, **kwargs)
                except Exception as fb_exc:
                    if not self._fallback_on(fb_exc):
                        raise
                    last_exc = fb_exc
            raise last_exc

    def with_structured_output(self, *args, **kwargs):
        bound_fallbacks: list[tuple[str, object]] = []
        for fb_provider, fb_runnable in self._fallbacks:
            fb_kwargs = dict(kwargs)
            if fb_provider == "groq" and "method" not in fb_kwargs:
                fb_kwargs["method"] = "json_schema"
            bound_fallbacks.append(
                (fb_provider, fb_runnable.with_structured_output(*args, **fb_kwargs))
            )

        return InstrumentedRunnable(
            self._runnable.with_structured_output(*args, **kwargs),
            self._provider,
            fallbacks=bound_fallbacks,
            fallback_on=self._fallback_on,
        )

    def __getattr__(self, name):
        return getattr(self._runnable, name)


writer_llm = InstrumentedRunnable(
    ChatGroq(
        model=WRITER_MODEL,
        temperature=0.3,
        rate_limiter=rate_limiter,
        max_retries=0,
        request_timeout=60.0,
    ),
    "groq",
)


revision_llm = InstrumentedRunnable(
    ChatGroq(
        model=REVISION_MODEL,
        temperature=0.2,
        rate_limiter=rate_limiter,
        max_retries=0,
        request_timeout=60.0,
    ),
    "groq",
)


_gemini_fallback_llm = ChatGroq(
    model=GROQ_INTENT_MODEL,
    temperature=0.2,
    rate_limiter=rate_limiter,
    max_retries=0,
    request_timeout=60.0,
)


_gemini_fallbacks: list[tuple[str, object]] = []
if GEMINI_FALLBACK_MODEL and GEMINI_FALLBACK_MODEL != GEMINI_MODEL:
    _gemini_fallbacks.append(
        (
            "gemini",
            ChatGoogleGenerativeAI(
                model=GEMINI_FALLBACK_MODEL,
                max_retries=0,
                request_timeout=25.0,
                client_args={"timeout": 25.0},
            ),
        )
    )
_gemini_fallbacks.append(("groq", _gemini_fallback_llm))


gemini_llm = InstrumentedRunnable(
    ChatGoogleGenerativeAI(
        model=GEMINI_MODEL,
        max_retries=0,
        request_timeout=25.0,
        client_args={"timeout": 25.0},
    ),
    "gemini",
    fallbacks=_gemini_fallbacks,
    fallback_on=_is_gemini_fallback_error,
)
