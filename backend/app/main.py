from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.core.logging import logger
from app.core.rate_limit import SlidingWindowRateLimiterMiddleware
from app.core.telemetry import ApiTelemetryMiddleware
from app.services.seed_service import ensure_default_users


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    logger.info("Starting %s (%s) API server", settings.APP_NAME, settings.APP_ENV)
    try:
        async with AsyncSessionLocal() as db:
            await ensure_default_users(db)
    except Exception as exc:
        logger.warning("Default user seed skipped during startup: %s", exc)
    yield
    logger.info("Shutting down %s API server", settings.APP_NAME)


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="VeriDrug — Molecule Intelligence AI API",
        description=(
            "Computational pharmaceutical research-support platform linking diseases, "
            "pathways, targets, compounds, RDKit/XGBoost DTI models, provenance-tracked "
            "knowledge graphs, and strict pre-2000 historical TB evaluation."
        ),
        version="1.0.0",
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(
        SlidingWindowRateLimiterMiddleware,
        max_requests_per_minute=settings.RATE_LIMIT_REQUESTS_PER_MINUTE,
    )
    app.add_middleware(ApiTelemetryMiddleware)

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        logger.exception("Unhandled error on %s %s: %s", request.method, request.url.path, exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "An internal server error occurred. Please check server logs."},
        )

    app.include_router(api_router, prefix=settings.API_V1_PREFIX)
    return app


app = create_app()
