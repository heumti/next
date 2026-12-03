"""판단 훈련 (4차, 설계서 §11): quiz_next(문제 받기) / quiz_answer(답하고 정답 공개).

흐름
- quiz_next: 그 사람이 아직 안 푼 저장된 사례 → 없으면 DART 공시로 새 사례를 만들어 저장 → 가린 문제만 응답
- quiz_answer: 답 저장(한 문제 한 번) → 정답·경로·당시 사실은 저장된 값 그대로, 모범답안만 AI가 설명

원칙: 정답과 '당시 보이던 사실'은 코드(rules.py)가 정하고, AI는 설명만 씁니다 (원칙 1).
답하기 전 응답에는 question_json만 쓰므로 종목명·날짜·이후 시세가 섞여 나갈 길이 없습니다 (원칙 4).
"""

import json
import logging
import secrets
from datetime import date, timedelta
from typing import Optional

from fastapi import HTTPException

from app.ai_modules.base import ServiceContext

from . import rules
from .charting import Mask, build_chart
from .mock import fake_model_answer
from .models import StockCheckQuizAnswer, StockCheckQuizCase
from .prompt import model_answer_messages
from .providers import DisclosureHit, Price, get_provider
from .schema import (
    ModelAnswer,
    QuizAnswerRequest,
    QuizAnswerResponse,
    QuizChoiceOption,
    QuizDisclosure,
    QuizFact,
    QuizNextResponse,
    QuizPath,
    QuizQuestion,
    QuizReveal,
    Stock,
)

logger = logging.getLogger(__name__)

QUIZ_DISCLAIMER = (
    "과거 사례로 판단을 연습하는 기능입니다. 현재 종목에 대한 매수·매도 추천이 아니며, "
    "정답은 그 뒤 실제 움직임을 기준으로 한 것입니다."
)
QUESTION = "이 주식을 이미 갖고 있다고 가정할 때, 공시를 본 다음 거래일에 어떻게 하시겠어요?"
CAUTION = "결과가 맞아도 근거가 약했다면 운일 수 있습니다. '당시 보이던 사실'로 판단 과정을 함께 돌아보세요."
CHOICES = [QuizChoiceOption(value=v, label=label) for v, label in rules.CHOICE_LABEL.items()]
MAX_TRIES = 5  # 한 번 요청에 시세까지 확인해 볼 후보 수 (외부 호출이 너무 늘지 않게)
FETCH_BEFORE = timedelta(days=400)  # 공시 전 260거래일을 채우는 달력 기간
FETCH_AFTER = timedelta(days=45)  # 공시 뒤 20거래일 + 여유
REVEAL_SHOW = {"day": 81, "week": 52, "month": 12}  # 공개 차트: D-60 ~ D+20 (주·월봉도 같은 기간)


def _day(yyyymmdd: str) -> date:
    return date(int(yyyymmdd[:4]), int(yyyymmdd[4:6]), int(yyyymmdd[6:]))


# ---------------- quiz_next ----------------
async def quiz_next(ctx: ServiceContext) -> QuizNextResponse:
    answered = ctx.db.query(StockCheckQuizAnswer.case_id).filter(StockCheckQuizAnswer.user_id == ctx.user.id)
    case = (
        ctx.db.query(StockCheckQuizCase)
        .filter(StockCheckQuizCase.id.not_in(answered))
        .order_by(StockCheckQuizCase.created_at)
        .first()
    )
    if case is None:
        case = await _create_case(ctx)
    if case is None:
        return QuizNextResponse(
            question=None,
            message="지금은 새 문제를 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
            disclaimer=QUIZ_DISCLAIMER,
        )
    return QuizNextResponse(question=QuizQuestion.model_validate_json(case.question_json), disclaimer=QUIZ_DISCLAIMER)


