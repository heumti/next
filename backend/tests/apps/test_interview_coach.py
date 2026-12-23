"""interview-coach 단독 테스트: pytest tests/apps/test_interview_coach.py

세 부분으로 나뉩니다.
1. 채점 규칙(scoring) 단위 테스트: DB·AI 없이 점수·등급·근거 확인을 고정합니다.
2. API 흐름 테스트: 시작 → 답변 → 꼬리질문 → 다음 → 요약 → 리포트 (Mock 모드, 결정적)
3. 전용 DB·팀 입구 테스트
"""

import asyncio
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy import inspect

from app.ai_modules.interview_coach import MODULE, bank, db as coach_db, scoring
from app.ai_modules.interview_coach.schema import PointJudgment
from app.ai_modules.interview_coach.team_entry import TEAM_SLUG, run_team

# 개발 포털은 서비스 정의(MODULE)의 slug, 팀 포털은 자리 번호(app-04)로 등록됩니다. 같은 파일을 두 곳에서 씁니다.
SLUG = MODULE.slug if MODULE is not None else TEAM_SLUG
RUN_URL = f"/api/ai-apps/{SLUG}/run"


@pytest.fixture(autouse=True)
def isolated_service_db(tmp_path, monkeypatch):
    """테스트마다 서비스 전용 DB를 새 임시 파일로 바꿉니다 (포털 DB와 별개라 코어 conftest가 비워 주지 않음)."""
    path = tmp_path / "interview_coach_test.db"
    monkeypatch.setenv("INTERVIEW_COACH_DATABASE_URL", f"sqlite:///{path.as_posix()}")
    coach_db.reset_engine()
    yield path
    coach_db.reset_engine()


def _headers(client, name: str = "interview_coach_user") -> dict[str, str]:
    user = {
        "username": name,
        "name": "기술 면접 모의 코치 테스터",
        "email": f"{name}@example.com",
        "password": "Password!123",
    }
    client.post("/api/auth/register", json=user)
    token = client.post(
        "/api/auth/login",
        json={"username": user["username"], "password": user["password"]},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _post(client, headers, **body):
    return client.post(RUN_URL, headers=headers, json=body)


def _sentence(point: bank.Point) -> str:
    # Mock 판정에서 covered가 되도록 키워드 두 개(하나뿐이면 하나)를 한 문장에 넣습니다.
    return " ".join(point.hint_keywords[:2]) + "에 대해 설명하면 이렇습니다."


def _answer_covering(question_id: str, point_ids: list[str]) -> str:
    q = bank.get(question_id)
    text = " ".join(_sentence(q.point(pid)) for pid in point_ids)
    return text if len(text) >= 20 else text + " 이상으로 설명을 마치겠습니다."


WEAK_ANSWER = "잘 모르겠지만 경험상 그때그때 상황에 맞게 처리하면 된다고 생각합니다."


# ---------- 1. 채점 규칙 ----------
def _results(question_id: str, statuses: dict[str, str]) -> list[dict]:
    q = bank.get(question_id)
    return [
        {"id": p.id, "label": p.label, "weight": p.weight, "required": p.required,
         "status": statuses.get(p.id, "missing"), "quote": "", "downgraded": False}
        for p in q.points
    ]


def test_forged_quote_is_downgraded_to_missing():
    q = bank.get("be-transaction")
    answer = "트랜잭션은 여러 작업을 묶어서 전부 성공하거나 전부 롤백되게 하는 것입니다."
    items = [
        PointJudgment(point_id="atomic", status="covered", quote="전부 성공하거나 전부 롤백되게"),
        # 답변에 없는 문장을 근거로 댄 경우 → 인정하지 않음
        PointJudgment(point_id="acid", status="covered", quote="ACID의 일관성과 지속성도 보장합니다"),
        PointJudgment(point_id="example", status="partial", quote="네"),  # 너무 짧은 근거
        PointJudgment(point_id="unknown", status="covered", quote="트랜잭션은"),  # 채점표에 없는 id
    ]
    results = {r["id"]: r for r in scoring.verify(q, items, answer)}
    assert results["atomic"]["status"] == "covered" and not results["atomic"]["downgraded"]
    assert results["acid"]["status"] == "missing" and results["acid"]["downgraded"]
    assert results["example"]["status"] == "missing" and results["example"]["downgraded"]
    assert results["isolation"]["status"] == "missing" and not results["isolation"]["downgraded"]
    assert len(results) == len(q.points)


def test_quote_match_ignores_spacing_and_case():
    assert scoring.quote_found("JSON   스키마로\n강제", "출력은 json 스키마로 강제합니다.")


def test_quote_match_tolerates_small_paraphrase_but_not_invention():
    answer = "트랜잭션은 여러 작업을 하나로 묶어서 전부 성공하거나 전부 취소되게 합니다."
    # AI가 조사·어미를 살짝 바꿔 인용한 경우 → 인정
    assert scoring.find_quote("여러 작업을 하나로 묶어 전부 성공하거나 전부 취소되게 함", answer)
    # 답변에 없는 내용 → 불인정
    assert scoring.find_quote("격리 수준을 조정해 동시성 문제를 막습니다", answer) is None


PROCESS_ANSWER = (
    "크롬은 탭마다 별도 프로세스를 써서 한 탭이 멈추거나 죽어도 다른 탭은 그대로 동작합니다. "
    "프로세스는 메모리 공간을 각자 따로 가져서 서로 침범하지 못해 안전합니다. "
    "스레드는 한 프로세스 안에서 메모리를 공유해 가볍지만, 하나가 잘못되면 같은 프로세스 전체가 영향을 받습니다."
)


def test_quote_joining_separate_sentences_is_found_sentence_by_sentence():
    # 설계서 §20: 실제 AI가 1번째와 3번째 문장을 이어 붙여 보내 '근거 없음'으로 깎인 일이 있었습니다.
    joined = ("크롬은 탭마다 별도 프로세스를 써서 한 탭이 멈추거나 죽어도 다른 탭은 그대로 동작합니다. "
              "스레드는 한 프로세스 안에서 메모리를 공유해 가볍지만, 하나가 잘못되면 같은 프로세스 전체가 영향을 받습니다.")
    found = scoring.find_quote(joined, PROCESS_ANSWER)
    assert found and found.count(scoring.QUOTE_JOIN) == 1
    # AI가 생략 표시(…)로 이어 붙인 경우도 같음
    assert scoring.find_quote("다른 탭은 그대로 동작합니다 … 같은 프로세스 전체가 영향을 받습니다", PROCESS_ANSWER)


def test_joined_quote_with_one_invented_sentence_is_rejected():
    # 문장 하나라도 답변에 없으면 전체를 인정하지 않습니다 (환각 방지는 그대로).
    mixed = "한 탭이 멈추거나 죽어도 다른 탭은 그대로 동작합니다. 그래서 락으로 경쟁 상태를 막아야 합니다."
    assert scoring.find_quote(mixed, PROCESS_ANSWER) is None
    # 너무 짧은 조각("네.")이 섞여도 인정하지 않습니다
    short = "크롬은 탭마다 별도 프로세스를 써서 한 탭이 멈추거나 죽어도 다른 탭은 그대로 동작합니다. 네. 스레드는 한 프로세스 안에서 메모리를 공유해 가볍지만"
    assert scoring.find_quote(short, PROCESS_ANSWER) is None


def test_evaluate_prompt_keeps_partial_strict():
    # 설계서 §21: 같은 답변이 '동기화' 포인트를 회차마다 missing·partial로 오가 75점·88점이 섞였습니다.
    # 관련 낱말만 나온 경우를 partial로 주지 않게 하는 기준이 프롬프트에서 빠지지 않도록 지킵니다.
    from app.ai_modules.interview_coach import prompt

    system = prompt.EVALUATE_SYSTEM
    assert "핵심 개념을 직접 말했지만" in system
    assert "partial이 아니라 missing" in system
    assert "한 문장이 여러 포인트의 근거가 될 수는 있다" in system  # 엄격하게 하되 정당한 공유 근거는 막지 않음


def test_joined_quote_keeps_the_point_covered():
    q = next(x for x in bank.QUESTIONS if x.id == "be-process-thread")
    joined = ("크롬은 탭마다 별도 프로세스를 써서 한 탭이 멈추거나 죽어도 다른 탭은 그대로 동작합니다. "
              "스레드는 한 프로세스 안에서 메모리를 공유해 가볍지만, 하나가 잘못되면 같은 프로세스 전체가 영향을 받습니다.")
    results = scoring.verify(q, [PointJudgment(point_id="isolation", status="covered", quote=joined)], PROCESS_ANSWER)
    iso = next(r for r in results if r["id"] == "isolation")
    assert iso["status"] == "covered" and not iso["downgraded"]


def test_candidates_and_choice():
    results = _results("be-transaction", {"atomic": "missing", "example": "partial"})
    assert scoring.followup_candidates(results) == ["atomic", "acid"]
    assert scoring.choose_target(["atomic", "acid"], "acid") == "acid"
    assert scoring.choose_target(["atomic", "acid"], "isolation") == "atomic"
    assert scoring.choose_target([], "atomic") is None


def test_notes_without_real_quote_are_dropped():
    from app.ai_modules.interview_coach.schema import Note

    answer = "인덱스는 검색을 빠르게 합니다. 하지만 모든 컬럼에 걸면 좋습니다."
    notes = [
        Note(quote="모든 컬럼에 걸면 좋습니다", note="쓰기 비용이 늘어 오히려 손해입니다."),
        Note(quote="답변에 없는 문장입니다 정말로", note="지어낸 근거"),
        Note(quote="인덱스는 검색을 빠르게 합니다", note=""),
    ]
    kept = scoring.verify_notes(notes, answer)
    assert kept == [{"quote": "모든 컬럼에 걸면 좋습니다", "note": "쓰기 비용이 늘어 오히려 손해입니다."}]


def test_notes_are_capped_at_two():
    from app.ai_modules.interview_coach.schema import Note

    # 설계서 §19: 채점표 밖 언급·틀린 설명은 2개까지만 보여 줍니다 (AI가 더 보내도 코드가 자름).
    answer = "첫째 문장입니다 확실히. 둘째 문장입니다 확실히. 셋째 문장입니다 확실히."
    notes = [Note(quote=q, note="설명") for q in ("첫째 문장입니다", "둘째 문장입니다", "셋째 문장입니다")]
    assert len(scoring.verify_notes(notes, answer)) == 2


def test_probes_never_reveal_the_answer():
    # 꼬리질문 기본 문장(probe)에 채점표 문구나 판정 키워드가 들어가면 정답을 알려 주는 셈입니다.
    for q in bank.QUESTIONS:
        for p in q.points:
            assert p.label not in p.probe, (q.id, p.id)
            assert not [k for k in p.hint_keywords if k.lower() in p.probe.lower()], (q.id, p.id)
            assert p.probe.endswith("?") or p.probe.endswith("요?"), (q.id, p.id)
            assert len(p.explain) >= 20, (q.id, p.id)


def test_score_is_weighted_average():
    # be-transaction 가중치: atomic 3, example 2, acid 2, isolation 1 (합 8)
    results = _results("be-transaction", {"atomic": "covered", "example": "partial"})
    assert scoring.score(results) == round(100 * (3 + 1) / 8)


def test_required_missing_caps_grade_at_ok():
    # 필수(atomic)만 빼고 다 맞혀도 5/8=63점 → 보통. 다른 질문에서 80점 이상이어도 필수 누락이면 '우수' 불가.
    results = _results("fe-browser", {"dns": "covered", "parse": "covered", "render": "covered", "http": "missing"})
    assert scoring.grade(results, 85) == scoring.GRADE_OK
    assert scoring.grade(_results("fe-browser", {p.id: "covered" for p in bank.get("fe-browser").points})) == "우수"
    assert scoring.grade(_results("fe-browser", {})) == "보완 필요"


def test_followup_target_order():
    results = _results("be-transaction", {"atomic": "missing", "example": "partial"})
    assert scoring.pick_followup_target(results) == "atomic"  # 필수 누락이 먼저
    results = _results("be-transaction", {"atomic": "covered", "isolation": "covered", "acid": "partial"})
    assert scoring.pick_followup_target(results) == "example"  # 그다음 가중치 큰 missing
    all_covered = _results("be-transaction", {p.id: "covered" for p in bank.get("be-transaction").points})
    assert scoring.pick_followup_target(all_covered) is None


def test_followup_only_raises_status_and_needs_quote():
    results = _results("be-transaction", {"atomic": "partial"})
    text = "원자성은 전부 성공 아니면 전부 취소라는 뜻입니다."
    assert scoring.apply_followup(results, "atomic", "missing", "", text)[0]["status"] == "partial"
    assert scoring.apply_followup(results, "atomic", "covered", "없는 문장입니다", text)[0]["status"] == "partial"
    assert scoring.apply_followup(results, "atomic", "covered", "전부 성공 아니면 전부 취소", text)[0]["status"] == "covered"


def test_question_order_is_deterministic_and_prioritizes_missed():
    qs = bank.by_track("backend")
    a = scoring.order_questions(qs, {}, set(), seed=42, count=5)
    assert a == scoring.order_questions(qs, {}, set(), seed=42, count=5)
    prioritized = scoring.order_questions(qs, {"be-cache": 3}, set(), seed=42, count=3)
    assert prioritized[0] == "be-cache"


def test_mock_judgment_matches_covered_points_for_every_question():
    # Mock 키워드가 다른 포인트와 겹치면 테스트 결과가 질문마다 달라집니다. 모든 질문에서 미리 막아 둡니다.
    from app.ai_modules.interview_coach import mock

    for q in bank.QUESTIONS:
        ids = [p.id for p in q.points]
        for k in range(len(ids) + 1):
            text = _answer_covering(q.id, ids[:k]) if k else WEAK_ANSWER
            got = {r["id"]: r["status"] for r in scoring.verify(q, mock.judge(q, text).items, text)}
            assert got == {i: ("covered" if i in ids[:k] else "missing") for i in ids}, (q.id, k)


def test_bank_is_well_formed():
    for track in bank.TRACK_LABELS:
        assert len(bank.by_track(track)) >= 16  # 설계서 §28
    assert set(bank.SCENARIOS) <= set(bank.QUESTIONS_BY_ID)  # 오타 난 질문 id로 시나리오가 버려지지 않게
    for q in bank.QUESTIONS:
        assert any(p.required for p in q.points), q.id
        assert len({p.id for p in q.points}) == len(q.points), q.id
        assert all(p.hint_keywords for p in q.points), q.id
        assert len(q.scenarios) >= 2, q.id


def test_every_written_scenario_passes_variant_check():
    # 직접 쓴 시나리오도 AI 문장과 같은 검사를 통과해야 합니다 (정답 단어 누출 없음, 질문 형식).
    for q in bank.QUESTIONS:
        for text in q.scenarios:
            assert scoring.variant_problems(q, text) == [], (q.id, text)


def test_variant_check_rejects_leaks_and_bad_format():
    q = bank.get("be-transaction")
    assert scoring.variant_problems(q, q.scenarios[0]) == []
    # 필수 포인트의 정답 단어(원래 질문에 없던 것)를 질문에 넣으면 거부
    leak = "주문 처리 중 오류가 나면 전부 롤백되게 하려면 어떻게 하시겠어요?"
    assert "leak_required" in scoring.variant_problems(q, leak)
    assert "not_question" in scoring.variant_problems(q, "주문 처리 중 오류가 나는 상황을 설명합니다")
    assert "length" in scoring.variant_problems(q, "왜요?")
    label = next(p.label for p in q.points)
    assert any(x.startswith("label:") for x in scoring.variant_problems(q, f"{label}에 대해 어떻게 생각하세요?"))


# ---------- 2. API 흐름 ----------
def test_interview_coach_is_listed_on_dashboard(client):
    dash = client.get("/api/services/dashboard", headers=_headers(client)).json()
    assert SLUG in {s["slug"] for s in dash["all_services"]}


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"action": "start", "track": "devops"},
        {"action": "start", "track": "ai", "count": 9},
        {"action": "answer", "session_id": "x" * 32, "index": 0, "text": "짧음"},
        {"action": "answer", "session_id": "x" * 32, "index": 0, "text": "   " + "공백" * 3 + "   "},
        {"action": "unknown"},
    ],
)
def test_rejects_invalid_payload(client, body):
    assert client.post(RUN_URL, headers=_headers(client), json=body).status_code == 422


