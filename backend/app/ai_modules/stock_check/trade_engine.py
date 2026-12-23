"""실전 매매 체결 엔진 (§21-3). DB·네트워크·AI를 쓰지 않는 순수 계산이라 pytest로 규칙을 하나씩 확인할 수 있습니다.

입력: 주문·취소 목록(events)과 가상 가격 일봉(bars[n] = D+n, bars[0] = 공시일) → 출력: 그날 종가까지의 계좌 상태.
같은 목록이면 늘 같은 결과라서, 체결 내역을 저장하지 않고 필요할 때마다 처음부터 다시 계산합니다.

일봉만으로는 하루 안에서 고가와 저가 중 무엇이 먼저였는지 알 수 없습니다.
그런 곳은 모두 이용자에게 불리한 쪽으로 정합니다. 연습 결과가 실제보다 좋아 보이면 잘못된 자신감을 주기 때문입니다.
"""

import math
from dataclasses import dataclass, field
from typing import Optional

from . import rules

TICK = 10  # 호가 단위 (가상 1주가 1만 원 근처라 10원으로 고정)
VOLUME_LIMIT = 0.10  # 하루 거래량 중 내가 체결할 수 있는 최대 비율
LOCK_PCT = 29.0  # 하루 종일 한 가격이고 이만큼 움직였으면 상·하한가에 잠긴 날로 봄
KIND_NAME = {"market": "시장가", "limit": "지정가", "stop": "조건부", "trailing": "추적 손절"}


@dataclass(frozen=True)
class Bar:
    open: int
    high: int
    low: int
    close: int
    volume: float  # 가상 주식 수로 바꾼 거래량


@dataclass
class Order:
    id: str
    day: int  # 주문을 낸 날. 다음 거래일부터 유효
    side: str
    kind: str
    qty: int
    price: Optional[int] = None
    trail_pct: Optional[float] = None
    splits: int = 1
    gtc: bool = False
    stop_pct: Optional[float] = None
    take_pct: Optional[float] = None
    memo: str = ""
    group: str = ""  # 함께 건 손절·익절 묶음. 한쪽이 체결되면 다른 쪽 수량도 줄어듦
    label: str = ""
    remaining: int = 0
    splits_left: int = 1
    peak: int = 0  # 추적 손절용: 주문한 날 종가와 그 뒤 고가 중 최고
    status: str = "open"
    note: str = ""

    @property
    def trigger(self) -> Optional[int]:
        """지정가·조건 가격. 추적 손절은 지금까지의 고점에서 계산합니다."""
        if self.kind == "trailing":
            return tick_down(self.peak * (1 - self.trail_pct / 100))
        return self.price


@dataclass
class State:
    cash: float = float(rules.SIM_CASH)
    shares: int = 0
    cost_basis: float = 0.0  # 보유분 원가 (매수 수수료 포함)
    realized: float = 0.0
    fees: float = 0.0
    traded: float = 0.0
    orders: list[Order] = field(default_factory=list)
    fills: list[dict] = field(default_factory=list)
    equity: list[float] = field(default_factory=list)  # D+1부터 그날 종가 기준
    unprotected_days: list[int] = field(default_factory=list)  # 손절 주문 없이 보유한 채 끝난 날
    held_days: int = 0

    def open_orders(self, side: Optional[str] = None) -> list[Order]:
        return [o for o in self.orders if o.status == "open" and side in (None, o.side)]


def tick_down(value: float) -> int:
    # 부동소수 오차(예: 9299.9999999)로 한 호가 더 내려가지 않게 아주 작은 값을 더합니다
    return max(TICK, math.floor(value / TICK + 1e-9) * TICK)


def tick_up(value: float) -> int:
    return max(TICK, math.ceil(value / TICK - 1e-9) * TICK)


# ---------------- 예약 금액·수량 ----------------
def reserve_price(order: Order, close: int) -> int:
    """매수 주문이 묶어 두는 1주 값. 시장가는 오늘 종가에 1호가를 더해 어림합니다."""
    return order.price if order.price is not None else close + TICK


def reserved_cash(state: State, close: int) -> float:
    return sum(o.remaining * reserve_price(o, close) * (1 + rules.SIM_BUY_COST) for o in state.open_orders("buy"))


