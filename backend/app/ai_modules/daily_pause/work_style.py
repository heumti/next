"""「나의 일하는 스타일」 채점. AI 없이 코드만으로 유형을 정한다.

흐름: 답 40개(-2~2, A쪽이 +) → 문항마다 '왼쪽 성향(S·P·D·Q) 쪽 점수'로 부호를 맞춤
→ 축별 합계(-20~+20) → 비율·글자·강도 → 4글자 유형 코드.
"""

from dataclasses import dataclass

from .work_style_questions import QUESTIONS, Question
from .work_style_types import AXES

# 축 코드 → (왼쪽 글자, 오른쪽 글자). 예: "focus" → ("S", "T")
_SIDES = {key: (left, right) for key, _name, left, _ln, right, _rn in AXES}


@dataclass(frozen=True)
class AxisScore:
    key: str
    total: int  # -20~+20, +면 왼쪽 글자 쪽
    left_percent: float  # 0~100
    letter: str
    strength: str  # balanced / slight / clear


def _toward_left(q: Question, answer: int) -> int:
    """답을 '왼쪽 성향 쪽 점수'로 바꾼다.

    답은 A쪽이 +인데, A 문장이 오른쪽 성향(예: T)을 가리키는 문항도 있어서 부호를 뒤집어야 한다.
    """
    left, _right = _SIDES[q.axis]
    return answer if q.a_side == left else -answer


def _tie_break(axis: str, pairs: list[tuple[Question, int]]) -> str:
    """축 합계가 0일 때 글자를 정하는 규칙 (설계서 §4-4). 같은 답이면 늘 같은 결과가 나온다."""
    left, right = _SIDES[axis]
    # 1) 기준 문항이 중간이 아니면 그 방향  2) 화면 순서상 처음 나온 '중간이 아닌 답'
    ordered = sorted(pairs, key=lambda p: not p[0].anchor)  # 기준 문항을 맨 앞으로 (나머지는 순서 유지)
    for q, answer in ordered:
        score = _toward_left(q, answer)
        if score != 0:
            return left if score > 0 else right
    return left  # 3) 모두 중간이면 왼쪽 글자


def _strength(left_percent: float) -> str:
    stronger = max(left_percent, 100 - left_percent)
    if stronger < 60:
        return "balanced"
    if stronger < 75:
        return "slight"
    return "clear"


def score(answers: list[int]) -> tuple[str, list[AxisScore]]:
    if len(answers) != len(QUESTIONS):
        raise ValueError("답의 개수가 문항 수와 다릅니다.")

    by_axis: dict[str, list[tuple[Question, int]]] = {key: [] for key in _SIDES}
    for q, answer in zip(QUESTIONS, answers):
        by_axis[q.axis].append((q, answer))

    axes: list[AxisScore] = []
    for key, (left, right) in _SIDES.items():
        pairs = by_axis[key]
        total = sum(_toward_left(q, a) for q, a in pairs)
        max_total = 2 * len(pairs)  # 10문항 × 2점 = 20
        left_percent = round((total + max_total) / (2 * max_total) * 100, 1)
        if total > 0:
            letter = left
        elif total < 0:
            letter = right
        else:
            letter = _tie_break(key, pairs)
        axes.append(AxisScore(key, total, left_percent, letter, _strength(left_percent)))

    code = "".join(a.letter for a in axes)  # AXES 순서: 몰입·시작·판단·초점
    return code, axes
