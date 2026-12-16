"""코어 서비스 계약 테스트: 슬롯 재활용 시딩, 입력 검증(422), 실행 컨텍스트 주입."""

from pydantic import BaseModel, Field

import app.db.seed as seed_module
from app.ai_modules import registry
from app.ai_modules.base import ServiceContext, ServiceModule
from app.db.database import SessionLocal
from app.db.seed import seed_initial_data
from app.models.service import AIService


class _EchoRequest(BaseModel):
    text: str = Field(min_length=1)


async def _echo_handler(req: _EchoRequest, ctx: ServiceContext):
    assert isinstance(ctx, ServiceContext)
    assert ctx.db is not None and ctx.user.username == "contractuser"
    return {"echo": req.text, "slug": ctx.slug}


# 실제 서비스가 쓰지 않는 placeholder 슬롯을 스스로 고릅니다.
# 왜: 슬롯 번호를 못 박으면 실제 서비스가 그 슬롯으로 옮겨 올 때마다 코어 테스트가 깨지기 때문입니다.
FREE_SLOT = next(
    s
    for s in range(1, seed_module.PLACEHOLDER_SLOT_COUNT + 1)
    if s not in {m.slot for m in seed_module.SERVICE_MODULES}
)
FREE_SLUG = f"app-{FREE_SLOT:02d}"

SAMPLE = ServiceModule(
    slot=FREE_SLOT,
    slug="sample-echo",
    name="샘플 에코",
    description="계약 테스트용",
    icon_key="FileText",
    badge_color="violet",
    handler=_echo_handler,
    request_model=_EchoRequest,
)


def _headers(client):
    client.post(
        "/api/auth/register",
        json={"username": "contractuser", "name": "계약", "email": "contract@example.com", "password": "Pass!1234"},
    )
    token = client.post(
        "/api/auth/login", json={"username": "contractuser", "password": "Pass!1234"}
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_slot_reuse_converts_placeholder_row(monkeypatch):
    db = SessionLocal()
    try:
        placeholder = db.query(AIService).filter(AIService.slug == FREE_SLUG).one()
        original_id = placeholder.id

        monkeypatch.setattr(seed_module, "SERVICE_MODULES", [SAMPLE])
        seed_initial_data(db)
        db.expire_all()

        assert db.query(AIService).filter(AIService.slug == FREE_SLUG).first() is None
        converted = db.query(AIService).filter(AIService.slug == "sample-echo").one()
        assert converted.id == original_id  # 같은 행을 전환 (신규 INSERT 아님)
        assert converted.route_path == "/apps/sample-echo"
        assert converted.default_order == FREE_SLOT

        # 재시딩해도 중복 생성 없이 동일 (멱등)
        before = db.query(AIService).count()
        seed_initial_data(db)
        assert db.query(AIService).count() == before
    finally:
        db.close()


def test_unregistered_service_slot_reverts_to_placeholder(monkeypatch):
    db = SessionLocal()
    try:
        monkeypatch.setattr(seed_module, "SERVICE_MODULES", [SAMPLE])
        seed_initial_data(db)
        converted_id = db.query(AIService).filter(AIService.slug == "sample-echo").one().id

        monkeypatch.setattr(seed_module, "SERVICE_MODULES", [])
        seed_initial_data(db)
        db.expire_all()

        assert db.query(AIService).filter(AIService.slug == "sample-echo").first() is None
        reverted = db.query(AIService).filter(AIService.slug == FREE_SLUG).one()
        assert reverted.id == converted_id and reverted.is_active
        assert db.query(AIService).filter(AIService.default_order == FREE_SLOT).count() == 1
    finally:
        db.close()


def test_new_slot_beyond_placeholders_is_inserted(monkeypatch):
    extra = ServiceModule(**{**SAMPLE.__dict__, "slot": 9, "slug": "sample-nine"})
    db = SessionLocal()
    try:
        before = db.query(AIService).count()
        monkeypatch.setattr(seed_module, "SERVICE_MODULES", [extra])
        seed_initial_data(db)
        assert db.query(AIService).count() == before + 1
        assert db.query(AIService).filter(AIService.slug == FREE_SLUG).one()
    finally:
        db.close()


def test_request_model_validation_and_context(client, monkeypatch):
    db = SessionLocal()
    try:
        monkeypatch.setattr(seed_module, "SERVICE_MODULES", [SAMPLE])
        seed_initial_data(db)
    finally:
        db.close()
    monkeypatch.setitem(registry.SERVICE_HANDLERS, SAMPLE.slug, SAMPLE.handler)
    monkeypatch.setitem(registry.MODULES_BY_SLUG, SAMPLE.slug, SAMPLE)

    headers = _headers(client)
    bad = client.post("/api/ai-apps/sample-echo/run", headers=headers, json={})
    assert bad.status_code == 422

    # 틀린 입력값은 응답에 되돌려 싣지 않고, 어느 칸이 왜 틀렸는지만 알려 줌 (큰 이미지·개인정보 보호)
    secret = "개인정보-원문-" + "가" * 500
    wrong = client.post("/api/ai-apps/sample-echo/run", headers=headers, json={"text": 123, "memo": secret})
    assert wrong.status_code == 422
    assert secret not in wrong.text and "123" not in wrong.text
    assert all("input" not in e and e["loc"] and e["msg"] for e in wrong.json()["detail"])

    ok = client.post("/api/ai-apps/sample-echo/run", headers=headers, json={"text": "hi"})
    assert ok.status_code == 200, ok.text
    assert ok.json()["result"] == {"echo": "hi", "slug": "sample-echo"}

    # 다른 서비스(fixture)는 영향 없음
    other = client.post("/api/ai-apps/fx-02/run", headers=headers, json={})
    assert other.status_code == 200 and other.json()["status"] == "placeholder"
