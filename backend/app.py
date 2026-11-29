"""The API. `create_app()` only builds it: starting up (migrations, import, cleanup) is `python -m cli start`."""

from __future__ import annotations

import logging
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError
from starlette.exceptions import HTTPException

import routes_admin
import routes_public
import settings

logger = logging.getLogger(__name__)


def create_app() -> FastAPI:
    if not settings.SECRET_KEY:
        raise RuntimeError('SECRET_KEY is not set')
    # No Swagger UI (it loads scripts from a CDN); the machine-readable description is enough.
    app = FastAPI(title='Zitatdatenbank API', docs_url=None, redoc_url=None, openapi_url='/api/v1/openapi.json')
    app.include_router(routes_public.health_router)
    app.include_router(routes_public.router)
    app.include_router(routes_admin.auth)
    app.include_router(routes_admin.router)

    @app.exception_handler(HTTPException)
    def http_error(request: Request, exc: HTTPException) -> JSONResponse:
        """Every error is `{"error": "<key>"}` (some with a "detail"): the key a route raised, or the
        status in snake case."""
        phrase = HTTPStatus(exc.status_code).phrase
        error = exc.detail if exc.detail != phrase else phrase.lower().replace(' ', '_')
        body = error if isinstance(error, dict) else {'error': error}
        return JSONResponse(body, exc.status_code, headers=exc.headers)

    @app.exception_handler(RequestValidationError)
    def invalid(request: Request, exc: RequestValidationError) -> JSONResponse:
        # The field each error is about: the last step of its path that names something.
        fields = sorted({str([step for step in error['loc'] if step != '[key]'][-1]) for error in exc.errors()})
        return JSONResponse({'error': 'invalid', 'fields': fields}, 422)

    @app.exception_handler(OperationalError)
    def database_down(request: Request, exc: OperationalError) -> JSONResponse:
        logger.error('Database error: %s', exc)
        if request.url.path == '/health':
            return JSONResponse({'status': 'error', 'checks': {'database': 'error'}}, 503)
        return JSONResponse({'error': 'database_unavailable'}, 503)

    return app
