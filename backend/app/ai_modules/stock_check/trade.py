"""실전 매매 (§21): 가린 과거 사례를 D+20까지 하루씩 넘기며 거래합니다.

- 체결·손익 계산은 trade_engine.py, 이 파일은 판 저장·주문 검사·가림·응답 만들기를 맡습니다.
- AI도 새 외부 API도 부르지 않습니다. 사례에 저장된 일봉만 씁니다.
- 진행 중 가격은 '공시 전날 종가 = 10,000원'인 가상 가격입니다. 실제 가격은 끝난 뒤(TradeFinal)에만 보냅니다.
"""

import json
import secrets
from datetime import datetime, timezone

from fastapi import HTTPException

from . import quiz, rules
from . import trade_engine as engine
from ._compat import ServiceContext
from .charting import Mask, build_chart
from .models import StockCheckQuizCase, StockCheckTradePlay
from .providers import Price
from .schema import (
    IndicatorLine,
    IndicatorPoint,
    QuizReveal,
    SimBenchmark,
    TradeAccount,
    TradeAdvanceRequest,
    TradeCancelRequest,
    TradeEquityPoint,
    TradeFill,
    TradeFinal,
    TradeHistoryResponse,
    TradeHistoryRow,
    TradeMetrics,
    TradeOrderRequest,
    TradeOrderView,
    TradeQuote,
    TradeResponse,
    TradeReviewItem,
)

LAST_DAY = rules.QUIZ_HORIZON
MAX_EVENTS = 200  # 한 판의 주문·취소 수 상한 (저장 크기와 다시 계산하는 시간을 막음)
HISTORY_ROWS = 10
CHART_SHOW = {"day": 81, "week": 52, "month": 12}
TRADE_DISCLAIMER = (
    "과거 사례와 가상 자금으로 매매를 연습하는 기능입니다. 현재 종목에 대한 매수·매도 추천이 아니며, "
    "일봉으로 어림한 체결이라 실제 거래 결과와 다를 수 있습니다."
)


async def dispatch(req, ctx: ServiceContext):
    if req.action == "trade_start":
        return await _start(ctx)
    if req.action == "trade_history":
        return _history(ctx)
    play, case, window, j0 = await _load(ctx, req.trade_id)
    if req.action == "trade_advance":
        _advance(req, ctx, play, case, window, j0)
    else:
        if play.day >= LAST_DAY:
            raise HTTPException(status_code=409, detail="이미 끝난 판입니다.")
        if req.day != play.day:
            raise HTTPException(status_code=409, detail="날짜가 이미 넘어갔습니다. 화면을 새로 열어 주세요.")
        (_order if req.action == "trade_order" else _cancel)(req, ctx, play, window, j0)
    return _respond(play, case, window, j0)


# ---------------- 판 열기 ----------------
async def _start(ctx: ServiceContext) -> TradeResponse:
    """진행 중인 판이 있으면 이어 갑니다. 마음에 드는 사례가 나올 때까지 새로 뽑는 것도 함께 막습니다."""
    play = (
        ctx.db.query(StockCheckTradePlay)
        .filter(StockCheckTradePlay.user_id == ctx.user.id, StockCheckTradePlay.finished_at.is_(None))
        .order_by(StockCheckTradePlay.created_at.desc())
        .first()
    )
    if play:
        _, case, window, j0 = await _load(ctx, play.id)
        return _respond(play, case, window, j0, resumed=True)
    case = await quiz.pick_case(ctx)
    found = await quiz.case_window(ctx, case) if case else None
    if found is None:
        return TradeResponse(message="지금은 새 사례를 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.", disclaimer=TRADE_DISCLAIMER)
    play = StockCheckTradePlay(
        id=secrets.token_hex(16), user_id=ctx.user.id, case_id=case.id, day=0, events_json="[]", summary_json=""
    )
    ctx.db.add(play)
    response = _respond(play, case, *found)
    ctx.db.commit()
    return response


