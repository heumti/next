"""원판 옮기기 문제 만들기와 채점 (설계서 §10-1).

규칙: 막대 3개, 크기가 다른 원판. 맨 위 원판만 옮길 수 있고, 작은 원판 위에 큰 원판을 올릴 수 없습니다.

상태 표현: 원판마다 "몇 번 막대에 있는지"만 적은 튜플입니다. state[d] = 원판 d(0이 가장 작음)가 있는 막대.
크기 규칙 때문에 한 막대 안의 쌓인 순서는 언제나 "큰 것이 아래"로 정해지므로, 이 튜플 하나로 배치가 완전히 정해집니다.
그래서 원판 n개의 모든 배치는 3^n개뿐이고(5개여도 243개), 가능한 배치를 전부 훑어 최소 이동 수를 정확히 구할 수 있습니다.
"""

import random
from collections import deque
from typing import Any, Optional

PEGS = 3
QUESTIONS = 6
TIME_LIMIT_MS = 90000
MOVE_LIMIT_FACTOR = 3  # 최소 이동 수의 3배를 넘기면 그 문제는 못 푼 것으로 넘어갑니다(끝없이 헤매지 않게).
# (난이도, 원판 수, 최소 이동 수 범위) × 2문제씩. 뒤로 갈수록 어려워집니다.
LEVELS = [("easy", 3, 3, 5), ("mid", 4, 6, 9), ("hard", 5, 10, 15)]
CATEGORIES = ["easy", "mid", "hard"]

State = tuple[int, ...]


def top_disc(state: State, peg: int) -> Optional[int]:
    """그 막대 맨 위(가장 작은) 원판 번호. 비어 있으면 None."""
    discs = [d for d, p in enumerate(state) if p == peg]
    return min(discs) if discs else None


def apply_move(state: State, src: int, dst: int) -> Optional[State]:
    """규칙에 맞으면 옮긴 뒤 상태를, 어기면 None을 돌려줍니다."""
    if src == dst or not (0 <= src < PEGS and 0 <= dst < PEGS):
        return None
    moving = top_disc(state, src)
    if moving is None:
        return None
    target = top_disc(state, dst)
    if target is not None and target < moving:  # 더 작은 원판 위에는 못 올림
        return None
    out = list(state)
    out[moving] = dst
    return tuple(out)


def min_moves(start: State, goal: State) -> int:
    """너비 우선 탐색(BFS): 한 수씩 넓혀 가며 처음 목표에 닿은 깊이가 곧 최소 이동 수입니다."""
    if start == goal:
        return 0
    seen = {start}
    queue = deque([(start, 0)])
    while queue:
        state, depth = queue.popleft()
        for src in range(PEGS):
            for dst in range(PEGS):
                nxt = apply_move(state, src, dst)
                if nxt is None or nxt in seen:
                    continue
                if nxt == goal:
                    return depth + 1
                seen.add(nxt)
                queue.append((nxt, depth + 1))
    raise ValueError("unreachable")  # 하노이 배치는 서로 언제나 오갈 수 있어 실제로는 오지 않음


def to_pegs(state: State) -> list[list[int]]:
    """화면용 표현: 막대마다 아래에서 위 순서의 원판 크기(1이 가장 작음)."""
    pegs: list[list[int]] = [[] for _ in range(PEGS)]
    for d in sorted(range(len(state)), reverse=True):  # 큰 원판부터 쌓기
        pegs[state[d]].append(d + 1)
    return pegs


def _puzzle(rng: random.Random, discs: int, low: int, high: int) -> dict[str, Any]:
    # 시작·목표를 "한 막대에 다 쌓인 모양"으로 고정하지 않고 임의 배치로 뽑습니다. 외운 풀이로 못 풀게.
    while True:
        start = tuple(rng.randrange(PEGS) for _ in range(discs))
        goal = tuple(rng.randrange(PEGS) for _ in range(discs))
        dist = min_moves(start, goal)
        if low <= dist <= high:
            return {"discs": discs, "start": list(start), "goal": list(goal), "min_moves": dist}


