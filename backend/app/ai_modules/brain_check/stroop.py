"""색 글자 집중(스트룹) 문제 만들기와 채점 (설계서 §9-1).

글자 뜻(예: "파랑")과 잉크 색(예: 빨강)이 다를 때 뜻에 끌리지 않고 잉크 색을 고르는 과제입니다.
판정은 코드가 하고, 문제는 seed로 만들어 같은 seed면 언제나 같은 문제가 나옵니다.
"""

import random
from typing import Any, Optional

# 버튼 순서도 이 순서로 고정합니다. 판마다 바꾸면 "버튼 찾는 시간"이 반응 시간에 섞이기 때문.
COLORS = ["red", "blue", "green", "yellow"]
COLOR_WORDS = {"red": "빨강", "blue": "파랑", "green": "초록", "yellow": "노랑"}
QUESTIONS = 24
TIME_LIMIT_MS = 3000
CATEGORIES = ["congruent", "incongruent"]
PRACTICE_QUESTIONS = 4


def _sequence(rng: random.Random, count: int) -> list[dict[str, Any]]:
    # 절반은 뜻과 색이 같은 문항, 절반은 다른(간섭) 문항. 순서는 섞습니다.
    kinds = [True] * (count // 2) + [False] * (count - count // 2)
    rng.shuffle(kinds)
    items: list[dict[str, Any]] = []
    for i, congruent in enumerate(kinds):
        # 같은 잉크 색이 세 번 연달아 나오지 않게 합니다. 같은 버튼만 계속 누르면 색을 읽지 않아도 맞히게 되므로.
        banned = items[-1]["ink"] if len(items) >= 2 and items[-1]["ink"] == items[-2]["ink"] else None
        ink = rng.choice([c for c in COLORS if c != banned])
        word = ink if congruent else rng.choice([c for c in COLORS if c != ink])
        items.append({
            "index": i,
            "word": COLOR_WORDS[word],
            "ink": ink,
            "category": "congruent" if congruent else "incongruent",
            "answer": COLORS.index(ink),
        })
    return items


def make(seed: int) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    items = _sequence(random.Random(seed), QUESTIONS)
    config = {"questions": QUESTIONS, "time_limit_ms": TIME_LIMIT_MS, "colors": COLORS}
    return config, items


def make_practice(seed: int) -> list[dict[str, Any]]:
    return _sequence(random.Random(seed), PRACTICE_QUESTIONS)


def public(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    # 정답(answer)은 잉크 색 그대로라 어차피 화면에서 보이지만, 유형(category)은 힌트가 되므로 뺍니다.
    return [{"index": it["index"], "word": it["word"], "ink": it["ink"]} for it in items]


def _avg(values: list[int]) -> Optional[int]:
    return round(sum(values) / len(values)) if values else None


def score(items: list[dict[str, Any]], answers: dict[int, dict[str, Any]], min_rt_ms: int) -> dict[str, Any]:
    """answers: {index: {"choice": 0~3 | -1(시간 초과), "rt_ms": int}}. 답이 없는 문항은 시간 초과로 봅니다."""
    rows, flags, rts = [], [], []
    rts_by_cat: dict[str, list[int]] = {c: [] for c in CATEGORIES}
    by_cat = {c: {"correct": 0, "total": 0} for c in CATEGORIES}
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
            # 간섭 비용은 "맞힌 문항"의 반응 시간끼리 비교합니다. 틀린 답은 색을 제대로 읽지 않았을 수 있어서.
            rts_by_cat[it["category"]].append(ans["rt_ms"])
        by_cat[it["category"]]["total"] += 1
        by_cat[it["category"]]["correct"] += correct
        rows.append({
            "index": it["index"],
            "category": it["category"],
            "expected": it["answer"],
            "choice": choice,
            "correct": correct,
        })
    right = sum(r["correct"] for r in rows)
    congruent_rt = _avg(rts_by_cat["congruent"])
    incongruent_rt = _avg(rts_by_cat["incongruent"])
    interference = (
        incongruent_rt - congruent_rt if congruent_rt is not None and incongruent_rt is not None else None
    )
    return {
        "score": round(right / len(rows) * 100),
        "accuracy": round(right / len(rows), 3),
        "avg_rt_ms": _avg(rts),
        "items": rows,
        "flags": flags,
        "by_category": by_cat,
        "extra": {
            "congruent_rt_ms": congruent_rt,
            "incongruent_rt_ms": incongruent_rt,
            # 간섭 비용: 뜻과 색이 다를 때 더 걸린 시간. 작을수록 글자 뜻에 덜 흔들린 것입니다.
            "interference_ms": interference,
        },
    }