def test_full_practice_flow(client):
    h = _headers(client)
    start = _post(client, h, action="start", track="ai", count=3)
    assert start.status_code == 200, start.text
    st = start.json()["result"]
    sid, total = st["session_id"], st["total"]
    assert total == 3 and st["index"] == 0 and st["track_label"] == "AI 서비스 개발"

    # 문항 1: 아무 포인트도 못 다룬 답 → 낮은 점수, 필수 포인트로 꼬리질문
    q1 = bank.get(st["question"]["id"])
    card = _post(client, h, action="answer", session_id=sid, index=0, text=WEAK_ANSWER).json()["result"]
    assert card["score"] == 0 and card["grade"] == "보완 필요"
    required = next(p for p in q1.points if p.required)
    assert card["followup"]["point_id"] == required.id
    # 꼬리질문은 정답(채점표 문구)을 흘리지 않고, 모범 답안은 꼬리질문을 마치기 전에는 숨깁니다.
    assert card["followup"]["question"] == required.probe
    assert required.label not in card["followup"]["question"]
    assert card["model_answer"] is None
    assert {p["status"] for p in card["points"]} == {"missing"}

    # 같은 문항에 다시 답하기 → 409
    assert _post(client, h, action="answer", session_id=sid, index=0, text=WEAK_ANSWER).status_code == 409

    # 꼬리질문에 제대로 답 → 그 포인트만 올라가고 improved
    fu = _post(client, h, action="followup", session_id=sid, index=0, text=_sentence(required) + " 추가 설명입니다.")
    fu = fu.json()["result"]
    assert fu["improved"] is True and fu["followup_answered"] is True and fu["followup_skipped"] is False
    assert [m["id"] for m in fu["model_answer"]] == [p.id for p in q1.points]
    assert all(m["explain"] for m in fu["model_answer"])
    raised = {p["id"]: p["status"] for p in fu["points"]}
    assert raised[required.id] == "covered"
    assert fu["score"] == round(100 * required.weight / sum(p.weight for p in q1.points))
    # 꼬리질문은 한 번만
    again = _post(client, h, action="followup", session_id=sid, index=0, text=_sentence(required) + " 또 설명합니다.")
    assert again.status_code == 409

    # 다음 문항
    nxt = _post(client, h, action="next", session_id=sid).json()["result"]
    assert nxt["done"] is False and nxt["index"] == 1
    # 답하지 않고 다음 → 409, 순서가 아닌 문항 → 409
    assert _post(client, h, action="next", session_id=sid).status_code == 409
    assert _post(client, h, action="answer", session_id=sid, index=2, text=WEAK_ANSWER).status_code == 409

    # 문항 2, 3: 모든 포인트를 다룬 답 → 100점 우수, 꼬리질문 없음
    for i in (1, 2):
        qid = nxt["question"]["id"]
        full = _answer_covering(qid, [p.id for p in bank.get(qid).points])
        card = _post(client, h, action="answer", session_id=sid, index=i, text=full).json()["result"]
        assert card["score"] == 100 and card["grade"] == "우수" and card["followup"] is None
        assert card["model_answer"]  # 꼬리질문이 없으면 바로 모범 답안 요지를 보여 줌
        assert all(p["quote"] for p in card["points"])
        assert _post(client, h, action="followup", session_id=sid, index=i, text="꼬리질문이 없는 문항입니다.").status_code == 409
        nxt = _post(client, h, action="next", session_id=sid).json()["result"]

    assert nxt["done"] is True
    summary = nxt["summary"]
    assert [item["score"] for item in summary["items"]][1:] == [100, 100]
    assert summary["average"] == round((fu["score"] + 200) / 3)
    assert summary["strengths"] and summary["to_improve"]
    # 끝난 세션에 next를 다시 보내도 같은 요약
    assert _post(client, h, action="next", session_id=sid).json()["result"]["summary"] == summary
    # 끝난 세션에는 답할 수 없음
    assert _post(client, h, action="answer", session_id=sid, index=2, text=WEAK_ANSWER).status_code == 409


def test_other_users_session_is_hidden(client):
    owner = _headers(client, "coach_owner")
    other = _headers(client, "coach_other")
    sid = _post(client, owner, action="start", track="backend").json()["result"]["session_id"]
    assert _post(client, other, action="answer", session_id=sid, index=0, text=WEAK_ANSWER).status_code == 404
    assert _post(client, other, action="next", session_id=sid).status_code == 404
    assert _post(client, owner, action="next", session_id="0" * 32).status_code == 404


def test_report_and_weakness_priority(client):
    h = _headers(client)
    st = _post(client, h, action="start", track="frontend", count=3).json()["result"]
    sid, weak_qid = st["session_id"], st["question"]["id"]
    _post(client, h, action="answer", session_id=sid, index=0, text=WEAK_ANSWER)

    report = _post(client, h, action="report").json()["result"]
    assert report["session_count"] == 1
    assert report["by_track"] == [{"track": "frontend", "track_label": "프론트엔드", "count": 1, "average": 0}]
    assert report["weak_points"][0]["question_id"] == weak_qid
    assert len(report["weak_points"]) == min(5, len(bank.get(weak_qid).points))
    assert report["recent"][0]["answered"] == 1
    # 다른 트랙으로 거르면 비어 있음
    assert _post(client, h, action="report", track="ai").json()["result"]["session_count"] == 0

    # 다음 연습은 많이 놓친 질문부터
    again = _post(client, h, action="start", track="frontend", count=3).json()["result"]
    assert again["question"]["id"] == weak_qid


def test_same_answer_gets_same_score(client):
    h = _headers(client)
    scores = []
    for _ in range(2):
        st = _post(client, h, action="start", track="backend", count=3).json()["result"]
        qid = st["question"]["id"]
        text = _answer_covering(qid, [p.id for p in bank.get(qid).points][:2])
        card = _post(client, h, action="answer", session_id=st["session_id"], index=0, text=text).json()["result"]
        scores.append((qid, card["score"], card["grade"]))
    q_first, q_second = scores[0][0], scores[1][0]
    if q_first == q_second:
        assert scores[0][1:] == scores[1][1:]
    for qid, score_value, _ in scores:
        q = bank.get(qid)
        expected = round(100 * sum(p.weight for p in q.points[:2]) / sum(p.weight for p in q.points))
        assert score_value == expected


def test_skip_followup_reveals_model_answer(client):
    h = _headers(client)
    st = _post(client, h, action="start", track="backend").json()["result"]
    sid = st["session_id"]
    card = _post(client, h, action="answer", session_id=sid, index=0, text=WEAK_ANSWER).json()["result"]
    assert card["model_answer"] is None
    skipped = _post(client, h, action="skip", session_id=sid, index=0).json()["result"]
    assert skipped["followup_skipped"] is True and skipped["followup_answered"] is False
    assert skipped["model_answer"] and skipped["score"] == card["score"]
    # 건너뛴 뒤에는 꼬리질문에 답하거나 다시 건너뛸 수 없음
    assert _post(client, h, action="skip", session_id=sid, index=0).status_code == 409
    assert _post(client, h, action="followup", session_id=sid, index=0, text="이제 답해 보겠습니다 정말로요.").status_code == 409
    # 답하기 전 건너뛰기 → 409
    assert _post(client, h, action="skip", session_id=sid, index=1).status_code == 409


def test_extras_and_misconceptions_are_shown_but_not_scored(client):
    from app.ai_modules.interview_coach import mock

    h = _headers(client)
    st = _post(client, h, action="start", track="frontend").json()["result"]
    base = WEAK_ANSWER
    text = f"{base} 추가로 사용자 경험도 함께 봐야 합니다. 이 방식은 항상 빠릅니다."
    card = _post(client, h, action="answer", session_id=st["session_id"], index=0, text=text).json()["result"]
    assert card["extras"][0]["quote"] == "추가로 사용자 경험도 함께 봐야 합니다."
    assert card["misconceptions"][0]["quote"] == "이 방식은 항상 빠릅니다."
    assert card["score"] == 0  # 점수에는 영향 없음
    assert mock.MOCK_EXTRA_MARK not in WEAK_ANSWER


def test_ai_followup_choice_is_limited_to_candidates_and_cannot_leak(client, monkeypatch):
    from app.ai_modules.interview_coach import mock
    from app.ai_modules.interview_coach.schema import Coaching

    calls = {}

    def fake_coach(results, candidates):
        calls["candidates"] = [p.id for p in candidates]
        second = candidates[1]
        # AI가 두 번째 후보를 골랐지만 질문에 채점표 문구(정답)를 그대로 넣은 경우
        return Coaching(point_id=second.id, feedback="피드백", followup_question=f"{second.label}에 대해 말해 주세요.")

    monkeypatch.setattr(mock, "coach", fake_coach)
    h = _headers(client)
    st = _post(client, h, action="start", track="ai").json()["result"]
    card = _post(client, h, action="answer", session_id=st["session_id"], index=0, text=WEAK_ANSWER).json()["result"]
    q = bank.get(st["question"]["id"])
    chosen = q.point(calls["candidates"][1])
    assert len(calls["candidates"]) == 2
    assert card["followup"]["point_id"] == chosen.id  # 후보 안이면 AI 선택을 따름
    assert card["followup"]["question"] == chosen.probe  # 정답을 흘린 질문은 기본 질문으로 대체

    def outside_coach(results, candidates):
        return Coaching(point_id="not-a-candidate", feedback="피드백", followup_question="엉뚱한 질문")

    monkeypatch.setattr(mock, "coach", outside_coach)
    st = _post(client, h, action="start", track="ai").json()["result"]
    card = _post(client, h, action="answer", session_id=st["session_id"], index=0, text=WEAK_ANSWER).json()["result"]
    q = bank.get(st["question"]["id"])
    first = next(p for p in q.points if p.required)
    assert card["followup"]["point_id"] == first.id  # 후보 밖이면 1순위로 되돌림
    assert card["followup"]["question"] == first.probe


def test_questions_are_asked_as_scenarios_and_kept_per_session(client):
    h = _headers(client)
    st = _post(client, h, action="start", track="backend", count=3).json()["result"]
    sid, view = st["session_id"], st["question"]
    q = bank.get(view["id"])
    # Mock 모드: 직접 쓴 시나리오 중 하나로 묻고, 원래 질문도 함께 내려 줍니다.
    assert view["text"] in q.scenarios and view["base_text"] == q.text
    # 점수 카드에도 같은 문장이 실립니다 (세션에 저장된 문장을 다시 씀).
    card = _post(client, h, action="answer", session_id=sid, index=0, text=WEAK_ANSWER).json()["result"]
    assert card["question"]["text"] == view["text"]
    nxt = _post(client, h, action="next", session_id=sid).json()["result"]
    assert nxt["question"]["text"] in bank.get(nxt["question"]["id"]).scenarios
    # 채점표는 그대로라, 상황 질문으로 물어도 같은 포인트를 다루면 같은 기준으로 채점합니다.
    q2 = bank.get(nxt["question"]["id"])
    full = _answer_covering(q2.id, [p.id for p in q2.points])
    card2 = _post(client, h, action="answer", session_id=sid, index=1, text=full).json()["result"]
    assert card2["score"] == 100