def reserved_qty(state: State) -> int:
    """매도 주문이 묶어 둔 수량. 함께 건 손절·익절은 둘 중 하나만 체결되므로 한 번만 셉니다."""
    groups: dict[str, int] = {}
    for o in state.open_orders("sell"):
        key = o.group or o.id
        groups[key] = max(groups.get(key, 0), o.remaining)
    return sum(groups.values())


# ---------------- 하루 체결 ----------------
def _touch(o: Order, bar: Bar) -> Optional[tuple[int, int]]:
    """이 주문이 오늘 체결될 (순서, 가격). 순서 0 = 시가, 1 = 장중. 닿지 않으면 None."""
    if o.kind == "market":
        phase, price = 0, bar.open
    else:
        want = o.trigger
        # 가격이 내려와야 체결되는 주문: 지정가 매수, 손절·추적 손절 매도 / 올라가야 체결: 지정가 매도, 돌파 매수
        falling = (o.side == "buy") == (o.kind == "limit")
        if (bar.open <= want) if falling else (bar.open >= want):
            phase, price = 0, bar.open
        elif (bar.low <= want) if falling else (bar.high >= want):
            phase, price = 1, want
        else:
            return None
    if o.kind != "limit":
        # 지정가가 아니면 원하는 값에 딱 체결된다는 보장이 없어 1호가 불리하게 (그날 고가·저가 안에서)
        price = min(price + TICK, bar.high) if o.side == "buy" else max(price - TICK, bar.low)
    return phase, price


def _close_order(o: Order, status: str, note: str = "") -> None:
    o.status = status
    if note:
        o.note = note


def _run_day(state: State, n: int, bars: list[Bar]) -> None:
    bar, prev = bars[n], bars[n - 1]
    move = (bar.close / prev.close - 1) * 100
    locked = bar.high == bar.low and abs(move) >= LOCK_PCT
    volume_left = math.floor(bar.volume * VOLUME_LIMIT)
    sellable = state.shares  # 오늘 산 주식이 예전에 걸어 둔 매도 주문에 팔리지 않게 아침 수량까지만
    todays = state.open_orders()

    touched = [(o, t) for o in todays if (t := _touch(o, bar)) is not None]
    # 장중에 여러 주문이 닿으면: 매수 먼저, 매도는 손절 계열 먼저 (불리한 쪽 가정)
    touched.sort(key=lambda x: (x[1][0], x[0].side == "sell", x[0].kind == "limit"))
    for o, (_phase, price) in touched:
        if o.status != "open":
            continue
        if locked and (o.side == "buy") == (move > 0):
            o.note = "상한가에 잠겨 살 수 없었습니다." if o.side == "buy" else "하한가에 잠겨 팔 수 없었습니다."
            continue
        want = math.ceil(o.remaining / o.splits_left)
        qty, note = want, ""
        if qty > volume_left:
            qty, note = volume_left, "거래량이 적어 일부만 체결됐습니다."
        if o.side == "buy":
            affordable = math.floor(state.cash / (price * (1 + rules.SIM_BUY_COST)))
            if qty > affordable:
                qty, note = affordable, "가격이 올라 현금으로 살 수 있는 만큼만 체결됐습니다."
        elif qty > sellable:
            qty, note = sellable, "보유 수량까지만 체결됐습니다."
        if qty <= 0:
            o.note = "거래량이나 현금·보유 수량이 모자라 체결되지 않았습니다."
            continue
        _fill(state, o, n, qty, price, note)
        volume_left -= qty
        if o.side == "sell":
            sellable -= qty

    for o in todays:  # 하루가 끝난 뒤 정리
        if o.status != "open":
            continue
        if o.kind == "market":
            o.splits_left -= 1
            if o.splits_left == 0:
                _close_order(o, "expired")
        elif not o.gtc:
            _close_order(o, "expired", o.note or "하루가 지나 자동 취소됐습니다.")
        o.peak = max(o.peak, bar.high)
    if state.shares == 0:
        for o in state.open_orders("sell"):
            _close_order(o, "cancelled", "보유 주식이 없어 취소됐습니다.")

    state.equity.append(state.cash + state.shares * bar.close)
    if state.shares:
        state.held_days += 1
        if not any(is_protective(o) for o in state.open_orders("sell")):
            state.unprotected_days.append(n)


def is_protective(o: Order) -> bool:
    return o.side == "sell" and o.kind in ("stop", "trailing")


