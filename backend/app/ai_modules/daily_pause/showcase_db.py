"""쉼 화분 전시관 저장·조회 (설계서 §15).

지키는 것
- 켠 사람만 목록에 나온다. 끄면 그 즉시 빠진다.
- 응답에 user_id·포털 아이디를 싣지 않는다. 다른 사람을 가리킬 때는 무작위 showcase_id만 쓴다.
- 하트는 (누른 사람, 주인, 한국 날짜)마다 한 번. DB의 유일 조건이 동시에 두 번 눌러도 하나만 남긴다.
- 화분 단계·꽃·뱃지는 garden_db와 같은 계산을 다시 쓴다 → 내 화면과 전시관이 서로 다르게 보이지 않는다.
"""

import secrets
from dataclasses import dataclass
from datetime import date, datetime
from typing import Optional

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import garden as g
from . import showcase as rules
from .db import GardenHeart, GardenShowcase, GardenWater, service_session
from .decor_db import pieces_of
from .garden_db import _active_pot, _current_pot_style, _drops, _first_bloomed, _utc_naive


@dataclass(frozen=True)
class MyShowcase:
    is_on: bool
    showcase_id: Optional[str]
    nickname: Optional[str]
    flowers: list[str]
    hearts_total: int
    hearts_today: int


@dataclass(frozen=True)
class ShowcasePot:
    stage: int
    stage_name: str
    flower: str  # 그림용 꽃 id (내 화면과 같은 규칙: 이름만 숨김)
    flower_name: Optional[str]


@dataclass(frozen=True)
class ShowcaseCard:
    showcase_id: str
    nickname: str
    pot: Optional[ShowcasePot]  # 비어 있으면 「잠시 쉬는 중」
    pot_style: str
    decor_pieces: list  # 놓은 장식(decor_db.Piece)만, 그리는 순서대로 (§17-11)
    flowers: list[str]
    badge_count: int
    book_count: int
    hearts: int
    hearted_today: bool
    is_mine: bool


@dataclass(frozen=True)
class SetOutcome:
    ok: bool
    reason: Optional[str]


@dataclass(frozen=True)
class HeartOutcome:
    ok: bool
    reason: Optional[str]
    hearts: int
    hearted_today: bool


def _flowers(row: GardenShowcase) -> list[str]:
    return [f for f in (row.flowers or "").split(",") if f]


def _hearts_total(session: Session, owner_id: int) -> int:
    return session.query(func.count(GardenHeart.id)).filter(GardenHeart.owner_id == owner_id).scalar() or 0


def get_mine_in_session(session: Session, user_id: int, today: date) -> MyShowcase:
    """이미 열린 DB 세션을 재사용해 내 전시 설정과 받은 하트 수를 조회한다."""
    row = session.get(GardenShowcase, user_id)
    total = _hearts_total(session, user_id)
    today_n = (
        session.query(func.count(GardenHeart.id))
        .filter(GardenHeart.owner_id == user_id, GardenHeart.day == today)
        .scalar()
        or 0
    )
    if row is None:
        return MyShowcase(False, None, None, [], total, today_n)
    return MyShowcase(row.is_on, row.showcase_id, row.nickname, _flowers(row), total, today_n)


def get_mine(user_id: int, today: date, core_database_url: Optional[str] = None) -> MyShowcase:
    """내 전시 설정과 받은 하트 수. 한 번도 켜지 않았으면 꺼진 빈 설정."""
    with service_session(core_database_url) as session:
        return get_mine_in_session(session, user_id, today)


def set_showcase(
    user_id: int,
    now: datetime,
    is_on: bool,
    nickname: Optional[str],
    flowers: list[str],
    core_database_url: Optional[str] = None,
) -> SetOutcome:
    """전시 켜기·끄기, 별명·대표 꽃 바꾸기. nickname이 None이면 저장된 별명을 그대로 쓴다."""
    try:
        with service_session(core_database_url) as session:
            row = session.get(GardenShowcase, user_id)
            name = rules.normalize(nickname) if nickname is not None else (row.nickname if row else None)

            # 별명은 켤 때 꼭 있어야 하고, 새로 적었다면 끌 때도 규칙을 지켜야 한다(나중에 켜면 그대로 쓰이므로).
            if name is None or name == "":
                if is_on:
                    return SetOutcome(False, "nickname_invalid")
            else:
                reason = rules.check_nickname(name)
                if reason:
                    return SetOutcome(False, reason)
                key = rules.nickname_key(name)
                taken = (
                    session.query(GardenShowcase.user_id)
                    .filter(GardenShowcase.nickname_key == key, GardenShowcase.user_id != user_id)
                    .first()
                )
                if taken:
                    return SetOutcome(False, "nickname_taken")

            # 대표 꽃은 도감에 실제로 담은 꽃만 (화면이 보낸 목록을 그대로 믿지 않는다)
            collected = set(_first_bloomed(session, user_id))
            if any(f not in collected for f in flowers):
                return SetOutcome(False, "flower_not_collected")

            stamp = _utc_naive(now)
            if row is None:
                row = GardenShowcase(
                    user_id=user_id,
                    # 추측할 수 없는 문자열: 순서대로 매긴 번호면 다른 사람 전시를 차례로 찔러 볼 수 있다.
                    showcase_id=secrets.token_urlsafe(9),
                    created_at=stamp,
                )
                session.add(row)
            row.nickname = name or None
            row.nickname_key = rules.nickname_key(name) if name else None
            row.is_on = is_on
            row.flowers = ",".join(flowers)
            row.updated_at = stamp
            return SetOutcome(True, None)
    except IntegrityError:
        # 두 사람이 거의 동시에 같은 별명을 저장하려 한 경우: DB 유일 조건이 늦은 쪽을 막는다.
        return SetOutcome(False, "nickname_taken")


