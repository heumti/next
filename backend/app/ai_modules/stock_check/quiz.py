"""판단 훈련: quiz_next(문제 받기) / quiz_answer(답하고 정답 공개).

흐름
- quiz_next: 그 사람이 아직 안 푼 저장된 사례 → 없으면 DART 공시로 새 사례를 만들어 저장 → 가린 문제만 응답
- quiz_answer: 답 저장(한 문제 한 번) → 정답·경로·당시 사실·기술적 신호는 저장된 값 그대로, 해설만 AI가 설명

원칙: 정답과 '당시 보이던 사실'은 코드(rules.py)가 정하고, AI는 설명만 씁니다 (원칙 1).
답하기 전 응답에는 question_json만 쓰므로 종목명·날짜·이후 시세가 섞여 나갈 길이 없습니다 (원칙 4).
"""

import json
import logging
import secrets
from datetime import date, timedelta
from typing import Optional

from fastapi import HTTPException

from . import rules
from ._compat import ServiceContext, redact
from .charting import Mask, build_chart
from .mock import fake_model_answer
from .models import StockCheckCorp, StockCheckQuizAnswer, StockCheckQuizCase, StockCheckSimPlay, StockCheckTradePlay
from .prompt import model_answer_messages
from .providers import DisclosureHit, Price, get_provider
from .schema import (
    ModelAnswer,
    QuizAnswerRequest,
    QuizAnswerResponse,
    QuizChoiceOption,
    QuizDisclosure,
    QuizFact,
    QuizFigure,
    QuizNextResponse,
    QuizPath,
    QuizQuestion,
    QuizReveal,
    Stock,
    TechSignal,
    Checkpoint,
)

logger = logging.getLogger(__name__)

QUIZ_DISCLAIMER = (
    "과거 사례로 판단을 연습하는 기능입니다. 현재 종목에 대한 매수·매도 추천이 아니며, "
    "정답은 그 뒤 실제 움직임을 기준으로 한 것입니다."
)
# 매수·매도 대신 '결과 예측'으로 묻습니다: 보유 가정 없이 바로 이해되고, 추천처럼 보이지 않게 하려고 (2026-12-03 변경)
QUESTION = (
    f"공시를 본 다음 거래일 시가에서 {rules.QUIZ_HORIZON}거래일 뒤 종가까지, 주가는 어떻게 움직였을까요? "
    f"(±{rules.QUIZ_THRESHOLD_PCT:.0f}% 넘게 오르면 상승, 내리면 하락, 그 사이면 보합)"
)
CAUTION = "결과가 맞아도 근거가 약했다면 운일 수 있습니다. '당시 보이던 사실'로 판단 과정을 함께 돌아보세요."
CHOICES = [QuizChoiceOption(value=v, label=label) for v, label in rules.CHOICE_LABEL.items()]
MAX_TRIES = 5  # 한 번 요청에 시세까지 확인해 볼 후보 수 (외부 호출이 너무 늘지 않게)
FETCH_BEFORE = timedelta(days=400)  # 공시 전 260거래일을 채우는 달력 기간
FETCH_AFTER = timedelta(days=45)  # 공시 뒤 20거래일 + 여유
REVEAL_SHOW = {"day": 81, "week": 52, "month": 12}  # 공개 차트: D-60 ~ D+20 (주·월봉도 같은 기간)
ANSWER_VERSION = 3  # 해설 저장 형식. 2: 기술적 분석 해설 추가, 3: 공시 핵심 숫자를 근거로 씀 (그 전 것은 한 번 다시 씀)
RETIRED = '"retired": true'  # 더 이상 내지 않는 예전 사례 표시 (question_json 안)
LEGACY_SCAN = 10  # 문제를 낼 때 숫자를 채워 볼 예전 사례 최대 수 (외부 호출이 너무 늘지 않게)
# 공시 숫자 표시 형식. 2: 유상증자에 어림한 신주 수·희석률 자릿수 (2026-12-04). 예전 형식 사례는 한 번 다시 계산합니다.
FIGURES_VERSION = 2
REFIGURE_KINDS = {"유상증자"}  # 형식이 바뀐 공시 종류 (이것만 다시 조회해 호출을 아낌)


def _day(yyyymmdd: str) -> date:
    return date(int(yyyymmdd[:4]), int(yyyymmdd[4:6]), int(yyyymmdd[6:]))


