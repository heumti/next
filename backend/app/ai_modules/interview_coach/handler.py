"""요청 처리 흐름 (설계서 §3).

화면 → POST /api/ai-apps/interview-coach/run → run(req, ctx) → action별 함수 → 서비스 전용 DB / AI
- 점수·등급·꼬리질문 대상·출제 순서는 scoring.py(코드)가 정하고, AI는 판정 근거와 문장만 씁니다.
- 세션은 만든 사람만 볼 수 있습니다. 남의 세션 id를 넣어도 '없는 세션'(404)으로 답해 존재 여부도 숨깁니다.
"""

import logging
import uuid
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import bank, mock, prompt, scoring
from ._compat import ServiceContext, with_json_chat
from .db import CoachAnswer, CoachSession, service_session, utcnow
from .schema import (
    AnswerRequest,
    Coaching,
    FollowupJudgment,
    FollowupRequest,
    FollowupView,
    InterviewCoachRequest,
    Judgments,
    ModelPoint,
    NextRequest,
    NextResult,
    NoteView,
    PointView,
    QuestionView,
    RecentSession,
    ReportRequest,
    ReportResult,
    ScoreCard,
    SkipRequest,
    StartRequest,
    StartResult,
    Summary,
    TrackStat,
    Variant,
    WeakPoint,
)

logger = logging.getLogger(__name__)


async def run(req: InterviewCoachRequest, ctx: ServiceContext):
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
        if isinstance(body, ReportRequest):
            return _report(db, ctx.user.id, body)
    raise HTTPException(status_code=422, detail="알 수 없는 action입니다.")  # 스키마가 막아 실제로는 오지 않음


# ---------- 공통 ----------
def _conflict(message: str) -> HTTPException:
    return HTTPException(status_code=409, detail=message)


def _load_session(db: Session, user_id: int, session_id: str) -> CoachSession:
    s = db.get(CoachSession, session_id)
    if s is None or s.user_id != user_id:
        raise HTTPException(status_code=404, detail="연습 세션을 찾을 수 없습니다.")
    return s


def _question_view(q: bank.Question, shown: Optional[str] = None) -> QuestionView:
    return QuestionView(id=q.id, topic=q.topic, text=shown or q.text, base_text=q.text)


def _shown_text(s: CoachSession, idx: int) -> Optional[str]:
    """이 문항에서 실제로 보여 준 질문 문장. 아직 만들지 않았으면 None."""
    texts = s.question_texts or []
    return texts[idx] if idx < len(texts) else None


async def _ask(ctx: ServiceContext, s: CoachSession, idx: int) -> str:
    """문항에 처음 도착할 때 상황 변형 질문을 만들어 세션에 저장합니다 (설계서 §5-9).

    - 채점표는 그대로 두고 문장만 바꿉니다. 그래서 점수 기준은 원래 질문과 같습니다.
    - AI 문장이 정답 단어를 흘리거나 형식이 어긋나면, 또는 AI 호출이 실패하면 원래 질문을 씁니다.
      질문 문장 하나 때문에 연습 전체가 멈추면 안 되기 때문입니다.
    """
    shown = _shown_text(s, idx)
    if shown:
        return shown
    q = bank.get(s.question_ids[idx])
    seed = int(s.id[:8], 16) + idx
    text = q.text
    try:
        made = await ctx.openai.chat_json(prompt.variant_messages(q), Variant, mock=lambda _m: mock.variant(q, seed))
        candidate = made.text.strip()
        problems = scoring.variant_problems(q, candidate)
        if problems:
            logger.info("interview-coach 변형 질문 거부: %s %s", q.id, ",".join(problems))
        else:
            text = candidate
    except Exception as exc:  # noqa: BLE001 - 변형 실패는 원래 질문으로 대신하고 진행합니다
        # 예외 내용(str(exc))에는 키 같은 비밀 값이 섞일 수 있어 종류만 남깁니다.
        logger.warning("interview-coach 변형 질문 생성 실패: %s (%s)", q.id, type(exc).__name__)
    texts = list(s.question_texts or [None] * len(s.question_ids))
    texts[idx] = text
    s.question_texts = texts  # JSON 컬럼은 새 리스트를 넣어야 변경이 저장됩니다
    return text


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


def _card(s: CoachSession, a: CoachAnswer, action: str, improved: Optional[bool] = None) -> ScoreCard:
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
        question=_question_view(q, _shown_text(s, a.idx)),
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
    )


