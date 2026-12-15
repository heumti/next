"""Pickit 취향 월드컵(next-pickit) 단독 테스트.

- 결과 저장 / 목록 / 통계 / 삭제
- 입력 오류는 4xx (502 아님)
- 다른 사용자의 기록은 보이지도, 지워지지도 않음
- 서비스 전용 DB 파일만 사용 (포털 app.db 에 표를 만들지 않음)
"""

import pytest
from sqlalchemy import inspect

from app.ai_modules.next_pickit.db import (
    get_next_pickit_session,
    purge_user_data,
    reset_next_pickit_engine,
)
from app.db.database import engine as core_engine

SLUG = "next-pickit"
RUN_URL = f"/api/ai-apps/{SLUG}/run"


@pytest.fixture(autouse=True)
def isolated_pickit_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_next_pickit.db"
    monkeypatch.setenv("NEXT_PICKIT_DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    reset_next_pickit_engine()
    yield
    reset_next_pickit_engine()


def _register_and_login(client, username: str) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": "픽잇유저",
            "email": f"{username}@example.com",
            "password": "Password!123",
        },
    )
    assert res.status_code == 201
    login = client.post("/api/auth/login", json={"username": username, "password": "Password!123"})
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def _sample_result(**overrides):
    body = {
        "action": "save_result",
        "topic": "food",
        "champion_id": "malatang",
        "champion_name": "마라탕",
        "runner_up_name": "짬뽕",
        "type_name": "🔥 불꽃 미식가",
        "taste": [{"tag": "매콤", "pct": 48}, {"tag": "국물", "pct": 35}],
        "picks_count": 31,
    }
    body.update(overrides)
    return body


def test_service_is_seeded_in_game_category(client):
    headers = _register_and_login(client, "pickit_seed")
    res = client.get(f"/api/services/{SLUG}", headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert data["route_path"] == "/apps/next-pickit"
    assert "Pickit" in data["name"]

    from app.db.seed import get_service_categories

    assert get_service_categories(SLUG) == ["게임"]


def test_init_save_list_and_delete(client):
    headers = _register_and_login(client, "pickit_user_1")

    # 1) 처음에는 기록이 없어요
    init = client.post(RUN_URL, json={"action": "init"}, headers=headers)
    assert init.status_code == 200
    body = init.json()
    assert body["status"] == "ok"
    result = body["result"]
    assert result["records"] == []
    assert result["stats"] == {"total": 0, "by_topic": {"food": 0, "movie": 0, "book": 0, "travel": 0}}
    assert set(result["topics"]) == {"food", "movie", "book", "travel"}

    # 2) 결과 저장
    saved = client.post(RUN_URL, json=_sample_result(), headers=headers)
    assert saved.status_code == 200
    saved_result = saved.json()["result"]
    record = saved_result["record"]
    assert record["champion_name"] == "마라탕"
    assert record["topic_name"] == "음식"
    assert record["taste"][0] == {"tag": "매콤", "pct": 48}
    assert saved_result["stats"]["total"] == 1
    assert saved_result["stats"]["by_topic"]["food"] == 1

    # 3) 영화 결과 하나 더 → 최신 기록이 먼저 와요
    client.post(
        RUN_URL,
        json=_sample_result(topic="movie", champion_id="space", champion_name="우주 SF", type_name="🚀 상상력 여행자"),
        headers=headers,
    )
    listed = client.post(RUN_URL, json={"action": "init"}, headers=headers).json()["result"]
    assert [r["champion_name"] for r in listed["records"]] == ["우주 SF", "마라탕"]
    assert listed["stats"]["by_topic"] == {"food": 1, "movie": 1, "book": 0, "travel": 0}

    # 4) 삭제
    deleted = client.post(RUN_URL, json={"action": "delete", "record_id": record["id"]}, headers=headers)
    assert deleted.status_code == 200
    after = deleted.json()["result"]
    assert after["deleted_id"] == record["id"]
    assert [r["champion_name"] for r in after["records"]] == ["우주 SF"]


def test_invalid_input_returns_4xx_not_502(client):
    headers = _register_and_login(client, "pickit_user_2")

    bad_topic = client.post(RUN_URL, json=_sample_result(topic="sports"), headers=headers)
    assert bad_topic.status_code == 422

    bad_id = client.post(RUN_URL, json=_sample_result(champion_id="../etc"), headers=headers)
    assert bad_id.status_code == 422

    bad_pct = client.post(RUN_URL, json=_sample_result(taste=[{"tag": "매콤", "pct": 120}]), headers=headers)
    assert bad_pct.status_code == 422

    unknown = client.post(RUN_URL, json={"action": "hack"}, headers=headers)
    assert unknown.status_code == 400

    missing = client.post(RUN_URL, json={"action": "delete", "record_id": 9999}, headers=headers)
    assert missing.status_code == 404


def test_users_cannot_see_or_delete_each_others_records(client):
    alice = _register_and_login(client, "pickit_alice")
    bob = _register_and_login(client, "pickit_bob")

    alice_record = client.post(RUN_URL, json=_sample_result(), headers=alice).json()["result"]["record"]

    bob_view = client.post(RUN_URL, json={"action": "init"}, headers=bob).json()["result"]
    assert bob_view["records"] == []
    assert bob_view["stats"]["total"] == 0

    bob_delete = client.post(RUN_URL, json={"action": "delete", "record_id": alice_record["id"]}, headers=bob)
    assert bob_delete.status_code == 404

    alice_view = client.post(RUN_URL, json={"action": "init"}, headers=alice).json()["result"]
    assert len(alice_view["records"]) == 1


def test_uses_its_own_db_and_purge_user_data(client):
    headers = _register_and_login(client, "pickit_user_3")
    record = client.post(RUN_URL, json=_sample_result(), headers=headers).json()["result"]["record"]

    # 포털 코어 DB(app.db)에는 Pickit 표가 생기지 않아요
    assert "pickit_results" not in inspect(core_engine).get_table_names()

    # 서비스 전용 DB에만 저장돼요
    session = get_next_pickit_session()
    try:
        assert "pickit_results" in inspect(session.get_bind()).get_table_names()
    finally:
        session.close()

    # 회원 삭제용 정리 함수
    me = client.get("/api/auth/me", headers=headers).json()
    assert purge_user_data(me["id"]) == 1
    after = client.post(RUN_URL, json={"action": "init"}, headers=headers).json()["result"]
    assert after["records"] == []
    assert record["id"] >= 1


def test_requires_login(client):
    res = client.post(RUN_URL, json={"action": "init"})
    assert res.status_code == 401
