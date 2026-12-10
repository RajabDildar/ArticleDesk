"""Integration tests for GET /articles/{run_id} and GET /articles/{run_id}/assets/{filename} endpoints."""

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from apps.api.auth.sessions import create_session
from apps.api.config import get_settings
from apps.api.db.models import Run, RunStatus, RunVisibility, User
from apps.api.dependencies import get_db
from apps.api.main import app

settings = get_settings()

engine = create_engine(settings.TEST_DATABASE_URL, pool_pre_ping=True)
TestingSessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


from sqlalchemy import text

client = TestClient(app)


@pytest.fixture(autouse=True)
def setup_db():
    app.dependency_overrides[get_db] = override_get_db
    client.cookies.clear()
    with engine.begin() as conn:
        conn.execute(
            text(
                "DELETE FROM run_events; DELETE FROM runs; DELETE FROM sessions; DELETE FROM users;"
            )
        )
    yield
    client.cookies.clear()
    with engine.begin() as conn:
        conn.execute(
            text(
                "DELETE FROM run_events; DELETE FROM runs; DELETE FROM sessions; DELETE FROM users;"
            )
        )
    app.dependency_overrides.pop(get_db, None)


def test_get_article_public_completed():
    with TestingSessionLocal() as db:
        run = Run(
            id="art-public-1",
            original_input="Public RAG",
            topic="RAG Systems in Production",
            status=RunStatus.COMPLETED.value,
            visibility=RunVisibility.PUBLIC.value,
            article_title="RAG Systems Guide",
            article_markdown="# RAG Systems Guide\n\nDetailed content here.",
            article_excerpt="Detailed content here.",
            completed_at=datetime.now(UTC),
        )
        db.add(run)
        db.commit()

    res = client.get("/articles/art-public-1")
    assert res.status_code == 200
    data = res.json()
    assert data["id"] == "art-public-1"
    assert data["article_title"] == "RAG Systems Guide"
    assert data["article_markdown"] == "# RAG Systems Guide\n\nDetailed content here."
    assert data["visibility"] == "public"


def test_get_article_private_unauthorized():
    with TestingSessionLocal() as db:
        run = Run(
            id="art-private-1",
            original_input="Private AI",
            topic="Private AI",
            status=RunStatus.COMPLETED.value,
            visibility=RunVisibility.PRIVATE.value,
            article_title="Private AI Title",
            article_markdown="# Private AI",
        )
        db.add(run)
        db.commit()

    res = client.get("/articles/art-private-1")
    assert res.status_code == 404


def test_get_article_private_owner_authorized():
    with TestingSessionLocal() as db:
        user = User(google_sub="sub-owner-1", email="owner@example.com")
        db.add(user)
        db.commit()

        _, raw_token = create_session(db, user_id=user.id)
        client.cookies.set(settings.SESSION_COOKIE_NAME, raw_token)

        run = Run(
            id="art-private-owner",
            user_id=user.id,
            original_input="Private AI Owner",
            topic="Private AI Owner",
            status=RunStatus.COMPLETED.value,
            visibility=RunVisibility.PRIVATE.value,
            article_title="Owner Private Title",
            article_markdown="# Owner Private Content",
        )
        db.add(run)
        db.commit()

    res = client.get("/articles/art-private-owner")
    assert res.status_code == 200
    data = res.json()
    assert data["article_title"] == "Owner Private Title"


def test_get_article_asset_public(monkeypatch):
    with TestingSessionLocal() as db:
        assets = [
            {
                "filename": "arch.png",
                "public_id": "ArticleDesk/runs/art-public-2/images/arch",
                "asset_id": "a-123",
                "format": "png",
            }
        ]
        run = Run(
            id="art-public-2",
            original_input="Public Arch",
            topic="Public Arch",
            status=RunStatus.COMPLETED.value,
            visibility=RunVisibility.PUBLIC.value,
            article_title="Public Architecture",
            article_assets=assets,
        )
        db.add(run)
        db.commit()

    monkeypatch.setattr(
        "apps.api.routers.articles.is_cloudinary_configured", lambda: True
    )
    monkeypatch.setattr(
        "apps.api.routers.articles.generate_signed_image_url",
        lambda pid: f"https://res.cloudinary.com/signed/{pid}",
    )

    res = client.get("/articles/art-public-2/assets/arch.png", follow_redirects=False)
    assert res.status_code == 307
    assert "https://res.cloudinary.com/signed/" in res.headers["location"]


def test_get_article_ownership_and_signin_flags():
    with TestingSessionLocal() as db:
        owner = User(google_sub="sub-owner-flags", email="flags@example.com")
        db.add(owner)
        db.commit()

        _, raw_token = create_session(db, user_id=owner.id)

        signed_public = Run(
            id="art-signed-pub",
            user_id=owner.id,
            original_input="Signed public",
            topic="Signed Public Topic",
            status=RunStatus.COMPLETED.value,
            visibility=RunVisibility.PUBLIC.value,
            article_title="Signed Public",
            article_markdown="# Signed Public\n\nBody.",
            completed_at=datetime.now(UTC),
        )
        anon_private = Run(
            id="art-anon-priv",
            user_id=None,
            anonymous_session_id="anon-flags-1",
            original_input="Anon private",
            topic="Anon Private Topic",
            status=RunStatus.COMPLETED.value,
            visibility=RunVisibility.PRIVATE.value,
            article_title="Anon Private",
            article_markdown="# Anon Private\n\nBody.",
            completed_at=datetime.now(UTC),
        )
        db.add_all([signed_public, anon_private])
        db.commit()

    # Non-owner viewing public article sees is_owner=False, owner_requires_signin=False
    pub_res = client.get("/articles/art-signed-pub")
    assert pub_res.status_code == 200
    assert pub_res.json()["is_owner"] is False
    assert pub_res.json()["owner_requires_signin"] is False

    # Signed-in owner sees is_owner=True, owner_requires_signin=False
    client.cookies.set(settings.SESSION_COOKIE_NAME, raw_token)
    owner_res = client.get("/articles/art-signed-pub")
    assert owner_res.status_code == 200
    assert owner_res.json()["is_owner"] is True
    assert owner_res.json()["owner_requires_signin"] is False

    # Anonymous owner sees is_owner=True, owner_requires_signin=True
    client.cookies.clear()
    client.cookies.set(settings.ANONYMOUS_COOKIE_NAME, "anon-flags-1")
    anon_res = client.get("/articles/art-anon-priv")
    assert anon_res.status_code == 200
    assert anon_res.json()["is_owner"] is True
    assert anon_res.json()["owner_requires_signin"] is True
