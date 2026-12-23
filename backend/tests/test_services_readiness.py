from types import SimpleNamespace


def _register_and_login(client, username: str) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": f"유저_{username}",
            "email": f"{username}@example.com",
            "password": "Password!123",
        },
    )
    assert res.status_code == 201
    login = client.post(
        "/api/auth/login",
        json={"username": username, "password": "Password!123"},
    )
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def test_services_readiness_reports_missing_provider_and_external_keys(client, monkeypatch):
    from app.routers import services as services_router

    headers = _register_and_login(client, "readiness_user")

    # Switch user provider to NVIDIA (with empty NVIDIA_API_KEY)
    sw = client.put(
        "/api/ai-settings/me",
        json={"provider": "nvidia", "model": "meta/llama-3.1-70b-instruct"},
        headers=headers,
    )
    assert sw.status_code == 200

    fake_settings = SimpleNamespace(
        OPENAI_MOCK_MODE=False,
        OPENAI_API_KEY="sk-live-fake",
        NVIDIA_API_KEY="",
        CUSTOM_AI_API_KEY="",
        CUSTOM_AI_BASE_URL="http://localhost:11434/v1",
        KAKAO_REST_API_KEY="",
        is_key_configured=lambda v: bool((v or "").strip()),
    )
    monkeypatch.setattr(services_router, "get_settings", lambda: fake_settings)
    monkeypatch.setattr(services_router, "_read_env_value", lambda _k: "")

    res = client.get("/api/services/readiness", headers=headers)
    assert res.status_code == 200
    data = res.json()["services"]

    # app-01 & app-19 warn about missing NVIDIA_API_KEY; app-01/02/09 also warn about missing CUSTOM_AI_API_KEY under NVIDIA
    assert any(i["code"] == "missing_nvidia_key" for i in data.get("app-01", []))
    assert any(i["code"] == "missing_custom_api_key" for i in data.get("app-01", []))
    assert any(i["code"] == "missing_custom_api_key" for i in data.get("app-02", []))
    assert any(i["code"] == "missing_custom_api_key" for i in data.get("app-09", []))
    assert any(i["code"] == "missing_nvidia_key" for i in data.get("app-19", []))
    # app-03 warns about missing DART_API_KEY & DATA_GO_KR_API_KEY
    assert any(i["code"] == "missing_stock_external_keys" for i in data.get("app-03", []))
    # app-05 warns about missing KAKAO_REST_API_KEY
    assert any(i["code"] == "missing_kakao_key" for i in data.get("app-05", []))
    # GreenWays and BuddyTrip are non-AI and share the optional public-data key.
    assert not any(i["code"] == "missing_nvidia_key" for i in data.get("next-greenways", []))
    assert any(i["code"] == "missing_greenways_key" for i in data.get("next-greenways", []))
    assert not any(i["code"] == "missing_nvidia_key" for i in data.get("next-buddytrip", []))
    assert any(i["code"] == "missing_buddytrip_key" for i in data.get("next-buddytrip", []))
    # next-pickit is non-AI and needs no external API key
    assert not data.get("next-pickit")
