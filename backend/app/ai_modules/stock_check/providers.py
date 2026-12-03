"""외부 공개 자료(DART) 조회. 실제 구현과 가짜 구현이 같은 메서드를 가집니다.

왜 둘로 나누나:
- 테스트·오프라인 개발(EXTERNAL_DATA_MOCK_MODE=true)에서는 실제 API를 부르면 안 됩니다 (키·호출 한도·결과 변동).
- 핸들러는 어느 쪽인지 모른 채 같은 메서드만 부르므로, 판정 로직을 가짜 데이터로 그대로 시험할 수 있습니다.
"""

import io
import zipfile
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Optional, Protocol
from xml.etree import ElementTree

import httpx

DART_BASE = "https://opendart.fss.or.kr/api"
DART_VIEW_URL = "https://dart.fss.or.kr/dsaf001/main.do?rcpNo={rcept_no}"
# DART 보고서 코드. 분기·반기 보고서는 그 분기 3개월치(thstrm_amount)와 누적(thstrm_add_amount)을 함께 줍니다.
REPORT_CODES = {"연간": "11011", "1분기": "11013", "반기": "11012", "3분기": "11014"}
# 실제 계정명은 회사마다 조금씩 다릅니다 (예: 삼성전자 "당기순이익(손실)"). 앞부분이 같으면 같은 지표로 봅니다.
METRIC_PREFIXES = {"매출액": ("매출액", "수익(매출액)", "영업수익"), "영업이익": ("영업이익",), "당기순이익": ("당기순이익",)}
# 회사별 공시는 지분공시(D)가 대부분이라(삼성전자 1년 2,900건 중 2,800건) 판정에 필요한 유형만 따로 받습니다.
# B 주요사항보고(유상증자·전환사채), C 발행공시, I 거래소공시(공급계약·시장경보·해명)
DISCLOSURE_TYPES = ("B", "C", "I")
DISCLOSURE_MAX_PAGES = 3  # 유형별 최대 300건. 한 번 체크에 DART 호출이 너무 늘지 않게 막음


@dataclass(frozen=True)
class Corp:
    corp_code: str  # DART 고유번호 (8자리)
    stock_code: str  # 종목코드 (6자리)
    corp_name: str


@dataclass(frozen=True)
class MetricValue:
    """한 지표의 값 (원). 연간 보고서는 누적 값이 없어 current와 같게 둡니다."""

    current: Optional[float]  # 이번 기간 (분기 보고서면 그 분기 3개월)
    current_cum: Optional[float]  # 이번 누적 (1월부터)
    prior: Optional[float]  # 전년 동기 (3개월)
    prior_cum: Optional[float]  # 전년 동기 누적


@dataclass(frozen=True)
class Financial:
    year: int
    report: str  # "연간" / "1분기" / "반기" / "3분기"
    metrics: dict[str, MetricValue]  # {"매출액": ..., "영업이익": ..., "당기순이익": ...}
    basis: str  # "연결" 또는 "별도"
    url: str  # 근거 보고서 원문


@dataclass(frozen=True)
class Disclosure:
    title: str
    date: str  # YYYYMMDD
    url: str


@dataclass(frozen=True)
class Price:
    day: date
    open: float
    high: float
    low: float
    close: float
    volume: float


class DataProvider(Protocol):
    async def list_corps(self) -> list[Corp]: ...
    async def financial(self, corp_code: str, year: int, report: str) -> Optional[Financial]: ...
    async def recent_disclosures(self, corp_code: str, days: int) -> list[Disclosure]: ...
    async def daily_prices(self, stock_code: str, start: date, end: date) -> list[Price]: ...
    def today(self) -> date: ...


# ---------------- 가짜 구현 (테스트·Mock 모드) ----------------
# 실제 회사와 혼동되지 않도록 가상의 회사와 9로 시작하는 가짜 코드만 씁니다.
FAKE_CORPS = [
    Corp("00900001", "900001", "한빛전자"),
    Corp("00900002", "900002", "푸른바이오"),
]
_E = 10**8  # 억 원


