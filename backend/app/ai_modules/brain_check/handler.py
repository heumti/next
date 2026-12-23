"""요청 흐름 연결: 화면 → (라우터가 schema로 검사) → run() → games.py 채점 / prompt.py 해설 → 전용 DB."""

import logging
import secrets
import uuid
from typing import Any

from fastapi import HTTPException

from . import adaptive, games, habit, leaderboard, progress, review, sets, standing
from ._compat import ServiceContext, with_json_chat
from .db import GameResult, GameSession, GameSet, service_session, utcnow
from .prompt import build_facts, build_messages, build_set_messages, mock_explanation, mock_set_report
from .schema import (
    BrainCheckRequest,
    ExplainRequest,
    Explanation,
    GrowthRequest,
    HabitRequest,
    HistoryRequest,
    LeaderboardRequest,
    NbackBlockRequest,
    ProfileRequest,
    ResultRequest,
    ReviewRequest,
    SetGoalRequest,
    SetProfileRequest,
    SetReportRequest,
    SetStartRequest,
    SetStatusRequest,
    StandingRequest,
    StartRequest,
    SubmitRequest,
)

logger = logging.getLogger(__name__)

NOT_FOUND = "게임 기록을 찾을 수 없습니다."


async def run(req: BrainCheckRequest, ctx: ServiceContext) -> dict[str, Any]:
    body = req.root
    # 팀 포털 AI 래퍼에는 chat_json이 없어서, 두 환경 모두 같은 JsonChat 경로로 AI를 부르게 감쌉니다(_compat.py).
    ctx = with_json_chat(ctx)
    core_db_url = getattr(ctx.settings, "DATABASE_URL", None)
    user_id = ctx.user.id

    if isinstance(body, ExplainRequest):
        # AI 호출은 시간이 걸리므로 DB 연결을 잡은 채로 기다리지 않게 세 단계로 나눕니다:
        # 읽기 → (DB 밖에서) AI 호출 → 저장.
        with service_session(core_db_url) as db:
            saved, todo = _load_for_explain(db, body.session_id, user_id)
        if saved is not None:
            return {**saved, "cached": True, "source": "ai"}
        explanation, from_ai = await _explain(ctx, todo["game"], todo["result"], todo["recent"])
        if from_ai:  # 코드로 만든 대체 해설은 저장하지 않습니다. 다음에 AI가 살아나면 다시 시도하게.
            with service_session(core_db_url) as db:
                row = db.query(GameResult).filter(GameResult.session_id == body.session_id).one()
                row.explanation = explanation.model_dump()
        return {**explanation.model_dump(), "cached": False, "source": "ai" if from_ai else "basic"}

    if isinstance(body, SetReportRequest):
        # 해설과 같은 세 단계: 읽기 → (DB 밖에서) AI 호출 → 저장
        with service_session(core_db_url) as db:
            material = sets.report_material(db, body.set_id, user_id)
            saved = material["set"].report
            payload = material["payload"]
        if saved is not None:
            return {**payload, "explanation": saved, "cached": True, "source": "ai"}
        report, from_ai = await _set_report(ctx, payload)
        if from_ai:
            with service_session(core_db_url) as db:
                db.query(GameSet).filter(GameSet.id == body.set_id).one().report = report.model_dump()
        return {**payload, "explanation": report.model_dump(), "cached": False, "source": "ai" if from_ai else "basic"}

    with service_session(core_db_url) as db:
        if isinstance(body, SetStartRequest):
            return sets.start_set(db, user_id, body.nback_level)
        if isinstance(body, SetStatusRequest):
            return sets.status(db, user_id)
        if isinstance(body, GrowthRequest):
            return sets.growth(db, user_id, body.game, body.level)
        if isinstance(body, StartRequest):
            return _start(db, body, user_id)
        if isinstance(body, SubmitRequest):
            return _submit(db, body, user_id)
        if isinstance(body, NbackBlockRequest):
            session = _get_session(db, body.session_id, user_id)  # 남의 판은 404
            if not session.config.get("adaptive") or session.submitted:
                raise HTTPException(status_code=409, detail="자동 단계로 진행 중인 판이 아닙니다.")
            return adaptive.next_block(session, [a.model_dump(exclude_none=True) for a in body.answers], body.block)
        if isinstance(body, ReviewRequest):
            session = _get_session(db, body.session_id, user_id)  # 남의 판은 404
            row = db.query(GameResult).filter(GameResult.session_id == session.id).one_or_none()
            return review.build(session, row)
        if isinstance(body, ResultRequest):
            return _saved_result(db, body.session_id, user_id)
        if isinstance(body, HistoryRequest):
            return _history(db, body, user_id)
        if isinstance(body, ProfileRequest):
            return leaderboard.profile(db, user_id)
        if isinstance(body, SetProfileRequest):
            return leaderboard.set_profile(db, user_id, body.nickname, body.leaderboard_on)
        if isinstance(body, LeaderboardRequest):
            return leaderboard.board(db, user_id, body.game, body.level, body.tz_offset_min, body.period)
        if isinstance(body, StandingRequest):
            if body.game is not None:
                return standing.for_best(db, user_id, body.game, body.level)
            session = _get_session(db, body.session_id, user_id)  # 남의 판은 404
            row = db.query(GameResult).filter(GameResult.session_id == session.id).one_or_none()
            if row is None:
                raise HTTPException(status_code=409, detail="게임을 제출한 뒤에 위치를 볼 수 있습니다.")
            return standing.for_result(db, row, user_id)
        if isinstance(body, HabitRequest):
            return habit.summary(db, user_id, body.tz_offset_min)
        if isinstance(body, SetGoalRequest):
            habit.set_goal(db, user_id, body.goal_days)
            return habit.summary(db, user_id, body.tz_offset_min)
    raise HTTPException(status_code=422, detail="알 수 없는 mode입니다.")  # 스키마가 막아 실제로는 오지 않음


