"""CareerMate 흥미 검사(next-careermate) 단독 테스트.

- 결과 저장 / 목록 / 통계 / 삭제
- 입력 오류는 4xx (502 아님)
- 다른 사용자의 기록은 보이지도, 지워지지도 않음
- 서비스 전용 DB 파일만 사용 (포털 app.db 에 표를 만들지 않음)
"""

import pytest
from sqlalchemy import inspect

from app.ai_modules.next_careermate.db import purge_user_data, reset_next_careermate_engine
from app.db.database import engine as core_engine

SLUG = "next-careermate"
RUN_URL = f"/api/ai-apps/{SLUG}/run"


@pytest.fixture(autouse=True)
def isolated_careermate_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_next_careermate.db"
    monkeypatch.setenv("NEXT_CAREERMATE_DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    reset_next_careermate_engine()
    yield
    reset_next_careermate_engine()


def _login(client, username: str) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={"username": username, "name": "커리어", "email": f"{username}@example.com", "password": "Password!123"},
    )
    assert res.status_code == 201
    login = client.post("/api/auth/login", json={"username": username, "password": "Password!123"})
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def _sample(**overrides):
    body = {
        "action": "save_result",
        "ranking": "IASECR",
        "pct": {"R": 11, "I": 22, "A": 20, "S": 17, "E": 16, "C": 14},
        "jobs": [{"id": "I05", "name": "데이터 과학자", "match": 99}, {"id": "I01", "name": "연구원", "match": 95}],
    }
    body.update(overrides)
    return body


def test_save_list_stats_delete(client):
    headers = _login(client, "cmuser1")
    init = client.post(RUN_URL, json={"action": "init"}, headers=headers)
    assert init.status_code == 200
    assert init.json()["result"]["stats"]["total"] == 0

    res = client.post(RUN_URL, json=_sample(), headers=headers)
    assert res.status_code == 200
    result = res.json()["result"]
    record = result["record"]
    assert record["top1"] == "I" and record["top2"] == "A" and record["top1_name"] == "탐구형"
    assert record["pct"]["I"] == 22 and record["jobs"][0]["name"] == "데이터 과학자"
    assert result["stats"]["total"] == 1 and result["stats"]["by_type"]["I"] == 1

    deleted = client.post(RUN_URL, json={"action": "delete", "record_id": record["id"]}, headers=headers)
    assert deleted.status_code == 200
    assert deleted.json()["result"]["stats"]["total"] == 0


def test_bad_input_is_4xx(client):
    headers = _login(client, "cmuser2")
    assert client.post(RUN_URL, json=_sample(ranking="IASECX"), headers=headers).status_code == 422
    assert client.post(RUN_URL, json=_sample(pct={"R": 50, "I": 50}), headers=headers).status_code == 422
    bad_sum = {"R": 10, "I": 10, "A": 10, "S": 10, "E": 10, "C": 10}
    assert client.post(RUN_URL, json=_sample(pct=bad_sum), headers=headers).status_code == 422
    assert client.post(RUN_URL, json={"action": "delete", "record_id": 0}, headers=headers).status_code == 422
    assert client.post(RUN_URL, json={"action": "nope"}, headers=headers).status_code == 400


def test_other_users_records_are_isolated(client):
    a = _login(client, "cmusera")
    b = _login(client, "cmuserb")
    rec = client.post(RUN_URL, json=_sample(), headers=a).json()["result"]["record"]

    other = client.post(RUN_URL, json={"action": "init"}, headers=b).json()["result"]
    assert other["records"] == []
    assert client.post(RUN_URL, json={"action": "delete", "record_id": rec["id"]}, headers=b).status_code == 404

    mine = client.post(RUN_URL, json={"action": "init"}, headers=a).json()["result"]
    assert len(mine["records"]) == 1


def test_service_tables_not_in_core_db(client):
    headers = _login(client, "cmcore")
    client.post(RUN_URL, json=_sample(), headers=headers)
    assert "careermate_results" not in inspect(core_engine).get_table_names()
    assert purge_user_data(999999) == 0
