"""선택 참여 리더보드 (설계서 §15).

스스로 참여를 켠 사람끼리만 별명과 점수로 순위를 매깁니다. 이름·아이디는 다루지 않습니다:
서비스 DB에는 user_id 숫자만 있고, 포털 코어 DB(회원 이름)는 서비스가 읽을 수 없기 때문입니다(restriction.md).
비교 기준(같은 게임·단계, 사람별 최고 점수, 너무 빠른 판 제외)은 §14 위치 구간과 같습니다.
"""

from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException

from .db import GameResult, Profile, utcnow
from .habit import _local_day, _week_start
from .standing import _excluded

TOP_N = 10


def profile(db, user_id: int) -> dict[str, Any]:
    row = db.get(Profile, user_id)
    return {"nickname": row.nickname if row else None, "leaderboard_on": bool(row and row.leaderboard_on)}


def set_profile(db, user_id: int, nickname: str, on: bool) -> dict[str, Any]:
    key = nickname.lower()  # 영문 대소문자만 다른 별명(Kim/kim)은 같은 별명으로 봅니다
    taken = db.query(Profile).filter(Profile.nickname_key == key, Profile.user_id != user_id).first()
    if taken is not None:
        raise HTTPException(status_code=409, detail="이미 쓰는 별명이에요. 다른 별명을 골라 주세요.")
    row = db.get(Profile, user_id)
    if row is None:
        row = Profile(user_id=user_id)
        db.add(row)
    row.nickname, row.nickname_key, row.leaderboard_on, row.updated_at = nickname, key, on, utcnow()
    db.flush()
    return profile(db, user_id)


def _aware(dt: datetime) -> datetime:
    # SQLite는 시간대 없이 돌려주므로 저장할 때의 UTC를 붙여 비교합니다.
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _week_start_utc(offset: timedelta) -> datetime:
    """이용자 지역의 이번 주 월요일 0시를 UTC 시각으로. 「이번 주」 카드(§13)와 같은 주 경계를 씁니다."""
    monday = _week_start(_local_day(utcnow(), offset))
    return datetime(monday.year, monday.month, monday.day, tzinfo=timezone.utc) - offset


def board(db, user_id: int, game: str, level: Optional[int], tz_offset_min: int,
          period: str = "all") -> dict[str, Any]:
    offset = timedelta(minutes=tz_offset_min)
    # 이번 주 순위: 매주 새로 시작해, 예전에 높은 점수를 낸 사람이 계속 위에 남지 않게(§15-9).
    since = _week_start_utc(offset) if period == "week" else None
    # 참여를 켠 사람만 순위에 넣습니다. 끈 사람은 계산에서도 빠져, 남의 순위에 영향을 주지 않습니다.
    names = {p.user_id: p.nickname for p in db.query(Profile).filter(Profile.leaderboard_on.is_(True))}
    best: dict[int, tuple[int, datetime]] = {}  # user_id → (최고 점수, 그 점수를 처음 낸 시각)
    if names:
        rows = db.query(GameResult.user_id, GameResult.score, GameResult.details, GameResult.flags,
                        GameResult.created_at).filter(GameResult.game == game,
                                                      GameResult.user_id.in_(list(names)))
        for uid, score, details, flags, at in rows:
            if level is not None and (details or {}).get("level") != level:
                continue
            if _excluded(flags) or (details or {}).get("adaptive"):  # 자동 단계 판은 순위에서 뺌(§17-4)
                continue
            at = _aware(at)
            if since is not None and at < since:
                continue
            cur = best.get(uid)
            # 더 높은 점수, 또는 같은 점수를 더 먼저 낸 기록을 남깁니다(동점은 먼저 낸 사람이 위).
            if cur is None or score > cur[0] or (score == cur[0] and at < cur[1]):
                best[uid] = (score, at)
    ranked = sorted(best.items(), key=lambda kv: (-kv[1][0], kv[1][1], names[kv[0]]))
    entries = [
        {"rank": i + 1, "nickname": names[uid], "score": score,
         "achieved_on": _local_day(at, offset).isoformat(), "is_me": uid == user_id}
        for i, (uid, (score, at)) in enumerate(ranked[:TOP_N])
    ]
    me = None
    for i, (uid, (score, _)) in enumerate(ranked):
        if uid == user_id:
            # gap: 바로 위 사람과의 점수 차이(1위면 없음). 0이면 같은 점수인데 먼저 낸 사람이 위인 경우입니다.
            me = {"rank": i + 1, "score": score, "gap": None if i == 0 else ranked[i - 1][1][0] - score}
            break
    # user_id는 응답에 넣지 않습니다(별명·점수·날짜만).
    return {"game": game, "level": level, "period": period, "entries": entries, "me": me,
            "participants": len(ranked)}
