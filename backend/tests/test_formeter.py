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


def test_formeter_rule_engine_helpers_and_non_mock_paths(monkeypatch):
    import asyncio
    from app.ai_modules.formeter import rule_engine
    from app.core.config import get_settings

    # _strip_code_fence & _extract_json_object
    assert rule_engine._strip_code_fence("```json\n{\"a\": 1}\n```") == '{"a": 1}'
    assert rule_engine._strip_code_fence("plain text") == "plain text"
    assert rule_engine._extract_json_object('```json\n{"name":"ok"}\n```') == {"name": "ok"}
    assert rule_engine._extract_json_object('prefix {"name":"embedded"} suffix') == {"name": "embedded"}
    assert rule_engine._extract_json_object("prefix {bad json} suffix") == {}
    assert rule_engine._extract_json_object("[1, 2, 3]") == {}
    assert rule_engine._extract_json_object("no json at all") == {}

    # _guess_extension
    assert rule_engine._guess_extension("<div>x</div>") == ".html"
    assert rule_engine._guess_extension('{"a": 1}') == ".json"
    assert rule_engine._guess_extension("[1, 2]") == ".json"
    assert rule_engine._guess_extension("| col1 | col2 |") == ".md"
    assert rule_engine._guess_extension("# heading") == ".md"
    assert rule_engine._guess_extension("plain text") == ".txt"

    # _mock_transform_text edge cases
    assert rule_engine._mock_transform_text("   \n  ") == ""
    assert rule_engine._mock_transform_text("no delim line\nA:B", "A:B", "<h1>A</h1><p>B</p>") == "no delim line\n<h1>A</h1><p>B</p>"
    assert rule_engine._mock_transform_text("line1\nline2") == "line1\nline2"

    # _split_into_chunks
    assert rule_engine._split_into_chunks("short", max_chars=20) == ["short"]
    chunks = rule_engine._split_into_chunks("12345\n67890\nabcde\nfghij", max_chars=12)
    assert len(chunks) >= 2
    assert "\n".join(chunks) == "12345\n67890\nabcde\nfghij"

    # Non-mock paths with a fake OpenAI client (zero real API calls)
    class _FakeClient:
        provider = "openai"
        default_model = "fake-model"

        def __init__(self, responses):
            self.responses = list(responses)
            self.calls = 0

        async def chat_completion(self, **kwargs):
            idx = self.calls
            self.calls += 1
            resp = self.responses[min(idx, len(self.responses) - 1)]
            if isinstance(resp, Exception):
                raise resp
            return resp

    fake_settings = get_settings().model_copy(update={"OPENAI_MOCK_MODE": False})
    monkeypatch.setattr(rule_engine, "get_settings", lambda: fake_settings)

    # 1) generate_prompt_from_examples with valid JSON + invalid extension fallback
    fake1 = _FakeClient([
        '```json\n{"name":"커스텀","description":"설명","system_prompt":"변환 규칙","output_extension":"invalid_ext_too_long"}\n```',
        "```html\n<p>out</p>\n```",
    ])
    monkeypatch.setattr(rule_engine, "get_openai_client", lambda: fake1)
    res1 = asyncio.run(rule_engine.generate_prompt_from_examples("a:b", "<p>out</p>", instruction="순번 유지"))
    assert res1["name"] == "커스텀"
    assert res1["output_extension"] == ".html"
    assert res1["exact_match"] is True

    # 2) generate_prompt_from_examples falls back when LLM raises or returns empty system_prompt
    fake2 = _FakeClient([RuntimeError("boom"), "transformed"])
    monkeypatch.setattr(rule_engine, "get_openai_client", lambda: fake2)
    res2 = asyncio.run(rule_engine.generate_prompt_from_examples("a:b", "a->b"))
    assert res2["system_prompt"]
    assert res2["preview_output"] == "transformed"

    # 3) transform_text_with_prompt multi-chunk continuation + empty input
    fake3 = _FakeClient(["chunk1-out", "chunk2-out"])
    monkeypatch.setattr(rule_engine, "get_openai_client", lambda: fake3)
    monkeypatch.setattr(rule_engine, "MAX_CHUNK_CHARS", 12)
    res_empty = asyncio.run(rule_engine.transform_text_with_prompt("   ", "sys"))
    assert res_empty["chunk_count"] == 0
    res_multi = asyncio.run(
        rule_engine.transform_text_with_prompt(
            "line-1\nline-2\nline-3\nline-4",
            "sys",
            before_example="in",
            after_example="out",
        )
    )
    assert res_multi["chunk_count"] >= 2
    assert "chunk1-out" in res_multi["output"]
    assert "chunk2-out" in res_multi["output"]


