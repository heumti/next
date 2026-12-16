"""요청 처리 흐름 (설계서 §3).

화면 → POST /api/ai-apps/interview-coach/run → run(req, ctx) → action별 함수 → 서비스 전용 DB / AI
- 점수·등급·꼬리질문 대상·출제 순서는 scoring.py(코드)가 정하고, AI는 판정 근거와 문장만 씁니다.
- 세션은 만든 사람만 볼 수 있습니다. 남의 세션 id를 넣어도 '없는 세션'(404)으로 답해 존재 여부도 숨깁니다.
"""

import json
import logging
import os
import uuid
from datetime import timedelta
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import bank, code_review, glossary, mock, prompt, review_rules, scoring
from ._compat import ServiceContext, with_json_chat
from .db import (
    CoachAnswer,
    CoachReview,
    CoachReviewFinding,
    CoachSession,
    CoachTermOpen,
    service_session,
    utcnow,
)
from .schema import (
    AnswerRequest,
    CompareView,
    Evaluation,
    FollowupJudgment,
    FollowupRequest,
    FollowupView,
    InterviewCoachRequest,
    ModelPoint,
    NextRequest,
    NextResult,
    NoteView,
    PointRef,
    PointView,
    QuestionView,
    RecentSession,
    RecheckRequest,
    ReportRequest,
    ReportResult,
    ResumeRequest,
    ResumeResult,
    RetryInfo,
    ReviewAIRequest,
    ReviewRequest,
    ScoreCard,
    SkipRequest,
    StartRequest,
    StartResult,
    StudyTermView,
    Summary,
    TermView,
    TrackStat,
    Variant,
    WeakPoint,
)

logger = logging.getLogger(__name__)


RATE_LIMIT_MESSAGE = "AI 요청이 잠시 몰렸습니다. 10초쯤 뒤에 같은 버튼을 다시 눌러 주세요. 작성한 답변은 그대로 있습니다."

# ---------- 하루 답변 한도 (설계서 §14) ----------
# AI 키는 팀 서비스가 함께 쓰는 무료 키라, 한 사람이 한도를 다 쓰면 다른 서비스까지 멈춥니다.
# 답변 1개 = AI 호출 최대 2번(채점 + 꼬리질문 1회)이라 '성공한 답변 수'만 세도 호출 수 상한이 정해집니다.
# AI 호출이 실패하면 답변이 저장되지 않으므로(롤백) 자연히 세지 않습니다.
DAILY_ANSWER_LIMIT = 30  # 사용자 한 명 (5문항 연습 6번)
GLOBAL_DAILY_ANSWER_LIMIT = 600  # 모든 사용자 합계 (계정을 여러 개 만들어 우회하는 것 대비)
ANSWER_LIMIT_MESSAGE = "오늘 답변 횟수를 다 썼어요. 한국 시간 0시에 다시 열려요. 지난 기록은 '내 기록' 탭에서 볼 수 있어요."
GLOBAL_LIMIT_MESSAGE = "오늘은 전체 사용량이 많아 연습을 잠시 닫았어요. 한국 시간 0시에 다시 열려요."


def _answers_today(db: Session, user_id: Optional[int] = None) -> int:
    since = code_review.day_start_utc(code_review.now_utc())  # 코드 점검과 같은 '한국 시간 하루' 기준
    stmt = select(func.count()).select_from(CoachAnswer).where(CoachAnswer.created_at >= since)
    if user_id is not None:
        stmt = stmt.where(CoachAnswer.user_id == user_id)
    return db.execute(stmt).scalar_one()


def answers_left(db: Session, user_id: int) -> int:
    return max(0, DAILY_ANSWER_LIMIT - _answers_today(db, user_id))


def _check_answer_limit(db: Session, user_id: int) -> None:
    """AI를 부르기 전에 확인합니다. 429는 화면이 문구만 띄우므로 작성한 답변이 지워지지 않습니다."""
    if answers_left(db, user_id) <= 0:
        raise HTTPException(status_code=429, detail=ANSWER_LIMIT_MESSAGE)
    if _answers_today(db) >= GLOBAL_DAILY_ANSWER_LIMIT:
        raise HTTPException(status_code=429, detail=GLOBAL_LIMIT_MESSAGE)