def _start(db, body: StartRequest, user_id: int) -> dict[str, Any]:
    # seed는 예측하기 어려운 값으로 정합니다(secrets). 사용자가 seed를 알아내 미리 정답을 계산하지 못하게.
    seed = secrets.randbits(31)
    level = body.level
    game_set = None
    if body.set_id:
        game_set = sets.check_start(db, body.set_id, body.game, user_id)
        if body.game == "nback":
            level = game_set.nback_level  # 세트에서는 세트를 시작할 때 고른 단계를 씁니다
    if body.adaptive:
        # 자동 단계: 첫 구간만 만들고, 다음 구간은 구간마다 nback_block 요청에서 만듭니다(adaptive.py).
        stored, items, public = adaptive.start(seed, level or games.NBACK_DEFAULT_LEVEL)
        session = GameSession(id=uuid.uuid4().hex, user_id=user_id, game=body.game, seed=seed, config=stored, items=items)
        db.add(session)
        return {
            "session_id": session.id,
            "game": body.game,
            "config": adaptive.client_config(stored),
            "items": public,
            "practice": games.make_practice(body.game, seed, stored["n"]),
        }
    config, items = games.make_game(body.game, seed, level)
    if game_set is not None:
        config = {**config, "set_id": game_set.id}
    session = GameSession(
        id=uuid.uuid4().hex, user_id=user_id, game=body.game, seed=seed, config=config, items=items
    )
    db.add(session)
    return {
        "session_id": session.id,
        "game": body.game,
        "config": config,
        "items": games.public_items(body.game, items),
        # 연습 문항은 채점하지 않으므로 정답을 포함해 보냅니다(본 문제와 다른 seed라 본 문제 정답은 새지 않음).
        # 세트 안에서는 해 본 게임의 연습을 건너뜁니다. 처음 하는 게임은 규칙을 모른 채 채점되지 않게 연습을 줍니다(§20-6).
        "practice": (
            []
            if game_set is not None and body.game in progress.played_games(db, user_id)
            else games.make_practice(body.game, seed, level)
        ),
    }