# ---------------- quiz_next ----------------
async def pick_case(ctx: ServiceContext) -> Optional[StockCheckQuizCase]:
    """이 사람이 아직 보지 않은 사례 하나. 결과 예상(답한 것), 모의 투자 대응·실전 매매(시작한 것) 어느 쪽에서든 본 사례는 빼는데,
    결과를 이미 알고 있어서입니다. 저장된 사례가 없으면 새로 만듭니다."""
    answered = ctx.db.query(StockCheckQuizAnswer.case_id).filter(StockCheckQuizAnswer.user_id == ctx.user.id)
    played = ctx.db.query(StockCheckSimPlay.case_id).filter(StockCheckSimPlay.user_id == ctx.user.id)
    traded = ctx.db.query(StockCheckTradePlay.case_id).filter(StockCheckTradePlay.user_id == ctx.user.id)
    stored = (
        ctx.db.query(StockCheckQuizCase)
        .filter(
            StockCheckQuizCase.id.not_in(answered),
            StockCheckQuizCase.id.not_in(played),
            StockCheckQuizCase.id.not_in(traded),
            StockCheckQuizCase.question_json.not_like(f"%{RETIRED}%"),
        )
        .order_by(StockCheckQuizCase.created_at)
        .limit(LEGACY_SCAN)
        .all()
    )
    for candidate in stored:
        if not _needs_figures(json.loads(candidate.question_json)) or await _fill_figures(ctx, candidate):
            return candidate
    return await _create_case(ctx)


async def quiz_next(ctx: ServiceContext) -> QuizNextResponse:
    case = await pick_case(ctx)
    if case is None:
        return QuizNextResponse(
            question=None,
            message="지금은 새 문제를 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
            disclaimer=QUIZ_DISCLAIMER,
        )
    return QuizNextResponse(question=load_question(case), disclaimer=QUIZ_DISCLAIMER)


def load_question(case: StockCheckQuizCase) -> QuizQuestion:
    """저장된 가린 문제를 읽습니다. 질문 문구·선택지는 저장된 값 대신 지금 값으로 바꾼 뒤 검사합니다.
    왜: 예전 사례는 선택지가 '매수·관망·매도'(buy/hold/sell)로 저장돼 있어, 그대로 검사하면 지금 형식(up/flat/down)과 맞지 않습니다."""
    raw = json.loads(case.question_json)
    raw["question"], raw["choices"] = QUESTION, [c.model_dump() for c in CHOICES]
    return QuizQuestion.model_validate(raw)


async def _fetch_figures(provider, source: str, corp_code: str, rcept_no: str, yyyymmdd: str, d1: Price) -> Optional[list[dict]]:
    """공시 핵심 숫자. 숫자를 못 뽑으면 None. 외부 조회 실패는 예외 그대로 (호출한 쪽이 처리)."""
    if source in ("supply", "earnings"):
        text = await provider.disclosure_text(rcept_no)
        if not text:
            return None
        if source == "supply":
            parsed = rules.parse_supply(text)
            return rules.supply_figures(parsed) if parsed else None
        parsed = rules.parse_earnings(text)
        return rules.earnings_figures(parsed) if parsed else None
    api = {"cb": "cvbdIsDecsn", "rights": "piicDecsn"}[source]
    row = await provider.major_report(api, corp_code, yyyymmdd, rcept_no)
    if row is None:
        return None
    return rules.cb_figures(row, d1.close, d1.market_cap) if source == "cb" else rules.rights_figures(row)


def _needs_figures(question: dict) -> bool:
    """숫자가 없거나, 표시 형식이 바뀐 종류인데 예전 형식이면 다시 채웁니다."""
    disclosure = question["disclosure"]
    if "figures" not in disclosure:
        return True
    return disclosure["kind_label"] in REFIGURE_KINDS and question.get("figures_v", 1) < FIGURES_VERSION


def _public(figures: list[dict]) -> list[dict]:
    """문제 화면용: 금액(amount)을 뺀 비율·방향만."""
    return [QuizFigure(**{k: f[k] for k in ("name", "value", "basis")}).model_dump() for f in figures]


