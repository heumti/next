"""Penguin Land (next-penguin-land) 백엔드 핸들러.

게임 물리·렌더링·스테이지 진행은 모두 브라우저 HTML5 Canvas에서 실행되고,
백엔드는 로그인한 사용자의 최고 점수·클리어 스테이지·화면 필터 설정만
서비스 전용 DB에 저장·조회합니다. 외부 AI API 호출은 하지 않습니다.

POST /api/ai-apps/next-penguin-land/run 의 payload.action
- "init"              : 내 기록·설정 조회
- "stage_clear"       : 스테이지 클리어 반영 및 최고 점수 갱신
- "save_score"        : 게임 오버/승리/종료 시 최고 점수 및 플레이 수 저장
- "save_settings"     : LCD 필터 등 사용자 설정 저장
- "generate_ai_stage" : 직전 결과(실패/빠른 클리어/클리어)에 맞춘 AI 신규 스테이지 생성
- "reset_progress"    : 내 기록 초기화
"""

import json
from typing import Any, Literal, Optional

from fastapi import HTTPException, status
from pydantic import BaseModel, Field, ValidationError

from app.ai_modules.penguin_land.ai_generator import generate_ai_stage
from app.ai_modules.penguin_land.db import PenguinLandProgress, get_penguin_land_session

MAX_STAGE = 8


class StageClearRequest(BaseModel):
    stage: int = Field(..., ge=1, le=MAX_STAGE)
    score: int = Field(..., ge=0, le=9_999_999)


class SaveScoreRequest(BaseModel):
    score: int = Field(..., ge=0, le=9_999_999)
    stage: int = Field(1, ge=1, le=MAX_STAGE)
    increment_play: bool = False


class SaveSettingsRequest(BaseModel):
    lcd_filter: bool


class GenerateAIStageRequest(BaseModel):
    outcome: Literal["clear", "fail", "stage_clear", "victory"]
    elapsed_seconds: float = Field(0.0, ge=0.0, le=3600.0)
    time_limit: float = Field(120.0, ge=30.0, le=600.0)
    current_difficulty: Literal["easy", "normal", "hard", "expert"] = "normal"
    stage_number: int = Field(1, ge=1, le=999)
    lose_reason: Optional[str] = Field(None, max_length=60)


def _bad_request(exc: ValidationError) -> HTTPException:
    return HTTPException(status_code=422, detail=exc.errors(include_url=False))


def _load_cleared(raw: str) -> list[int]:
    try:
        data = json.loads(raw or "[]")
        if not isinstance(data, list):
            return []
        return sorted({int(x) for x in data if 1 <= int(x) <= MAX_STAGE})
    except (ValueError, TypeError, json.JSONDecodeError):
        return []


def _get_or_create(db, user_id: int) -> PenguinLandProgress:
    row = (
        db.query(PenguinLandProgress)
        .filter(PenguinLandProgress.user_id == user_id)
        .first()
    )
    if row is None:
        row = PenguinLandProgress(
            user_id=user_id,
            high_score=0,
            best_stage=1,
            cleared_stages_json="[]",
            lcd_filter=False,
            total_plays=0,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def _serialize(row: PenguinLandProgress) -> dict[str, Any]:
    return {
        "high_score": row.high_score,
        "best_stage": row.best_stage,
        "cleared_stages": _load_cleared(row.cleared_stages_json),
        "lcd_filter": bool(row.lcd_filter),
        "total_plays": row.total_plays,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


async def run_penguin_land(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for next-penguin-land: 펭귄 랜드 기록·설정 저장."""
    action = str((payload or {}).get("action") or "init").strip().lower()
    db = get_penguin_land_session()
    try:
        row = _get_or_create(db, user_id)

        if action == "init":
            return {"action": "init", **_serialize(row)}

        if action == "stage_clear":
            try:
                req = StageClearRequest(**payload)
            except ValidationError as exc:
                raise _bad_request(exc)
            cleared = set(_load_cleared(row.cleared_stages_json))
            cleared.add(req.stage)
            row.cleared_stages_json = json.dumps(sorted(cleared))
            row.high_score = max(row.high_score, req.score)
            row.best_stage = max(row.best_stage, min(MAX_STAGE, req.stage + 1))
            db.add(row)
            db.commit()
            db.refresh(row)
            return {"action": "stage_clear", **_serialize(row)}

        if action == "save_score":
            try:
                req = SaveScoreRequest(**payload)
            except ValidationError as exc:
                raise _bad_request(exc)
            row.high_score = max(row.high_score, req.score)
            row.best_stage = max(row.best_stage, req.stage)
            if req.increment_play:
                row.total_plays += 1
            db.add(row)
            db.commit()
            db.refresh(row)
            return {"action": "save_score", **_serialize(row)}

        if action == "save_settings":
            try:
                req = SaveSettingsRequest(**payload)
            except ValidationError as exc:
                raise _bad_request(exc)
            row.lcd_filter = req.lcd_filter
            db.add(row)
            db.commit()
            db.refresh(row)
            return {"action": "save_settings", **_serialize(row)}

        if action == "generate_ai_stage":
            try:
                req = GenerateAIStageRequest(**payload)
            except ValidationError as exc:
                raise _bad_request(exc)
            stage, provider, model = await generate_ai_stage(
                outcome=req.outcome,
                elapsed_seconds=req.elapsed_seconds,
                time_limit=req.time_limit,
                current_difficulty=req.current_difficulty,
                stage_number=req.stage_number,
                lose_reason=req.lose_reason,
                user_id=user_id,
            )
            return {
                "action": "generate_ai_stage",
                "stage": stage,
                "provider": provider,
                "model": model,
            }

        if action == "reset_progress":
            row.high_score = 0
            row.best_stage = 1
            row.cleared_stages_json = "[]"
            row.total_plays = 0
            db.add(row)
            db.commit()
            db.refresh(row)
            return {"action": "reset_progress", **_serialize(row)}

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"지원하지 않는 action 입니다: {action}",
        )
    finally:
        db.close()
