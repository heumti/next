"""코드 점검 탭의 요청 처리 (설계서 §13).

화면 → POST .../run {action: "review" | "review_ai" | "recheck"} → handler.run → 이 파일 → 규칙 검사(review_rules) + AI 의견 → 서비스 전용 DB

- 확정 지적·'같은 곳을 짚었는지'·하루 제한·해결 여부는 모두 코드가 정합니다. AI는 의견과 설명 문장만 씁니다.
- 코드 원문은 DB와 로그 어디에도 남기지 않습니다. 저장은 규칙 id·곳 수·시각뿐입니다.
- AI가 실패해도(한도 초과 포함) 확정 지적은 그대로 돌려줍니다. 핵심 결과가 AI 하나 때문에 사라지지 않게 하려는 것입니다.
"""

import logging
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import bank, glossary, outline, review_mock, review_prompt
from . import review_rules as rules
from ._compat import ServiceContext
from .db import CoachReview, CoachReviewFinding, utcnow
from .schema import (
    AIOpinion,
    CheckView,
    CodeMistake,
    FindingView,
    LinkedQuestion,
    OpinionView,
    OutlineItem,
    RecheckRequest,
    RecheckResult,
    RemainingView,
    ResolvedView,
    ReviewAI,
    ReviewAIRequest,
    ReviewAIResult,
    ReviewRequest,
    ReviewResult,
    SelfReviewView,
    SyntaxErrorView,
    TermView,
)

logger = logging.getLogger(__name__)

# 설계서 §13-8. 팀 공용 AI 키 비용과 관련된 값이라, 바꾸려면 팀과 먼저 이야기합니다.
DAILY_REVIEW_LIMIT = 10  # 사용자 한 명이 하루에 받을 수 있는 AI 점검 수
GLOBAL_DAILY_REVIEW_LIMIT = 200  # 모든 사용자를 합친 하루 상한 (계정을 여러 개 만들어 우회하는 것 대비)
MAX_RECHECKS = 5  # 점검 하나에서 '다시 확인'을 누를 수 있는 횟수 (규칙 검사만이라 싸지만 무제한은 막음)
MAX_ITEMS = 5  # 화면에 펼쳐 보이는 지적 수 (확정 지적 먼저)
# 확정 지적이 칸을 다 채워도 AI 의견은 이만큼 싣습니다 (설계서 §18). 문제가 많은 코드일수록 규칙이 못 잡는
# N+1 같은 의견이 더 필요한데, 칸 규칙 때문에 AI가 만든 의견을 버리는 일이 실제 측정에서 있었습니다.
MIN_OPINIONS = 2
# AI 의견은 많아도 이만큼만 싣습니다 (설계서 §19). 비전공자가 한 번에 읽기 좋은 양이고, 출력이 짧아지는 만큼 응답도 조금 빨라집니다.
MAX_OPINIONS = 3
EXAMPLE_LINES = 2  # AI 의견의 고친 모습 예시 줄 수 (프롬프트와 같은 값)
KST = timezone(timedelta(hours=9))

SELF_VERDICTS = {True: ("reason_ok", "reason_differs"), False: ("valid", "fine")}


def now_utc() -> datetime:
    """테스트가 날짜 경계를 확인할 수 있게 현재 시각을 한곳에서 얻습니다."""
    return utcnow()


def day_start_utc(now: datetime) -> datetime:
    """한국 시간으로 '오늘 0시'를 UTC로 바꾼 값. 서버 시각(UTC) 그대로 쓰면 오전 9시에 하루가 바뀌어 헷갈립니다."""
    local = now.astimezone(KST)
    return local.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)


def _count_today(db: Session, since: datetime, user_id: Optional[int] = None) -> int:
    stmt = select(func.count()).select_from(CoachReview).where(CoachReview.ai_ok.is_(True), CoachReview.created_at >= since)
    if user_id is not None:
        stmt = stmt.where(CoachReview.user_id == user_id)
    return db.execute(stmt).scalar_one()


# ---------- 화면용 변환 ----------
def check_views(language: str, findings: list[rules.Finding]) -> list[CheckView]:
    """그 언어의 규칙을 정의 순서대로, 걸린 곳 수와 함께. 규칙 목록은 코드가 정하므로 AI 응답과 상관없습니다."""
    counts = {f.rule.id: f.count for f in findings}
    return [CheckView(rule_id=r.id, label=r.label, found=counts.get(r.id, 0)) for r in rules.RULES if r.language == language]


