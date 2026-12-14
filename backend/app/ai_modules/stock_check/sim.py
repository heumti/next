"""모의 투자 대응 훈련: sim_start(시작) / sim_decide(주문).

흐름
- sim_start: 이 사람이 안 본 사례 하나 → 새 판(play) 저장 → D-1까지 가린 차트와 자금 현황
- sim_decide: 지금 단계의 주문을 검사·저장 → 다음 단계(D+5, D+10까지 공개) 또는 종료(D+20 평가·공개)

원칙
- 체결·손익·비교 기준·습관은 rules.py(코드)가 계산하고, AI는 종료 뒤 해설만 씁니다 (원칙 1).
- 진행 중 응답에는 그 단계까지의 지수 차트와 금액·비율만 담습니다. 주식 수·체결가는 1주 가격을 드러내
  종목을 짐작하게 하므로 끝날 때까지 보내지 않습니다. 대신 가상 1주 가격 기준의 가상 수량을 보냅니다 (rules.sim_virtual).
- 단계별 응답은 저장하지 않고 주문 목록으로 매번 다시 계산합니다. 같은 주문이면 늘 같은 결과입니다.
"""

import json
import logging
import secrets
from datetime import datetime, timezone
from typing import Optional

from fastapi import HTTPException

from . import quiz, rules
from ._compat import ServiceContext, redact
from .charting import Mask, build_chart
from .mock import fake_sim_explanation
from .models import StockCheckQuizCase, StockCheckSimHabit, StockCheckSimPlay
from .prompt import sim_explain_messages
from .providers import Price
from .schema import (
    QuizReveal,
    SimBenchmark,
    SimDecideRequest,
    SimExplanation,
    SimFill,
    SimFillDetail,
    SimFinal,
    SimHabit,
    SimHistoryRow,
    SimPortfolio,
    SimResponse,
    SimResultMetrics,
)

logger = logging.getLogger(__name__)

SIM_DISCLAIMER = (
    "과거 사례로 대응을 연습하는 기능입니다. 가상 자금이며, 현재 종목에 대한 매수·매도 추천이 아닙니다. "
    "결과는 그 뒤 실제 움직임으로 계산한 것입니다."
)
STAGES = len(rules.SIM_DECISION_DAYS)
NOTE_TEXT = {
    "too_small": "금액이 1주 값보다 작아 체결되지 않았습니다.",
    "capped": "보유분까지만 팔아 전량 매도로 처리됐습니다.",
}


def _label(n: int) -> str:
    return "D0" if n == 0 else f"D{n:+d}"


def _won(amount: float) -> str:
    """차트 표시 지점용 짧은 금액 글자: 987,000 → '98.7만'."""
    return f"{amount / 10_000:,.1f}만"


# ---------------- 계산 도우미 ----------------
def _after(window: list[Price], j0: int) -> tuple[list[float], list[float]]:
    after = window[j0 + 1 :]
    return [p.open for p in after], [p.close for p in after]


def _replay_until(orders: list[dict], window: list[Price], j0: int, day: int) -> dict:
    """D+day 종가까지 체결·평가한 상태. day가 0 이하면 아무 체결도 없는 시작 상태."""
    opens, closes = _after(window, j0)
    n = max(day, 0)
    return rules.sim_replay(orders, opens[:n], closes[:n])


def _portfolio_at(orders: list[dict], window: list[Price], j0: int, day: int) -> dict:
    """D+day 종가 기준 자금 현황 (금액·비율 + 가상 수량·가상 1주 가격)."""
    state = _replay_until(orders, window, j0, day)
    close = window[j0 + day].close
    return {
        **rules.sim_portfolio(state["cash"], state["shares"], close, state["cost_basis"]),
        **rules.sim_virtual(state["shares"], close, window[j0 - 1].close),  # j0 - 1 = 공시 전날(D-1)
    }


