"""Double-submit-cookie CSRF protection and Origin verification."""

import hmac
import secrets
from urllib.parse import urlparse

from fastapi import HTTPException, Request, Response, status

from apps.api.config import get_settings

settings = get_settings()

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def generate_csrf_token() -> str:
    """Generates a cryptographically random 32-byte hex CSRF token."""
    return secrets.token_hex(32)


def set_csrf_cookie(
    response: Response,
    token: str,
    secure: bool | None = None,
) -> None:
    """
    Sets the non-HttpOnly CSRF cookie so the frontend SPA can read it
    and attach it to the `X-CSRF-Token` header.
    """
    current_settings = get_settings()
    if secure is None:
        secure = current_settings.cookie_secure

    response.set_cookie(
        key=current_settings.CSRF_COOKIE_NAME,
        value=token,
        max_age=current_settings.SESSION_MAX_AGE_SECONDS,
        httponly=False,  # Accessible to JavaScript for double-submit
        secure=secure,
        samesite=current_settings.COOKIE_SAMESITE,
        domain=current_settings.COOKIE_DOMAIN,
        path="/",
    )


def clear_csrf_cookie(response: Response) -> None:
    """Clears the CSRF cookie."""
    current_settings = get_settings()
    response.delete_cookie(
        key=current_settings.CSRF_COOKIE_NAME,
        path="/",
        domain=current_settings.COOKIE_DOMAIN,
        secure=current_settings.cookie_secure,
        httponly=False,
        samesite=current_settings.COOKIE_SAMESITE,
    )


def validate_origin(request: Request, allowed_origins: list[str]) -> bool:
    """
    Validates request Origin against configured allowed origins.
    Returns True if origin is valid or permitted.
    """
    origin = request.headers.get("origin")
    if not origin:
        # Fallback to Referer host if Origin is omitted
        referer = request.headers.get("referer")
        if referer:
            parsed = urlparse(referer)
            origin = f"{parsed.scheme}://{parsed.netloc}"

    if not origin:
        # No origin or referer header
        return True

    normalized_origin = origin.rstrip("/")
    normalized_allowed = {o.rstrip("/") for o in allowed_origins}
    return normalized_origin in normalized_allowed


def validate_csrf(request: Request) -> None:
    """
    Validates CSRF token and Origin for mutating HTTP requests.
    Exempts SAFE_METHODS (GET, HEAD, OPTIONS).
    Raises HTTPException(403) on violation.
    """
    if request.method.upper() in SAFE_METHODS:
        return

    current_settings = get_settings()
    # Verify origin
    allowed = (
        current_settings.ALLOWED_ORIGINS
        if isinstance(current_settings.ALLOWED_ORIGINS, list)
        else [current_settings.ALLOWED_ORIGINS]
    )
    if not validate_origin(request, allowed):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Origin not allowed",
        )

    # If request is cookie-authenticated (i.e. has blog_session cookie),
    # CSRF check is strictly mandatory.
    has_session_cookie = current_settings.SESSION_COOKIE_NAME in request.cookies
    cookie_token = request.cookies.get(current_settings.CSRF_COOKIE_NAME)
    header_token = request.headers.get("x-csrf-token")

    # If there's a CSRF cookie or a session cookie, enforce match
    if has_session_cookie or cookie_token:
        if not cookie_token or not header_token:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Missing CSRF token in cookie or X-CSRF-Token header",
            )

        if not hmac.compare_digest(cookie_token, header_token):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF token mismatch",
            )
