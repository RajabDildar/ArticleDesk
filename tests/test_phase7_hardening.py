"""Phase 7 tests: service-role isolation, proxy IP extraction, cookie settings, timeout gate, and PostgresSaver init."""

from __future__ import annotations

import os
import subprocess
import sys
import threading
import time
from unittest.mock import MagicMock, patch

import pytest
from fastapi import APIRouter
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from apps.api.auth.csrf import clear_csrf_cookie, set_csrf_cookie
from apps.api.auth.sessions import (
    clear_session_cookie,
    set_anonymous_cookie,
    set_session_cookie,
)
from apps.api.config import get_settings
from apps.api.db.init_checkpointer import init_postgres_checkpointer
from apps.api.db.models import Run, RunEvent, RunStatus
from apps.api.main import create_app
from apps.api.routers.runs import _is_run_resumable, get_client_ip


@pytest.fixture(autouse=True)
def reset_settings_cache():
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture(scope="module")
def db_engine():
    engine = create_engine(get_settings().DATABASE_URL)
    yield engine
    engine.dispose()


@pytest.fixture
def db(db_engine):
    SessionLocal = sessionmaker(bind=db_engine)
    session = SessionLocal()
    try:
        yield session
    finally:
        session.rollback()
        session.close()


def test_service_role_api_excludes_inngest_route():
    api_app = create_app(service_role="api")
    client = TestClient(api_app, base_url="http://localhost:8000")

    health = client.get("/healthz")
    assert health.status_code == 200
    assert health.json()["role"] == "api"
    assert client.get("/gallery").status_code == 200
    assert client.get("/api/inngest").status_code == 404


def test_service_role_executor_exposes_only_inngest_and_health():
    executor_app = create_app(service_role="executor")
    client = TestClient(executor_app, base_url="http://localhost:8001")

    health = client.get("/healthz")
    assert health.status_code == 200
    assert health.json()["role"] == "executor"
    assert client.get("/api/inngest").status_code == 200
    assert client.get("/gallery").status_code == 404
    assert client.post("/runs", json={"input": "test"}).status_code == 404


def test_invalid_service_role_raises():
    with pytest.raises(ValueError, match="Unsupported SERVICE_ROLE"):
        create_app(service_role="worker")


def test_unhandled_exception_returns_sanitized_json_without_stack_trace():
    test_app = create_app(service_role="api")
    crash_router = APIRouter()

    @crash_router.get("/__test_boom")
    def boom():
        raise RuntimeError("secret-db-password-leak")

    test_app.include_router(crash_router)
    client = TestClient(
        test_app,
        base_url="http://localhost:8000",
        raise_server_exceptions=False,
    )

    res = client.get("/__test_boom")
    assert res.status_code == 500
    body = res.json()
    assert body == {
        "error": {
            "code": "internal_server_error",
            "message": "An unexpected internal error occurred.",
            "run_id": None,
        }
    }
    assert "secret-db-password-leak" not in res.text
    assert "Traceback" not in res.text


def test_get_client_ip_proxy_headers(monkeypatch):
    from fastapi import Request

    def make_req(headers: dict[str, str], client_host: str = "10.0.0.1") -> Request:
        scope = {
            "type": "http",
            "method": "POST",
            "path": "/runs",
            "headers": [
                (k.lower().encode("latin-1"), v.encode("latin-1"))
                for k, v in headers.items()
            ],
            "client": (client_host, 12345),
        }
        return Request(scope)

    monkeypatch.setenv("TRUST_PROXY_HEADERS", "true")
    get_settings.cache_clear()
    assert (
        get_client_ip(make_req({"x-forwarded-for": "203.0.113.10, 10.0.0.2"}))
        == "203.0.113.10"
    )
    assert get_client_ip(make_req({"x-real-ip": "198.51.100.7"})) == "198.51.100.7"
    assert get_client_ip(make_req({})) == "10.0.0.1"

    monkeypatch.setenv("TRUST_PROXY_HEADERS", "false")
    get_settings.cache_clear()
    assert (
        get_client_ip(make_req({"x-forwarded-for": "203.0.113.10, 10.0.0.2"}))
        == "10.0.0.1"
    )


def test_cookie_samesite_and_domain_applied_to_set_and_clear(monkeypatch):
    from fastapi import Response

    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("COOKIE_SAMESITE", "none")
    monkeypatch.setenv("COOKIE_DOMAIN", ".example.com")
    get_settings.cache_clear()

    resp = Response()
    set_session_cookie(resp, "tok-1")
    set_csrf_cookie(resp, "csrf-1")
    set_anonymous_cookie(resp, "anon-1")
    clear_session_cookie(resp)
    clear_csrf_cookie(resp)

    headers = [v.lower() for k, v in resp.raw_headers if k.lower() == b"set-cookie"]
    assert len(headers) == 5
    for cookie_hdr in headers:
        assert b"samesite=none" in cookie_hdr
        assert b"secure" in cookie_hdr
        assert b"domain=.example.com" in cookie_hdr