def test_ai_variants_are_off_by_default(client, monkeypatch):
    # 기본값은 직접 쓴 시나리오만 씁니다. AI 변형 함수가 불리면 실패하게 해서 호출이 없음을 확인합니다.
    from app.ai_modules.interview_coach import mock

    monkeypatch.delenv("INTERVIEW_COACH_AI_VARIANTS", raising=False)
    monkeypatch.setattr(mock, "variant", lambda *_a: pytest.fail("AI 변형 호출이 없어야 합니다"))
    view = _post(client, _headers(client), action="start", track="ai").json()["result"]["question"]
    assert view["text"] in bank.get(view["id"]).scenarios


def test_leaky_or_failed_ai_variant_falls_back_to_written_scenario(client, monkeypatch):
    from app.ai_modules.interview_coach import mock
    from app.ai_modules.interview_coach.schema import Variant

    monkeypatch.setenv("INTERVIEW_COACH_AI_VARIANTS", "true")

    def leaky(question, seed):
        # 필수 포인트의 채점 단어를 질문에 넣어 버린 AI 문장
        required = next(p for p in question.points if p.required)
        word = next(k for k in required.hint_keywords if k.lower() not in question.text.lower())
        return Variant(text=f"실무에서 {word}을(를) 어떻게 쓰시겠어요?")

    monkeypatch.setattr(mock, "variant", leaky)
    h = _headers(client)
    view = _post(client, h, action="start", track="ai").json()["result"]["question"]
    assert view["text"] in bank.get(view["id"]).scenarios  # AI 문장 대신 직접 쓴 시나리오

    def broken(question, seed):
        raise RuntimeError("provider down sk-should-not-leak")

    monkeypatch.setattr(mock, "variant", broken)
    r = _post(client, h, action="start", track="frontend")
    assert r.status_code == 200  # 변형 실패로 연습이 멈추지 않음
    view = r.json()["result"]["question"]
    assert view["text"] in bank.get(view["id"]).scenarios

    monkeypatch.setattr(mock, "variant", lambda q, seed: Variant(text="회원 목록 화면이 느려졌다는 제보가 왔습니다. 어떻게 접근하시겠어요?"))
    view = _post(client, h, action="start", track="backend").json()["result"]["question"]
    assert view["text"].startswith("회원 목록 화면이")  # 검사를 통과한 AI 문장은 그대로 씀


def test_followup_problems_catch_paraphrased_answers():
    # 2026-12-08 실제 모드 점검에서 나온 꼬리질문: 채점표 문구는 없지만 정답(비용·지연·중간 내용)을 담음
    q = bank.get("ai-context-limit")
    answer = "모델이 한 번에 받을 수 있는 토큰 수가 정해져 있어서 너무 길면 잘립니다. 그래서 오래된 대화는 요약합니다."
    leaky = "길게 넣을수록 좋은 걸까요? 비용이나 응답 속도, 모델이 중간 내용을 얼마나 기억하는지는 어떨까요?"
    assert "leak_target" in scoring.followup_problems(q, "cost", leaky, answer + q.text)
    assert scoring.followup_problems(q, "cost", q.point("cost").probe, answer + q.text) == []
    # 지원자가 먼저 쓴 단어는 다시 써도 됨
    said = answer + " 비용도 신경 씁니다."
    assert "leak_target" not in scoring.followup_problems(q, "cost", "말씀하신 비용 외에 다른 문제는 없을까요?", said + q.text)


def test_leaky_ai_followup_is_replaced_by_probe(client, monkeypatch):
    from app.ai_modules.interview_coach import mock

    real_evaluate = mock.evaluate

    def leaky_eval(question, text):
        ev = real_evaluate(question, text)
        target = question.point(ev.followup_point_id)
        word = next(k for k in target.hint_keywords if k.lower() not in question.text.lower())
        return ev.model_copy(update={"followup_question": f"혹시 {word} 같은 방법은 어떨까요?"})

    monkeypatch.setattr(mock, "evaluate", leaky_eval)
    h = _headers(client)
    st = _post(client, h, action="start", track="backend").json()["result"]
    card = _post(client, h, action="answer", session_id=st["session_id"], index=0, text=WEAK_ANSWER).json()["result"]
    target = bank.get(st["question"]["id"]).point(card["followup"]["point_id"])
    assert card["followup"]["question"] == target.probe


def test_rate_limit_returns_429_and_keeps_nothing(client, monkeypatch):
    from app.ai_modules.interview_coach import handler as coach_handler, mock

    class LimitError(Exception):  # 제공자 SDK 예외처럼 status_code·body를 가진 예외
        def __init__(self, status_code, body):
            super().__init__("limited")
            self.status_code, self.body = status_code, body

    real_evaluate = mock.evaluate
    h = _headers(client)
    st = _post(client, h, action="start", track="ai").json()["result"]
    for err in (LimitError(429, {"error": "rate limit"}),
                LimitError(403, {"error": "security_policy_blocked", "violation_code": "rate_limit_rpm"})):
        def raise_limit(*_a, _err=err):
            raise _err

        monkeypatch.setattr(mock, "evaluate", raise_limit)
        r = _post(client, h, action="answer", session_id=st["session_id"], index=0, text=WEAK_ANSWER)
        assert r.status_code == 429 and r.json()["detail"] == coach_handler.RATE_LIMIT_MESSAGE
    # 한도와 무관한 403(키 오류 등)은 한도로 보지 않음
    assert not coach_handler.is_rate_limited(LimitError(403, {"error": "invalid_api_key"}))
    # 실패한 답변은 저장되지 않아, 잠시 뒤 같은 문항에 다시 답할 수 있음
    monkeypatch.setattr(mock, "evaluate", real_evaluate)  # undo()는 전용 DB 경로 설정까지 되돌려서 쓰지 않음
    r = _post(client, h, action="answer", session_id=st["session_id"], index=0, text=WEAK_ANSWER)
    assert r.status_code == 200


def test_daily_answer_limit_per_user_global_and_next_day(client, monkeypatch):
    # 설계서 §14: 공유 무료 키를 지키려고 '성공한 답변 수'를 한국 시간 하루 단위로 셉니다
    from app.ai_modules.interview_coach import handler as coach_handler

    monkeypatch.setattr(coach_handler, "DAILY_ANSWER_LIMIT", 2)
    monkeypatch.setattr(coach_handler, "GLOBAL_DAILY_ANSWER_LIMIT", 3)
    a, b = _headers(client, "coach_limit_a"), _headers(client, "coach_limit_b")
    st = _post(client, a, action="start", track="ai", count=3).json()["result"]
    assert st["answers_left_today"] == 2
    card = _post(client, a, action="answer", session_id=st["session_id"], index=0, text=WEAK_ANSWER).json()["result"]
    assert card["answers_left_today"] == 1
    _post(client, a, action="next", session_id=st["session_id"])
    card = _post(client, a, action="answer", session_id=st["session_id"], index=1, text=WEAK_ANSWER).json()["result"]
    assert card["answers_left_today"] == 0
    # 사용자 한도: 답변도, 새 연습 시작도 429 (작성한 답변이 화면에 남도록 문구만)
    _post(client, a, action="next", session_id=st["session_id"])
    r = _post(client, a, action="answer", session_id=st["session_id"], index=2, text=WEAK_ANSWER)
    assert r.status_code == 429 and r.json()["detail"] == coach_handler.ANSWER_LIMIT_MESSAGE
    r = _post(client, a, action="start", track="ai")
    assert r.status_code == 429 and r.json()["detail"] == coach_handler.ANSWER_LIMIT_MESSAGE
    # 한도에 걸려도 기록 보기는 됨
    assert _post(client, a, action="report").status_code == 200
    # 전체 한도: b는 자기 몫이 남아도 전체 3개를 채운 뒤에는 막힘
    sb = _post(client, b, action="start", track="ai", count=3).json()["result"]
    assert _post(client, b, action="answer", session_id=sb["session_id"], index=0, text=WEAK_ANSWER).status_code == 200
    _post(client, b, action="next", session_id=sb["session_id"])
    r = _post(client, b, action="answer", session_id=sb["session_id"], index=1, text=WEAK_ANSWER)
    assert r.status_code == 429 and r.json()["detail"] == coach_handler.GLOBAL_LIMIT_MESSAGE
    # 한국 시간으로 다음 날이 되면 다시 열림
    tomorrow = datetime.now(timezone.utc) + timedelta(days=1)
    monkeypatch.setattr(code_review, "now_utc", lambda: tomorrow)
    r = _post(client, a, action="answer", session_id=st["session_id"], index=2, text=WEAK_ANSWER)
    # (저장 시각은 실제 '오늘'이라, 시계를 하루 앞당긴 이 테스트에서는 남은 수가 다시 줄지 않습니다)
    assert r.status_code == 200 and r.json()["result"]["answers_left_today"] == 2


def test_failed_ai_answer_does_not_use_daily_limit(client, monkeypatch):
    from app.ai_modules.interview_coach import handler as coach_handler, mock

    monkeypatch.setattr(coach_handler, "DAILY_ANSWER_LIMIT", 1)
    h = _headers(client)
    st = _post(client, h, action="start", track="ai").json()["result"]
    real_evaluate = mock.evaluate

    def broken(*_a):
        raise RuntimeError("provider down")

    monkeypatch.setattr(mock, "evaluate", broken)
    assert _post(client, h, action="answer", session_id=st["session_id"], index=0, text=WEAK_ANSWER).status_code == 502
    monkeypatch.setattr(mock, "evaluate", real_evaluate)
    r = _post(client, h, action="answer", session_id=st["session_id"], index=0, text=WEAK_ANSWER)
    assert r.status_code == 200 and r.json()["result"]["answers_left_today"] == 0


# ---------- 3. 전용 DB · 팀 입구 ----------
# ---------- 용어 사전 (설계서 §11) ----------
def test_term_matching_uses_word_boundaries():
    from app.ai_modules.interview_coach.glossary import appears

    # 그냥 포함 여부로 찾으면 RAG가 storage 안에서, key가 keyboard 안에서, 턴이 패턴 안에서 잡힙니다.
    assert not appears("RAG", "localStorage와 storage")
    assert appears("RAG", "RAG 파이프라인을 만들 때")
    assert not appears("key", "keyboard 입력")
    assert appears("key", "목록에 key 경고가 뜬다")
    assert not appears("턴", "디자인 패턴을 쓰면")
    assert appears("턴", "상담이 50턴을 넘어가자")
    assert appears("프롬프트", "매 질문마다 프롬프트에 붙여")


def test_glossary_is_well_formed():
    from app.ai_modules.interview_coach.glossary import CORE_TERMS, GLOSSARY, GLOSSARY_TERMS, appears

    assert len(GLOSSARY) == len(GLOSSARY_TERMS)  # id 중복 없음
    for qid, term_ids in CORE_TERMS.items():
        q = bank.get(qid)
        for tid in term_ids:
            # 개념 용어는 원래 질문 문장에 실제로 나와야 합니다 (오타·잘못된 연결 방지)
            assert any(appears(n, q.text) for n in GLOSSARY[tid].names), (qid, tid)
    # 어느 질문에도, 코드 점검 설명(설계서 §13-10)에도 나오지 않는 용어는 보일 일이 없으니 두지 않습니다.
    from app.ai_modules.interview_coach.review_rules import RULES

    all_text = "\n".join(t for q in bank.QUESTIONS for t in (q.text, *q.scenarios))
    all_text += "\n" + "\n".join(f"{r.title} {r.impact} {r.direction}" for r in RULES)
    unused = [t.id for t in GLOSSARY_TERMS if not any(appears(n, all_text) for n in t.names)]
    assert not unused


def test_visible_terms_hide_concepts_and_rubric_words_until_answered():
    def ids(terms):
        return [t.id for t in terms]

    q = bank.get("be-n-plus-1")
    # ORM은 배경이라 보이고, 질문이 묻는 N+1은 답하기 전에 숨깁니다. 채점 뒤에는 둘 다 보입니다.
    assert ids(scoring.visible_terms(q, q.text, answered=False)) == ["orm"]
    assert set(ids(scoring.visible_terms(q, q.text, answered=True))) == {"orm", "n-plus-1"}
    # 같은 '컴포넌트'라도 fe-rerender에서는 채점 단어("컴포넌트를 감싸")와 겹쳐 숨기고, fe-state-props에서는 보입니다.
    rerender, state_props = bank.get("fe-rerender"), bank.get("fe-state-props")
    assert "component" not in ids(scoring.visible_terms(rerender, rerender.scenarios[1], answered=False))
    assert "component" in ids(scoring.visible_terms(state_props, state_props.scenarios[1], answered=False))
    # 채점 뒤에는 상황 질문에 없던 원래 질문의 용어도 함께 보입니다 (원래 질문이 이때 공개되므로).
    tx = bank.get("be-transaction")
    assert "transaction" in ids(scoring.visible_terms(tx, tx.scenarios[0], answered=True))


def test_visible_term_explanations_never_leak_rubric_words():
    # 모든 질문 × 모든 문장(원래 질문 + 시나리오)에서 답하기 전에 보이는 설명이 채점 단어를 흘리지 않는지 전수 검사.
    # 용어 설명을 고치다 이 테스트가 깨지면, 테스트를 완화하지 말고 설명 문장을 바꿉니다.
    leaks = []
    for q in bank.QUESTIONS:
        for text in (q.text, *q.scenarios):
            for t in scoring.visible_terms(q, text, answered=False):
                problems = scoring.term_leaks(q, t, text)
                if problems:
                    leaks.append((q.id, t.id, problems))
    assert not leaks