def test_formeter_handler_validation_update_duplicate_zip_and_errors(client):
    headers = _register_and_login(client, "formeter_val_u")

    # generate_rule missing examples
    r = client.post("/api/ai-apps/app-18/run", json={"action": "generate_rule", "before_example": "", "after_example": "x"}, headers=headers)
    assert r.status_code == 400

    # test_rule missing system_prompt & valid run with expected match check
    assert client.post("/api/ai-apps/app-18/run", json={"action": "test_rule", "text": "a:b"}, headers=headers).status_code == 400
    tr = client.post(
        "/api/ai-apps/app-18/run",
        json={
            "action": "test_rule",
            "text": "a : b",
            "expected": "[a]-[b]",
            "system_prompt": "convert",
            "before_example": "x : y",
            "after_example": "[x]-[y]",
        },
        headers=headers,
    )
    assert tr.status_code == 200
    assert tr.json()["result"]["exact_match"] is True

    # save_rule validation, ext normalization, and update existing rule
    assert client.post("/api/ai-apps/app-18/run", json={"action": "save_rule", "name": "", "system_prompt": ""}, headers=headers).status_code == 400
    s1 = client.post(
        "/api/ai-apps/app-18/run",
        json={"action": "save_rule", "name": "R1", "system_prompt": "SP1", "output_extension": "md"},
        headers=headers,
    )
    assert s1.status_code == 200
    rid = s1.json()["result"]["saved"]["id"]
    assert s1.json()["result"]["saved"]["output_extension"] == ".md"

    s2 = client.post(
        "/api/ai-apps/app-18/run",
        json={"action": "save_rule", "rule_id": rid, "name": "R1-updated", "system_prompt": "SP2", "output_extension": ""},
        headers=headers,
    )
    assert s2.status_code == 200
    assert s2.json()["result"]["saved"]["name"] == "R1-updated"

    # delete_rule validation & 404
    assert client.post("/api/ai-apps/app-18/run", json={"action": "delete_rule"}, headers=headers).status_code == 400
    assert client.post("/api/ai-apps/app-18/run", json={"action": "delete_rule", "rule_id": 99999}, headers=headers).status_code == 404

    # apply_files validation errors
    assert client.post("/api/ai-apps/app-18/run", json={"action": "apply_files", "files": []}, headers=headers).status_code == 400
    assert client.post("/api/ai-apps/app-18/run", json={"action": "apply_files", "system_prompt": "s", "files": []}, headers=headers).status_code == 400
    too_many = [{"name": f"f{i}.txt", "content": "a"} for i in range(21)]
    assert client.post("/api/ai-apps/app-18/run", json={"action": "apply_files", "system_prompt": "s", "files": too_many}, headers=headers).status_code == 400
    too_big = [{"name": "big.txt", "content": "x" * 120_001}]
    assert client.post("/api/ai-apps/app-18/run", json={"action": "apply_files", "system_prompt": "s", "files": too_big}, headers=headers).status_code == 400

    # apply_files duplicate filename deduplication & skipping non-dict entry & ext without dot
    dup_res = client.post(
        "/api/ai-apps/app-18/run",
        json={
            "action": "apply_files",
            "system_prompt": "s",
            "output_extension": "txt",
            "files": [
                "not-a-dict",
                {"name": "same.txt", "content": "hello"},
                {"name": "same.txt", "content": "world"},
            ],
        },
        headers=headers,
    )
    assert dup_res.status_code == 200
    out_names = [r["output_name"] for r in dup_res.json()["result"]["results"]]
    assert out_names == ["same_formatted.txt", "same_formatted_2.txt"]

    # unsupported action
    assert client.post("/api/ai-apps/app-18/run", json={"action": "unknown_action"}, headers=headers).status_code == 400
