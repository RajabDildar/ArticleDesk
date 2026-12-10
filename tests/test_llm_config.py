from unittest.mock import MagicMock

import pytest
from google.genai import errors as genai_errors
from langchain_core.exceptions import OutputParserException

from blog_agent.services import llm


def test_groq_model_retries_are_disabled():
    assert llm.writer_llm.max_retries == 0
    assert llm.revision_llm.max_retries == 0


def test_gemini_model_retries_are_disabled():
    assert llm.gemini_llm.max_retries == 0


def test_gemini_llm_falls_back_to_groq_on_server_error():
    primary = MagicMock()
    fallback = MagicMock()
    primary_structured = MagicMock()
    fallback_structured = MagicMock()

    primary_structured.invoke.side_effect = genai_errors.ServerError(
        503,
        {"error": {"code": 503, "message": "UNAVAILABLE"}},
        None,
    )
    fallback_structured.invoke.return_value = {"ok": True}

    primary.with_structured_output.return_value = primary_structured
    fallback.with_structured_output.return_value = fallback_structured

    runnable = llm.InstrumentedRunnable(
        primary,
        "gemini",
        fallback=fallback,
        fallback_provider="groq",
        fallback_on=llm._is_gemini_fallback_error,
    )

    result = runnable.with_structured_output(dict).invoke(["hello"])
    assert result == {"ok": True}
    primary.with_structured_output.assert_called_once_with(dict)
    fallback.with_structured_output.assert_called_once_with(dict, method="json_schema")
    primary_structured.invoke.assert_called_once()
    fallback_structured.invoke.assert_called_once()


def test_gemini_llm_falls_back_through_secondary_gemini_before_groq():
    primary = MagicMock()
    secondary_gemini = MagicMock()
    groq_fb = MagicMock()

    primary_structured = MagicMock()
    secondary_structured = MagicMock()
    groq_structured = MagicMock()

    server_err = genai_errors.ServerError(
        503,
        {"error": {"code": 503, "message": "UNAVAILABLE"}},
        None,
    )
    primary_structured.invoke.side_effect = server_err
    secondary_structured.invoke.return_value = {"from": "gemini-3.5-flash-lite"}

    primary.with_structured_output.return_value = primary_structured
    secondary_gemini.with_structured_output.return_value = secondary_structured
    groq_fb.with_structured_output.return_value = groq_structured

    runnable = llm.InstrumentedRunnable(
        primary,
        "gemini",
        fallbacks=[("gemini", secondary_gemini), ("groq", groq_fb)],
        fallback_on=llm._is_gemini_fallback_error,
    )

    result = runnable.with_structured_output(dict).invoke(["hello"])
    assert result == {"from": "gemini-3.5-flash-lite"}
    primary_structured.invoke.assert_called_once()
    secondary_structured.invoke.assert_called_once()
    groq_structured.invoke.assert_not_called()


def test_gemini_llm_falls_back_on_output_parser_exception():
    primary = MagicMock()
    fallback = MagicMock()
    primary_structured = MagicMock()
    fallback_structured = MagicMock()

    primary_structured.invoke.side_effect = OutputParserException("bad schema echo")
    fallback_structured.invoke.return_value = {"ok": "from_groq"}

    primary.with_structured_output.return_value = primary_structured
    fallback.with_structured_output.return_value = fallback_structured

    runnable = llm.InstrumentedRunnable(
        primary,
        "gemini",
        fallback=fallback,
        fallback_provider="groq",
        fallback_on=llm._is_gemini_fallback_error,
    )

    result = runnable.with_structured_output(dict).invoke(["hello"])
    assert result == {"ok": "from_groq"}
    primary_structured.invoke.assert_called_once()
    fallback_structured.invoke.assert_called_once()


def test_gemini_llm_does_not_fallback_on_validation_error():
    primary = MagicMock()
    fallback = MagicMock()
    primary.invoke.side_effect = ValueError("bad output")

    runnable = llm.InstrumentedRunnable(
        primary,
        "gemini",
        fallback=fallback,
        fallback_provider="groq",
        fallback_on=llm._is_gemini_fallback_error,
    )

    with pytest.raises(ValueError, match="bad output"):
        runnable.invoke(["hello"])

    fallback.invoke.assert_not_called()
