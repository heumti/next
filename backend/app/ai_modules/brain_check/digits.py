"""숫자 순서 기억(기억폭) 문제 만들기와 채점 (설계서 §10-2).

숫자가 하나씩 나오고, 다 나오면 그대로(바로) 또는 반대 순서로(거꾸로) 입력합니다.
자리 수마다 2번씩 시도하고, 한 자리 수에서 2번 모두 틀리면 그 단계를 마칩니다(멈추는 규칙은 화면이 적용).
"""

import random
from typing import Any, Optional

FORWARD_LENGTHS = range(3, 10)   # 바로 따라 하기: 3~9자리
BACKWARD_LENGTHS = range(2, 9)   # 거꾸로 따라 하기: 2~8자리
TRIALS = 2
SHOW_MS = 1000
MAX_SPAN_TOTAL = max(FORWARD_LENGTHS) + max(BACKWARD_LENGTHS)  # 9 + 8 = 17
CATEGORIES = ["forward", "backward"]


def _digits(rng: random.Random, length: int) -> str:
    # 같은 숫자가 연달아 나오면 화면에서 "바뀌었는지" 알아보기 어려워 금지합니다.
    out: list[str] = []
    for _ in range(length):
        out.append(rng.choice([d for d in "0123456789" if not out or d != out[-1]]))
    return "".join(out)


def _trials(rng: random.Random, plan: list[tuple[str, int]]) -> list[dict[str, Any]]:
    return [
        {"index": i, "direction": direction, "length": length, "digits": _digits(rng, length)}
        for i, (direction, length) in enumerate(plan)
    ]


def make(seed: int) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    plan = [("forward", n) for n in FORWARD_LENGTHS for _ in range(TRIALS)]
    plan += [("backward", n) for n in BACKWARD_LENGTHS for _ in range(TRIALS)]
    items = _trials(random.Random(seed), plan)
    config = {"questions": len(items), "show_ms": SHOW_MS, "trials": TRIALS}
    return config, items


def make_practice(seed: int) -> list[dict[str, Any]]:
    return _trials(random.Random(seed), [("forward", 3), ("backward", 2)])


def expected(item: dict[str, Any]) -> str:
    return item["digits"] if item["direction"] == "forward" else item["digits"][::-1]


def public(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    # "보고 기억하는" 과제라 숫자 자체는 화면에 보내야 합니다. 그래도 채점은 서버가 받은 답으로 다시 합니다.
    return [
        {"index": it["index"], "direction": it["direction"], "length": it["length"], "digits": it["digits"]}
        for it in items
    ]


def span(items: list[dict[str, Any]], correct_by_index: dict[int, bool], direction: str) -> int:
    """기억폭: 짧은 자리 수부터 올라가며, 그 자리 수에서 한 번 이상 맞힌 동안의 가장 긴 자리 수.

    중간 자리 수를 모두 틀렸다면 그 위에서 우연히 맞힌 것은 세지 않습니다(멈춤 규칙과 같은 기준).
    """
    best = 0
    lengths = sorted({it["length"] for it in items if it["direction"] == direction})
    for length in lengths:
        trials = [it for it in items if it["direction"] == direction and it["length"] == length]
        if not any(correct_by_index.get(it["index"]) for it in trials):
            break
        best = length
    return best


def _avg(values: list[int]) -> Optional[int]:
    return round(sum(values) / len(values)) if values else None


def score(items: list[dict[str, Any]], answers: dict[int, dict[str, Any]]) -> dict[str, Any]:
    """answers: {index: {"digits": "1234", "rt_ms": int}}. 화면이 멈춤 규칙으로 보여 주지 않은 시도는 답이 없습니다."""
    rows, rts = [], []
    correct_by_index: dict[int, bool] = {}
    by_cat = {c: {"correct": 0, "total": 0} for c in CATEGORIES}
    for it in items:
        ans = answers.get(it["index"])
        if ans is None:
            continue  # 보여 주지 않은 시도는 틀린 것이 아니라 "안 한 것"이라 정확도 계산에서 뺍니다.
        correct = ans["digits"] == expected(it)
        correct_by_index[it["index"]] = correct
        rts.append(ans["rt_ms"])
        by_cat[it["direction"]]["total"] += 1
        by_cat[it["direction"]]["correct"] += correct
        rows.append({
            "index": it["index"],
            "category": it["direction"],
            "length": it["length"],
            "correct": correct,
        })
    forward = span(items, correct_by_index, "forward")
    backward = span(items, correct_by_index, "backward")
    right = sum(r["correct"] for r in rows)
    return {
        "score": round((forward + backward) / MAX_SPAN_TOTAL * 100),
        "accuracy": round(right / len(rows), 3) if rows else 0.0,
        "avg_rt_ms": _avg(rts),
        "items": rows,
        "flags": [],
        "by_category": by_cat,
        "extra": {"forward_span": forward, "backward_span": backward},
    }
