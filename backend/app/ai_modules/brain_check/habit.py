"""꾸준함: 주간 목표 · 연습한 날 · 연속 일수 (설계서 §13).

판정과 계산은 모두 코드가 합니다(AI 없음). 연습한 날은 따로 저장하지 않고 결과 기록 시각에서 매번 계산합니다.
따로 저장하면 판 제출과 어긋날 수 있고, 최근 8주치만 읽으면 되어 계산이 가볍기 때문입니다.
"""

from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from .db import GameResult, HabitGoal, utcnow

RECENT_WEEKS = 8


def _local_day(dt: datetime, offset: timedelta) -> date:
    # 기록은 UTC로 저장됩니다. 이용자 시간대만큼 옮긴 뒤 날짜를 잘라야 "한국 오전 9시 전 연습이 전날로" 잡히지 않습니다.
    aware = dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    return (aware + offset).date()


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

    # 최고 연속 일수는 전체 기록이 필요하지만, 날짜 칸 하나만 읽으므로 부담이 작습니다.
    stamps = [r[0] for r in db.query(GameResult.created_at).filter(GameResult.user_id == user_id).all()]
    counts: dict[date, int] = {}
    for s in stamps:
        d = _local_day(s, offset)
        counts[d] = counts.get(d, 0) + 1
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
    }


def set_goal(db, user_id: int, goal_days: Optional[int]) -> None:
    row = db.get(HabitGoal, user_id)
    if row is None:
        db.add(HabitGoal(user_id=user_id, goal_days=goal_days, updated_at=utcnow()))
    else:
        row.goal_days, row.updated_at = goal_days, utcnow()
    db.flush()  # 같은 요청 안에서 바로 summary가 새 목표를 읽게