async def _load(ctx: ServiceContext, trade_id: str) -> tuple[StockCheckTradePlay, StockCheckQuizCase, list[Price], int]:
    play = ctx.db.get(StockCheckTradePlay, trade_id)
    # 남의 판도 '없음'과 같게 답합니다 (판 번호가 있는지조차 알려 주지 않으려고)
    if play is None or play.user_id != ctx.user.id:
        raise HTTPException(status_code=404, detail="해당 매매 기록을 찾을 수 없습니다.")
    case = ctx.db.get(StockCheckQuizCase, play.case_id)
    found = await quiz.case_window(ctx, case)
    if found is None:
        raise RuntimeError("실전 매매 시세를 불러오지 못했습니다")  # 라우터가 502로 격리
    return play, case, *found


def _bars(window: list[Price], j0: int) -> list[engine.Bar]:
    """실제 일봉(D0~D+20) → 가상 가격 일봉. 거래량은 거래 금액이 같아지게 가상 주식 수로 바꿉니다."""
    scale = rules.SIM_VIRTUAL_BASE / window[j0 - 1].close
    return [
        engine.Bar(*(max(1, round(v * scale)) for v in (p.open, p.high, p.low, p.close)), volume=p.volume / scale)
        for p in window[j0:]
    ]


# ---------------- 주문·취소·넘기기 ----------------
def _reject(detail: str):
    raise HTTPException(status_code=422, detail=detail)


def _save(ctx: ServiceContext, play: StockCheckTradePlay, events: list[dict]) -> None:
    if len(events) > MAX_EVENTS:
        _reject("한 판에서 낼 수 있는 주문 수를 넘었습니다.")
    play.events_json = json.dumps(events, ensure_ascii=False)
    ctx.db.commit()


def _order(req: TradeOrderRequest, ctx: ServiceContext, play: StockCheckTradePlay, window: list[Price], j0: int) -> None:
    bars = _bars(window, j0)
    events = json.loads(play.events_json)
    close = bars[play.day].close
    if req.kind == "stop" and req.side == "sell" and req.price >= close:
        _reject(f"손절 가격은 지금 종가({close:,}원)보다 낮아야 합니다. 더 높은 값에 팔려면 지정가를 쓰세요.")
    if req.kind == "stop" and req.side == "buy" and req.price <= close:
        _reject(f"돌파 매수 가격은 지금 종가({close:,}원)보다 높아야 합니다. 더 낮은 값에 사려면 지정가를 쓰세요.")

    state = engine.replay(events, bars, play.day)
    if req.side == "sell" and req.cancel_sells:
        events += [{"cancel": o.id, "day": play.day} for o in state.open_orders("sell")]
        state = engine.replay(events, bars, play.day)
    if req.side == "sell":
        free = state.shares - engine.reserved_qty(state)
        if req.qty > free:
            _reject(
                f"지금 매도할 수 있는 수량은 {max(free, 0):,}주입니다."
                + (" 걸어 둔 매도 주문을 취소하고 다시 내 주세요." if free < state.shares else "")
            )
    else:
        price = req.price if req.price is not None else close + engine.TICK
        need = req.qty * price * (1 + rules.SIM_BUY_COST)
        if need > state.cash - engine.reserved_cash(state, close):
            _reject("주문 가능 현금보다 큰 주문입니다. 수량을 줄이거나 걸어 둔 매수 주문을 취소해 주세요.")

    events.append({
        "id": f"o{len(events) + 1}", "day": play.day, "side": req.side, "kind": req.kind, "qty": req.qty,
        "price": req.price, "trail_pct": req.trail_pct, "splits": req.splits,
        "gtc": req.gtc or req.kind == "trailing",  # 추적 손절은 고점을 따라가야 하므로 늘 취소할 때까지 유효
        "stop_pct": req.stop_pct, "take_pct": req.take_pct, "memo": req.memo.strip(),
    })
    _save(ctx, play, events)


