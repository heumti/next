"""brain-check 단독 테스트: pytest tests/apps/test_brain_check.py

세 부분으로 나뉩니다.
1. 문제 생성·채점(games) 단위 테스트: DB·AI 없이 seed 고정으로 결과를 정확히 확인합니다.
2. API 흐름 테스트: 시작 → 제출 → 기록 → 해설 (Mock 모드, 결정적)
3. 전용 DB 테스트
"""

import pytest
from sqlalchemy import inspect

from app.ai_modules.brain_check import MODULE, _compat, db as bc_db, games, rotation, stroop
from app.ai_modules.brain_check.prompt import mock_explanation
from app.ai_modules.brain_check.team_entry import TEAM_SLUG

# 개발 포털은 서비스 정의(MODULE)의 slug, 팀 포털은 자리 번호(app-12)로 등록됩니다. 같은 파일을 두 곳에서 씁니다.
SLUG = MODULE.slug if MODULE is not None else TEAM_SLUG
RUN_URL = f"/api/ai-apps/{SLUG}/run"


@pytest.fixture(autouse=True)
def isolated_service_db(tmp_path, monkeypatch):
    """테스트마다 서비스 전용 DB를 새 임시 파일로 바꿉니다 (포털 DB와 별개라 코어 conftest가 비워 주지 않음)."""
    path = tmp_path / "brain_check_test.db"
    monkeypatch.setenv("BRAIN_CHECK_DATABASE_URL", f"sqlite:///{path.as_posix()}")
    bc_db.reset_engine()
    yield path
    bc_db.reset_engine()


