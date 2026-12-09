"""daily-pause 단독 테스트: pytest tests/apps/test_daily_pause.py"""

from datetime import date

import pytest

from app.ai_modules.daily_pause import handler as daily_handler
from app.ai_modules.daily_pause import message_cache, saju, work_style
from app.ai_modules.daily_pause.prompt import ieyo
from app.ai_modules.daily_pause import work_style_questions as wq
from app.ai_modules.daily_pause import work_style_types as wt
from app.ai_modules.daily_pause.fortune_seed import daily_lucky, daily_scores
from app.ai_modules.daily_pause.zodiac import find_sign
from app.ai_modules.daily_pause import MODULE
from app.ai_modules.daily_pause._compat import JsonChat
from app.ai_modules.daily_pause.team_entry import TEAM_SLUG

# 개발 포털은 서비스 정의(MODULE)의 slug, 팀 포털은 자리 번호(app-06)로 등록됩니다. 같은 파일을 두 곳에서 씁니다.
SLUG = MODULE.slug if MODULE is not None else TEAM_SLUG
RUN_URL = f"/api/ai-apps/{SLUG}/run"


def _headers(client) -> dict[str, str]:
    user = {
        "username": "daily_pause_user",
        "name": "오늘의 쉼표 테스터",
        "email": "daily_pause_user@example.com",
        "password": "Password!123",
    }
    client.post("/api/auth/register", json=user)
    token = client.post(
        "/api/auth/login",
        json={"username": user["username"], "password": user["password"]},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(autouse=True)
def _empty_message_cache():
    """테스트끼리 저장된 AI 글이 섞이지 않도록 매 테스트 전후로 비운다."""
    message_cache.clear()
    yield
    message_cache.clear()


@pytest.fixture(autouse=True)
def _service_db(tmp_path, monkeypatch):
    """타로 잠금 기록(서비스 전용 DB)을 테스트마다 새 임시 파일에 둔다: 앞 테스트에서 고른 카드가 잠겨 있으면 안 된다."""
    from app.ai_modules.daily_pause import db as service_db

    monkeypatch.setenv("DAILY_PAUSE_DATABASE_URL", f"sqlite:///{(tmp_path / 'daily_pause.db').as_posix()}")
    service_db.reset_engine()
    yield
    service_db.reset_engine()


@pytest.fixture
def fixed_today(monkeypatch):
    """'오늘'을 고정해 날짜가 바뀌어도 테스트 결과가 같게 한다."""
    day = date(2026, 12, 8)
    monkeypatch.setattr(daily_handler, "today_kst", lambda: day)
    return day


def test_daily_pause_is_listed_on_dashboard(client):
    dash = client.get("/api/services/dashboard", headers=_headers(client)).json()
    assert SLUG in {s["slug"] for s in dash["all_services"]}


# ---------- 별자리 판정 (코드만, AI 없음) ----------
@pytest.mark.parametrize(
    ("month", "day", "key"),
    [
        (3, 20, "pisces"),
        (3, 21, "aries"),  # 경계일: 하루 차이로 별자리가 바뀐다
        (12, 24, "sagittarius"),
        (12, 25, "capricorn"),  # 해를 넘기는 염소자리 시작
        (1, 1, "capricorn"),
        (1, 19, "capricorn"),
        (1, 20, "aquarius"),
        (2, 29, "pisces"),  # 윤년 생일
        (8, 23, "virgo"),
    ],
)
def test_find_sign_boundaries(month, day, key):
    assert find_sign(month, day).key == key


def test_every_day_of_year_has_exactly_one_sign():
    # 윤년 2000년의 366일을 모두 돌려 빈틈이 없는지 확인
    from datetime import timedelta

    d = date(2000, 1, 1)
    seen = set()
    while d.year == 2000:
        seen.add(find_sign(d.month, d.day).key)
        d += timedelta(days=1)
    assert len(seen) == 12


def test_daily_fortune_is_deterministic_and_changes_by_day():
    day = date(2026, 12, 8)
    assert daily_scores(day, "zodiac", "aries") == daily_scores(day, "zodiac", "aries")
    assert daily_lucky(day, "zodiac", "aries") == daily_lucky(day, "zodiac", "aries")
    # 30일 동안 점수가 한 번도 안 바뀌면 씨앗에 날짜가 안 들어간 것
    month = {
        tuple(daily_scores(date(2026, 12, n), "zodiac", "aries").model_dump().values())
        for n in range(1, 31)
    }
    assert len(month) > 1


# ---------- API ----------
def test_zodiac_runs_in_mock_mode(client, fixed_today):
    r = client.post(
        RUN_URL, headers=_headers(client), json={"mode": "zodiac", "birth_month": 3, "birth_day": 14}
    )
    assert r.status_code == 200, r.text
    result = r.json()["result"]
    assert result["mode"] == "zodiac"
    assert result["date"] == "2026-12-08"
    assert result["sign"]["key"] == "pisces"
    assert result["sign"]["period"] == "2/19~3/20"
    assert all(1 <= v <= 5 for v in result["scores"].values())
    assert result["message_source"] == "ai"
    assert result["message"].startswith("(예시 문장)")


def test_zodiac_same_sign_same_day_same_result(client, fixed_today):
    h = _headers(client)
    a = client.post(RUN_URL, headers=h, json={"mode": "zodiac", "birth_month": 3, "birth_day": 1}).json()
    b = client.post(RUN_URL, headers=h, json={"mode": "zodiac", "birth_month": 3, "birth_day": 20}).json()
    assert a["result"] == b["result"]  # 둘 다 물고기자리


def test_zodiac_falls_back_when_ai_fails(client, fixed_today, monkeypatch):
    async def broken(*_args, **_kwargs):
        raise RuntimeError("secret-key-should-not-leak")

    monkeypatch.setattr(JsonChat, "chat_json", broken)
    r = client.post(
        RUN_URL, headers=_headers(client), json={"mode": "zodiac", "birth_month": 7, "birth_day": 1}
    )
    assert r.status_code == 200, r.text
    result = r.json()["result"]
    assert result["message_source"] == "fallback"
    assert "게자리" in result["message"]
    assert "secret" not in r.text


# ---------- 하루 단위 문장 저장 ----------
def _count_ai_calls(monkeypatch):
    """실제 chat_json을 감싸 몇 번 불렸는지 센다."""
    calls = {"n": 0}
    original = JsonChat.chat_json

    async def counting(self, *args, **kwargs):
        calls["n"] += 1
        return await original(self, *args, **kwargs)

    monkeypatch.setattr(JsonChat, "chat_json", counting)
    return calls


def test_same_target_same_day_reuses_ai_message(client, fixed_today, monkeypatch):
    calls = _count_ai_calls(monkeypatch)
    h = _headers(client)
    for day in (1, 10, 20):  # 모두 물고기자리
        client.post(RUN_URL, headers=h, json={"mode": "zodiac", "birth_month": 3, "birth_day": day})
    assert calls["n"] == 1
    client.post(RUN_URL, headers=h, json={"mode": "zodiac", "birth_month": 4, "birth_day": 1})  # 양자리
    assert calls["n"] == 2


def test_saju_cache_key_includes_hour(client, fixed_today, monkeypatch):
    calls = _count_ai_calls(monkeypatch)
    h = _headers(client)
    client.post(RUN_URL, headers=h, json={"mode": "saju", "birth_date": "2000-01-01"})
    client.post(RUN_URL, headers=h, json={"mode": "saju", "birth_date": "2000-01-01", "birth_hour": 12})
    client.post(RUN_URL, headers=h, json={"mode": "saju", "birth_date": "2000-01-01", "birth_hour": 12})
    assert calls["n"] == 2  # 시각 없음 1번 + 午시 1번


def test_fallback_message_is_not_cached(client, fixed_today, monkeypatch):
    async def broken(*_args, **_kwargs):
        raise RuntimeError("down")

    monkeypatch.setattr(JsonChat, "chat_json", broken)
    h = _headers(client)
    payload = {"mode": "zodiac", "birth_month": 7, "birth_day": 1}
    assert client.post(RUN_URL, headers=h, json=payload).json()["result"]["message_source"] == "fallback"
    monkeypatch.undo()  # AI 복구
    assert client.post(RUN_URL, headers=h, json=payload).json()["result"]["message_source"] == "ai"


def test_message_cache_drops_previous_day():
    message_cache.put("2026-12-08", "zodiac", "aries", "어제 글")
    message_cache.put("2026-12-09", "zodiac", "leo", "오늘 글")
    assert message_cache.get("2026-12-08", "zodiac", "aries") is None
    assert message_cache.get("2026-12-09", "zodiac", "leo") == "오늘 글"


@pytest.mark.parametrize(
    ("word", "expected"),
    [("피치", "피치예요"), ("레몬색", "레몬색이에요"), ("라벤더", "라벤더예요"), ("세이지 그린", "세이지 그린이에요")],
)
def test_ieyo_follows_final_consonant(word, expected):
    assert ieyo(word) == expected


# ---------- 사주 계산 (코드만, AI 없음) ----------
@pytest.mark.parametrize(
    ("day", "hanja"),
    [
        (date(2000, 1, 1), "戊午"),  # 널리 알려진 기준값
        (date(1900, 1, 1), "甲戌"),
        (date(2000, 1, 2), "己未"),  # 하루 지나면 60갑자도 한 칸
    ],
)
def test_day_pillar_known_dates(day, hanja):
    assert saju.day_pillar(day).hanja == hanja


def test_day_pillar_cycles_every_60_days():
    from datetime import timedelta

    d = date(1995, 5, 5)
    assert saju.day_pillar(d) == saju.day_pillar(d + timedelta(days=60))
    assert saju.day_pillar(d) != saju.day_pillar(d + timedelta(days=1))


@pytest.mark.parametrize(
    ("day_stem_index", "hour", "hanja", "time_range"),
    [
        (0, 0, "甲子", "23~01시"),  # 甲일 子시 → 甲子
        (0, 23, "甲子", "23~01시"),  # 23시는 그날의 子시(야자시)
        (2, 12, "甲午", "11~13시"),  # 丙일 午시 → 甲午 (丙·辛일은 戊子시부터)
        (5, 1, "乙丑", "01~03시"),  # 己일 丑시 → 乙丑 (甲·己일은 甲子시부터)
        (9, 22, "癸亥", "21~23시"),  # 癸일 亥시 → 癸亥
    ],
)
def test_hour_pillar(day_stem_index, hour, hanja, time_range):
    day = saju.Pillar(day_stem_index)  # 번호 0~9는 천간 순서와 같다
    p = saju.hour_pillar(day, hour)
    assert p.hanja == hanja
    assert saju.hour_range(p.branch) == time_range


@pytest.mark.parametrize(
    ("mine", "today", "key"),
    [
        ("화", "화", "same"),
        ("화", "목", "supported"),  # 나무가 불을 살린다
        ("화", "토", "giving"),  # 불이 흙을 살린다
        ("화", "금", "leading"),  # 불이 쇠를 녹인다
        ("화", "수", "resting"),  # 물이 불을 끈다
    ],
)
def test_element_relation(mine, today, key):
    assert saju.relation(mine, today).key == key


def test_saju_runs_in_mock_mode(client, fixed_today):
    r = client.post(
        RUN_URL,
        headers=_headers(client),
        json={"mode": "saju", "birth_date": "2000-01-01", "birth_hour": 12},
    )
    assert r.status_code == 200, r.text
    result = r.json()["result"]
    assert result["mode"] == "saju"
    assert result["day_pillar"]["hanja"] == "戊午"
    assert result["day_pillar"]["stem_element"] == "토(흙)"
    assert result["hour_pillar"]["hanja"] == "戊午"  # 戊일 午시 → 戊午
    assert result["today_pillar"]["hanja"] == saju.day_pillar(fixed_today).hanja
    # 총운은 오행 관계가 정한다
    expected = saju.relation("토", saju.day_pillar(fixed_today).element)
    assert result["relation"]["key"] == expected.key
    assert result["scores"]["overall"] == expected.overall
    assert result["message"].startswith("(예시 문장)")


def test_saju_without_hour_has_no_hour_pillar(client, fixed_today):
    r = client.post(
        RUN_URL, headers=_headers(client), json={"mode": "saju", "birth_date": "1995-05-05"}
    )
    assert r.status_code == 200, r.text
    assert r.json()["result"]["hour_pillar"] is None


# ---------- 성향테스트: 데이터 무결성 ----------
AXIS_ORDER = [a[0] for a in wt.AXES]
ALL_CODES = [a + b + c + d for a in "ST" for b in "PR" for c in "DC" for d in "QX"]


def test_questions_are_balanced():
    assert len(wq.QUESTIONS) == 40
    assert len({q.id for q in wq.QUESTIONS}) == 40
    for key, _n, left, _ln, right, _rn in wt.AXES:
        qs = [q for q in wq.QUESTIONS if q.axis == key]
        assert len(qs) == 10
        assert sum(q.anchor for q in qs) == 1
        assert {q.a_side for q in qs} == {left, right}  # A 문장이 한쪽 성향에만 몰리지 않음
    # 같은 축이 연달아 나오지 않음
    assert all(a.axis != b.axis for a, b in zip(wq.QUESTIONS, wq.QUESTIONS[1:]))


def test_all_16_types_are_filled():
    assert sorted(wt.TYPES) == sorted(ALL_CODES)
    for code, t in wt.TYPES.items():
        assert t["name"] and t["summary"] and t["rest"] and t["clash_tip"], code
        assert len(t["strengths"]) == 3 and len(t["cautions"]) == 2, code
        assert set(t["scenes"]) == set(wt.SCENE_LABELS), code
        assert all(t["scenes"].values()), code
        assert len(t["roles"]) == 4, code


def test_peer_rules_are_symmetric():
    for code in ALL_CODES:
        mate, clash = wt.mate_of(code), wt.clash_of(code)
        assert mate != code and clash != code
        assert wt.mate_of(mate) == code  # 서로가 서로의 짝
        assert wt.clash_of(clash) == code


# ---------- 성향테스트: 채점 ----------
def _answers(toward: dict[str, int]) -> list[int]:
    """문항 ID → '왼쪽 성향(S·P·D·Q) 쪽 점수'를 받아 실제 답(A쪽이 +)으로 바꾼다. 없는 문항은 중간(0)."""
    sides = {a[0]: a[2] for a in wt.AXES}
    return [
        toward.get(q.id, 0) * (1 if q.a_side == sides[q.axis] else -1) for q in wq.QUESTIONS
    ]


def _answers_for(code: str, strength: int = 2) -> list[int]:
    toward = {}
    for q in wq.QUESTIONS:
        idx = AXIS_ORDER.index(q.axis)
        left = wt.AXES[idx][2]
        toward[q.id] = strength if code[idx] == left else -strength
    return _answers(toward)


@pytest.mark.parametrize("code", ALL_CODES)
def test_every_type_is_reachable(code):
    got, axes = work_style.score(_answers_for(code))
    assert got == code
    assert all(a.strength == "clear" and a.left_percent in (0, 100) for a in axes)


def test_slight_strength():
    # 몰입 축 10문항 중 7개만 '약간 S', 나머지 중간 → 합계 7 → 67.5%
    toward = {f"F{i}": 1 for i in range(1, 8)}
    _code, axes = work_style.score(_answers(toward))
    focus = axes[0]
    assert (focus.letter, focus.total, focus.left_percent, focus.strength) == ("S", 7, 67.5, "slight")


def test_all_neutral_defaults_to_left_letters():
    code, axes = work_style.score([0] * 40)
    assert code == "SPDQ"
    assert all(a.left_percent == 50 and a.strength == "balanced" for a in axes)


def test_tie_uses_anchor_question():
    # F1(기준)은 T 쪽, F3은 S 쪽으로 같은 세기 → 합계 0 → 기준 문항 방향 T
    code, axes = work_style.score(_answers({"F1": -2, "F3": 2}))
    assert axes[0].total == 0 and code[0] == "T"


def test_tie_with_neutral_anchor_uses_first_answer_in_screen_order():
    # 기준 문항 F1은 중간, F2(화면에서 먼저)는 T 쪽, F3은 S 쪽 → 처음 나온 F2 방향 T
    code, axes = work_style.score(_answers({"F2": -1, "F3": 1}))
    assert axes[0].total == 0 and code[0] == "T"


def test_score_rejects_wrong_length():
    with pytest.raises(ValueError):
        work_style.score([0] * 39)


# ---------- 성향테스트: API ----------
def test_test_list_hides_axis_info(client):
    r = client.post(RUN_URL, headers=_headers(client), json={"mode": "test_list"})
    assert r.status_code == 200, r.text
    test = r.json()["result"]["tests"][0]
    assert test["id"] == "work-style"
    assert "따돌리는" in test["notice"]
    assert [s["value"] for s in test["scale"]] == [2, 1, 0, -1, -2]
    assert len(test["questions"]) == 40
    assert set(test["questions"][0]) == {"id", "text", "a", "b"}  # 축·성향 글자는 보내지 않음


def test_test_submit_returns_full_result(client):
    r = client.post(
        RUN_URL,
        headers=_headers(client),
        json={"mode": "test_submit", "test_id": "work-style", "answers": _answers_for("TRCX")},
    )
    assert r.status_code == 200, r.text
    result = r.json()["result"]
    assert result["type"]["code"] == "TRCX"
    assert result["type"]["name"] == wt.TYPES["TRCX"]["name"]
    assert [s["key"] for s in result["type"]["scenes"]] == list(wt.SCENE_LABELS)
    assert result["mate"]["code"] == "TPCQ"
    assert result["clash"]["code"] == "SPDQ"
    assert result["axes"][0]["strength_label"] == "뚜렷한 함께 주고받으며 쪽"
    assert result["notice"]


@pytest.mark.parametrize(
    "payload",
    [
        {"mode": "test_submit", "test_id": "work-style", "answers": [0] * 39},
        {"mode": "test_submit", "test_id": "work-style", "answers": [0] * 41},
        {"mode": "test_submit", "test_id": "work-style", "answers": [3] + [0] * 39},
        {"mode": "test_submit", "test_id": "unknown", "answers": [0] * 40},
        {"mode": "test_submit", "test_id": "work-style"},
    ],
)
def test_test_submit_rejects_invalid_payload(client, payload):
    r = client.post(RUN_URL, headers=_headers(client), json=payload)
    assert r.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"mode": "saju"},
        {"mode": "saju", "birth_date": "1899-12-31"},
        {"mode": "saju", "birth_date": "2999-01-01"},  # 미래
        {"mode": "saju", "birth_date": "2000-02-30"},
        {"mode": "saju", "birth_date": "2000-01-01", "birth_hour": 24},
        {"mode": "zodiac"},
        {"mode": "zodiac", "birth_month": 13, "birth_day": 1},
        {"mode": "zodiac", "birth_month": 4, "birth_day": 31},  # 없는 날짜
        {"mode": "zodiac", "birth_month": 2, "birth_day": 30},
        {"mode": "unknown", "birth_month": 1, "birth_day": 1},
    ],
)
def test_daily_pause_rejects_invalid_payload(client, payload):
    r = client.post(RUN_URL, headers=_headers(client), json=payload)
    assert r.status_code == 422


