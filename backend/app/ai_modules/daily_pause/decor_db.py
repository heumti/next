"""쉼 포인트 계산과 장식 교환·놓기·옮기기·돌리기 (설계서 §17). 규칙은 decor.py, 기록은 db.py.

잔액·가진 장식·놓은 개수 판정은 모두 여기서 저장된 기록으로 한다 → 화면을 조작해도 모자란 포인트로 교환하거나
남의 장식을 옮기거나 6개보다 많이 놓을 수 없다.

§17-11부터 장식은 '자리'가 아니라 '가진 장식 하나하나'(GardenDecorPiece) 단위로 저장한다.
옛 표(교환·자리·위치·모양)에 남은 기록은 읽을 때 새 표로 옮긴다 (_migrate).
"""

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import decor as dc
from . import garden as g
from .db import (
    GardenDecorLayout,
    GardenDecorOwned,
    GardenDecorPiece,
    GardenDecorPos,
    GardenDecorPose,
    GardenPot,
    GardenWater,
    service_session,
)
from .garden_db import _first_bloomed, _utc_naive


@dataclass(frozen=True)
class Points:
    earned: int
    spent: int

    @property
    def balance(self) -> int:
        # 규칙(받는 포인트)을 나중에 낮추면 음수가 될 수 있어 0 아래로는 보이지 않게 한다 (교환도 막힌다).
        return max(0, self.earned - self.spent)


@dataclass(frozen=True)
class Piece:
    """가진 장식 하나. id가 0이면 아직 새 표로 옮기지 않은 옛 기록이다 (전시 카드 그리기에만 쓰임)."""

    id: int
    decor_id: str
    placed: bool
    place_seq: int
    x: int
    y: int
    flip: bool
    angle: int

    @property
    def kind(self) -> str:
        return dc.DECOR_BY_ID[self.decor_id].kind


@dataclass
class DecorState:
    points: Points
    pieces: list[Piece] = field(default_factory=list)  # 놓은 것(그리는 순서) 먼저, 그다음 안 놓은 것(번호 순)

    @property
    def placed(self) -> list[Piece]:
        return [p for p in self.pieces if p.placed]

    def owned_count(self, decor_id: str) -> int:
        return sum(1 for p in self.pieces if p.decor_id == decor_id)


@dataclass(frozen=True)
class DecorOutcome:
    ok: bool
    # points_short / decor_max / decor_full / decor_not_owned / decor_not_placed / duplicate
    reason: Optional[str]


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
    """교환에 쓴 포인트 = 옛 교환 표의 합 + 새 표의 합 (옛 표에서 옮긴 줄은 새 표에 0으로 적혀 두 번 세지 않는다)."""
    old = session.query(func.coalesce(func.sum(GardenDecorOwned.price), 0)).filter(GardenDecorOwned.user_id == user_id)
    new = session.query(func.coalesce(func.sum(GardenDecorPiece.price), 0)).filter(GardenDecorPiece.user_id == user_id)
    return old.scalar() + new.scalar()


# ---------- 옛 기록 옮기기 (§17-11) ----------
def _legacy_pieces(session: Session, user_id: int) -> list[dict]:
    """옛 표에 있는데 아직 새 표로 옮기지 않은 장식. 자리에 놓여 있던 장식은 그 자리의 위치·모양을 그대로 가져온다."""
    moved = {
        oid
        for (oid,) in session.query(GardenDecorPiece.origin_owned_id)
        .filter(GardenDecorPiece.user_id == user_id, GardenDecorPiece.origin_owned_id.isnot(None))
        .all()
    }
    owned_rows = (
        session.query(GardenDecorOwned)
        .filter(GardenDecorOwned.user_id == user_id)
        .order_by(GardenDecorOwned.seq)
        .all()
    )
    pending = [r for r in owned_rows if r.id not in moved and r.decor_id in dc.DECOR_BY_ID]
    if not pending:
        return []
    layout = session.get(GardenDecorLayout, user_id)
    pos = session.get(GardenDecorPos, user_id)
    pose = session.get(GardenDecorPose, user_id)
    out = []
    for r in pending:
        kind = dc.DECOR_BY_ID[r.decor_id].kind
        placed = layout is not None and getattr(layout, kind) == r.decor_id
        flip = bool(getattr(pose, f"{kind}_flip")) if pose and placed else False
        angle = (getattr(pose, f"{kind}_angle") or 0) % 360 if pose and placed else 0
        x, y = (getattr(pos, f"{kind}_x"), getattr(pos, f"{kind}_y")) if pos and placed else (None, None)
        if x is None or y is None:
            x, y = dc.DEFAULT_POS[kind]
        x, y = dc.clamp_pos(kind, x, y, angle)
        out.append(
            dict(
                origin_owned_id=r.id, decor_id=r.decor_id, placed=placed,
                # 예전 그림은 흙 위 → 화분 옆 → 하늘 순서로 그렸다. 같은 순서를 지킨다.
                place_seq=dc.KINDS.index(kind) + 1 if placed else 0,
                x=x, y=y, flip=flip, angle=angle, acquired_at=r.acquired_at,
            )
        )
    return out