def _fill(state: State, o: Order, n: int, qty: int, price: int, note: str) -> None:
    gross = qty * price
    realized = None
    if o.side == "buy":
        fee = gross * rules.SIM_BUY_COST
        state.cash -= gross + fee
        state.cost_basis += gross + fee
        state.shares += qty
    else:
        fee = gross * rules.SIM_SELL_COST
        cost = state.cost_basis * qty / state.shares  # 평균 단가 방식
        realized = gross - fee - cost
        state.cash += gross - fee
        state.cost_basis -= cost
        state.shares -= qty
        state.realized += realized
    state.fees += fee
    state.traded += gross
    o.remaining -= qty
    o.note = note or o.note
    if o.remaining == 0:
        _close_order(o, "filled")
    state.fills.append({"order_id": o.id, "day": n, "side": o.side, "label": o.label, "qty": qty, "price": price,
                        "gross": gross, "fee": fee, "realized": realized, "note": note, "memo": o.memo})

    if o.side == "sell" and o.group:
        for other in state.open_orders("sell"):
            if other.group == o.group and other is not o:
                other.remaining = max(0, other.remaining - qty)
                if other.remaining == 0:
                    _close_order(other, "cancelled", "함께 건 주문이 체결돼 취소됐습니다.")
    if o.side == "buy" and (o.stop_pct or o.take_pct):
        group = f"{o.id}-{n}"
        if o.stop_pct:
            _add_child(state, group, "s", n, qty, "stop", tick_down(price * (1 - o.stop_pct / 100)), "손절(함께 건 주문)")
        if o.take_pct:
            _add_child(state, group, "t", n, qty, "limit", tick_up(price * (1 + o.take_pct / 100)), "익절(함께 건 주문)")


def _add_child(state: State, group: str, suffix: str, n: int, qty: int, kind: str, price: int, label: str) -> None:
    state.orders.append(Order(id=f"{group}{suffix}", day=n, side="sell", kind=kind, qty=qty, price=price, gtc=True,
                              group=group, label=label, remaining=qty))


# ---------------- 다시 계산 ----------------
def _apply(state: State, event: dict, close: int) -> None:
    if "cancel" in event:
        target = next((o for o in state.orders if o.id == event["cancel"] and o.status == "open"), None)
        if target:
            _close_order(target, "cancelled", "직접 취소했습니다.")
        return
    o = Order(**event)
    o.remaining, o.splits_left, o.peak = o.qty, o.splits, close
    if not o.label:
        if o.kind == "stop":
            o.label = "손절(조건부 매도)" if o.side == "sell" else "돌파 매수"
        elif o.kind == "trailing":
            o.label = "추적 손절"
        else:
            o.label = f"{KIND_NAME[o.kind]} {'매수' if o.side == 'buy' else '매도'}"
        if o.splits > 1:
            o.label += f" {o.splits}일 분할"
    state.orders.append(o)


def replay(events: list[dict], bars: list[Bar], day: int) -> State:
    """D+day 종가까지 체결하고, 그날 낸 주문까지 걸어 둔 상태."""
    state = State()
    for n in range(day + 1):
        if n:
            _run_day(state, n, bars)
        for e in events:
            if e["day"] == n:
                _apply(state, e, bars[n].close)
    return state


# ---------------- 지표 ----------------
def ema(values: list[float], days: int) -> list[float]:
    """지수이동평균: 최근 값에 더 큰 무게를 두는 평균. MACD 계산에 씁니다."""
    k, out = 2 / (days + 1), []
    for v in values:
        out.append(v if not out else out[-1] + k * (v - out[-1]))
    return out


def indicator_values(closes: list[float], count: int) -> list[tuple[str, str, str, list[Optional[float]]]]:
    """(코드, 묶음, 이름, 최근 count일 값). 그날까지의 종가만 쓰므로 미래가 섞이지 않습니다."""
    ends = range(len(closes) - count + 1, len(closes) + 1)
    bands = [rules.bollinger(closes[:e]) for e in ends]
    macd = [a - b for a, b in zip(ema(closes, 12), ema(closes, 26))]
    rows = [(f"ma{d}", "ma", f"{d}일선", [rules.moving_average(closes[:e], d) for e in ends]) for d in (5, 20, 60)]
    return rows + [
        ("bb_upper", "bb", "볼린저 상단", [b and b[2] for b in bands]),
        ("bb_lower", "bb", "볼린저 하단", [b and b[0] for b in bands]),
        ("rsi", "rsi", "RSI(14)", [rules.rsi(closes[:e]) for e in ends]),
        ("macd", "macd", "MACD", macd[-count:]),
        ("macd_signal", "macd", "MACD 시그널", ema(macd, 9)[-count:]),
    ]


