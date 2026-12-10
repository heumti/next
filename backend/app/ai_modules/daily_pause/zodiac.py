"""생일(월·일) → 12별자리 판정. AI 없이 표만으로 정한다.

경계일은 국내에서 흔히 쓰는 표를 따른다. 출처마다 하루씩 다른 경우가 있지만(태양이 별자리를
옮겨 가는 시각이 해마다 조금씩 달라서), 재미용 콘텐츠라 한 가지 표로 고정해 결과가 늘 같게 한다.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Sign:
    key: str
    name: str
    symbol: str
    start: tuple[int, int]  # (월, 일): 이 날부터 이 별자리
    end: tuple[int, int]  # (월, 일): 이 날까지 이 별자리

    @property
    def period(self) -> str:
        return f"{self.start[0]}/{self.start[1]}~{self.end[0]}/{self.end[1]}"


# 염소자리는 해를 넘기므로(12/25~1/19) 시작일 순서로 훑을 때 맨 끝에서 따로 처리한다.
SIGNS: tuple[Sign, ...] = (
    Sign("capricorn", "염소자리", "♑", (12, 25), (1, 19)),
    Sign("aquarius", "물병자리", "♒", (1, 20), (2, 18)),
    Sign("pisces", "물고기자리", "♓", (2, 19), (3, 20)),
    Sign("aries", "양자리", "♈", (3, 21), (4, 19)),
    Sign("taurus", "황소자리", "♉", (4, 20), (5, 20)),
    Sign("gemini", "쌍둥이자리", "♊", (5, 21), (6, 21)),
    Sign("cancer", "게자리", "♋", (6, 22), (7, 22)),
    Sign("leo", "사자자리", "♌", (7, 23), (8, 22)),
    Sign("virgo", "처녀자리", "♍", (8, 23), (9, 23)),
    Sign("libra", "천칭자리", "♎", (9, 24), (10, 22)),
    Sign("scorpio", "전갈자리", "♏", (10, 23), (11, 22)),
    Sign("sagittarius", "사수자리", "♐", (11, 23), (12, 24)),
)


def find_sign(month: int, day: int) -> Sign:
    """(월, 일)을 튜플로 비교하면 '날짜 순서' 비교가 된다: (3, 20) < (3, 21)."""
    target = (month, day)
    found = SIGNS[0]  # 1/1~1/19는 아래 반복에서 어떤 시작일도 넘지 못하므로 염소자리로 남는다
    for sign in SIGNS[1:]:
        if target >= sign.start:
            found = sign
    if target >= SIGNS[0].start:  # 12/25~12/31
        found = SIGNS[0]
    return found