def _migrate(session: Session, user_id: int, now: datetime) -> None:
    rows = _legacy_pieces(session, user_id)
    for d in rows:
        session.add(GardenDecorPiece(user_id=user_id, seq=None, price=0, updated_at=_utc_naive(now), **d))
    if rows:
        session.flush()  # 같은 옛 줄을 두 번 옮기려 하면 여기서 유일 조건이 막는다


def _to_piece(r: GardenDecorPiece) -> Piece:
    kind = dc.DECOR_BY_ID[r.decor_id].kind
    angle = (r.angle or 0) % 360
    # 범위 규칙이 나중에 좁아져도 그림 밖으로 나가지 않게, 읽을 때도 (각도에 맞는) 범위 안으로 맞춘다.
    x, y = dc.clamp_pos(kind, r.x, r.y, angle)
    return Piece(r.id, r.decor_id, bool(r.placed), r.place_seq or 0, x, y, bool(r.flip), angle)


def pieces_of(session: Session, user_id: int) -> list[Piece]:
    """가진 장식 전부. 아직 옮기지 않은 옛 기록도 (번호 0으로) 함께 보여 준다 → 전시 카드는 쓰지 않고 읽기만 한다."""
    rows = session.query(GardenDecorPiece).filter(GardenDecorPiece.user_id == user_id).all()
    pieces = [_to_piece(r) for r in rows if r.decor_id in dc.DECOR_BY_ID]
    pieces += [
        Piece(0, d["decor_id"], d["placed"], d["place_seq"], d["x"], d["y"], d["flip"], d["angle"])
        for d in _legacy_pieces(session, user_id)
    ]
    placed = sorted((p for p in pieces if p.placed), key=lambda p: (p.place_seq, p.id))
    stored = sorted((p for p in pieces if not p.placed), key=lambda p: p.id)
    return placed + stored


def _state(session: Session, user_id: int) -> DecorState:
    return DecorState(Points(earned(session, user_id), _spent(session, user_id)), pieces_of(session, user_id))


def get_decor_in_session(session: Session, user_id: int, now: Optional[datetime] = None) -> DecorState:
    """이미 열린 DB 세션을 재사용해 장식 상태를 읽는다 (원격 DB 왕복 최소화)."""
    try:
        _migrate(session, user_id, now or datetime.now(timezone.utc))
    except IntegrityError:
        session.rollback()
    return _state(session, user_id)


def get_decor(user_id: int, core_database_url: Optional[str] = None, now: Optional[datetime] = None) -> DecorState:
    """장식 상태. 먼저 옛 기록을 옮겨 두어, 화면이 받는 장식 번호로 바로 옮기기·돌리기를 할 수 있게 한다."""
    try:
        with service_session(core_database_url) as session:
            _migrate(session, user_id, now or datetime.now(timezone.utc))
    except IntegrityError:
        pass  # 다른 요청이 같은 순간에 먼저 옮겼다. 아래에서 옮겨진 기록을 읽으면 된다.
    with service_session(core_database_url) as session:
        return _state(session, user_id)


def _next_place_seq(session: Session, user_id: int) -> int:
    top = session.query(func.max(GardenDecorPiece.place_seq)).filter(GardenDecorPiece.user_id == user_id).scalar()
    return (top or 0) + 1


def _mine(session: Session, user_id: int, piece_id: int) -> Optional[GardenDecorPiece]:
    row = session.get(GardenDecorPiece, piece_id)
    return row if row is not None and row.user_id == user_id and row.decor_id in dc.DECOR_BY_ID else None


def _start_pos(session: Session, user_id: int, kind: str, exclude_id: Optional[int] = None) -> tuple[int, int]:
    """처음 놓일 곳: 같은 모양이 이미 몇 개 놓였는지 세어 그만큼 비켜 놓는다."""
    same = sum(1 for p in pieces_of(session, user_id) if p.placed and p.kind == kind and p.id != exclude_id)
    return dc.start_pos(kind, same)


