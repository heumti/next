"""종합 모의 세트와 성장 그래프 (설계서 §11).

세트 = 6개 게임을 정해진 순서로 한 번씩. 게임 한 판 한 판은 평소와 같은 GameSession/GameResult로 저장하고,
GameSession.config["set_id"]로 어느 세트에 속하는지만 표시합니다. 그래서 세트 안의 게임도 기록·해설·성장 그래프에 그대로 남습니다.
"""

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException

from . import games, progress
from .db import GameResult, GameSession, GameSet, utcnow

SET_ORDER = ["nback", "rule", "stroop", "rotation", "hanoi", "digits"]
COMPETENCY = {
    "nback": "작업기억",
    "rule": "규칙 추론",
    "stroop": "주의력",
    "rotation": "공간지각",
    "hanoi": "계획",
    "digits": "기억폭",
}
SET_TTL = timedelta(hours=24)  # 시작 후 24시간이 지나면 만료(며칠에 걸쳐 나눠 하면 같은 컨디션의 기록이 아니게 되므로)
GROWTH_LIMIT = 30
SET_NOT_FOUND = "세트 기록을 찾을 수 없습니다."
EXPIRED_NOTICE_DAYS = 7  # 시간이 지나 끝난 세트를 홈에서 알려 주는 기간


def _aware(dt: datetime) -> datetime:
    # SQLite는 시간대 정보를 저장하지 않아 읽으면 시간대 없는 값이 옵니다. 저장할 때 UTC였으므로 UTC로 붙여 비교합니다.
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _refresh(s: GameSet) -> str:
    """진행 중인데 24시간이 지났으면 만료로 바꿉니다(따로 정리 작업을 돌리지 않고 읽을 때 판단)."""
    if s.status == "in_progress" and utcnow() - _aware(s.created_at) > SET_TTL:
        s.status = "expired"
    return s.status


def latest_nback_level(db, user_id: int) -> int:
    rows = (
        db.query(GameResult.details)
        .filter(GameResult.user_id == user_id, GameResult.game == "nback")
        .order_by(GameResult.created_at.desc(), GameResult.id.desc())
        .limit(1)
        .all()
    )
    return (rows[0][0].get("level") if rows else None) or games.NBACK_DEFAULT_LEVEL


def _set_sessions(db, s: GameSet) -> list[GameSession]:
    # 세트 소속은 config(JSON) 안에 있어 SQL로 거르기 번거로우므로, 세트 시작 뒤 그 사용자의 판만 읽어 파이썬에서 거릅니다.
    db.flush()  # 방금 바꾼 submitted 값이 아래 조회에 반영되게
    rows = (
        db.query(GameSession)
        .filter(GameSession.user_id == s.user_id, GameSession.created_at >= s.created_at)
        .order_by(GameSession.created_at.asc())
        .all()
    )
    return [r for r in rows if r.config.get("set_id") == s.id]


def done_games(db, s: GameSet) -> dict[str, str]:
    """{게임: 제출한 세션 id}"""
    return {r.game: r.id for r in _set_sessions(db, s) if r.submitted}


def next_game(done: dict[str, str]) -> Optional[str]:
    return next((g for g in SET_ORDER if g not in done), None)


def get_set(db, set_id: str, user_id: int) -> GameSet:
    # 남의 세트도 "없음"과 똑같이 답합니다(있다는 사실이 새지 않게).
    s = db.query(GameSet).filter(GameSet.id == set_id, GameSet.user_id == user_id).one_or_none()
    if s is None:
        raise HTTPException(status_code=404, detail=SET_NOT_FOUND)
    _refresh(s)
    return s


