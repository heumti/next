import base64
import io
import zipfile

import pytest

from app.ai_modules.formeter.db import reset_formeter_engine


@pytest.fixture(autouse=True)
def isolated_formeter_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_formeter.db"
    monkeypatch.setenv("FORMETER_DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    reset_formeter_engine()
    yield
    reset_formeter_engine()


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


def test_formeter_generates_prompt_from_example_and_converts_files(client):
    headers_a = _register_and_login(client, "formeter_prompt_a")
    headers_b = _register_and_login(client, "formeter_prompt_b")

    # 1) Service registered
    svc = client.get("/api/services/app-18", headers=headers_a)
    assert svc.status_code == 200
    assert svc.json()["name"] == "Formeter"

    # 2) Generate AI system prompt from user's exact example
    before = "주홍돈 : 하하하\nTeacher : good"
    after = (
        '<h1>주홍돈</h1> <div class="text" id="1">하하하</div>\n'
        '<h1>Teacher</h1> <div class="text" id="2">good</div>'
    )
    gen = client.post(
        "/api/ai-apps/app-18/run",
        json={
            "action": "generate_rule",
            "before_example": before,
            "after_example": after,
        },
        headers=headers_a,
    )
    assert gen.status_code == 200
    rule = gen.json()["result"]["rule"]
    assert rule["system_prompt"]
    assert rule["exact_match"] is True
    assert rule["preview_output"] == after
    assert rule["output_extension"] == ".html"

    # 3) Save prompt & verify per-user isolation
    save = client.post(
        "/api/ai-apps/app-18/run",
        json={
            "action": "save_rule",
            "name": "대화 HTML 변환 프롬프트",
            "description": rule["description"],
            "system_prompt": rule["system_prompt"],
            "output_extension": rule["output_extension"],
            "before_example": before,
            "after_example": after,
        },
        headers=headers_a,
    )
    assert save.status_code == 200
    saved_id = save.json()["result"]["saved"]["id"]

    list_b = client.post("/api/ai-apps/app-18/run", json={"action": "list_rules"}, headers=headers_b)
    assert list_b.status_code == 200
    assert list_b.json()["result"]["rules"] == []

    # 4) Apply AI prompt to multiple files and inspect ZIP output
    apply_res = client.post(
        "/api/ai-apps/app-18/run",
        json={
            "action": "apply_files",
            "system_prompt": rule["system_prompt"],
            "before_example": before,
            "after_example": after,
            "output_extension": ".html",
            "files": [
                {"name": "script1.txt", "content": "철수 : 안녕\n영희 : 반가워\n민수 : 잘 지냈어?"},
                {"name": "script2.txt", "content": "Alice : Hello\nBob : Hi there"},
            ],
        },
        headers=headers_a,
    )
    assert apply_res.status_code == 200
    batch = apply_res.json()["result"]
    assert len(batch["results"]) == 2
    assert batch["results"][0]["output_name"] == "script1_formatted.html"
    assert batch["results"][0]["output_lines"] == 3
    assert '<h1>민수</h1> <div class="text" id="3">잘 지냈어?</div>' in batch["results"][0]["output_content"]

    zf = zipfile.ZipFile(io.BytesIO(base64.b64decode(batch["zip_base64"])))
    assert set(zf.namelist()) == {"script1_formatted.html", "script2_formatted.html"}

    # 5) Delete saved prompt
    del_res = client.post(
        "/api/ai-apps/app-18/run",
        json={"action": "delete_rule", "rule_id": saved_id},
        headers=headers_a,
    )
    assert del_res.status_code == 200
    assert del_res.json()["result"]["rules"] == []
