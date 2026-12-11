"""도형 회전 판단 문제 만들기와 채점 (설계서 §9-2).

기준 도형과 비교 도형을 보고, 비교 도형이 "돌리기만 한 같은 모양"인지 "거울로 뒤집힌 모양"인지 고르는 과제입니다.
도형은 칸(정사각형)을 이어 붙인 모양이고, 좌표 목록 [(x, y), ...]로 다룹니다.
"""

import random
from typing import Any, Optional

GRID = 5
QUESTIONS = 20
TIME_LIMIT_MS = 8000
ANGLES = [0, 90, 180, 270]
CATEGORIES = ["rot_small", "rot_180"]
PRACTICE_QUESTIONS = 3

Cells = list[tuple[int, int]]


def normalize(cells: Cells) -> Cells:
    """왼쪽 위가 (0,0)이 되게 옮기고 정렬합니다. 위치가 달라도 모양이 같으면 같은 값이 되어 비교할 수 있습니다."""
    min_x = min(x for x, _ in cells)
    min_y = min(y for _, y in cells)
    return sorted((x - min_x, y - min_y) for x, y in cells)


def rotate(cells: Cells, angle: int) -> Cells:
    # 화면 좌표(y가 아래로 증가)에서 시계 방향 90° 회전은 (x, y) → (-y, x)입니다.
    out = cells
    for _ in range((angle // 90) % 4):
        out = [(-y, x) for x, y in out]
    return normalize(out)


def mirror(cells: Cells) -> Cells:
    return normalize([(-x, y) for x, y in cells])


def is_chiral(cells: Cells) -> bool:
    """거울로 뒤집은 모양이 어떤 회전과도 겹치지 않으면 True.

    겹치는 도형(예: 대칭인 T자)은 "같음"과 "뒤집힘"이 동시에 정답이 되므로 문제로 쓰지 않습니다.
    """
    flipped = mirror(cells)
    return all(rotate(cells, a) != flipped for a in ANGLES)


def _shape(rng: random.Random) -> Cells:
    """5×5 안에서 칸 6~7개를 이웃끼리 이어 붙여 도형 하나를 만듭니다(거울 비대칭이 될 때까지 다시)."""
    while True:
        size = rng.choice([6, 7])
        cells = {(GRID // 2, GRID // 2)}
        while len(cells) < size:
            x, y = rng.choice(sorted(cells))  # sorted: set 순서는 실행마다 달라질 수 있어 seed 결정성을 지키려고
            dx, dy = rng.choice([(1, 0), (-1, 0), (0, 1), (0, -1)])
            nx, ny = x + dx, y + dy
            if 0 <= nx < GRID and 0 <= ny < GRID:
                cells.add((nx, ny))
        shape = normalize(list(cells))
        if is_chiral(shape):
            return shape


def _questions(rng: random.Random, count: int) -> list[dict[str, Any]]:
    # 각도와 같음/뒤집힘이 고르게 나오도록 먼저 짝을 정한 뒤 섞습니다.
    angles = (ANGLES * (count // len(ANGLES) + 1))[:count]
    mirrored_flags = [True] * (count // 2) + [False] * (count - count // 2)
    rng.shuffle(angles)
    rng.shuffle(mirrored_flags)
    items = []
    for i, (angle, mirrored) in enumerate(zip(angles, mirrored_flags)):
        base = _shape(rng)  # 문항마다 새 도형: 같은 도형이 반복되면 모양을 외워서 풀 수 있기 때문
        compare = rotate(mirror(base) if mirrored else base, angle)
        items.append({
            "index": i,
            "base": [list(c) for c in base],
            "compare": [list(c) for c in compare],
            "angle": angle,
            "mirrored": mirrored,
            "answer": 1 if mirrored else 0,
            "category": "rot_180" if angle == 180 else "rot_small",
        })
    return items


def make(seed: int) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    items = _questions(random.Random(seed), QUESTIONS)
    config = {"questions": QUESTIONS, "time_limit_ms": TIME_LIMIT_MS, "grid": GRID}
    return config, items


def make_practice(seed: int) -> list[dict[str, Any]]:
    return _questions(random.Random(seed), PRACTICE_QUESTIONS)


def public(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    # 각도·뒤집힘 여부·정답은 빼고 두 도형의 칸 좌표만 보냅니다.
    return [{"index": it["index"], "base": it["base"], "compare": it["compare"]} for it in items]


def _avg(values: list[int]) -> Optional[int]:
    return round(sum(values) / len(values)) if values else None


def score(items: list[dict[str, Any]], answers: dict[int, dict[str, Any]], min_rt_ms: int) -> dict[str, Any]:
    """answers: {index: {"choice": 0(같음) | 1(뒤집힘) | -1(시간 초과), "rt_ms": int}}."""
    rows, flags, rts = [], [], []
    by_cat = {c: {"correct": 0, "total": 0} for c in CATEGORIES}
    rts_by_angle: dict[int, list[int]] = {a: [] for a in ANGLES}
    for it in items:
        ans = answers.get(it["index"])
        choice = ans["choice"] if ans else -1
        too_fast = bool(ans and choice >= 0 and ans["rt_ms"] < min_rt_ms)
        correct = choice == it["answer"] and not too_fast
        if too_fast:
            flags.append({"index": it["index"], "reason": "too_fast"})
        elif choice >= 0:
            rts.append(ans["rt_ms"])
        if correct:
            # 각도가 클수록 머릿속에서 더 오래 돌려 보는지 보려고, 맞힌 문항의 시간을 각도별로 모읍니다.
            rts_by_angle[it["angle"]].append(ans["rt_ms"])
        by_cat[it["category"]]["total"] += 1
        by_cat[it["category"]]["correct"] += correct
        rows.append({
            "index": it["index"],
            "category": it["category"],
            "angle": it["angle"],
            "expected": it["answer"],
            "choice": choice,
            "correct": correct,
        })
    right = sum(r["correct"] for r in rows)
    return {
        "score": round(right / len(rows) * 100),
        "accuracy": round(right / len(rows), 3),
        "avg_rt_ms": _avg(rts),
        "items": rows,
        "flags": flags,
        "by_category": by_cat,
        # JSON 키는 문자열이어야 해서 각도를 문자열로 바꿔 둡니다.
        "extra": {"rt_by_angle": {str(a): _avg(v) for a, v in rts_by_angle.items()}},
    }