def is_rate_limited(exc: BaseException) -> bool:
    """AI 제공자가 호출 한도 때문에 거절했는지 판단합니다.

    OpenAI 호환 제공자는 보통 429를 주지만, 2026-12-08 점검한 제공자는 403과 함께
    violation_code(rate_limit_rpm, concurrent_limit)를 돌려줬습니다. 두 경우를 모두 한도 초과로 봅니다.
    """
    status = getattr(exc, "status_code", None)
    if status == 429:
        return True
    if status == 403:
        body = getattr(exc, "body", None)
        text = json.dumps(body, ensure_ascii=False) if isinstance(body, (dict, list)) else str(body or "")
        return "rate_limit" in text or "concurrent_limit" in text
    return False


async def run(req: InterviewCoachRequest, ctx: ServiceContext):
    try:
        return await _run(req, ctx)
    except HTTPException:
        raise  # 서비스가 직접 정한 응답(404·409·하루 한도 429 등)은 문구를 그대로 둡니다
    except Exception as exc:
        if is_rate_limited(exc):
            # 502(오류 화면)로 보내면 화면이 바뀌며 입력한 답변이 사라집니다. 429는 화면이 안내 문구만 띄웁니다.
            # 자동으로 다시 부르지 않습니다: 한도 중에 반복 호출하면 제공자가 차단 시간을 늘립니다.
            raise HTTPException(status_code=429, detail=RATE_LIMIT_MESSAGE) from None
        raise


async def _run(req: InterviewCoachRequest, ctx: ServiceContext):
    ctx = with_json_chat(ctx)  # 두 환경(하네스·팀)에서 같은 chat_json 경로를 쓰게 감쌈
    body = req.root
    core_db_url = getattr(ctx.settings, "DATABASE_URL", None)
    with service_session(core_db_url) as db:
        if isinstance(body, StartRequest):
            return await _start(db, ctx, body)
        if isinstance(body, AnswerRequest):
            return await _answer(db, ctx, body)
        if isinstance(body, FollowupRequest):
            return await _followup(db, ctx, body)
        if isinstance(body, SkipRequest):
            return _skip(db, ctx.user.id, body)
        if isinstance(body, NextRequest):
            return await _next(db, ctx, body)
        if isinstance(body, ResumeRequest):
            return _resume(db, ctx.user.id, body)
        if isinstance(body, ReportRequest):
            return _report(db, ctx.user.id, body)
        # ReviewAIRequest는 ReviewRequest를 물려받아 만든 형식이라 먼저 확인해야 합니다 (isinstance가 둘 다 참)
        if isinstance(body, ReviewAIRequest):  # 코드 점검 2단계: AI 의견 (설계서 §16)
            return await code_review.review_ai(db, ctx, body)
        if isinstance(body, ReviewRequest):  # 코드 점검 탭 (설계서 §13, code_review.py)
            return await code_review.review(db, ctx, body)
        if isinstance(body, RecheckRequest):
            return code_review.recheck(db, ctx.user.id, body)
    raise HTTPException(status_code=422, detail="알 수 없는 action입니다.")  # 스키마가 막아 실제로는 오지 않음


# ---------- 공통 ----------
def _conflict(message: str) -> HTTPException:
    return HTTPException(status_code=409, detail=message)


def _load_session(db: Session, user_id: int, session_id: str) -> CoachSession:
    s = db.get(CoachSession, session_id)
    if s is None or s.user_id != user_id:
        raise HTTPException(status_code=404, detail="연습 세션을 찾을 수 없습니다.")
    return s


def _question_view(
    q: bank.Question, shown: Optional[str] = None, answered: bool = False, link: Optional[str] = None
) -> QuestionView:
    text = shown or q.text
    terms = [
        TermView(id=t.id, word=t.word, short=t.short, surfaces=glossary.surfaces(t, text))
        for t in scoring.visible_terms(q, text, answered)
    ]
    review_link = scoring.review_link_text(q, link, text) if link else None
    return QuestionView(id=q.id, topic=q.topic, text=text, base_text=q.text, terms=terms, review_link=review_link)


REVIEW_LINK_DAYS = 30  # 오래전 지적이 계속 앞자리를 차지하지 않게 (설계서 §27-3)