def _annual(cur: float, prior: float) -> MetricValue:
    return MetricValue(cur * _E, cur * _E, prior * _E, prior * _E)


def _quarter(cur: float, cur_cum: float, prior: float, prior_cum: float) -> MetricValue:
    return MetricValue(cur * _E, cur_cum * _E, prior * _E, prior_cum * _E)


def _fake_fin(year: int, report: str, rcept: str, **metrics: MetricValue) -> Financial:
    names = {"revenue": "매출액", "op": "영업이익", "net": "당기순이익"}
    return Financial(year, report, {names[k]: v for k, v in metrics.items()}, "연결", DART_VIEW_URL.format(rcept_no=rcept))


# 한빛전자 (단위: 억 원)
# - 2025 연간: 매출 5,000 / 영업이익 400 / 순이익 300 (2024: 4,200 / 300 / 250)
# - 2026 3분기: 3개월 매출 1,500(전년 동기 1,000 → +50%), 누적 4,100
#               3개월 영업이익 120(전년 동기 -30 → 흑자전환), 3개월 순이익 90(전년 동기 -40)
FAKE_FINANCIALS = {
    ("00900001", 2025, "연간"): _fake_fin(
        2025, "연간", "20260301000001", revenue=_annual(5000, 4200), op=_annual(400, 300), net=_annual(300, 250)
    ),
    ("00900001", 2024, "연간"): _fake_fin(
        2024, "연간", "20250301000001", revenue=_annual(4200, 3900), op=_annual(300, 280), net=_annual(250, 200)
    ),
    ("00900001", 2026, "3분기"): _fake_fin(
        2026, "3분기", "20261114000001",
        revenue=_quarter(1500, 4100, 1000, 3200), op=_quarter(120, 310, -30, 200), net=_quarter(90, 230, -40, 150),
    ),
}
FAKE_DISCLOSURES = {
    # 최신순. FAKE_TODAY(2026-11-30) 기준 며칠 전인지가 판정에 쓰입니다.
    "00900001": [
        Disclosure("단일판매ㆍ공급계약체결", "20261120", DART_VIEW_URL.format(rcept_no="20261120000001")),  # 10일 전
        Disclosure("[거래소]투자주의종목지정", "20261110", DART_VIEW_URL.format(rcept_no="20261110800001")),
        Disclosure(
            "[기재정정]주요사항보고서(전환사채권발행결정)", "20261105", DART_VIEW_URL.format(rcept_no="20261105000001")
        ),  # 정정 공시 → 자금 조달 건수에서 빠져야 함
        Disclosure("주요사항보고서(전환사채권발행결정)", "20261103", DART_VIEW_URL.format(rcept_no="20261103000001")),
        Disclosure("유상증자결정", "20261015", DART_VIEW_URL.format(rcept_no="20261015000001")),
        Disclosure("회사합병결정", "20260514", DART_VIEW_URL.format(rcept_no="20260514000001")),  # 200일 전
        Disclosure("타법인주식및출자증권취득결정", "20251015", DART_VIEW_URL.format(rcept_no="20251015000001")),  # 1년 넘음
    ],
    "00900002": [],  # 공시 없는 회사 → "관련 공시 없음" 신호 확인용
}

FAKE_TODAY = date(2026, 11, 30)  # 가짜 데이터의 '오늘'. 실제 날짜를 쓰면 시간이 지나 테스트 결과가 바뀝니다


def _fake_trading_days(count: int) -> list[date]:
    """FAKE_TODAY 전날부터 거꾸로 평일만 count개 (공휴일은 무시). 시세는 전일 종가 기준이라 오늘은 뺍니다."""
    days, d = [], FAKE_TODAY
    while len(days) < count:
        d -= timedelta(days=1)
        if d.weekday() < 5:
            days.append(d)
    return list(reversed(days))


def _fake_series(closes: list[float], surge: range = range(0)) -> list[Price]:
    days = _fake_trading_days(len(closes))
    out, prev = [], closes[0]
    for i, (d, close) in enumerate(zip(days, closes)):
        out.append(Price(d, prev, max(prev, close) * 1.01, min(prev, close) * 0.99, close, 500_000 if i in surge else 100_000))
        prev = close
    return out