def _terms(*texts: str) -> list[TermView]:
    text = " ".join(texts)
    return [TermView(id=t.id, word=t.word, short=t.short, surfaces=glossary.surfaces(t, text))
            for t in glossary.find_terms(text)]


def _linked(target: Optional[tuple[str, str]]) -> Optional[LinkedQuestion]:
    if not target:
        return None
    q = bank.get(target[0])
    return LinkedQuestion(question_id=q.id, point_id=target[1], track=q.track, question=q.text,
                          point_label=q.point(target[1]).label)


def finding_view(f: rules.Finding, tailored: str = "") -> FindingView:
    r = f.rule
    return FindingView(
        rule_id=r.id, severity=r.severity, severity_label=rules.SEVERITY_LABELS[r.severity], category=r.category,
        spans=f.spans, count=f.count, title=r.title, impact=r.impact, direction=r.direction, example=r.example,
        tailored=tailored, linked_question=_linked(rules.linked_question(r.id)),
        terms=_terms(r.title, r.impact, r.direction),
    )


# ---------- AI 응답 확인 (설계서 §13-5) ----------
def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _clip(text: str, limit: int) -> str:
    text = text.strip()
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def verify_opinions(
    opinions: list[AIOpinion], code_lines: list[str], findings: list[rules.Finding], limit: int,
    rng: Optional[tuple[int, int]] = None,
) -> list[OpinionView]:
    """AI 의견 중 믿을 수 있는 것만 남깁니다.

    1. 정해진 분류 밖이면 버림 (면접 질문 연결은 분류 표가 정하므로)
    2. 줄 범위가 코드 밖이거나, 복사했다는 코드 조각이 그 줄들에 실제로 없으면 버림 (없는 코드를 지적하는 환각 방지)
    3. 같은 줄 범위에 같은 분류의 확정 지적이 이미 있으면 버림 (AI가 '반복하지 말라'는 지시를 어겨도 화면에 중복이 안 생김)
    4. 중요도는 '고치면 좋음'까지만. 가장 강한 판정('꼭 고치기')은 코드 규칙만 내립니다.
    5. 고른 범위(rng) 밖을 지적하면 버림. 범위 밖은 참고용으로만 보냈고, 일부만 본 AI의 의견은 믿기 어렵습니다 (설계서 §17).
    """
    lo, hi = rng or (1, len(code_lines))
    kept: list[OpinionView] = []
    used: list[tuple[str, int, int]] = []
    if limit <= 0:
        return kept
    for op in opinions:
        if op.category not in rules.AI_CATEGORIES:
            continue
        s, e = op.line_start, op.line_end
        if not (lo <= s <= e <= hi) or e > len(code_lines) or e - s > 30:
            continue
        snippet = _norm(op.snippet)
        if len(snippet) < 3 or snippet not in _norm(" ".join(code_lines[s - 1:e])):
            continue
        overlaps = lambda a, b: a <= e and s <= b  # noqa: E731 - 줄 범위가 겹치는지
        if any(f.rule.category == op.category and any(overlaps(a, b) for a, b in f.spans) for f in findings):
            continue
        if any(c == op.category and overlaps(a, b) for c, a, b in used):
            continue
        severity = "note" if op.severity.strip().lower() == "note" else "should"
        title, impact, direction = _clip(op.title, 80), _clip(op.impact, 200), _clip(op.direction, 240)
        if not title:
            continue
        example = "\n".join(op.example.strip("\n").split("\n")[:EXAMPLE_LINES])[:300]
        kept.append(OpinionView(
            category=op.category, category_label=rules.AI_CATEGORIES[op.category][0], severity=severity,
            severity_label=rules.SEVERITY_LABELS[severity], span=(s, e), title=title, impact=impact,
            direction=direction, example=example, linked_question=_linked(rules.linked_question(op.category)),
            terms=_terms(title, impact, direction),
        ))
        used.append((op.category, s, e))
        if len(kept) >= limit:
            break
    return kept


def opinion_limit(finding_count: int) -> int:
    """AI 의견을 몇 개까지 받을지. 화면 칸(5개)에서 확정 지적을 뺀 수, 단 MIN_OPINIONS~MAX_OPINIONS개."""
    return min(MAX_OPINIONS, max(MIN_OPINIONS, MAX_ITEMS - finding_count))


