import time
from collections import defaultdict, deque
from fastapi import HTTPException, Request, status
from starlette.middleware.base import BaseHTTPMiddleware
from app.core.config import get_settings


class SlidingWindowRateLimiterMiddleware(BaseHTTPMiddleware):
    """Lightweight per-IP sliding window rate limiter for API protection."""

    def __init__(self, app, max_requests_per_minute: int | None = None):
        super().__init__(app)
        settings = get_settings()
        self.limit = max_requests_per_minute or settings.RATE_LIMIT_REQUESTS_PER_MINUTE
        self.buckets: dict[str, deque[float]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        if request.url.path.startswith("/api/v1/health") or request.method == "OPTIONS":
            return await call_next(request)

        client_ip = request.client.host if request.client else "unknown"
        now = time.monotonic()
        window_start = now - 60.0
        bucket = self.buckets[client_ip]
        while bucket and bucket[0] < window_start:
            bucket.popleft()

        if len(bucket) >= self.limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please slow down API requests.",
            )
        bucket.append(now)
        return await call_next(request)