def make(seed: int) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    rng = random.Random(seed)
    items = []
    for category, discs, low, high in LEVELS:
        for _ in range(2):
            items.append({"index": len(items), "category": category, **_puzzle(rng, discs, low, high)})
    config = {"questions": QUESTIONS, "time_limit_ms": TIME_LIMIT_MS, "move_limit_factor": MOVE_LIMIT_FACTOR}
    return config, items


def make_practice(seed: int) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    # 원판 2개에서 3수 걸리는 문제 하나: 규칙(작은 것 위에 큰 것 금지)을 한 번은 겪게 됩니다.
    return [public_item({"index": 0, "category": "easy", **_puzzle(rng, 2, 3, 3)})]


def public_item(it: dict[str, Any]) -> dict[str, Any]:
    # 최소 이동 수는 화면에 "몇 수 만에 풀 수 있는지" 목표로 보여 줍니다. 풀이 순서는 보내지 않습니다.
    return {
        "index": it["index"],
        "discs": it["discs"],
        "start": to_pegs(tuple(it["start"])),
        "goal": to_pegs(tuple(it["goal"])),
        "min_moves": it["min_moves"],
    }


def public(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [public_item(it) for it in items]


def _avg(values: list[float]) -> Optional[int]:
    return round(sum(values) / len(values)) if values else None


def replay(item: dict[str, Any], moves: list[list[int]]) -> tuple[bool, bool]:
    """(목표에 닿았는지, 규칙 위반이 있었는지). 화면이 보낸 이동을 서버가 처음부터 다시 둬 봅니다."""
    state: State = tuple(item["start"])
    goal: State = tuple(item["goal"])
    for src, dst in moves:
        nxt = apply_move(state, src, dst)
        if nxt is None:
            return False, True
        state = nxt
    return state == goal, False


def score(items: list[dict[str, Any]], answers: dict[int, dict[str, Any]]) -> dict[str, Any]:
    """answers: {index: {"moves": [[src, dst], ...], "plan_ms": int, "rt_ms": int}}. 답이 없는 문제는 못 푼 것으로 봅니다."""
    rows, flags, points, plans, rts, efficiency = [], [], [], [], [], []
    by_cat = {c: {"correct": 0, "total": 0} for c in CATEGORIES}
    for it in items:
        ans = answers.get(it["index"])
        moves = ans.get("moves", []) if ans else []
        used = len(moves)
        solved, illegal = replay(it, moves)
        if illegal:
            flags.append({"index": it["index"], "reason": "illegal_move"})
        if used > it["min_moves"] * MOVE_LIMIT_FACTOR:
            solved = False  # 이동 한도를 넘긴 풀이는 인정하지 않습니다(화면도 한도에서 멈춤).
        point = round(100 * it["min_moves"] / used) if solved and used else 0
        points.append(point)
        if solved:
            efficiency.append(it["min_moves"] / used)
            rts.append(ans["rt_ms"])
        if ans and used and ans.get("plan_ms") is not None:
            plans.append(ans["plan_ms"])
        by_cat[it["category"]]["total"] += 1
        by_cat[it["category"]]["correct"] += solved
        rows.append({
            "index": it["index"],
            "category": it["category"],
            "min_moves": it["min_moves"],
            "used": used,
            "point": point,
            "correct": solved,
        })
    solved_count = sum(r["correct"] for r in rows)
    return {
        "score": round(sum(points) / len(points)),
        "accuracy": round(solved_count / len(rows), 3),
        "avg_rt_ms": _avg(rts),
        "items": rows,
        "flags": flags,
        "by_category": by_cat,
        "extra": {
            "solved": solved_count,
            # 계획 시간: 문제가 나온 뒤 첫 이동까지. 오래 생각하고 적게 움직였는지 해설에 씁니다.
            "avg_plan_ms": _avg(plans),
            "avg_efficiency_percent": round(sum(efficiency) / len(efficiency) * 100) if efficiency else None,
        },
    }
