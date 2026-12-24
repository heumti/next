from types import SimpleNamespace

from app.services import dependency_health


class _FakeResponse:
    def __init__(self, status_code=200, text="", json_data=None):
        self.status_code = status_code
        self._text = text
        self._json = json_data

    @property
    def text(self):
        return self._text

    def json(self):
        if self._json is None:
            raise ValueError("not json")
        return self._json


def test_health_check_skips_external_in_mock_mode(client, monkeypatch):
    dependency_health.clear_dependency_health_cache()
    called = []
    monkeypatch.setattr(dependency_health.httpx, "get", lambda *a, **k: called.append(a))

    res = client.post(
        "/api/auth/register",
        json={"username": "hc_user", "name": "점검", "email": "hc_user@example.com", "password": "Password!123"},
    )
    assert res.status_code == 201
    token = client.post("/api/auth/login", json={"username": "hc_user", "password": "Password!123"}).json()["access_token"]

    hc = client.get("/api/services/health-check?force=true", headers={"Authorization": f"Bearer {token}"})
    assert hc.status_code == 200
    body = hc.json()
    assert called == []  # No external network calls in mock mode
    db_check = next(c for c in body["checks"] if c["id"] == "database")
    assert db_check["status"] == "ok"


def test_health_check_detects_per_dataset_public_data_and_api_failures(monkeypatch):
    dependency_health.clear_dependency_health_cache()
    fake_settings = SimpleNamespace(
        OPENAI_MOCK_MODE=False,
        OPENAI_API_KEY="sk-test",
        OPENAI_IMAGE_MODEL="gpt-image-2.5-flare",
        CUSTOM_AI_BASE_URL="https://custom.example.com/v1",
        CUSTOM_AI_API_KEY="c-test",
        CUSTOM_AI_IMAGE_MODEL="Qwen-Image",
        is_key_configured=lambda v: bool((v or "").strip()),
    )
    monkeypatch.setattr(dependency_health, "get_settings", lambda: fake_settings)
    monkeypatch.setenv("EXTERNAL_DATA_MOCK_MODE", "false")
    monkeypatch.setenv("KAKAO_REST_API_KEY", "k-test")
    monkeypatch.setenv("DART_API_KEY", "d-test")
    monkeypatch.setenv("DATA_GO_KR_API_KEY", "s-test")
    monkeypatch.setenv("PUBLIC_DATA_API_KEY", "p-test")

    def fake_get(url, params=None, headers=None, timeout=3.0):
        if "api.openai.com/v1/models/" in url:
            return _FakeResponse(404, json_data={"error": {"message": "model not found"}})
        if "custom.example.com/v1/models" in url:
            return _FakeResponse(200, json_data={"data": [{"id": "Qwen-Image"}]})
        if "dapi.kakao.com" in url:
            return _FakeResponse(403, json_data={"message": "NotAuthorizedError"})
        if "opendart.fss.or.kr" in url:
            return _FakeResponse(200, json_data={"status": "010", "message": "등록되지 않은 인증키입니다."})
        if "GetStockSecuritiesInfoService" in url:
            return _FakeResponse(200, json_data={"response": {"header": {"resultCode": "00", "resultMsg": "NORMAL SERVICE."}}})
        if "Durunubi" in url:
            return _FakeResponse(200, json_data={"response": {"header": {"resultCode": "00", "resultMsg": "OK"}}})
        if "KorPetTourService2" in url:
            return _FakeResponse(200, text="<OpenAPI_ServiceResponse><errMsg>SERVICE_ACCESS_DENIED_ERROR</errMsg></OpenAPI_ServiceResponse>")
        return _FakeResponse(200, json_data={"response": {"header": {"resultCode": "00", "resultMsg": "OK"}}})

    monkeypatch.setattr(dependency_health.httpx, "get", fake_get)

    res = dependency_health.run_dependency_health_checks(force=True)
    by_id = {c["id"]: c for c in res["checks"]}
    assert by_id["database"]["status"] == "ok"
    assert by_id["openai_image_model"]["status"] == "error"
    assert by_id["custom_image_model"]["status"] == "ok"
    assert by_id["custom_vision_model"]["status"] == "error"
    assert by_id["kakao_local"]["status"] == "error"
    assert by_id["dart_api"]["status"] == "error"
    assert by_id["data_go_stock"]["status"] == "ok"
    assert by_id["public_durunubi"]["status"] == "ok"
    assert by_id["public_korpet"]["status"] == "error"
    assert "미승인" in by_id["public_korpet"]["message"]

    issues = res["issues_by_service"]
    assert "app-01" in issues
    assert "app-02" in issues
    assert "app-09" in issues
    assert "app-05" in issues
    assert "app-03" in issues
    assert "next-buddytrip" in issues
    assert "next-greenways" not in issues
