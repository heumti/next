"""판정 규칙 (원칙 1: 판정은 코드와 공개 자료가 한다).

AI가 아니라 이 파일의 함수들이 등급과 위험 신호를 정합니다. 그래서 같은 입력이면 항상 같은 판정이 나오고,
테스트로 규칙 하나하나를 확인할 수 있습니다. 기준값(허용 오차, 사기 문구)은 설계서 7장의 임시 기본값입니다.
"""

import re
from datetime import date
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
    """원 단위 숫자를 사람이 읽기 쉬운 "1조 2,000억 원" 형태로 바꿉니다. 적자(음수)는 앞에 -를 붙입니다."""
    if amount < 0:
        return "-" + format_krw(-amount)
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


# ---------- 분기·반기 실적 (3차) ----------
GROWTH_TOLERANCE_PCT = 5.0  # 증감률 주장 허용 오차: 5%p (설계서 10-2 임시값)

# 보고서가 확실히 나와 있는 날 = 법정 제출 기한 다음 날 (사업보고서 90일, 분기·반기 45일).
# 기한 전에 내는 회사도 많지만, '아직 안 나온 보고서'를 찾다가 자료 없음으로 오판하지 않도록 보수적으로 잡습니다.
_REPORT_READY = {"1분기": (5, 16), "반기": (8, 15), "3분기": (11, 15)}

# 주장 속 기간 → (보고서, 어떤 값과 대조하나). "3개월"은 그 분기만, "누적"은 연초부터 그 분기 끝까지.
PERIOD_TO_REPORT = {
    "연간": ("연간", "연간"),
    "1분기": ("1분기", "3개월"),
    "2분기": ("반기", "3개월"),
    "상반기": ("반기", "누적"),
    "3분기": ("3분기", "3개월"),
}


def latest_report_year(report: str, today: date) -> int:
    """연도를 밝히지 않은 주장에 쓸 '가장 최근에 나온' 보고서의 사업연도."""
    if report == "연간":
        return today.year - 1 if today >= date(today.year, 4, 1) else today.year - 2
    month, day = _REPORT_READY[report]
    return today.year if today >= date(today.year, month, day) else today.year - 1


def latest_quarter(today: date) -> tuple[int, str]:
    """'이번 분기'처럼 흐린 주장에 쓸 가장 최근 분기: (사업연도, 주장 기간 값)."""
    for report, period in (("3분기", "3분기"), ("반기", "2분기"), ("1분기", "1분기")):
        month, day = _REPORT_READY[report]
        if today >= date(today.year, month, day):
            return today.year, period
    return today.year - 1, "3분기"  # 연초~5월 중순: 4분기 단독 공시가 없으므로 작년 3분기


def grade_turnaround(claim: str, prior: float, current: float, stated: bool) -> Grade:
    """흑자전환 = 전년 동기 적자(0 이하) → 이번 흑자, 적자전환은 반대. 맞으면 일치(기간을 흐리면 맥락 누락)."""
    happened = (prior <= 0 < current) if claim == "흑자전환" else (prior >= 0 > current)
    if not happened:
        return "불일치"
    return "일치" if stated else "맥락 누락"


def growth_pct(prior: float, current: float) -> Optional[float]:
    """전년 동기 대비 증감률 %. 전년이 0 이하(적자)면 비율이 의미가 없어 None."""
    if prior <= 0:
        return None
    return (current / prior - 1) * 100


def grade_growth(claimed_pct: float, actual_pct: float, stated: bool) -> Grade:
    if abs(claimed_pct - actual_pct) > GROWTH_TOLERANCE_PCT:
        return "불일치"
    return "일치" if stated else "맥락 누락"


# ---------- 공시 시점 · 자금 조달 (3차) ----------
RECENT_DISCLOSURE_DAYS = 90  # 이 안의 공시는 '최근 소식'. 90일~1년 사이는 오래된 호재일 수 있어 맥락 누락
FUNDING_WORDS = ("전환사채권발행결정", "신주인수권부사채권발행결정", "유상증자결정")


def grade_disclosure_age(days_ago: int) -> Grade:
    return "일치" if days_ago <= RECENT_DISCLOSURE_DAYS else "맥락 누락"


def is_correction(title: str) -> bool:
    """[기재정정]·[첨부정정] 등은 같은 결정을 고친 공시라, 건수를 셀 때 빼야 중복이 안 됩니다."""
    return title.startswith("[") and "정정" in title.split("]")[0]


def funding_titles(titles: list[str]) -> list[str]:
    """전환사채·신주인수권부사채 발행, 유상증자 결정 공시 (정정 공시 제외).
    '자기전환사채 취득'처럼 회사가 사들이는 공시는 주식 수를 늘리지 않으므로 FUNDING_WORDS와 겹치지 않게 골랐습니다."""
    squashed = [(t, re.sub(r"[\sㆍ·]", "", t)) for t in titles if not is_correction(t)]
    return [t for t, s in squashed if any(w in s for w in FUNDING_WORDS)]


