"""총운 100점 → 5단계 (설계서 §16-3).

schema.py와 fortune_seed.py가 함께 쓰는데, fortune_seed가 schema를 import하므로
규칙을 여기 따로 두어 서로 import하는 고리(순환 import)를 피한다.
"""

# 총운 범위. 바닥을 30점에 두어 '최악의 날'을 만들지 않는 원칙은 별 5개 시절과 같다.
OVERALL_MIN, OVERALL_MAX = 30, 100

# (이 점수 이상, 단계, 이름). 문구·달력 색을 이 5단계로 고른다.
OVERALL_GRADES = ((90, 5, "아주 좋음"), (75, 4, "좋음"), (60, 3, "보통"), (45, 2, "숨 고르기"), (0, 1, "쉬어 가기"))


def overall_grade(score: int) -> tuple[int, str]:
    """총운 점수 → (단계 1~5, 이름)."""
    for floor, grade, label in OVERALL_GRADES:
        if score >= floor:
            return grade, label
    return 1, OVERALL_GRADES[-1][2]
