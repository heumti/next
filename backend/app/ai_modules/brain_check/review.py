"""틀린 문제 다시 보기 (설계서 §18-3).

문제 원본(session.items, 정답 포함)과 채점 결과(details.items)가 이미 저장돼 있어, 둘을 짝지어 틀린 문항만 돌려줍니다.
따로 저장하는 것이 없어서 이 기능이 생기기 전에 한 판도 볼 수 있습니다. 설명은 코드가 만들고 AI는 쓰지 않습니다.
"""

from typing import Any

from fastapi import HTTPException

from . import rotation

# 문제를 다시 보면 배울 것이 있는 게임만. 나머지는 순간 반응·기억 과제라 문제를 다시 봐도 이유가 보이지 않습니다.
REVIEW_GAMES = ("rule", "rotation")


def _reason(choice: int, too_fast: bool) -> str:
    if too_fast:
        return "too_fast"  # 답이 맞았더라도 0.15초 미만이면 오답 처리됩니다(화면이 그 이유를 적음)
    return "timeout" if choice == -1 else "wrong"


def _question(game: str, it: dict[str, Any]) -> dict[str, Any]:
    if game == "rule":
        return {k: it[k] for k in ("sequence", "options", "answer", "rules")}
    # restored: 비교 도형을 돌린 만큼 되돌린 모습. 「같음」이면 기준 도형과 똑같고, 「뒤집힘」이면 거울 모양으로 남아
    # 왜 답이 그런지 눈으로 확인할 수 있습니다.
    restored = rotation.rotate([tuple(c) for c in it["compare"]], 360 - it["angle"])
    return {
        **{k: it[k] for k in ("base", "compare", "angle", "mirrored", "answer")},
        "restored": [list(c) for c in restored],
    }


def build(session, result) -> dict[str, Any]:
    if session.game not in REVIEW_GAMES:
        raise HTTPException(status_code=422, detail="이 게임은 틀린 문제 다시 보기가 없습니다.")
    if result is None:
        # 제출 전에 열어 주면 정답을 미리 볼 수 있습니다.
        raise HTTPException(status_code=409, detail="게임을 제출한 뒤에 틀린 문제를 볼 수 있습니다.")
    original = {it["index"]: it for it in session.items}
    fast = {f["index"] for f in result.flags or [] if f.get("reason") == "too_fast"}
    rows = result.details["items"]
    return {
        "game": session.game,
        "total": len(rows),
        "items": [
            {
                "index": row["index"],
                "choice": row["choice"],
                "reason": _reason(row["choice"], row["index"] in fast),
                **_question(session.game, original[row["index"]]),
            }
            for row in rows
            if not row["correct"]
        ],
    }