def _cancel(req: TradeCancelRequest, ctx: ServiceContext, play: StockCheckTradePlay, window: list[Price], j0: int) -> None:
    events = json.loads(play.events_json)
    state = engine.replay(events, _bars(window, j0), play.day)
    if req.order_id not in {o.id for o in state.open_orders()}:
        _reject("취소할 수 있는 주문이 아닙니다.")
    _save(ctx, play, events + [{"cancel": req.order_id, "day": play.day}])


def _advance(
    req: TradeAdvanceRequest, ctx: ServiceContext, play: StockCheckTradePlay, case: StockCheckQuizCase,
    window: list[Price], j0: int,
) -> None:
    if req.day != play.day or play.day >= LAST_DAY:  # 두 번 누른 요청: 이틀이 넘어가지 않게 지금 상태만 돌려줌
        return
    bars, events = _bars(window, j0), json.loads(play.events_json)
    target = min(play.day + req.days, LAST_DAY)
    if req.until_fill:
        fills = engine.replay(events, bars, target).fills
        target = next((f["day"] for f in fills if f["day"] > play.day), target)
    play.day = target
    if target == LAST_DAY:
        play.finished_at = datetime.now(timezone.utc)
        m = engine.metrics(engine.replay(events, bars, LAST_DAY))
        data = json.loads(case.reveal_json)
        play.summary_json = json.dumps({
            "company": case.corp_name, "kind_label": data["kind_label"], "return_pct": m["return_pct"],
            "keep_pct": _pct(engine.keep_equity(bars)[-1]), "max_drawdown_pct": m["max_drawdown_pct"], "sells": m["sells"],
        }, ensure_ascii=False)
    ctx.db.commit()


# ---------------- 응답 ----------------
def _pct(total: float) -> float:
    return round((total / rules.SIM_CASH - 1) * 100, 2)


def _markers(state: engine.State, window: list[Price], j0: int) -> list[tuple]:
    return [(window[j0].day, "event", "공시일 (D0)")] + [
        (window[j0 + f["day"]].day, f"sim_{f['side']}", f"{f['label']} {f['qty']:,}주")
        for f in state.fills
    ]


def _account(state: engine.State, close: int) -> TradeAccount:
    base = rules.sim_portfolio(state.cash, state.shares, close, state.cost_basis)
    return TradeAccount(
        **{k: base[k] for k in ("cash", "stock_value", "total", "weight_pct", "pnl", "pnl_pct")},
        available_cash=max(0, int(state.cash - engine.reserved_cash(state, close))),
        qty=state.shares,
        sellable_qty=max(0, state.shares - engine.reserved_qty(state)),
        avg_price=round(state.cost_basis / state.shares) if state.shares else None,
        unrealized=round(state.shares * close - state.cost_basis) if state.shares else 0,
        unrealized_pct=base["position_pnl_pct"],
        realized=round(state.realized),
        fees=round(state.fees),
    )