def _history(orders: list[dict], window: list[Price], j0: int, days: tuple[int, ...]) -> list[SimHistoryRow]:
    """시점별 평가와 그때 낸 주문. 저장하지 않고 주문 목록으로 다시 계산합니다 (같은 주문이면 늘 같은 표)."""
    by_stage = {o["stage"]: o for o in orders}
    fills = {f["stage"]: f for f in _replay_until(orders, window, j0, days[-1])["fills"]}
    rows = []
    for s, d in enumerate(days):
        p = _portfolio_at(orders, window, j0, d)
        order, fill = by_stage.get(s), fills.get(s)
        rows.append(SimHistoryRow(
            day=_label(d), total=p["total"], pnl_pct=p["pnl_pct"], position_pnl_pct=p["position_pnl_pct"],
            weight_pct=p["weight_pct"], virtual_qty=p["virtual_qty"], virtual_price=p["virtual_price"],
            side=order["side"] if order else None,
            requested=(order.get("amount") or 0) if order else 0,
            all=bool(order and order["all"]),
            filled_amount=round(fill["gross"]) if fill else 0,
        ))
    return rows


def _fill_markers(fills: list[dict], window: list[Price], j0: int) -> list[tuple]:
    after = window[j0 + 1 :]
    return [
        (after[f["day"] - 1].day, f"sim_{f['side']}", f"{'매수' if f['side'] == 'buy' else '매도'} {_won(f['gross'])} 원")
        for f in fills
        if f["qty"]
    ]


def _public_fill(f: dict) -> SimFill:
    return SimFill(
        stage=f["stage"], day=_label(f["day"]), side=f["side"], requested=f["requested"], all=f["all"],
        filled_amount=round(f["gross"]), note=NOTE_TEXT.get(f["note"], ""),
    )


# ---------------- sim_start ----------------
async def sim_start(ctx: ServiceContext) -> SimResponse:
    case = await quiz.pick_case(ctx)
    found = await quiz.case_window(ctx, case) if case else None
    if found is None:
        return SimResponse(message="지금은 새 문제를 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.", disclaimer=SIM_DISCLAIMER)
    # 기본값(default)은 저장할 때 채워지므로, 저장 전에 응답을 만드는 여기서는 처음 값을 직접 넣습니다
    play = StockCheckSimPlay(
        id=secrets.token_hex(16), user_id=ctx.user.id, case_id=case.id, stage=0, orders_json="[]", explanation=""
    )
    ctx.db.add(play)
    response = await _respond(ctx, play, case, *found)
    # 응답을 다 만든 뒤에 저장합니다. 중간에 실패하면 라우터가 되돌려(rollback) 반쯤 만든 판이 남지 않습니다.
    ctx.db.commit()
    return response


# ---------------- sim_decide ----------------
async def sim_decide(req: SimDecideRequest, ctx: ServiceContext) -> SimResponse:
    play = ctx.db.get(StockCheckSimPlay, req.sim_id)
    # 남의 판도 '없음'과 같게 404로 답합니다 (판 번호가 있는지조차 알려 주지 않으려고)
    if play is None or play.user_id != ctx.user.id:
        raise HTTPException(status_code=404, detail="해당 모의 투자 대응을 찾을 수 없습니다.")
    case = ctx.db.get(StockCheckQuizCase, play.case_id)
    found = await quiz.case_window(ctx, case)
    if found is None:
        raise RuntimeError("모의 투자 대응 시세를 불러오지 못했습니다")  # 라우터가 502로 격리
    window, j0 = found

    # 이미 지난 단계의 주문을 다시 보내면 바꾸지 않고 지금 상태를 돌려줍니다 (되돌아가 다시 주문하기 방지)
    if req.stage == play.stage and play.stage < STAGES:
        orders = json.loads(play.orders_json)
        _validate(req, orders, window, j0, play.stage)
        orders.append({"stage": play.stage, "side": req.side, "amount": req.amount if req.side != "hold" else None,
                       "all": req.all and req.side != "hold"})
        play.orders_json = json.dumps(orders)
        play.stage += 1
        if play.stage >= STAGES:
            play.finished_at = datetime.now(timezone.utc)
        ctx.db.commit()
    return await _respond(ctx, play, case, window, j0)


