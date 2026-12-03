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
ANNUAL_REPORT = "11011"  # DART 보고서 코드: 사업보고서(연간)


@dataclass(frozen=True)
class Corp:
    corp_code: str  # DART 고유번호 (8자리)
    stock_code: str  # 종목코드 (6자리)
    corp_name: str


@dataclass(frozen=True)
class Financial:
    year: int
    revenue: Optional[float]  # 매출액 (원)
    operating_profit: Optional[float]  # 영업이익 (원)
    basis: str  # "연결" 또는 "별도"
    url: str  # 근거 보고서 원문


@dataclass(frozen=True)
class Disclosure:
    title: str
    date: str  # YYYYMMDD
    url: str


class DataProvider(Protocol):
    async def list_corps(self) -> list[Corp]: ...
    async def annual_financial(self, corp_code: str, year: int) -> Optional[Financial]: ...
    async def recent_disclosures(self, corp_code: str, days: int) -> list[Disclosure]: ...
    def latest_annual_year(self) -> int: ...


# ---------------- 가짜 구현 (테스트·Mock 모드) ----------------
# 실제 회사와 혼동되지 않도록 가상의 회사와 9로 시작하는 가짜 코드만 씁니다.
FAKE_CORPS = [
    Corp("00900001", "900001", "한빛전자"),
    Corp("00900002", "900002", "푸른바이오"),
]
FAKE_FINANCIALS = {
    ("00900001", 2025): Financial(2025, 5000 * 10**8, 400 * 10**8, "연결", DART_VIEW_URL.format(rcept_no="20260301000001")),
    ("00900001", 2024): Financial(2024, 4200 * 10**8, 300 * 10**8, "연결", DART_VIEW_URL.format(rcept_no="20250301000001")),
}
FAKE_DISCLOSURES = {
    "00900001": [
        Disclosure("단일판매ㆍ공급계약체결", "20261120", DART_VIEW_URL.format(rcept_no="20261120000001")),
        Disclosure("유상증자결정", "20261015", DART_VIEW_URL.format(rcept_no="20261015000001")),
    ],
    "00900002": [],  # 공시 없는 회사 → "관련 공시 없음" 신호 확인용
}


class FakeDartProvider:
    async def list_corps(self) -> list[Corp]:
        return list(FAKE_CORPS)

    async def annual_financial(self, corp_code: str, year: int) -> Optional[Financial]:
        return FAKE_FINANCIALS.get((corp_code, year))

    async def recent_disclosures(self, corp_code: str, days: int) -> list[Disclosure]:
        return list(FAKE_DISCLOSURES.get(corp_code, []))

    def latest_annual_year(self) -> int:
        return 2025  # 날짜에 따라 결과가 바뀌지 않도록 고정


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


class DartProvider:
    def __init__(self, api_key: str, timeout: float = 15.0) -> None:
        if not api_key:
            raise RuntimeError("DART_API_KEY가 비어 있습니다. backend/.env에 직접 입력해 주세요.")
        self._key = api_key
        self._timeout = timeout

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

    async def annual_financial(self, corp_code: str, year: int) -> Optional[Financial]:
        r = await self._get("fnlttSinglAcnt.json", corp_code=corp_code, bsns_year=str(year), reprt_code=ANNUAL_REPORT)
        data = r.json()
        if data.get("status") != "000":  # 013 = 자료 없음
            return None
        rows = data.get("list", [])
        # 연결재무제표(CFS)를 우선하고, 없으면 별도(OFS)를 씁니다. 자회사 실적이 합쳐진 숫자가 보통 기사·리포트 기준이기 때문.
        for fs_div, basis in (("CFS", "연결"), ("OFS", "별도")):
            picked = {row["account_nm"]: row for row in rows if row.get("fs_div") == fs_div}
            if picked:
                any_row = next(iter(picked.values()))
                return Financial(
                    year=year,
                    revenue=_to_number(picked.get("매출액", {}).get("thstrm_amount")),
                    operating_profit=_to_number(picked.get("영업이익", {}).get("thstrm_amount")),
                    basis=basis,
                    url=DART_VIEW_URL.format(rcept_no=any_row["rcept_no"]),
                )
        return None

    async def recent_disclosures(self, corp_code: str, days: int) -> list[Disclosure]:
        end = date.today()
        r = await self._get(
            "list.json",
            corp_code=corp_code,
            bgn_de=(end - timedelta(days=days)).strftime("%Y%m%d"),
            end_de=end.strftime("%Y%m%d"),
            page_count="100",
        )
        data = r.json()
        if data.get("status") != "000":
            return []
        return [
            Disclosure(item["report_nm"].strip(), item["rcept_dt"], DART_VIEW_URL.format(rcept_no=item["rcept_no"]))
            for item in data.get("list", [])
        ]

    def latest_annual_year(self) -> int:
        # 사업보고서는 다음 해 3월 말에 나오므로, 4월 전에는 2년 전 연도가 최신입니다.
        today = date.today()
        return today.year - 1 if today.month >= 4 else today.year - 2


def get_provider(settings) -> DataProvider:
    if settings.EXTERNAL_DATA_MOCK_MODE:
        return FakeDartProvider()
    return DartProvider(settings.DART_API_KEY)
