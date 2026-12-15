import pytest

from app.ai_modules.life_doc import db as life_doc_db


@pytest.fixture(autouse=True)
def isolated_life_doc_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("LIFE_DOC_DB_DIR", str(tmp_path / "life_doc_dbs"))
    monkeypatch.delenv("LIFE_DOC_DB_PATH", raising=False)
    life_doc_db.reset_initialized_cache()
    yield
    life_doc_db.reset_initialized_cache()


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


def test_life_doc_upload_tasks_chat_and_per_user_isolation(client):
    headers_a = _register_and_login(client, "lifedoc_user_a")
    headers_b = _register_and_login(client, "lifedoc_user_b")

    # 1) Portal service registration
    svc = client.get("/api/services/app-17", headers=headers_a)
    assert svc.status_code == 200
    assert svc.json()["name"] == "생활서류 비서"

    run_res = client.post("/api/ai-apps/app-17/run", json={}, headers=headers_a)
    assert run_res.status_code == 200
    assert run_res.json()["result"]["ok"] is True

    # 2) Upload a document via text form field (rule-based analysis under mock mode)
    sample_text = (
        "국민건강보험공단 지역가입자 보험료 정산 안내\n"
        "■ 납부 금액\n"
        "- 정산 보험료: 120,000원\n"
        "■ 납부 기한\n"
        "- 2026년 12월 25일 18:00까지 계좌이체 또는 가상계좌로 납부해 주세요.\n"
        "■ 필요 서류\n"
        "- 신분증 사본 (분할납부 신청 시 필수)\n"
    )
    up = client.post(
        "/api/life-doc/documents",
        data={"text": sample_text},
        headers=headers_a,
    )
    assert up.status_code == 201
    doc = up.json()
    doc_id = doc["id"]
    assert doc["analysis"]["doc_type"]
    assert len(doc["tasks"]) >= 1

    # 3) Per-user isolation: user B cannot see user A's document or tasks
    assert client.get("/api/life-doc/documents", headers=headers_b).json() == []
    assert client.get(f"/api/life-doc/documents/{doc_id}", headers=headers_b).status_code == 404

    # 4) Toggle a task done and chat with the document
    task_id = doc["tasks"][0]["id"]
    patched = client.patch(
        f"/api/life-doc/tasks/{task_id}",
        json={"done": True},
        headers=headers_a,
    )
    assert patched.status_code == 200
    assert patched.json()["done"] is True

    chat_res = client.post(
        f"/api/life-doc/documents/{doc_id}/chat",
        json={"message": "언제까지 얼마를 납부해야 하나요?"},
        headers=headers_a,
    )
    assert chat_res.status_code == 200
    assert chat_res.json()["assistant"]["content"]

    msgs = client.get(f"/api/life-doc/documents/{doc_id}/messages", headers=headers_a)
    assert msgs.status_code == 200
    assert len(msgs.json()) >= 2

    assert client.delete(f"/api/life-doc/documents/{doc_id}/messages", headers=headers_a).status_code == 204
    assert client.delete(f"/api/life-doc/documents/{doc_id}", headers=headers_a).status_code == 204