async def _fill_figures(ctx: ServiceContext, case: StockCheckQuizCase) -> bool:
    """공시 숫자 기능이 생기기 전에 만든 사례에 공시 숫자를 채웁니다. 숫자가 없는 종류이거나 못 뽑으면 그 사례는 더 내지 않습니다(retired).
    외부 조회가 잠깐 실패한 것은 표시하지 않고 다음에 다시 시도합니다."""
    question, data = json.loads(case.question_json), json.loads(case.reveal_json)
    source = rules.KIND_SOURCE.get(data["kind_label"])
    figures = None
    if source:
        provider = get_provider(ctx.settings)
        corp = ctx.db.query(StockCheckCorp).filter(StockCheckCorp.stock_code == case.stock_code).first()
        try:
            prices = await provider.daily_prices(case.stock_code, case.event_date - timedelta(days=15), case.event_date - timedelta(days=1))
            if prices:
                figures = await _fetch_figures(
                    provider, source, corp.corp_code if corp else "", case.rcept_no, case.event_date.strftime("%Y%m%d"), prices[-1]
                )
        except Exception as exc:  # noqa: BLE001
            logger.warning("stock-check: 예전 사례 공시 숫자 조회 실패 (%s)", type(exc).__name__)
            return False
    if not figures:
        question["retired"] = True
        case.question_json = json.dumps(question, ensure_ascii=False)
        ctx.db.commit()
        return False
    question["disclosure"]["figures"] = _public(figures)
    question["figures_v"] = FIGURES_VERSION
    data["reveal"]["figures"] = figures
    case.question_json = json.dumps(question, ensure_ascii=False)
    case.reveal_json = json.dumps(data, ensure_ascii=False)
    ctx.db.commit()
    return True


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
            # 제목에 회사명이 있으면 가림이 깨지므로 버립니다
            if hit.rcept_no in used or kind is None or hit.corp_name in hit.title:
                continue
            tries += 1
            if tries > MAX_TRIES:
                return None
            event = _day(hit.date)
            try:
                prices = await provider.daily_prices(hit.stock_code, event - FETCH_BEFORE, event + FETCH_AFTER)
                found = _window(prices, event)
                figures = None
                if found:  # 시세가 충분한 사례만 공시 숫자를 조회합니다 (DART 호출 절약)
                    window, j0 = found
                    figures = await _fetch_figures(
                        provider, rules.KIND_SOURCE[kind[0]], hit.corp_code, hit.rcept_no, hit.date, window[j0 - 1]
                    )
            except Exception as exc:  # noqa: BLE001
                logger.warning("stock-check: 훈련 시세·공시 숫자 조회 실패 (%s)", type(exc).__name__)
                continue
            if not figures:  # 숫자 없는 문제는 만들지 않습니다
                continue
            case = _build_case(hit, kind, prices, figures)
            if case is not None:
                ctx.db.add(case)
                ctx.db.commit()
                return case
    return None


def _window(prices: list[Price], event: date) -> Optional[tuple[list[Price], int]]:
    """공시 전 260거래일 ~ D+20 구간과 그 안의 D0 위치. 시세가 모자라거나(신규상장·거래정지·상장폐지)
    거래가 없는 날이 있으면 None (그 사례는 버림)."""
    i0 = next((i for i, p in enumerate(prices) if p.day >= event), None)
    if i0 is None or (prices[i0].day - event).days > 7:  # 공시 뒤 일주일 넘게 거래가 없으면 거래정지로 봄
        return None
    if i0 < rules.QUIZ_BEFORE_DAYS or len(prices) < i0 + 1 + rules.QUIZ_HORIZON:
        return None
    window = prices[i0 - rules.QUIZ_BEFORE_DAYS : i0 + 1 + rules.QUIZ_HORIZON]
    if any(p.volume <= 0 for p in window):
        return None
    return window, rules.QUIZ_BEFORE_DAYS


def _technical(window: list[Price], j0: int) -> tuple[list[dict], list[dict]]:
    """기술적 신호(D-1까지)와 대응 지점(D+1~D+20). 계산은 모두 rules.py(코드)가 합니다."""
    before, d0, after = window[:j0], window[j0], window[j0 + 1 :]
    signals = rules.technical_signals(
        [p.open for p in before], [p.high for p in before], [p.low for p in before], [p.close for p in before]
    )
    cps = rules.checkpoints(after[0].open, [p.close for p in before], d0.close, [p.close for p in after])
    return signals, cps