# ---------- review ----------
def _limited(db: Session, user_id: int) -> tuple[Optional[str], int]:
    """(한도 종류 또는 None, 사용자의 오늘 남은 점검 수). AI를 부르기 직전에 확인합니다."""
    since = day_start_utc(now_utc())
    used_today = _count_today(db, since, user_id)
    left = max(0, DAILY_REVIEW_LIMIT - used_today)
    if left <= 0:
        return "user", 0
    if _count_today(db, since) >= GLOBAL_DAILY_REVIEW_LIMIT:
        return "global", left
    return None, left


def _match_notes(findings: list[rules.Finding], self_notes) -> list[tuple[int, str, Optional[rules.Finding]]]:
    """먼저 짚어 보기: 고른 줄이 확정 지적의 줄 범위 안이면 '같은 곳' (코드가 판정)."""
    return [(n.line, n.note, next((f for f in findings if f.contains(n.line)), None)) for n in self_notes]


def _self_views(notes, feedback: Optional[dict[int, tuple[str, str]]] = None) -> list[SelfReviewView]:
    feedback = feedback or {}
    return [
        SelfReviewView(line=line, note=note, status="matched" if hit else "observation",
                       rule_id=hit.rule.id if hit else None,
                       verdict=feedback.get(i, (None, ""))[0], opinion=feedback.get(i, (None, ""))[1])
        for i, (line, note, hit) in enumerate(notes)
    ]


# ---------- review: 1단계 (규칙 검사·코드 지도, 1초 안) ----------
def _in_range(f: rules.Finding, rng: tuple[int, int]) -> bool:
    return any(a <= rng[1] and rng[0] <= b for a, b in f.spans)


async def review(db: Session, ctx: ServiceContext, body: ReviewRequest) -> ReviewResult:
    """전문(최대 1,000줄)을 규칙 검사와 코드 지도로 보고 바로 돌려줍니다 (설계서 §16·§17). AI는 부르지 않습니다.

    AI 응답을 기다리는 1~3분 동안 볼 거리가 없으면 멈춘 것처럼 느껴서 둘로 나눴습니다. 이 단계는 하루 횟수를
    차감하지 않고, 한도에 걸린 사람도 규칙 결과는 받습니다. AI가 볼 범위와 먼저 짚어 보기는 화면에서 고른 뒤 2단계로 보냅니다.
    """
    user_id = ctx.user.id
    limited, left = _limited(db, user_id)
    checked = rules.check(body.language, body.code)
    if checked.syntax_error:
        # 고장 난 코드에 대한 AI 리뷰는 품질이 낮고 비용만 듭니다. AI를 부르지 않고 기록도 만들지 않습니다.
        line, message = checked.syntax_error
        return ReviewResult(language=body.language, syntax_error=SyntaxErrorView(line=line, message=message),
                            remaining_today=left)

    findings = checked.findings
    lines = rules.split_lines(body.code)
    items, exact = outline.build(body.language, body.code)

    review_id = uuid.uuid4().hex
    # ai_ok=False로 먼저 저장합니다. 2단계에서 AI가 성공해야 True가 되고, 그때 하루 횟수에 들어갑니다.
    # 먼저 짚어 보기 결과(self_review_used·found_by_user)도 2단계에서 채웁니다.
    db.add(CoachReview(id=review_id, user_id=user_id, language=body.language, self_review_used=False,
                       finding_count=len(findings), ai_ok=False, created_at=now_utc()))
    for f in findings:
        db.add(CoachReviewFinding(review_id=review_id, user_id=user_id, rule_id=f.rule.id, count=f.count,
                                  found_by_user=False))
    db.flush()

    return ReviewResult(
        review_id=review_id,
        language=body.language,
        limited=limited,
        findings=[finding_view(f, "") for f in findings],
        checks=check_views(body.language, findings),
        ai_pending=limited is None,
        outline=[OutlineItem(name=it.name, kind=it.kind, start=it.start, end=it.end, length=it.length,
                             depth=it.depth, finding_count=outline.finding_count(it, findings), notes=it.notes)
                 for it in items],
        outline_exact=exact,
        needs_range=outline.needs_range(lines),
        suggested_range=outline.suggest_range(items, findings, lines),
        remaining_today=left,
        rechecks_left=MAX_RECHECKS,
    )


