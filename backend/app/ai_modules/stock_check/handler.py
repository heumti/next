"""check 액션 처리 흐름 (설계서 3장 '1차 처리 흐름').

글 → [AI] 주장 쪼개기 → [코드] 종목 인식 → [코드] 주장별 DART 대조·등급
   → [코드] 위험 신호 → [AI] 설명 (등급은 바꿀 수 없음) → 결과 저장·응답
"""

import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from typing import Optional

from app.ai_modules.base import ServiceContext

from . import rules
from .mock import fake_explain, fake_split
from .models import StockCheckCorp, StockCheckResult
from .prompt import explain_messages, split_messages
from .providers import Corp, DataProvider, Disclosure, Financial, get_provider
from .schema import (
    ClaimResult,
    Evidence,
    Explanations,
    SplitClaim,
    SplitResult,
    Stock,
    StockCheckRequest,
    StockCheckResponse,
)

CORP_CACHE_TTL = timedelta(days=7)  # 상장사 목록은 자주 안 바뀌므로 1주일마다 갱신
RESULT_CACHE_TTL = timedelta(hours=24)  # 같은 글은 하루 동안 저장된 결과를 재사용
DISCLOSURE_DAYS = 90


def _as_utc(dt: datetime) -> datetime:
    # SQLite는 시간대 정보를 저장하지 않아 읽으면 naive 값이 옵니다. 저장할 때 UTC였으므로 UTC로 붙여 비교합니다.
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _input_hash(text: str) -> str:
    normalized = re.sub(r"\s+", " ", text).strip()
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


async def _load_corps(ctx: ServiceContext, provider: DataProvider) -> dict[str, Corp]:
    """상장사 목록을 {회사명: Corp}로 돌려줍니다. 테이블이 비었거나 오래됐으면 DART에서 새로 받습니다."""
    rows = ctx.db.query(StockCheckCorp).all()
    now = datetime.now(timezone.utc)
    if not rows or min(_as_utc(r.updated_at) for r in rows) < now - CORP_CACHE_TTL:
        fresh = await provider.list_corps()
        ctx.db.query(StockCheckCorp).delete()
        ctx.db.add_all(
            StockCheckCorp(corp_code=c.corp_code, stock_code=c.stock_code, corp_name=c.corp_name, updated_at=now)
            for c in fresh
        )
        ctx.db.flush()
        return {c.corp_name: c for c in fresh}
    return {r.corp_name: Corp(r.corp_code, r.stock_code, r.corp_name) for r in rows}


async def _grade_claim(
    claim: SplitClaim,
    corp: Optional[Corp],
    provider: DataProvider,
    disclosures: list[Disclosure],
    financials: dict[int, Optional[Financial]],
) -> ClaimResult:
    """주장 1개의 등급과 근거를 정합니다. 이 함수 안에서만 grade 값이 만들어집니다 (원칙 1)."""

    def result(grade, evidence=None):
        return ClaimResult(text=claim.text, kind=claim.kind, grade=grade, evidence=evidence)

    if claim.kind == "전망":
        return result("판단 제외", Evidence(source="미래에 대한 주장은 공개 자료로 진위를 판정할 수 없습니다"))
    if claim.kind == "주가":
        return result("확인 불가", Evidence(source="시세 대조는 다음 단계(차트)에서 지원합니다"))
    if claim.kind == "기타":
        return result("확인 불가")
    if corp is None:
        return result("확인 불가", Evidence(source="글에서 상장 종목을 찾지 못했습니다"))

    if claim.kind == "실적":
        claimed = rules.parse_amount_krw(claim.amount_text)
        if claim.metric is None or claimed is None:
            return result("확인 불가", Evidence(source="대조할 숫자(매출액·영업이익)를 찾지 못했습니다"))
        year = claim.year or provider.latest_annual_year()
        if year not in financials:  # 같은 연도는 한 번만 조회
            financials[year] = await provider.annual_financial(corp.corp_code, year)
        fin = financials[year]
        actual = None if fin is None else (fin.revenue if claim.metric == "매출액" else fin.operating_profit)
        if fin is None or actual is None:
            return result("확인 불가", Evidence(source=f"DART에 {year}년 사업보고서 {claim.metric} 자료가 없습니다"))
        grade = rules.grade_financial(claimed, actual, year_stated=claim.year is not None)
        return result(
            grade,
            Evidence(
                source=f"DART {year}년 사업보고서 ({fin.basis}) {claim.metric}",
                value=rules.format_krw(actual),
                url=fin.url,
            ),
        )

    # 공시 주장: 최근 공시 제목에 핵심어가 있는지 봅니다. 가운뎃점(ㆍ) 같은 표기 차이는 지우고 비교합니다.
    keyword = (claim.disclosure_keyword or "").replace(" ", "")
    if not keyword:
        return result("확인 불가", Evidence(source="어떤 공시인지 핵심어를 찾지 못했습니다"))
    for d in disclosures:
        if keyword in re.sub(r"[\sㆍ·]", "", d.title):
            return result("일치", Evidence(source=f"DART 공시 {d.date}", value=d.title, url=d.url))
    return result(
        "확인 불가",
        Evidence(source=f"최근 {DISCLOSURE_DAYS}일 DART 공시에서 '{claim.disclosure_keyword}' 공시를 찾지 못했습니다"),
    )


