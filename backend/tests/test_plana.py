import pytest

from app.ai_modules.plana.db import reset_plana_engine


@pytest.fixture(autouse=True)
def isolated_plana_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_plana.db"
    monkeypatch.setenv("PLANA_DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    reset_plana_engine()
    yield
    reset_plana_engine()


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


def test_plana_service_registered_and_isolated_per_user(client):
    headers_a = _register_and_login(client, "plana_user_a")
    headers_b = _register_and_login(client, "plana_user_b")

    # 1) Portal service registration & app-16 run endpoint
    svc = client.get("/api/services/app-16", headers=headers_a)
    assert svc.status_code == 200
    assert svc.json()["name"] == "PLANA"

    run_res = client.post("/api/ai-apps/app-16/run", json={}, headers=headers_a)
    assert run_res.status_code == 200
    assert run_res.json()["result"]["ok"] is True

    # 2) Generate project in mock mode
    gen = client.post(
        "/api/plana/projects/generate",
        json={"idea": "신규 사내 업무 자동화 도입 기획"},
        headers=headers_a,
    )
    assert gen.status_code == 200
    proj = gen.json()
    assert proj["id"] > 0
    assert "자동화" in proj["idea"]

    # 3) Per-user isolation: user B cannot see or edit user A's project
    list_b = client.get("/api/plana/projects", headers=headers_b)
    assert list_b.status_code == 200
    assert list_b.json() == []

    # 4) Polish, Tutor Chat, Assist, and Analysis in mock mode
    polish = client.post(
        "/api/plana/projects/polish",
        json={
            "methods": ["spelling", "spacing"],
            "items": [{"key": "overview", "text": "할수 있는 업무를 몇일 안에 진행되요."}],
        },
        headers=headers_a,
    )
    assert polish.status_code == 200
    assert polish.json()["results"][0]["changed"] is True

    chat = client.post(
        "/api/plana/tutor/chat",
        json={
            "project_id": proj["id"],
            "open_id": proj["id"],
            "message": "일정 알려줘",
            "history": [],
        },
        headers=headers_a,
    )
    assert chat.status_code == 200
    assert chat.json()["reply"]

    assist = client.post(
        "/api/plana/tutor/assist",
        json={"project_id": proj["id"], "kind": "direction"},
        headers=headers_a,
    )
    assert assist.status_code == 200
    assert assist.json()["ok"] is True

    analysis = client.post(
        "/api/plana/tutor/analysis/run",
        json={"project_id": proj["id"], "force": True},
        headers=headers_a,
    )
    assert analysis.status_code == 200
    assert analysis.json()["ok"] is True
