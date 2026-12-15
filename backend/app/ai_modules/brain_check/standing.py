"""참여자 중 내 위치 구간 (설계서 §14).

이름·정확한 순위는 다루지 않고 "상위 몇 % 구간"만 계산합니다. 서비스 DB에는 user_id 숫자만 있고
이름은 포털 코어 DB에 있는데, 서비스는 코어 DB를 읽을 수 없기 때문입니다(팀 restriction.md).
"""

from typing import Any, Optional

from .db import GameResult

MIN_PARTICIPANTS = 20  # 이보다 적으면 구간이 의미 없고, 다른 사람 점수를 거꾸로 추측하기 쉬움
TOO_FAST_LIMIT = 3  # 0.15초 미만 답이 이만큼 있으면 대충 누른 판으로 보고 비교에서 뺌
# (기준 비율, 구간 이름). 나보다 점수가 높은 사람 비율이 기준보다 작으면 그 구간.
BANDS = [(0.10, "top10"), (0.25, "top25"), (0.50, "top50")]


def _excluded(flags: list) -> bool:
    # 원판 규칙 위반(illegal_move)은 평범한 실수라 세지 않고, 너무 빠른 답만 셉니다.
    return sum(1 for f in flags or [] if f.get("reason") == "too_fast") >= TOO_FAST_LIMIT


def _band(score: int, others: list[int]) -> str:
    higher = sum(1 for s in others if s > score)  # 동점은 "높다"에 넣지 않아 같은 구간이 됨
    ratio = higher / len(others)
    for limit, name in BANDS:
        if ratio < limit:
            return name
    return "rest"


def _best_by_user(db, game: str, level: Optional[int]) -> dict[int, int]:
    """사람마다 그 묶음의 최고 점수 하나. 많이 한 사람이 표본을 덮지 않게."""
    rows = db.query(GameResult.user_id, GameResult.score, GameResult.details, GameResult.flags).filter(
        GameResult.game == game
    )
    best: dict[int, int] = {}
    for user_id, score, details, flags in rows:
        # 단계는 details(JSON) 안에 있어 SQL 대신 여기서 거릅니다. 기억 짝 찾기만 단계별로 나눕니다.
        if level is not None and (details or {}).get("level") != level:
            continue
        if _excluded(flags) or (details or {}).get("adaptive"):  # 자동 단계 판은 비교에서 뺌(§17-4)
            continue
        if score > best.get(user_id, -1):
            best[user_id] = score
    return best


def _answer(game: str, level: Optional[int], score: Optional[int], best: dict[int, int], user_id: int,
            reason: Optional[str]) -> dict[str, Any]:
    others = [s for uid, s in best.items() if uid != user_id]  # 나를 빼야 내 기록이 분모를 부풀리지 않음
    band = None
    if reason is None:
        if len(others) < MIN_PARTICIPANTS:
            reason = "few_participants"
        else:
            band = _band(score, others)
    return {"game": game, "level": level, "score": score, "participants": len(others), "band": band,
            "reason": reason}


def _level_key(game: str, details: dict) -> Optional[int]:
    return (details or {}).get("level") if game == "nback" else None


def for_result(db, row: GameResult, user_id: int) -> dict[str, Any]:
    """이 판의 점수가 다른 참여자들(각자 최고 점수) 사이에서 어디쯤인지."""
    level = _level_key(row.game, row.details)
    best = _best_by_user(db, row.game, level)
    reason = "excluded" if _excluded(row.flags) else None
    if (row.details or {}).get("adaptive"):
        reason = "adaptive"  # 판 도중 단계가 바뀌어 다른 판과 견줄 수 없음(§17-4)
    return _answer(row.game, level, row.score, best, user_id, reason)


def for_best(db, user_id: int, game: str, level: Optional[int]) -> dict[str, Any]:
    """내 최고 점수의 위치(성장 그래프 탭)."""
    level = level if game == "nback" else None
    best = _best_by_user(db, game, level)
    mine = best.get(user_id)
    return _answer(game, level, mine, best, user_id, "no_record" if mine is None else None)