async def _create_case(ctx: ServiceContext) -> Optional[StockCheckQuizCase]:
    provider = get_provider(ctx.settings)
    used = {r for (r,) in ctx.db.query(StockCheckQuizCase.rcept_no)}
    tries = 0
    for _ in range(2):  # 후보 페이지에 쓸 만한 공시가 없으면 한 번 더 다른 구간을 봅니다
        try:
            hits = await provider.quiz_candidates()
        except Exception as exc:  # noqa: BLE001 - 외부 조회 실패는 '문제를 못 만듦'으로 처리
            logger.warning("stock-check: 훈련 후보 공시 조회 실패 (%s)", type(exc).__name__)
            return None
        for hit in hits:
            kind = rules.quiz_kind(hit.title)
            # 제목에 회사명이 있으면 가림이 깨지므로 버립니다 (설계서 11-5)
            if hit.rcept_no in used or kind is None or hit.corp_name in hit.title:
                continue
            tries += 1
            if tries > MAX_TRIES:
                return None
            event = _day(hit.date)
            try:
                prices = await provider.daily_prices(hit.stock_code, event - FETCH_BEFORE, event + FETCH_AFTER)
            except Exception as exc:  # noqa: BLE001
                logger.warning("stock-check: 훈련 시세 조회 실패 (%s)", type(exc).__name__)
                continue
            case = _build_case(hit, kind, prices)
            if case is not None:
                ctx.db.add(case)
                ctx.db.commit()
                return case
    return None


def _build_case(hit: DisclosureHit, kind: tuple[str, str], prices: list[Price]) -> Optional[StockCheckQuizCase]:
    """시세가 모자라거나(신규상장·거래정지·상장폐지) 거래가 없는 날이 있으면 None (그 사례는 버림)."""
    event = _day(hit.date)
    i0 = next((i for i, p in enumerate(prices) if p.day >= event), None)
    if i0 is None or (prices[i0].day - event).days > 7:  # 공시 뒤 일주일 넘게 거래가 없으면 거래정지로 봄
        return None
    if i0 < rules.QUIZ_BEFORE_DAYS or len(prices) < i0 + 1 + rules.QUIZ_HORIZON:
        return None
    window = prices[i0 - rules.QUIZ_BEFORE_DAYS : i0 + 1 + rules.QUIZ_HORIZON]
    if any(p.volume <= 0 for p in window):
        return None
    j0 = rules.QUIZ_BEFORE_DAYS  # window 안에서 D0의 위치
    before, d0, after = window[:j0], window[j0], window[j0 + 1 :]

    entry, exit_ = after[0].open, after[-1].close  # 판단은 D+1 시가에 실행, 결과는 D+20 종가
    if entry <= 0:
        return None
    return_pct = round((exit_ / entry - 1) * 100, 1)
    correct = rules.correct_choice(return_pct)
    high_pct, high_day, low_pct, low_day = rules.quiz_path(entry, [p.close for p in after])
    facts = [QuizFact(code=c, label=label) for c, label in rules.quiz_facts([p.close for p in before], [p.volume for p in before])]

    # 문제 차트: D-1까지, 가격·거래량은 지수, 날짜는 가짜 + D-n 글자
    base_volume = sum(p.volume for p in before[-60:]) / 60
    mask = Mask(base_close=before[-1].close, base_volume=base_volume, d_index={p.day: k - j0 for k, p in enumerate(window)})
    case_id = secrets.token_hex(16)  # 추측할 수 없는 임의 값
    question = QuizQuestion(
        quiz_id=case_id,
        disclosure=QuizDisclosure(title=hit.title, kind_label=kind[0], meaning=kind[1]),
        chart=build_chart(before, [], mask=mask),
        question=QUESTION,
        choices=CHOICES,
    )

    # 공개 차트: 실제 날짜·가격, D-60 ~ D+20
    markers = [
        (d0.day, "event", "공시일 (D0)"),
        (after[0].day, "entry", "판단 실행: D+1 시가"),
        (after[high_day - 1].day, "high", f"최고 D+{high_day} ({high_pct:+.1f}%)"),
        (after[low_day - 1].day, "low", f"최저 D+{low_day} ({low_pct:+.1f}%)"),
        (after[-1].day, "exit", f"D+{rules.QUIZ_HORIZON} 종가 ({return_pct:+.1f}%)"),
    ]
    reveal_chart = build_chart(window[j0 - 60 :], markers, show=REVEAL_SHOW)
    reveal = {
        "reveal": QuizReveal(
            stock=Stock(code=hit.stock_code, name=hit.corp_name), event_date=event.isoformat(), title=hit.title, url=hit.url
        ).model_dump(),
        "path": QuizPath(high_pct=high_pct, high_day=high_day, low_pct=low_pct, low_day=low_day).model_dump(),
        "facts": [f.model_dump() for f in facts],
        "chart": reveal_chart.model_dump(),
        "kind_label": kind[0],
        "meaning": kind[1],
    }
    return StockCheckQuizCase(
        id=case_id,
        rcept_no=hit.rcept_no,
        stock_code=hit.stock_code,
        corp_name=hit.corp_name,
        event_date=event,
        correct_choice=correct,
        return_pct=return_pct,
        question_json=question.model_dump_json(),
        reveal_json=json.dumps(reveal, ensure_ascii=False),
    )


