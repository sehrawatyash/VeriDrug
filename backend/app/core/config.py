from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]  # backend/
REPO_ROOT = BASE_DIR.parent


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
    SYNC_DATABASE_URL: str = "postgresql+psycopg://yash@localhost:5432/veridrug"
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
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