def _headers(client, name: str = "brain_check_user") -> dict[str, str]:
    user = {
        "username": name,
        "name": "역량 게임 연습장 테스터",
        "email": f"{name}@example.com",
        "password": "Password!123",
    }
    client.post("/api/auth/register", json=user)
    token = client.post(
        "/api/auth/login",
        json={"username": user["username"], "password": user["password"]},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _post(client, headers, payload):
    return client.post(RUN_URL, headers=headers, json=payload)


def _stored_items(session_id: str) -> list[dict]:
    """테스트만 정답을 알기 위해 DB에서 원본 문제를 꺼냅니다 (API는 정답을 주지 않으므로)."""
    with bc_db.service_session(None) as s:
        return s.get(bc_db.GameSession, session_id).items


# ---------- 1. 문제 생성·채점 ----------
def test_same_seed_makes_same_game():
    assert games.make_nback(42) == games.make_nback(42)
    assert games.make_rule(42) == games.make_rule(42)
    assert games.make_rule(42) != games.make_rule(43)


def test_generated_games_follow_rules():
    # 시드 200개를 테스트 하나 안에서 돕니다. 테스트를 200개로 나누면 코어 conftest가 매번 포털 DB를 새로 만들어 몇 분이 걸립니다.
    for seed in range(200):
        _check_generated(seed)


def _check_generated(seed):
    for level in range(1, 7):
        config, nback = games.make_nback(seed, level)
        assert config["n"] == level and len(nback) == level + 20
        for i, it in enumerate(nback):
            # 일치 표시와 실제 도형이 어긋나면(우연한 일치 포함) 채점이 틀어집니다.
            assert (i >= level and it["shape"] == nback[i - level]["shape"]) == it["is_target"]
        # 판단할 칸은 단계와 상관없이 20개, 그중 일치 칸은 20~40%
        assert sum(it["judged"] for it in nback) == 20
        assert 4 <= sum(it["is_target"] for it in nback) <= 8

    _, rule = games.make_rule(seed)
    assert [q["category"] for q in rule][6:] == ["combo"] * 4
    for q in rule:
        assert len({str(o) for o in q["options"]}) == 4  # 보기가 겹치면 정답이 둘이 됩니다
        # 세모는 120°마다 같은 모양이라 45° 회전이 헷갈립니다. 회전 규칙은 겹치는 각도가 없는 화살표만 씁니다.
        if "rotate" in q["rules"]:
            assert all(t["shape"] == "arrow" for t in q["sequence"] + q["options"])
        assert 0 <= q["answer"] <= 3


def test_nback_level_range_and_recommendation():
    with pytest.raises(ValueError):
        games.make_nback(1, 7)
    assert games.recommend_level(2, 85) == 3
    assert games.recommend_level(2, 84) == 2
    assert games.recommend_level(2, 59) == 1
    assert games.recommend_level(6, 100) == 6  # 가장 높은 단계에서는 그대로
    assert games.recommend_level(1, 0) == 1


def test_public_items_hide_answers():
    _, nback = games.make_nback(1)
    _, rule = games.make_rule(1)
    assert all(set(it) == {"index", "shape"} for it in games.public_nback(nback))
    assert all(set(it) == {"index", "sequence", "options"} for it in games.public_rule(rule))


def test_score_nback_perfect_and_too_fast():
    _, items = games.make_nback(7)
    perfect = {it["index"]: {"choice": 1, "rt_ms": 600} for it in items if it["is_target"]}
    r = games.score_nback(items, perfect)
    assert r["score"] == 100 and r["avg_rt_ms"] == 600 and r["flags"] == []

    # 정답이어도 100ms 만에 누르면 사람이 낼 수 없는 속도라 오답 처리하고 표시합니다.
    first = next(it["index"] for it in items if it["is_target"])
    r = games.score_nback(items, {**perfect, first: {"choice": 1, "rt_ms": 100}})
    assert r["score"] < 100
    assert r["flags"] == [{"index": first, "reason": "too_fast"}]


def test_score_nback_no_presses_counts_only_non_targets():
    _, items = games.make_nback(7)
    r = games.score_nback(items, {})
    judged = [it for it in items if it["judged"]]
    non_targets = sum(not it["is_target"] for it in judged)
    # 아무것도 안 누르면 정확도는 70% 안팎이지만 점수는 50점입니다(가만히 있기만 해서 점수를 얻지 못하게).
    assert r["score"] == 50
    assert r["accuracy"] == round(non_targets / len(judged), 3)

    pressed_all = {it["index"]: {"choice": 1, "rt_ms": 500} for it in judged}
    assert games.score_nback(items, pressed_all)["score"] == 50  # 다 눌러도 50점
    assert r["by_category"]["target"]["correct"] == 0
    assert r["avg_rt_ms"] is None


def test_score_rule_counts_by_category():
    _, items = games.make_rule(3)
    answers = {q["index"]: {"choice": q["answer"], "rt_ms": 5000} for q in items[:6]}
    r = games.score_rule(items, answers)  # 조합 4문항은 답하지 않음 → 시간 초과
    assert r["score"] == 60
    assert r["by_category"]["combo"] == {"correct": 0, "total": 4}
    assert r["items"][9]["choice"] == -1


def test_mock_explanation_is_deterministic_and_uses_given_numbers():
    _, items = games.make_rule(3)
    r = games.score_rule(items, {0: {"choice": items[0]["answer"], "rt_ms": 4000}})
    a = mock_explanation("rule", r, [30, 10])
    assert a == mock_explanation("rule", r, [30, 10])
    assert "10점" in a.summary and "내려갔습니다" in a.summary
    assert "합격" not in a.model_dump_json()


# ---------- 2. API 흐름 ----------
def test_team_entry_validates_and_hides_internal_errors(monkeypatch):
    """팀 포털 입구: 형식 오류는 422, 내부 오류는 내용 없는 502로 바꿉니다(팀 라우터가 str(exc)를 화면에 싣기 때문)."""
    import asyncio

    from fastapi import HTTPException

    from app.ai_modules.brain_check import team_entry

    with pytest.raises(HTTPException) as bad:
        asyncio.run(team_entry.run_team({"mode": "start", "game": "nope"}, 1))
    assert bad.value.status_code == 422

    async def explode(req, ctx):
        raise RuntimeError("sk-secret-in-message")

    monkeypatch.setattr(team_entry, "run", explode)
    with pytest.raises(HTTPException) as err:
        asyncio.run(team_entry.run_team({"mode": "history"}, 1))
    assert err.value.status_code == 502 and "sk-secret" not in str(err.value.detail)


def test_brain_check_is_listed_on_dashboard(client):
    dash = client.get("/api/services/dashboard", headers=_headers(client)).json()
    assert SLUG in {s["slug"] for s in dash["all_services"]}


def test_full_rule_flow(client):
    h = _headers(client)
    start = _post(client, h, {"mode": "start", "game": "rule"})
    assert start.status_code == 200, start.text
    body = start.json()["result"]
    assert len(body["items"]) == 10 and "answer" not in body["items"][0]

    items = _stored_items(body["session_id"])
    answers = [{"index": q["index"], "choice": q["answer"], "rt_ms": 3000} for q in items]
    answers[0]["choice"] = (items[0]["answer"] + 1) % 4  # 1문항만 틀리게
    sub = _post(client, h, {"mode": "submit", "session_id": body["session_id"], "answers": answers})
    assert sub.status_code == 200, sub.text
    res = sub.json()["result"]
    assert res["score"] == 90 and res["avg_rt_ms"] == 3000
    assert res["items"][0]["correct"] is False

    # 다시 제출해도 다시 채점하지 않습니다(점수를 고쳐 쓰지 못하게).
    again = _post(client, h, {"mode": "submit", "session_id": body["session_id"], "answers": []})
    assert again.json()["result"]["score"] == 90

    hist = _post(client, h, {"mode": "history"}).json()["result"]["items"]
    assert [x["score"] for x in hist] == [90]

    ex = _post(client, h, {"mode": "explain", "session_id": body["session_id"]}).json()["result"]
    assert ex["cached"] is False and ex["source"] == "ai"  # Mock 모드에서는 mock 값이 AI 응답 자리에 옵니다
    assert 1 <= len(ex["strengths"]) <= 3 and ex["practice_tip"]
    ex2 = _post(client, h, {"mode": "explain", "session_id": body["session_id"]}).json()["result"]
    assert ex2["cached"] is True and ex2["summary"] == ex["summary"]


def test_nback_flow_and_history_filter(client):
    h = _headers(client)
    sid = _post(client, h, {"mode": "start", "game": "nback"}).json()["result"]["session_id"]
    items = _stored_items(sid)
    answers = [{"index": it["index"], "choice": 1, "rt_ms": 700} for it in items if it["is_target"]]
    res = _post(client, h, {"mode": "submit", "session_id": sid, "answers": answers}).json()["result"]
    assert res["score"] == 100

    rule_sid = _post(client, h, {"mode": "start", "game": "rule"}).json()["result"]["session_id"]
    _post(client, h, {"mode": "submit", "session_id": rule_sid, "answers": []})
    hist = _post(client, h, {"mode": "history", "game": "nback"}).json()["result"]["items"]
    assert [x["game"] for x in hist] == ["nback"]


def test_nback_level_six_flow_recommends_and_compares_same_level(client):
    h = _headers(client)

    def play(level, perfect):
        start = _post(client, h, {"mode": "start", "game": "nback", "level": level}).json()["result"]
        assert start["config"]["n"] == level and len(start["items"]) == level + 20
        items = _stored_items(start["session_id"])
        answers = [
            {"index": it["index"], "choice": 1, "rt_ms": 800}
            for it in items
            if it["is_target"] == perfect and it["judged"]
        ]
        res = _post(client, h, {"mode": "submit", "session_id": start["session_id"], "answers": answers}).json()
        return start["session_id"], res["result"]

    _, low = play(6, perfect=False)  # 일치 칸은 놓치고 아닌 칸만 누름 → 0점
    assert low["score"] == 0 and low["level"] == 6 and low["next_level"] == 5
    _, other = play(3, perfect=True)  # 다른 단계 기록: 6단계 비교에 섞이면 안 됨
    assert other["next_level"] == 4
    sid, high = play(6, perfect=True)
    assert high["score"] == 100 and high["next_level"] == 6

    hist = _post(client, h, {"mode": "history", "game": "nback"}).json()["result"]["items"]
    assert [x["level"] for x in hist] == [6, 3, 6]

    ex = _post(client, h, {"mode": "explain", "session_id": sid}).json()["result"]
    # 같은 6단계 기록(0점 → 100점)끼리만 비교하므로 "올랐습니다". 3단계 100점이 섞였다면 "같았습니다"가 됩니다.
    assert "6단계" in ex["summary"] and "올랐습니다" in ex["summary"]
    assert "6개 도형" in ex["practice_tip"]


def test_explain_before_submit_is_conflict(client):
    h = _headers(client)
    sid = _post(client, h, {"mode": "start", "game": "rule"}).json()["result"]["session_id"]
    r = _post(client, h, {"mode": "explain", "session_id": sid})
    assert r.status_code == 409


def test_other_users_session_looks_missing(client):
    owner = _headers(client, "brain_check_owner")
    other = _headers(client, "brain_check_other")
    sid = _post(client, owner, {"mode": "start", "game": "rule"}).json()["result"]["session_id"]
    stolen = _post(client, other, {"mode": "submit", "session_id": sid, "answers": []})
    missing = _post(client, other, {"mode": "submit", "session_id": "0" * 32, "answers": []})
    assert stolen.status_code == missing.status_code == 404
    assert stolen.json() == missing.json()
    assert _post(client, other, {"mode": "history"}).json()["result"]["items"] == []


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"mode": "start", "game": "hanoi"},  # 아직 없는 게임
        {"mode": "start", "game": "stroop", "level": 2},  # 단계는 기억 짝 찾기에만
        {"mode": "submit", "session_id": "not-hex", "answers": []},
        {"mode": "submit", "session_id": "a" * 32, "answers": [{"index": 0, "choice": 9, "rt_ms": 1}]},
        {"mode": "submit", "session_id": "a" * 32,
         "answers": [{"index": 0, "choice": 1, "rt_ms": 500}, {"index": 0, "choice": 0, "rt_ms": 500}]},
        {"mode": "history", "limit": 0},
        {"mode": "start", "game": "nback", "level": 7},
        {"mode": "start", "game": "nback", "level": 0},
        {"mode": "start", "game": "rule", "level": 3},  # 규칙 찾기에는 단계가 없음
    ],
)
def test_rejects_invalid_payload(client, payload):
    r = _post(client, _headers(client), payload)
    assert r.status_code == 422