def start_set(db, user_id: int, nback_level: Optional[int]) -> dict[str, Any]:
    # 진행 중인 세트가 있으면 이용자가 그만둔 것으로 봅니다. 화면은 「새로 시작」 전에 한 번 확인을 받습니다.
    # 시간이 지나 끝난 세트(expired)와 구분해 replaced로 둡니다. 홈의 "세트가 만료됐어요" 안내는 expired에만 띄웁니다.
    for old in db.query(GameSet).filter(GameSet.user_id == user_id, GameSet.status == "in_progress").all():
        old.status = "replaced"
    s = GameSet(
        id=uuid.uuid4().hex,
        user_id=user_id,
        nback_level=nback_level or latest_nback_level(db, user_id),
        status="in_progress",
    )
    db.add(s)
    db.flush()
    return _status_payload(db, s)


def _status_payload(db, s: GameSet) -> dict[str, Any]:
    done = done_games(db, s)
    return {
        "set_id": s.id,
        "order": SET_ORDER,
        "nback_level": s.nback_level,
        "done": [g for g in SET_ORDER if g in done],
        "next_game": next_game(done),
        "status": s.status,
        "expires_at": (_aware(s.created_at) + SET_TTL).isoformat(),
    }


def status(db, user_id: int) -> dict[str, Any]:
    current = None
    for s in (
        db.query(GameSet)
        .filter(GameSet.user_id == user_id, GameSet.status == "in_progress")
        .order_by(GameSet.created_at.desc())
        .all()
    ):
        if _refresh(s) == "in_progress" and current is None:
            current = _status_payload(db, s)
    finished = (
        db.query(GameSet)
        .filter(GameSet.user_id == user_id, GameSet.status == "done")
        .order_by(GameSet.completed_at.desc())
        .limit(10)
        .all()
    )
    # 진행 중인 세트가 없고, 가장 최근 세트가 24시간이 지나 끝났다면 홈에서 알려 줍니다.
    # 아무 말 없이 「이어 하기」가 사라지면 이용자가 오류로 오해하기 쉬워서입니다.
    last_expired = None
    if current is None:
        # 이용자가 「새로 시작」으로 그만둔 세트(replaced)는 빼고 가장 최근 세트를 봅니다.
        latest = (
            db.query(GameSet)
            .filter(GameSet.user_id == user_id, GameSet.status != "replaced")
            .order_by(GameSet.created_at.desc())
            .first()
        )
        if latest is not None and _refresh(latest) == "expired":
            expired_at = _aware(latest.created_at) + SET_TTL
            if utcnow() - expired_at <= timedelta(days=EXPIRED_NOTICE_DAYS):
                last_expired = {
                    "set_id": latest.id,
                    "done_count": len(done_games(db, latest)),
                    "expired_at": expired_at.isoformat(),
                }
    return {
        "current": current,
        # 화면이 「바로 시작」을 보여 줄지, 연습부터 하게 할지 정하는 데 씁니다(설계서 §20-2).
        "played_games": progress.played_games(db, user_id),
        "last_expired": last_expired,
        "finished": [
            {"set_id": s.id, "nback_level": s.nback_level, "completed_at": _aware(s.completed_at).isoformat()}
            for s in finished
        ],
    }


def check_start(db, set_id: str, game: str, user_id: int) -> GameSet:
    """세트 안에서 게임을 시작해도 되는지 확인합니다. 순서를 건너뛰거나 끝낸 게임을 다시 하면 409."""
    s = get_set(db, set_id, user_id)
    if s.status != "in_progress":
        raise HTTPException(status_code=409, detail="이미 끝났거나 만료된 세트입니다.")
    expected = next_game(done_games(db, s))
    if game != expected:
        # 끝낸 게임을 다시 해서 더 좋은 점수를 골라 담지 못하게, 언제나 다음 차례 게임만 허용합니다.
        raise HTTPException(status_code=409, detail="세트의 다음 차례 게임이 아닙니다.")
    return s


