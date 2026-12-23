"""기억 짝 찾기 자동 단계 (설계서 §17).

한 판을 3구간으로 나누고, 구간이 끝날 때마다 서버가 그 구간을 채점해 다음 구간 단계를 정합니다.
화면이 스스로 채점해 단계를 정하면 서버 채점과 어긋날 수 있어서, 단계 결정은 늘 서버가 합니다.

저장: 표를 바꾸지 않으려고 기존 세션의 JSON 칸을 씁니다.
- session.items: 지금까지 만든 모든 구간의 문항(판 전체 번호 index + 구간 번호 block)
- session.config["blocks"]: 구간마다 {level, start, length, score}
- session.config["block_answers"]: 끝난 구간의 답(판 전체 번호)
화면에는 구간 안 번호(0부터)로 보내고 받습니다. 그래서 게임 화면 부품은 단계 고정과 똑같이 씁니다.
"""

from typing import Any, Optional

from fastapi import HTTPException

from . import games

BLOCKS = 3
BLOCK_JUDGED = 10


def _block_seed(seed: int, block: int, level: int) -> int:
    # 같은 판·같은 구간·같은 단계면 같은 도형 순서가 나오게(결정적), 구간·단계가 다르면 다른 순서가 되게.
    return seed + block * 1_000_003 + level * 7_919


def _make_block(seed: int, block: int, level: int, start: int) -> list[dict[str, Any]]:
    _, items = games.make_nback(_block_seed(seed, block, level), level, judged=BLOCK_JUDGED)
    return [{**it, "index": start + it["index"], "block": block} for it in items]


def _public(items: list[dict[str, Any]], start: int) -> list[dict[str, Any]]:
    # 정답(is_target)은 빼고, 번호는 구간 안 번호로 바꿔 보냅니다.
    return [{"index": it["index"] - start, "shape": it["shape"]} for it in items]


def client_config(config: dict[str, Any]) -> dict[str, Any]:
    """화면에 보낼 지금 구간의 설정. 단계 고정 판의 config와 같은 칸(n, length, show_ms)을 씁니다."""
    cur = config["blocks"][-1]
    return {
        "n": cur["level"],
        "length": cur["length"],
        "show_ms": games.NBACK_SHOW_MS[cur["level"]],
        "adaptive": True,
        "block": len(config["blocks"]) - 1,
        "blocks": BLOCKS,
    }


def start(seed: int, level: int) -> tuple[dict[str, Any], list[dict[str, Any]], list[dict[str, Any]]]:
    """(세션에 저장할 config, 저장할 문항, 화면에 보낼 첫 구간 문항)."""
    items = _make_block(seed, 0, level, 0)
    config = {
        "n": level,  # 시작 단계. 단계 고정 판과 같은 이름이라 연습 문항 만들기 등 기존 코드가 그대로 읽습니다.
        "adaptive": True,
        "blocks": [{"level": level, "start": 0, "length": len(items), "score": None}],
        "block_answers": [],
    }
    return config, items, _public(items, 0)