def test_answer_outside_game_range_is_rejected(client):
    h = _headers(client)
    sid = _post(client, h, {"mode": "start", "game": "nback"}).json()["result"]["session_id"]
    # 기억 짝 찾기에는 보기 3번이 없습니다. 스키마(0~3)는 통과하지만 게임 규칙으로 막아야 합니다.
    r = _post(client, h, {"mode": "submit", "session_id": sid, "answers": [{"index": 5, "choice": 3, "rt_ms": 500}]})
    assert r.status_code == 422


def test_explain_falls_back_when_ai_fails(client, monkeypatch):
    """AI 호출이 실패해도 502가 아니라 코드가 만든 기본 해설을 주고, 저장하지 않습니다."""
    async def boom(self, *args, **kwargs):
        raise RuntimeError("secret-ish detail")

    # 두 환경 모두 _compat.JsonChat을 거쳐 AI를 부르므로 여기를 실패시킵니다.
    monkeypatch.setattr(_compat.JsonChat, "chat_json", boom)
    h = _headers(client)
    sid = _post(client, h, {"mode": "start", "game": "rule"}).json()["result"]["session_id"]
    _post(client, h, {"mode": "submit", "session_id": sid, "answers": []})
    r = _post(client, h, {"mode": "explain", "session_id": sid})
    assert r.status_code == 200, r.text
    assert r.json()["result"]["source"] == "basic"
    with bc_db.service_session(None) as s:
        assert s.query(bc_db.GameResult).one().explanation is None