def test_opened_terms_are_recorded_as_help_without_changing_scores(client, monkeypatch):
    # 원래 질문으로 묻게 고정해 어떤 문항이 나와도 결과를 예측할 수 있게 합니다.
    # 출제 순서는 무작위(세션 id 기반)라, 답하기 전에 보이는 용어가 있는 질문만 내도록 고정합니다.
    # (문항이 늘며 용어 없는 AI 질문이 5개가 되어, 그대로 두면 용어 없는 질문만 뽑히는 경우가 생깁니다. 설계서 §28)
    from app.ai_modules.interview_coach import handler as coach_handler_
    from app.ai_modules.interview_coach.glossary import CORE_TERMS

    real_order = scoring.order_questions

    def with_terms_first(qs, *args, **kwargs):
        has_terms = [q for q in qs if scoring.visible_terms(q, q.text, answered=False)]
        return real_order(has_terms, *args, **kwargs)

    monkeypatch.setattr(coach_handler_.scoring, "order_questions", with_terms_first)
    monkeypatch.setattr(bank, "pick_scenario", lambda q, seed: q.text)
    h = _headers(client)
    st = _post(client, h, action="start", track="ai", count=5).json()["result"]
    sid, view, idx = st["session_id"], st["question"], 0
    helped, scores = [], []
    while True:
        q = bank.get(view["id"])
        visible = [t["id"] for t in view["terms"]]
        # 답하기 전 목록에는 질문이 묻는 개념이 없습니다.
        assert not set(visible) & set(CORE_TERMS.get(q.id, ()))
        # 짝수 문항은 보이는 용어를 모두 열고, 숨긴 개념 용어·없는 id도 섞어 보냅니다(서버가 걸러야 함).
        opened = (visible + list(CORE_TERMS.get(q.id, ())) + ["no-such-term"]) if idx % 2 == 0 else []
        card = _post(client, h, action="answer", session_id=sid, index=idx, text=WEAK_ANSWER,
                     opened_terms=opened).json()["result"]
        assert card["term_help"] == (idx % 2 == 0 and bool(visible))
        # 채점 뒤에는 개념 용어 설명도 보입니다.
        assert set(CORE_TERMS.get(q.id, ())) <= {t["id"] for t in card["question"]["terms"]}
        helped.append(card["term_help"])
        scores.append(card["score"])
        if card["followup"]:
            _post(client, h, action="skip", session_id=sid, index=idx)
        nxt = _post(client, h, action="next", session_id=sid).json()["result"]
        if nxt["done"]:
            break
        view, idx = nxt["question"], idx + 1
    assert any(helped)
    # 요약에도 같은 표시가 붙고, 점수·평균은 용어를 열었는지와 상관없이 그대로입니다.
    items = nxt["summary"]["items"]
    assert [i["term_help"] for i in items] == helped
    assert [i["score"] for i in items] == scores
    # 저장된 기록은 그 문항에서 답하기 전에 보였던 용어뿐입니다 (숨긴 개념 용어·없는 id는 버림).
    with coach_db.service_session(None) as s:
        order = s.get(coach_db.CoachSession, sid).question_ids
        rows = s.query(coach_db.CoachTermOpen).filter_by(session_id=sid).all()
        saved = [(r.idx, r.term_id) for r in rows]
    assert saved
    for i, term_id in saved:
        q = bank.get(order[i])
        assert term_id in {t.id for t in scoring.visible_terms(q, q.text, answered=False)}


def test_service_tables_live_in_separate_db(client, isolated_service_db):
    from app.db.database import engine as core_engine

    h = _headers(client)
    assert _post(client, h, action="start", track="ai").status_code == 200
    assert isolated_service_db.exists()
    core_tables = set(inspect(core_engine).get_table_names())
    assert not any(t.startswith("app_interview_coach_") for t in core_tables)


def test_purge_user_data_removes_only_that_user(client):
    a, b = _headers(client, "coach_purge_a"), _headers(client, "coach_purge_b")
    for h in (a, b):
        st = _post(client, h, action="start", track="ai").json()["result"]
        _post(client, h, action="answer", session_id=st["session_id"], index=0, text=WEAK_ANSWER)
    user_id = client.get("/api/auth/me", headers=a).json()["id"]
    assert coach_db.purge_user_data(user_id) == 1
    assert _post(client, a, action="report").json()["result"]["session_count"] == 0
    assert _post(client, b, action="report").json()["result"]["session_count"] == 1


def test_db_location_rules(monkeypatch):
    monkeypatch.delenv("INTERVIEW_COACH_DATABASE_URL", raising=False)
    monkeypatch.delenv("SERVICE_DB_DIR", raising=False)
    assert coach_db.resolve_db_url("sqlite:///D:/x/app.db") == "sqlite:///D:/x/service_dbs/interview_coach.db"
    assert coach_db.resolve_db_url("sqlite:///D:/x/test_app.db") == (
        "sqlite:///D:/x/service_dbs/interview_coach.test_app.db"
    )
    monkeypatch.setenv("SERVICE_DB_DIR", "D:/svc")
    assert coach_db.resolve_db_url("sqlite:///D:/x/app.db") == "sqlite:///D:/svc/interview_coach.db"
    monkeypatch.setenv("INTERVIEW_COACH_DATABASE_URL", "sqlite:///D:/y/coach.db")
    assert coach_db.resolve_db_url(None) == "sqlite:///D:/y/coach.db"


def test_team_entry_runs_and_validates(client):
    # 팀 라우터처럼 dict와 user_id만 넘겨도 같은 흐름이 돌아가는지 (포털 DB 세션 없이)
    result = asyncio.run(run_team({"action": "start", "track": "ai"}, 777))
    assert result["track"] == "ai" and result["total"] == 3
    with pytest.raises(HTTPException) as exc:
        asyncio.run(run_team({"action": "start", "track": "devops"}, 777))
    assert exc.value.status_code == 422
    with pytest.raises(HTTPException) as exc:
        asyncio.run(run_team({"action": "next", "session_id": result["session_id"]}, 778))
    assert exc.value.status_code == 404


def test_service_error_is_isolated_as_502(client, monkeypatch):
    from app.ai_modules.interview_coach import handler as coach_handler

    def boom(*_args, **_kwargs):
        raise RuntimeError("secret detail sk-should-not-leak")

    monkeypatch.setattr(coach_handler.scoring, "order_questions", boom)
    r = _post(client, _headers(client), action="start", track="ai")
    assert r.status_code == 502
    assert "sk-should-not-leak" not in r.text
    with pytest.raises(HTTPException) as exc:
        asyncio.run(run_team({"action": "start", "track": "ai"}, 1))
    assert exc.value.status_code == 502 and "sk-should" not in str(exc.value.detail)


# ---------- 코드 점검 탭 (설계서 §13) ----------
from datetime import datetime, timedelta, timezone  # noqa: E402

from app.ai_modules.interview_coach import code_review, review_mock, review_prompt, review_rules  # noqa: E402
from app.ai_modules.interview_coach.schema import AIOpinion, ReviewAI, SelfFeedback, TailoredNote  # noqa: E402

# 규칙마다 '걸려야 하는 코드'와 '걸리면 안 되는 코드'. 규칙을 고치다 이 표가 깨지면 규칙을 다시 봅니다.
# 대원칙은 '잘못 잡느니 놓친다'이므로, 걸리면 안 되는 예에는 헷갈리기 쉬운 코드를 일부러 넣습니다.
RULE_CASES = {
    "py-sql-concat": (
        ['cur.execute("SELECT * FROM t WHERE id = " + uid)',
         "cur.execute(\n    f\"SELECT * FROM t WHERE name = '{name}'\"\n)",
         'cur.execute("SELECT * FROM t WHERE id = %s" % uid)'],
        ['cur.execute("SELECT * FROM t WHERE id = ?", (uid,))',
         'sql = "SELECT 1"\ncur.execute(sql)',
         '# cur.execute("SELECT " + x)'],
    ),
    "py-eval": (
        ["x = eval(text)", "exec(code_str)"],
        ["model.eval()", "import ast\nv = ast.literal_eval(text)", 'msg = "eval(x) is bad"'],
    ),
    "py-hardcoded-secret": (
        ['API_KEY = "sk-live-1234567890abcd"', 'client = OpenAI(api_key="abcd1234efgh5678")',
         'conf = {"password": "hunter2hunter2"}',
         # 이름 규칙에 안 걸려도 값이 키 모양이면 잡음 (실제 AI 점검에서 놓쳤던 사례)
         'OPENAI_KEY = "sk-proj-abcdefghijklmnop1234"', "# 예전 키: AKIA" + "ABCDEFGHIJKLMNOP"],
        ['import os\napi_key = os.environ["OPENAI_API_KEY"]', 'sort_key = "created_at_desc"', 'hint = "sk-..."',
         'TOKEN_ENV = "OPENAI_API_KEY"', "max_tokens = 1000", 'password = ""'],
    ),
    "py-silent-except": (
        ["try:\n    f()\nexcept:\n    log()", "try:\n    f()\nexcept ValueError:\n    pass"],
        ['try:\n    f()\nexcept ValueError:\n    logger.warning("x")',
         "try:\n    f()\nexcept (KeyError, ValueError) as e:\n    raise RuntimeError() from e"],
    ),
    "py-requests-no-timeout": (
        ["requests.get(url)", "requests.post(url, json=data)"],
        ["requests.get(url, timeout=5)", "requests.get(url, **opts)", "session.get(url)"],
    ),
    "py-mutable-default": (
        ["def f(a, items=[]):\n    pass", "async def g(*, opts={}):\n    pass"],
        ["def f(a, items=None):\n    pass", "def f(a=(1, 2)):\n    pass"],
    ),
    "js-inner-html": (
        ["el.innerHTML = html;", "const A = () => <div dangerouslySetInnerHTML={{ __html: html }} />;"],
        ["el.textContent = html;", "// el.innerHTML = html", 'if (el.innerHTML === "") {}'],
    ),
    "js-eval": (
        ["const v = eval(text);", 'const fn = new Function("a", body);'],
        ["model.eval();", 'const s = "eval(x)";', "evaluate(x);"],
    ),
    "js-hardcoded-secret": (
        ['const apiKey = "AIzaSy123456789abcdefg";', 'const cfg = { clientSecret: "abcdefgh12345678" };',
         'const openaiKey = "sk-proj-abcdefghijklmnop1234";'],
        ["const apiKey = process.env.API_KEY;", 'const tokenType = "Bearer-token-x";',
         "const accessToken = `${prefix}-abcdefgh`;"],
    ),
    "js-token-in-storage": (
        ['localStorage.setItem("token", t);', "localStorage.setItem('accessToken', res.jwt);"],
        ['localStorage.setItem("theme", "dark");', 'sessionStorage.setItem("token", t);'],
    ),
    "js-effect-no-deps": (
        ["useEffect(() => {\n  load();\n});", "React.useEffect(() => { document.title = name })"],
        ["useEffect(() => { load(a, b) }, [a]);", "useEffect(() => {\n  sub();\n}, []);",
         "// useEffect(() => {})", 'const s = "useEffect(() => {})";'],
    ),
}


def _rule_ids(language, code):
    return [f.rule.id for f in review_rules.check(language, code).findings]


@pytest.mark.parametrize("rule_id", sorted(RULE_CASES))
def test_each_review_rule_catches_positives_and_ignores_negatives(rule_id):
    rule = review_rules.RULE_BY_ID[rule_id]
    positives, negatives = RULE_CASES[rule_id]
    assert len(positives) >= 2 and len(negatives) >= 2  # 설계서 §13-4: 규칙마다 양성 2·음성 2 이상
    for code in positives:
        assert rule_id in _rule_ids(rule.language, code), code
    for code in negatives:
        assert rule_id not in _rule_ids(rule.language, code), code


def test_every_rule_has_cases_and_valid_links():
    assert set(RULE_CASES) == set(review_rules.RULE_BY_ID)
    for r in review_rules.RULES:
        assert r.category in review_rules.AI_CATEGORIES
        assert r.example.count("\n") <= 2  # 예시는 3줄까지
    for _label, target in review_rules.AI_CATEGORIES.values():
        if target:  # 연결된 면접 질문과 포인트가 실제로 있어야 함
            bank.get(target[0]).point(target[1])


def test_key_shape_and_name_rule_hits_on_same_line_are_one_spot():
    # 이름 규칙과 키 모양 검사가 같은 줄을 둘 다 잡아도 '한 곳'으로 셉니다 (다시 점검의 곳 수 비교가 흔들리지 않게)
    [f] = review_rules.check("python", 'x = 1\nAPI_KEY = "sk-abcdefghijklmnop1234"\n').findings
    assert f.rule.id == "py-hardcoded-secret" and f.spans == [(2, 2)]


def test_ai_categories_all_have_prompt_guides():
    # 분류마다 '언제 쓰는지' 설명이 프롬프트에 들어가야 AI가 이름만 보고 잘못 고르지 않습니다
    assert set(review_prompt.CATEGORY_GUIDE) == set(review_rules.AI_CATEGORIES)
    system = review_prompt.review_messages("python", ["x = 1"], [], [], 3)[0]["content"]
    for key, guide in review_prompt.CATEGORY_GUIDE.items():
        assert f"{key}: {guide}" in system
    assert "resource" in review_rules.AI_CATEGORIES and review_rules.linked_question("resource") is None


def test_rule_spans_cover_multiline_code_and_group_repeats():
    code = "cur.execute(\n    f\"SELECT {a}\"\n)\ncur.execute('x' + b)\n"
    [f] = review_rules.check("python", code).findings
    assert f.spans == [(1, 3), (4, 4)] and f.count == 2 and f.contains(2) and not f.contains(5)
    [f] = review_rules.check("javascript", "useEffect(() => {\n  load();\n});").findings
    assert f.spans == [(1, 3)]


def test_python_syntax_error_reports_line_without_findings():
    result = review_rules.check("python", "x = 1\ndef f(:\n    pass")
    assert result.syntax_error[0] == 2 and result.findings == []


