import pytest

from app.ai_modules.aqua_quest.db import reset_aqua_quest_engine
from app.ai_modules.aqua_quest.stages import get_preset_stages, is_stage_solvable


@pytest.fixture(autouse=True)
def isolated_aqua_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_aqua_quest.db"
    monkeypatch.setenv("AQUA_QUEST_DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    reset_aqua_quest_engine()
    yield
    reset_aqua_quest_engine()


def _register_and_login(client, username: str) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": "게임유저",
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


def test_all_11_preset_stages_meet_difficulty_counts_size_speed_and_solvability():
    stages = get_preset_stages()
    assert len(stages) == 11

    counts = {}
    for st in stages:
        counts[st["difficulty"]] = counts.get(st["difficulty"], 0) + 1
        assert st["rows"] >= 20
        assert st["cols"] >= 20
        assert st["max_dry_steps"] == 10
        assert st["trail_duration_ms"] == 3000
        # Enemy speed must be ~1.2x player speed
        ratio = st["player_step_ms"] / st["enemy_step_ms"]
        assert abs(ratio - 1.2) < 0.01
        assert len(st["treasures"]) >= 4
        assert len(st["enemies"]) >= 1
        assert is_stage_solvable(st, max_dry=10), f"Stage {st['stage_number']} failed solvability check"

    assert counts == {"easy": 3, "normal": 3, "hard": 2, "master": 3}


def test_aqua_quest_init_preset_fetch_and_ai_adaptive_generation(client):
    headers = _register_and_login(client, "aqua_player_1")

    # 1) Init returns all 11 presets and initial Stage 1
    init_res = client.post(
        "/api/ai-apps/app-08/run",
        json={"action": "init"},
        headers=headers,
    )
    assert init_res.status_code == 200
    data = init_res.json()["result"]
    assert len(data["presets"]) == 11
    assert data["preset_counts"] == {"easy": 3, "normal": 3, "hard": 2, "master": 3}
    assert data["initial_stage"]["rows"] >= 20
    assert data["initial_stage"]["cols"] >= 20

    # 2) Fetch Master preset stage 11 (without using AI API)
    st11_res = client.post(
        "/api/ai-apps/app-08/run",
        json={"action": "get_preset_stage", "stage_number": 11},
        headers=headers,
    )
    assert st11_res.status_code == 200
    st11 = st11_res.json()["result"]["stage"]
    assert st11["difficulty"] == "master"
    assert st11["rows"] == 24 and st11["cols"] == 24

    # 3) AI adaptive next stage for easy_clear -> steps up difficulty (easy -> normal)
    gen_easy = client.post(
        "/api/ai-apps/app-08/run",
        json={
            "action": "generate_next_stage",
            "current_stage_number": 1,
            "current_difficulty": "easy",
            "outcome": "easy_clear",
            "elapsed_seconds": 14.2,
            "max_dry_steps": 4,
            "retries": 0,
            "treasures_collected": 4,
            "treasures_total": 4,
        },
        headers=headers,
    )
    assert gen_easy.status_code == 200
    st_easy_next = gen_easy.json()["result"]["stage"]
    assert st_easy_next["source"] == "ai"
    assert st_easy_next["stage_number"] == 2
    assert st_easy_next["difficulty"] == "normal"
    assert st_easy_next["rows"] >= 20 and st_easy_next["cols"] >= 20
    assert is_stage_solvable(st_easy_next, max_dry=10)
    assert "쉽게 클리어" in st_easy_next["ai_note"]

    # 4) AI adaptive next stage for gameover (dry_steps) -> steps down difficulty & assists
    gen_over = client.post(
        "/api/ai-apps/app-08/run",
        json={
            "action": "generate_next_stage",
            "current_stage_number": 5,
            "current_difficulty": "hard",
            "outcome": "gameover",
            "death_reason": "dry_steps",
            "elapsed_seconds": 22.0,
            "max_dry_steps": 11,
            "retries": 1,
            "treasures_collected": 3,
            "treasures_total": 8,
        },
        headers=headers,
    )
    assert gen_over.status_code == 200
    st_over_next = gen_over.json()["result"]["stage"]
    assert st_over_next["source"] == "ai"
    assert st_over_next["stage_number"] == 5
    assert st_over_next["difficulty"] == "normal"
    assert is_stage_solvable(st_over_next, max_dry=10)
    assert "10칸" in st_over_next["ai_note"]

    # 5) AI adaptive next stage for hard_clear -> keeps difficulty and reinforces safe water
    gen_hard = client.post(
        "/api/ai-apps/app-08/run",
        json={
            "action": "generate_next_stage",
            "current_stage_number": 4,
            "current_difficulty": "normal",
            "outcome": "hard_clear",
            "elapsed_seconds": 95.0,
            "max_dry_steps": 9,
            "retries": 2,
            "treasures_collected": 6,
            "treasures_total": 6,
        },
        headers=headers,
    )
    assert gen_hard.status_code == 200
    st_hard_next = gen_hard.json()["result"]["stage"]
    assert st_hard_next["difficulty"] == "normal"
    assert st_hard_next["stage_number"] == 5
    assert is_stage_solvable(st_hard_next, max_dry=10)
    assert "어렵게 클리어" in st_hard_next["ai_note"]

    # Run history was persisted in isolated aqua_quest.db
    assert len(gen_hard.json()["result"]["recent_runs"]) >= 3
