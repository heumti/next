"""쉼 화분 저장·판정 (설계서 §13). 규칙(garden.py)과 기록(db.py)을 이어 '지금 화분 상태'를 만든다.

대기 시간·하루 횟수는 화면이 아니라 여기서, 저장된 물 준 시각으로 판정한다.
→ 새로고침이나 창을 여러 개 열어 버튼을 다시 눌러도 방울이 늘지 않는다.
"""

import math
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import garden as g
from .clock import KST
from .db import GardenPot, GardenWater, service_session


@dataclass
class PotState:
    pot_no: int
    seed_kind: str
    # 꽃 id는 늘 보낸다: 화면이 자라는 모습을 꽃마다 다르게 그려야 해서다(잎 모양을 보고 추측하는 재미).
    # 무작위 씨앗은 만개 전까지 이름만 None으로 숨긴다.
    flower: str
    flower_name: Optional[str]
    drops: int
    stage: g.Stage
    cheer: str  # 화분 아래 응원 글귀
    meaning: Optional[str]  # 꽃말: 만개했을 때만 (마지막 선물로 보여 준다)
    meaning_line: Optional[str]


@dataclass
class CollectionItem:
    flower: str
    first_bloomed_on: date
    count: int


@dataclass
class GardenSnapshot:
    pot: Optional[PotState]
    today_waters: int
    retry_after_sec: int
    collection: list[CollectionItem]
    badges: list[g.Badge]
    message: str


@dataclass
class Outcome:
    ok: bool
    reason: Optional[str]
    snapshot: GardenSnapshot
    stage_up: bool = False
    new_badges: list[g.Badge] = field(default_factory=list)


def _utc_naive(dt: datetime) -> datetime:
    # SQLite는 시간대를 저장하지 않으므로, 저장·비교는 모두 '시간대 없는 UTC'로 맞춘다.
    return dt.astimezone(timezone.utc).replace(tzinfo=None)


def _kst_day(utc_naive: datetime) -> date:
    return utc_naive.replace(tzinfo=timezone.utc).astimezone(KST).date()


def _active_pot(session: Session, user_id: int) -> Optional[GardenPot]:
    return (
        session.query(GardenPot)
        .filter(GardenPot.user_id == user_id, GardenPot.collected_at.is_(None))
        .order_by(GardenPot.pot_no.desc())
        .first()
    )


def _drops(session: Session, pot: GardenPot) -> int:
    n = session.query(func.count(GardenWater.id)).filter(GardenWater.pot_id == pot.id).scalar() or 0
    return min(n, g.BLOOM_DROPS)


def _today_waters(session: Session, user_id: int, today: date) -> int:
    return (
        session.query(func.count(GardenWater.id))
        .filter(GardenWater.user_id == user_id, GardenWater.day == today)
        .scalar()
        or 0
    )


def _last_watered(session: Session, user_id: int) -> Optional[datetime]:
    return session.query(func.max(GardenWater.watered_at)).filter(GardenWater.user_id == user_id).scalar()


def _retry_after(last: Optional[datetime], now: datetime) -> int:
    if last is None:
        return 0
    passed = (_utc_naive(now) - last).total_seconds()
    return max(0, math.ceil(g.COOLDOWN_SEC - passed))


def _first_bloomed(session: Session, user_id: int) -> dict[str, tuple[date, int]]:
    rows = (
        session.query(GardenPot.flower, func.min(GardenPot.collected_at), func.count(GardenPot.id))
        .filter(GardenPot.user_id == user_id, GardenPot.collected_at.is_not(None))
        .group_by(GardenPot.flower)
        .all()
    )
    return {flower: (_kst_day(first), count) for flower, first, count in rows}


def _snapshot(session: Session, user_id: int, now: datetime, message: Optional[str] = None) -> GardenSnapshot:
    today = now.date()
    pot_row = _active_pot(session, user_id)
    today_waters = _today_waters(session, user_id, today)
    last = _last_watered(session, user_id)
    retry = _retry_after(last, now)
    bloomed = _first_bloomed(session, user_id)

    pot = None
    if pot_row is not None:
        drops = _drops(session, pot_row)
        stage = g.stage_of(drops)
        name_hidden = pot_row.seed_kind == "random" and stage.index < g.BLOOM_STAGE
        bloomed_now = stage.index == g.BLOOM_STAGE
        flower = g.FLOWERS[pot_row.flower]
        pot = PotState(
            pot_no=pot_row.pot_no,
            seed_kind=pot_row.seed_kind,
            flower=pot_row.flower,
            flower_name=None if name_hidden else flower.name,
            drops=drops,
            stage=stage,
            cheer=g.cheer_for(user_id, pot_row.pot_no, drops),
            meaning=flower.meaning if bloomed_now else None,
            meaning_line=flower.line if bloomed_now else None,
        )

    if message is None:
        if pot is None:
            message = g.pick_message(today, "no_pot")
        elif pot.stage.index == g.BLOOM_STAGE:
            message = g.bloom_message(pot.flower_name or "")
        elif today_waters >= g.DAILY_LIMIT:
            message = g.pick_message(today, "daily_limit")
        elif today_waters == 0 and last is not None and (today - _kst_day(last)).days >= g.WELCOME_BACK_DAYS:
            message = g.pick_message(today, "welcome_back")
        elif today_waters == 0:
            message = g.pick_message(today, "first_today")
        elif retry > 0:
            message = g.pick_message(today, "cooldown")
        else:
            message = g.pick_message(today, "growing")

    return GardenSnapshot(
        pot=pot,
        today_waters=today_waters,
        retry_after_sec=retry,
        collection=[
            CollectionItem(flower, day, count)
            for flower, (day, count) in sorted(bloomed.items(), key=lambda kv: (kv[1][0], kv[0]))
        ],
        badges=g.badges_for({flower: day for flower, (day, _) in bloomed.items()}),
        message=message,
    )


