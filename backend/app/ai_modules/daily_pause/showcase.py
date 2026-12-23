"""쉼 화분 전시관 규칙 (설계서 §15). DB 없이 판정만 하는 부분: 별명 검사, 한 화면 개수 같은 상수.

왜 별명을 따로 받나: 팀 restriction.md상 서비스는 포털 회원 표(이름·아이디)를 읽을 수 없고,
읽을 수 있더라도 아이디를 모두에게 보여 주는 것은 사생활 부담이 크다. 그래서 전시할 때만 쓰는 별명을 받는다.
"""

import re
from typing import Optional

NICKNAME_MIN = 2
NICKNAME_MAX = 10
MAX_FEATURED = 3  # 대표 꽃은 최대 3개
PAGE_SIZE = 12  # 전시관 한 번에 보여 줄 카드 수

# 한글 완성형·영문·숫자·공백만. 자모만 쓴 「ㅋㅋ」, 이모지, 특수문자는 받지 않는다(사칭·도배 줄이기).
_ALLOWED = re.compile(r"^[가-힣A-Za-z0-9 ]+$")

# 아주 짧은 금칙어 목록. 완벽한 필터가 목적이 아니라, 흔한 욕설과 운영자 사칭만 먼저 막는다.
# 비교는 공백을 지우고 소문자로 바꾼 뒤 '포함'으로 한다 (「관 리 자」, 「ADMIN」도 걸리게).
BANNED_WORDS = (
    "관리자", "운영자", "운영진", "admin", "staff",
    "시발", "씨발", "씨빨", "병신", "븅신", "개새", "새끼", "좆", "존나", "지랄", "꺼져", "닥쳐", "미친",
    "fuck", "shit", "bitch",
)


def normalize(raw: str) -> str:
    """앞뒤 공백을 지우고, 여러 칸 공백은 한 칸으로 줄인다 (화면에 보일 별명)."""
    return " ".join(raw.split())


def nickname_key(nickname: str) -> str:
    """같은 별명인지 비교할 열쇠: 공백을 지우고 소문자로. 「Pause Fan」과 「pausefan」은 같은 별명으로 본다."""
    return nickname.replace(" ", "").lower()


def check_nickname(nickname: str) -> Optional[str]:
    """별명이 규칙에 맞으면 None, 아니면 이유(reason)를 돌려준다. 정리(normalize)한 값을 넣는다."""
    if not (NICKNAME_MIN <= len(nickname) <= NICKNAME_MAX) or not _ALLOWED.match(nickname):
        return "nickname_invalid"
    key = nickname_key(nickname)
    if any(word in key for word in BANNED_WORDS):
        return "nickname_banned"
    return None