def _reveal_chart(window: list[Price], j0: int, path: dict, return_pct: float, cps: list[dict]) -> dict:
    """공개 차트: 실제 날짜·가격, D-60 ~ D+20. 대응 지점도 같은 차트에 표시합니다."""
    d0, after = window[j0], window[j0 + 1 :]
    markers = [
        (d0.day, "event", "공시일 (D0)"),
        (after[0].day, "entry", "판단 실행: D+1 시가"),
        (after[path["high_day"] - 1].day, "high", f"최고 D+{path['high_day']} ({path['high_pct']:+.1f}%)"),
        (after[path["low_day"] - 1].day, "low", f"최저 D+{path['low_day']} ({path['low_pct']:+.1f}%)"),
        (after[-1].day, "exit", f"D+{rules.QUIZ_HORIZON} 종가 ({return_pct:+.1f}%)"),
    ]
    markers += [
        (after[c["day"] - 1].day, c["code"], f"{c['name']} D+{c['day']} ({c['exit_return_pct']:+.1f}%)")
        for c in cps
        if c["day"]
    ]
    return build_chart(window[j0 - 60 :], markers, show=REVEAL_SHOW).model_dump()


def _build_case(
    hit: DisclosureHit, kind: tuple[str, str], prices: list[Price], figures: list[dict]
) -> Optional[StockCheckQuizCase]:
    event = _day(hit.date)
    found = _window(prices, event)
    if found is None:
        return None
    window, j0 = found
    before, after = window[:j0], window[j0 + 1 :]

    entry, exit_ = after[0].open, after[-1].close  # 판단은 D+1 시가에 실행, 결과는 D+20 종가
    if entry <= 0:
        return None
    return_pct = round((exit_ / entry - 1) * 100, 1)
    correct = rules.correct_choice(return_pct)
    high_pct, high_day, low_pct, low_day = rules.quiz_path(entry, [p.close for p in after])
    path = QuizPath(high_pct=high_pct, high_day=high_day, low_pct=low_pct, low_day=low_day).model_dump()
    facts = [QuizFact(code=c, label=label) for c, label in rules.quiz_facts([p.close for p in before], [p.volume for p in before])]
    signals, cps = _technical(window, j0)

    # 문제 차트: D-1까지, 가격·거래량은 지수, 날짜는 가짜 + D-n 글자
    base_volume = sum(p.volume for p in before[-60:]) / 60
    mask = Mask(base_close=before[-1].close, base_volume=base_volume, d_index={p.day: k - j0 for k, p in enumerate(window)})
    case_id = secrets.token_hex(16)  # 추측할 수 없는 임의 값
    question = QuizQuestion(
        quiz_id=case_id,
        disclosure=QuizDisclosure(title=hit.title, kind_label=kind[0], meaning=kind[1], figures=_public(figures)),
        chart=build_chart(before, [], mask=mask),
        question=QUESTION,
        choices=CHOICES,
    )
    reveal = {
        "reveal": QuizReveal(
            figures=figures,
            stock=Stock(code=hit.stock_code, name=hit.corp_name), event_date=event.isoformat(), title=hit.title, url=hit.url,
        ).model_dump(),
        "path": path,
        "facts": [f.model_dump() for f in facts],
        "technical": signals,
        "checkpoints": cps,
        "chart": _reveal_chart(window, j0, path, return_pct, cps),
        "kind_label": kind[0],
        "meaning": kind[1],
        "prices": _pack(window),  # 모의 투자 대응이 단계별 체결·지수 차트를 만들 때 씀. 응답으로는 보내지 않음
    }
    return StockCheckQuizCase(
        id=case_id,
        rcept_no=hit.rcept_no,
        stock_code=hit.stock_code,
        corp_name=hit.corp_name,
        event_date=event,
        correct_choice=correct,
        return_pct=return_pct,
        # figures_v는 화면에 보내지 않는 표시 형식 번호라 모델 밖에 덧붙입니다 (읽을 때 pydantic이 무시함)
        question_json=json.dumps({**question.model_dump(), "figures_v": FIGURES_VERSION}, ensure_ascii=False),
        reveal_json=json.dumps(reveal, ensure_ascii=False),
    )


def _pack(window: list[Price]) -> list[list]:
    return [[p.day.isoformat(), p.open, p.high, p.low, p.close, p.volume] for p in window]


