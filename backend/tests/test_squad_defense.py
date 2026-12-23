import pytest

from app.ai_modules.squad_defense.db import reset_squad_defense_engine


@pytest.fixture(autouse=True)
def isolated_squad_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_squad_defense.db"
    monkeypatch.setenv("SQUAD_DEFENSE_DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    reset_squad_defense_engine()
    yield
    reset_squad_defense_engine()


def _register_and_login(client, username: str) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": "전투유저",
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


def test_squad_defense_init_rules_and_ai_next_stage_generation(client):
    headers = _register_and_login(client, "squad_player_1")

    # 1) Init returns weapons, 5 monster tiers with ascending size & defense, obstacles, and Stage 1
    init_res = client.post(
        "/api/ai-apps/app-07/run",
        json={"action": "init"},
        headers=headers,
    )
    assert init_res.status_code == 200
    data = init_res.json()["result"]

    weapons = data["weapons"]
    assert len(weapons) == 4
    assert {w["unit_class"] for w in weapons} == {"총병", "경화병", "중화병", "포병"}
    for w in weapons:
        assert 1.0 <= w["fire_rate_mult"] <= 3.0
        assert 1.0 <= w["damage_mult"] <= 10.0

    tiers = sorted(data["monster_tiers"], key=lambda t: t["tier"])
    assert len(tiers) == 5
    for i in range(1, len(tiers)):
        assert tiers[i]["radius"] > tiers[i - 1]["radius"]
        assert tiers[i]["base_defense"] > tiers[i - 1]["base_defense"]

    # Defense >= 100 scales to 5x base monster radius (20px -> 100px, halved max scale)
    from app.ai_modules.squad_defense.stages import (
        BASE_MONSTER_RADIUS,
        MAX_MONSTER_SCALE,
        compute_monster_radius,
    )

    assert BASE_MONSTER_RADIUS == 20.0
    assert MAX_MONSTER_SCALE == 5.0
    assert compute_monster_radius(1) == int(BASE_MONSTER_RADIUS)
    assert compute_monster_radius(100) == int(BASE_MONSTER_RADIUS * 5)
    assert compute_monster_radius(150) == int(BASE_MONSTER_RADIUS * 5)
    assert tiers[-1]["base_defense"] >= 100
    assert tiers[-1]["radius"] == int(BASE_MONSTER_RADIUS * 5)

    st1 = data["initial_stage"]
    assert st1["stage_number"] == 1
    assert st1["homing_y_ratio"] == 0.90
    assert st1["max_allies"] == 20
    assert st1["max_fire_rate_mult"] == 3.0
    assert st1["max_damage_mult"] == 10.0
    assert len(st1["enemies"]) >= 12
    assert len(st1["obstacles"]) >= 4
    obs_types_catalog = {o["type"] for o in data["obstacles"]}
    assert {"rock", "log", "puddle", "trap"}.issubset(obs_types_catalog)
    # Continuous wide log & puddle obstacles (span >= 2, width >= 110) must appear
    wide_obs = [o for o in st1["obstacles"] if o["type"] in ("log", "puddle") and o["span"] >= 2]
    assert len(wide_obs) >= 2
    assert all(o["width"] >= 110 for o in wide_obs)
    # Non-puddle obstacles (rock, log, trap) are destructible with HP > 0; puddles are indestructible
    for o in st1["obstacles"]:
        if o["type"] == "puddle":
            assert o["destructible"] is False
            assert o["hp"] == 0
        else:
            assert o["destructible"] is True
            assert o["hp"] > 0
    # Rocks appear in varied sizes
    rocks = [o for o in st1["obstacles"] if o["type"] == "rock"]
    assert len({r["width"] for r in rocks}) >= 2
    assert any(it["type"] == "weapon" for it in st1["items"])
    assert any(it["type"] == "ally_add" for it in st1["items"])
    assert any(it["type"] == "ally_sub" for it in st1["items"])
    # Verify treasure chest defense & contact-only metadata by item type
    for it in st1["items"]:
        if it["type"] in ("weapon", "fire_rate_up", "damage_up"):
            assert it["defense"] > 0
            assert it["shootable"] is True
            assert it["apply_on_contact_only"] is False
        elif it["type"] == "ally_sub":
            assert it["ally_delta"] < 0
            assert it["shootable"] is True
            assert it["apply_on_contact_only"] is True
        elif it["type"] == "ally_add":
            assert it["ally_delta"] > 0
            assert it["shootable"] is False
            assert it["apply_on_contact_only"] is True

    # 2) Clear Stage 1 (squad survived: squad_remaining=9 > 0) -> AI generates Stage 2
    gen_clear = client.post(
        "/api/ai-apps/app-07/run",
        json={
            "action": "generate_next_stage",
            "current_stage_number": 1,
            "stage_title": st1["title"],
            "total_enemies": 20,
            "killed_enemies": 20,
            "escaped_enemies": 0,
            "squad_remaining": 9,
            "weapon_id": "smg",
            "fire_rate_mult": 2.15,
            "damage_mult": 2.1,
        },
        headers=headers,
    )
    assert gen_clear.status_code == 200
    r_clear = gen_clear.json()["result"]
    assert r_clear["cleared"] is True
    st2 = r_clear["stage"]
    assert st2["source"] == "ai"
    assert st2["stage_number"] == 2
    assert len(st2["enemies"]) >= 12
    assert len(st2["obstacles"]) >= 2
    assert len(st2["items"]) >= 3
    assert st2["ai_note"]

    # 3) Failed Stage 2 (squad wiped out: squad_remaining=0) -> AI generates reinforced retry Stage 2
    gen_fail = client.post(
        "/api/ai-apps/app-07/run",
        json={
            "action": "generate_next_stage",
            "current_stage_number": 2,
            "stage_title": st2["title"],
            "total_enemies": 20,
            "killed_enemies": 17,
            "escaped_enemies": 3,
            "squad_remaining": 0,
            "weapon_id": "smg",
            "fire_rate_mult": 1.8,
            "damage_mult": 1.3,
        },
        headers=headers,
    )
    assert gen_fail.status_code == 200
    r_fail = gen_fail.json()["result"]
    assert r_fail["cleared"] is False
    st_retry = r_fail["stage"]
    assert st_retry["source"] == "ai"
    assert st_retry["stage_number"] == 2
    assert any(it["type"] == "ally_add" for it in st_retry["items"])
    assert len(r_fail["recent_runs"]) >= 2

    # 4) Custom AI stage generation options (적군 수 증가, 적군 레벨 증가, ITEM 대폭 증가, 사용자 코멘트)
    gen_boost = client.post(
        "/api/ai-apps/app-07/run",
        json={
            "action": "generate_next_stage",
            "current_stage_number": 1,
            "stage_title": st1["title"],
            "cleared": True,
            "total_enemies": 18,
            "killed_enemies": 18,
            "escaped_enemies": 0,
            "squad_remaining": 10,
            "weapon_id": "heavy",
            "fire_rate_mult": 2.8,
            "damage_mult": 6.2,
            "enemy_count_adj": "increase",
            "enemy_level_adj": "increase",
            "item_adj": "boost",
            "custom_comment": "보스 비중을 높이고 포병 보물 상자를 넉넉히 넣어주세요",
        },
        headers=headers,
    )
    assert gen_boost.status_code == 200
    st_boost = gen_boost.json()["result"]["stage"]
    assert len(st_boost["enemies"]) > len(st2["enemies"])
    assert len(st_boost["items"]) > len(st2["items"])
    assert "보스 비중을 높이고" in st_boost["ai_note"]

    # 5) Decrease options reduce enemy count & tier cleanly
    gen_easy = client.post(
        "/api/ai-apps/app-07/run",
        json={
            "action": "generate_next_stage",
            "current_stage_number": 1,
            "stage_title": st1["title"],
            "cleared": True,
            "total_enemies": 18,
            "killed_enemies": 18,
            "escaped_enemies": 0,
            "squad_remaining": 10,
            "weapon_id": "rifleman",
            "fire_rate_mult": 1.0,
            "damage_mult": 1.0,
            "enemy_count_adj": "decrease",
            "enemy_level_adj": "decrease",
            "item_adj": "normal",
            "custom_comment": "가볍게 연습할 수 있게 쉽게 만들어주세요",
        },
        headers=headers,
    )
    assert gen_easy.status_code == 200
    st_easy = gen_easy.json()["result"]["stage"]
    assert len(st_easy["enemies"]) < len(st_boost["enemies"])
    assert "가볍게 연습할 수 있게" in st_easy["ai_note"]


def test_squad_defense_clear_vs_fail_complexity_progression(client):
    """Same starting stage: CLEAR must generate a more complex wave than FAIL."""
    headers = _register_and_login(client, "squad_cmp_player")

    clear_res = client.post(
        "/api/ai-apps/app-07/run",
        json={
            "action": "generate_next_stage",
            "current_stage_number": 2,
            "stage_title": "Stage 2",
            "cleared": True,
            "total_enemies": 20,
            "killed_enemies": 20,
            "escaped_enemies": 0,
            "squad_remaining": 10,
            "weapon_id": "heavy",
            "fire_rate_mult": 2.4,
            "damage_mult": 3.5,
        },
        headers=headers,
    )
    assert clear_res.status_code == 200
    st_clear = clear_res.json()["result"]["stage"]
    assert clear_res.json()["result"]["cleared"] is True

    fail_res = client.post(
        "/api/ai-apps/app-07/run",
        json={
            "action": "generate_next_stage",
            "current_stage_number": 2,
            "stage_title": "Stage 2",
            "cleared": False,
            "total_enemies": 20,
            "killed_enemies": 14,
            "escaped_enemies": 6,
            "squad_remaining": 1,
            "weapon_id": "rifleman",
            "fire_rate_mult": 1.2,
            "damage_mult": 1.1,
        },
        headers=headers,
    )
    assert fail_res.status_code == 200
    st_fail = fail_res.json()["result"]["stage"]
    assert fail_res.json()["result"]["cleared"] is False

    # Clear stage must be strictly more complex than Fail stage
    assert st_clear["source"] == "ai"
    assert st_fail["source"] == "ai"
    assert st_clear["stage_number"] == 3
    assert st_fail["stage_number"] == 2
    assert len(st_clear["enemies"]) > len(st_fail["enemies"])
    assert len(st_clear["obstacles"]) > len(st_fail["obstacles"])
    assert st_clear["scroll_speed"] > st_fail["scroll_speed"]

    max_tier_clear = max(e["tier"] for e in st_clear["enemies"])
    max_tier_fail = max(e["tier"] for e in st_fail["enemies"])
    assert max_tier_clear >= max_tier_fail

    avg_def_clear = sum(e["defense"] for e in st_clear["enemies"]) / len(st_clear["enemies"])
    avg_def_fail = sum(e["defense"] for e in st_fail["enemies"]) / len(st_fail["enemies"])
    assert avg_def_clear > avg_def_fail

    # Fail retry stage must provide more ally reinforcement than Clear stage
    ally_add_clear = sum(it.get("ally_delta", 0) for it in st_clear["items"] if it["type"] == "ally_add")
    ally_add_fail = sum(it.get("ally_delta", 0) for it in st_fail["items"] if it["type"] == "ally_add")
    assert ally_add_fail >= ally_add_clear


def test_squad_defense_ai_generator_non_mock_and_fallbacks(monkeypatch):
    import asyncio
    import json
    from types import SimpleNamespace
    from app.ai_modules.squad_defense import ai_generator as sd_ai

    # _extract_json_block edge cases
    assert sd_ai._extract_json_block("") is None
    assert sd_ai._extract_json_block("no braces here") is None
    assert sd_ai._extract_json_block("{bad json}") is None
    assert sd_ai._extract_json_block('```json\n{"title": "ok"}\n```') == {"title": "ok"}

    # _default_stage_blueprint item_adj="increase"
    bp_inc = sd_ai._default_stage_blueprint(
        next_stage=3,
        cleared=True,
        squad_remaining=10,
        survived_ratio=0.0,
        weapon_id="heavy",
        item_adj="increase",
    )
    assert "ITEM 증가" in bp_inc["applied_tags"]

    monkeypatch.setattr(sd_ai, "get_settings", lambda: SimpleNamespace(OPENAI_MOCK_MODE=False))

    class FakeClient:
        provider = "fake-prov"
        default_model = "fake-model"

        def __init__(self, reply=None, fail=False):
            self._reply = reply
            self._fail = fail

        async def chat_completion(self, **_kwargs):
            if self._fail:
                raise RuntimeError("boom")
            return self._reply

    base_args = dict(
        next_stage_number=3,
        cleared=True,
        squad_remaining=9,
        survived_ratio=0.0,
        weapon_id="light",
        fire_rate_mult=1.6,
        damage_mult=2.0,
        user_id=11,
        custom_comment="보스를 많이 배치해 주세요",
    )

    # 1) Valid JSON blueprint (without explicit enemies list)
    reply_bp = json.dumps(
        {
            "title": "AI 전술 웨이브",
            "subtitle": "고난도 전선",
            "ai_note": "전술 배치 완료",
            "enemy_count": 24,
            "max_tier": 4,
            "defense_scale": 1.3,
            "obstacle_count": 7,
            "scroll_speed": 48.0,
            "items": [
                {"type": "ally_add", "value": 2},
                {"type": "weapon", "weapon_id": "heavy"},
                {"type": "damage_up", "value": 1.2},
            ],
        },
        ensure_ascii=False,
    )
    monkeypatch.setattr(sd_ai, "get_openai_client", lambda: FakeClient(reply=reply_bp))
    st1, prov, model = asyncio.run(sd_ai.generate_ai_battle_stage(**base_args))
    assert (prov, model) == ("fake-prov", "fake-model")
    assert st1["title"] == "AI 전술 웨이브"
    assert "보스를 많이 배치해 주세요" in st1["ai_note"]

    # 2) Explicit enemies list (>=8) -> sanitize_stage_definition path
    explicit_enemies = [
        {"tier": (i % 5) + 1, "x": 60 + (i % 4) * 90, "y": -100 - i * 80, "defense": 20 + i * 5}
        for i in range(10)
    ]
    reply_explicit = json.dumps(
        {
            "title": "직접 설계 웨이브",
            "subtitle": "커스텀 괴물",
            "ai_note": "명시적 괴물 구성",
            "scroll_speed": 45.0,
            "enemies": explicit_enemies,
            "obstacles": [{"type": "rock", "x": 120, "y": -200, "span": 1}],
            "items": [{"type": "ally_add", "value": 2}],
        },
        ensure_ascii=False,
    )
    monkeypatch.setattr(sd_ai, "get_openai_client", lambda: FakeClient(reply=reply_explicit))
    st2, _, _ = asyncio.run(sd_ai.generate_ai_battle_stage(**base_args))
    assert st2["title"] == "직접 설계 웨이브"
    assert len(st2["enemies"]) >= 8

    # 3) Exception fallback
    monkeypatch.setattr(sd_ai, "get_openai_client", lambda: FakeClient(fail=True))
    st3, _, _ = asyncio.run(sd_ai.generate_ai_battle_stage(**base_args))
    assert st3["source"] == "ai"
    assert len(st3["enemies"]) >= 12