def _review_links(db: Session, user_id: int) -> dict[str, str]:
    """코드 점검에서 아직 고치지 않은 지적과 이어진 면접 질문 → {질문 id: 규칙 제목} (설계서 §27).

    연결은 코드 점검 화면의 '이어서 연습'과 같은 표(review_rules.AI_CATEGORIES)를 씁니다. 표가 하나라 두 화면이 어긋나지 않습니다.
    최근 30일 안에서 규칙마다 '가장 최근 점검'의 지적만 봅니다. 그래서 같은 규칙이 여러 번 걸려도 1번이고,
    나중 점검에서 '다시 확인'으로 고쳤으면 빠집니다. 저장된 것은 규칙 id·시각뿐이라 코드 원문은 쓰지 않습니다.
    """
    since = code_review.now_utc() - timedelta(days=REVIEW_LINK_DAYS)
    rows = db.execute(
        select(CoachReviewFinding.rule_id, CoachReviewFinding.resolved_at)
        .join(CoachReview, CoachReview.id == CoachReviewFinding.review_id)
        .where(CoachReviewFinding.user_id == user_id, CoachReview.created_at >= since)
        .order_by(CoachReview.created_at, CoachReviewFinding.id)
    ).all()
    latest = {rule_id: resolved_at for rule_id, resolved_at in rows}  # 시각 순이라 뒤에 온 것이 최신
    links: dict[str, str] = {}
    for rule in review_rules.RULES:  # 규칙 표 순서로 돌아 같은 입력이면 같은 결과
        if rule.id not in latest or latest[rule.id] is not None:
            continue
        target = review_rules.AI_CATEGORIES[rule.category][1]
        if target and target[0] not in links:
            links[target[0]] = rule.title
    return links


def _opened_terms(db: Session, session_id: str) -> dict[int, set[str]]:
    """세션의 문항 번호별로, 답하기 전에 열어 본 용어 id."""
    rows = db.execute(select(CoachTermOpen).where(CoachTermOpen.session_id == session_id)).scalars()
    opened: dict[int, set[str]] = {}
    for r in rows:
        opened.setdefault(r.idx, set()).add(r.term_id)
    return opened


def _shown_text(s: CoachSession, idx: int) -> Optional[str]:
    """이 문항에서 실제로 보여 준 질문 문장. 아직 만들지 않았으면 None."""
    texts = s.question_texts or []
    return texts[idx] if idx < len(texts) else None


async def _ask(ctx: ServiceContext, s: CoachSession, idx: int) -> str:
    """문항에 처음 도착할 때 상황 변형 질문을 만들어 세션에 저장합니다 (설계서 §5-9).

    - 채점표는 그대로 두고 문장만 바꿉니다. 그래서 점수 기준은 원래 질문과 같습니다.
    - 기본은 직접 써 둔 시나리오(bank.SCENARIOS)입니다. AI 변형을 켜 두었을 때 AI 문장이 정답 단어를 흘리거나
      호출이 실패하면 시나리오로 대신합니다. 질문 문장 하나 때문에 연습 전체가 멈추면 안 되기 때문입니다.
    """
    shown = _shown_text(s, idx)
    if shown:
        return shown
    q = bank.get(s.question_ids[idx])
    seed = int(s.id[:8], 16) + idx
    text = bank.pick_scenario(q, seed)  # 기본: 직접 써 둔 시나리오 (AI 호출 없음)
    if ai_variants_enabled():
        text = await _ai_variant(ctx, q, seed) or text
    texts = list(s.question_texts or [None] * len(s.question_ids))
    texts[idx] = text
    s.question_texts = texts  # JSON 컬럼은 새 리스트를 넣어야 변경이 저장됩니다
    return text


def ai_variants_enabled() -> bool:
    """AI로 새 상황 질문을 만들지 여부. 기본은 꺼짐(직접 쓴 시나리오 사용).

    2026-12-08 실제 모드 점검: AI 변형은 문항마다 호출이 1회 늘어 제공자 한도에 걸렸고,
    가끔 개념에서 벗어난 상황(Promise 질문이 주문·결제 실패 처리로 바뀜)을 만들었습니다.
    포털 설정 파일이 아니라 서버 환경 변수로 켭니다: INTERVIEW_COACH_AI_VARIANTS=true
    """
    return os.getenv("INTERVIEW_COACH_AI_VARIANTS", "").strip().lower() in ("1", "true", "yes")