# ---------- review_ai: 2단계 (고른 범위에 AI 의견) ----------
async def review_ai(db: Session, ctx: ServiceContext, body: ReviewAIRequest) -> ReviewAIResult:
    """1단계에서 만든 점검의 고른 범위에 AI 의견을 붙입니다 (설계서 §16·§17).

    코드 원문은 저장하지 않으므로 화면이 전문을 다시 보냅니다. 다른 코드로 바꿔치기하지 못하게
    다시 받은 코드로 규칙 검사를 돌려, 1단계에서 DB에 남긴 결과(언어·규칙 id·곳 수)와 대조합니다.
    범위·짚은 줄이 상한과 범위 안인지는 요청 모델(schema)이 먼저 확인했습니다.
    """
    user_id = ctx.user.id
    row = db.get(CoachReview, body.review_id)
    if row is None or row.user_id != user_id:  # 남의 점검은 '없음'으로 답해 존재 여부도 숨깁니다
        raise HTTPException(status_code=404, detail="코드 점검 기록을 찾을 수 없습니다.")
    if row.ai_ok:
        raise HTTPException(status_code=409, detail="이미 AI 의견을 받은 점검이에요. 새로 점검해 주세요.")

    checked = rules.check(body.language, body.code)
    stored_rows = list(db.execute(
        select(CoachReviewFinding).where(CoachReviewFinding.review_id == row.id)).scalars())
    current = {f.rule.id: f.count for f in checked.findings}
    if checked.syntax_error or body.language != row.language or current != {f.rule_id: f.count for f in stored_rows}:
        raise HTTPException(status_code=409, detail="처음 점검한 코드와 달라요. 새로 점검해 주세요.")

    rng = body.range
    findings = checked.findings
    in_range = [f for f in findings if _in_range(f, rng)]
    # 먼저 짚어 보기의 '같은 곳' 판정은 코드가 하므로 AI 결과와 상관없이 지금 기록합니다(약점 리포트에 쓰임).
    notes = _match_notes(in_range, body.self_notes)
    found_ids = {hit.rule.id for _l, _n, hit in notes if hit}
    row.self_review_used = bool(notes)
    for fr in stored_rows:
        fr.found_by_user = fr.rule_id in found_ids
    missed = [f.rule.id for f in in_range if f.rule.id not in found_ids] if notes else []
    base = dict(review_id=row.id, range=rng, self_review_used=bool(notes), missed=missed)

    limited, left = _limited(db, user_id)
    if limited:
        db.flush()
        return ReviewAIResult(**base, limited=limited, self_review=_self_views(notes), remaining_today=left)

    # AI에는 비밀 값을 가린 사본을 보냅니다. 줄 수는 그대로라 줄 번호가 원본과 맞습니다.
    sent_lines = rules.split_lines(rules.mask_secrets(body.language, body.code))
    items, _exact = outline.build(body.language, body.code)
    context = outline.context_lines(body.language, sent_lines, rng, items)
    note_args = [(line, note, hit is not None) for line, note, hit in notes]
    limit = opinion_limit(len(in_range))
    ai: Optional[ReviewAI] = None
    try:
        ai = await ctx.openai.chat_json(
            review_prompt.review_messages(body.language, sent_lines, in_range, note_args, limit,
                                          rng=rng, context=context),
            ReviewAI,
            mock=lambda _m: review_mock.review(sent_lines, in_range, note_args, rng),
        )
    except Exception as exc:  # noqa: BLE001 - AI가 실패해도 1단계의 확정 지적은 이미 화면에 있습니다
        # 예외 내용(str(exc))에는 키나 코드 일부가 섞일 수 있어 종류만 남깁니다.
        logger.warning("interview-coach 코드 점검 AI 실패 (%s)", type(exc).__name__)
        db.flush()
        return ReviewAIResult(**base, self_review=_self_views(notes), remaining_today=left)

    tailored: dict[str, str] = {}
    rule_ids = {f.rule.id for f in in_range}  # 맞춤 설명은 AI가 실제로 본 범위 안의 지적에만
    for t in ai.tailored:
        if t.rule_id in rule_ids and t.rule_id not in tailored and t.text.strip():
            tailored[t.rule_id] = _clip(t.text, 150)
    opinions = verify_opinions(ai.opinions, sent_lines, in_range, limit, rng)
    feedback: dict[int, tuple[str, str]] = {}
    for fb in ai.self_feedback:
        if 0 <= fb.index < len(notes) and fb.index not in feedback:
            matched = notes[fb.index][2] is not None
            if fb.verdict in SELF_VERDICTS[matched]:  # 코드 판정과 어긋난 의견은 버림
                feedback[fb.index] = (fb.verdict, _clip(fb.text, 200))

    row.ai_ok = True  # 이 순간 하루 횟수에 들어갑니다
    db.flush()
    return ReviewAIResult(
        **base,
        ai_available=True,
        findings=[finding_view(f, tailored.get(f.rule.id, "")) for f in findings],
        ai_opinions=opinions,
        self_review=_self_views(notes, feedback),
        remaining_today=max(0, left - 1),
    )