def _card(session: Session, row: GardenShowcase, viewer_id: int, today: date, hearts: int) -> ShowcaseCard:
    uid = row.user_id
    bloomed = _first_bloomed(session, uid)
    badges = g.badges_for({flower: day for flower, (day, _) in bloomed.items()})
    pot_row = _active_pot(session, uid)
    pot = None
    if pot_row is not None:
        stage = g.stage_of(_drops(session, pot_row))
        hidden = pot_row.seed_kind == "random" and stage.index < g.BLOOM_STAGE
        pot = ShowcasePot(
            stage=stage.index,
            stage_name=stage.name,
            flower=pot_row.flower,
            flower_name=None if hidden else g.FLOWERS[pot_row.flower].name,
        )
    hearted = (
        session.query(GardenHeart.id).filter_by(viewer_id=viewer_id, owner_id=uid, day=today).first() is not None
    )
    return ShowcaseCard(
        showcase_id=row.showcase_id,
        nickname=row.nickname or "",
        pot=pot,
        pot_style=_current_pot_style(session, uid, badges),
        # 전시관은 읽기만 하므로 옛 기록을 옮기지 않고, 옮기기 전 기록도 그대로 그려 준다.
        decor_pieces=[p for p in pieces_of(session, uid) if p.placed],
        # 도감에서 빠지는 일은 없지만, 꽃 표가 바뀌어 없는 id가 남았을 때를 대비해 걸러 준다.
        flowers=[f for f in _flowers(row) if f in bloomed],
        badge_count=len(badges),
        book_count=len(bloomed),
        hearts=hearts,
        hearted_today=hearted,
        is_mine=uid == viewer_id,
    )


def list_showcases(
    viewer_id: int, today: date, sort: str, page: int, core_database_url: Optional[str] = None
) -> tuple[list[ShowcaseCard], bool]:
    """켜진 전시 목록 한 쪽과 다음 쪽이 있는지.

    정렬 열쇠(하트 수·마지막 물 준 시각)는 묶음 조회 두 번으로 한꺼번에 구하고,
    화분 그림에 필요한 자세한 계산은 이번 쪽에 보일 카드에만 한다.
    """
    with service_session(core_database_url) as session:
        rows = session.query(GardenShowcase).filter(GardenShowcase.is_on.is_(True)).all()
        if not rows:
            return [], False
        ids = [r.user_id for r in rows]
        hearts = dict(
            session.query(GardenHeart.owner_id, func.count(GardenHeart.id))
            .filter(GardenHeart.owner_id.in_(ids))
            .group_by(GardenHeart.owner_id)
            .all()
        )
        last = dict(
            session.query(GardenWater.user_id, func.max(GardenWater.watered_at))
            .filter(GardenWater.user_id.in_(ids))
            .group_by(GardenWater.user_id)
            .all()
        )
        oldest = datetime.min

        def recent_key(r: GardenShowcase):
            # 최근에 물 준 정원 먼저, 물을 준 적이 없으면 전시를 최근에 바꾼 순서
            return (last.get(r.user_id) or oldest, r.updated_at)

        if sort == "hearts":
            rows.sort(key=lambda r: (hearts.get(r.user_id, 0), recent_key(r)), reverse=True)
        else:
            rows.sort(key=recent_key, reverse=True)

        start = page * rules.PAGE_SIZE
        chunk = rows[start : start + rules.PAGE_SIZE]
        cards = [_card(session, r, viewer_id, today, hearts.get(r.user_id, 0)) for r in chunk]
        return cards, start + rules.PAGE_SIZE < len(rows)


def give_heart(viewer_id: int, now: datetime, showcase_id: str, core_database_url: Optional[str] = None) -> HeartOutcome:
    """응원 하트 한 번. 막히면 오류가 아니라 이유를 돌려준다."""
    today = now.date()
    try:
        with service_session(core_database_url) as session:
            row = session.query(GardenShowcase).filter_by(showcase_id=showcase_id).one_or_none()
            # 꺼진 전시는 없는 것과 똑같이 답한다: 꺼졌다는 사실도 남에게 알려 주지 않으려고.
            if row is None or not row.is_on:
                return HeartOutcome(False, "not_found", 0, False)
            owner = row.user_id
            if owner == viewer_id:
                return HeartOutcome(False, "own", _hearts_total(session, owner), False)
            done = session.query(GardenHeart.id).filter_by(viewer_id=viewer_id, owner_id=owner, day=today).first()
            if done:
                return HeartOutcome(False, "already", _hearts_total(session, owner), True)
            session.add(GardenHeart(viewer_id=viewer_id, owner_id=owner, day=today, created_at=_utc_naive(now)))
            session.flush()
            return HeartOutcome(True, None, _hearts_total(session, owner), True)
    except IntegrityError:
        # 거의 동시에 두 번 누른 경우: 먼저 들어간 한 개만 인정한다.
        with service_session(core_database_url) as session:
            row = session.query(GardenShowcase).filter_by(showcase_id=showcase_id).one()
            return HeartOutcome(False, "already", _hearts_total(session, row.user_id), True)
