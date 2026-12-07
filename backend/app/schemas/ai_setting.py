from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator


ProviderType = Literal["openai", "nvidia", "custom"]


class ProviderCatalogItem(BaseModel):
    id: ProviderType
    label: str
    description: str
    env_key_name: str
    api_key_configured: bool
    default_base_url: str
    default_model: str
    image_model: str = ""
    vision_model: str = ""
    models: list[str]
    allows_custom_base_url: bool


class AISettingResponse(BaseModel):
    provider: ProviderType
    model: str
    custom_base_url: Optional[str] = None
    effective_base_url: str
    temperature: float
    mock_mode: bool
    providers: list[ProviderCatalogItem]


class AISettingUpdateRequest(BaseModel):
    provider: ProviderType
    model: str = Field(..., min_length=1, max_length=160)
    custom_base_url: Optional[str] = Field(default=None, max_length=300)
    temperature: float = Field(default=0.7, ge=0.0, le=2.0)

    @field_validator("model")
    @classmethod
    def strip_model(cls, v: str) -> str:
        val = (v or "").strip()
        if not val:
            raise ValueError("모델명을 입력해 주세요.")
        return val

    @field_validator("custom_base_url")
    @classmethod
    def validate_base_url(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        val = v.strip()
        if not val:
            return None
        if not (val.startswith("http://") or val.startswith("https://")):
            raise ValueError("사용자 설정 Base URL은 http:// 또는 https://로 시작해야 합니다.")
        return val