async def _ai_variant(ctx: ServiceContext, q: bank.Question, seed: int) -> Optional[str]:
    """AI 상황 질문. 검사에 걸리거나 호출이 실패하면 None (호출한 쪽이 시나리오를 씀)."""
    try:
        made = await ctx.openai.chat_json(prompt.variant_messages(q), Variant, mock=lambda _m: mock.variant(q, seed))
        candidate = made.text.strip()
        problems = scoring.variant_problems(q, candidate)
        if problems:
            # 거부가 잦으면 변형 프롬프트를 고쳐야 하므로 운영 로그에 남깁니다. AI가 만든 질문 문장이라 비밀 값이 없습니다.
            logger.warning("interview-coach 변형 질문 거부: %s %s | %s", q.id, ",".join(problems), candidate[:120])
            return None
        return candidate
    except Exception as exc:  # noqa: BLE001 - 변형 실패는 시나리오로 대신하고 진행합니다
        # 예외 내용(str(exc))에는 키 같은 비밀 값이 섞일 수 있어 종류만 남깁니다.
        logger.warning("interview-coach 변형 질문 생성 실패: %s (%s)", q.id, type(exc).__name__)
        return None


def _answers_of(db: Session, user_id: int, track: Optional[str] = None) -> list[tuple[CoachSession, CoachAnswer]]:
    stmt = (
        select(CoachSession, CoachAnswer)
        .join(CoachAnswer, CoachAnswer.session_id == CoachSession.id)
        .where(CoachSession.user_id == user_id)
        .order_by(CoachSession.created_at, CoachAnswer.idx)
    )
    if track:
        stmt = stmt.where(CoachSession.track == track)
    return list(db.execute(stmt).all())


def _card(
    db: Session, s: CoachSession, a: CoachAnswer, action: str, improved: Optional[bool] = None
) -> ScoreCard:
    q = bank.get(a.question_id)
    followup = None
    if a.followup_point_id:
        followup = FollowupView(
            point_id=a.followup_point_id,
            point_label=q.point(a.followup_point_id).label,
            question=a.followup_question or "",
        )
    return ScoreCard(
        action=action,
        session_id=s.id,
        index=a.idx,
        total=len(s.question_ids),
        question=_question_view(q, _shown_text(s, a.idx), answered=True),
        score=a.final_score,
        grade=a.final_grade,
        points=[PointView(**r) for r in a.final_judgments],
        feedback=a.feedback,
        extras=[NoteView(**n) for n in (a.extras or [])],
        misconceptions=[NoteView(**n) for n in (a.misconceptions or [])],
        followup=followup,
        followup_answered=bool(a.followup_answer),
        followup_skipped=a.followup_answer == "",
        model_answer=_model_answer(q) if (followup is None or a.followup_answer is not None) else None,
        improved=improved,
        term_help=bool(_opened_terms(db, s.id).get(a.idx)),
        answers_left_today=answers_left(db, s.user_id),
        compare=_compare(db, s, a),
    )


# ---------- 다시 풀기 (설계서 §24) ----------
def _is_retry(s: CoachSession) -> bool:
    # 일반 연습은 3~5문항이라(StartRequest.count ge=3) 1문항 세션은 다시 풀기뿐입니다.
    # 그래서 세션 표에 컬럼을 더하지 않고 구별합니다(마이그레이션 도구가 없어 컬럼 추가는 코어 확장 대상).
    return len(s.question_ids) == 1


def _prev_answer(db: Session, user_id: int, question_id: str, before_id: Optional[int] = None) -> Optional[CoachAnswer]:
    """같은 이용자가 같은 질문에 낸 가장 최근 답. before_id가 있으면 그 답보다 먼저 낸 것만 봅니다.

    비교 대상을 따로 저장하지 않고 매번 찾습니다. 답변 id는 저장 순서대로 커지므로 '이 답보다 먼저'를
    시각 비교 없이 정할 수 있습니다. user_id 조건 때문에 남의 답은 절대 비교 대상이 되지 않습니다.
    """
    stmt = select(CoachAnswer).where(CoachAnswer.user_id == user_id, CoachAnswer.question_id == question_id)
    if before_id is not None:
        stmt = stmt.where(CoachAnswer.id < before_id)
    return db.execute(stmt.order_by(CoachAnswer.id.desc()).limit(1)).scalar_one_or_none()


