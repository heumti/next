"""Penguin Land (next-penguin-land) 서비스 백엔드 테스트."""

import pytest

from app.ai_modules.penguin_land.db import reset_penguin_land_engine


@pytest.fixture(autouse=True)
def _isolated_penguin_land_db(tmp_path, monkeypatch):
    monkeypatch.setenv(
        "NEXT_PENGUIN_LAND_DATABASE_URL",
        f"sqlite:///{(tmp_path / 'next_penguin_land.db').as_posix()}",
    )
    reset_penguin_land_engine()
    yield
    reset_penguin_land_engine()


def _login(client, username: str) -> dict[str, str]:
    reg = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": f"펭귄_{username}",
            "email": f"{username}@example.com",
            "password": "Pass!1234",
        },
    )
    assert reg.status_code == 201, reg.text
    res = client.post(
        "/api/auth/login",
        json={"username": username, "password": "Pass!1234"},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _run(client, headers, **payload):
    return client.post("/api/ai-apps/next-penguin-land/run", headers=headers, json=payload)


def test_penguin_land_registered_in_game_category(client):
    headers = _login(client, "plcat")
    dash = client.get("/api/services/dashboard", headers=headers)
    assert dash.status_code == 200
    by_slug = {s["slug"]: s for s in dash.json()["all_services"]}
    assert "next-penguin-land" in by_slug
    assert by_slug["next-penguin-land"]["name"] == "펭귄 랜드"
    assert "게임" in by_slug["next-penguin-land"]["categories"]


def test_penguin_land_init_stage_clear_score_settings_and_isolation(client):
    a = _login(client, "plusera")
    b = _login(client, "pluserb")

    init_a = _run(client, a, action="init")
    assert init_a.status_code == 200
    data = init_a.json()["result"]
    assert data["high_score"] == 0
    assert data["best_stage"] == 1
    assert data["cleared_stages"] == []
    assert data["lcd_filter"] is False

    # Stage 1 clear & score
    clr = _run(client, a, action="stage_clear", stage=1, score=1450)
    assert clr.status_code == 200
    res_clr = clr.json()["result"]
    assert res_clr["high_score"] == 1450
    assert res_clr["best_stage"] == 2
    assert res_clr["cleared_stages"] == [1]

    # Save score increments play count and keeps max high score
    sc = _run(client, a, action="save_score", score=900, stage=2, increment_play=True)
    assert sc.status_code == 200
    res_sc = sc.json()["result"]
    assert res_sc["high_score"] == 1450
    assert res_sc["total_plays"] == 1

    # Save LCD setting
    cfg = _run(client, a, action="save_settings", lcd_filter=True)
    assert cfg.status_code == 200
    assert cfg.json()["result"]["lcd_filter"] is True

    # User B must be isolated
    init_b = _run(client, b, action="init")
    assert init_b.status_code == 200
    res_b = init_b.json()["result"]
    assert res_b["high_score"] == 0
    assert res_b["cleared_stages"] == []
    assert res_b["lcd_filter"] is False

    # Reset progress for A
    rst = _run(client, a, action="reset_progress")
    assert rst.status_code == 200
    res_rst = rst.json()["result"]
    assert res_rst["high_score"] == 0
    assert res_rst["cleared_stages"] == []
    assert res_rst["best_stage"] == 1


@pytest.mark.parametrize(
    "bad_payload, expected_status",
    [
        ({"action": "stage_clear", "stage": 99, "score": 100}, 422),
        ({"action": "save_score", "score": -10, "stage": 1}, 422),
        ({"action": "unknown_action"}, 400),
    ],
)
def test_penguin_land_invalid_inputs_return_4xx(client, bad_payload, expected_status):
    headers = _login(client, f"plbad{expected_status}{bad_payload['action'][:4]}")
    res = _run(client, headers, **bad_payload)
    assert res.status_code == expected_status


def test_penguin_land_ai_stage_adapts_on_fail_and_fast_clear(client):
    headers = _login(client, "plaiuser")

    # 1) Fail from normal -> easier stage (easy)
    fail_res = _run(
        client,
        headers,
        action="generate_ai_stage",
        outcome="fail",
        elapsed_seconds=25.0,
        time_limit=120.0,
        current_difficulty="normal",
        stage_number=1,
        lose_reason="EGG CRACKED!",
    )
    assert fail_res.status_code == 200
    fail_stage = fail_res.json()["result"]["stage"]
    assert fail_stage["classifiedOutcome"] == "fail"
    assert fail_stage["difficulty"] == "easy"
    assert len(fail_stage["rows"]) >= 10
    assert all(len(r) == 10 for r in fail_stage["rows"])
    assert fail_stage["rows"][-1] == "XXOOOOOOXX"

    # 2) Fast clear (<=55% of time_limit) from normal -> harder stage (hard)
    fast_res = _run(
        client,
        headers,
        action="generate_ai_stage",
        outcome="clear",
        elapsed_seconds=40.0,
        time_limit=120.0,
        current_difficulty="normal",
        stage_number=2,
    )
    assert fast_res.status_code == 200
    fast_stage = fast_res.json()["result"]["stage"]
    assert fast_stage["classifiedOutcome"] == "fast_clear"
    assert fast_stage["difficulty"] == "hard"
    assert len(fast_stage["rows"]) > len(fail_stage["rows"])
    assert all(len(r) == 10 for r in fast_stage["rows"])
    assert fast_stage["rows"][-1] == "XXOOOOOOXX"

    # 3) Normal-pace clear from normal -> stays normal
    norm_res = _run(
        client,
        headers,
        action="generate_ai_stage",
        outcome="clear",
        elapsed_seconds=95.0,
        time_limit=120.0,
        current_difficulty="normal",
        stage_number=3,
    )
    assert norm_res.status_code == 200
    norm_stage = norm_res.json()["result"]["stage"]
    assert norm_stage["classifiedOutcome"] == "clear"
    assert norm_stage["difficulty"] == "normal"

    # 4) Invalid outcome -> 422
    bad_ai = _run(client, headers, action="generate_ai_stage", outcome="invalid")
    assert bad_ai.status_code == 422


def test_penguin_land_all_difficulties_valid_geometry():
    from app.ai_modules.penguin_land.ai_generator import (
        DIFFICULTY_ORDER,
        build_procedural_stage,
        compute_adaptation_plan,
    )

    for diff in DIFFICULTY_ORDER:
        plan = compute_adaptation_plan(
            outcome="clear",
            elapsed_seconds=90.0,
            time_limit=120.0,
            current_difficulty=diff,
            stage_number=1,
        )
        stage = build_procedural_stage(plan=plan, seed_val=42)
        rows = stage["rows"]
        assert len(rows) >= 11
        assert all(len(r) == 10 for r in rows)
        flat = "".join(rows)
        assert flat.count("P") == 1
        assert flat.count("E") == 1
        assert rows[-1] == "XXOOOOOOXX"


def test_penguin_land_sanitize_rows_repairs_bad_llm_output():
    from app.ai_modules.penguin_land.ai_generator import _sanitize_rows

    fallback = [
        "..........",
        "..P.E..G..",
        "X######XXX",
        "X........X",
        "X..####..X",
        "X........X",
        "X..====..X",
        "X........X",
        "XXOOOOOOXX",
    ]
    # Too short -> returns fallback
    assert _sanitize_rows(["..."], fallback) == fallback

    # Invalid chars & duplicate P/E/O repaired cleanly
    noisy = [
        "zzzzzzzzzz",
        "..P.E..P..",
        "a@@..$$..b",
        "X..P.E.O.X",
        "X..####..X",
        "X..G..F..X",
        "X..====..X",
        "X........X",
        "bad_bottom",
    ]
    repaired = _sanitize_rows(noisy, fallback)
    assert len(repaired) == 9
    assert all(len(r) == 10 for r in repaired)
    assert repaired[0] == ".........."
    assert repaired[1] == "..P.E..G.."
    assert repaired[-1] == "XXOOOOOOXX"
    flat = "".join(repaired)
    assert flat.count("P") == 1
    assert flat.count("E") == 1


def test_penguin_land_monster_defense_removed(client):
    headers = _login(client, "plnomd")
    dash = client.get("/api/services/dashboard", headers=headers)
    assert dash.status_code == 200
    slugs = {s["slug"] for s in dash.json()["all_services"]}
    assert "app-07" not in slugs
    assert "next-penguin-land" in slugs
    assert client.post("/api/ai-apps/app-07/run", headers=headers, json={"action": "init"}).status_code == 404
