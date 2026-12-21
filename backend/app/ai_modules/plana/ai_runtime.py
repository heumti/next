import os
from dataclasses import dataclass
from typing import Optional

from openai import OpenAI
from sqlalchemy.orm import Session

from app.ai_modules.plana.models import Project
from app.core.config import ENV_FILE, get_settings
from app.core.service_model_specs import build_active_ai_config


@dataclass
class PlanaAIRuntime:
    mock: bool
    provider: str
    model: str
    client: Optional[OpenAI]


# ---------------------------------------------------------
# PLANA 전용 키 (backend/.env)
#   PLANA_OPENAI_API_KEY   : 비우면 OPENAI_API_KEY
#   PLANA_OPENAI_MODEL     : 비우면 포털 모델 설정 → OPENAI_DEFAULT_MODEL
#   PLANA_OPENAI_MOCK_MODE : true 면 PLANA 만 모의 응답 (OPENAI_MOCK_MODE=true 면 항상 모의 응답)
#   PLANA_SECRET_KEY       : 포털 로그인은 JWT_SECRET_KEY 를 써서 지금은 쓰지 않아요
# ---------------------------------------------------------
def _read_env_file() -> dict[str, str]:
    values: dict[str, str] = {}
    try:
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            values[k.strip()] = v.strip().strip('"').strip("'")
    except OSError:
        pass
    return values


def plana_env(name: str) -> str:
    """환경변수에 이름이 있으면(빈 값이어도) 그것을, 없으면 backend/.env 값을 써요."""
    if name in os.environ:
        return (os.environ[name] or "").strip()
    return (_read_env_file().get(name, "") or "").strip()


def plana_mock_mode(settings=None) -> bool:
    settings = settings or get_settings()
    if settings.OPENAI_MOCK_MODE:
        return True
    return plana_env("PLANA_OPENAI_MOCK_MODE").lower() in ("true", "1", "yes", "on")


def plana_openai_model(fallback: str) -> str:
    return plana_env("PLANA_OPENAI_MODEL") or fallback


def plana_openai_api_key(settings=None) -> str:
    settings = settings or get_settings()
    return plana_env("PLANA_OPENAI_API_KEY") or (settings.OPENAI_API_KEY or "").strip()


def get_plana_ai_runtime(core_db: Session, user_id: int) -> PlanaAIRuntime:
    """Resolve active provider/model/client for PLANA (app-16) from portal Model 설정."""
    settings = get_settings()
    active_cfg = build_active_ai_config(core_db, user_id, service_key="app-16")
    provider = active_cfg.provider
    model = (active_cfg.model or settings.OPENAI_DEFAULT_MODEL or "gpt-4o-mini").strip()
    if provider not in ("nvidia", "custom"):
        model = plana_openai_model(model)

    if plana_mock_mode(settings):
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
        api_key = plana_openai_api_key(settings)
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