# ---------- 3. 전용 DB ----------
def test_service_db_is_separate_file(client, isolated_service_db):
    _post(client, _headers(client), {"mode": "start", "game": "rule"})
    tables = inspect(bc_db._engine).get_table_names()
    assert set(tables) == {"app_brain_check_sessions", "app_brain_check_results"}
    assert isolated_service_db.exists()


def test_purge_user_data(client):
    h = _headers(client)
    sid = _post(client, h, {"mode": "start", "game": "rule"}).json()["result"]["session_id"]
    _post(client, h, {"mode": "submit", "session_id": sid, "answers": []})
    with bc_db.service_session(None) as s:
        user_id = s.get(bc_db.GameSession, sid).user_id
    assert bc_db.purge_user_data(user_id) == 1
    with bc_db.service_session(None) as s:
        assert s.query(bc_db.GameResult).count() == 0


def test_resolve_db_url_follows_core_test_db(monkeypatch):
    monkeypatch.delenv("BRAIN_CHECK_DATABASE_URL", raising=False)
    monkeypatch.delenv("SERVICE_DB_DIR", raising=False)
    url = bc_db.resolve_db_url("sqlite:///D:/x/test_app.db")
    assert url == "sqlite:///D:/x/service_dbs/brain_check.test_app.db"