def _get_session(db, session_id: str, user_id: int) -> GameSession:
    # 남의 세션도 "없음"과 똑같이 답합니다. 다르게 답하면 그 번호의 세션이 있다는 사실이 새어 나가기 때문.
    session = (
        db.query(GameSession)
        .filter(GameSession.id == session_id, GameSession.user_id == user_id)
        .one_or_none()
    )
    if session is None:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    return session


def _submit(db, body: SubmitRequest, user_id: int) -> dict[str, Any]:
    session = _get_session(db, body.session_id, user_id)
    existing = db.query(GameResult).filter(GameResult.session_id == session.id).one_or_none()
    if existing is not None:
        # 두 번째 제출은 다시 채점하지 않고 첫 결과를 돌려줍니다(다시 내서 점수를 고치지 못하게).
        return _result_payload(db, existing, session)
    if session.config.get("adaptive"):
        return _submit_adaptive(db, body, session, user_id)

    last = games.max_index(session.game, session.config)
    for a in body.answers:
        if a.index > last or not _fits_game(session.game, a):
            raise HTTPException(status_code=422, detail="이 게임에 맞지 않는 답이 들어 있습니다.")

    # exclude_none: 게임마다 쓰는 칸만 남깁니다(보기형 게임은 choice, 원판은 moves 등).
    answers = {a.index: a.model_dump(exclude_none=True) for a in body.answers}
    scored = games.score_game(session.game, session.items, answers)
    # 화면의 시계는 이용자가 바꿀 수 있어, 서버가 잰 시작~제출 시간으로 제시 속도를 확인합니다(설계서 §18-1).
    now = utcnow()
    elapsed_ms = (now - sets._aware(session.created_at)).total_seconds() * 1000
    too_short = games.is_too_short(
        elapsed_ms, games.min_show_ms(session.game, session.config, session.items, set(answers))
    )
    result = GameResult(
        session_id=session.id,
        user_id=user_id,
        game=session.game,
        score=scored["score"],
        accuracy=scored["accuracy"],
        avg_rt_ms=scored["avg_rt_ms"],
        answers=[a.model_dump(exclude_none=True) for a in body.answers],
        details={
            "items": scored["items"],
            "by_category": scored["by_category"],
            # 게임마다 다른 추가 지표(스트룹 간섭 비용, 회전 각도별 시간). 없으면 빈 dict.
            "extra": scored.get("extra", {}),
            # 단계 정보는 컬럼을 늘리지 않고 details(JSON)에 둡니다. 기록·해설·추천이 함께 씁니다.
            **_level_info(session, scored["score"]),
            # flags에 넣지 않는 이유: 화면이 flags 개수를 「0.15초 미만 응답 수」로 보여 주기 때문입니다.
            **({"compare_excluded": "too_short"} if too_short else {}),
        },
        flags=scored["flags"],
    )
    db.add(result)
    session.submitted = True
    session.submitted_at = now
    sets.on_submit(db, session)
    return _result_payload(db, result, session)


def _submit_adaptive(db, body: SubmitRequest, session: GameSession, user_id: int) -> dict[str, Any]:
    # 마지막 구간 답만 받고, 앞 구간 답은 세션에 쌓아 둔 것을 합쳐 판 전체를 채점합니다.
    scored = adaptive.finish(session, [a.model_dump(exclude_none=True) for a in body.answers])
    result = GameResult(
        session_id=session.id,
        user_id=user_id,
        game=session.game,
        score=scored["score"],
        accuracy=scored["accuracy"],
        avg_rt_ms=scored["avg_rt_ms"],
        answers=scored["answers"],
        details={
            "items": scored["items"],
            "by_category": scored["by_category"],
            "extra": {},
            "level": scored["level"],  # 도달 단계(마지막 구간 단계)
            "next_level": scored["next_level"],
            # 이 표시가 있는 판은 리더보드·내 위치·성장 그래프 비교에서 빠집니다(판 도중 단계가 바뀌어서).
            "adaptive": scored["adaptive"],
        },
        flags=scored["flags"],
    )
    db.add(result)
    session.submitted = True
    session.submitted_at = utcnow()
    return _result_payload(db, result, session)


