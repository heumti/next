from typing import Any

from app.core.config import get_settings
from app.core.openai_client import get_openai_client


async def run_plana(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Portal registry entrypoint for PLANA (app-16) metadata & health checks."""
    client = get_openai_client()
    settings = get_settings()
    return {
        "ok": True,
        "provider": client.provider,
        "model": client.default_model,
        "mock": bool(settings.OPENAI_MOCK_MODE),
    }