# ---------- 주가 (2차) ----------
PRICE_TOLERANCE_PCT = 3.0  # 주가 주장 허용 오차: 등락률 차이 3%p 이내 (설계서 9-3 임시값)
DEFAULT_PERIOD_DAYS = 5  # 기간을 안 밝힌 주가 주장은 5거래일로 가정
SURGE_WINDOW = 5  # 급등: 5거래일 동안
SURGE_THRESHOLD_PCT = 30.0  # +30% 이상 오르면
SURGE_LOOKBACK = 20  # 최근 20거래일 안에서 찾음
WARNING_WORDS = ("투자주의", "투자경고", "투자위험")


def price_change_pct(closes: list[float], period_days: int) -> Optional[float]:
    """마지막 거래일 종가가 period_days 거래일 전 종가보다 몇 % 변했는지. 자료가 모자라면 None."""
    if period_days <= 0 or len(closes) <= period_days or closes[-1 - period_days] == 0:
        return None
    return (closes[-1] / closes[-1 - period_days] - 1) * 100


def grade_price(claimed_pct: float, actual_pct: float, period_stated: bool) -> Grade:
    """주가 주장 판정: 3%p 이내 + 기간 명시 → 일치, 기간 없음 → 맥락 누락, 그 밖 → 불일치."""
    if abs(claimed_pct - actual_pct) > PRICE_TOLERANCE_PCT:
        return "불일치"
    return "일치" if period_stated else "맥락 누락"


def find_surge_start(closes: list[float]) -> Optional[int]:
    """최근 20거래일 안에 '5거래일 +30% 이상' 구간이 있으면, 오르기 시작한 날의 위치(인덱스)를 돌려줍니다.

    i일 종가 → i+5일 종가가 +30% 이상인 첫 구간을 찾고, 그 구간 안에서 전날보다 처음 오른 날을 시작일로 봅니다.
    (구간 첫날이 보합일 수도 있어서 i+1을 그대로 쓰면 하루 일찍 표시됩니다.)
    구간의 끝(i+5)이 최근 20거래일 안에 들어오는 것만 봅니다.
    """
    first = max(0, len(closes) - SURGE_LOOKBACK - SURGE_WINDOW)
    for i in range(first, len(closes) - SURGE_WINDOW):
        if closes[i] and (closes[i + SURGE_WINDOW] / closes[i] - 1) * 100 >= SURGE_THRESHOLD_PCT:
            return next(j for j in range(i + 1, i + SURGE_WINDOW + 1) if closes[j] > closes[j - 1])
    return None


def market_warning_titles(titles: list[str]) -> list[str]:
    """공시 제목 중 시장경보(투자주의·경고·위험) 지정으로 보이는 것. 공식 API가 없어 제목으로 대신 판단합니다."""
    return [t for t in titles if any(w in t for w in WARNING_WORDS)]


def find_scam_phrases(text: str) -> list[str]:
    squashed = re.sub(r"\s+", "", text)
    return [p for p in SCAM_PHRASES if p in squashed]


def risk_signals(
    text: str,
    has_recent_disclosure: Optional[bool],
    surge_day: Optional[str] = None,
    warnings: Optional[list[str]] = None,
    funding: Optional[list[str]] = None,
) -> list[RiskSignal]:
    """위험 신호: 사기 문구, 관련 공시 없음, 급등, 시장경보, 자금 조달. has_recent_disclosure None은 '판단 못 함'."""
    signals: list[RiskSignal] = []
    phrases = find_scam_phrases(text)
    if phrases:
        signals.append(RiskSignal(code="scam_phrase", label=f"과장·사기성 문구: {', '.join(phrases)}"))
    if has_recent_disclosure is False:
        signals.append(RiskSignal(code="no_disclosure", label="최근 90일 동안 이 회사의 DART 주요사항·거래소 공시가 없습니다"))
    if surge_day:
        signals.append(
            RiskSignal(
                code="surge",
                label=f"급등: {surge_day}부터 {SURGE_WINDOW}거래일 동안 +{SURGE_THRESHOLD_PCT:.0f}% 이상 올랐습니다",
            )
        )
    if warnings:
        signals.append(RiskSignal(code="market_warning", label=f"시장경보 공시: {', '.join(warnings)}"))
    if funding:
        # 자금 조달 자체는 정상적인 경영 활동이라, 단정하지 않고 확인할 점만 알려 줍니다 (설계서 10-4).
        signals.append(
            RiskSignal(
                code="funding",
                label=f"최근 1년 전환사채·유상증자 등 결정 공시 {len(funding)}건: "
                "자금 조달 자체가 나쁜 것은 아니지만, 급등 직후라면 새 주식이 시장에 풀릴 수 있는지 확인해 보세요",
            )
        )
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


# ---------- 판단 훈련 (4차, 설계서 §11) ----------
QUIZ_HORIZON = 20  # 결과를 보는 기간: 판단 실행(D+1 시가) 뒤 20거래일
QUIZ_THRESHOLD_PCT = 10.0  # +10% 이상 매수, -10% 이하 매도, 그 사이 관망 (임시값)
QUIZ_BEFORE_DAYS = 260  # 문제 차트에 필요한 공시 전 거래일 수 (주봉 52주 = 약 260거래일)
VOLUME_SPIKE_RATIO = 3.0  # 직전 5일 평균 거래량이 그 전 55일 평균의 3배 이상이면 급증
MA_DAYS = 20

