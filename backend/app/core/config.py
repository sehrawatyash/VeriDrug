from functools import lru_cache
from pathlib import Path
from typing import List
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]  # backend/
REPO_ROOT = BASE_DIR.parent


def _to_asyncpg_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://"):]
    elif url.startswith("postgresql+psycopg://"):
        url = "postgresql+asyncpg://" + url[len("postgresql+psycopg://"):]

    parsed = urlparse(url)
    if parsed.query:
        params = []
        for k, v in parse_qsl(parsed.query, keep_blank_values=True):
            if k == "sslmode":
                params.append(("ssl", v))
            elif k == "channel_binding":
                continue
            else:
                params.append((k, v))
        parsed = parsed._replace(query=urlencode(params))
        url = urlunparse(parsed)
    return url


def _to_psycopg_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    elif url.startswith("postgresql+asyncpg://"):
        url = "postgresql+psycopg://" + url[len("postgresql+asyncpg://"):]
    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "VeriDrug"
    APP_ENV: str = "development"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = "postgresql+asyncpg://yash@localhost:5432/veridrug"
    SYNC_DATABASE_URL: str = ""
    POSTGRES_URL: str = ""
    POSTGRES_URL_NON_POOLING: str = ""
    TEST_DATABASE_URL: str = "postgresql+asyncpg://yash@localhost:5432/veridrug_test"

    SECRET_KEY: str = "dev-insecure-change-me-before-deployment-64-chars-minimum"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 120
    RATE_LIMIT_REQUESTS_PER_MINUTE: int = 180

    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    SCIENTIFIC_API_USER_AGENT: str = "VeriDrug-ResearchPlatform/1.0 (computational-pharmacology)"
    SCIENTIFIC_API_TIMEOUT_SECONDS: int = 12
    ENABLE_EXTERNAL_LIVE_APIS: bool = True

    HISTORICAL_TB_CUTOFF_DATE: str = "1999-12-31"
    ENABLE_ESM2_EMBEDDINGS: bool = False

    @property
    def async_database_url(self) -> str:
        raw = self.DATABASE_URL or self.POSTGRES_URL_NON_POOLING or self.POSTGRES_URL
        if "localhost" in raw and (self.POSTGRES_URL_NON_POOLING or self.POSTGRES_URL):
            raw = self.POSTGRES_URL_NON_POOLING or self.POSTGRES_URL
        return _to_asyncpg_url(raw)

    @property
    def sync_database_url(self) -> str:
        if self.SYNC_DATABASE_URL and not (
            "localhost" in self.SYNC_DATABASE_URL and (self.POSTGRES_URL_NON_POOLING or self.POSTGRES_URL or "localhost" not in self.DATABASE_URL)
        ):
            return _to_psycopg_url(self.SYNC_DATABASE_URL)
        raw = self.POSTGRES_URL_NON_POOLING or self.DATABASE_URL or self.POSTGRES_URL
        if "localhost" in raw and (self.POSTGRES_URL_NON_POOLING or self.POSTGRES_URL):
            raw = self.POSTGRES_URL_NON_POOLING or self.POSTGRES_URL
        return _to_psycopg_url(raw)

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
