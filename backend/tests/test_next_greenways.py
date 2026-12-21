"""GreenWays(next-greenways) 단독 테스트.

- 공공데이터 키를 끈 상태로만 테스트해요 → 외부 API 를 부르지 않아요 (AGENTS.md)
- 키가 없으면 예시 둘레길 + CSV 자전거길이 나와요
- 내 기록(완주 · 종주) 저장 / 바꾸기 / 지우기, 다른 사용자와 분리
- 입력 오류는 4xx (502 아님)
- 서비스 전용 DB 파일만 사용 (포털 app.db 에 표를 만들지 않음)
"""

import pytest
from sqlalchemy import inspect

from app.ai_modules.next_greenways import public_api
from app.ai_modules.next_greenways.db import purge_user_data, reset_next_greenways_engine
from app.db.database import engine as core_engine

SLUG = "next-greenways"
RUN_URL = f"/api/ai-apps/{SLUG}/run"


@pytest.fixture(autouse=True)
def isolated_greenways(tmp_path, monkeypatch):
    db_file = tmp_path / "test_next_greenways.db"
    monkeypatch.setenv("NEXT_GREENWAYS_DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("PUBLIC_DATA_API_KEY", "")      # 진짜 키를 절대 쓰지 않아요
    reset_next_greenways_engine()
    yield
    reset_next_greenways_engine()


def _login(client, username: str) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={"username": username, "name": "그린유저", "email": f"{username}@example.com", "password": "Password!123"},
    )
    assert res.status_code == 201
    login = client.post("/api/auth/login", json={"username": username, "password": "Password!123"})
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def _run(client, headers, **body):
    return client.post(RUN_URL, json=body, headers=headers)


def test_no_key_never_calls_outside(client, monkeypatch):
    async def boom(*args, **kwargs):
        raise AssertionError("키가 없으면 외부 API 를 부르면 안 돼요")

    monkeypatch.setattr(public_api, "call_api", boom)
    headers = _login(client, "gwnokey")

    init = _run(client, headers, action="init")
    assert init.status_code == 200
    assert init.json()["result"]["has_key"] is False

    walks = _run(client, headers, action="walks").json()["result"]
    assert walks["sample"] is True and len(walks["routes"]) == 5

    weather = _run(client, headers, action="weather", lat=37.5, lng=127.0).json()["result"]
    assert weather["ok"] is False

    photo = _run(client, headers, action="place_photo", keyword="두물머리", sido="경기").json()["result"]
    assert photo["photo"] is None


def test_bikes_from_csv_and_route_detail(client):
    headers = _login(client, "gwbike")
    bikes = _run(client, headers, action="bikes").json()["result"]["routes"]
    assert len(bikes) > 1000
    first = bikes[0]
    assert first["id"].startswith("bike_") and first["type"] == "bike" and len(first["start"]) == 2

    detail = _run(client, headers, action="route", id=first["id"]).json()["result"]
    assert detail["route"]["name"] == first["name"]
    assert detail["shape"]["ok"] is True and detail["shape"]["approx"] is True

    sample = _run(client, headers, action="route", id="sample-w1").json()["result"]
    assert sample["shape"]["ok"] is True

    missing = _run(client, headers, action="route", id="bike_nope")
    assert missing.status_code == 404


def test_marks_save_change_delete_and_isolation(client):
    a = _login(client, "gwusera")
    b = _login(client, "gwuserb")

    res = _run(client, a, action="mark", kind="jongju", item_id="b-hangang", status="go", name="한강 자전거길", km=56)
    assert res.status_code == 200
    assert res.json()["result"]["jongju"]["b-hangang"]["st"] == "go"

    res = _run(client, a, action="mark", kind="jongju", item_id="b-hangang", status="done", name="한강 자전거길", km=56)
    done = res.json()["result"]["jongju"]["b-hangang"]
    assert done["st"] == "done" and len(done["date"]) == 10

    _run(client, a, action="mark", kind="done", item_id="sample-w2", status="done", name="북한산", route_type="walk", km=3.1)
    mine = _run(client, a, action="init").json()["result"]
    assert "sample-w2" in mine["done"] and "b-hangang" in mine["jongju"]

    other = _run(client, b, action="init").json()["result"]
    assert other["done"] == {} and other["jongju"] == {}

    res = _run(client, a, action="mark", kind="jongju", item_id="b-hangang", status="none")
    assert "b-hangang" not in res.json()["result"]["jongju"]

    assert purge_user_data(1) >= 0


def test_bad_input_is_4xx(client):
    headers = _login(client, "gwbad")
    assert _run(client, headers, action="mark", kind="nope", item_id="x", status="go").status_code == 422
    assert _run(client, headers, action="mark", kind="done", item_id="x", status="go").status_code == 422
    assert _run(client, headers, action="weather", lat="abc", lng=1).status_code == 422
    assert _run(client, headers, action="route").status_code == 422
    assert _run(client, headers, action="unknown").status_code == 400


def test_weather_grid_matches_kma_table():
    assert public_api.to_grid(37.5665, 126.978) == (60, 127)   # 서울
    assert public_api.to_grid(35.1796, 129.0756) == (98, 76)   # 부산


def test_service_tables_not_in_core_db(client):
    headers = _login(client, "gwcore")
    _run(client, headers, action="mark", kind="done", item_id="sample-w1", status="done")
    tables = inspect(core_engine).get_table_names()
    assert "greenways_marks" not in tables and "greenways_cache" not in tables