def _take_answers(config: dict[str, Any], answers: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """구간 안 번호를 판 전체 번호로 바꿉니다. 구간 밖 번호나 기억 짝 찾기에 맞지 않는 답이면 422."""
    cur = config["blocks"][-1]
    out = []
    for a in answers:
        if a["index"] >= cur["length"] or a.get("choice") not in (0, 1) or set(a) - {"index", "choice", "rt_ms"}:
            raise HTTPException(status_code=422, detail="이 구간에 맞지 않는 답이 들어 있습니다.")
        out.append({**a, "index": cur["start"] + a["index"]})
    return out


def _block_items(items: list[dict[str, Any]], block: int) -> list[dict[str, Any]]:
    return [it for it in items if it["block"] == block]


def _block_payload(session, config: dict[str, Any], block_score: int) -> dict[str, Any]:
    cur = config["blocks"][-1]
    return {
        "session_id": session.id,
        "block_score": block_score,
        "config": client_config(config),
        "items": _public(_block_items(session.items, len(config["blocks"]) - 1), cur["start"]),
    }


def next_block(session, answers: list[dict[str, Any]], block: Optional[int] = None) -> dict[str, Any]:
    """구간 하나를 채점하고 다음 구간을 만듭니다. 마지막 구간은 submit으로 끝내야 합니다.

    block: 이 답이 몇 번째 구간 것인지(0부터). 서버는 처리했는데 응답만 끊기면 화면이 같은 답을 다시 보내는데,
    번호가 없으면 그 답으로 다음 구간을 채점해 버립니다. 이미 끝난 바로 앞 구간이면 채점하지 않고 만들어 둔 구간을 돌려줍니다.
    """
    config = dict(session.config)
    blocks = [dict(b) for b in config["blocks"]]
    done = len(blocks) - 1
    if block is not None and block == done - 1:
        return _block_payload(session, config, blocks[block]["score"])
    if block is not None and block != done:
        raise HTTPException(status_code=409, detail="지금 진행 중인 구간이 아닙니다.")
    if done >= BLOCKS - 1:
        raise HTTPException(status_code=409, detail="마지막 구간입니다. 제출로 끝내 주세요.")
    given = _take_answers({**config, "blocks": blocks}, answers)
    scored = games.score_nback(_block_items(session.items, done), {a["index"]: a for a in given})
    blocks[done]["score"] = scored["score"]
    # 판이 끝난 뒤 다음 단계를 권하는 규칙과 같은 기준(85점 이상 +1, 60점 미만 −1, 1~6단계)을 씁니다.
    level = games.recommend_level(blocks[done]["level"], scored["score"])
    start_at = blocks[done]["start"] + blocks[done]["length"]
    new_items = _make_block(session.seed, done + 1, level, start_at)
    blocks.append({"level": level, "start": start_at, "length": len(new_items), "score": None})
    config["blocks"] = blocks
    config["block_answers"] = [*config["block_answers"], *given]
    # JSON 칸은 안쪽 값만 바꾸면 SQLAlchemy가 바뀐 줄 모릅니다. 새 객체를 통째로 넣어 저장되게 합니다.
    session.config = config
    session.items = [*session.items, *new_items]
    return _block_payload(session, config, scored["score"])


def finish(session, answers: list[dict[str, Any]]) -> dict[str, Any]:
    """마지막 구간 답을 받아 판 전체를 채점합니다. games.score_game과 같은 모양에 자동 단계 정보를 더해 돌려줍니다."""
    config = session.config
    blocks = [dict(b) for b in config["blocks"]]
    if len(blocks) < BLOCKS:
        raise HTTPException(status_code=409, detail="아직 남은 구간이 있습니다.")
    given = _take_answers(config, answers)
    last = len(blocks) - 1
    last_scored = games.score_nback(_block_items(session.items, last), {a["index"]: a for a in given})
    blocks[last]["score"] = last_scored["score"]
    all_answers = {a["index"]: a for a in [*config["block_answers"], *given]}
    # 판 전체 점수·정답률·평균 시간은 모든 구간 칸을 합쳐 같은 식으로 매깁니다.
    scored = games.score_nback(session.items, all_answers)
    # 결과 화면이 문항을 구간별로 나눠 1번부터 보여 주도록 각 줄에 구간 번호를 붙입니다.
    block_of = {it["index"]: it["block"] for it in session.items}
    scored["items"] = [{**row, "block": block_of[row["index"]]} for row in scored["items"]]
    final_level = blocks[last]["level"]
    scored["adaptive"] = {
        "levels": [b["level"] for b in blocks],
        "scores": [b["score"] for b in blocks],
    }
    scored["level"] = final_level
    scored["next_level"] = games.recommend_level(final_level, last_scored["score"])
    scored["answers"] = sorted(all_answers.values(), key=lambda a: a["index"])
    return scored