def test_mask_secrets_hides_values_and_keeps_line_numbers():
    py = 'API_KEY = "sk-abcdefghijklmnop1234"\nname = "plain-value-here"\nhdr = "ghp_' + "a" * 24 + '"\n'
    masked = review_rules.mask_secrets("python", py)
    assert "sk-abcdefghijklmnop1234" not in masked and "ghp_" not in masked
    assert '"plain-value-here"' in masked and masked.count("\n") == py.count("\n")
    js = 'const apiKey = "abcdefgh12345678";\nconst x = { secretKey: "zzzzzzzz9999" };'
    masked = review_rules.mask_secrets("javascript", js)
    assert "abcdefgh12345678" not in masked and "zzzzzzzz9999" not in masked and masked.count("\n") == 1


def test_day_starts_at_korean_midnight():
    # 한국 시간 12월 9일 08:59(= UTC 12월 8일 23:59)는 12월 9일이고, 하루의 시작은 UTC 12월 8일 15:00입니다.
    now = datetime(2026, 12, 8, 23, 59, tzinfo=timezone.utc)
    assert code_review.day_start_utc(now) == datetime(2026, 12, 8, 15, 0, tzinfo=timezone.utc)
    assert code_review.day_start_utc(datetime(2026, 12, 8, 14, 59, tzinfo=timezone.utc)) == datetime(
        2026, 12, 7, 15, 0, tzinfo=timezone.utc)


def _opinion(**kw):
    base = dict(category="readability", severity="note", line_start=1, line_end=1, snippet="total = 0",
                title="이름을 더 구체적으로", impact="읽기 쉬워져요.", direction="하는 일을 이름에 담으세요.", example="a\nb\nc\nd")
    base.update(kw)
    return AIOpinion(**base)


def test_ai_opinions_are_verified_by_code():
    code = "total = 0\ncur.execute('SELECT ' + q)\nfor x in items:\n    total += x\n"
    lines = review_rules.split_lines(code)
    findings = review_rules.check("python", code).findings
    ops = [
        _opinion(category="unknown"),  # 정해진 분류 밖
        _opinion(snippet="this code does not exist"),  # 코드에 없는 조각 (환각)
        _opinion(line_start=9, line_end=9),  # 코드 밖 줄
        _opinion(category="injection", line_start=2, line_end=2, snippet="cur.execute"),  # 확정 지적과 중복
        _opinion(severity="must", line_start=3, line_end=4, snippet="total += x", category="performance"),
        _opinion(category="performance", line_start=4, line_end=4, snippet="total += x"),  # 앞 의견과 중복
        _opinion(),
    ]
    kept = code_review.verify_opinions(ops, lines, findings, limit=5)
    assert [(o.category, o.span) for o in kept] == [("performance", (3, 4)), ("readability", (1, 1))]
    assert kept[0].severity == "should"  # AI는 '꼭 고치기'를 쓸 수 없음
    assert kept[1].example == "a\nb"  # 예시는 2줄까지 (§19)
    assert code_review.verify_opinions(ops, lines, findings, limit=0) == []


REVIEW_CODE = (
    "import sqlite3\n"
    "UNIQUE_MARKER_42 = 1\n"
    "def find(cur, name, seen=[]):\n"
    "    cur.execute(\"SELECT * FROM users WHERE name = '\" + name + \"'\")\n"
    "    return cur.fetchall()\n"
)


def _full_review(client, h, self_notes=(), range=None, **body):  # noqa: A002 - 요청 필드 이름과 맞춤
    """화면처럼 1단계(review) 뒤 2단계(review_ai)를 이어 부르고, 화면이 하듯 두 응답을 합칩니다 (설계서 §16·§17).

    범위를 주지 않으면 1단계가 골라 둔 범위(suggested_range)를 씁니다. 짚어 보기는 범위를 고른 뒤라 2단계로 보냅니다.
    """
    first = _post(client, h, action="review", **body)
    assert first.status_code == 200, first.text
    res = first.json()["result"]
    if res["syntax_error"]:
        return res
    second = _post(client, h, action="review_ai", review_id=res["review_id"], self_notes=list(self_notes),
                   range=range or res["suggested_range"], **body)
    assert second.status_code == 200, second.text
    ai = second.json()["result"]
    if ai["ai_available"]:
        res.update(findings=ai["findings"], ai_opinions=ai["ai_opinions"])
    res.update(ai_available=ai["ai_available"], remaining_today=ai["remaining_today"],
               limited=ai["limited"] or res["limited"], self_review=ai["self_review"], missed=ai["missed"],
               self_review_used=ai["self_review_used"])
    return res


def test_review_flow_with_self_review(client, isolated_service_db):
    h = _headers(client)
    res = _full_review(client, h, language="python", code=REVIEW_CODE,
                       self_notes=[{"line": 4, "note": "문자열을 이어 붙여서 위험해 보여요"},
                                   {"line": 5, "note": "결과가 많으면 느릴 것 같아요"}])
    # 확정 지적: 꼭 고치기(SQL) 먼저, 고치면 좋음(가변 기본값) 다음
    assert [f["rule_id"] for f in res["findings"]] == ["py-sql-concat", "py-mutable-default"]
    sql = res["findings"][0]
    assert sql["spans"] == [[4, 4]] and sql["severity_label"] == "꼭 고치기"
    assert sql["tailored"] == "이 코드에서는 4번째 줄이 해당돼요."
    assert sql["linked_question"]["question_id"] == "be-validation"
    assert "sql-injection" in [t["id"] for t in sql["terms"]]
    # 먼저 짚어 보기: 4번째 줄은 확정 지적과 같은 곳(코드 판정), 5번째 줄은 내 관찰
    assert [(s["status"], s["rule_id"], s["verdict"]) for s in res["self_review"]] == [
        ("matched", "py-sql-concat", "reason_ok"), ("observation", None, "valid")]
    assert res["missed"] == ["py-mutable-default"]
    assert res["ai_available"] and len(res["ai_opinions"]) == 1 and res["ai_opinions"][0]["severity"] == "note"
    assert res["remaining_today"] == code_review.DAILY_REVIEW_LIMIT - 1 and res["rechecks_left"] == 5
    # 코드 원문은 어디에도 저장하지 않음 (서비스 DB 파일 전체에서 코드 속 표식을 찾음)
    assert b"UNIQUE_MARKER_42" not in isolated_service_db.read_bytes()


def test_review_first_stage_is_rules_only_and_free(client, monkeypatch):
    # 1단계는 AI를 부르지 않고 바로 돌려주며, 하루 횟수도 줄지 않음 (설계서 §16)
    monkeypatch.setattr(review_mock, "review", lambda *_a: pytest.fail("1단계에서는 AI를 부르지 않아야 합니다"))
    h = _headers(client)
    res = _post(client, h, action="review", language="python", code=REVIEW_CODE).json()["result"]
    assert res["ai_pending"] and not res["ai_available"] and res["ai_opinions"] == []
    assert [f["rule_id"] for f in res["findings"]] == ["py-sql-concat", "py-mutable-default"]
    assert res["findings"][0]["tailored"] == ""
    assert res["self_review"] == [] and res["remaining_today"] == code_review.DAILY_REVIEW_LIMIT
    # 짧은 코드는 범위를 고를 필요 없이 전체 (설계서 §17)
    assert not res["needs_range"] and res["suggested_range"] == [1, 5]
    assert [(o["name"], o["start"], o["end"], o["finding_count"]) for o in res["outline"]] == [("find", 3, 5, 2)]


def test_review_ai_checks_owner_same_code_and_runs_once(client):
    h, other = _headers(client), _headers(client, "coach_review_ai_other")
    body = {"language": "python", "code": REVIEW_CODE, "range": [1, 5],
            "self_notes": [{"line": 4, "note": "이어 붙여요"}]}
    rid = _post(client, h, action="review", language="python", code=REVIEW_CODE).json()["result"]["review_id"]
    # 남의 점검은 없는 것처럼
    assert _post(client, other, action="review_ai", review_id=rid, **body).status_code == 404
    # 1단계와 다른 코드·언어로는 AI 의견을 받을 수 없음 (규칙 결과를 기록과 대조)
    for changed in ({**body, "code": "x = 1\n", "range": [1, 1], "self_notes": []},
                    {**body, "code": REVIEW_CODE + "requests.get(u)\n"},
                    {**body, "language": "javascript"}):
        assert _post(client, h, action="review_ai", review_id=rid, **changed).status_code == 409, changed
    ok = _post(client, h, action="review_ai", review_id=rid, **body)
    assert ok.status_code == 200 and ok.json()["result"]["ai_available"]
    assert ok.json()["result"]["remaining_today"] == code_review.DAILY_REVIEW_LIMIT - 1
    # 같은 점검에 두 번은 안 됨
    assert _post(client, h, action="review_ai", review_id=rid, **body).status_code == 409


def test_review_reports_every_checked_rule_with_counts(client):
    # 설계서 §15-B: '찾은 게 없다'가 '안 봤다'로 읽히지 않게, 그 언어의 자동 검사 항목 전체를 곳 수와 함께 돌려줍니다
    h = _headers(client)
    code = "import requests\nrequests.get(a)\nrequests.get(b)\n"
    res = _post(client, h, action="review", language="python", code=code).json()["result"]
    py_rules = [r for r in review_rules.RULES if r.language == "python"]
    assert [c["rule_id"] for c in res["checks"]] == [r.id for r in py_rules]
    found = {c["rule_id"]: c["found"] for c in res["checks"]}
    assert found["py-requests-no-timeout"] == 2 and sum(found.values()) == 2
    assert all(c["label"] for c in res["checks"])
    js = _post(client, h, action="review", language="javascript", code="const a = 1;\n").json()["result"]
    assert {c["rule_id"] for c in js["checks"]} == {r.id for r in review_rules.RULES if r.language == "javascript"}
    assert all(c["found"] == 0 for c in js["checks"])
    # 문법 오류면 검사를 못 했으므로 범위도 보여 주지 않음
    broken = _post(client, h, action="review", language="python", code="def f(:\n    pass").json()["result"]
    assert broken["checks"] == []


def test_every_rule_has_a_short_unique_label():
    for lang in ("python", "javascript"):
        labels = [r.label for r in review_rules.RULES if r.language == lang]
        assert all(0 < len(x) <= 30 for x in labels) and len(set(labels)) == len(labels)


def test_review_without_self_notes_has_no_comparison(client):
    h = _headers(client)
    res = _full_review(client, h, language="javascript",
                       code="el.innerHTML = text;\nuseEffect(() => { load() });")
    assert [f["rule_id"] for f in res["findings"]] == ["js-inner-html", "js-effect-no-deps"]
    assert not res["self_review_used"] and res["missed"] == [] and res["self_review"] == []
    assert res["findings"][0]["linked_question"]["question_id"] == "fe-xss"


_AI = {"action": "review_ai", "review_id": "x" * 32, "language": "python"}


@pytest.mark.parametrize("body", [
    {"action": "review", "language": "python", "code": "x = 1\n" * 1001},
    {"action": "review", "language": "python", "code": "x" * 40001},
    {"action": "review", "language": "python", "code": "   \n "},
    {"action": "review", "language": "go", "code": "x := 1"},
    # 2단계: 범위는 코드 안·200줄·6,000자 이하, 짚은 줄은 범위 안 (설계서 §17)
    {**_AI, "code": "x = 1\n" * 300, "range": [1, 201]},
    {**_AI, "code": "x = 1\n" * 3, "range": [2, 4]},
    {**_AI, "code": "x = 1\n" * 3, "range": [3, 2]},
    {**_AI, "code": "x" * 70 + "\n" + ("y" * 90 + "\n") * 80, "range": [1, 80]},
    {**_AI, "code": "x = 1\n" * 9, "range": [1, 5], "self_notes": [{"line": 6, "note": "?"}]},
    {**_AI, "code": "x = 1", "range": [1, 1], "self_notes": [{"line": 1, "note": "a"}] * 4},
])
def test_review_rejects_invalid_input(client, body):
    assert client.post(RUN_URL, headers=_headers(client), json=body).status_code == 422


def test_secrets_are_masked_before_ai(client, monkeypatch):
    sent = {}
    real = review_mock.review

    def spy(lines, findings, notes, rng):
        sent["code"] = "\n".join(lines)
        return real(lines, findings, notes, rng)

    monkeypatch.setattr(review_mock, "review", spy)
    h = _headers(client)
    res = _full_review(client, h, language="python",
                       code='OPENAI_KEY = "x"\nclient = OpenAI(api_key="sk-proj-abcdefghijklmnop")\n')
    assert "sk-proj-abcdefghijklmnop" not in sent["code"] and review_rules.MASK in sent["code"]
    assert [f["rule_id"] for f in res["findings"]] == ["py-hardcoded-secret"]  # 지적은 원본 기준


def test_ai_failure_keeps_findings_and_is_not_counted(client, monkeypatch):
    def broken(*_a):
        raise RuntimeError("provider down sk-should-not-leak")

    monkeypatch.setattr(review_mock, "review", broken)
    h = _headers(client)
    res = _full_review(client, h, language="python", code="x = eval(text)\n",
                       self_notes=[{"line": 1, "note": "eval이 위험해 보여요"}])
    assert not res["ai_available"]
    assert [f["rule_id"] for f in res["findings"]] == ["py-eval"] and res["findings"][0]["tailored"] == ""
    assert res["ai_opinions"] == [] and res["self_review"][0]["status"] == "matched"
    assert res["self_review"][0]["verdict"] is None
    assert res["remaining_today"] == code_review.DAILY_REVIEW_LIMIT  # AI 실패는 차감하지 않음
    assert res["review_id"]  # 다시 확인은 할 수 있게 기록은 남김