def _retry_info(a: CoachAnswer) -> RetryInfo:
    return RetryInfo(prev_score=a.final_score, prev_grade=a.final_grade, prev_date=a.created_at.strftime("%Y-%m-%d"))


def _compare(db: Session, s: CoachSession, a: CoachAnswer) -> Optional[CompareView]:
    if not _is_retry(s):
        return None
    prev = _prev_answer(db, s.user_id, a.question_id, before_id=a.id)
    if prev is None:  # 시작할 때 확인하므로 보통은 없을 수 없지만, 기록이 지워졌을 때를 대비
        return None
    # 둘 다 최종 판정(꼬리질문 반영)으로 비교합니다. 꼬리질문 뒤 카드를 다시 그리면 비교도 따라 바뀝니다.
    parts = scoring.compare_points(prev.final_judgments, a.final_judgments)
    return CompareView(
        **_retry_info(prev).model_dump(),
        prev_answer_text=prev.answer_text,
        **{k: [PointRef(**r) for r in v] for k, v in parts.items()},
    )


async def _start_retry(db: Session, ctx: ServiceContext, question_id: str) -> StartResult:
    user_id = ctx.user.id
    _check_answer_limit(db, user_id)
    prev = _prev_answer(db, user_id, question_id)
    if prev is None:
        raise _conflict("아직 풀어 본 적 없는 질문이에요.")
    q = bank.get(question_id)
    prev_session = db.get(CoachSession, prev.session_id)
    # 지난번에 보여 준 문장을 그대로 씁니다(§24-8 3번). 미리 넣어 두면 _ask가 새로 만들지 않습니다.
    shown = _shown_text(prev_session, prev.idx) if prev_session else None
    session_id = uuid.uuid4().hex
    s = CoachSession(
        id=session_id, user_id=user_id, track=q.track, question_ids=[q.id],
        question_texts=[shown] if shown else None, current_index=0,
    )
    db.add(s)
    shown = await _ask(ctx, s, 0)
    return StartResult(
        session_id=session_id,
        track=q.track,
        track_label=bank.TRACK_LABELS[q.track],
        total=1,
        index=0,
        question=_question_view(q, shown),
        answers_left_today=answers_left(db, user_id),
        study_terms=_study_terms(q.track, [q.id], _missed(_answers_of(db, user_id, q.track))),
        retry_of=_retry_info(prev),  # 점수만. 지난번 답 원문은 채점 뒤 카드에서 보여 줍니다
    )


def _model_answer(q: bank.Question) -> list[ModelPoint]:
    return [ModelPoint(id=p.id, label=p.label, explain=p.explain) for p in q.points]


# ---------- start ----------
async def _start(db: Session, ctx: ServiceContext, body: StartRequest) -> StartResult:
    if body.question_id:
        return await _start_retry(db, ctx, body.question_id)
    user_id = ctx.user.id
    # 남은 답변이 0이면 시작부터 막습니다. 1개 이상이면 시작은 허용하고 답변 때 다시 확인합니다.
    _check_answer_limit(db, user_id)
    history = _answers_of(db, user_id, body.track)
    missed = _missed(history)
    last_session_id = history[-1][0].id if history else None
    recent = {a.question_id for s, a in history if s.id == last_session_id}

    links = _review_links(db, user_id)
    session_id = uuid.uuid4().hex
    order = scoring.order_questions(
        bank.by_track(body.track), missed, recent, seed=int(session_id[:8], 16), count=body.count, linked=links.keys()
    )
    s = CoachSession(id=session_id, user_id=user_id, track=body.track, question_ids=order, current_index=0)
    db.add(s)
    shown = await _ask(ctx, s, 0)
    return StartResult(
        session_id=session_id,
        track=body.track,
        track_label=bank.TRACK_LABELS[body.track],
        total=len(order),
        index=0,
        question=_question_view(bank.get(order[0]), shown, link=links.get(order[0])),
        answers_left_today=answers_left(db, user_id),
        study_terms=_study_terms(body.track, order, missed),
    )