CHOICE_LABEL = {"buy": "매수", "hold": "현금 관망", "sell": "매도"}

# (제목 핵심어, 종류 이름, 일반적 의미). 의미 문구는 AI가 아니라 코드가 고정합니다 (설명이 사례마다 흔들리지 않게).
QUIZ_KINDS = (
    ("공급계약", "공급계약 체결", "회사가 큰 판매·공급 계약을 맺었다는 공시입니다. 매출이 늘 것이라는 기대가 생기지만, 계약 규모가 매출에 비해 얼마나 큰지와 실제로 이행되는지가 중요합니다."),
    ("유상증자결정", "유상증자", "새 주식을 발행해 돈을 모은다는 공시입니다. 주식 수가 늘어 기존 주주의 몫이 줄어들(희석) 수 있습니다."),
    ("전환사채권발행결정", "전환사채 발행", "나중에 주식으로 바꿀 수 있는 채권을 발행한다는 공시입니다. 주식으로 바뀌면 시장에 풀리는 물량이 늘 수 있습니다."),
    ("풍문또는보도에대한해명", "풍문·보도 해명", "시장에 도는 소문이나 보도에 대해 회사가 사실 여부를 밝히는 공시입니다. '미확정'이면 아직 정해진 것이 없다는 뜻입니다."),
    ("투자주의종목지정", "투자주의 지정", "주가가 이상하게 오르는 등의 이유로 거래소가 투자자에게 주의를 요구한 것입니다."),
    ("투자경고종목지정", "투자경고 지정", "투자주의보다 한 단계 높은 거래소 경고입니다. 계속되면 거래가 정지될 수도 있습니다."),
    ("영업(잠정)실적", "잠정 실적 발표", "정식 보고서 전에 회사가 먼저 알리는 실적 추정치입니다. 시장 예상보다 좋은지 나쁜지에 따라 반응이 갈립니다."),
)


def quiz_kind(title: str) -> Optional[tuple[str, str]]:
    """문제로 쓸 공시면 (종류 이름, 의미). 정정 공시는 원래 공시와 겹치므로 쓰지 않습니다."""
    if is_correction(title):
        return None
    squashed = re.sub(r"[\sㆍ·]", "", title)
    for word, label, meaning in QUIZ_KINDS:
        if word in squashed:
            return label, meaning
    return None


def correct_choice(return_pct: float) -> str:
    if return_pct >= QUIZ_THRESHOLD_PCT:
        return "buy"
    if return_pct <= -QUIZ_THRESHOLD_PCT:
        return "sell"
    return "hold"


def quiz_path(entry: float, closes_after: list[float]) -> tuple[float, int, float, int]:
    """판단 실행 가격 대비 기간 중 최고·최저 종가 (%와 D+n). closes_after[0]이 D+1."""
    hi = max(range(len(closes_after)), key=lambda i: closes_after[i])
    lo = min(range(len(closes_after)), key=lambda i: closes_after[i])
    return (
        round((closes_after[hi] / entry - 1) * 100, 1), hi + 1,
        round((closes_after[lo] / entry - 1) * 100, 1), lo + 1,
    )


def quiz_facts(closes: list[float], volumes: list[float]) -> list[tuple[str, str]]:
    """문제를 낼 때(D-1까지) 차트에서 보이던 사실. 마지막 값이 D-1입니다.
    결과를 보기 전 정보만 쓰므로, '그때 무엇을 볼 수 있었나'를 알려 주는 근거가 됩니다."""
    facts: list[tuple[str, str]] = []
    n = len(closes)
    if n > 60 and closes[-61]:
        change = (closes[-1] / closes[-61] - 1) * 100
        facts.append(("change_60", f"공시 전 60거래일 동안 주가가 {change:+.1f}% 움직였습니다"))
    surge = find_surge_start(closes)
    if surge is not None:
        facts.append(("surge", f"공시 직전 D-{n - surge}부터 5거래일 동안 +{SURGE_THRESHOLD_PCT:.0f}% 이상 급등했습니다"))
    if len(volumes) >= 60:
        recent = sum(volumes[-5:]) / 5
        before = sum(volumes[-60:-5]) / 55
        if before and recent / before >= VOLUME_SPIKE_RATIO:
            facts.append(("volume_spike", f"공시 직전 5일 평균 거래량이 그 전보다 {recent / before:.1f}배 많았습니다"))
    if n >= MA_DAYS:
        ma = sum(closes[-MA_DAYS:]) / MA_DAYS
        gap = (closes[-1] / ma - 1) * 100
        where = "위" if gap >= 0 else "아래"
        facts.append(("ma20", f"공시 전날 종가가 20일 평균 가격보다 {abs(gap):.1f}% {where}에 있었습니다"))
    return facts
