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
from .db import GardenDecorLayout, GardenDecorOwned, GardenDecorPos, GardenDecorPose, GardenPot, GardenWater, service_session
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
    positions: dict[str, Optional[tuple[int, int]]] = field(default_factory=dict)  # 자리 → 옮겨 둔 (x, y) (기본 위치면 None)
    poses: dict[str, tuple[bool, int]] = field(default_factory=dict)  # 자리 → (좌우 반전, 각도)


@dataclass(frozen=True)
class DecorOutcome:
    ok: bool
    reason: Optional[str]  # points_short / decor_owned / decor_not_owned / decor_slot_empty / duplicate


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


def poses_of(session: Session, user_id: int) -> dict[str, tuple[bool, int]]:
    """자리마다 (좌우 반전, 각도 0~359). 기록이 없으면 뒤집지 않음·0도."""
    row = session.get(GardenDecorPose, user_id)
    out: dict[str, tuple[bool, int]] = {}
    for slot in dc.SLOTS:
        flip = bool(getattr(row, f"{slot}_flip")) if row else False
        angle = (getattr(row, f"{slot}_angle") or 0) % 360 if row else 0
        out[slot] = (flip, angle)
    return out


def positions_of(
    session: Session, user_id: int, poses: Optional[dict[str, tuple[bool, int]]] = None
) -> dict[str, Optional[tuple[int, int]]]:
    """옮겨 둔 위치. 범위 규칙이 나중에 좁아져도 그림 밖으로 나가지 않게 읽을 때도 (각도에 맞는) 범위 안으로 맞춘다."""
    poses = poses_of(session, user_id) if poses is None else poses
    row = session.get(GardenDecorPos, user_id)
    out: dict[str, Optional[tuple[int, int]]] = {}
    for slot in dc.SLOTS:
        x, y = (getattr(row, f"{slot}_x"), getattr(row, f"{slot}_y")) if row else (None, None)
        out[slot] = dc.clamp_pos(slot, x, y, poses[slot][1]) if x is not None and y is not None else None
    return out


def _save_pos(session: Session, user_id: int, slot: str, xy: Optional[tuple[int, int]], now: datetime) -> None:
    row = session.get(GardenDecorPos, user_id)
    if row is None:
        row = GardenDecorPos(user_id=user_id, updated_at=_utc_naive(now))
        session.add(row)
    setattr(row, f"{slot}_x", xy[0] if xy else None)
    setattr(row, f"{slot}_y", xy[1] if xy else None)
    row.updated_at = _utc_naive(now)


def _save_pose(session: Session, user_id: int, slot: str, flip: bool, angle: int, now: datetime) -> None:
    row = session.get(GardenDecorPose, user_id)
    if row is None:
        row = GardenDecorPose(user_id=user_id, updated_at=_utc_naive(now))
        session.add(row)
    setattr(row, f"{slot}_flip", flip)
    setattr(row, f"{slot}_angle", angle % 360)
    row.updated_at = _utc_naive(now)


def _state(session: Session, user_id: int) -> DecorState:
    owned = _owned(session, user_id)
    poses = poses_of(session, user_id)
    return DecorState(
        Points(earned(session, user_id), _spent(session, user_id)),
        owned,
        layout_of(session, user_id, owned),
        positions_of(session, user_id, poses),
        poses,
    )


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


def move(
    user_id: int, now: datetime, slot: str, x: Optional[int], y: Optional[int], core_database_url: Optional[str] = None
) -> DecorOutcome:
    """놓은 장식 옮기기(x, y) 또는 제자리로(둘 다 None). 둘 중 하나만 None인 요청은 스키마가 이미 막았다.
    제자리로는 위치와 모양(뒤집기·각도)을 함께 처음으로 돌린다 (§17-10)."""
    with service_session(core_database_url) as session:
        if layout_of(session, user_id)[slot] is None:
            return DecorOutcome(False, "decor_slot_empty")
        if x is None or y is None:
            _save_pos(session, user_id, slot, None, now)
            _save_pose(session, user_id, slot, False, 0, now)
            return DecorOutcome(True, None)
        angle = poses_of(session, user_id)[slot][1]
        # 화면이 보낸 값은 믿지 않고, 지금 각도에서 잘리지 않는 범위 안으로 맞춘다.
        _save_pos(session, user_id, slot, dc.clamp_pos(slot, x, y, angle), now)
        return DecorOutcome(True, None)


def pose(
    user_id: int, now: datetime, slot: str, flip: bool, angle: int, core_database_url: Optional[str] = None
) -> DecorOutcome:
    """놓은 장식 좌우 반전·회전 (§17-10). 돌린 뒤 지금 위치(기본 위치 포함)가 잘리면 범위 안으로 옮겨 저장한다."""
    with service_session(core_database_url) as session:
        if layout_of(session, user_id)[slot] is None:
            return DecorOutcome(False, "decor_slot_empty")
        _save_pose(session, user_id, slot, flip, angle, now)
        row = session.get(GardenDecorPos, user_id)
        stored = (getattr(row, f"{slot}_x"), getattr(row, f"{slot}_y")) if row else (None, None)
        current = stored if None not in stored else dc.DEFAULT_POS[slot]
        fitted = dc.clamp_pos(slot, current[0], current[1], angle)
        if fitted != tuple(current) or None not in stored:
            _save_pos(session, user_id, slot, fitted, now)
        return DecorOutcome(True, None)