# ---------- 2차: 색 글자 집중 · 도형 회전 판단 · 연습 라운드 (설계서 §9) ----------
def test_stroop_generation_rules():
    for seed in range(100):
        config, items = stroop.make(seed)
        assert config["questions"] == len(items) == 24
        # 절반은 간섭 문항, 정답은 언제나 잉크 색 번호
        assert sum(it["category"] == "incongruent" for it in items) == 12
        for it in items:
            assert it["answer"] == stroop.COLORS.index(it["ink"])
            same = it["word"] == stroop.COLOR_WORDS[it["ink"]]
            assert same == (it["category"] == "congruent")
        # 같은 잉크 색이 세 번 연달아 나오지 않음
        inks = [it["ink"] for it in items]
        assert all(not (inks[i] == inks[i - 1] == inks[i - 2]) for i in range(2, len(inks)))
    assert stroop.make(5) == stroop.make(5)


def test_stroop_score_and_interference():
    _, items = stroop.make(11)
    # 일치 문항은 500ms, 간섭 문항은 700ms에 모두 맞힘 → 간섭 비용 200ms
    answers = {
        it["index"]: {"choice": it["answer"], "rt_ms": 500 if it["category"] == "congruent" else 700}
        for it in items
    }
    res = stroop.score(items, answers, games.MIN_HUMAN_RT_MS)
    assert res["score"] == 100 and res["extra"]["interference_ms"] == 200
    # 답이 없는 문항은 시간 초과(오답), 너무 빠른 답은 오답 + 표시
    first = items[0]["index"]
    res2 = stroop.score(items, {first: {"choice": items[0]["answer"], "rt_ms": 100}}, games.MIN_HUMAN_RT_MS)
    assert res2["score"] == 0 and res2["flags"] == [{"index": first, "reason": "too_fast"}]
    assert res2["extra"]["interference_ms"] is None


def test_rotation_shapes_are_chiral_and_answers_match():
    for seed in range(60):
        config, items = rotation.make(seed)
        assert config["questions"] == len(items) == 20
        assert sum(it["mirrored"] for it in items) == 10
        assert sorted({it["angle"] for it in items}) == [0, 90, 180, 270]
        for it in items:
            base = [tuple(c) for c in it["base"]]
            compare = [tuple(c) for c in it["compare"]]
            assert 6 <= len(base) <= 7 and rotation.is_chiral(base)
            # 비교 도형이 기준 도형의 어떤 회전과 겹치면 "같음", 아니면 "뒤집힘"이어야 정답이 하나뿐입니다.
            same = any(rotation.rotate(base, a) == compare for a in rotation.ANGLES)
            assert same == (not it["mirrored"]) == (it["answer"] == 0)


def test_rotation_symmetric_shape_is_not_chiral():
    # 막대 모양은 거울로 뒤집어도 같은 모양이라 문제로 쓸 수 없습니다.
    assert not rotation.is_chiral([(0, 0), (1, 0), (2, 0), (3, 0)])
    assert rotation.is_chiral([(0, 0), (0, 1), (0, 2), (1, 2)])  # L자


