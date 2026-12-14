"""판단 습관 리포트(report)와 실전 체크의 개인 경고 (§18, 원칙 5).

설계 판단
- 약점 판정·문구는 rules.py(코드)가 합니다. AI는 부르지 않습니다 (같은 기록이면 늘 같은 리포트).
- 본인 기록만 읽습니다 (모든 조회에 user_id 조건). 다른 이용자와 비교하지 않습니다.
- 서비스 전용 테이블만 읽습니다. 포털 코어 기록(클릭·연결 시간)은 쓰지 않습니다.
"""

import json
from collections import Counter

from . import quiz, rules
from ._compat import ServiceContext
from .models import StockCheckQuizAnswer, StockCheckQuizCase, StockCheckResult, StockCheckSimHabit, StockCheckSimPlay
from .schema import (
    ChoiceMix,
    PersonalWarning,
    ReportCounts,
    ReportHabit,
    ReportKindRow,
    ReportResponse,
    ReportSignal,
    StockCheckResponse,
    Weakness,
)

# 습관은 바뀌므로 최근 기록만 봅니다 (오래된 실수가 계속 따라다니지 않게)
RECENT_QUIZ = 50
RECENT_SIM = 20
RECENT_CHECK = 30
CHOICES = ("up", "flat", "down")
REPORT_DISCLAIMER = (
    "내 훈련·체크 기록으로 만든 참고 자료입니다. 점수나 투자 실력 평가가 아니며, 현재 종목에 대한 매수·매도 추천이 아닙니다."
)


# ---------------- 기록 모으기 ----------------
def quiz_rows(ctx: ServiceContext) -> list[dict]:
    """최근 결과 예상 답 + 그 사례의 공시 종류·정답·공시 전 과열 신호."""
    rows = (
        ctx.db.query(StockCheckQuizAnswer, StockCheckQuizCase)
        .join(StockCheckQuizCase, StockCheckQuizAnswer.case_id == StockCheckQuizCase.id)
        .filter(StockCheckQuizAnswer.user_id == ctx.user.id)
        .order_by(StockCheckQuizAnswer.created_at.desc(), StockCheckQuizAnswer.id.desc())
        .limit(RECENT_QUIZ)
        .all()
    )
    out = []
    for answer, case in rows:
        data = json.loads(case.reveal_json)
        out.append({
            "kind": data.get("kind_label", ""),
            "choice": answer.choice,
            "answer": case.correct_choice,
            # 기술적 신호 기능 전에 만든 사례는 값이 없어 None → 과열 판정에서만 뺌 (리포트 때문에 시세를 다시 부르지 않음)
            "overheat": rules.had_overheat(data.get("technical")),
            "correct": answer.is_correct,
        })
    return out


def _finished_plays(ctx: ServiceContext) -> list[StockCheckSimPlay]:
    return (
        ctx.db.query(StockCheckSimPlay)
        .filter(StockCheckSimPlay.user_id == ctx.user.id, StockCheckSimPlay.finished_at.isnot(None))
        .order_by(StockCheckSimPlay.finished_at.desc())
        .limit(RECENT_SIM)
        .all()
    )


def _stored_habits(ctx: ServiceContext, plays: list[StockCheckSimPlay]) -> dict[str, set[str]]:
    rows = ctx.db.query(StockCheckSimHabit).filter(StockCheckSimHabit.play_id.in_([p.id for p in plays])).all()
    return {r.play_id: {c for c in r.codes.split(",") if c} for r in rows}


async def sim_codes(ctx: ServiceContext, backfill: bool) -> list[set[str]]:
    """끝난 판마다 습관 코드. backfill이면 이 기능 전에 끝난 판을 한 번만 다시 계산해 저장합니다.

    모의 투자 판은 시작할 때 사례 시세를 저장하므로(quiz.case_window), 다시 계산에 외부 호출이 필요 없습니다.
    실전 체크 중에는 backfill하지 않습니다 (체크 응답을 느리게 만들지 않으려고).
    """
    plays = _finished_plays(ctx)
    stored = _stored_habits(ctx, plays)
    if backfill:
        from . import sim  # 모의 투자 모듈이 필요할 때만 불러옴

        for play in plays:
            if play.id in stored:
                continue
            case = ctx.db.get(StockCheckQuizCase, play.case_id)
            found = await quiz.case_window(ctx, case) if case else None
            if found is None:
                continue  # 시세가 없으면 건너뜀 (집계에서 빠질 뿐 오류는 아님)
            habits = sim.habits_for(json.loads(play.orders_json), *found)
            sim.save_habits(ctx, play, habits)
            stored[play.id] = {h["code"] for h in habits}
    return [stored[p.id] for p in plays if p.id in stored]