# ---------------- quiz_answer ----------------
async def quiz_answer(req: QuizAnswerRequest, ctx: ServiceContext) -> QuizAnswerResponse:
    case = ctx.db.get(StockCheckQuizCase, req.quiz_id)
    if case is None:
        # 없는 문제 번호는 서비스 오류(502)가 아니라 요청 문제라 404로 돌려줍니다.
        raise HTTPException(status_code=404, detail="해당 훈련 문제를 찾을 수 없습니다.")

    answer = (
        ctx.db.query(StockCheckQuizAnswer)
        .filter(StockCheckQuizAnswer.user_id == ctx.user.id, StockCheckQuizAnswer.case_id == case.id)
        .first()
    )
    if answer is None:  # 같은 문제에 두 번 답하면 처음 답을 그대로 씁니다 (답을 바꿔 가며 정답 찾기 방지)
        answer = StockCheckQuizAnswer(
            user_id=ctx.user.id, case_id=case.id, choice=req.choice, is_correct=req.choice == case.correct_choice
        )
        ctx.db.add(answer)

    data = json.loads(case.reveal_json)
    model_answer = case.model_answer or await _model_answer(ctx, case, data)
    ctx.db.commit()

    return QuizAnswerResponse(
        choice=answer.choice,
        correct_choice=case.correct_choice,
        is_correct=answer.is_correct,
        return_pct=case.return_pct,
        path=QuizPath(**data["path"]),
        facts=[QuizFact(**f) for f in data["facts"]],
        model_answer=model_answer,
        reveal=QuizReveal(**data["reveal"]),
        chart=data["chart"],
        caution=CAUTION,
        disclaimer=QUIZ_DISCLAIMER,
    )


async def _model_answer(ctx: ServiceContext, case: StockCheckQuizCase, data: dict) -> str:
    """모범답안: 코드가 정한 사실·정답·경로만 AI에 주고 설명을 받습니다. 사례마다 한 번 만들어 저장합니다.
    AI 호출이 실패하면 코드로 만든 짧은 설명을 쓰고 저장하지 않아, 다음에 다시 시도합니다."""
    payload = {
        "kind_label": data["kind_label"],
        "meaning": data["meaning"],
        "facts": [f["label"] for f in data["facts"]],
        "correct_choice": case.correct_choice,
        "correct_label": rules.CHOICE_LABEL[case.correct_choice],
        "return_pct": case.return_pct,
        "path": data["path"],
    }
    try:
        result = await ctx.openai.chat_json(model_answer_messages(payload), ModelAnswer, mock=fake_model_answer)
    except Exception as exc:  # noqa: BLE001
        logger.warning("stock-check: 모범답안 생성 실패 (%s)", type(exc).__name__)
        path = data["path"]
        return (
            f"판단 실행 뒤 20거래일 동안 {case.return_pct:+.1f}% 움직여, 결과 기준으로는 "
            f"'{rules.CHOICE_LABEL[case.correct_choice]}'가 유리했습니다. 기간 중 최고는 D+{path['high_day']}"
            f"({path['high_pct']:+.1f}%), 최저는 D+{path['low_day']}({path['low_pct']:+.1f}%)였습니다."
        )
    case.model_answer = result.text
    return result.text