async def run(req: StockCheckRequest, ctx: ServiceContext) -> StockCheckResponse:
    text = req.text
    digest = _input_hash(text)

    # 0) 같은 글을 최근에 체크했으면 AI·DART를 다시 부르지 않습니다 (비용 절감).
    cached = (
        ctx.db.query(StockCheckResult)
        .filter(StockCheckResult.input_hash == digest)
        .order_by(StockCheckResult.created_at.desc())
        .first()
    )
    if cached and _as_utc(cached.created_at) > datetime.now(timezone.utc) - RESULT_CACHE_TTL:
        response = StockCheckResponse.model_validate_json(cached.result_json)
        response.cached = True
        return response

    provider = get_provider(ctx.settings)
    corps = await _load_corps(ctx, provider)

    # 1) [AI] 주장 쪼개기
    split = await ctx.openai.chat_json(split_messages(text), SplitResult, mock=fake_split)

    # 2) [코드] 종목 인식
    name = rules.recognize_stock(text, [c.stock_name for c in split.claims], {n: c.stock_code for n, c in corps.items()})
    corp = corps.get(name) if name else None
    disclosures = await provider.recent_disclosures(corp.corp_code, DISCLOSURE_DAYS) if corp else []

    # 3) [코드] 주장별 대조·등급
    financials: dict[int, Optional[Financial]] = {}
    claims = [await _grade_claim(c, corp, provider, disclosures, financials) for c in split.claims]

    # 4) [AI] 설명. AI가 돌려준 것은 explanation 글자만 쓰고, 등급·근거는 위에서 정한 값을 그대로 둡니다.
    if claims:
        items = [
            {"index": i, "text": c.text, "grade": c.grade, "evidence": c.evidence.model_dump() if c.evidence else None}
            for i, c in enumerate(claims)
        ]
        explained = await ctx.openai.chat_json(explain_messages(items), Explanations, mock=fake_explain)
        for item in explained.items:
            if 0 <= item.index < len(claims):
                claims[item.index].explanation = item.explanation

    # 5) [코드] 위험 신호. 종목을 모르면 공시 여부를 판단하지 않습니다(None).
    signals = rules.risk_signals(text, bool(disclosures) if corp else None)

    response = StockCheckResponse(
        stock=Stock(code=corp.stock_code, name=corp.corp_name) if corp else None,
        claims=claims,
        risk_signals=signals,
    )
    ctx.db.add(StockCheckResult(user_id=ctx.user.id, input_hash=digest, result_json=response.model_dump_json()))
    ctx.db.commit()  # 라우터는 커밋하지 않으므로 서비스가 직접 확정합니다 (예외 시 라우터가 롤백)
    return response