def _fits_game(game: str, a) -> bool:
    """그 게임이 쓰는 칸만 있는지 확인합니다. 다른 게임의 칸이 섞여 오면 잘못 만든 요청이라 거절합니다."""
    field = games.ANSWER_FIELD[game]
    used = {name for name in ("choice", "moves", "digits") if getattr(a, name) is not None}
    if used != {field} or (a.plan_ms is not None and field != "moves"):  # plan_ms는 원판 옮기기 전용
        return False
    if field == "choice":
        low, high = games.CHOICE_RANGE[game]
        return low <= a.choice <= high
    return True


def _saved_result(db, session_id: str, user_id: int) -> dict[str, Any]:
    session = _get_session(db, session_id, user_id)  # 남의 판은 404
    row = db.query(GameResult).filter(GameResult.session_id == session.id).one_or_none()
    if row is None:
        raise HTTPException(status_code=409, detail="아직 제출하지 않은 판입니다.")
    return {
        **_result_payload(db, row, session),
        "created_at": sets._aware(row.created_at).isoformat(),
        # 저장된 해설을 함께 보내, 지난 기록을 열 때 AI를 다시 부르지 않게 합니다.
        "explanation": {**row.explanation, "cached": True, "source": "ai"} if row.explanation else None,
    }


def _result_payload(db, row: GameResult, session: GameSession) -> dict[str, Any]:
    db.flush()  # 방금 만든 판에 번호(id)가 매겨져야 「이 판보다 먼저 한 판」을 가릴 수 있습니다
    return {
        "set_id": session.config.get("set_id"),
        "session_id": row.session_id,
        "game": row.game,
        "score": row.score,
        "accuracy": row.accuracy,
        "avg_rt_ms": row.avg_rt_ms,
        "items": row.details["items"],
        "by_category": row.details["by_category"],
        "flags": row.flags,
        "extra": row.details.get("extra", {}),
        "has_explanation": row.explanation is not None,
        "level": row.details.get("level"),
        "next_level": row.details.get("next_level"),
        "adaptive": row.details.get("adaptive"),
        "compare": progress.compare(db, row),
    }


def _level_info(session: GameSession, score: int) -> dict[str, Any]:
    if session.game != "nback":
        return {}
    level = session.config["n"]
    return {"level": level, "next_level": games.recommend_level(level, score)}


def _history(db, body: HistoryRequest, user_id: int) -> dict[str, Any]:
    q = db.query(GameResult).filter(GameResult.user_id == user_id)
    if body.game:
        q = q.filter(GameResult.game == body.game)
    rows = q.order_by(GameResult.created_at.desc(), GameResult.id.desc()).limit(body.limit).all()
    return {
        "items": [
            {
                "session_id": r.session_id,
                "game": r.game,
                "score": r.score,
                "accuracy": r.accuracy,
                "avg_rt_ms": r.avg_rt_ms,
                "level": r.details.get("level"),
                "adaptive_levels": (r.details.get("adaptive") or {}).get("levels"),
                # 시간대(+00:00)를 붙여 보냅니다. 없으면 브라우저가 현지 시각으로 읽어 한국에서 9시간 이르게 보입니다.
                "created_at": sets._aware(r.created_at).isoformat(),
            }
            for r in rows
        ]
    }