# ---------- 타로 (설계서 §11) ----------
from app.ai_modules.daily_pause import tarot  # noqa: E402
from app.ai_modules.daily_pause import tarot_cards as tc  # noqa: E402
from app.ai_modules.daily_pause.prompt import build_tarot_messages, tarot_fallback_message  # noqa: E402

_DAY = date(2026, 12, 8)
# 카드 문구에 들어가면 안 되는 불안·단정 표현
_BANNED = ("사고", "질병", "파산", "손실", "이별", "실패", "불운", "위험", "재앙")


def test_tarot_cards_are_complete():
    assert [c.number for c in tc.CARDS] == list(range(22))
    assert len({c.key for c in tc.CARDS}) == 22
    for c in tc.CARDS:
        assert len(c.up_keywords) == 3 and len(c.rev_keywords) == 3
        assert c.up_meaning and c.rev_meaning and c.advice and c.rev_advice and c.symbol
        assert c.advice != c.rev_advice
        text = " ".join([c.name, c.up_meaning, c.rev_meaning, c.advice, c.rev_advice, *c.up_keywords, *c.rev_keywords])
        assert not any(word in text for word in _BANNED), c.key


def test_tarot_same_picks_same_cards_and_pick_order_is_position_order():
    a = tarot.draw(_DAY, 7, "work", "three", [4, 10, 2])
    assert a == tarot.draw(_DAY, 7, "work", "three", [4, 10, 2])
    deck = tarot.shuffled_deck(_DAY, 7, "work")
    assert [(d.card, d.reversed) for d in a] == [deck[4], deck[10], deck[2]]
    assert [d.position for d in a] == ["now", "advice", "flow"]
    b = tarot.draw(_DAY, 7, "work", "three", [2, 10, 4])
    assert [d.card for d in b] == [d.card for d in reversed(a)]


