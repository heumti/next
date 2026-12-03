"""판정 규칙 (원칙 1: 판정은 코드와 공개 자료가 한다).

AI가 아니라 이 파일의 함수들이 등급과 위험 신호를 정합니다. 그래서 같은 입력이면 항상 같은 판정이 나오고,
테스트로 규칙 하나하나를 확인할 수 있습니다. 기준값(허용 오차, 사기 문구)은 설계서 7장의 임시 기본값입니다.
"""

import re
from typing import Optional

from .schema import Grade, RiskSignal

# "일치"로 인정할 오차: 단위를 맞춘 뒤 5% 이내 (설계서 7장, 사람이 나중에 조정)
MATCH_TOLERANCE = 0.05

# 사기·과장 문구 목록 (설계서 7장 임시안). 공백을 지운 글에서 찾으므로 띄어쓰기 차이에 강합니다.
SCAM_PHRASES = (
    "확정수익",
    "원금보장",
    "지금안사면",
    "세력매집",
    "100%상승",
    "무조건오른",
    "작전주",
    "급등임박",
    "손실없",
    "몰빵",
)

_UNIT = {"조": 10**12, "억": 10**8, "만": 10**4}
_AMOUNT_RE = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(조|억|만)?")


def parse_amount_krw(text: Optional[str]) -> Optional[float]:
    """"1조 2,000억", "5,000억", "1.2조" 같은 표현을 원 단위 숫자로 바꿉니다. 못 읽으면 None."""
    if not text:
        return None
    total = 0.0
    found = False
    for number, unit in _AMOUNT_RE.findall(text):
        found = True
        total += float(number.replace(",", "")) * _UNIT.get(unit, 1)
    return total if found else None


def format_krw(amount: float) -> str:
    """원 단위 숫자를 사람이 읽기 쉬운 "1조 2,000억 원" 형태로 바꿉니다."""
    jo, rest = divmod(round(amount), 10**12)
    eok = rest // 10**8
    parts = []
    if jo:
        parts.append(f"{jo:,}조")
    if eok or not jo:
        parts.append(f"{eok:,}억")
    return " ".join(parts) + " 원"


def grade_financial(claimed: float, actual: float, year_stated: bool) -> Grade:
    """실적 주장 판정.

    - 오차 5% 이내 + 연도를 밝힘 → 일치
    - 오차 5% 이내지만 연도를 안 밝힘 → 맥락 누락 (어느 해 숫자인지 빠져 오해 여지가 있음)
    - 그 밖 → 불일치
    """
    if actual == 0:
        return "일치" if claimed == 0 and year_stated else "불일치"
    close = abs(claimed - actual) / abs(actual) <= MATCH_TOLERANCE
    if not close:
        return "불일치"
    return "일치" if year_stated else "맥락 누락"


def find_scam_phrases(text: str) -> list[str]:
    squashed = re.sub(r"\s+", "", text)
    return [p for p in SCAM_PHRASES if p in squashed]


def risk_signals(text: str, has_recent_disclosure: Optional[bool]) -> list[RiskSignal]:
    """위험 신호 (1차): 사기 문구 일치, 관련 공시 없음. None은 '종목을 몰라 판단 못 함'."""
    signals: list[RiskSignal] = []
    phrases = find_scam_phrases(text)
    if phrases:
        signals.append(RiskSignal(code="scam_phrase", label=f"과장·사기성 문구: {', '.join(phrases)}"))
    if has_recent_disclosure is False:
        signals.append(RiskSignal(code="no_disclosure", label="최근 90일 동안 이 회사의 DART 공시가 없습니다"))
    return signals


def recognize_stock(text: str, ai_names: list[Optional[str]], corps: dict[str, str]) -> Optional[str]:
    """종목 인식: corps는 {회사명: 종목코드}. 찾은 회사명을 돌려줍니다.

    1순위로 AI가 뽑은 회사명이 목록과 정확히 같은지 보고, 없으면 글 안에서 목록의 회사명을 직접 찾습니다.
    긴 이름부터 찾는 이유: "삼성전자우"와 "삼성전자"처럼 짧은 이름이 긴 이름 안에 들어 있는 경우를 피하려고.
    """
    for name in ai_names:
        if name and name.strip() in corps:
            return name.strip()
    for name in sorted(corps, key=len, reverse=True):
        if len(name) >= 2 and name in text:
            return name
    return None