def on_submit(db, session: GameSession) -> None:
    """세트 안의 게임을 제출했을 때 6개를 다 끝냈으면 세트를 완료로 바꿉니다."""
    set_id = session.config.get("set_id")
    if not set_id:
        return
    s = db.query(GameSet).filter(GameSet.id == set_id).one_or_none()
    if s is None or _refresh(s) != "in_progress":
        return  # 만료된 세트의 게임도 기록은 남지만 세트는 완료되지 않습니다
    if next_game(done_games(db, s)) is None:
        s.status = "done"
        s.completed_at = utcnow()


def set_scores(db, s: GameSet) -> dict[str, int]:
    done = done_games(db, s)
    rows = db.query(GameResult.game, GameResult.score).filter(GameResult.session_id.in_(done.values())).all()
    return {game: score for game, score in rows}


def previous_set(db, s: GameSet) -> Optional[GameSet]:
    return (
        db.query(GameSet)
        .filter(
            GameSet.user_id == s.user_id,
            GameSet.status == "done",
            GameSet.id != s.id,
            GameSet.completed_at <= s.completed_at,
        )
        .order_by(GameSet.completed_at.desc())
        .first()
    )


def report_material(db, set_id: str, user_id: int) -> dict[str, Any]:
    """리포트에 필요한 숫자를 모읍니다. 점수는 모두 코드가 매긴 게임 점수 그대로입니다."""
    s = get_set(db, set_id, user_id)
    if s.status != "done":
        raise HTTPException(status_code=409, detail="6개 게임을 모두 끝낸 뒤에 리포트를 볼 수 있습니다.")
    scores = set_scores(db, s)
    prev = previous_set(db, s)
    previous = None
    if prev is not None:
        previous = {"set_id": prev.id, "nback_level": prev.nback_level, "scores": set_scores(db, prev)}
    return {
        "set": s,
        "payload": {
            "set_id": s.id,
            "nback_level": s.nback_level,
            "completed_at": _aware(s.completed_at).isoformat(),
            "scores": [{"game": g, "competency": COMPETENCY[g], "score": scores.get(g, 0)} for g in SET_ORDER],
            "previous": previous,
            # 기억 짝 찾기는 단계가 다르면 점수 의미가 달라 화면이 "직접 비교하기 어려워요"를 함께 보여 줍니다.
            "level_changed": bool(previous and previous["nback_level"] != s.nback_level),
        },
    }


def growth(db, user_id: int, game: str, level: Optional[int]) -> dict[str, Any]:
    """게임 하나의 최근 기록(오래된 순). 기억 짝 찾기는 단계별로 나눠 봅니다(단계마다 점수 의미가 달라서)."""
    rows = (
        db.query(GameResult, GameSession.config)
        .join(GameSession, GameSession.id == GameResult.session_id)
        .filter(GameResult.user_id == user_id, GameResult.game == game)
        .order_by(GameResult.created_at.desc(), GameResult.id.desc())
        .limit(200)
        .all()
    )
    # 자동 단계 판은 판 도중 단계가 바뀌어 단계별 점수선에 넣을 수 없어 뺍니다(§17-4).
    # 빠진 판 수는 화면에 알려 줍니다. 안 알리면 방금 한 판이 「기록 없음」으로 보여 고장으로 오해합니다(팀 main 점검).
    adaptive_excluded = sum(1 for r, _ in rows if r.details.get("adaptive"))
    rows = [(r, c) for r, c in rows if not r.details.get("adaptive")]
    levels = sorted({r.details.get("level") for r, _ in rows if r.details.get("level")})
    if game == "nback":
        level = level or (rows[0][0].details.get("level") if rows else None)
        rows = [(r, c) for r, c in rows if r.details.get("level") == level]
    points = [
        {
            "created_at": _aware(r.created_at).isoformat(),
            "score": r.score,
            "level": r.details.get("level"),
            "set_id": config.get("set_id"),
            "extra": r.details.get("extra", {}),
        }
        for r, config in rows[:GROWTH_LIMIT]
    ]
    return {"game": game, "level": level if game == "nback" else None, "levels": levels, "points": list(reversed(points)),
            "adaptive_excluded": adaptive_excluded}