def test_tarot_different_picks_different_cards():
    one = {tarot.draw(_DAY, 7, "today", "one", [i])[0].card.key for i in range(22)}
    assert len(one) == 22  # 펼친 22장은 모두 다른 카드
    assert tarot.draw(_DAY, 7, "today", "one", [0])[0].position == "today"


def test_tarot_draw_rejects_wrong_picks():
    with pytest.raises(ValueError):
        tarot.draw(_DAY, 7, "today", "three", [1, 1, 2])
    with pytest.raises(ValueError):
        tarot.draw(_DAY, 7, "today", "one", [1, 2])


def test_tarot_changes_by_day_user_and_topic():
    p = [0, 1, 2]
    base = tarot.draw(_DAY, 1, "today", "three", p)
    days = {tuple(d.card.key for d in tarot.draw(date(2026, 12, n), 1, "today", "three", p)) for n in range(1, 11)}
    users = {tuple(d.card.key for d in tarot.draw(_DAY, u, "today", "three", p)) for u in range(1, 11)}
    assert len(days) > 1 and len(users) > 1
    assert any(tarot.draw(_DAY, 1, t, "three", p) != base for t in ("work", "relation"))


def test_tarot_reversed_ratio_is_about_one_third():
    total = reversed_count = 0
    for user_id in range(1, 1001):
        for card, rev in tarot.shuffled_deck(_DAY, user_id, "today")[:3]:
            total += 1
            reversed_count += rev
    assert 0.25 <= reversed_count / total <= 0.40