def _respond(
    play: StockCheckTradePlay, case: StockCheckQuizCase, window: list[Price], j0: int, resumed: bool = False
) -> TradeResponse:
    bars, events = _bars(window, j0), json.loads(play.events_json)
    state = engine.replay(events, bars, play.day)
    orders = [
        TradeOrderView(
            id=o.id, day=f"D+{o.day}" if o.day else "D0", side=o.side, kind=o.kind, label=o.label, qty=o.qty,
            remaining=o.remaining, price=o.trigger, trail_pct=o.trail_pct, splits_left=max(o.splits_left, 1),
            gtc=o.gtc, status=o.status, note=o.note, memo=o.memo,
        )
        for o in state.orders
    ]
    fills = [
        TradeFill(
            day=f"D+{f['day']}", side=f["side"], label=f["label"], qty=f["qty"], price=f["price"], gross=round(f["gross"]),
            fee=round(f["fee"]), realized=None if f["realized"] is None else round(f["realized"]), note=f["note"], memo=f["memo"],
        )
        for f in state.fills
    ]
    common = dict(
        trade_id=play.id, day=play.day, last_day=LAST_DAY, day_label=f"D+{play.day}" if play.day else "D0", resumed=resumed,
        disclosure=quiz.load_question(case).disclosure, orders=orders, fills=fills,
        account=_account(state, bars[play.day].close), disclaimer=TRADE_DISCLAIMER,
    )
    if play.day >= LAST_DAY:
        final = _final(case, window, j0, bars, events, state)
        # 복기용 지표. 진행 중과 같은 첫날부터 계산해야 MACD처럼 과거가 누적되는 값도 그때 본 모양과 같습니다.
        # 다 끝나 실제 가격을 공개한 뒤라 가상 가격으로 바꾸지 않습니다.
        return TradeResponse(**common, final=final, indicators=_indicators([p.close for p in window], final.chart))

    # 여기부터는 오늘까지의 시세만 씁니다. shown에 미래가 들어가지 않는 것이 가림의 핵심입니다 (원칙 4).
    shown = window[: j0 + play.day + 1]
    base = window[j0 - 1].close
    mask = Mask(
        base_close=base / 100,  # 지수 100 대신 가상 가격 10,000원으로 보이게 (지정가와 차트 눈금을 맞춤)
        base_volume=sum(p.volume for p in window[j0 - 60 : j0]) / 60,
        d_index={p.day: k - j0 for k, p in enumerate(window)},
    )
    chart = build_chart(shown, _markers(state, window, j0), mask=mask, show=CHART_SHOW)
    today, yesterday = shown[-1], shown[-2]
    average = sum(p.volume for p in shown[-21:-1]) / 20
    bar = bars[play.day]
    return TradeResponse(
        **common,
        chart=chart,
        indicators=_indicators([p.close * rules.SIM_VIRTUAL_BASE / base for p in shown], chart),
        quote=TradeQuote(
            open=bar.open, high=bar.high, low=bar.low, close=bar.close,
            change_pct=round((today.close / yesterday.close - 1) * 100, 2), volume_ratio=round(today.volume / average, 2),
        ),
    )


def _indicators(closes: list[float], chart) -> list[IndicatorLine]:
    times = [c.time for c in chart.series["day"].candles]
    return [
        IndicatorLine(
            code=code, group=group, name=name,
            points=[IndicatorPoint(time=t, value=round(v, 2)) for t, v in zip(times, values) if v is not None],
        )
        for code, group, name, values in engine.indicator_values(closes, len(times))
    ]


def _final(
    case: StockCheckQuizCase, window: list[Price], j0: int, bars: list[engine.Bar], events: list[dict], state: engine.State
) -> TradeFinal:
    m = engine.metrics(state)
    keep = engine.keep_equity(bars)
    start = float(rules.SIM_CASH)
    return TradeFinal(
        metrics=TradeMetrics(**m),
        benchmarks=[
            SimBenchmark(code="keep", name="첫날 전액 매수 뒤 보유", final_total=round(keep[-1]), return_pct=_pct(keep[-1])),
            SimBenchmark(code="none", name="거래 안 함 (현금만)", final_total=rules.SIM_CASH, return_pct=0.0),
        ],
        equity=[
            TradeEquityPoint(day=f"D+{n}" if n else "D0", total=round(mine), keep=round(other))
            for n, (mine, other) in enumerate(zip([start] + state.equity, [start] + keep))
        ],
        review=[TradeReviewItem(**r) for r in engine.review(state, events, bars, m)],
        base_price=window[j0 - 1].close,
        reveal=QuizReveal(**json.loads(case.reveal_json)["reveal"]),
        chart=build_chart(
            window[j0 - 60 :], _markers(state, window, j0), show=quiz.REVEAL_SHOW
        ),
    )


def _history(ctx: ServiceContext) -> TradeHistoryResponse:
    plays = (
        ctx.db.query(StockCheckTradePlay)
        .filter(StockCheckTradePlay.user_id == ctx.user.id, StockCheckTradePlay.finished_at.isnot(None))
        .order_by(StockCheckTradePlay.finished_at.desc())
        .limit(HISTORY_ROWS)
        .all()
    )
    return TradeHistoryResponse(
        rows=[TradeHistoryRow(finished_at=p.finished_at.date().isoformat(), **json.loads(p.summary_json)) for p in plays]
    )
