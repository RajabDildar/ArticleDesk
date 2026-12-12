"""FastAPI application settings and environment configuration."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment or .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str = (
        "postgresql+psycopg://postgres:postgrespassword@localhost:5432/blog_agent"
    )
    TEST_DATABASE_URL: str = (
        "postgresql+psycopg://postgres:postgrespassword@localhost:5432/blog_agent_test"
    )
    GOOGLE_CLIENT_ID: str = "mock-google-client-id"
    SESSION_SECRET_KEY: str = "dev_session_secret_key_12345678901234567890"
    SESSION_MAX_AGE_SECONDS: int = 7 * 24 * 3600  # 7 days
    ALLOWED_ORIGINS: str | list[str] = [
        "http://localhost:5173",
        "http://localhost:3000",
    ]
    ENVIRONMENT: str = "development"
    SERVICE_ROLE: Literal["full", "api", "executor"] = "full"

    COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"
    COOKIE_DOMAIN: str | None = None
    TRUST_PROXY_HEADERS: bool = True

    # Phase 4: Inngest Orchestration, Checkpointing, Quotas & Abuse Prevention
    INNGEST_APP_ID: str = "ArticleDesk"
    INNGEST_EVENT_KEY: str | None = None
    INNGEST_SIGNING_KEY: str | None = None
    INNGEST_DEV: str | None = None
    INNGEST_BASE_URL: str | None = None
    CHECKPOINT_BACKEND: str = "postgres"
    AUTHENTICATED_DAILY_RUN_LIMIT: int = 5
    ANONYMOUS_DAILY_IP_LIMIT: int = 5
    INTENT_REQUESTS_PER_IP_PER_HOUR: int = 20
    ANONYMOUS_RETENTION_HOURS: int = 48
    EXECUTOR_RUN_TIMEOUT_SECONDS: int = 4800

    # Phase 5: Cloudinary Image Storage
    CLOUDINARY_CLOUD_NAME: str | None = None
    CLOUDINARY_API_KEY: str | None = None
    CLOUDINARY_API_SECRET: str | None = None

    SESSION_COOKIE_NAME: str = "blog_session"
    CSRF_COOKIE_NAME: str = "blog_csrf"
    ANONYMOUS_COOKIE_NAME: str = "blog_anon"

    @field_validator("ALLOWED_ORIGINS", mode="before")
    @classmethod
    def parse_allowed_origins(cls, v: str | list[str]) -> list[str]:
        if isinstance(v, str):
            return [
                origin.strip().rstrip("/")
                for origin in v.split(",")
                if origin.strip().rstrip("/")
            ]
        return [
            origin.strip().rstrip("/") for origin in v if origin.strip().rstrip("/")
        ]

    @field_validator(
        "COOKIE_DOMAIN",
        "INNGEST_EVENT_KEY",
        "INNGEST_SIGNING_KEY",
        "INNGEST_DEV",
        "INNGEST_BASE_URL",
        "CLOUDINARY_CLOUD_NAME",
        "CLOUDINARY_API_KEY",
        "CLOUDINARY_API_SECRET",
        mode="before",
    )
    @classmethod
    def empty_string_to_none(cls, v: str | None) -> str | None:
        if isinstance(v, str) and not v.strip():
            return None
        return v

    @field_validator("SERVICE_ROLE", mode="before")
    @classmethod
    def normalize_service_role(cls, v: str) -> str:
        return v.strip().lower() if isinstance(v, str) else v

    @field_validator("COOKIE_SAMESITE", mode="before")
    @classmethod
    def normalize_cookie_samesite(cls, v: str) -> str:
        return v.strip().lower() if isinstance(v, str) else v

    @model_validator(mode="after")
    def validate_production_cors(self) -> Settings:
        if self.is_production:
            origins = (
                self.ALLOWED_ORIGINS
                if isinstance(self.ALLOWED_ORIGINS, list)
                else [self.ALLOWED_ORIGINS]
            )
            if any(o.strip() == "*" for o in origins):
                raise ValueError(
                    "Wildcard '*' is not allowed in ALLOWED_ORIGINS when ENVIRONMENT=production."
                )
        return self

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() == "production"

    @property
    def cookie_secure(self) -> bool:
        """In production or SameSite=None deployments, enforce Secure flag on cookies."""
        return self.is_production or self.COOKIE_SAMESITE == "none"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