def test_tarot_prompt_does_not_include_user_id():
    drawn = tarot.draw(_DAY, 987654, "relation", "three", [0, 1, 2])
    text = " ".join(m["content"] for m in build_tarot_messages("관계", drawn))
    assert "987654" not in text
    assert all(d.card.name in text for d in drawn)


def test_tarot_prompt_fixes_length_and_hides_screen_details():
    """실제 AI 점검(2026-12-09): 영문 이름을 보내면 그대로 옮겨 쓰고, 문장 수 범위를 주면 넘겼다."""
    for spread, shape in (("one", "정확히 3문장"), ("three", "정확히 5문장")):
        drawn = tarot.draw(_DAY, 1, "today", spread, [0] if spread == "one" else [0, 1, 2])
        user = build_tarot_messages("오늘 하루", drawn)[1]["content"]
        assert shape in user
        assert all(d.card.name_en not in user for d in drawn)


def test_tarot_fallback_uses_advice_matching_orientation():
    from app.ai_modules.daily_pause.tarot import Drawn

    card = tc.CARDS[5]  # 교황
    up = tarot_fallback_message([Drawn(card, False, "today", "오늘의 카드")])
    rev = tarot_fallback_message([Drawn(card, True, "today", "오늘의 카드")])
    assert card.advice in up and card.rev_advice not in up
    assert card.rev_advice in rev and card.advice not in rev


