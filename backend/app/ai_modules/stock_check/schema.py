"""입출력 형식(스키마). 설계서 docs/services/stock-check.md 3장과 1:1로 맞춥니다.

세 종류로 나뉩니다.
1. 요청(StockCheckRequest): 라우터가 이 형식으로 먼저 검사하고, 어긋나면 422로 돌려보냅니다.
2. AI 출력(SplitResult, Explanations): chat_json이 이 형식으로만 답하게 강제합니다.
   OpenAI 구조화 출력 규칙상 모든 필드를 기본값 없이 required로 둡니다 (없으면 null).
3. 응답(StockCheckResponse): 화면이 받는 최종 결과. 등급(grade)은 코드만 채웁니다.
"""

from typing import Literal, Optional

from pydantic import BaseModel, Field

ClaimKind = Literal["실적", "공시", "주가", "전망", "기타"]
Grade = Literal["일치", "맥락 누락", "불일치", "확인 불가", "판단 제외"]
Metric = Literal["매출액", "영업이익", "당기순이익"]
# 실적이 가리키는 기간. "2분기"는 반기 보고서의 3개월치, "상반기"는 반기 보고서의 누적(1~6월)입니다.
# "4분기"는 단독 공시가 없어 확인 불가로 처리하지만, AI가 다른 값으로 잘못 넣지 않도록 선택지에 둡니다.
Period = Literal["연간", "1분기", "2분기", "3분기", "4분기", "상반기", "최근 분기"]
Turnaround = Literal["흑자전환", "적자전환"]

DISCLAIMER = (
    "이 서비스는 매수·매도를 추천하지 않습니다. "
    "공개 자료(DART)와 대조한 결과일 뿐이며, 투자 판단과 책임은 이용자에게 있습니다."
)


# ---------- 1. 요청 ----------
class StockCheckRequest(BaseModel):
    # 이후 단계(check_image, quiz_* 등)가 추가되면 action 값으로 나눕니다 (설계서 3장).
    action: Literal["check"] = "check"
    text: str = Field(min_length=1, max_length=4000)


# ---------- 2. AI 출력 ----------
class SplitClaim(BaseModel):
    text: str  # 원문에서 뽑은 주장 한 개 (짧게 다듬은 문장)
    kind: ClaimKind
    stock_name: Optional[str]  # 주장에 나온 회사 이름 (없으면 null)
    metric: Optional[Metric]  # 실적 주장일 때 어떤 숫자인지
    amount_text: Optional[str]  # 숫자 표현 원문 그대로 (예: "5,000억", "1.2조"). 단위 변환은 코드가 함
    year: Optional[int]  # 주장이 가리키는 사업연도 (예: 2025). 없으면 null
    disclosure_keyword: Optional[str]  # 공시 주장일 때 공시 제목에 나올 핵심어 (예: "공급계약")
    change_pct: Optional[float]  # 주가 주장의 등락률 % (오름 +, 내림 -). 예: "30% 급등" → 30
    period_days: Optional[int]  # 주가 주장의 기간(거래일). 예: "5일 만에" → 5. 없으면 null
    period: Optional[Period]  # 실적 주장의 기간 (3차). 연도만 있거나 기간이 없으면 null(=연간)
    turnaround: Optional[Turnaround]  # "흑자전환"·"적자전환" 주장이면 그 값
    growth_pct: Optional[float]  # 실적 증감률 % (예: "2배" → 100, "30% 감소" → -30)


class SplitResult(BaseModel):
    claims: list[SplitClaim]


class ClaimExplanation(BaseModel):
    index: int
    explanation: str


class Explanations(BaseModel):
    items: list[ClaimExplanation]


# ---------- 3. 응답 ----------
class Stock(BaseModel):
    code: str  # 6자리 종목코드
    name: str


class Evidence(BaseModel):
    source: str  # 예: "DART 사업보고서 2025 (연결)"
    value: Optional[str] = None  # 공개 자료의 실제 값 (예: "5,000억 원")
    url: Optional[str] = None  # DART 원문 링크 (불일치면 필수)


class ClaimResult(BaseModel):
    text: str
    kind: ClaimKind
    grade: Grade
    evidence: Optional[Evidence] = None
    explanation: str = ""


class RiskSignal(BaseModel):
    code: str  # 예: "no_disclosure", "scam_phrase"
    label: str


class Candle(BaseModel):
    time: str  # YYYY-MM-DD (차트 라이브러리가 이 형식을 그대로 받음)
    open: float
    high: float
    low: float
    close: float
    volume: float


class ChartMarker(BaseModel):
    time: str
    type: Literal["surge_start", "market_warning", "funding", "received"]
    label: str


class Chart(BaseModel):
    candles: list[Candle]  # 최근 30거래일, 실제 가격·날짜 (실전 모드라 가리지 않음)
    markers: list[ChartMarker]


class StockCheckResponse(BaseModel):
    stock: Optional[Stock]
    claims: list[ClaimResult]
    risk_signals: list[RiskSignal]
    chart: Optional[Chart] = None  # 종목을 못 찾았거나 시세가 없으면 null
    notices: list[str] = []  # 외부 조회 실패로 건너뛴 판정 안내 (예: "주식시세 조회에 실패해 ...")
    disclaimer: str = DISCLAIMER
    cached: bool = False  # 같은 입력을 저장된 결과로 돌려줬는지 (비용 절감 확인용)