async def case_window(ctx: ServiceContext, case: StockCheckQuizCase) -> Optional[tuple[list[Price], int]]:
    """사례의 실제 시세(D-260 ~ D+20)와 D0 위치. 모의 투자 대응 기능이 생기기 전에 만든 사례는 시세를 저장하지 않았으므로
    처음 한 번만 다시 받아 저장합니다. 실패하면 None."""
    data = json.loads(case.reveal_json)
    if "prices" in data:
        window = [Price(date.fromisoformat(d), o, h, lo, c, v) for d, o, h, lo, c, v in data["prices"]]
        return window, rules.QUIZ_BEFORE_DAYS
    provider = get_provider(ctx.settings)
    try:
        prices = await provider.daily_prices(case.stock_code, case.event_date - FETCH_BEFORE, case.event_date + FETCH_AFTER)
    except Exception as exc:  # noqa: BLE001
        logger.warning("stock-check: 모의 투자 대응용 시세 다시 받기 실패 (%s)", type(exc).__name__)
        return None
    found = _window(prices, case.event_date)
    if found is None:
        return None
    data["prices"] = _pack(found[0])
    case.reveal_json = json.dumps(data, ensure_ascii=False)
    ctx.db.commit()
    return found


# ---------------- quiz_answer ----------------
async def quiz_answer(req: QuizAnswerRequest, ctx: ServiceContext) -> QuizAnswerResponse:
    case = ctx.db.get(StockCheckQuizCase, req.quiz_id)
    if case is None:
        # 없는 문제 번호는 서비스 오류(502)가 아니라 요청 문제라 404로 돌려줍니다.
        raise HTTPException(status_code=404, detail="해당 훈련 문제를 찾을 수 없습니다.")

    legacy = rules.LEGACY_CHOICE.get(case.correct_choice)
    if legacy:  # 예전(매수·관망·매도) 값으로 저장된 사례는 새 값으로 고쳐 저장하고, 예전 모범답안은 새로 씁니다
        case.correct_choice, case.model_answer = legacy, ""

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
    else:
        answer.choice = rules.LEGACY_CHOICE.get(answer.choice, answer.choice)

    data = json.loads(case.reveal_json)
    if "technical" not in data:  # 기술적 신호 기능이 생기기 전에 만든 사례: 시세를 다시 받아 기술적 신호를 채움
        await _fill_technical(ctx, case, data)
    stored = _stored_answer(case)
    text, technical_answer = stored if stored else await _model_answer(ctx, case, data)
    ctx.db.commit()

    return QuizAnswerResponse(
        choice=answer.choice,
        correct_choice=case.correct_choice,
        is_correct=answer.is_correct,
        return_pct=case.return_pct,
        path=QuizPath(**data["path"]),
        facts=[QuizFact(**f) for f in data["facts"]],
        model_answer=text,
        technical=[TechSignal(**t) for t in data.get("technical", [])],
        checkpoints=[Checkpoint(**c) for c in data.get("checkpoints", [])],
        technical_answer=technical_answer,
        reveal=QuizReveal(**data["reveal"]),
        chart=data["chart"],
        caution=CAUTION,
        disclaimer=QUIZ_DISCLAIMER,
    )


async def _fill_technical(ctx: ServiceContext, case: StockCheckQuizCase, data: dict) -> None:
    """예전 사례는 시세 원본을 저장하지 않았으므로 한 번 다시 받아 계산하고 저장합니다.
    실패하면 기술적 부분 없이 보여 주고, 다음에 다시 시도합니다."""
    provider = get_provider(ctx.settings)
    event = case.event_date
    try:
        prices = await provider.daily_prices(case.stock_code, event - FETCH_BEFORE, event + FETCH_AFTER)
    except Exception as exc:  # noqa: BLE001 - 외부 조회 실패는 '기술적 해설 없음'으로 처리
        logger.warning("stock-check: 예전 사례 시세 다시 받기 실패 (%s)", type(exc).__name__)
        return
    found = _window(prices, event)
    if found is None:
        return
    window, j0 = found
    data["technical"], data["checkpoints"] = _technical(window, j0)
    data["chart"] = _reveal_chart(window, j0, data["path"], case.return_pct, data["checkpoints"])
    case.reveal_json = json.dumps(data, ensure_ascii=False)


def _stored_answer(case: StockCheckQuizCase) -> Optional[tuple[str, str]]:
    """저장된 해설이 지금 형식(ANSWER_VERSION)이면 (모범답안, 기술적 해설). 예전 글자 형식이면 None (다시 씀)."""
    try:
        saved = json.loads(case.model_answer or "")
    except ValueError:
        return None
    if not isinstance(saved, dict) or saved.get("v", 0) < ANSWER_VERSION:
        return None
    return saved["text"], saved["technical"]


