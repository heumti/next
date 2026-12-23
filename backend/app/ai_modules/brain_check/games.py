"""게임 문제 만들기와 채점 (설계서 §3 "문제 생성과 채점").

이 파일은 DB도 AI도 모르는 순수 함수만 둡니다.
- 판정은 코드가 합니다: AI가 점수를 매기면 같은 답안에도 점수가 달라질 수 있고, 테스트도 할 수 없습니다.
- 문제는 random.Random(seed)로 만듭니다: 전역 random과 달리 seed가 같으면 언제나 같은 순서로 같은 값이 나와서,
  같은 세션을 다시 만들거나 테스트에서 결과를 정확히 예측할 수 있습니다.
"""

import random
from typing import Any, Optional

# 사람이 화면을 보고 손을 움직이는 데 최소 이 정도는 걸립니다. 이보다 빠른 응답은 찍었거나 조작한 것으로 보고 오답 처리합니다.
MIN_HUMAN_RT_MS = 150

# ---------- 기억 짝 찾기 (N-back, 1~6단계) ----------
NBACK_SHAPES = ["circle", "square", "triangle", "diamond", "star", "hexagon", "cross", "heart"]
NBACK_MIN_LEVEL = 1
NBACK_MAX_LEVEL = 6
NBACK_DEFAULT_LEVEL = 2
# 판단할 칸 수는 단계와 상관없이 20개로 같게 둡니다. 그래야 단계가 달라도 점수(정답률)를 같은 기준으로 비교할 수 있습니다.
# 그래서 전체 길이는 "앞의 비교 대상 N칸 + 판단할 20칸"입니다.
NBACK_JUDGED = 20
NBACK_TARGET_RATE = 0.3
# 단계가 높을수록 머릿속에서 기억 목록을 갱신하는 데 시간이 더 걸리므로 도형을 조금 더 오래 보여 줍니다.
NBACK_SHOW_MS = {1: 1800, 2: 1800, 3: 2200, 4: 2200, 5: 2600, 6: 2600}
# 다음 단계 추천 기준(점수). 85점 이상이면 한 단계 위, 60점 미만이면 한 단계 아래를 권합니다.
LEVEL_UP_SCORE = 85
LEVEL_DOWN_SCORE = 60


def make_nback(seed: int, level: int = NBACK_DEFAULT_LEVEL,
               judged: int = NBACK_JUDGED) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """(config, items)를 돌려줍니다. items 각 칸의 is_target이 정답(N칸 전과 같은지)입니다."""
    if not NBACK_MIN_LEVEL <= level <= NBACK_MAX_LEVEL:
        raise ValueError(f"level must be {NBACK_MIN_LEVEL}~{NBACK_MAX_LEVEL}")
    rng = random.Random(seed)
    length = level + judged  # 자동 단계의 구간은 판정 칸이 10개라 길이를 받아서 씁니다(§17)
    # 일치 칸이 너무 적거나 많으면 연습이 안 되므로 범위(20~40%) 안에 들 때까지 다시 뽑습니다.
    # rng가 seed로 고정돼 있어서 다시 뽑아도 결과는 결정적입니다.
    while True:
        seq: list[str] = []
        targets: list[bool] = []
        for i in range(length):
            if i >= level and rng.random() < NBACK_TARGET_RATE:
                seq.append(seq[i - level])
                targets.append(True)
            else:
                # 일부러 "N칸 전"과 다른 도형만 고릅니다. 우연히 같아지면 의도하지 않은 일치 칸이 생기기 때문.
                banned = seq[i - level] if i >= level else None
                seq.append(rng.choice([s for s in NBACK_SHAPES if s != banned]))
                targets.append(False)
        count = sum(targets)
        if round(judged * 0.2) <= count <= round(judged * 0.4):
            break
    config = {"n": level, "length": length, "show_ms": NBACK_SHOW_MS[level]}
    items = [
        {"index": i, "shape": s, "is_target": t, "judged": i >= level}
        for i, (s, t) in enumerate(zip(seq, targets))
    ]
    return config, items


def recommend_level(level: int, score: int) -> int:
    """이번 점수로 다음 판 단계를 권합니다. 강요하지 않고 화면에서 고를 수 있게 기본값으로만 씁니다."""
    if score >= LEVEL_UP_SCORE:
        return min(NBACK_MAX_LEVEL, level + 1)
    if score < LEVEL_DOWN_SCORE:
        return max(NBACK_MIN_LEVEL, level - 1)
    return level


