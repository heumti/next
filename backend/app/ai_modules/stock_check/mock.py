"""Mock 모드(OPENAI_MOCK_MODE=true)에서 AI 대신 쓰는 '결정적' 가짜 응답.

chat_json(..., mock=fake_split)으로 넘기면 테스트에서는 이 함수가 AI 역할을 합니다.
실제 AI만큼 똑똑할 필요는 없고, 같은 입력에 늘 같은 출력을 내서 판정 로직을 시험할 수 있으면 충분합니다.
"""

import json
import re

from .providers import FAKE_CORPS
from .schema import ClaimExplanation, Explanations, SplitClaim, SplitResult

_KIND_KEYWORDS = (
    # 순서가 중요합니다: "매출 1조 전망"처럼 섞이면 미래 주장(전망)으로 먼저 분류합니다.
    ("전망", ("목표가", "전망", "예상", "간다", "갈 것", "오를", "기대")),
    ("실적", ("매출", "영업이익")),
    ("공시", ("공시", "계약", "증자", "인수", "합병", "수주")),
    ("주가", ("주가", "상승", "하락", "급등", "상한가", "%")),
)
_DISCLOSURE_KEYWORDS = ("공급계약", "유상증자", "인수", "합병", "수주")
_AMOUNT_RE = re.compile(r"\d[\d,.]*\s*(?:조(?:\s*\d[\d,]*\s*억)?|억)")
_YEAR_RE = re.compile(r"(20\d{2})\s*년")


def _kind(sentence: str) -> str:
    for kind, words in _KIND_KEYWORDS:
        if any(w in sentence for w in words):
            return kind
    return "기타"


def fake_split(messages: list[dict]) -> SplitResult:
    text = messages[-1]["content"]
    claims = []
    for raw in re.split(r"[.!?\n]+", text):
        sentence = raw.strip()
        if len(sentence) < 2:
            continue
        kind = _kind(sentence)
        amount = _AMOUNT_RE.search(sentence)
        year = _YEAR_RE.search(sentence)
        claims.append(
            SplitClaim(
                text=sentence,
                kind=kind,
                stock_name=next((c.corp_name for c in FAKE_CORPS if c.corp_name in sentence), None),
                metric=("영업이익" if "영업이익" in sentence else "매출액") if kind == "실적" else None,
                amount_text=amount.group(0) if (kind == "실적" and amount) else None,
                year=int(year.group(1)) if year else None,
                disclosure_keyword=next((k for k in _DISCLOSURE_KEYWORDS if k in sentence), None)
                if kind == "공시"
                else None,
            )
        )
    return SplitResult(claims=claims)


def fake_explain(messages: list[dict]) -> Explanations:
    items = json.loads(messages[-1]["content"])
    return Explanations(
        items=[
            ClaimExplanation(index=it["index"], explanation=f"[Mock 설명] 이 주장은 '{it['grade']}'으로 판정되었습니다.")
            for it in items
        ]
    )
