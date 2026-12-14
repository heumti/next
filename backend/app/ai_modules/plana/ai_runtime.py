from dataclasses import dataclass
from typing import Optional

from openai import OpenAI
from sqlalchemy.orm import Session

from app.ai_modules.plana.models import Project
from app.core.config import get_settings
from app.core.service_model_specs import build_active_ai_config


@dataclass
class PlanaAIRuntime:
    mock: bool
    provider: str
    model: str
    client: Optional[OpenAI]


def get_plana_ai_runtime(core_db: Session, user_id: int) -> PlanaAIRuntime:
    """Resolve active provider/model/client for PLANA (app-16) from portal Model 설정."""
    settings = get_settings()
    active_cfg = build_active_ai_config(core_db, user_id, service_key="app-16")
    provider = active_cfg.provider
    model = (active_cfg.model or settings.OPENAI_DEFAULT_MODEL or "gpt-4o-mini").strip()

    if settings.OPENAI_MOCK_MODE:
        return PlanaAIRuntime(mock=True, provider=provider, model=model, client=None)

    if provider == "nvidia":
        api_key = (settings.NVIDIA_API_KEY or "").strip()
        base_url = (settings.NVIDIA_BASE_URL or "https://integrate.api.nvidia.com/v1").strip()
    elif provider == "custom":
        api_key = (settings.CUSTOM_AI_API_KEY or "").strip() or "custom-local-key"
        base_url = (
            (active_cfg.custom_base_url or settings.CUSTOM_AI_BASE_URL or "http://localhost:11434/v1").strip()
        )
    else:
        api_key = (settings.OPENAI_API_KEY or "").strip()
        base_url = (settings.OPENAI_BASE_URL or "").strip() or None

    if not api_key:
        return PlanaAIRuntime(mock=True, provider=provider, model=model, client=None)

    client_kwargs = {"api_key": api_key}
    if base_url:
        client_kwargs["base_url"] = base_url
    return PlanaAIRuntime(
        mock=False,
        provider=provider,
        model=model,
        client=OpenAI(**client_kwargs),
    )


def my_project(db: Session, project_id: int, user) -> Optional[Project]:
    return (
        db.query(Project)
        .filter(Project.id == project_id, Project.user_id == user.id)
        .first()
    )