def test_auth_csrf_endpoint_and_login_expose_header():
    test_app = create_app(service_role="api")
    client = TestClient(test_app, base_url="http://localhost:8000")

    csrf_res = client.get("/auth/csrf")
    assert csrf_res.status_code == 200
    token = csrf_res.json()["csrf_token"]
    assert token
    assert csrf_res.headers.get("X-CSRF-Token") == token
    assert csrf_res.headers.get("Cache-Control") == "private, no-store"


def test_send_inngest_event_raises_in_production_on_failure(monkeypatch):
    from apps.api.inngest import client as inngest_client_mod

    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("INNGEST_DEV", raising=False)
    get_settings.cache_clear()

    with (
        patch.object(
            inngest_client_mod.inngest_client,
            "send_sync",
            side_effect=RuntimeError("Inngest Cloud unreachable"),
        ),
        pytest.raises(RuntimeError, match="Inngest Cloud unreachable"),
    ):
        inngest_client_mod.send_inngest_event("ArticleDesk/run.start", {"run_id": "r1"})

    monkeypatch.setenv("ENVIRONMENT", "development")
    get_settings.cache_clear()
    with patch.object(
        inngest_client_mod.inngest_client,
        "send_sync",
        side_effect=RuntimeError("Local dev server off"),
    ):
        assert (
            inngest_client_mod.send_inngest_event(
                "ArticleDesk/run.start", {"run_id": "r1"}
            )
            == []
        )


def test_executor_timeout_marks_run_failed_and_resumable(db, monkeypatch):
    from apps.api.inngest.functions import execute_start_run

    monkeypatch.setenv("EXECUTOR_RUN_TIMEOUT_SECONDS", "1")
    get_settings.cache_clear()

    run = Run(
        original_input="Distributed Consensus Protocols",
        status=RunStatus.QUEUED.value,
    )
    db.add(run)
    db.commit()
    run_id = run.id

    release = threading.Event()

    def slow_agent(*_args, **_kwargs):
        release.wait(timeout=3.0)
        return {"topic": "Distributed Consensus Protocols"}

    mock_handle = MagicMock()
    mock_handle.close = MagicMock()

    try:
        with (
            patch(
                "apps.api.inngest.functions.create_checkpointer",
                return_value=mock_handle,
            ),
            patch("apps.api.inngest.functions.agent_run", side_effect=slow_agent),
        ):
            res = execute_start_run(run_id)
    finally:
        release.set()
        time.sleep(0.05)

    assert res["status"] == "failed"
    assert res["error"] == "execution_timeout"

    db.expire_all()
    updated = db.get(Run, run_id)
    assert updated is not None
    assert updated.status == RunStatus.FAILED.value
    assert updated.error_code == "execution_timeout"
    assert _is_run_resumable(updated) is True

    events = (
        db.query(RunEvent)
        .filter(RunEvent.run_id == run_id)
        .order_by(RunEvent.sequence.asc())
        .all()
    )
    assert any(ev.event_type == "run_failed" for ev in events)


def test_production_rejects_wildcard_cors_origin(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("ALLOWED_ORIGINS", "*")
    get_settings.cache_clear()

    with pytest.raises(ValueError, match="Wildcard '\\*' is not allowed"):
        get_settings()


def test_allowed_origins_strips_trailing_slashes(monkeypatch):
    monkeypatch.setenv(
        "ALLOWED_ORIGINS",
        "https://articledesk-web.onrender.com/, http://localhost:5173/ ",
    )
    get_settings.cache_clear()
    settings = get_settings()
    assert settings.ALLOWED_ORIGINS == [
        "https://articledesk-web.onrender.com",
        "http://localhost:5173",
    ]


def test_init_postgres_checkpointer_creates_checkpoint_tables(db_engine):
    init_postgres_checkpointer(database_url=get_settings().DATABASE_URL)

    with db_engine.connect() as conn:
        tables = {
            row[0]
            for row in conn.execute(
                text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
            ).fetchall()
        }

    assert {"checkpoints", "checkpoint_blobs", "checkpoint_writes"}.issubset(tables)


def test_api_role_imports_without_llm_keys():
    clean_env = {
        k: v
        for k, v in os.environ.items()
        if k not in ("GROQ_API_KEY", "GOOGLE_API_KEY", "TAVILY_API_KEY")
    }
    clean_env["SERVICE_ROLE"] = "api"
    proc = subprocess.run(
        [
            sys.executable,
            "-c",
            (
                "from apps.api.main import app; "
                "paths = set(app.openapi()['paths']); "
                "assert '/healthz' in paths and '/runs' in paths and '/api/inngest' not in paths"
            ),
        ],
        env=clean_env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
