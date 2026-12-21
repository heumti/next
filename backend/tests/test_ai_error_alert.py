"""Tests for centralized AI model failure error propagation across services."""
import os

os.environ["OPENAI_MOCK_MODE"] = "true"

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app


def _admin_headers(client: TestClient) -> dict[str, str]:
    settings = get_settings()
    resp = client.post(
        "/api/auth/login",
        json={"username": settings.ADMIN_USERNAME, "password": settings.ADMIN_PASSWORD},
    )
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_ai_app_router_returns_structured_failure_reason(monkeypatch):
    """When any service handler raises an AI error, /api/ai-apps/{slug}/run must return 502 with exact reason."""
    import app.routers.ai_apps as ai_apps_router

    async def _failing_handler(payload, user_id):
        raise RuntimeError("Invalid API key: sk-invalid (rate_limit_or_auth)")

    monkeypatch.setitem(ai_apps_router.SERVICE_HANDLERS, "app-18", _failing_handler)

    with TestClient(app) as client:
        headers = _admin_headers(client)
        res = client.post(
            "/api/ai-apps/app-18/run",
            json={"action": "generate_rule"},
            headers=headers,
        )
        assert res.status_code == 502
        detail = res.json()["detail"]
        assert "app-18" in detail
        assert "RuntimeError" in detail
        assert "Invalid API key: sk-invalid" in detail