def test_tarot_fallback_message_uses_cards():
    drawn = tarot.draw(_DAY, 1, "today", "three", [0, 1, 2])
    text = tarot_fallback_message(drawn)
    assert text.startswith("오늘 당신에게 온 카드는")
    assert drawn[1].card.advice_for(drawn[1].reversed) in text


def test_tarot_runs_in_mock_mode(client, fixed_today):
    r = client.post(RUN_URL, headers=_headers(client), json={"mode": "tarot", "spread": "three", "topic": "work", "picks": [5, 0, 17]})
    assert r.status_code == 200, r.text
    result = r.json()["result"]
    assert result["mode"] == "tarot" and result["date"] == "2026-12-08"
    assert result["topic_label"] == "일"
    assert [c["position_label"] for c in result["cards"]] == ["지금", "조언", "흐름"]
    for c in result["cards"]:
        assert len(c["keywords"]) == 3 and c["meaning"]
        assert c["orientation_label"] == ("역방향 · 점검할 때" if c["reversed"] else "정방향")
    assert result["message_source"] == "ai"
    assert result["message"].startswith("(예시 문장) 오늘 당신에게 온 카드는")
    assert "재미로" in result["notice"]
    assert result["locked"] is False
    assert "public domain" in result["attribution"]
    assert all(c["image"] == f"{c['number']:02d}" for c in result["cards"])