def public_nback(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    # 도형 순서는 화면에 보여야 하므로 숨길 수 없지만, 정답 표시(is_target)는 빼고 보냅니다.
    return [{"index": it["index"], "shape": it["shape"]} for it in items]


# ---------- 규칙 찾기 (도형 수열) ----------
RULE_SHAPES = ["circle", "square", "triangle", "diamond"]
ROTATE_SHAPE = "arrow"
RULE_COLORS = ["indigo", "amber", "emerald", "rose"]
RULE_QUESTIONS = 10
RULE_TIME_LIMIT_MS = 40000
RULE_CATEGORIES = ["count", "color", "rotate", "combo"]
# 칸 하나 = 같은 도형 count개를 color로 칠하고 rotation도만큼 돌린 그림
MAX_COUNT = 7


def _rule_question(rng: random.Random, kind: str) -> dict[str, Any]:
    """규칙 하나로 수열 4칸 + 정답 1칸을 만들고, 보기 4개(정답 1 + 오답 3)를 섞습니다."""
    # combo는 두 규칙을 함께 적용합니다. 어떤 두 규칙인지는 rng가 고릅니다.
    parts = rng.choice([["count", "color"], ["rotate", "color"], ["count", "rotate"]]) if kind == "combo" else [kind]

    # rotate가 들어가면 화살표를 씁니다. 원·네모는 돌려도 똑같아 보이고, 세모도 120°마다 같은 모양이 되어
    # 45° 단위 회전이 서로 헷갈립니다(실제 화면 점검에서 확인). 화살표는 360° 안에서 겹치는 각도가 없습니다.
    shape = ROTATE_SHAPE if "rotate" in parts else rng.choice(RULE_SHAPES)
    count_start = rng.randint(1, 2) if "count" in parts else rng.randint(1, 3)
    count_step = 1 if "count" in parts else 0
    palette = rng.sample(RULE_COLORS, 3) if "color" in parts else [rng.choice(RULE_COLORS)]
    rot_step = rng.choice([45, 90]) if "rotate" in parts else 0
    rot_start = rng.choice([0, 90, 180, 270]) if "rotate" in parts else 0

    def tile(i: int) -> dict[str, Any]:
        return {
            "shape": shape,
            "count": count_start + count_step * i,
            "color": palette[i % len(palette)],
            "rotation": (rot_start + rot_step * i) % 360,
        }

    sequence = [tile(i) for i in range(4)]
    answer = tile(4)

    # 오답 보기는 정답에서 "속성 하나만" 바꿔 만듭니다. 전혀 다른 그림이면 너무 쉬워 연습이 안 되기 때문.
    candidates: list[dict[str, Any]] = []
    for c in (answer["count"] - 1, answer["count"] + 1):
        if 1 <= c <= MAX_COUNT:
            candidates.append({**answer, "count": c})
    for col in RULE_COLORS:
        if col != answer["color"]:
            candidates.append({**answer, "color": col})
    for delta in (45, 90, 180):
        candidates.append({**answer, "rotation": (answer["rotation"] + delta) % 360})
    # 화살표가 아니면 회전 차이가 눈에 안 보이거나 헷갈려 정답과 똑같아 보이므로 회전 오답은 뺍니다.
    if shape != ROTATE_SHAPE:
        candidates = [c for c in candidates if c["rotation"] == answer["rotation"]]
    # 규칙과 관련된 속성을 바꾼 오답을 먼저 쓰면, 규칙을 제대로 본 사람만 고를 수 있습니다.
    related = [c for c in candidates if any(_differs_in(c, answer, p) for p in parts)]
    others = [c for c in candidates if c not in related]
    rng.shuffle(related)
    rng.shuffle(others)
    distractors: list[dict[str, Any]] = []
    for c in related + others:
        if c not in distractors and c != answer:
            distractors.append(c)
        if len(distractors) == 3:
            break

    options = distractors + [answer]
    rng.shuffle(options)
    return {
        "category": kind,
        "rules": parts,
        "sequence": sequence,
        "options": options,
        "answer": options.index(answer),
    }


def _differs_in(a: dict[str, Any], b: dict[str, Any], part: str) -> bool:
    key = {"count": "count", "color": "color", "rotate": "rotation"}[part]
    return a[key] != b[key]


def make_rule(seed: int) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    rng = random.Random(seed)
    # 쉬운 단일 규칙 6문항(종류별 2개, 순서 섞음) 다음에 두 규칙 조합 4문항: 뒤로 갈수록 어려워지게.
    singles = ["count", "count", "color", "color", "rotate", "rotate"]
    rng.shuffle(singles)
    kinds = singles + ["combo"] * 4
    items = [{"index": i, **_rule_question(rng, k)} for i, k in enumerate(kinds)]
    config = {"questions": RULE_QUESTIONS, "time_limit_ms": RULE_TIME_LIMIT_MS}
    return config, items


def public_rule(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    # 정답 번호(answer)와 규칙 종류(category, rules)는 힌트가 되므로 제출 전에는 보내지 않습니다.
    return [{"index": it["index"], "sequence": it["sequence"], "options": it["options"]} for it in items]


# ---------- 연습 문항 (설계서 §9-3) ----------
NBACK_PRACTICE_JUDGED = 8
RULE_PRACTICE_KINDS = ["count", "color"]


def make_nback_practice(seed: int, level: int) -> list[dict[str, Any]]:
    """채점하지 않는 짧은 연습(판단 칸 8개). 정답(is_target)을 포함해 보내 화면이 바로 맞음·틀림을 알려 줍니다."""
    rng = random.Random(seed)
    length = level + NBACK_PRACTICE_JUDGED
    while True:
        seq: list[str] = []
        targets: list[bool] = []
        for i in range(length):
            if i >= level and rng.random() < 0.35:
                seq.append(seq[i - level])
                targets.append(True)
            else:
                banned = seq[i - level] if i >= level else None
                seq.append(rng.choice([s for s in NBACK_SHAPES if s != banned]))
                targets.append(False)
        # 연습인데 일치 칸이 하나도 없으면 "언제 누르는지"를 못 익히므로 2~4개가 될 때까지 다시 뽑습니다.
        if 2 <= sum(targets) <= 4:
            break
    return [
        {"index": i, "shape": s, "is_target": t, "judged": i >= level}
        for i, (s, t) in enumerate(zip(seq, targets))
    ]


def make_rule_practice(seed: int) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    return [{"index": i, **_rule_question(rng, k)} for i, k in enumerate(RULE_PRACTICE_KINDS)]


# ---------- 공통 진입점 ----------
# 순환 import를 피하려고 새 게임 모듈은 여기서 불러옵니다(두 모듈은 games.py를 import하지 않습니다).
from . import digits, hanoi, rotation, stroop  # noqa: E402

GAME_NAMES = ["nback", "rule", "stroop", "rotation", "hanoi", "digits"]
PUBLIC = {
    "nback": public_nback,
    "rule": public_rule,
    "stroop": stroop.public,
    "rotation": rotation.public,
    "hanoi": hanoi.public,
    "digits": digits.public,
}
# 게임별 답(choice)으로 받을 수 있는 값. 범위를 벗어난 답은 핸들러가 422로 거릅니다.
CHOICE_RANGE = {"nback": (0, 1), "rule": (-1, 3), "stroop": (-1, 3), "rotation": (-1, 1)}
# 게임마다 답안에서 쓰는 칸. 보기형 게임은 choice, 원판 옮기기는 이동 목록(moves), 숫자 기억은 입력한 숫자(digits).
ANSWER_FIELD = {**{g: "choice" for g in CHOICE_RANGE}, "hanoi": "moves", "digits": "digits"}


def make_game(game: str, seed: int, level: Optional[int] = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    if game == "nback":
        return make_nback(seed, level or NBACK_DEFAULT_LEVEL)
    if game == "stroop":
        return stroop.make(seed)
    if game == "rotation":
        return rotation.make(seed)
    if game == "hanoi":
        return hanoi.make(seed)
    if game == "digits":
        return digits.make(seed)
    return make_rule(seed)


def make_practice(game: str, seed: int, level: Optional[int] = None) -> list[dict[str, Any]]:
    """연습 문항은 본 문제와 다른 seed(seed + 1)로 만듭니다. 같은 seed면 연습이 본 문제의 앞부분과 똑같아지기 때문."""
    practice_seed = seed + 1
    if game == "nback":
        return make_nback_practice(practice_seed, level or NBACK_DEFAULT_LEVEL)
    if game == "stroop":
        return stroop.make_practice(practice_seed)
    if game == "rotation":
        return rotation.make_practice(practice_seed)
    if game == "hanoi":
        return hanoi.make_practice(practice_seed)
    if game == "digits":
        return digits.make_practice(practice_seed)
    return make_rule_practice(practice_seed)


def public_items(game: str, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return PUBLIC[game](items)


def _avg(values: list[int]) -> Optional[int]:
    return round(sum(values) / len(values)) if values else None


def score_nback(items: list[dict[str, Any]], answers: dict[int, dict[str, Any]]) -> dict[str, Any]:
    """answers: {index: {"choice": 1(같아요) | 0(넘김), "rt_ms": int}}. 답이 없는 칸은 넘긴 것으로 봅니다."""
    rows, flags, rts = [], [], []
    hits = targets = rejections = non_targets = 0
    for it in items:
        if not it["judged"]:
            continue
        ans = answers.get(it["index"])
        pressed = bool(ans and ans["choice"] == 1)
        too_fast = bool(pressed and ans["rt_ms"] < MIN_HUMAN_RT_MS)
        correct = pressed == it["is_target"] and not too_fast
        if too_fast:
            flags.append({"index": it["index"], "reason": "too_fast"})
        elif pressed:
            rts.append(ans["rt_ms"])
        if it["is_target"]:
            targets += 1
            hits += correct
        else:
            non_targets += 1
            rejections += correct
        rows.append({
            "index": it["index"],
            "shape": it["shape"],
            "category": "target" if it["is_target"] else "non_target",
            "expected": 1 if it["is_target"] else 0,
            "choice": 1 if pressed else 0,
            "correct": correct,
        })
    total = len(rows)
    right = sum(r["correct"] for r in rows)
    # 점수는 "같은 칸 알아챈 비율"과 "다른 칸에서 참은 비율"의 평균입니다.
    # 단순 정답률로 매기면 일치 칸이 30% 정도뿐이라 아무것도 안 눌러도 70점이 나옵니다(실제 화면 점검에서 확인).
    # 평균으로 매기면 가만히 있으면 50점, 아무 데나 다 눌러도 50점이라 "진짜로 기억한 만큼"만 점수가 오릅니다.
    hit_rate = hits / targets if targets else 1.0
    rejection_rate = rejections / non_targets if non_targets else 1.0
    return {
        "score": round((hit_rate + rejection_rate) / 2 * 100),
        "accuracy": round(right / total, 3),
        "avg_rt_ms": _avg(rts),
        "items": rows,
        "flags": flags,
        # AI 해설에 넘길 유형별 정답률. 일치 칸을 놓친 것과 아닌 칸에 누른 것은 원인이 달라 따로 셉니다.
        "by_category": {
            "target": {"correct": hits, "total": targets},
            "non_target": {"correct": rejections, "total": non_targets},
        },
    }


def score_rule(items: list[dict[str, Any]], answers: dict[int, dict[str, Any]]) -> dict[str, Any]:
    """answers: {index: {"choice": 0~3 | -1(시간 초과), "rt_ms": int}}. 답이 없는 문항은 시간 초과로 봅니다."""
    rows, flags, rts = [], [], []
    by_cat = {c: {"correct": 0, "total": 0} for c in RULE_CATEGORIES}
    for it in items:
        ans = answers.get(it["index"])
        choice = ans["choice"] if ans else -1
        too_fast = bool(ans and choice >= 0 and ans["rt_ms"] < MIN_HUMAN_RT_MS)
        correct = choice == it["answer"] and not too_fast
        if too_fast:
            flags.append({"index": it["index"], "reason": "too_fast"})
        elif choice >= 0:
            rts.append(ans["rt_ms"])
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
    return {
        "score": right * 10,
        "accuracy": round(right / len(rows), 3),
        "avg_rt_ms": _avg(rts),
        "items": rows,
        "flags": flags,
        "by_category": by_cat,
    }


def score_game(game: str, items: list[dict[str, Any]], answers: dict[int, dict[str, Any]]) -> dict[str, Any]:
    if game == "nback":
        return score_nback(items, answers)
    if game == "stroop":
        return stroop.score(items, answers, MIN_HUMAN_RT_MS)
    if game == "rotation":
        return rotation.score(items, answers, MIN_HUMAN_RT_MS)
    if game == "hanoi":
        return hanoi.score(items, answers)
    if game == "digits":
        return digits.score(items, answers)
    return score_rule(items, answers)


# 시계 오차를 생각해 최소 시간의 95%까지는 정상으로 봅니다.
MIN_SHOW_RATIO = 0.95


def min_show_ms(game: str, config: dict[str, Any], items: list[dict[str, Any]], answered: set[int]) -> int:
    """도형·숫자를 정해진 속도로 다 보여 주는 데 꼭 필요한 시간(설계서 §18-1).

    이보다 빨리 제출됐다면 제시 속도를 바꾼 판입니다. 나머지 게임은 스스로 빨리 답할 수 있어 0입니다.
    """
    if game == "nback":
        return config["length"] * config["show_ms"]
    if game == "digits":
        # 멈춤 규칙 때문에 보여 주지 않은 시도가 있으므로 답한 시도만 셉니다.
        return sum(it["length"] * config["show_ms"] for it in items if it["index"] in answered)
    return 0


def is_too_short(elapsed_ms: float, need_ms: int) -> bool:
    return elapsed_ms < need_ms * MIN_SHOW_RATIO


def max_index(game: str, config: dict[str, Any]) -> int:
    if game == "nback":
        return config["length"] - 1
    if game in ("stroop", "rotation", "hanoi", "digits"):
        return config["questions"] - 1
    return RULE_QUESTIONS - 1
