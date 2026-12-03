from pathlib import Path
from functools import lru_cache
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BACKEND_DIR / ".env"

PLACEHOLDER_PREFIXES = ("change-this-", "sk-your-openai-api-key-here")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Required secrets (no default fallback allowed)
    OPENAI_API_KEY: str
    JWT_SECRET_KEY: str
    ADMIN_PASSWORD: str

    # OpenAI configuration
    OPENAI_DEFAULT_MODEL: str = "gpt-4o-mini"
    OPENAI_MOCK_MODE: bool = False

    # Database
    DATABASE_URL: str = "sqlite:///./app.db"

    # JWT
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    # Initial Admin account seeding
    ADMIN_USERNAME: str = "admin"
    ADMIN_NAME: str = "시스템관리자"
    ADMIN_EMAIL: str = "admin@example.com"

    # Recommendation weights & session limits
    REC_WEIGHT_CLICK: float = 0.5
    REC_WEIGHT_DURATION: float = 0.5
    MAX_SESSION_DURATION_SECONDS: int = 3600

    # CORS
    CORS_ORIGINS: str = "http://localhost:5173"

    # 테스트 전용: 코어 회귀 테스트가 쓰는 fixture 서비스(fx-01~fx-08) 시딩 여부.
    # pytest(conftest)와 Playwright(webServer env)에서만 true로 켭니다.
    ENABLE_TEST_FIXTURE_SERVICES: bool = False

    @field_validator("OPENAI_API_KEY", "JWT_SECRET_KEY", "ADMIN_PASSWORD")
    @classmethod
    def validate_required_secret(cls, v: str, info) -> str:
        val = (v or "").strip()
        if not val:
            raise ValueError(f"{info.field_name} must be set and non-empty in .env")
        for prefix in PLACEHOLDER_PREFIXES:
            if val.startswith(prefix):
                raise ValueError(
                    f"{info.field_name} still uses a placeholder value from .env-example"
                )
        return val

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
