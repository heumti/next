"""쉼 포인트 계산과 장식 교환·놓기 (설계서 §17). 규칙은 decor.py, 기록은 db.py.

잔액·가진 장식·자리 판정은 모두 여기서 저장된 기록으로 한다 → 화면을 조작해도 모자란 포인트로 교환하거나
안 가진 장식을 놓을 수 없다.
"""

from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import decor as dc
from . import garden as g
from .db import GardenDecorLayout, GardenDecorOwned, GardenPot, GardenWater, service_session
from .garden_db import _first_bloomed, _utc_naive


@dataclass(frozen=True)
class Points:
    earned: int
    spent: int

    @property
    def balance(self) -> int:
        # 규칙(받는 포인트)을 나중에 낮추면 음수가 될 수 있어 0 아래로는 보이지 않게 한다 (교환도 막힌다).
        return max(0, self.earned - self.spent)


@dataclass
class DecorState:
    points: Points
    owned: set[str]
    layout: dict[str, Optional[str]] = field(default_factory=dict)  # 자리 → 장식 id (비면 None)


@dataclass(frozen=True)
class DecorOutcome:
    ok: bool
    reason: Optional[str]  # points_short / decor_owned / decor_not_owned / duplicate


def _pot_drops(session: Session, user_id: int) -> list[int]:
    """그 사람의 모든 화분(키우는 중 + 도감에 담은 것)의 방울 수. 물을 한 번도 안 준 화분은 0."""
    counts = dict(
        session.query(GardenWater.pot_id, func.count(GardenWater.id))
        .filter(GardenWater.user_id == user_id)
        .group_by(GardenWater.pot_id)
        .all()
    )
    pot_ids = [pid for (pid,) in session.query(GardenPot.id).filter(GardenPot.user_id == user_id).all()]
    return [counts.get(pid, 0) for pid in pot_ids]


def earned(session: Session, user_id: int) -> int:
    badges = g.badges_for({f: d for f, (d, _) in _first_bloomed(session, user_id).items()})
    return dc.earned_points(_pot_drops(session, user_id), badges)


def _spent(session: Session, user_id: int) -> int:
    return session.query(func.coalesce(func.sum(GardenDecorOwned.price), 0)).filter(GardenDecorOwned.user_id == user_id).scalar()


def _owned(session: Session, user_id: int) -> set[str]:
    rows = session.query(GardenDecorOwned.decor_id).filter(GardenDecorOwned.user_id == user_id).all()
    return {d for (d,) in rows}


def layout_of(session: Session, user_id: int, owned: Optional[set[str]] = None) -> dict[str, Optional[str]]:
    """놓은 장식. 표에서 빠진 장식이나 (있을 수 없지만) 안 가진 장식은 비운 것으로 본다."""
    row = session.get(GardenDecorLayout, user_id)
    owned = _owned(session, user_id) if owned is None else owned
    out: dict[str, Optional[str]] = {}
    for slot in dc.SLOTS:
        did = getattr(row, slot) if row else None
        ok = did in dc.DECOR_BY_ID and did in owned and dc.DECOR_BY_ID[did].slot == slot
        out[slot] = did if ok else None
    return out


def _state(session: Session, user_id: int) -> DecorState:
    owned = _owned(session, user_id)
    return DecorState(Points(earned(session, user_id), _spent(session, user_id)), owned, layout_of(session, user_id, owned))


def get_decor(user_id: int, core_database_url: Optional[str] = None) -> DecorState:
    with service_session(core_database_url) as session:
        return _state(session, user_id)


def _set_slot(session: Session, user_id: int, slot: str, decor_id: Optional[str], now: datetime) -> None:
    row = session.get(GardenDecorLayout, user_id)
    if row is None:
        row = GardenDecorLayout(user_id=user_id, updated_at=_utc_naive(now))
        session.add(row)
    setattr(row, slot, decor_id)
    row.updated_at = _utc_naive(now)


def buy(user_id: int, now: datetime, decor_id: str, core_database_url: Optional[str] = None) -> DecorOutcome:
    """장식 교환. 그 자리가 비어 있으면 바로 놓는다 (교환하고 또 놓기를 누르는 번거로움을 줄인다)."""
    item = dc.DECOR_BY_ID[decor_id]
    try:
        with service_session(core_database_url) as session:
            st = _state(session, user_id)
            if decor_id in st.owned:
                return DecorOutcome(False, "decor_owned")
            if st.points.balance < item.price:
                return DecorOutcome(False, "points_short")
            seq = (session.query(func.max(GardenDecorOwned.seq)).filter(GardenDecorOwned.user_id == user_id).scalar() or 0) + 1
            session.add(
                GardenDecorOwned(user_id=user_id, seq=seq, decor_id=decor_id, price=item.price, acquired_at=_utc_naive(now))
            )
            session.flush()  # 유일 조건(같은 seq·같은 장식)을 여기서 먼저 확인한다
            if st.layout[item.slot] is None:
                _set_slot(session, user_id, item.slot, decor_id, now)
            return DecorOutcome(True, None)
    except IntegrityError:
        # 거의 동시에 두 번 교환하려다 막힌 쪽: 다른 쪽 교환만 인정한다 (잔액이 두 번 빠지지 않는다).
        return DecorOutcome(False, "duplicate")


def place(user_id: int, now: datetime, slot: str, decor_id: Optional[str], core_database_url: Optional[str] = None) -> DecorOutcome:
    """자리에 장식 놓기(decor_id) 또는 빼기(None). 자리와 장식 종류가 맞는지는 요청 스키마가 이미 확인했다."""
    with service_session(core_database_url) as session:
        if decor_id is not None and decor_id not in _owned(session, user_id):
            return DecorOutcome(False, "decor_not_owned")
        _set_slot(session, user_id, slot, decor_id, now)
        return DecorOutcome(True, None)
