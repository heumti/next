"""오늘의 점수·행운 항목을 '날짜 + 대상'으로 결정적으로 뽑는다.

random 모듈 대신 해시(sha256)를 쓰는 이유: 같은 날 같은 별자리면 서버를 다시 켜도,
여러 서버가 나눠 처리해도 언제나 같은 결과가 나와야 하기 때문이다 (새로고침할 때마다
운세가 바뀌면 신뢰가 깨지고, 테스트도 결정적으로 쓸 수 없다).
"""

import hashlib
from datetime import date
from typing import Optional

from .grades import OVERALL_MAX, OVERALL_MIN
from .schema import Lucky, Scores

# 일·관계·휴식 점수 후보(별 5개): 1점은 빼고 2~5점 중심으로 둔다. 기분 환기용 서비스라 "최악의 날"을 만들지 않으려는 선택.
_SCORE_POOL = (2, 3, 3, 4, 4, 5)

LUCKY_COLORS = (
    "라벤더", "민트", "코랄", "하늘색", "레몬색", "올리브", "아이보리", "버건디",
    "네이비", "피치", "세이지 그린", "모카",
)
LUCKY_KEYWORDS = (
    "산책", "정리", "따뜻한 차", "한 줄 메모", "스트레칭", "고마움 표현", "작은 완성",
    "새로운 길", "깊은 호흡", "칭찬 한마디", "물 한 잔", "가벼운 대화", "창밖 보기", "일찍 자기",
)


def _digest(*parts: str) -> bytes:
    return hashlib.sha256("|".join(parts).encode("utf-8")).digest()


def two_dice(d: bytes, lo: int, hi: int) -> int:
    """lo~hi 사이 점수를 '주사위 두 개를 더하듯' 고른다: 가운데가 흔하고 양 끝은 드물다.

    해시의 두 바이트 쌍을 각각 0~half, 0~(폭-half)로 줄여 더한다. 두 바이트(0~65535)를 쓰는 이유는
    한 바이트(0~255)를 36으로 나누면 앞쪽 값이 조금 더 자주 나오는 치우침이 생기기 때문이다.
    """
    width = hi - lo
    half = width // 2
    a = int.from_bytes(d[0:2], "big") % (half + 1)
    b = int.from_bytes(d[2:4], "big") % (width - half + 1)
    return lo + a + b


def saju_overall(day: date, key: str, band: tuple[int, int]) -> int:
    """사주 총운: 그날 오행 관계의 구간(band) 안에서 날짜·일주 해시로 고른다 → 관계의 뜻은 지키면서 날마다 조금씩 다르다."""
    return two_dice(_digest(day.isoformat(), "saju", key, "overall"), *band)


def daily_scores(day: date, mode: str, key: str, overall: Optional[int] = None) -> Scores:
    """overall을 넘기면 총운은 그 값을 쓴다 (사주는 오행 관계로 총운을 먼저 정하기 때문)."""
    d = _digest(day.isoformat(), mode, key, "scores")
    pick = lambda b: _SCORE_POOL[b % len(_SCORE_POOL)]  # noqa: E731
    return Scores(
        # 별자리 총운: 30~100점. 해시의 4~7번째 바이트를 쓴다(0~3번째는 아래 별점들이 쓴다).
        overall=overall if overall is not None else two_dice(d[4:8], OVERALL_MIN, OVERALL_MAX),
        work=pick(d[1]),
        relation=pick(d[2]),
        rest=pick(d[3]),
    )


def daily_lucky(day: date, mode: str, key: str) -> Lucky:
    return seed_lucky(day.isoformat(), mode, key)


def seed_lucky(seed: str, mode: str, key: str) -> Lucky:
    """seed: 일간은 날짜, 주간·월간은 'week:<월요일>'·'month:<YYYY-MM>' (period.Period.seed)."""
    d = _digest(seed, mode, key, "lucky")
    return Lucky(
        color=LUCKY_COLORS[d[0] % len(LUCKY_COLORS)],
        number=d[1] % 99 + 1,  # 1~99
        keyword=LUCKY_KEYWORDS[d[2] % len(LUCKY_KEYWORDS)],
    )
