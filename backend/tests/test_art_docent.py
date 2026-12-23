import base64

from app.core.config import get_settings


def _register_and_login(client, username: str) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": "도슨트유저",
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


def test_art_docent_lists_10_masterpieces_and_switches_vision_models_by_provider(client):
    headers = _register_and_login(client, "docent_models_user")
    settings = get_settings()

    # 1) List 10 downloaded famous paintings (default provider = openai -> OpenAI default model)
    list_res = client.post(
        "/api/ai-apps/app-02/run",
        json={"action": "list_artworks"},
        headers=headers,
    )
    assert list_res.status_code == 200
    result = list_res.json()["result"]
    assert len(result["artworks"]) == 10
    assert all(a["file_available"] is True for a in result["artworks"])
    assert result["provider"] == "openai"
    assert result["vision_model"] == settings.OPENAI_DEFAULT_MODEL

    # 2) Explain a masterpiece with OpenAI -> uses OpenAI default model
    exp_openai = client.post(
        "/api/ai-apps/app-02/run",
        json={
            "action": "explain_image",
            "artwork_id": "starry-night",
            "style": "docent",
            "question": "밤하늘 소용돌이 표현의 의미는?",
        },
        headers=headers,
    )
    assert exp_openai.status_code == 200
    r_openai = exp_openai.json()["result"]
    assert r_openai["provider"] == "openai"
    assert r_openai["vision_model"] == settings.OPENAI_DEFAULT_MODEL
    assert r_openai["artwork"]["title_ko"] == "별이 빛나는 밤"
    assert len(r_openai["sections"]) >= 4
    assert "밤하늘 소용돌이" in r_openai["explanation"]

    # 3) Switch provider to NVIDIA -> uses google/paligemma (NVIDIA VLM endpoint)
    sw_nv = client.put(
        "/api/ai-settings/me",
        json={
            "provider": "nvidia",
            "model": "meta/llama-3.1-70b-instruct",
            "temperature": 0.5,
        },
        headers=headers,
    )
    assert sw_nv.status_code == 200
    nv_specs = {
        s["service_key"]: {sl["slot_key"]: sl["effective_model"] for sl in s["slots"]}
        for s in sw_nv.json()["service_specs"]
    }
    assert nv_specs["app-02"]["vision"] == "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"

    exp_nv = client.post(
        "/api/ai-apps/app-02/run",
        json={"action": "explain_image", "artwork_id": "mona-lisa", "style": "easy"},
        headers=headers,
    )
    assert exp_nv.status_code == 200
    r_nv = exp_nv.json()["result"]
    assert r_nv["provider"] == "nvidia"
    assert r_nv["vision_model"] == "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"
    assert r_nv["artwork"]["title_ko"] == "모나리자"

    # 4) Switch provider to Custom -> uses qwen3-vl-32b
    sw_custom = client.put(
        "/api/ai-settings/me",
        json={
            "provider": "custom",
            "model": "llama3.2",
            "custom_base_url": "http://localhost:11434/v1",
            "temperature": 0.5,
        },
        headers=headers,
    )
    assert sw_custom.status_code == 200

    exp_custom = client.post(
        "/api/ai-apps/app-02/run",
        json={"action": "explain_image", "artwork_id": "great-wave", "style": "expert"},
        headers=headers,
    )
    assert exp_custom.status_code == 200
    r_custom = exp_custom.json()["result"]
    assert r_custom["provider"] == "custom"
    assert r_custom["vision_model"] == "qwen3-vl-32b"
    assert r_custom["artwork"]["title_ko"] == "가나가와 해변의 높은 파도 아래"