def _tarot(client, h, spread="three", topic="work", picks=(5, 0, 17)):
    r = client.post(RUN_URL, headers=h, json={"mode": "tarot", "spread": spread, "topic": topic, "picks": list(picks)})
    assert r.status_code == 200, r.text
    return r.json()["result"]


def _keys(result):
    return [c["key"] for c in result["cards"]]


def test_tarot_locks_first_picks_for_the_day(client, fixed_today):
    h = _headers(client)
    first = _tarot(client, h, picks=(5, 0, 17))
    again = _tarot(client, h, picks=(1, 2, 3))  # 다른 자리를 골라도
    assert again["locked"] is True
    assert _keys(again) == _keys(first)  # 처음 고른 카드 그대로
    assert again["message"] == first["message"]


def test_tarot_lock_is_separate_per_topic_spread_and_day(client, fixed_today, monkeypatch):
    h = _headers(client)
    first = _tarot(client, h, picks=(5, 0, 17))
    assert _tarot(client, h, topic="relation", picks=(1, 2, 3))["locked"] is False
    assert _tarot(client, h, spread="one", picks=(4,))["locked"] is False
    monkeypatch.setattr(daily_handler, "today_kst", lambda: date(2026, 12, 9))
    tomorrow = _tarot(client, h, picks=(1, 2, 3))
    assert tomorrow["locked"] is False and tomorrow["date"] == "2026-12-09"
    assert _keys(tomorrow) != _keys(first) or tomorrow["cards"] != first["cards"]