# 한빛전자 60거래일: 40일 보합(10,000) → 5일 급등(13,500, 시작 전날 대비 +35%) → 15일 완만한 하락(12,000)
# 마지막 5거래일 등락률 = 12,000 / 12,500 - 1 = -4.0%  (테스트 기대값의 근거)
_HANBIT = [10_000.0] * 40 + [10_500.0, 11_200.0, 12_000.0, 12_800.0, 13_500.0] + [13_500.0 - 100 * k for k in range(1, 16)]
FAKE_PRICES = {
    "900001": _fake_series(_HANBIT, surge=range(40, 45)),
    "900002": _fake_series([5_000.0] * 60),  # 보합 → 급등 신호 없음
}


class FakeDartProvider:
    async def list_corps(self) -> list[Corp]:
        return list(FAKE_CORPS)

    async def financial(self, corp_code: str, year: int, report: str) -> Optional[Financial]:
        return FAKE_FINANCIALS.get((corp_code, year, report))

    async def recent_disclosures(self, corp_code: str, days: int) -> list[Disclosure]:
        since = (FAKE_TODAY - timedelta(days=days)).strftime("%Y%m%d")
        return [d for d in FAKE_DISCLOSURES.get(corp_code, []) if d.date >= since]

    async def daily_prices(self, stock_code: str, start: date, end: date) -> list[Price]:
        return [p for p in FAKE_PRICES.get(stock_code, []) if start <= p.day <= end]

    def today(self) -> date:
        return FAKE_TODAY


# ---------------- 실제 구현 (DART OpenAPI) ----------------
def _to_number(raw: Optional[str]) -> Optional[float]:
    if raw is None:
        return None
    cleaned = raw.replace(",", "").strip()
    if cleaned in ("", "-"):
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


# 금융위원회_주식시세정보 V2 (2026-12 실제 호출로 확인). 예전 주소(/service/GetStockSecuritiesInfoService/getStockPriceInfo)는
# 새로 발급한 키를 "등록되지 않은 서비스키"(403)로 거부하므로, 활용신청 페이지에 나온 V2 주소와 V2 기능 이름을 씁니다.
PRICE_URL = "https://apis.data.go.kr/1160100/GetStockSecuritiesInfoService_V2/getStockPriceInfo_V2"


