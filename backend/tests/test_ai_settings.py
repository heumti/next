from app.ai_modules.registry import SERVICE_HANDLERS
from app.core.openai_client import get_openai_client


def _register_and_login(client, username: str, email: str) -> dict[str, str]:
    reg = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": f"유저_{username}",
            "email": email,
            "password": "Password!123",
        },
    )
    assert reg.status_code == 201
    login = client.post(
        "/api/auth/login",
        json={"username": username, "password": "Password!123"},
    )
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def test_ai_settings_requires_auth(client):
    assert client.get("/api/ai-settings/me").status_code == 401
    assert (
        client.put(
            "/api/ai-settings/me",
            json={"provider": "openai", "model": "gpt-4o-mini"},
        ).status_code
        == 401
    )


def test_ai_settings_multi_provider_persistence_and_client_binding(client, monkeypatch):
    monkeypatch.setenv("NVIDIA_API_KEY", "nvapi-real-test-key-987654")
    monkeypatch.setenv("CUSTOM_AI_API_KEY", "custom-real-test-key-123456")

    from app.core.config import get_settings

    get_settings.cache_clear()

    headers_a = _register_and_login(client, "ai_user_a", "ai_user_a@example.com")
    headers_b = _register_and_login(client, "ai_user_b", "ai_user_b@example.com")

    # Default setting is openai and raw secrets must NEVER appear in response JSON
    res = client.get("/api/ai-settings/me", headers=headers_a)
    assert res.status_code == 200
    body_text = res.text
    assert "sk-pytest-mock-key" not in body_text
    assert "nvapi-real-test-key" not in body_text
    assert "custom-real-test-key" not in body_text

    data = res.json()
    assert data["provider"] == "openai"
    providers_by_id = {p["id"]: p for p in data["providers"]}
    assert set(providers_by_id.keys()) == {"openai", "nvidia", "custom"}
    assert providers_by_id["openai"]["api_key_configured"] is True
    assert providers_by_id["nvidia"]["api_key_configured"] is True
    assert providers_by_id["custom"]["api_key_configured"] is True

    # User A selects NVIDIA API
    upd_nv = client.put(
        "/api/ai-settings/me",
        headers=headers_a,
        json={
            "provider": "nvidia",
            "model": "meta/llama-3.3-70b-instruct",
            "temperature": 0.4,
        },
    )
    assert upd_nv.status_code == 200
    assert upd_nv.json()["provider"] == "nvidia"
    assert upd_nv.json()["model"] == "meta/llama-3.3-70b-instruct"

    # User B selects Custom API with invalid URL -> 422
    bad_custom = client.put(
        "/api/ai-settings/me",
        headers=headers_b,
        json={
            "provider": "custom",
            "model": "qwen2.5:14b",
            "custom_base_url": "ftp://invalid-scheme",
        },
    )
    assert bad_custom.status_code == 422

    # User B selects valid Custom API
    upd_custom = client.put(
        "/api/ai-settings/me",
        headers=headers_b,
        json={
            "provider": "custom",
            "model": "my-custom-vllm-model",
            "custom_base_url": "http://localhost:11434/v1",
            "temperature": 0.9,
        },
    )
    assert upd_custom.status_code == 200
    assert upd_custom.json()["provider"] == "custom"
    assert upd_custom.json()["effective_base_url"] == "http://localhost:11434/v1"

    # Verify per-user active AI config is injected automatically into AI app handlers
    async def echo_provider_handler(payload, user_id):
        ai = get_openai_client()
        reply = await ai.chat_completion([{"role": "user", "content": "hello"}])
        return {"provider": ai.provider, "model": ai.default_model, "reply": reply}

    prev_handler = SERVICE_HANDLERS.get("app-01")
    SERVICE_HANDLERS["app-01"] = echo_provider_handler
    try:
        r_a = client.post("/api/ai-apps/app-01/run", headers=headers_a, json={})
        assert r_a.status_code == 200
        assert r_a.json()["result"]["provider"] == "nvidia"
        assert r_a.json()["result"]["model"] == "meta/llama-3.3-70b-instruct"
        assert "[Mock:nvidia:meta/llama-3.3-70b-instruct]" in r_a.json()["result"]["reply"]

        r_b = client.post("/api/ai-apps/app-01/run", headers=headers_b, json={})
        assert r_b.status_code == 200
        assert r_b.json()["result"]["provider"] == "custom"
        assert r_b.json()["result"]["model"] == "my-custom-vllm-model"
        assert "[Mock:custom:my-custom-vllm-model]" in r_b.json()["result"]["reply"]
    finally:
        if prev_handler is None:
            SERVICE_HANDLERS.pop("app-01", None)
        else:
            SERVICE_HANDLERS["app-01"] = prev_handler
        get_settings.cache_clear()
