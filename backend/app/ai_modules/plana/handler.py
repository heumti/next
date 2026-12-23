from typing import Any

from app.ai_modules.plana.ai_runtime import plana_mock_mode, plana_openai_model
from app.core.config import get_settings
from app.core.openai_client import get_openai_client


async def run_plana(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Portal registry entrypoint for PLANA (app-16) metadata & health checks."""
    client = get_openai_client()
    settings = get_settings()
    return {
        "ok": True,
        "provider": client.provider,
        "model": plana_openai_model(client.default_model) if client.provider == "openai" else client.default_model,
        "mock": plana_mock_mode(settings),
    }