def _validate(req: SimDecideRequest, orders: list[dict], window: list[Price], j0: int, stage: int) -> None:
    """그때 상태를 알아야 하는 검사 (형식 검사는 schema가 먼저 함). 어긋나면 422."""
    if req.side == "hold" or req.all and req.side == "buy":
        return
    day = rules.SIM_DECISION_DAYS[stage]
    state = _replay_until(orders, window, j0, day)
    if req.side == "buy":
        if req.amount > state["cash"]:
            raise HTTPException(status_code=422, detail="매수 금액이 현금보다 많습니다.")
        return
    if state["shares"] == 0:
        raise HTTPException(status_code=422, detail="보유한 주식이 없어 매도할 수 없습니다.")
    if req.all:
        return
    value = state["shares"] * window[j0 + day].close
    limit = -(-value // rules.SIM_UNIT) * rules.SIM_UNIT  # 평가액을 1만 원 단위로 올림한 값까지 허용
    if req.amount > limit:
        raise HTTPException(status_code=422, detail="매도 금액이 보유 평가액보다 많습니다.")


# ---------------- 응답 만들기 ----------------
async def _respond(
    ctx: ServiceContext, play: StockCheckSimPlay, case: StockCheckQuizCase, window: list[Price], j0: int
) -> SimResponse:
    orders = json.loads(play.orders_json)
    question = quiz.load_question(case)
    if play.stage >= STAGES:
        return SimResponse(
            sim_id=play.id, stage=play.stage, day_label=_label(rules.QUIZ_HORIZON), disclosure=question.disclosure,
            final=await _final(ctx, play, case, orders, window, j0),
            history=_history(orders, window, j0, rules.SIM_DECISION_DAYS + (rules.QUIZ_HORIZON,)),
            disclaimer=SIM_DISCLAIMER,
        )
    day = rules.SIM_DECISION_DAYS[play.stage]
    state = _replay_until(orders, window, j0, day)
    portfolio = _portfolio_at(orders, window, j0, day)
    # 문제 차트와 같은 가림: 가격은 D-1 종가 = 100, 거래량은 D-1 이전 60일 평균 = 100, 날짜는 D-n 글자
    before = window[:j0]
    mask = Mask(
        base_close=before[-1].close,
        base_volume=sum(p.volume for p in before[-60:]) / 60,
        d_index={p.day: k - j0 for k, p in enumerate(window)},
    )
    chart = build_chart(window[: j0 + day + 1], _fill_markers(state["fills"], window, j0), mask=mask)
    return SimResponse(
        sim_id=play.id,
        stage=play.stage,
        day_label=_label(day),
        disclosure=question.disclosure,
        chart=chart,
        portfolio=SimPortfolio(**portfolio),
        fills=[_public_fill(f) for f in state["fills"]],
        history=_history(orders, window, j0, rules.SIM_DECISION_DAYS[: play.stage + 1]),
        can_sell=state["shares"] > 0,
        disclaimer=SIM_DISCLAIMER,
    )


async def _final(
    ctx: ServiceContext, play: StockCheckSimPlay, case: StockCheckQuizCase, orders: list[dict], window: list[Price], j0: int
) -> SimFinal:
    opens, closes = _after(window, j0)
    state = rules.sim_replay(orders, opens, closes)
    final_total = state["equity"][-1]
    metrics = SimResultMetrics(
        final_total=round(final_total),
        return_pct=round((final_total / rules.SIM_CASH - 1) * 100, 2),
        max_drawdown_pct=rules.max_drawdown_pct(state["equity"]),
        turnover_pct=round(state["traded"] / rules.SIM_CASH * 100, 1),
    )
    first = next((f for f in state["fills"] if f["stage"] == 0), None)
    benchmarks = rules.sim_benchmarks(first, opens, closes)
    habits = habits_for(orders, window, j0)
    save_habits(ctx, play, habits)

    data = json.loads(case.reveal_json)
    event = window[j0]
    chart = build_chart(
        window[j0 - 60 :], [(event.day, "event", "공시일 (D0)")] + _fill_markers(state["fills"], window, j0), show=quiz.REVEAL_SHOW
    )
    fills = [
        SimFillDetail(**_public_fill(f).model_dump(), qty=f["qty"], price=f["price"], fee=round(f["fee"]))
        for f in state["fills"]
    ]
    explanation = play.explanation or await _explain(
        ctx, play, data, orders, window, j0, metrics, benchmarks, habits, case.return_pct
    )
    return SimFinal(
        result=metrics,
        fills=fills,
        benchmarks=[SimBenchmark(**b) for b in benchmarks],
        habits=[SimHabit(**h) for h in habits],
        explanation=explanation,
        stock_return_pct=case.return_pct,
        reveal=QuizReveal(**data["reveal"]),
        chart=chart,
    )


def habits_for(orders: list[dict], window: list[Price], j0: int) -> list[dict]:
    """끝난 판의 습관 표시 (코드). 종료 화면과 습관 리포트(§18)가 같은 계산을 쓰도록 한 곳에 둡니다."""
    opens, closes = _after(window, j0)
    state = rules.sim_replay(orders, opens, closes)
    turnover_pct = round(state["traded"] / rules.SIM_CASH * 100, 1)
    decision_closes = [window[j0 + d].close for d in rules.SIM_DECISION_DAYS]
    positions = [_portfolio_at(orders, window, j0, d)["position_pnl_pct"] for d in rules.SIM_DECISION_DAYS]
    return rules.sim_habits(orders, decision_closes, positions, turnover_pct)


def save_habits(ctx: ServiceContext, play: StockCheckSimPlay, habits: list[dict]) -> None:
    """습관 코드를 한 번만 저장합니다 (종료 화면을 다시 열어도 같은 판이면 그대로)."""
    if ctx.db.get(StockCheckSimHabit, play.id) is None:
        ctx.db.add(StockCheckSimHabit(play_id=play.id, user_id=play.user_id, codes=",".join(h["code"] for h in habits)))
        ctx.db.commit()


async def _explain(ctx, play, data, orders, window, j0, metrics, benchmarks, habits, stock_return_pct) -> str:
    """AI 해설. 코드가 계산한 숫자만 넘깁니다. 실패하면 코드 문구를 쓰고 저장하지 않아 다음에 다시 시도합니다."""
    by_stage = {o["stage"]: o for o in orders}
    stages = []
    for s, d in enumerate(rules.SIM_DECISION_DAYS):
        order = by_stage.get(s, {"side": "hold"})
        fill_day = rules.SIM_FILL_DAYS[s]
        after = _portfolio_at(orders, window, j0, fill_day)  # 체결한 날 종가 기준 비중
        state = _replay_until(orders, window, j0, fill_day)
        fill = next((f for f in state["fills"] if f["stage"] == s), None)
        stages.append({
            "day": _label(d),
            "move_pct": None if s == 0 else round((window[j0 + d].close / window[j0 + rules.SIM_DECISION_DAYS[s - 1]].close - 1) * 100, 1),
            "side": order["side"],
            "filled_amount": round(fill["gross"]) if fill else 0,
            "weight_after_pct": after["weight_pct"],
        })
    payload = {
        "kind_label": data["kind_label"],
        "meaning": data["meaning"],
        "figures": [f"{f['name']}: {f['value']} ({f['basis']})" for f in data["reveal"].get("figures", [])],
        "facts": [f["label"] for f in data["facts"]],
        "technical": [{k: t[k] for k in ("name", "value", "tone")} for t in data.get("technical", [])],
        "stages": stages,
        "result": metrics.model_dump(),
        "benchmarks": [{"name": b["name"], "return_pct": b["return_pct"]} for b in benchmarks],
        "habits": [h["label"] for h in habits],
        "stock_return_pct": stock_return_pct,
        "start_cash": rules.SIM_CASH,
    }
    try:
        result = await ctx.openai.chat_json(sim_explain_messages(payload), SimExplanation, mock=fake_sim_explanation)
    except Exception as exc:  # noqa: BLE001
        # 원인을 알 수 있게 오류 내용도 남기되, 키가 섞일 수 있어 redact()로 가리고 앞부분만 남긴다.
        logger.warning(
            "stock-check: 모의 투자 대응 해설 생성 실패 (%s): %s", type(exc).__name__, redact(str(exc))[:800]
        )
        return _fallback(metrics, benchmarks)
    bad = rules.unverified_numbers(result.text, payload)  # 지어낸 숫자가 있으면 코드 문구로 (저장 안 함)
    if bad:
        logger.warning("stock-check: 모의 투자 대응 해설에 입력에 없는 숫자 %s → 대체 문구 사용", bad[:5])
        return _fallback(metrics, benchmarks)
    play.explanation = result.text
    ctx.db.commit()
    return result.text


def _fallback(metrics: SimResultMetrics, benchmarks: list[dict]) -> str:
    keep = next(b for b in benchmarks if b["code"] == "keep")
    return (
        f"가상 자금 1,000만 원으로 최종 수익률 {metrics.return_pct:+.2f}%(최대 낙폭 {metrics.max_drawdown_pct:.1f}%)였습니다. "
        f"같은 사례에서 '{keep['name']}'은 {keep['return_pct']:+.2f}%였습니다."
    )
