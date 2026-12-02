import time
from datetime import datetime, timezone
from starlette.middleware.base import BaseHTTPMiddleware
from fastapi import Request

from app.core.database import AsyncSessionLocal, get_db
from app.models.admin import ApiRequestLog

SERVER_STARTED_AT = datetime.now(timezone.utc)


def get_uptime_seconds() -> float:
    return round((datetime.now(timezone.utc) - SERVER_STARTED_AT).total_seconds(), 1)


class ApiTelemetryMiddleware(BaseHTTPMiddleware):
    """Records real API request latency, status code, and route usage in PostgreSQL."""

    async def dispatch(self, request: Request, call_next):
        start = time.perf_counter()
        status_code = 500
        err_detail = None
        try:
            response = await call_next(request)
            status_code = response.status_code
            return response
        except Exception as exc:
            err_detail = str(exc)[:400]
            raise
        finally:
            latency_ms = round((time.perf_counter() - start) * 1000.0, 2)
            path = request.url.path
            # Skip preflight OPTIONS, health checks, and test runs with overridden DB dependencies
            is_test_override = bool(request.app.dependency_overrides.get(get_db))
            if (
                not is_test_override
                and request.method != "OPTIONS"
                and path.startswith("/api/v1")
                and not path.startswith("/api/v1/health")
            ):
                try:
                    async with AsyncSessionLocal() as db:
                        db.add(
                            ApiRequestLog(
                                method=request.method,
                                path=path[:240],
                                status_code=status_code,
                                latency_ms=latency_ms,
                                error_detail=err_detail,
                            )
                        )
                        await db.commit()
                except Exception:
                    # Never break API responses if telemetry log write fails (e.g., isolated test DB)
                    pass
