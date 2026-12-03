"""코어 보호 장치: 서비스 예외 내용(키가 든 주소 등)이 응답으로 새지 않고, 서버 로그에는 가려져 남는지."""

import logging

from app.ai_modules import registry
from app.core.config import get_settings
from app.core.redact import redact

SLUG = "fx-03"  # 코어 테스트 전용 fixture 서비스


def _headers(client):
    user = {"username": "redact_user", "name": "가림", "email": "redact@example.com", "password": "Redact!123"}
    client.post("/api/auth/register", json=user)
    token = client.post("/api/auth/login", json={"username": user["username"], "password": user["password"]}).json()[
        "access_token"
    ]
    return {"Authorization": f"Bearer {token}"}


def test_redact_masks_known_secrets_and_key_params():
    settings = get_settings()
    text = (
        f"error for url 'https://apis.data.go.kr/x?serviceKey=abcdef123456&numOfRows=3' "
        f"crtfc_key=zzz999 Authorization: Bearer tok-123 openai={settings.OPENAI_API_KEY}"
    )
    out = redact(text, settings)
    assert "abcdef123456" not in out and "zzz999" not in out and "tok-123" not in out
    assert settings.OPENAI_API_KEY not in out
    assert "serviceKey=***" in out and "numOfRows=3" in out  # 키가 아닌 값은 그대로


def test_service_exception_detail_is_generic_and_log_is_redacted(client, monkeypatch, caplog):
    secret_url = "https://opendart.fss.or.kr/api/list.json?crtfc_key=SECRET-DART-KEY-1234&corp_code=1"

    async def failing(req, ctx):
        raise RuntimeError(f"Client error '403 Forbidden' for url '{secret_url}'")

    monkeypatch.setitem(registry.SERVICE_HANDLERS, SLUG, failing)
    with caplog.at_level(logging.ERROR, logger="app.routers.ai_apps"):
        r = client.post(f"/api/ai-apps/{SLUG}/run", headers=_headers(client), json={})

    assert r.status_code == 502
    assert "SECRET-DART-KEY-1234" not in r.text
    assert "opendart" not in r.text  # 예외 내용 자체를 응답에 싣지 않음
    assert "격리된 오류" in r.json()["detail"]

    logged = "\n".join(rec.getMessage() for rec in caplog.records)
    assert "RuntimeError" in logged  # 원인 파악용 정보는 로그에 남음
    assert "SECRET-DART-KEY-1234" not in logged and "crtfc_key=***" in logged