def _model_answer(q: bank.Question) -> list[ModelPoint]:
    return [ModelPoint(id=p.id, label=p.label, explain=p.explain) for p in q.points]


# ---------- start ----------
async def _start(db: Session, ctx: ServiceContext, body: StartRequest) -> StartResult:
    user_id = ctx.user.id
    history = _answers_of(db, user_id, body.track)
    missed = scoring.missed_by_question((a.question_id, a.final_judgments) for _, a in history)
    last_session_id = history[-1][0].id if history else None
    recent = {a.question_id for s, a in history if s.id == last_session_id}

    session_id = uuid.uuid4().hex
    order = scoring.order_questions(
        bank.by_track(body.track), missed, recent, seed=int(session_id[:8], 16), count=body.count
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
        question=_question_view(bank.get(order[0]), shown),
    )


# ---------- answer ----------
async def _answer(db: Session, ctx: ServiceContext, body: AnswerRequest) -> ScoreCard:
    s = _load_session(db, ctx.user.id, body.session_id)
    if s.finished:
        raise _conflict("이미 끝난 연습입니다. 새로 시작해 주세요.")
    if body.index != s.current_index:
        raise _conflict("지금 답할 문항이 아닙니다.")
    if _answer_row(db, s.id, body.index) is not None:
        raise _conflict("이미 답한 문항입니다.")

    q = bank.get(s.question_ids[body.index])
    asked = _shown_text(s, body.index)
    judged = await ctx.openai.chat_json(
        prompt.judge_messages(q, body.text, asked), Judgments, mock=lambda _m: mock.judge(q, body.text)
    )
    results = scoring.verify(q, judged.items, body.text)
    value = scoring.score(results)
    level = scoring.grade(results, value)
    extras = scoring.verify_notes(judged.extras, body.text)
    misconceptions = scoring.verify_notes(judged.misconceptions, body.text)

    # 꼬리질문: 코드가 후보를 좁히고(최대 2개), 그중 답변과 이어지는 하나를 AI가 고릅니다.
    candidates = [q.point(pid) for pid in scoring.followup_candidates(results)]
    coaching = await ctx.openai.chat_json(
        prompt.coach_messages(q, results, candidates, body.text, asked),
        Coaching,
        mock=lambda _m: mock.coach(results, candidates),
    )
    target_id = scoring.choose_target([p.id for p in candidates], coaching.point_id.strip())
    target = q.point(target_id) if target_id else None
    followup_question = ""
    if target:
        # AI가 고른 포인트를 코드가 후보 1순위로 바꿨다면 AI 질문은 다른 포인트용이라 쓰지 않습니다.
        ai_question = coaching.followup_question.strip() if coaching.point_id.strip() == target.id else ""
        # 질문이 비었거나 채점표 문구(정답)를 그대로 흘렸으면, 정답을 말하지 않는 기본 질문으로 대신합니다.
        if not ai_question or target.label in ai_question:
            ai_question = prompt.fallback_followup(target, results)
        followup_question = ai_question

    a = CoachAnswer(
        session_id=s.id, user_id=ctx.user.id, question_id=q.id, idx=body.index, answer_text=body.text,
        judgments=results, score=value, grade=level, feedback=coaching.feedback.strip(),
        extras=extras, misconceptions=misconceptions,
        followup_point_id=target_id, followup_question=followup_question or None,
        final_judgments=results, final_score=value, final_grade=level,
    )
    db.add(a)
    return _card(s, a, "answer")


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
    return _card(s, a, "followup", improved=value > a.score)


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
    return _card(s, a, "skip")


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
                              question=_question_view(q, shown))
        s.finished = True
        s.finished_at = utcnow()
    # 이미 끝난 세션에 next를 다시 보내면 같은 요약을 돌려줍니다 (새로고침·중복 클릭 대비).
    return NextResult(session_id=s.id, done=True, total=total, summary=_summary(db, s))


def _summary(db: Session, s: CoachSession) -> Summary:
    answers = db.execute(
        select(CoachAnswer).where(CoachAnswer.session_id == s.id).order_by(CoachAnswer.idx)
    ).scalars().all()
    items = [(bank.get(a.question_id), a.final_score, a.final_grade, a.final_judgments) for a in answers]
    return Summary(**scoring.summarize(items))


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
            average=round(sum(v) / len(v)), answered=len(v),
        )
        for s, v in recent_sessions
    ]
    return ReportResult(
        session_count=len(sessions),
        by_track=track_stats,
        weak_points=[WeakPoint(**w) for w in weak],
        recent=recent,
    )
