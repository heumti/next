"""꾸준함: 주간 목표 · 연습한 날 · 연속 일수 (설계서 §13).

판정과 계산은 모두 코드가 합니다(AI 없음). 연습한 날은 따로 저장하지 않고 결과 기록 시각에서 매번 계산합니다.
따로 저장하면 판 제출과 어긋날 수 있고, 최근 8주치만 읽으면 되어 계산이 가볍기 때문입니다.
"""

from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from .db import GameResult, HabitGoal, utcnow
from .games import GAME_NAMES, NBACK_DEFAULT_LEVEL

RECENT_WEEKS = 8
REST_DAYS = 7  # 이만큼 안 한 게임은 「오래 안 했어요」로 권함 (§16)
LESS_WINDOW_DAYS = 14  # 「적게 했어요」를 세는 기간


def _local_day(dt: datetime, offset: timedelta) -> date:
    # 기록은 UTC로 저장됩니다. 이용자 시간대만큼 옮긴 뒤 날짜를 잘라야 "한국 오전 9시 전 연습이 전날로" 잡히지 않습니다.
    aware = dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    # PostgreSQL은 서버 시간대로 바꿔 돌려줄 수 있어, UTC로 맞춘 뒤 옮깁니다(두 번 옮겨지지 않게).
    return (aware.astimezone(timezone.utc) + offset).date()


def _week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())  # weekday(): 월요일 0 → 주는 월요일에 시작


def _streaks(days: set[date], today: date) -> tuple[int, int]:
    """(현재 연속, 최고 연속). 오늘 아직 안 했으면 어제부터 세어, 오늘 안 했다고 바로 0이 되지 않게 합니다."""
    start = today if today in days else today - timedelta(days=1)
    current = 0
    while start - timedelta(days=current) in days:
        current += 1
    best, run, prev = 0, 0, None
    for d in sorted(days):
        run = run + 1 if prev is not None and d - prev == timedelta(days=1) else 1
        best, prev = max(best, run), d
    return current, best


def summary(db, user_id: int, tz_offset_min: int) -> dict[str, Any]:
    offset = timedelta(minutes=tz_offset_min)
    today = _local_day(utcnow(), offset)
    this_monday = _week_start(today)
    goal_row = db.get(HabitGoal, user_id)
    goal: Optional[int] = goal_row.goal_days if goal_row else None

    # 최고 연속 일수는 전체 기록이 필요하지만, 게임 이름과 날짜 두 칸만 읽으므로 부담이 작습니다.
    rows = db.query(GameResult.game, GameResult.created_at).filter(GameResult.user_id == user_id).all()
    counts: dict[date, int] = {}
    played: dict[str, list[date]] = {}
    for game, stamp in rows:
        d = _local_day(stamp, offset)
        counts[d] = counts.get(d, 0) + 1
        played.setdefault(game, []).append(d)
    days = set(counts)
    current, best = _streaks(days, today)

    this_week = [
        {"date": (this_monday + timedelta(days=i)).isoformat(), "games": counts.get(this_monday + timedelta(days=i), 0)}
        for i in range(7)
    ]
    recent = []
    for w in range(RECENT_WEEKS - 1, -1, -1):  # 오래된 주부터
        monday = this_monday - timedelta(weeks=w)
        n = sum(1 for i in range(7) if monday + timedelta(days=i) in days)
        recent.append({"week_start": monday.isoformat(), "days": n, "met": goal is not None and n >= goal})
    return {
        "goal_days": goal,
        "today": today.isoformat(),
        "today_games": counts.get(today, 0),
        "this_week": this_week,
        "week_days": recent[-1]["days"],
        "streak": current,
        "best_streak": best,
        "recent_weeks": recent,
        "recommend": _recommend(db, user_id, played, today),
    }


def _recommend(db, user_id: int, played: dict[str, list[date]], today: date) -> Optional[dict[str, Any]]:
    """오늘 해 볼 게임 하나 (§16). 점수가 아니라 횟수·날짜로만 고릅니다.

    게임마다 난이도와 점수 기준이 달라 「점수가 가장 낮은 게임」은 공정한 비교가 아니기 때문입니다.
    오늘 이미 한 게임은 빼서, 추천 게임을 한 판 하면 다음 게임으로 넘어가게 합니다.
    """
    candidates = [g for g in GAME_NAMES if today not in played.get(g, [])]
    if not candidates:
        return None
    pick: Optional[dict[str, Any]] = None
    fresh = [g for g in candidates if g not in played]
    if fresh:
        pick = {"game": fresh[0], "reason": "new", "days": None, "count": None}
    else:
        last = {g: max(played[g]) for g in candidates}
        # 같은 조건이면 더 오래전에 한 게임, 그다음 GAME_NAMES 순서(min은 앞의 것을 고름)로 매번 같은 결과가 나오게.
        oldest = min(candidates, key=lambda g: last[g])
        gap = (today - last[oldest]).days
        if gap >= REST_DAYS:
            pick = {"game": oldest, "reason": "rest", "days": gap, "count": None}
        else:
            since = today - timedelta(days=LESS_WINDOW_DAYS - 1)  # 오늘 포함 14일
            recent = {g: sum(1 for d in played[g] if d >= since) for g in candidates}
            least = min(candidates, key=lambda g: (recent[g], last[g]))
            pick = {"game": least, "reason": "less", "days": None, "count": recent[least]}
    pick["level"] = _nback_level(db, user_id) if pick["game"] == "nback" else None
    return pick


def _nback_level(db, user_id: int) -> int:
    """마지막 기억 짝 찾기 판이 권한 단계. 없으면 그 판의 단계, 기록이 없으면 기본 단계."""
    row = (
        db.query(GameResult.details)
        .filter(GameResult.user_id == user_id, GameResult.game == "nback")
        .order_by(GameResult.created_at.desc())
        .first()
    )
    if row is None:
        return NBACK_DEFAULT_LEVEL
    details = row[0] or {}
    return details.get("next_level") or details.get("level") or NBACK_DEFAULT_LEVEL


def set_goal(db, user_id: int, goal_days: Optional[int]) -> None:
    row = db.get(HabitGoal, user_id)
    if row is None:
        db.add(HabitGoal(user_id=user_id, goal_days=goal_days, updated_at=utcnow()))
    else:
        row.goal_days, row.updated_at = goal_days, utcnow()
    db.flush()  # 같은 요청 안에서 바로 summary가 새 목표를 읽게