def _missed(history: list[tuple[CoachSession, CoachAnswer]]) -> dict[str, int]:
    return scoring.missed_by_question((a.question_id, a.final_judgments) for _, a in history)


def _study_terms(track: str, question_ids: list[str], missed: dict[str, int]) -> list[StudyTermView]:
    """기다리는 화면용 용어 (설계서 §22-5). 고르는 규칙은 scoring.study_terms에 순수 함수로 둡니다."""
    picked = scoring.study_terms(bank.by_track(track), [bank.get(i) for i in question_ids], missed)
    return [StudyTermView(id=t.id, word=t.word, short=t.short, topic=q.topic) for t, q in picked]


# ---------- resume ----------
def _resume(db: Session, user_id: int, body: ResumeRequest) -> ResumeResult:
    """끊김·새로고침 뒤 저장된 상태를 다시 만듭니다 (설계서 §22-3).

    AI를 부르지 않고 하루 한도도 건드리지 않습니다(조회만). 세션·답변 표에 필요한 것이 이미 다 있어
    컬럼을 더하지 않았습니다. 서버가 채점을 저장한 뒤에 연결이 끊긴 경우, 여기서 그 결과를 그대로 돌려받습니다.
    """
    s = _load_session(db, user_id, body.session_id)
    total = len(s.question_ids)
    base = dict(
        session_id=s.id, track=s.track, track_label=bank.TRACK_LABELS[s.track], total=total,
        answers_left_today=answers_left(db, user_id),
        study_terms=_study_terms(s.track, s.question_ids, _missed(_answers_of(db, user_id, s.track))),
        retry_of=_resume_retry_info(db, s),
    )
    if s.finished:
        return ResumeResult(state="finished", index=total - 1, summary=_summary(db, s), **base)
    idx = s.current_index
    a = _answer_row(db, s.id, idx)
    if a is None:
        q = bank.get(s.question_ids[idx])
        # 보여 줬던 문장을 그대로 씁니다(문항에 도착할 때 저장됨). 혹시 없으면 원래 질문.
        # 다시 풀기는 질문을 직접 고른 것이라 꼬리표를 달지 않습니다(시작할 때와 같게).
        link = None if _is_retry(s) else _review_links(db, user_id).get(q.id)
        return ResumeResult(state="question", index=idx, question=_question_view(q, _shown_text(s, idx), link=link),
                            **base)
    action = "answer" if a.followup_answer is None else ("skip" if a.followup_answer == "" else "followup")
    # 답 원문은 채점 때 이미 저장해 둔 것을 돌려줄 뿐입니다(새로 저장하는 것 없음, 남의 세션은 위에서 404).
    return ResumeResult(
        state="card", index=idx, card=_card(db, s, a, action),
        answer_text=a.answer_text, followup_answer_text=a.followup_answer or None, **base,
    )


def _resume_retry_info(db: Session, s: CoachSession) -> Optional[RetryInfo]:
    if not _is_retry(s):
        return None
    # 이 세션의 답이 있으면 그보다 먼저 낸 답, 없으면 지금까지 가장 최근 답이 '지난번'입니다.
    mine = _answer_row(db, s.id, 0)
    prev = _prev_answer(db, s.user_id, s.question_ids[0], before_id=mine.id if mine else None)
    return _retry_info(prev) if prev else None