def test_art_docent_custom_image_upload_and_validation(client):
    headers = _register_and_login(client, "docent_upload_user")

    # 1x1 valid PNG data URI
    tiny_png = base64.b64encode(
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc`\x00\x00\x00"
        b"\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82"
    ).decode("ascii")

    res = client.post(
        "/api/ai-apps/app-02/run",
        json={
            "action": "explain_image",
            "image_data_url": f"data:image/png;base64,{tiny_png}",
            "custom_title": "내가 그린 풍경화",
            "style": "story",
        },
        headers=headers,
    )
    assert res.status_code == 200
    data = res.json()["result"]
    assert data["custom_title"] == "내가 그린 풍경화"
    assert "내가 그린 풍경화" in data["explanation"]

    # Invalid artwork_id -> 404
    bad_art = client.post(
        "/api/ai-apps/app-02/run",
        json={"action": "explain_image", "artwork_id": "non-existent"},
        headers=headers,
    )
    assert bad_art.status_code == 404

    # Invalid image payload -> 400
    bad_img = client.post(
        "/api/ai-apps/app-02/run",
        json={"action": "explain_image", "image_data_url": "not-an-image"},
        headers=headers,
    )
    assert bad_img.status_code == 400


def test_art_docent_engine_helpers_non_mock_and_error_branches(client, monkeypatch):
    import asyncio
    from app.ai_modules.art_docent import docent_engine, handler as ad_handler
    from app.core.openai_client import NvidiaServiceError

    # _has_hangul & _parse_sections_from_text
    assert docent_engine._has_hangul("안녕하세요") is True
    assert docent_engine._has_hangul("Starry Night") is False
    assert docent_engine._parse_sections_from_text("   ") == []
    json_secs = docent_engine._parse_sections_from_text(
        '```json\n{"sections":[{"title":"개요","content":"별밤"},{"title":"","content":"skip"}]}\n```'
    )
    assert json_secs == [{"title": "개요", "content": "별밤"}]
    md_secs = docent_engine._parse_sections_from_text(
        "### 작품 한눈에 보기\n밤하늘이 인상적입니다.\n**핵심 포인트**\n색채 대비가 강합니다."
    )
    assert len(md_secs) == 2
    assert md_secs[0]["title"] == "작품 한눈에 보기"
    assert docent_engine._parse_sections_from_text("bad {json") == [{"title": "AI 그림 해설", "content": "bad {json"}]

    # Non-mock PaliGemma English caption -> Korean enrichment (fake client, zero real API calls)
    class _FakePaliClient:
        vision_model = "google/paligemma"
        vision_provider = "nvidia"
        provider = "nvidia"
        default_model = "meta/llama"

        async def vision_completion(self, **kwargs):
            return {
                "is_mock": False,
                "provider": "nvidia",
                "vision_model": "google/paligemma",
                "text": "A swirling night sky over a quiet village.",
            }

        async def chat_completion(self, **kwargs):
            return "### 작품 한눈에 보기\n고요한 마을 위 소용돌이치는 밤하늘입니다."

    monkeypatch.setattr(docent_engine, "get_openai_client", lambda: _FakePaliClient())
    res = asyncio.run(
        docent_engine.explain_artwork_with_vision(
            image_data_url="data:image/png;base64,AA==",
            artwork=None,
            custom_title="테스트 그림",
            style="docent",
            question="붓터치는 어떤가요?",
        )
    )
    assert "PaliGemma 원문 시각 관찰" in res["explanation"]
    assert len(res["sections"]) >= 2

    # PaliGemma enrichment failure still returns raw caption cleanly
    class _FakePaliFailEnrich(_FakePaliClient):
        async def chat_completion(self, **kwargs):
            raise RuntimeError("enrich down")

    monkeypatch.setattr(docent_engine, "get_openai_client", lambda: _FakePaliFailEnrich())
    res_raw = asyncio.run(
        docent_engine.explain_artwork_with_vision(
            image_data_url="data:image/png;base64,AA==",
            artwork=None,
            style="docent",
        )
    )
    assert "swirling night sky" in res_raw["explanation"]

    # Handler branches: oversized image (400), unsupported action (400), FileNotFoundError (500), NvidiaServiceError (502/503)
    headers = _register_and_login(client, "docent_err_user")
    huge = "data:image/png;base64," + ("A" * (8 * 1024 * 1024 + 10))
    assert client.post("/api/ai-apps/app-02/run", json={"action": "explain_image", "image_data_url": huge}, headers=headers).status_code == 400
    assert client.post("/api/ai-apps/app-02/run", json={"action": "unknown_action"}, headers=headers).status_code == 400

    monkeypatch.setattr(ad_handler, "load_masterpiece_data_url", lambda aid: (_ for _ in ()).throw(FileNotFoundError("no file")))
    assert client.post("/api/ai-apps/app-02/run", json={"action": "explain_image", "artwork_id": "starry-night"}, headers=headers).status_code == 500

    async def _raise_nv(**kwargs):
        raise NvidiaServiceError("nvidia down", is_transient=True)

    monkeypatch.setattr(ad_handler, "explain_artwork_with_vision", _raise_nv)
    assert client.post("/api/ai-apps/app-02/run", json={"action": "explain_image", "image_data_url": "data:image/png;base64,AA=="}, headers=headers).status_code == 502