def test_ai_self_feedback_must_agree_with_code_judgment(client, monkeypatch):
    def contrary(lines, findings, notes, rng):
        # 코드가 '같은 곳'이라 판정한 메모에 'fine'(괜찮음)을, 다른 곳에 'reason_ok'를 붙인 엉뚱한 응답
        return ReviewAI(opinions=[], tailored=[TailoredNote(rule_id="py-unknown", text="x")],
                        self_feedback=[SelfFeedback(index=0, verdict="fine", text="괜찮아요"),
                                       SelfFeedback(index=1, verdict="reason_ok", text="맞아요"),
                                       SelfFeedback(index=7, verdict="valid", text="없는 메모")])

    monkeypatch.setattr(review_mock, "review", contrary)
    h = _headers(client)
    res = _full_review(client, h, language="python", code="x = eval(text)\ny = 2\n",
                       self_notes=[{"line": 1, "note": "a"}, {"line": 2, "note": "b"}])
    assert [s["verdict"] for s in res["self_review"]] == [None, None]
    assert res["findings"][0]["tailored"] == ""


def test_syntax_error_review_skips_ai_and_is_not_counted(client, monkeypatch):
    monkeypatch.setattr(review_mock, "review", lambda *_a: pytest.fail("문법 오류면 AI를 부르지 않아야 합니다"))
    h = _headers(client)
    res = _post(client, h, action="review", language="python", code="def f(:\n    pass").json()["result"]
    assert res["syntax_error"]["line"] == 1 and res["review_id"] is None
    assert res["remaining_today"] == code_review.DAILY_REVIEW_LIMIT


def test_daily_limits_per_user_and_global(client, monkeypatch):
    monkeypatch.setattr(code_review, "DAILY_REVIEW_LIMIT", 2)
    monkeypatch.setattr(code_review, "GLOBAL_DAILY_REVIEW_LIMIT", 3)
    a, b = _headers(client, "coach_review_a"), _headers(client, "coach_review_b")
    body = {"language": "python", "code": "x = eval(t)\n"}
    assert [_full_review(client, a, **body)["remaining_today"] for _ in range(2)] == [1, 0]
    # 한도에 걸려도 규칙 검사 결과는 받음 (AI만 건너뜀, 설계서 §16)
    limited = _full_review(client, a, **body)
    assert limited["limited"] == "user" and not limited["ai_pending"] and limited["review_id"]
    assert not limited["ai_available"]
    assert [f["rule_id"] for f in limited["findings"]] == ["py-eval"]
    assert _full_review(client, b, **body)["limited"] is None  # 전체 3번째
    assert _full_review(client, b, **body)["limited"] == "global"
    # 한국 시간으로 다음 날이 되면 다시 쓸 수 있음
    tomorrow = datetime.now(timezone.utc) + timedelta(days=1)
    monkeypatch.setattr(code_review, "now_utc", lambda: tomorrow)
    assert _full_review(client, a, **body)["limited"] is None


def test_recheck_compares_with_stored_result_and_updates_report(client):
    h, other = _headers(client), _headers(client, "coach_review_other")
    first = _full_review(client, h, language="python", code=REVIEW_CODE + "requests.get(url)\n",
                         self_notes=[{"line": 4, "note": "SQL을 이어 붙여요"}])
    rid = first["review_id"]
    fixed = (
        "def find(cur, name, seen=None):\n"
        "    cur.execute(\"SELECT * FROM users WHERE name = ?\", (name,))\n"
        "    requests.get(a)\n"
        "    requests.get(b)\n"
        "    return eval(name)\n"
    )
    r = _post(client, h, action="recheck", review_id=rid, code=fixed).json()["result"]
    assert sorted(x["rule_id"] for x in r["resolved"]) == ["py-mutable-default", "py-sql-concat"]
    assert [(x["rule_id"], x["before"], x["after"]) for x in r["remaining"]] == [("py-requests-no-timeout", 1, 2)]
    assert [x["rule_id"] for x in r["new"]] == ["py-eval"] and r["rechecks_left"] == 4
    # 문법 오류도 다시 확인 횟수에 들어감 (남용 방지)
    assert _post(client, h, action="recheck", review_id=rid, code="def (").json()["result"]["syntax_error"]
    # 남의 점검은 없는 것처럼
    assert _post(client, other, action="recheck", review_id=rid, code=fixed).status_code == 404
    for _ in range(3):
        assert _post(client, h, action="recheck", review_id=rid, code=fixed).status_code == 200
    assert _post(client, h, action="recheck", review_id=rid, code=fixed).status_code == 409

    report = _post(client, h, action="report").json()["result"]
    mistakes = {m["rule_id"]: m for m in report["code_mistakes"]}
    assert list(mistakes)[0] == "py-sql-concat"  # 같은 횟수면 중요도 순
    assert mistakes["py-sql-concat"]["self_found_rate"] == 100 and mistakes["py-sql-concat"]["resolved_rate"] == 100
    assert mistakes["py-mutable-default"]["self_found_rate"] == 0
    assert mistakes["py-requests-no-timeout"]["resolved_rate"] == 0
    assert mistakes["py-sql-concat"]["linked_question"]["point_id"] == "injection"
    assert _post(client, other, action="report").json()["result"]["code_mistakes"] == []


def test_purge_user_data_removes_code_reviews(client):
    h = _headers(client, "coach_review_purge")
    _post(client, h, action="review", language="python", code=REVIEW_CODE)
    user_id = client.get("/api/auth/me", headers=h).json()["id"]
    coach_db.purge_user_data(user_id)
    assert _post(client, h, action="report").json()["result"]["code_mistakes"] == []
    from app.ai_modules.interview_coach.db import CoachReview, service_session

    with service_session(None) as s:
        assert s.query(CoachReview).filter(CoachReview.user_id == user_id).count() == 0


# ---------- 코드 지도와 AI 범위 선택 (설계서 §17) ----------
from app.ai_modules.interview_coach import outline  # noqa: E402

DEEP_PY = (
    "import os\n"                      # 1
    "from db import conn\n"            # 2
    "\n"                               # 3
    "@app.get('/x')\n"                 # 4
    "def handler(a):\n"                # 5
    "    if a:\n"                      # 6
    "        for i in a:\n"            # 7
    "            while i:\n"           # 8
    "                with open(i) as f:\n"  # 9
    "                    pass\n"       # 10
    "    return helper(a)\n"           # 11
    "\n"                               # 12
    "def helper(x):\n"                 # 13
    "    def inner():\n"               # 14
    "        pass\n"                   # 15
    "    return x\n"                   # 16
    "\n"                               # 17
    "class Repo:\n"                    # 18
    "    def find(self, n):\n"         # 19
    "        return n\n"               # 20
)


def test_python_outline_lists_functions_classes_methods_with_notes():
    items, exact = outline.build("python", DEEP_PY)
    assert exact
    # 데코레이터 줄부터 함수, 함수 안의 함수(inner)는 지도에 따로 올리지 않음
    assert [(i.name, i.kind, i.start, i.end, i.depth) for i in items] == [
        ("handler", "function", 4, 11, 4), ("helper", "function", 13, 16, 0),
        ("Repo", "class", 18, 20, 0), ("Repo.find", "method", 19, 20, 0)]
    assert items[0].notes == [outline.NOTE_DEEP] and items[1].notes == []
    long_code = "def big():\n" + "    x = 1\n" * 60
    assert outline.build("python", long_code)[0][0].notes == [outline.NOTE_LONG]


def test_javascript_outline_is_approximate_and_ignores_strings_and_comments():
    js = (
        'import React from "react";\n'                         # 1
        "// function fake() {}\n"                               # 2
        'const s = "function alsoFake() {}";\n'                 # 3
        "export function load(id) {\n"                          # 4
        "  if (id) { return fetch(id); }\n"                     # 5
        "}\n"                                                   # 6
        "const View = ({ a }) => (\n"                           # 7
        "  <div>{a}</div>\n"                                    # 8
        ");\n"                                                  # 9
        "const add = async x => { return x + 1; };\n"           # 10
        "const total = (a + b);\n"                              # 11
        "let h = function inner(y) { return y; };\n"            # 12
        "class Store extends Base {\n"                          # 13
        "  static create(a) { return new Store(a); }\n"         # 14
        "  async save() {\n"                                    # 15
        "    if (this.x) { this.y(); }\n"                       # 16
        "  }\n"                                                 # 17
        "}\n"                                                   # 18
        "items.forEach(function (x) { console.log(x); });\n"    # 19
    )
    items, exact = outline.build("javascript", js)
    assert not exact  # 화면에 '대략적인 구분' 표시
    assert [(i.name, i.kind, i.start, i.end) for i in items] == [
        ("load", "function", 4, 6), ("View", "function", 7, 9), ("add", "function", 10, 10),
        ("h", "function", 12, 12), ("Store", "class", 13, 18),
        ("Store.create", "method", 14, 14), ("Store.save", "method", 15, 17)]


def _big_python(functions: int = 6, body: int = 40) -> str:
    out = ["import requests", ""]
    for n in range(functions):
        out.append(f"def f{n}(url):")
        out += ["    x = 1"] * body
        out.append("    return requests.get(url)" if n == 3 else "    return x")
        out.append("")
    return "\n".join(out) + "\n"


def test_suggested_range_picks_heaviest_function_and_respects_limits():
    code = _big_python()  # 6개 × 43줄 ≈ 260줄 > 200줄
    lines = code.rstrip("\n").split("\n")
    items, _ = outline.build("python", code)
    findings = review_rules.check("python", code).findings
    assert outline.needs_range(lines)
    f3 = next(i for i in items if i.name == "f3")
    assert outline.suggest_range(items, findings, lines) == (f3.start, f3.end)  # 지적이 있는 함수
    # 지적이 없으면 가장 긴 함수, 함수가 없으면 앞 200줄
    assert outline.suggest_range(items, [], lines)[0] == items[0].start
    flat = ["x = 1"] * 300
    assert outline.suggest_range([], [], flat) == (1, 200)
    # 글자 수 상한(6,000자)에 맞춰 끝 줄을 당김
    wide = ["y" * 99] * 150
    start, end = outline.fit_range(wide, 1, 150)
    assert outline.range_ok(wide, start, end) and not outline.range_ok(wide, start, end + 1)


def test_context_lines_are_imports_and_called_function_heads_only():
    items, _ = outline.build("python", DEEP_PY)
    lines = DEEP_PY.rstrip("\n").split("\n")
    # handler(4~11)는 helper를 부름 → import 두 줄과 helper의 첫 줄만
    assert outline.context_lines("python", lines, (4, 11), items) == [1, 2, 13]
    msgs = review_prompt.review_messages("python", lines, [], [], 3, rng=(4, 11), context=[1, 2, 13])
    system, user = msgs[0]["content"], msgs[1]["content"]
    assert "4~11번째 줄만" in system
    assert "<context>\n 1|import os\n 2|from db import conn\n13|def helper(x):\n</context>" in user
    assert " 5|def handler(a):" in user and "class Repo" not in user
    # 전체를 볼 때는 지금처럼 범위 안내와 참고 줄 없이
    whole = review_prompt.review_messages("python", lines, [], [], 3, rng=(1, len(lines)), context=[1])
    assert "<context>" not in whole[1]["content"] and "번째 줄만" not in whole[0]["content"]


def test_big_file_reviews_only_the_chosen_range(client, monkeypatch):
    sent = {}
    real = review_mock.review

    def spy(lines, findings, notes, rng):
        sent["rules"] = [f.rule.id for f in findings]
        return real(lines, findings, notes, rng)

    monkeypatch.setattr(review_mock, "review", spy)
    h = _headers(client)
    # f3에 꼭 고치기(eval, 무게 3), f0에 고치면 좋음(가변 기본값, 무게 1) → f3를 골라 둠
    code = (_big_python().replace("def f0(url):\n    x = 1", "def f0(url, seen=[]):\n    x = 1", 1)
            .replace("return requests.get(url)", "return eval(url)"))
    first = _post(client, h, action="review", language="python", code=code).json()["result"]
    assert first["needs_range"] and first["outline_exact"]
    assert {f["rule_id"] for f in first["findings"]} == {"py-eval", "py-mutable-default"}
    by_name = {o["name"]: o for o in first["outline"]}
    f3 = by_name["f3"]
    assert first["suggested_range"] == [f3["start"], f3["end"]] and f3["finding_count"] == 1

    res = _full_review(client, h, language="python", code=code,
                       self_notes=[{"line": f3["end"], "note": "eval이 위험해요"}])
    assert sent["rules"] == ["py-eval"]  # AI에는 범위 안 지적만
    tailored = {f["rule_id"]: f["tailored"] for f in res["findings"]}
    assert tailored["py-eval"] and tailored["py-mutable-default"] == ""  # 범위 밖은 규칙 설명만
    assert all(f3["start"] <= o["span"][0] <= f3["end"] for o in res["ai_opinions"]) and res["ai_opinions"]
    # 짚어 보기 판정은 2단계에서 기록되고, 놓친 것은 범위 안 지적만 셈
    assert res["self_review"][0]["status"] == "matched" and res["missed"] == []
    mistakes = {m["rule_id"]: m for m in _post(client, h, action="report").json()["result"]["code_mistakes"]}
    assert mistakes["py-eval"]["self_found_rate"] == 100


def test_ai_opinions_outside_range_are_dropped():
    lines = ["a = 1", "b = 2", "c = 3"]
    op = lambda n: AIOpinion(category="readability", severity="note", line_start=n, line_end=n,  # noqa: E731
                             snippet=lines[n - 1], title="t", impact="i", direction="d", example="")
    kept = code_review.verify_opinions([op(1), op(2), op(3)], lines, [], 5, rng=(2, 3))
    assert [k.span for k in kept] == [(2, 2), (3, 3)]


# ---------- AI 의견 칸 보장 (설계서 §18) ----------
FIVE_RULES_CODE = (
    "import requests\n"
    'OPENAI_KEY = "sk-proj-abcdefghijklmnop"\n'
    "def find(cur, name, cache={}):\n"
    "    cur.execute(\"SELECT * FROM users WHERE name = '\" + name + \"'\")\n"
    "    try:\n"
    "        return requests.get(name)\n"
    "    except:\n"
    "        pass\n"
)