def test_tarot_lock_is_separate_per_user(client, fixed_today):
    h1 = _headers(client)
    _tarot(client, h1, picks=(5, 0, 17))
    user = {"username": "daily_pause_user2", "name": "둘째", "email": "daily_pause_user2@example.com", "password": "Password!123"}
    client.post("/api/auth/register", json=user)
    token = client.post("/api/auth/login", json={"username": user["username"], "password": user["password"]}).json()["access_token"]
    assert _tarot(client, {"Authorization": f"Bearer {token}"}, picks=(1, 2, 3))["locked"] is False


def test_tarot_today_before_and_after_drawing(client, fixed_today):
    h = _headers(client)
    body = {"mode": "tarot_today", "spread": "three", "topic": "work"}
    before = client.post(RUN_URL, headers=h, json=body).json()["result"]
    assert before == {"mode": "tarot_today", "drawn": False, "result": None}
    first = _tarot(client, h)
    after = client.post(RUN_URL, headers=h, json=body).json()["result"]
    assert after["drawn"] is True and after["result"]["locked"] is True
    assert _keys(after["result"]) == _keys(first)


def test_tarot_service_db_is_separate_file(tmp_path, monkeypatch):
    from app.ai_modules.daily_pause import db as service_db

    monkeypatch.delenv("DAILY_PAUSE_DATABASE_URL", raising=False)
    monkeypatch.delenv("SERVICE_DB_DIR", raising=False)
    core = f"sqlite:///{(tmp_path / 'app.db').as_posix()}"
    assert service_db.resolve_db_url(core) == f"sqlite:///{(tmp_path / 'service_dbs' / 'daily_pause.db').as_posix()}"
    test_core = f"sqlite:///{(tmp_path / 'test_app.db').as_posix()}"
    assert service_db.resolve_db_url(test_core).endswith("service_dbs/daily_pause.test_app.db")
    monkeypatch.setenv("SERVICE_DB_DIR", str(tmp_path / "dbs"))
    assert service_db.resolve_db_url(core).endswith("dbs/daily_pause.db")