# ---------- answer ----------
async def _answer(db: Session, ctx: ServiceContext, body: AnswerRequest) -> ScoreCard:
    s = _load_session(db, ctx.user.id, body.session_id)
    if s.finished:
        raise _conflict("이미 끝난 연습입니다. 새로 시작해 주세요.")
    if body.index != s.current_index:
        raise _conflict("지금 답할 문항이 아닙니다.")
    if _answer_row(db, s.id, body.index) is not None:
        raise _conflict("이미 답한 문항입니다.")
    _check_answer_limit(db, ctx.user.id)  # 순서 검사 뒤에 둬야 잘못된 요청에 한도 문구가 나가지 않음

    q = bank.get(s.question_ids[body.index])
    asked = _shown_text(s, body.index)
    # 판정과 코칭을 한 번에 받습니다 (호출 1회). 점수·꼬리질문 대상은 아래에서 코드가 다시 정합니다.
    ev = await ctx.openai.chat_json(
        prompt.evaluate_messages(q, body.text, asked), Evaluation, mock=lambda _m: mock.evaluate(q, body.text)
    )
    results = scoring.verify(q, ev.items, body.text)
    value = scoring.score(results)
    level = scoring.grade(results, value)
    extras = scoring.verify_notes(ev.extras, body.text)
    misconceptions = scoring.verify_notes(ev.misconceptions, body.text)

    # 꼬리질문: 코드가 후보를 좁히고(최대 2개), AI가 고른 포인트가 그 안에 있으면 따릅니다.
    candidates = scoring.followup_candidates(results)
    ai_choice = ev.followup_point_id.strip()
    target_id = scoring.choose_target(candidates, ai_choice)
    target = q.point(target_id) if target_id else None
    followup_question = ""
    if target:
        # AI가 고른 포인트를 코드가 후보 1순위로 바꿨다면 AI 질문은 다른 포인트용이라 쓰지 않습니다.
        ai_question = ev.followup_question.strip() if ai_choice == target.id else ""
        if ai_question:
            # 정답을 바꿔 말해 담았는지 검사. 지원자 답변·질문에 이미 있던 단어는 괜찮습니다.
            problems = scoring.followup_problems(q, target.id, ai_question, f"{body.text} {asked or ''} {q.text}")
            if problems:
                logger.warning("interview-coach 꼬리질문 대체: %s %s", q.id, ",".join(problems))
                ai_question = ""
        # 비었거나 정답을 흘렸으면, 정답을 말하지 않는 기본 질문(probe)으로 대신합니다.
        followup_question = ai_question or prompt.fallback_followup(target, results)

    a = CoachAnswer(
        session_id=s.id, user_id=ctx.user.id, question_id=q.id, idx=body.index, answer_text=body.text,
        judgments=results, score=value, grade=level, feedback=ev.feedback.strip(),
        extras=extras, misconceptions=misconceptions,
        followup_point_id=target_id, followup_question=followup_question or None,
        final_judgments=results, final_score=value, final_grade=level,
    )
    db.add(a)
    # 열어 본 용어 기록: 이 문항에서 답하기 전에 보여 줄 수 있었던 용어만 남깁니다.
    # (화면을 고쳐 숨긴 용어 id를 보내도 저장되지 않음. 점수에는 쓰지 않고 '용어 도움' 표시만 합니다.)
    allowed = {t.id for t in scoring.visible_terms(q, asked or q.text, answered=False)}
    for term_id in dict.fromkeys(body.opened_terms):  # 순서를 지키며 중복 제거
        if term_id in allowed:
            db.add(CoachTermOpen(session_id=s.id, user_id=ctx.user.id, idx=body.index, term_id=term_id))
    db.flush()
    return _card(db, s, a, "answer")


def _answer_row(db: Session, session_id: str, idx: int) -> Optional[CoachAnswer]:
    return db.execute(
        select(CoachAnswer).where(CoachAnswer.session_id == session_id, CoachAnswer.idx == idx)
    ).scalar_one_or_none()


# ---------- followup ----------
async def _followup(db: Session, ctx: ServiceContext, body: FollowupRequest) -> ScoreCard:
    s = _load_session(db, ctx.user.id, body.session_id)
    a = _answer_row(db, s.id, body.index)
    if a is None:
        raise _conflict("먼저 원래 질문에 답해 주세요.")
    if not a.followup_point_id:
        raise _conflict("이 문항에는 꼬리질문이 없습니다.")
    if a.followup_answer is not None:
        raise _conflict("꼬리질문은 문항당 한 번만 답할 수 있습니다.")

    q = bank.get(a.question_id)
    point = q.point(a.followup_point_id)
    judged = await ctx.openai.chat_json(
        prompt.followup_messages(q, point, a.followup_question or "", body.text, _shown_text(s, a.idx)),
        FollowupJudgment,
        mock=lambda _m: mock.judge_followup(point, body.text),
    )
    merged = scoring.apply_followup(a.final_judgments, point.id, judged.status, judged.quote, body.text)
    value = scoring.score(merged)
    # JSON 컬럼은 새 객체를 넣어야 변경이 저장됩니다 (안쪽 값만 고치면 SQLAlchemy가 모름).
    a.final_judgments = merged
    a.final_score = value
    a.final_grade = scoring.grade(merged, value)
    a.followup_answer = body.text
    return _card(db, s, a, "followup", improved=value > a.score)