def test_opinion_limit_keeps_room_for_ai_even_when_findings_fill_the_list():
    assert [code_review.opinion_limit(n) for n in (0, 2, 3, 4, 5, 9)] == [3, 3, 2, 2, 2, 2]


def test_many_findings_do_not_drop_ai_opinions(client, monkeypatch):
    # 실제 측정에서 확정 지적이 5종이면 AI가 만든 의견을 모두 버렸습니다 (칸 0개). 이제 최소 2개는 싣습니다.
    sent = {}
    real_messages = review_prompt.review_messages

    def spy(*args, **kwargs):
        sent["max_opinions"] = args[4]
        return real_messages(*args, **kwargs)

    monkeypatch.setattr(review_prompt, "review_messages", spy)
    res = _full_review(client, _headers(client), language="python", code=FIVE_RULES_CODE)
    assert len(res["findings"]) == 5
    assert sent["max_opinions"] == code_review.MIN_OPINIONS
    assert res["ai_available"] and len(res["ai_opinions"]) == 1  # Mock은 1번째 줄에 의견 하나


# ---------- 설계서 §22: 끊김·새로고침 복구(resume)와 기다리는 동안 용어 ----------
def _resume(client, h, sid):
    return _post(client, h, action="resume", session_id=sid)


def test_resume_follows_every_state_of_a_session(client):
    h = _headers(client, "resume_user")
    st = _post(client, h, action="start", track="ai", count=3).json()["result"]
    sid = st["session_id"]

    # 답하기 전: 같은 문항·같은 문장
    r = _resume(client, h, sid).json()["result"]
    assert r["state"] == "question" and r["index"] == 0 and r["card"] is None
    assert r["question"]["id"] == st["question"]["id"] and r["question"]["text"] == st["question"]["text"]
    assert r["answers_left_today"] == st["answers_left_today"]

    # 채점 뒤(연결이 끊겨 화면은 못 받았다고 가정): resume이 같은 점수 카드를 돌려줌
    card = _post(client, h, action="answer", session_id=sid, index=0, text=WEAK_ANSWER).json()["result"]
    r = _resume(client, h, sid).json()["result"]
    assert r["state"] == "card" and r["card"]["action"] == "answer"
    for key in ("score", "grade", "points", "feedback", "followup", "model_answer"):
        assert r["card"][key] == card[key]
    assert r["answers_left_today"] == card["answers_left_today"]  # 조회만: 하루 답변 수가 줄지 않음

    # 꼬리질문 건너뜀 뒤
    skipped = _post(client, h, action="skip", session_id=sid, index=0).json()["result"]
    r = _resume(client, h, sid).json()["result"]
    assert r["card"]["action"] == "skip" and r["card"]["followup_skipped"] is True
    assert r["card"]["model_answer"] == skipped["model_answer"]

    # 다음 문항으로 넘어간 뒤: 새 문항, 답 없음
    nxt = _post(client, h, action="next", session_id=sid).json()["result"]
    r = _resume(client, h, sid).json()["result"]
    assert r["state"] == "question" and r["index"] == 1 and r["question"]["id"] == nxt["question"]["id"]

    # 끝까지 풀고 나면 요약
    for i in (1, 2):
        _post(client, h, action="answer", session_id=sid, index=i, text=WEAK_ANSWER)
        _post(client, h, action="skip", session_id=sid, index=i)
        done = _post(client, h, action="next", session_id=sid).json()["result"]
    r = _resume(client, h, sid).json()["result"]
    assert r["state"] == "finished" and r["summary"] == done["summary"]


def test_resume_after_followup_and_other_users_session(client):
    h = _headers(client, "resume_owner")
    sid = _post(client, h, action="start", track="ai", count=3).json()["result"]["session_id"]
    card = _post(client, h, action="answer", session_id=sid, index=0, text=WEAK_ANSWER).json()["result"]
    point = bank.get(card["question"]["id"]).point(card["followup"]["point_id"])
    fu = _post(client, h, action="followup", session_id=sid, index=0, text=_sentence(point) + " 추가 설명입니다.")
    r = _resume(client, h, sid).json()["result"]
    assert r["card"]["action"] == "followup" and r["card"]["followup_answered"] is True
    assert r["card"]["score"] == fu.json()["result"]["score"]
    # 남의 세션·없는 세션은 404 (세션 id를 알아도 다른 사람 기록을 볼 수 없음)
    assert _resume(client, _headers(client, "resume_other"), sid).status_code == 404
    assert _resume(client, h, "0" * 32).status_code == 404


def test_resume_returns_my_saved_answer_text(client):
    # 설계서 §23-4: 이어 하기 카드에서도 '내 답변 보기'가 채워지게, 이미 저장된 내 답 원문을 돌려줍니다.
    h = _headers(client, "resume_text_user")
    sid = _post(client, h, action="start", track="ai", count=3).json()["result"]["session_id"]
    r = _resume(client, h, sid).json()["result"]
    assert r["answer_text"] is None and r["followup_answer_text"] is None  # 답하기 전

    card = _post(client, h, action="answer", session_id=sid, index=0, text=WEAK_ANSWER).json()["result"]
    r = _resume(client, h, sid).json()["result"]
    assert r["answer_text"].strip() == WEAK_ANSWER.strip()
    assert r["followup_answer_text"] is None  # 꼬리질문은 아직

    point = bank.get(card["question"]["id"]).point(card["followup"]["point_id"])
    followup_text = _sentence(point) + " 추가 설명입니다."
    _post(client, h, action="followup", session_id=sid, index=0, text=followup_text)
    r = _resume(client, h, sid).json()["result"]
    assert r["followup_answer_text"].strip() == followup_text.strip()

    # 건너뛴 꼬리질문은 빈 문자열로 저장되지만, 화면에는 '답 없음'으로 돌려줍니다.
    _post(client, h, action="next", session_id=sid)
    _post(client, h, action="answer", session_id=sid, index=1, text=WEAK_ANSWER)
    _post(client, h, action="skip", session_id=sid, index=1)
    r = _resume(client, h, sid).json()["result"]
    assert r["card"]["action"] == "skip" and r["followup_answer_text"] is None


def test_start_and_resume_carry_the_same_study_terms(client):
    h = _headers(client, "study_terms_user")
    st = _post(client, h, action="start", track="backend", count=3).json()["result"]
    assert len(st["study_terms"]) <= scoring.STUDY_TERMS_LIMIT  # 개수는 이번 연습 문항에 따라 달라짐
    assert all(t["word"] and t["short"] and t["topic"] for t in st["study_terms"])
    assert _resume(client, h, st["session_id"]).json()["result"]["study_terms"] == st["study_terms"]


def test_study_terms_never_leak_into_this_session():
    # 설계서 §22-5: 기다리는 동안 꼬리질문·다음 문항이 남아 있으니, 이번 연습 어느 문항 기준으로도
    # 숨김 대상이거나 채점 단어를 흘리는 용어가 나오면 안 됩니다. 트랙마다 여러 조합으로 확인합니다.
    for track in bank.TRACK_LABELS:
        questions = bank.by_track(track)
        for seed in range(8):
            session = scoring.order_questions(questions, {}, set(), seed=seed, count=5)
            session_qs = [bank.get(i) for i in session]
            picked = scoring.study_terms(questions, session_qs, {})
            for term, source in picked:
                assert source.id not in session  # 이번 연습 밖 문항에서만
                assert not scoring.term_hidden_before_answer(source, term)
                for sq in session_qs:
                    assert not scoring.term_hidden_before_answer(sq, term), (track, sq.id, term.id)
                    assert not scoring.term_leaks(sq, term, sq.text), (track, sq.id, term.id)
            assert len({t.id for t, _ in picked}) == len(picked)  # 같은 용어는 한 번만


def test_study_terms_prefer_often_missed_questions_and_are_deterministic():
    questions = bank.by_track("backend")
    session_qs = questions[:3]
    plain = scoring.study_terms(questions, session_qs, {})
    assert plain == scoring.study_terms(questions, session_qs, {})  # 같은 입력이면 같은 결과
    # 바깥 문항 중 용어가 있는 뒤쪽 문항을 '자주 빠뜨림'으로 두면 그 문항의 용어가 맨 앞에 옴
    target = next(src for _, src in reversed(plain))
    weighted = scoring.study_terms(questions, session_qs, {target.id: 3})
    assert weighted[0][1].id == target.id
    # 후보 문항이 없으면 빈 목록 (트랙 문항이 모두 이번 연습에 들어간 경우)
    assert scoring.study_terms(questions, questions, {}) == []


# ---------- 다시 풀기와 지난번 비교 (설계서 §24) ----------
def _question_with_points(n: int) -> bank.Question:
    return next(q for q in bank.QUESTIONS if len(q.points) >= n)


def test_compare_points_treats_partial_as_not_covered():
    q = _question_with_points(3)
    a, b, c = (p.id for p in q.points[:3])
    prev = _results(q.id, {a: "covered", b: "partial"})  # c는 missing
    now = _results(q.id, {a: "partial", b: "covered"})
    out = scoring.compare_points(prev, now)
    assert [r["id"] for r in out["gained"]] == [b]  # 부분 → 다룸
    assert [r["id"] for r in out["lost"]] == [a]  # 다룸 → 부분도 놓친 것
    assert c in [r["id"] for r in out["still"]]
    assert all(set(r) == {"id", "label", "prev", "now", "edge"} for group in out.values() for r in group)


def test_compare_points_marks_edge_changes_and_puts_sure_changes_first():
    # 설계서 §26: '부분'이 낀 변화는 경계 변화(edge), 안 다룸 ↔ 다룸은 확실한 변화. 묶음 안에서는 확실한 변화가 먼저.
    q = _question_with_points(4)
    a, b, c, d = (p.id for p in q.points[:4])
    prev = _results(q.id, {a: "partial", c: "covered", d: "covered"})  # b는 missing
    now = _results(q.id, {a: "covered", b: "covered", c: "partial"})  # d는 missing
    out = scoring.compare_points(prev, now)
    assert [(r["id"], r["prev"], r["now"], r["edge"]) for r in out["gained"]] == [
        (b, "missing", "covered", False),  # 확실한 변화가 채점표 순서보다 앞
        (a, "partial", "covered", True),
    ]
    assert [(r["id"], r["edge"]) for r in out["lost"]] == [(d, False), (c, True)]
    # 두 번 다 같은 판정이면 경계 변화가 아님
    same = scoring.compare_points(prev, prev)
    assert not any(r["edge"] for group in same.values() for r in group)


def test_weak_points_mark_fixed_by_latest_answer_and_keep_counts():
    q = _question_with_points(3)
    a = q.points[0].id
    history = [(q.id, _results(q.id, {})), (q.id, _results(q.id, {a: "covered"}))]
    rows = scoring.weak_points(history, {q.id: q.topic})
    fixed = [r for r in rows if r["fixed"]]
    assert [r["point_id"] for r in fixed] == [a]
    assert fixed[0]["missed"] == 1  # 기록은 줄이지 않음
    assert rows[-1]["point_id"] == a  # 고친 것은 뒤로
    # 마지막 답에서 다시 놓치면 고침 표시가 사라짐
    again = scoring.weak_points(history + [(q.id, _results(q.id, {}))], {q.id: q.topic})
    assert not any(r["fixed"] for r in again)


def test_retry_flow_compares_with_previous_answer(client):
    h = _headers(client, "retry_user")
    st = _post(client, h, action="start", track="backend", count=3).json()["result"]
    sid, qid, shown = st["session_id"], st["question"]["id"], st["question"]["text"]
    first = _post(client, h, action="answer", session_id=sid, index=0, text=WEAK_ANSWER).json()["result"]
    assert first["compare"] is None  # 일반 연습 카드에는 비교가 없음

    # 다시 풀기: 1문항, 지난번 문장 그대로, 머리에 지난번 점수 (답 원문은 아직 주지 않음)
    r = _post(client, h, action="start", question_id=qid)
    assert r.status_code == 200
    retry = r.json()["result"]
    assert retry["total"] == 1 and retry["track"] == "backend"
    assert retry["question"]["id"] == qid and retry["question"]["text"] == shown
    assert retry["retry_of"]["prev_score"] == first["score"]
    assert "prev_answer_text" not in retry["retry_of"]

    q = bank.get(qid)
    covered = [p.id for p in q.points[:2]]
    rid = retry["session_id"]
    card = _post(client, h, action="answer", session_id=rid, index=0, text=_answer_covering(qid, covered)).json()["result"]
    cmp = card["compare"]
    assert cmp["prev_score"] == first["score"] and cmp["prev_grade"] == first["grade"]
    assert cmp["prev_answer_text"].strip() == WEAK_ANSWER.strip()
    assert [p["id"] for p in cmp["gained"]] == covered
    assert cmp["lost"] == []
    assert {p["id"] for p in cmp["still"]} == {p.id for p in q.points[2:]}

    # 꼬리질문으로 포인트를 채우면 비교도 최종 판정으로 다시 계산
    target = card["followup"]["point_id"]
    after = _post(client, h, action="followup", session_id=rid, index=0,
                  text=_sentence(q.point(target)) + " 추가 설명입니다.").json()["result"]
    assert target in [p["id"] for p in after["compare"]["gained"]]
    assert target not in [p["id"] for p in after["compare"]["still"]]

    # 이어 하기에서도 같은 비교와 지난번 점수
    resumed = _resume(client, h, rid).json()["result"]
    assert resumed["card"]["compare"] == after["compare"]
    assert resumed["retry_of"]["prev_score"] == first["score"]

    done = _post(client, h, action="next", session_id=rid).json()["result"]
    assert done["done"] and len(done["summary"]["items"]) == 1

    report = _post(client, h, action="report").json()["result"]
    assert [s["retry"] for s in report["recent"]] == [True, False]  # 최근 것이 먼저
    weak = [w for w in report["weak_points"] if w["question_id"] == qid]
    gained_now = {p["id"] for p in after["compare"]["gained"]}
    assert all(w["fixed"] == (w["point_id"] in gained_now) for w in weak)
    flags = [w["fixed"] for w in report["weak_points"]]
    assert flags == sorted(flags)  # 고치지 못한 것 먼저


