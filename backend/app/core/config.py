from pathlib import Path
from functools import lru_cache
from typing import Literal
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
    # OpenAI와 같은 호출 방식을 쓰는 다른 제공자(엔비디아 NIM 등)로 바꿀 때 접속 주소를 넣습니다.
    # 비어 있으면 OpenAI 기본 주소. 예) 엔비디아: https://integrate.api.nvidia.com/v1
    OPENAI_BASE_URL: str = ""
    # chat_json이 JSON 형식을 받아 내는 방법 (제공자·모델마다 지원 범위가 달라서 고를 수 있게 함)
    #   schema      : 엄격한 JSON 스키마 강제 (OpenAI 구조화 출력, 가장 안전)
    #   json_object : "JSON 객체로만 답하기" 모드 + 지시문에 스키마 첨부 → 코드가 검사
    #   prompt      : 형식 옵션 없이 지시문만으로 요청 → 코드가 검사 (가장 넓게 호환)
    OPENAI_JSON_STRATEGY: Literal["schema", "json_object", "prompt"] = "schema"
    # 이미지 입력(vision_completion)에 쓸 모델. 비면 OPENAI_DEFAULT_MODEL을 씁니다 (gpt-4o-mini는 이미지도 읽음).
    # 글 전용 모델을 기본으로 쓰는 제공자(엔비디아 등)라면 이미지를 읽는 모델 이름을 따로 넣습니다.
    OPENAI_VISION_MODEL: str = ""

    # 외부 공공 데이터 (서비스 공통, 선택값)
    # 필수(OPENAI_API_KEY 등)와 달리 비어 있어도 서버가 뜨게 둡니다: 이 키를 쓰는 서비스만 필요하기 때문입니다.
    DART_API_KEY: str = ""  # opendart.fss.or.kr 인증키
    DATA_GO_KR_API_KEY: str = ""  # 공공데이터포털 서비스키 (금융위 시세 등)
    # true면 서비스가 실제 외부 API 대신 고정 샘플 데이터를 씁니다 (테스트·오프라인 개발용).
    EXTERNAL_DATA_MOCK_MODE: bool = False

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