def test_rotation_score_tracks_angle_times():
    _, items = rotation.make(4)
    answers = {it["index"]: {"choice": it["answer"], "rt_ms": 1000 + it["angle"] * 10} for it in items}
    res = rotation.score(items, answers, games.MIN_HUMAN_RT_MS)
    assert res["score"] == 100
    assert res["extra"]["rt_by_angle"] == {"0": 1000, "90": 1900, "180": 2800, "270": 3700}


def test_practice_differs_from_main_and_has_answers():
    for game in games.GAME_NAMES:
        _, main = games.make_game(game, 123, 3 if game == "nback" else None)
        practice = games.make_practice(game, 123, 3 if game == "nback" else None)
        assert practice and practice != main[: len(practice)]
        # 연습은 바로 맞음·틀림을 보여 주므로 정답을 포함합니다.
        key = "is_target" if game == "nback" else "answer"
        assert all(key in it for it in practice)
    nback_practice = games.make_practice("nback", 9, 4)
    assert sum(it["judged"] for it in nback_practice) == 8
    assert 2 <= sum(it["is_target"] for it in nback_practice) <= 4


@pytest.mark.parametrize("game,count", [("stroop", 24), ("rotation", 20)])
def test_new_game_flow(client, game, count):
    h = _headers(client, f"bc_{game}")
    start = _post(client, h, {"mode": "start", "game": game})
    assert start.status_code == 200, start.text
    body = start.json()["result"]
    assert len(body["items"]) == count and body["practice"]
    # 본 문제에는 정답·유형이 없습니다.
    assert not {"answer", "category", "mirrored", "angle"} & set(body["items"][0])

    items = _stored_items(body["session_id"])
    answers = [{"index": it["index"], "choice": it["answer"], "rt_ms": 800} for it in items]
    res = _post(client, h, {"mode": "submit", "session_id": body["session_id"], "answers": answers}).json()["result"]
    assert res["score"] == 100 and res["level"] is None
    assert res["extra"]  # 간섭 비용 / 각도별 시간

    hist = _post(client, h, {"mode": "history", "game": game}).json()["result"]["items"]
    assert [x["game"] for x in hist] == [game]
    ex = _post(client, h, {"mode": "explain", "session_id": body["session_id"]}).json()["result"]
    assert ex["source"] == "ai" and ex["practice_tip"]


def test_new_game_choice_range_is_checked(client):
    h = _headers(client)
    sid = _post(client, h, {"mode": "start", "game": "rotation"}).json()["result"]["session_id"]
    # 도형 회전은 0(같음)·1(뒤집힘)만 있습니다.
    r = _post(client, h, {"mode": "submit", "session_id": sid, "answers": [{"index": 0, "choice": 2, "rt_ms": 900}]})
    assert r.status_code == 422
    sid2 = _post(client, h, {"mode": "start", "game": "stroop"}).json()["result"]["session_id"]
    r2 = _post(client, h, {"mode": "submit", "session_id": sid2, "answers": [{"index": 24, "choice": 0, "rt_ms": 900}]})
    assert r2.status_code == 422  # 24문항이라 index 24는 없음


def test_stroop_mock_explanation_mentions_interference():
    result = {
        "score": 92, "accuracy": 0.917, "avg_rt_ms": 640, "flags": [],
        "by_category": {"congruent": {"correct": 12, "total": 12}, "incongruent": {"correct": 10, "total": 12}},
        "extra": {"interference_ms": 180, "congruent_rt_ms": 560, "incongruent_rt_ms": 740},
    }
    ex = mock_explanation("stroop", result, [92])
    assert "180ms" in ex.summary and "색 글자 집중" in ex.summary
    # 간섭 문항이 오히려 빨랐으면 "더 걸렸다"고 쓰지 않습니다.
    faster = mock_explanation("stroop", {**result, "extra": {**result["extra"], "interference_ms": -30}}, [92])
    assert "-30ms" not in faster.summary and "늦어지지 않았습니다" in faster.summary
