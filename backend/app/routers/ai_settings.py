from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import get_current_user
from app.db.database import get_db
from app.models.ai_setting import UserAISetting
from app.models.user import User
from app.schemas.ai_setting import AISettingResponse, AISettingUpdateRequest

router = APIRouter(prefix="/api/ai-settings", tags=["AI Settings"])


def _resolve_effective_base_url(
    provider: str,
    custom_base_url: str | None,
    catalog_by_id: dict[str, dict],
) -> str:
    if provider == "custom" and custom_base_url:
        return custom_base_url
    return catalog_by_id[provider]["default_base_url"]


def _build_setting_response(record: UserAISetting | None) -> AISettingResponse:
    settings = get_settings()
    catalog = settings.get_provider_catalog()
    catalog_by_id = {item["id"]: item for item in catalog}

    if record is None:
        provider = "openai"
        model = settings.OPENAI_DEFAULT_MODEL
        custom_base_url = settings.CUSTOM_AI_BASE_URL.strip() or "http://localhost:11434/v1"
        temperature = 0.7
    else:
        provider = record.provider if record.provider in catalog_by_id else "openai"
        model = record.model
        custom_base_url = record.custom_base_url
        temperature = record.temperature

    return AISettingResponse(
        provider=provider,
        model=model,
        custom_base_url=custom_base_url,
        effective_base_url=_resolve_effective_base_url(provider, custom_base_url, catalog_by_id),
        temperature=temperature,
        mock_mode=settings.OPENAI_MOCK_MODE,
        providers=catalog,
    )


@router.get("/me", response_model=AISettingResponse)
def get_my_ai_settings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    record = (
        db.query(UserAISetting)
        .filter(UserAISetting.user_id == current_user.id)
        .first()
    )
    return _build_setting_response(record)


@router.put("/me", response_model=AISettingResponse)
def update_my_ai_settings(
    payload: AISettingUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    record = (
        db.query(UserAISetting)
        .filter(UserAISetting.user_id == current_user.id)
        .first()
    )

    resolved_custom_url = payload.custom_base_url
    if payload.provider == "custom" and not resolved_custom_url:
        resolved_custom_url = settings.CUSTOM_AI_BASE_URL.strip() or "http://localhost:11434/v1"

    if record is None:
        record = UserAISetting(
            user_id=current_user.id,
            provider=payload.provider,
            model=payload.model,
            custom_base_url=resolved_custom_url,
            temperature=payload.temperature,
        )
        db.add(record)
    else:
        record.provider = payload.provider
        record.model = payload.model
        if payload.provider == "custom" or payload.custom_base_url is not None:
            record.custom_base_url = resolved_custom_url
        record.temperature = payload.temperature
        record.updated_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(record)
    return _build_setting_response(record)