def test_tarot_old_draws_are_purged():
    from datetime import timedelta

    from app.ai_modules.daily_pause import db as service_db

    service_db.lock_picks(1, _DAY - timedelta(days=40), "today", "one", [3])
    service_db.lock_picks(1, _DAY - timedelta(days=5), "today", "one", [4])
    service_db.lock_picks(1, _DAY, "today", "one", [5])  # 새로 저장할 때 30일 지난 기록을 지운다
    assert service_db.get_picks(1, _DAY - timedelta(days=40), "today", "one") is None
    assert service_db.get_picks(1, _DAY - timedelta(days=5), "today", "one") == [4]
    assert service_db.purge_user_data(1) == 2


def test_tarot_images_exist():
    from pathlib import Path

    folder = Path(__file__).resolve().parents[3] / "frontend" / "src" / "ai_apps" / "DailyPauseApp" / "tarot"
    assert sorted(p.name for p in folder.glob("*.jpg")) == [f"{n:02d}.jpg" for n in range(22)]


def test_tarot_falls_back_when_ai_fails(client, fixed_today, monkeypatch):
    async def broken(*_args, **_kwargs):
        raise RuntimeError("secret-key-should-not-leak")

    monkeypatch.setattr(JsonChat, "chat_json", broken)
    r = client.post(RUN_URL, headers=_headers(client), json={"mode": "tarot", "spread": "one", "topic": "today", "picks": [9]})
    assert r.status_code == 200, r.text
    assert r.json()["result"]["message_source"] == "fallback"
    assert "secret" not in r.text


def test_tarot_same_cards_reuse_ai_message(client, fixed_today, monkeypatch):
    calls = _count_ai_calls(monkeypatch)
    h = _headers(client)
    for picks in ([5, 0, 17], [1, 2, 3], [5, 0, 17]):
        client.post(RUN_URL, headers=h, json={"mode": "tarot", "spread": "three", "topic": "work", "picks": picks})
    client.post(RUN_URL, headers=h, json={"mode": "tarot_today", "spread": "three", "topic": "work"})
    assert calls["n"] == 1


@pytest.mark.parametrize(
    "payload",
    [
        {"mode": "tarot"},
        {"mode": "tarot", "spread": "two", "topic": "today"},
        {"mode": "tarot", "spread": "one", "topic": "money"},
        {"mode": "tarot", "spread": "one"},
        {"mode": "tarot", "spread": "one", "topic": "today"},  # picks 없음
        {"mode": "tarot", "spread": "one", "topic": "today", "picks": [1, 2]},  # 개수 틀림
        {"mode": "tarot", "spread": "three", "topic": "today", "picks": [1, 2]},
        {"mode": "tarot", "spread": "three", "topic": "today", "picks": [1, 1, 2]},  # 중복
        {"mode": "tarot", "spread": "one", "topic": "today", "picks": [22]},  # 범위 밖
        {"mode": "tarot", "spread": "one", "topic": "today", "picks": [-1]},
        {"mode": "tarot_today", "spread": "one"},
    ],
)
def test_tarot_rejects_invalid_payload(client, payload):
    assert client.post(RUN_URL, headers=_headers(client), json=payload).status_code == 422


# ---------- 팀 포털 입구(team_entry) ----------
def test_team_entry_hides_internal_error(monkeypatch):
    """팀 라우터는 일반 예외 내용을 응답에 싣기 때문에, 입구가 내용 없는 502로 바꿔야 한다."""
    import asyncio

    from fastapi import HTTPException

    from app.ai_modules.daily_pause import team_entry

    async def broken(*_args, **_kwargs):
        raise RuntimeError("sk-secret-should-not-leak")

    monkeypatch.setattr(team_entry, "run", broken)
    with pytest.raises(HTTPException) as info:
        asyncio.run(team_entry.run_team({"mode": "test_list"}, user_id=1))
    assert info.value.status_code == 502
    assert "secret" not in str(info.value.detail)


def test_team_entry_rejects_invalid_payload():
    import asyncio

    from fastapi import HTTPException

    from app.ai_modules.daily_pause import team_entry

    with pytest.raises(HTTPException) as info:
        asyncio.run(team_entry.run_team({"mode": "zodiac"}, user_id=1))
    assert info.value.status_code == 422