class DartProvider:
    """실제 공개 자료 조회: DART OpenAPI(공시·재무) + 금융위원회 주식시세정보(공공데이터포털)."""

    def __init__(self, api_key: str, data_go_kr_key: str = "", timeout: float = 15.0) -> None:
        if not api_key:
            raise RuntimeError("DART_API_KEY가 비어 있습니다. backend/.env에 직접 입력해 주세요.")
        self._key = api_key
        self._price_key = data_go_kr_key
        self._timeout = timeout

    async def daily_prices(self, stock_code: str, start: date, end: date) -> list[Price]:
        if not self._price_key:
            return []  # 시세 키가 없으면 차트·주가 대조만 빠지고 나머지 판정은 그대로 동작
        # 공공데이터포털 키는 '디코딩(Decoding)' 키를 넣어야 합니다. httpx가 주소용 인코딩을 한 번 더 하기 때문.
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            r = await client.get(
                PRICE_URL,
                params={
                    "serviceKey": self._price_key,
                    "resultType": "json",
                    "numOfRows": "200",
                    "pageNo": "1",
                    "likeSrtnCd": stock_code,
                    "beginBasDt": start.strftime("%Y%m%d"),
                    "endBasDt": end.strftime("%Y%m%d"),
                },
            )
            r.raise_for_status()
        items = r.json().get("response", {}).get("body", {}).get("items", {}) or {}
        rows = items.get("item", []) if isinstance(items, dict) else []
        prices = []
        for row in rows:
            if row.get("srtnCd") != stock_code:  # likeSrtnCd는 '포함' 검색이라 정확히 같은 코드만 남김
                continue
            day = date(int(row["basDt"][:4]), int(row["basDt"][4:6]), int(row["basDt"][6:]))
            nums = [_to_number(row.get(k)) for k in ("mkp", "hipr", "lopr", "clpr", "trqu")]
            if None not in nums:
                prices.append(Price(day, *nums))
        return sorted(prices, key=lambda p: p.day)

    def today(self) -> date:
        return date.today()

    async def _get(self, path: str, **params) -> httpx.Response:
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            r = await client.get(f"{DART_BASE}/{path}", params={"crtfc_key": self._key, **params})
            r.raise_for_status()
            return r

    async def list_corps(self) -> list[Corp]:
        # 전체 회사 목록은 zip 안의 XML 하나로 옵니다. 종목코드가 있는 회사(상장사)만 남깁니다.
        r = await self._get("corpCode.xml")
        with zipfile.ZipFile(io.BytesIO(r.content)) as zf:
            root = ElementTree.fromstring(zf.read(zf.namelist()[0]))
        corps = []
        for item in root.iter("list"):
            stock_code = (item.findtext("stock_code") or "").strip()
            if stock_code:
                corps.append(Corp(item.findtext("corp_code").strip(), stock_code, item.findtext("corp_name").strip()))
        return corps

    async def financial(self, corp_code: str, year: int, report: str) -> Optional[Financial]:
        r = await self._get(
            "fnlttSinglAcnt.json", corp_code=corp_code, bsns_year=str(year), reprt_code=REPORT_CODES[report]
        )
        data = r.json()
        if data.get("status") != "000":  # 013 = 자료 없음
            return None
        rows = data.get("list", [])
        # 연결재무제표(CFS)를 우선하고, 없으면 별도(OFS)를 씁니다. 자회사 실적이 합쳐진 숫자가 보통 기사·리포트 기준이기 때문.
        for fs_div, basis in (("CFS", "연결"), ("OFS", "별도")):
            picked = [row for row in rows if row.get("fs_div") == fs_div]
            if not picked:
                continue
            metrics = {}
            for metric, prefixes in METRIC_PREFIXES.items():
                row = next((x for x in picked if x.get("account_nm", "").replace(" ", "").startswith(prefixes)), None)
                if row is None:
                    continue
                cur, prior = _to_number(row.get("thstrm_amount")), _to_number(row.get("frmtrm_amount"))
                # 연간 보고서에는 누적 필드가 없으므로 이번 값 = 누적 값
                cur_cum = _to_number(row.get("thstrm_add_amount")) if report != "연간" else cur
                prior_cum = _to_number(row.get("frmtrm_add_amount")) if report != "연간" else prior
                metrics[metric] = MetricValue(cur, cur_cum, prior, prior_cum)
            return Financial(year, report, metrics, basis, DART_VIEW_URL.format(rcept_no=picked[0]["rcept_no"]))
        return None

    async def recent_disclosures(self, corp_code: str, days: int) -> list[Disclosure]:
        end = date.today()
        found: list[Disclosure] = []
        for kind in DISCLOSURE_TYPES:
            for page in range(1, DISCLOSURE_MAX_PAGES + 1):
                r = await self._get(
                    "list.json",
                    corp_code=corp_code,
                    pblntf_ty=kind,
                    bgn_de=(end - timedelta(days=days)).strftime("%Y%m%d"),
                    end_de=end.strftime("%Y%m%d"),
                    page_no=str(page),
                    page_count="100",
                )
                data = r.json()
                if data.get("status") != "000":  # 013 = 해당 유형 공시 없음
                    break
                found += [
                    Disclosure(item["report_nm"].strip(), item["rcept_dt"], DART_VIEW_URL.format(rcept_no=item["rcept_no"]))
                    for item in data.get("list", [])
                ]
                if page >= int(data.get("total_page") or 1):
                    break
        return sorted(found, key=lambda d: d.date, reverse=True)  # 최신순 (유형별로 받았으므로 다시 정렬)


def get_provider(settings) -> DataProvider:
    if settings.EXTERNAL_DATA_MOCK_MODE:
        return FakeDartProvider()
    return DartProvider(settings.DART_API_KEY, settings.DATA_GO_KR_API_KEY)