# ---------------- 끝난 뒤 평가 ----------------
def keep_equity(bars: list[Bar]) -> list[float]:
    """비교 기준: 첫날 시가에 전액 매수하고 끝까지 보유."""
    price = min(bars[1].open + TICK, bars[1].high)
    qty = math.floor(rules.SIM_CASH / (price * (1 + rules.SIM_BUY_COST)))
    cash = rules.SIM_CASH - qty * price * (1 + rules.SIM_BUY_COST)
    return [cash + qty * b.close for b in bars[1:]]


def metrics(state: State) -> dict:
    results = [f["realized"] for f in state.fills if f["side"] == "sell"]
    wins, losses = [r for r in results if r > 0], [r for r in results if r <= 0]
    total = state.equity[-1]
    return {
        "final_total": round(total), "return_pct": round((total / rules.SIM_CASH - 1) * 100, 2),
        "max_drawdown_pct": rules.max_drawdown_pct(state.equity),
        "turnover_pct": round(state.traded / rules.SIM_CASH * 100, 1), "fees": round(state.fees),
        "sells": len(results), "wins": len(wins),
        "win_rate": round(len(wins) / len(results) * 100, 1) if results else None,
        "avg_win": round(sum(wins) / len(wins)) if wins else None,
        "avg_loss": round(sum(losses) / len(losses)) if losses else None,
    }


UNPROTECTED_MIN_DAYS = 5  # 손절 주문 없이 이만큼 보유하면 알려 줌 (임시값)
OVERTRADE_PCT = 400.0  # 20거래일 동안 자금의 4배 넘게 사고팔면 (임시값)


def review(state: State, events: list[dict], bars: list[Bar], m: dict) -> list[dict]:
    """매매 점검: 잘잘못을 매기지 않고, 기록에서 확인되는 사실만 짧게 보여 줍니다 (코드 고정 문구)."""
    out = []

    def add(code: str, text: str) -> None:
        out.append({"code": code, "text": text})

    if not state.fills:
        add("no_trade", "체결된 거래가 없습니다. 지켜보기로 한 이유가 끝까지 맞았는지 차트에서 돌아보세요.")
        return out
    if len(state.unprotected_days) >= UNPROTECTED_MIN_DAYS:
        add("no_stop", f"보유한 {state.held_days}일 중 {len(state.unprotected_days)}일은 손절 주문 없이 끝났습니다.")
    by_id = {o.id: o for o in state.orders}
    for e in events:
        target = by_id.get(e.get("cancel", ""))
        if not (target and is_protective(target)):
            continue
        after = min((b.low for b in bars[e["day"] + 1:]), default=None)
        # 추적 손절은 취소한 뒤 고점 갱신이 멈추므로 취소한 날의 발동 가격과 비교됩니다
        if after is not None and after <= target.trigger:
            add("stop_removed", f"D+{e['day']}에 취소한 손절 가격({target.trigger:,}원)에 그 뒤 주가가 닿았습니다.")
            break
    if m["avg_win"] and m["avg_loss"] and -m["avg_loss"] > m["avg_win"]:
        add("small_wins", f"평균 손실({-m['avg_loss']:,}원)이 평균 이익({m['avg_win']:,}원)보다 컸습니다. 승률이 높아도 손익은 나빠질 수 있습니다.")
    if m["turnover_pct"] > OVERTRADE_PCT:
        add("overtrade", f"자금의 {m['turnover_pct'] / 100:.1f}배를 사고팔아 비용으로 {m['fees']:,}원을 썼습니다.")
    orders = [e for e in events if "cancel" not in e]
    blank = sum(not e["memo"] for e in orders)
    if blank:
        add("no_memo", f"주문 {len(orders)}건 중 {blank}건은 이유를 적지 않았습니다. 이유가 있어야 결과와 비교해 볼 수 있습니다.")
    return out