def _load_for_explain(db, session_id: str, user_id: int) -> tuple[dict[str, Any] | None, dict[str, Any]]:
    """(저장된 해설 또는 None, 새로 만들 때 필요한 재료)."""
    session = _get_session(db, session_id, user_id)
    row = db.query(GameResult).filter(GameResult.session_id == session.id).one_or_none()
    if row is None:
        raise HTTPException(status_code=409, detail="게임을 제출한 뒤에 해설을 볼 수 있습니다.")
    if row.explanation is not None:
        return row.explanation, {}
    # 같은 게임·같은 단계 최근 5판 점수(이번 판 포함, 오래된 순). 해설이 "지난번보다 올랐다"를 말할 수 있게.
    # 단계가 다르면 점수를 견줄 수 없어서(6단계 50점이 2단계 90점보다 어려운 일) 같은 단계만 고릅니다.
    # 단계는 details(JSON) 안에 있어 SQL로 거르기 번거로우므로, 최근 30판을 읽어 파이썬에서 거릅니다.
    level = row.details.get("level")
    candidates = (
        db.query(GameResult.score, GameResult.details)
        .filter(
            GameResult.user_id == user_id,
            GameResult.game == row.game,
            GameResult.created_at <= row.created_at,
        )
        .order_by(GameResult.created_at.desc(), GameResult.id.desc())
        .limit(30)
        .all()
    )
    # 자동 단계 판은 점수 의미가 달라 같은 단계 고정 판과 견주지 않습니다(자동 단계 판끼리도 흐름이 달라 견주지 않음).
    is_adaptive = bool(row.details.get("adaptive"))
    recent = [] if is_adaptive else [
        score for score, details in candidates if details.get("level") == level and not details.get("adaptive")
    ][:5]
    return None, {
        "game": row.game,
        "result": {
            "score": row.score,
            "accuracy": row.accuracy,
            "avg_rt_ms": row.avg_rt_ms,
            "by_category": row.details["by_category"],
            "flags": row.flags,
            "extra": row.details.get("extra", {}),
            "level": level,
            "next_level": row.details.get("next_level"),
            "adaptive": row.details.get("adaptive"),
        },
        "recent": list(reversed(recent)),
    }


async def _explain(ctx: ServiceContext, game: str, result: dict[str, Any], recent: list[int]) -> tuple[Explanation, bool]:
    """(해설, AI가 만들었는지). AI가 실패해도 점수 화면은 이미 있으므로 코드로 만든 기본 해설로 대신합니다."""
    fallback = mock_explanation(game, result, recent)
    try:
        out = await ctx.openai.chat_json(
            build_messages(build_facts(game, result, recent)),
            Explanation,
            mock=lambda _messages: fallback,
        )
    except Exception as exc:  # noqa: BLE001 - 외부 API 실패는 이 기능 안에서 처리합니다
        # str(exc)에는 요청 내용이나 키 일부가 섞일 수 있어 예외 종류만 남깁니다(CLAUDE.md §4).
        logger.warning("brain-check explain failed: %s", type(exc).__name__)
        return fallback, False
    cleaned = _clean(out)
    return (cleaned, True) if cleaned else (fallback, False)


async def _set_report(ctx: ServiceContext, payload: dict[str, Any]) -> tuple[Explanation, bool]:
    """세트 종합 해설. 게임 해설과 같은 형식(Explanation)을 쓰고, practice_tip 자리에 다음 주 연습 계획을 담습니다."""
    fallback = mock_set_report(payload)
    try:
        out = await ctx.openai.chat_json(build_set_messages(payload), Explanation, mock=lambda _messages: fallback)
    except Exception as exc:  # noqa: BLE001 - 외부 API 실패는 이 기능 안에서 처리합니다
        logger.warning("brain-check set report failed: %s", type(exc).__name__)
        return fallback, False
    cleaned = _clean(out)
    return (cleaned, True) if cleaned else (fallback, False)


def _clean(out: Explanation) -> Explanation | None:
    """AI가 개수 규칙(각 1~3개)을 어기거나 빈 글을 주면 잘라 내거나 버립니다."""
    strengths = [s.strip() for s in out.strengths if s.strip()][:3]
    improvements = [s.strip() for s in out.improvements if s.strip()][:3]
    if not out.summary.strip() or not out.practice_tip.strip() or not strengths or not improvements:
        return None
    return Explanation(
        summary=out.summary.strip(),
        strengths=strengths,
        improvements=improvements,
        practice_tip=out.practice_tip.strip(),
    )
