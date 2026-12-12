import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from apps.api.config import get_settings

logger = logging.getLogger("blog_agent.api")
settings = get_settings()


def create_app(service_role: str | None = None) -> FastAPI:
    """Builds and configures the FastAPI application instance for the requested service role."""
    current_settings = get_settings()
    active_role = (service_role or current_settings.SERVICE_ROLE).strip().lower()
    if active_role not in ("full", "api", "executor"):
        raise ValueError(
            f"Unsupported SERVICE_ROLE '{active_role}'. Expected 'full', 'api', or 'executor'."
        )

    app = FastAPI(
        title="ArticleDesk API",
        version="3.0.0",
        description="FastAPI Backend for ArticleDesk Technical Article Generator",
    )

    @app.exception_handler(HTTPException)
    async def custom_http_exception_handler(request: Request, exc: HTTPException):
        if isinstance(exc.detail, dict) and "error" in exc.detail:
            return JSONResponse(
                status_code=exc.status_code,
                content=exc.detail,
                headers=exc.headers,
            )

        code_map = {
            400: "bad_request",
            401: "unauthorized",
            403: "forbidden",
            404: "not_found",
            409: "conflict",
            422: "validation_error",
            429: "too_many_requests",
            500: "internal_server_error",
            503: "service_unavailable",
        }
        code = code_map.get(exc.status_code, "error")
        message = str(exc.detail) if exc.detail else "An error occurred"
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": code,
                    "message": message,
                    "run_id": None,
                }
            },
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ):
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "validation_error",
                    "message": "Request validation failed",
                    "run_id": None,
                }
            },
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        logger.exception(
            "Unhandled server error processing %s %s", request.method, request.url.path
        )
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "internal_server_error",
                    "message": "An unexpected internal error occurred.",
                    "run_id": None,
                }
            },
        )

    allowed_origins = (
        current_settings.ALLOWED_ORIGINS
        if isinstance(current_settings.ALLOWED_ORIGINS, list)
        else [current_settings.ALLOWED_ORIGINS]
    )

    if active_role in ("full", "api"):
        from apps.api.routers import articles, auth, gallery, runs

        @app.middleware("http")
        async def prevent_caching_cookie_responses(request: Request, call_next):
            response = await call_next(request)
            if (
                "set-cookie" in response.headers
                and "cache-control" not in response.headers
            ):
                response.headers["Cache-Control"] = "private, no-store"
            return response

        app.add_middleware(
            CORSMiddleware,
            allow_origins=allowed_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
            expose_headers=["X-CSRF-Token"],
        )

        # Mount application routers
        app.include_router(auth.router)
        app.include_router(runs.router)
        app.include_router(gallery.router)
        app.include_router(articles.router)

    if active_role in ("full", "executor"):
        # Mount Inngest background execution endpoint
        import inngest.fast_api

        from apps.api.inngest import inngest_client, inngest_functions

        inngest.fast_api.serve(
            app,
            inngest_client,
            inngest_functions,
            serve_path="/api/inngest",
        )

    @app.get("/healthz", tags=["health"])
    def health_check():
        """Basic health check endpoint."""
        return {
            "status": "ok",
            "environment": current_settings.ENVIRONMENT,
            "role": active_role,
        }

    return app


app = create_app()
