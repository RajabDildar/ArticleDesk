"""Authentication router providing Google login, session cookies, and logout."""

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from apps.api.auth.csrf import clear_csrf_cookie, generate_csrf_token, set_csrf_cookie
from apps.api.auth.google import GoogleAuthError, verify_google_credential
from apps.api.auth.sessions import (
    clear_session_cookie,
    create_session,
    revoke_session,
    set_session_cookie,
)
from apps.api.config import get_settings
from apps.api.db.models import User
from apps.api.dependencies import get_current_user, get_db, verify_csrf
from apps.api.schemas.auth import GoogleAuthRequest, UserResponse
from apps.api.schemas.errors import error_response
from apps.api.services.claim_service import claim_anonymous_runs

router = APIRouter(prefix="/auth", tags=["auth"])
settings = get_settings()


@router.post("/google", response_model=UserResponse)
def login_with_google(
    payload: GoogleAuthRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Authenticates a user via Google Identity Services ID token.
    Creates or retrieves the user record by Google `sub`.
    Claims any unowned runs matching the visitor's anonymous cookie.
    Issues opaque session cookie and CSRF cookie.
    """
    try:
        id_info = verify_google_credential(
            credential=payload.credential,
            client_id=settings.GOOGLE_CLIENT_ID,
        )
    except GoogleAuthError as e:
        raise error_response(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="unauthorized",
            message=str(e),
        )

    # Lookup or create user by google_sub
    stmt = select(User).where(User.google_sub == id_info.google_sub)
    user = db.scalar(stmt)
    if not user:
        user = User(
            google_sub=id_info.google_sub,
            email=id_info.email,
            display_name=id_info.display_name,
            avatar_url=id_info.avatar_url,
            is_admin=False,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
        # Update profile attributes if changed
        updated = False
        if id_info.display_name and user.display_name != id_info.display_name:
            user.display_name = id_info.display_name
            updated = True
        if id_info.avatar_url and user.avatar_url != id_info.avatar_url:
            user.avatar_url = id_info.avatar_url
            updated = True
        if updated:
            db.commit()
            db.refresh(user)

    # Claim anonymous runs if anonymous cookie is present
    anon_cookie = request.cookies.get(settings.ANONYMOUS_COOKIE_NAME)
    if anon_cookie:
        claim_anonymous_runs(db, anonymous_session_id=anon_cookie, user_id=user.id)

    # Create opaque session
    _session_row, raw_token = create_session(db, user_id=user.id)
    set_session_cookie(response, raw_token)

    # Rotate/issue CSRF cookie and expose token header for cross-origin SPAs
    csrf_token = generate_csrf_token()
    set_csrf_cookie(response, csrf_token)
    response.headers["X-CSRF-Token"] = csrf_token

    return user


@router.get("/csrf")
def get_csrf_token(request: Request, response: Response):
    """Issues or echoes the CSRF double-submit token cookie and header."""
    current_settings = get_settings()
    token = request.cookies.get(current_settings.CSRF_COOKIE_NAME)
    if not token:
        token = generate_csrf_token()
        set_csrf_cookie(response, token)
    response.headers["X-CSRF-Token"] = token
    return {"csrf_token": token}


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_csrf),
):
    """
    Terminates the active session and clears authentication and CSRF cookies.
    """
    raw_token = request.cookies.get(settings.SESSION_COOKIE_NAME)
    if raw_token:
        revoke_session(db, raw_token)

    clear_session_cookie(response)
    clear_csrf_cookie(response)
    return {"detail": "Logged out successfully"}


@router.get("/me", response_model=UserResponse)
def get_current_user_profile(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
):
    """Returns the authenticated user's profile details."""
    current_settings = get_settings()
    csrf_token = request.cookies.get(current_settings.CSRF_COOKIE_NAME)
    if not csrf_token:
        csrf_token = generate_csrf_token()
        set_csrf_cookie(response, csrf_token)
    response.headers["X-CSRF-Token"] = csrf_token
    return current_user
