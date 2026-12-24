"""내 변화: 해 본 게임 목록과, 이 판을 지난 판들과 견준 값 (설계서 §20-2, §20-5)."""

from typing import Any, Optional

from .db import GameResult
from .standing import exclusion_reason

GAME_ORDER = ("nback", "rule", "stroop", "rotation", "hanoi", "digits")


def played_games(db, user_id: int) -> list[str]:
    """끝까지 해서 제출한 적이 있는 게임. 시작만 하고 그만둔 게임은 규칙을 익혔다고 볼 수 없어 넣지 않습니다."""
    rows = db.query(GameResult.game).filter(GameResult.user_id == user_id).distinct()
    done = {game for (game,) in rows}
    return [g for g in GAME_ORDER if g in done]


def compare(db, row: GameResult) -> Optional[dict[str, Any]]:
    """이 판보다 먼저 한 판들의 직전 점수와 최고 점수. 비교할 수 없는 판이면 None.

    「먼저」는 번호(id)로 따집니다. 번호는 제출한 순서대로 커지므로, 지난 기록을 나중에 열어도 그때와 같은 값이 나옵니다.
    """
    if exclusion_reason(row.flags, row.details):
        return None
    level = (row.details or {}).get("level")
    earlier = (
        db.query(GameResult.score, GameResult.details, GameResult.flags)
        .filter(GameResult.user_id == row.user_id, GameResult.game == row.game, GameResult.id < row.id)
        .order_by(GameResult.id.desc())
    )
    # 기억 짝 찾기는 단계가 다르면 점수의 뜻이 달라 같은 단계끼리만 견줍니다(다른 게임은 level이 늘 None).
    # 리더보드에서 빼는 판(너무 빠른 답, 짧은 판, 자동 단계)은 여기서도 기준이 되지 못하게 같은 함수로 거릅니다.
    scores = [
        score
        for score, details, flags in earlier
        if (details or {}).get("level") == level and not exclusion_reason(flags, details)
    ]
    return {"previous": scores[0] if scores else None, "best_before": max(scores, default=None)}