# ---------- skip ----------
def _skip(db: Session, user_id: int, body: SkipRequest) -> ScoreCard:
    """꼬리질문을 건너뛰고 모범 답안 요지를 받습니다. 점수는 그대로입니다."""
    s = _load_session(db, user_id, body.session_id)
    a = _answer_row(db, s.id, body.index)
    if a is None:
        raise _conflict("먼저 원래 질문에 답해 주세요.")
    if not a.followup_point_id:
        raise _conflict("이 문항에는 꼬리질문이 없습니다.")
    if a.followup_answer is not None:
        raise _conflict("이미 꼬리질문을 마쳤습니다.")
    a.followup_answer = ""  # 빈 문자열 = 건너뜀 (None = 아직 안 함)
    return _card(db, s, a, "skip")


# ---------- next ----------
async def _next(db: Session, ctx: ServiceContext, body: NextRequest) -> NextResult:
    s = _load_session(db, ctx.user.id, body.session_id)
    total = len(s.question_ids)
    if not s.finished:
        if _answer_row(db, s.id, s.current_index) is None:
            raise _conflict("지금 문항에 먼저 답해 주세요.")
        s.current_index += 1
        if s.current_index < total:
            q = bank.get(s.question_ids[s.current_index])
            shown = await _ask(ctx, s, s.current_index)
            return NextResult(session_id=s.id, done=False, total=total, index=s.current_index,
                              question=_question_view(q, shown, link=_review_links(db, ctx.user.id).get(q.id)))
        s.finished = True
        s.finished_at = utcnow()
    # 이미 끝난 세션에 next를 다시 보내면 같은 요약을 돌려줍니다 (새로고침·중복 클릭 대비).
    return NextResult(session_id=s.id, done=True, total=total, summary=_summary(db, s))


def _summary(db: Session, s: CoachSession) -> Summary:
    answers = db.execute(
        select(CoachAnswer).where(CoachAnswer.session_id == s.id).order_by(CoachAnswer.idx)
    ).scalars().all()
    items = [(bank.get(a.question_id), a.final_score, a.final_grade, a.final_judgments) for a in answers]
    summary = scoring.summarize(items)
    opened = _opened_terms(db, s.id)
    for row, a in zip(summary["items"], answers):
        row["term_help"] = bool(opened.get(a.idx))  # 점수·평균은 그대로, 표시만 (설계서 §11-9 2번)
    return Summary(**summary)


# ---------- report ----------
def _report(db: Session, user_id: int, body: ReportRequest) -> ReportResult:
    rows = _answers_of(db, user_id, body.track)
    topics = {q.id: q.topic for q in bank.QUESTIONS}

    by_track: dict[str, list[int]] = {}
    sessions: dict[str, tuple[CoachSession, list[int]]] = {}
    for s, a in rows:
        by_track.setdefault(s.track, []).append(a.final_score)
        sessions.setdefault(s.id, (s, []))[1].append(a.final_score)

    track_stats = [
        TrackStat(track=t, track_label=bank.TRACK_LABELS[t], count=len(v), average=round(sum(v) / len(v)))
        for t, v in sorted(by_track.items())
    ]
    weak = scoring.weak_points(((a.question_id, a.final_judgments) for _, a in rows), topics)
    recent_sessions = sorted(sessions.values(), key=lambda sv: sv[0].created_at, reverse=True)[:5]
    recent = [
        RecentSession(
            date=s.created_at.strftime("%Y-%m-%d"), track=s.track, track_label=bank.TRACK_LABELS[s.track],
            average=round(sum(v) / len(v)), answered=len(v), retry=_is_retry(s),
        )
        for s, v in recent_sessions
    ]
    return ReportResult(
        session_count=len(sessions),
        by_track=track_stats,
        weak_points=[WeakPoint(**w) for w in weak],
        recent=recent,
        # 코드 점검 실수는 트랙과 상관없이 모아 보여 줍니다 (코드 점검에는 트랙이 없음)
        code_mistakes=code_review.code_mistakes(db, user_id),
    )