def test_retry_needs_my_own_previous_answer(client):
    other = _headers(client, "retry_other")
    st = _post(client, other, action="start", track="ai", count=3).json()["result"]
    qid = st["question"]["id"]
    _post(client, other, action="answer", session_id=st["session_id"], index=0, text=WEAK_ANSWER)

    h = _headers(client, "retry_me")
    r = _post(client, h, action="start", question_id=qid)  # 남이 답한 질문이라도 나는 처음
    assert r.status_code == 409 and "풀어 본 적" in r.json()["detail"]
    assert _post(client, h, action="start", question_id="no-such-question").status_code == 422
    assert _post(client, h, action="start").status_code == 422  # 트랙도 질문도 없음
    assert _post(client, other, action="start", question_id=qid).status_code == 200


def test_retry_compares_with_the_answer_just_before(client):
    # 두 번 다시 풀면, 두 번째는 첫 번째 다시 풀기와 비교합니다 (가장 높은 점수가 아니라 바로 전 답, §24-8 2번).
    h = _headers(client, "retry_twice")
    st = _post(client, h, action="start", track="frontend", count=3).json()["result"]
    qid = st["question"]["id"]
    q = bank.get(qid)
    c0 = _post(client, h, action="answer", session_id=st["session_id"], index=0,
               text=_answer_covering(qid, [q.points[0].id])).json()["result"]
    r1 = _post(client, h, action="start", question_id=qid).json()["result"]
    c1 = _post(client, h, action="answer", session_id=r1["session_id"], index=0,
               text=_answer_covering(qid, [p.id for p in q.points[:2]])).json()["result"]
    r2 = _post(client, h, action="start", question_id=qid).json()["result"]
    assert r2["retry_of"]["prev_score"] == c1["score"]
    c2 = _post(client, h, action="answer", session_id=r2["session_id"], index=0, text=WEAK_ANSWER).json()["result"]
    assert c2["compare"]["prev_score"] == c1["score"]
    assert {p["id"] for p in c2["compare"]["lost"]} == {p.id for p in q.points[:2]}
    # 먼저 끝난 다시 풀기의 카드는 여전히 그 전 답과 비교
    assert _resume(client, h, r1["session_id"]).json()["result"]["card"]["compare"]["prev_score"] == c0["score"]


# ---------- 채점 일관성 측정 도구 (설계서 §25) ----------
from app.ai_modules.interview_coach import consistency  # noqa: E402
from app.ai_modules.interview_coach._compat import JsonChat  # noqa: E402
from app.ai_modules.interview_coach.consistency_samples import SAMPLES  # noqa: E402


def test_consistency_samples_are_well_formed():
    assert len(SAMPLES) == 18 and len({s.id for s in SAMPLES}) == 18
    tracks = {bank.get(s.question_id).track for s in SAMPLES}
    assert tracks == set(bank.TRACK_LABELS)
    for s in SAMPLES:
        q = bank.get(s.question_id)
        assert set(s.expected) == {p.id for p in q.points}, s.id
        assert set(s.borderline) <= set(s.expected), s.id
        assert 20 <= len(s.text) <= 2000, s.id
    for qid in {s.question_id for s in SAMPLES}:
        assert sorted(s.level for s in SAMPLES if s.question_id == qid) == ["good", "ok", "weak"]


def test_new_question_samples_cover_every_added_question():
    # 설계서 §28-5: 새 질문마다 좋은 답·약한 답 하나씩, 기대 판정은 그 질문의 포인트와 정확히 맞아야 합니다.
    from app.ai_modules.interview_coach.consistency_samples import NEW_QUESTION_SAMPLES

    added = {"ai-embedding", "ai-streaming", "ai-agent", "ai-guardrail", "be-secret", "be-error-logging", "be-race",
             "be-pagination", "fe-a11y", "fe-global-state", "fe-form", "fe-typescript"}
    assert {s.question_id for s in NEW_QUESTION_SAMPLES} == added
    assert len({s.id for s in NEW_QUESTION_SAMPLES}) == len(NEW_QUESTION_SAMPLES) == 24
    for s in NEW_QUESTION_SAMPLES:
        assert set(s.expected) == {p.id for p in bank.get(s.question_id).points}, s.id
        assert set(s.borderline) <= set(s.expected) and 20 <= len(s.text) <= 2000, s.id
    assert consistency.pick_samples(["frontend"], set_name="new")[0].question_id.startswith("fe-")


def _run(sample, score, grade, statuses, downgraded=()):
    return consistency.RunResult(sample_id=sample.id, ok=True, seconds=1.0, score=score, grade=grade,
                                 statuses=statuses, downgraded=list(downgraded))


def test_consistency_metrics_from_handmade_runs():
    s = next(x for x in SAMPLES if x.id == "be-transaction:ok")  # atomic이 애매 표시
    base = dict(s.expected)
    flipped = {**base, "isolation": "missing"}  # 기대는 covered
    runs = [
        _run(s, 60, "보통", base),
        _run(s, 60, "보통", base),
        _run(s, 45, "보완 필요", flipped, downgraded=["isolation"]),
        _run(s, 60, "보통", {**base, "atomic": "missing"}),
        consistency.RunResult(sample_id=s.id, ok=False, seconds=3.0, error="RuntimeError"),
    ]
    row = consistency.summarize_sample(s, runs)
    assert row["ok"] == 4 and row["runs"] == 5
    assert row["grade"] == "보통" and row["grade_agree"] == 0.75
    assert (row["score_min"], row["score_max"], row["score_range"]) == (45, 60, 15)
    assert row["points"]["isolation"]["agree"] == 0.75 and row["points"]["isolation"]["correct"] is True
    assert row["points"]["atomic"]["correct"] is None  # 애매 표시는 정확도에서 뺌
    assert row["accuracy"] == 1.0  # 최다 판정은 모두 기대와 같음
    assert row["point_agree"] == (0.75 + 1 + 1 + 0.75) / 4
    assert row["downgraded_rate"] == 1 / 16

    summary = consistency.summarize([s], runs)
    assert summary["calls"] == 5 and summary["failed"] == 1
    assert summary["overall"]["all_runs_same_grade"] == 0
    assert {u["point_id"] for u in summary["unstable_points"]} == {"isolation", "atomic"}
    assert summary["wrong_points"] == []
    assert "등급일치" in consistency.format_report(summary, "test-model", 5)


def test_consistency_wrong_judgment_is_reported():
    s = next(x for x in SAMPLES if x.id == "fe-cors:weak")
    wrong = {**s.expected, "same_origin": "covered"}
    summary = consistency.summarize([s], [_run(s, 40, "보완 필요", wrong)] * 3)
    assert summary["wrong_points"] == [{"sample_id": s.id, "point_id": "same_origin", "mode": "covered", "expected": "missing"}]
    assert summary["overall"]["accuracy"] == 0.75


def test_consistency_mock_run_is_fully_consistent(tmp_path):
    # Mock 판정은 결정적이라 같은 답이면 회차마다 판정이 같아야 합니다 (도구가 끝까지 도는지도 확인).
    chat = JsonChat(None, SimpleNamespace(OPENAI_MOCK_MODE=True, OPENAI_JSON_STRATEGY="prompt"))
    samples = consistency.pick_samples(["backend"], limit=3)
    assert [bank.get(s.question_id).track for s in samples] == ["backend"] * 3
    results = asyncio.run(consistency.measure(chat, samples, runs=2, delay=0, log=lambda _m: None))
    summary = consistency.summarize(samples, results)
    assert summary["calls"] == 6 and summary["failed"] == 0
    assert summary["overall"]["grade_agree"] == 1.0 and summary["overall"]["point_agree"] == 1.0
    assert summary["unstable_points"] == []

    out = tmp_path / "report.local.md"
    assert consistency.main(["--runs", "1", "--tracks", "ai", "--limit", "2", "--out", str(out)]) == 0
    text = out.read_text(encoding="utf-8")
    assert "모델 mock" in text and '"results"' in text


# ---------- 코드 점검 약점 → 면접 연습 출제 (설계서 §27) ----------
from app.ai_modules.interview_coach import handler as coach_handler  # noqa: E402


def test_review_linked_questions_weigh_like_one_miss():
    qs = bank.by_track("backend")
    first = scoring.order_questions(qs, {}, set(), seed=7, count=3, linked={"be-validation"})
    assert first[0] == "be-validation"
    # 두 번 놓친 질문은 연결된 질문보다 앞 (연결 무게는 +1)
    both = scoring.order_questions(qs, {"be-cache": 2}, set(), seed=7, count=3, linked={"be-validation"})
    assert both[:2] == ["be-cache", "be-validation"]
    # 연결이 없으면 예전과 같은 순서
    assert scoring.order_questions(qs, {}, set(), seed=7, count=5) == scoring.order_questions(
        qs, {}, set(), seed=7, count=5, linked=())


def test_review_link_labels_never_leak_rubric_words():
    # 연결표 전체: 꼬리표가 보이는 모든 질문 문장(원래 질문, 상황 질문)에서 채점 단어를 흘리지 않아야 합니다.
    checked = 0
    for rule in review_rules.RULES:
        target = review_rules.AI_CATEGORIES[rule.category][1]
        if not target:
            continue
        q = bank.get(target[0])
        for shown in (q.text, *q.scenarios):
            label = scoring.review_link_text(q, rule.title, shown)
            assert label.startswith(scoring.REVIEW_LINK_PREFIX)
            assert not scoring.text_leaks(q, label, shown), (rule.id, label)
            checked += 1
    assert checked > 0


def _js_review(client, h, code="el.innerHTML = text;\n"):
    return _full_review(client, h, language="javascript", code=code)


def test_unfixed_review_finding_puts_linked_question_first(client):
    h, other = _headers(client), _headers(client, "coach_link_other")
    rid = _js_review(client, h)["review_id"]
    q = _post(client, h, action="start", track="frontend", count=3).json()["result"]["question"]
    assert q["id"] == "fe-xss"
    assert q["review_link"] == f"{scoring.REVIEW_LINK_PREFIX} · HTML 문자열을 화면에 그대로 넣고 있어요"
    # 다른 사용자의 지적은 영향 없음
    others = _post(client, other, action="start", track="frontend", count=5).json()["result"]["question"]
    assert others["review_link"] is None
    # 다른 트랙에는 그 질문이 없으니 꼬리표도 없음
    assert _post(client, h, action="start", track="backend", count=3).json()["result"]["question"]["review_link"] is None
    # '다시 확인'으로 고친 게 확인되면 더는 끌어오지 않음
    _post(client, h, action="recheck", review_id=rid, code="el.textContent = text;\n")
    assert _post(client, h, action="start", track="frontend", count=3).json()["result"]["question"]["review_link"] is None


def test_old_review_findings_are_not_linked(client, monkeypatch):
    h = _headers(client)
    _js_review(client, h)
    later = datetime.now(timezone.utc) + timedelta(days=coach_handler.REVIEW_LINK_DAYS + 1)
    monkeypatch.setattr(code_review, "now_utc", lambda: later)
    q = _post(client, h, action="start", track="frontend", count=5).json()["result"]["question"]
    assert q["review_link"] is None


def test_review_link_follows_next_and_resume(client):
    h = _headers(client)
    # 두 질문을 잇는 지적: innerHTML → fe-xss, 의존성 배열 없음 → fe-effect
    _js_review(client, h, code="el.innerHTML = text;\nuseEffect(() => { load() });\n")
    st = _post(client, h, action="start", track="frontend", count=3).json()["result"]
    assert {st["question"]["id"]} <= {"fe-xss", "fe-effect"}
    _post(client, h, action="answer", session_id=st["session_id"], index=0, text=WEAK_ANSWER)
    nxt = _post(client, h, action="next", session_id=st["session_id"]).json()["result"]
    assert nxt["question"]["id"] in {"fe-xss", "fe-effect"} and nxt["question"]["review_link"]
    resumed = _post(client, h, action="resume", session_id=st["session_id"]).json()["result"]
    assert resumed["state"] == "question" and resumed["question"]["review_link"] == nxt["question"]["review_link"]


# ---------- 배포 DB(PostgreSQL) ----------


@pytest.mark.parametrize("scheme", ["postgres", "postgresql", "postgresql+psycopg"])
def test_db_url_uses_portal_postgres(monkeypatch, scheme):
    monkeypatch.delenv("INTERVIEW_COACH_DATABASE_URL", raising=False)
    # 배포 서버에 SERVICE_DB_DIR이 있어도 사라질 수 있는 파일보다 외부 DB를 먼저 씁니다.
    monkeypatch.setenv("SERVICE_DB_DIR", "D:/x/service_dbs")
    url = coach_db.resolve_db_url(f"{scheme}://u:p@db.test/portal?sslmode=require")
    assert url == "postgresql+psycopg://u:p@db.test/portal?sslmode=require"


def test_db_url_explicit_wins_and_is_normalized(monkeypatch):
    monkeypatch.setenv("INTERVIEW_COACH_DATABASE_URL", "postgres://u:p@db.test/own")
    assert coach_db.resolve_db_url("postgresql://u:p@db.test/portal") == "postgresql+psycopg://u:p@db.test/own"


def test_shown_date_is_korean_day_for_any_db_timezone():
    # 같은 순간을 DB가 어떤 시간대로 돌려줘도 같은 한국 날짜여야 합니다. (UTC 23일 16시 = 한국 24일 01시)
    moment = datetime(2026, 12, 23, 16, 0, tzinfo=timezone.utc)
    shown = {coach_db.kst_date(dt) for dt in
             (moment, moment.astimezone(timezone(timedelta(hours=-5))), moment.replace(tzinfo=None))}
    assert shown == {"2026-12-24"}
