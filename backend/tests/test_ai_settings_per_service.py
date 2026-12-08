def _register_and_login(client, username: str) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": "멀티모델유저",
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


def test_per_service_multi_model_overrides_work_across_services(client):
    headers = _register_and_login(client, "per_service_multi_model")

    # 1) Initial GET returns service_specs including 2-model services (app-01, app-02)
    init = client.get("/api/ai-settings/me", headers=headers)
    assert init.status_code == 200
    data = init.json()
    specs_by_key = {s["service_key"]: s for s in data["service_specs"]}
    assert len(specs_by_key["app-01"]["slots"]) == 2
    assert {sl["slot_key"] for sl in specs_by_key["app-01"]["slots"]} == {"text", "image"}
    assert len(specs_by_key["app-02"]["slots"]) == 2
    assert {sl["slot_key"] for sl in specs_by_key["app-02"]["slots"]} == {"vision", "text"}

    # 2) Configure DIFFERENT providers & models per service & per slot:
    #    - Global default: openai / gpt-4o-mini
    #    - app-01 (2 models): text -> custom / solar-open-100b, image -> nvidia / Qwen-Image
    #    - app-02 (2 models): vision -> custom / qwen3-vl-32b, text -> openai / gpt-4o
    #    - app-05 (1 model): text -> custom / solar-open-100b
    upd = client.put(
        "/api/ai-settings/me",
        json={
            "provider": "openai",
            "model": "gpt-4o-mini",
            "temperature": 0.6,
            "service_models": {
                "app-01": {
                    "text": {"provider": "custom", "model": "solar-open-100b"},
                    "image": {"provider": "nvidia", "model": "Qwen-Image"},
                },
                "app-02": {
                    "vision": {"provider": "custom", "model": "qwen3-vl-32b"},
                    "text": {"provider": "openai", "model": "gpt-4o"},
                },
                "app-05": {
                    "text": {"provider": "custom", "model": "solar-open-100b"},
                },
            },
        },
        headers=headers,
    )
    assert upd.status_code == 200
    u_data = upd.json()
    u_specs = {s["service_key"]: {sl["slot_key"]: sl for sl in s["slots"]} for s in u_data["service_specs"]}
    assert u_specs["app-01"]["text"]["effective_provider"] == "custom"
    assert u_specs["app-01"]["text"]["effective_model"] == "solar-open-100b"
    assert u_specs["app-01"]["image"]["effective_provider"] == "nvidia"
    assert u_specs["app-01"]["image"]["effective_model"] == "Qwen-Image"
    assert u_specs["app-02"]["vision"]["effective_provider"] == "custom"
    assert u_specs["app-02"]["vision"]["effective_model"] == "qwen3-vl-32b"
    assert u_specs["app-05"]["text"]["effective_provider"] == "custom"
    assert u_specs["app-05"]["text"]["effective_model"] == "solar-open-100b"

    # 3) Verify actual service endpoints resolve those exact per-service models
    s1 = client.post("/api/ai-apps/app-01/run", json={"action": "list_projects"}, headers=headers)
    assert s1.status_code == 200
    ai1 = s1.json()["result"]["active_ai"]
    assert ai1 == {
        "provider": "custom",
        "story_model": "solar-open-100b",
        "image_provider": "nvidia",
        "image_model": "Qwen-Image",
    }

    s2 = client.post("/api/ai-apps/app-02/run", json={"action": "list_artworks"}, headers=headers)
    assert s2.status_code == 200
    r2 = s2.json()["result"]
    assert r2["provider"] == "custom"
    assert r2["vision_model"] == "qwen3-vl-32b"
    assert r2["text_provider"] == "openai"
    assert r2["text_model"] == "gpt-4o"

    s5 = client.post("/api/ai-apps/app-05/run", json={"action": "list_items"}, headers=headers)
    assert s5.status_code == 200
    assert s5.json()["result"]["provider"] == "custom"
    assert s5.json()["result"]["model"] == "solar-open-100b"


def test_openai_per_service_optimal_defaults(client):
    headers = _register_and_login(client, "openai_defaults_user")
    res = client.get("/api/ai-settings/me", headers=headers)
    assert res.status_code == 200
    body = res.json()

    # OpenAI global default is gpt-6-luna with gpt-6.1-terra selectable; Storybook image is gpt-image-2.5-flare
    assert body["provider"] == "openai"
    assert body["model"] == "gpt-6-luna"
    openai_meta = next(p for p in body["providers"] if p["id"] == "openai")
    assert openai_meta["default_model"] == "gpt-6-luna"
    assert openai_meta["models"] == ["gpt-6-luna", "gpt-6.1-terra"]
    assert openai_meta["image_model"] == "gpt-image-2.5-flare"

    specs = {
        s["service_key"]: {sl["slot_key"]: sl["effective_model"] for sl in s["slots"]}
        for s in body["service_specs"]
    }

    assert specs["app-01"]["text"] == "gpt-6-luna"
    assert specs["app-01"]["image"] == "gpt-image-2.5-flare"
    assert specs["app-02"]["vision"] == "gpt-6-luna"
    assert specs["app-02"]["text"] == "gpt-6-luna"
    assert specs["app-03"]["text"] == "gpt-6-luna"
    assert specs["app-04"]["text"] == "gpt-6-luna"
    assert specs["app-05"]["text"] == "gpt-6-luna"
    assert specs["assistant"]["text"] == "gpt-6-luna"

    # Runtime endpoints match the exact OpenAI defaults
    s1 = client.post("/api/ai-apps/app-01/run", json={"action": "list_projects"}, headers=headers)
    assert s1.status_code == 200
    assert s1.json()["result"]["active_ai"]["story_model"] == "gpt-6-luna"
    assert s1.json()["result"]["active_ai"]["image_model"] == "gpt-image-2.5-flare"

    s5 = client.post("/api/ai-apps/app-05/run", json={"action": "list_items"}, headers=headers)
    assert s5.status_code == 200
    assert s5.json()["result"]["model"] == "gpt-6-luna"

    # Switching OpenAI model to selectable gpt-6.1-terra applies cleanly while keeping gpt-image-2.5-flare
    upd = client.put(
        "/api/ai-settings/me",
        json={"provider": "openai", "model": "gpt-6.1-terra", "temperature": 0.7},
        headers=headers,
    )
    assert upd.status_code == 200
    upd_specs = {
        s["service_key"]: {sl["slot_key"]: sl["effective_model"] for sl in s["slots"]}
        for s in upd.json()["service_specs"]
    }
    assert upd_specs["app-01"]["text"] == "gpt-6.1-terra"
    assert upd_specs["app-01"]["image"] == "gpt-image-2.5-flare"
    assert upd_specs["app-02"]["vision"] == "gpt-6.1-terra"
    assert upd_specs["app-04"]["text"] == "gpt-6.1-terra"
    assert upd_specs["app-05"]["text"] == "gpt-6.1-terra"