def _check_signal_codes(ctx: ServiceContext) -> list[list[str]]:
    rows = (
        ctx.db.query(StockCheckResult.result_json)
        .filter(StockCheckResult.user_id == ctx.user.id)
        .order_by(StockCheckResult.created_at.desc())
        .limit(RECENT_CHECK)
        .all()
    )
    return [[s["code"] for s in json.loads(r[0]).get("risk_signals", [])] for r in rows]


# ---------------- report ----------------
def _mix(counter: Counter, total: int) -> ChoiceMix:
    return ChoiceMix(**{c: round(counter.get(c, 0) / total * 100, 1) for c in CHOICES})


async def build_report(ctx: ServiceContext) -> ReportResponse:
    quizzes = quiz_rows(ctx)
    sims = await sim_codes(ctx, backfill=True)
    checks = _check_signal_codes(ctx)

    mine = Counter(r["choice"] for r in quizzes)
    actual = Counter(r["answer"] for r in quizzes)

    kinds: dict[str, dict] = {}
    for r in quizzes:
        k = kinds.setdefault(r["kind"], {"solved": 0, "chose_up": 0, "actual_up": 0, "correct": 0})
        k["solved"] += 1
        k["chose_up"] += r["choice"] == "up"
        k["actual_up"] += r["answer"] == "up"
        k["correct"] += bool(r["correct"])

    weaknesses = rules.find_weaknesses(quizzes, sims)
    habit_counts = Counter(code for codes in sims for code in codes)
    signal_counts = Counter(code for codes in checks for code in set(codes))  # 한 체크 안 중복은 1번으로

    return ReportResponse(
        counts=ReportCounts(quiz=len(quizzes), sim=len(sims), check=len(checks)),
        choice_mine=_mix(mine, len(quizzes)) if quizzes else None,
        choice_actual=_mix(actual, len(quizzes)) if quizzes else None,
        tilt=rules.choice_tilt(dict(mine), dict(actual)),
        kinds=[ReportKindRow(kind_label=name, **v) for name, v in sorted(kinds.items(), key=lambda x: -x[1]["solved"])],
        weaknesses=[
            Weakness(
                code=w["code"], title=w["title"], evidence=w["evidence"],
                warning_example=rules.PERSONAL_WARNING_TEXT.get(w["code"], "").format(short=w["short"]),
            )
            for w in weaknesses
        ],
        sim_habits=[
            ReportHabit(code=code, label=name, plays=habit_counts[code])
            for code, name in rules.SIM_HABIT_NAMES.items()
            if habit_counts[code]
        ],
        top_signals=[
            ReportSignal(code=code, label=rules.SIGNAL_NAMES.get(code, code), count=n)
            for code, n in signal_counts.most_common(3)
        ],
        enough=len(quizzes) >= rules.REPORT_MIN_QUIZ or len(sims) >= rules.REPORT_MIN_SIM,
        disclaimer=REPORT_DISCLAIMER,
    )


# ---------------- check 뒤 개인 경고 ----------------
async def attach_personal_warnings(ctx: ServiceContext, response: StockCheckResponse) -> StockCheckResponse:
    """체크 결과에 이 이용자의 개인 경고를 붙입니다. 결과 캐시는 이용자 구분 없이 같은 글이면 다시 쓰므로,
    저장된 결과에는 넣지 않고 응답 직전에 이용자마다 따로 계산합니다."""
    weaknesses = rules.find_weaknesses(quiz_rows(ctx), await sim_codes(ctx, backfill=False))
    if not weaknesses:
        return response
    signal_codes = {s.code for s in response.risk_signals}
    warnings = rules.personal_warnings(weaknesses, signal_codes, response.claims)
    response.personal_warnings = [PersonalWarning(**w) for w in warnings]
    return response