def get_garden(user_id: int, now: datetime, core_database_url: Optional[str] = None) -> GardenSnapshot:
    with service_session(core_database_url) as session:
        return _snapshot(session, user_id, now)


def plant(
    user_id: int, now: datetime, seed: str, flower: Optional[str], core_database_url: Optional[str] = None
) -> Outcome:
    """새 화분 심기. 무작위면 여기서 꽃을 정해 저장한다 (한 사람이 키우는 화분은 하나뿐)."""
    try:
        with service_session(core_database_url) as session:
            if _active_pot(session, user_id) is not None:
                return Outcome(False, "pot_exists", _snapshot(session, user_id, now))
            last_no = session.query(func.max(GardenPot.pot_no)).filter(GardenPot.user_id == user_id).scalar() or 0
            pot_no = last_no + 1
            if seed == "random":
                flower = g.pick_random_flower(user_id, pot_no, set(_first_bloomed(session, user_id)))
            session.add(
                GardenPot(user_id=user_id, pot_no=pot_no, seed_kind=seed, flower=flower, planted_at=_utc_naive(now))
            )
            session.flush()  # 방금 심은 화분이 아래 상태 계산에 보이도록 DB에 먼저 보낸다
            return Outcome(True, None, _snapshot(session, user_id, now))
    except IntegrityError:
        # 두 요청이 같은 화분 번호로 동시에 심으려 한 경우: 먼저 심은 쪽을 따른다.
        return Outcome(False, "pot_exists", get_garden(user_id, now, core_database_url))


def water(user_id: int, now: datetime, core_database_url: Optional[str] = None) -> Outcome:
    """물 한 방울. 막히면 오류가 아니라 이유(reason)를 담아 돌려준다."""
    today = now.date()
    try:
        with service_session(core_database_url) as session:
            pot = _active_pot(session, user_id)
            if pot is None:
                return Outcome(False, "no_pot", _snapshot(session, user_id, now))
            before = g.stage_of(_drops(session, pot))
            if before.index == g.BLOOM_STAGE:
                return Outcome(False, "bloomed", _snapshot(session, user_id, now))
            done_today = _today_waters(session, user_id, today)
            if done_today >= g.DAILY_LIMIT:
                return Outcome(False, "daily_limit", _snapshot(session, user_id, now))
            if _retry_after(_last_watered(session, user_id), now) > 0:
                return Outcome(False, "cooldown", _snapshot(session, user_id, now))

            session.add(
                GardenWater(user_id=user_id, pot_id=pot.id, day=today, seq=done_today + 1, watered_at=_utc_naive(now))
            )
            session.flush()
            after = g.stage_of(_drops(session, pot))
            stage_up = after.index > before.index
            # 단계가 오른 순간에는 그 단계 인사를 한다 (만개는 _snapshot이 꽃 이름으로 인사).
            message = g.STAGE_UP.get(after.index) if stage_up else None
            return Outcome(True, None, _snapshot(session, user_id, now, message), stage_up=stage_up)
    except IntegrityError:
        # 거의 동시에 두 번 눌러 같은 seq를 쓰려다 막힌 쪽: 다른 쪽 물이 이미 들어갔으니 대기 중으로 답한다.
        return Outcome(False, "cooldown", get_garden(user_id, now, core_database_url))


def collect(user_id: int, now: datetime, core_database_url: Optional[str] = None) -> Outcome:
    """만개한 화분을 도감에 담는다. 이번에 새로 생긴 뱃지를 함께 돌려준다."""
    with service_session(core_database_url) as session:
        pot = _active_pot(session, user_id)
        if pot is None:
            return Outcome(False, "no_pot", _snapshot(session, user_id, now))
        if _drops(session, pot) < g.BLOOM_DROPS:
            return Outcome(False, "not_bloomed", _snapshot(session, user_id, now))
        before = {b.id for b in g.badges_for({f: d for f, (d, _) in _first_bloomed(session, user_id).items()})}
        name = g.FLOWERS[pot.flower].name
        pot.collected_at = _utc_naive(now)
        session.flush()
        snap = _snapshot(session, user_id, now, f"{g.subject(name)} 도감에 담겼어요. 새 씨앗을 심어 볼까요?")
        return Outcome(True, None, snap, new_badges=[b for b in snap.badges if b.id not in before])