async def _model_answer(ctx: ServiceContext, case: StockCheckQuizCase, data: dict) -> tuple[str, str]:
    """해설: 코드가 정한 사실·정답·경로·기술적 신호만 AI에 주고 설명을 받습니다. 사례마다 한 번 만들어 저장합니다.
    AI 호출이 실패하면 코드로 만든 짧은 설명을 쓰고 저장하지 않아, 다음에 다시 시도합니다."""
    technical = data.get("technical", [])
    cps = data.get("checkpoints", [])
    payload = answer_payload(case, data)
    try:
        result = await ctx.openai.chat_json(model_answer_messages(payload), ModelAnswer, mock=fake_model_answer)
    except Exception as exc:  # noqa: BLE001
        # 원인을 알 수 있게 오류 내용도 남기되, 키가 섞일 수 있어 redact()로 가리고 앞부분만 남긴다.
        logger.warning(
            "stock-check: 모범답안 생성 실패 (%s): %s", type(exc).__name__, redact(str(exc))[:800]
        )
        return _fallback_text(case, data["path"]), _fallback_technical(case, technical, cps)
    # AI가 입력에 없는 숫자를 쓰면(지어낸 숫자) 코드 문구로 대신하고 저장하지 않습니다 (다음에 다시 시도)
    bad = rules.unverified_numbers(f"{result.text} {result.technical}", payload)
    if bad:
        logger.warning("stock-check: 모범답안에 입력에 없는 숫자 %s → 대체 문구 사용", bad[:5])
        return _fallback_text(case, data["path"]), _fallback_technical(case, technical, cps)
    if "technical" in data:  # 기술적 신호를 못 채운 예전 사례는 저장하지 않고 다음에 다시 씀
        case.model_answer = json.dumps(
            {"v": ANSWER_VERSION, "text": result.text, "technical": result.technical}, ensure_ascii=False
        )
    return result.text, result.technical


def answer_payload(case: StockCheckQuizCase, data: dict) -> dict:
    """해설 AI에 넘기는 입력. 코드가 정한 사실·정답·경로·신호·숫자만 담습니다 (숫자 점검의 기준이기도 함)."""
    technical = data.get("technical", [])
    cps = data.get("checkpoints", [])
    return {
        "kind_label": data["kind_label"],
        "meaning": data["meaning"],
        "facts": [f["label"] for f in data["facts"]],
        "figures": [f"{f['name']}: {f['value']} ({f['basis']})" for f in data["reveal"].get("figures", [])],
        "correct_choice": case.correct_choice,
        "correct_label": rules.CHOICE_LABEL[case.correct_choice],
        "return_pct": case.return_pct,
        "path": data["path"],
        "technical": [{k: t[k] for k in ("name", "value", "tone", "label")} for t in technical],
        "checkpoints": [{k: c[k] for k in ("name", "day", "exit_return_pct")} for c in cps],
    }


def _fallback_text(case: StockCheckQuizCase, path: dict) -> str:
    return (
        f"공시 다음 거래일 시가부터 20거래일 동안 {case.return_pct:+.1f}% 움직여, 결과는 "
        f"'{rules.CHOICE_LABEL[case.correct_choice]}'이었습니다. 기간 중 최고는 D+{path['high_day']}"
        f"({path['high_pct']:+.1f}%), 최저는 D+{path['low_day']}({path['low_pct']:+.1f}%)였습니다."
    )


def _fallback_technical(case: StockCheckQuizCase, technical: list[dict], cps: list[dict]) -> str:
    if not technical:
        return ""
    count = {tone: sum(t["tone"] == tone for t in technical) for tone in ("up", "down")}
    text = (
        f"공시 전 기술적 신호는 상승 쪽 {count['up']}개, 하락·경계 쪽 {count['down']}개였고 "
        f"결과는 '{rules.CHOICE_LABEL[case.correct_choice]}'이었습니다."
    )
    hit = next((c for c in cps if c["day"]), None)
    if hit:
        text += f" {hit['name']} 기준을 썼다면 D+{hit['day']}에 {hit['exit_return_pct']:+.1f}%였습니다."
    return text