# ---------- recheck ----------
def recheck(db: Session, user_id: int, body: RecheckRequest) -> RecheckResult:
    """고친 코드를 규칙 검사로만 다시 봅니다 (AI 없음, 하루 제한 차감 없음).

    비교 기준은 브라우저가 보낸 값이 아니라 DB에 남긴 처음 결과(규칙 id·곳 수)입니다. 그래서 위조할 수 없고,
    새로고침해도 review_id만 있으면 비교됩니다. 줄 번호는 고치면 바뀌므로 규칙별 '곳 수'로 비교합니다.
    """
    rv = db.get(CoachReview, body.review_id)
    if rv is None or rv.user_id != user_id:
        raise HTTPException(status_code=404, detail="코드 점검 기록을 찾을 수 없습니다.")
    if rv.recheck_count >= MAX_RECHECKS:
        raise HTTPException(status_code=409, detail=f"다시 확인은 점검 하나에 {MAX_RECHECKS}번까지 할 수 있어요. 새로 점검해 주세요.")
    rv.recheck_count += 1
    left = MAX_RECHECKS - rv.recheck_count

    checked = rules.check(rv.language, body.code)  # 언어는 처음 점검 때 고른 것으로 고정
    if checked.syntax_error:
        line, message = checked.syntax_error
        return RecheckResult(review_id=rv.id, syntax_error=SyntaxErrorView(line=line, message=message), rechecks_left=left)

    before = db.execute(select(CoachReviewFinding).where(CoachReviewFinding.review_id == rv.id)).scalars().all()
    now = {f.rule.id: f for f in checked.findings}
    resolved, remaining = [], []
    for row in before:
        rule = rules.RULE_BY_ID.get(row.rule_id)
        if rule is None:  # 규칙이 나중에 없어진 경우
            continue
        f = now.get(row.rule_id)
        if f is None:
            resolved.append(ResolvedView(rule_id=rule.id, title=rule.title, before=row.count))
            row.resolved_at = row.resolved_at or now_utc()
        else:
            remaining.append(RemainingView(rule_id=rule.id, title=rule.title, before=row.count, after=f.count,
                                           spans=f.spans))
            row.resolved_at = None  # 다시 생겼으면 해결 기록을 거둡니다
    before_ids = {row.rule_id for row in before}
    return RecheckResult(
        review_id=rv.id,
        resolved=resolved,
        remaining=remaining,
        new=[finding_view(f) for f in checked.findings if f.rule.id not in before_ids],
        rechecks_left=left,
    )


# ---------- report (설계서 §13-9) ----------
def code_mistakes(db: Session, user_id: int, top: int = 3) -> list[CodeMistake]:
    rows = db.execute(
        select(CoachReviewFinding, CoachReview.self_review_used)
        .join(CoachReview, CoachReview.id == CoachReviewFinding.review_id)
        .where(CoachReviewFinding.user_id == user_id)
    ).all()
    stats: dict[str, dict[str, int]] = {}
    for row, self_used in rows:
        if row.rule_id not in rules.RULE_BY_ID:
            continue
        s = stats.setdefault(row.rule_id, {"count": 0, "self_used": 0, "self_found": 0, "resolved": 0})
        s["count"] += 1
        s["self_used"] += int(bool(self_used))
        s["self_found"] += int(bool(self_used) and row.found_by_user)
        s["resolved"] += int(row.resolved_at is not None)
    order = {r.id: i for i, r in enumerate(rules.RULES)}
    ranked = sorted(stats.items(), key=lambda kv: (-kv[1]["count"], rules.SEVERITY_ORDER[rules.RULE_BY_ID[kv[0]].severity], order[kv[0]]))
    result = []
    for rule_id, s in ranked[:top]:
        r = rules.RULE_BY_ID[rule_id]
        result.append(CodeMistake(
            rule_id=rule_id, title=r.title, severity=r.severity, count=s["count"],
            self_found_rate=round(100 * s["self_found"] / s["self_used"]) if s["self_used"] else None,
            resolved_rate=round(100 * s["resolved"] / s["count"]),
            linked_question=_linked(rules.linked_question(rule_id)),
        ))
    return result