def buy(user_id: int, now: datetime, decor_id: str, core_database_url: Optional[str] = None) -> DecorOutcome:
    """장식 교환. 같은 장식은 6개까지. 놓은 장식이 6개보다 적으면 바로 놓는다 (교환하고 또 놓기를 누르는 번거로움을 줄인다)."""
    item = dc.DECOR_BY_ID[decor_id]
    try:
        with service_session(core_database_url) as session:
            _migrate(session, user_id, now)
            st = _state(session, user_id)
            if st.owned_count(decor_id) >= dc.MAX_PER_DECOR:
                return DecorOutcome(False, "decor_max")
            if st.points.balance < item.price:
                return DecorOutcome(False, "points_short")
            # 교환 번호는 옛 표와 이어서 센다 → 옛 표만 쓰던 사람도 번호가 겹치지 않는다.
            old_seq = session.query(func.max(GardenDecorOwned.seq)).filter(GardenDecorOwned.user_id == user_id).scalar()
            new_seq = session.query(func.max(GardenDecorPiece.seq)).filter(GardenDecorPiece.user_id == user_id).scalar()
            seq = max(old_seq or 0, new_seq or 0) + 1
            place_now = len(st.placed) < dc.MAX_PLACED
            x, y = _start_pos(session, user_id, item.kind)
            session.add(
                GardenDecorPiece(
                    user_id=user_id, seq=seq, decor_id=decor_id, price=item.price, origin_owned_id=None,
                    placed=place_now, place_seq=_next_place_seq(session, user_id) if place_now else 0,
                    x=x, y=y, flip=False, angle=0, acquired_at=_utc_naive(now), updated_at=_utc_naive(now),
                )
            )
            session.flush()  # 유일 조건(같은 교환 번호)을 여기서 먼저 확인한다
            return DecorOutcome(True, None)
    except IntegrityError:
        # 거의 동시에 두 번 교환하려다 막힌 쪽: 다른 쪽 교환만 인정한다 (잔액이 두 번 빠지지 않는다).
        return DecorOutcome(False, "duplicate")


def place(
    user_id: int, now: datetime, piece_id: int, placed: bool, core_database_url: Optional[str] = None
) -> DecorOutcome:
    """장식 놓기(placed=True) 또는 빼기. 빼도 위치·모양은 남고, 다시 놓으면 맨 위에 그려진다."""
    with service_session(core_database_url) as session:
        row = _mine(session, user_id, piece_id)
        if row is None:
            return DecorOutcome(False, "decor_not_owned")
        if placed and not row.placed:
            count = (
                session.query(func.count(GardenDecorPiece.id))
                .filter(GardenDecorPiece.user_id == user_id, GardenDecorPiece.placed.is_(True))
                .scalar()
            )
            if count >= dc.MAX_PLACED:
                return DecorOutcome(False, "decor_full")
            row.place_seq = _next_place_seq(session, user_id)
        row.placed = placed
        row.updated_at = _utc_naive(now)
        return DecorOutcome(True, None)


def move(
    user_id: int, now: datetime, piece_id: int, x: Optional[int], y: Optional[int], core_database_url: Optional[str] = None
) -> DecorOutcome:
    """놓은 장식 옮기기(x, y) 또는 제자리로(둘 다 None). 둘 중 하나만 None인 요청은 스키마가 이미 막았다.
    제자리로는 위치와 모양(뒤집기·각도)을 함께 처음으로 돌린다 (§17-10)."""
    with service_session(core_database_url) as session:
        row = _mine(session, user_id, piece_id)
        if row is None:
            return DecorOutcome(False, "decor_not_owned")
        if not row.placed:
            return DecorOutcome(False, "decor_not_placed")
        kind = dc.DECOR_BY_ID[row.decor_id].kind
        if x is None or y is None:
            row.x, row.y = _start_pos(session, user_id, kind, exclude_id=row.id)
            row.flip, row.angle = False, 0
        else:
            # 화면이 보낸 값은 믿지 않고, 지금 각도에서 잘리지 않는 범위 안으로 맞춘다.
            row.x, row.y = dc.clamp_pos(kind, x, y, row.angle or 0)
        row.updated_at = _utc_naive(now)
        return DecorOutcome(True, None)


def pose(
    user_id: int, now: datetime, piece_id: int, flip: bool, angle: int, core_database_url: Optional[str] = None
) -> DecorOutcome:
    """놓은 장식 좌우 반전·회전 (§17-10). 돌린 뒤 지금 위치가 잘리면 범위 안으로 옮겨 저장한다."""
    with service_session(core_database_url) as session:
        row = _mine(session, user_id, piece_id)
        if row is None:
            return DecorOutcome(False, "decor_not_owned")
        if not row.placed:
            return DecorOutcome(False, "decor_not_placed")
        kind = dc.DECOR_BY_ID[row.decor_id].kind
        row.flip, row.angle = flip, angle % 360
        row.x, row.y = dc.clamp_pos(kind, row.x, row.y, row.angle)
        row.updated_at = _utc_naive(now)
        return DecorOutcome(True, None)
