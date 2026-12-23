"""Pickit(next-pickit) 백엔드 핸들러.

월드컵 진행·취향 계산은 모두 프론트엔드에서 하고,
백엔드는 로그인한 사용자의 '결과 기록'만 서비스 전용 DB에 저장·조회·삭제합니다.
AI(OpenAI) 호출은 하지 않으므로 API 비용이 들지 않습니다.

POST /api/ai-apps/next-pickit/run 의 payload.action
- "init"        : 내 최근 기록 + 통계
- "save_result" : 월드컵 결과 1개 저장
- "delete"      : 내 기록 1개 삭제 (record_id)
"""

import json
from typing import Any, Literal

from fastapi import HTTPException, status
from pydantic import BaseModel, Field, ValidationError, field_validator

from app.ai_modules.next_pickit.db import PickitResult, get_next_pickit_session

TOPICS: dict[str, str] = {"food": "음식", "movie": "영화", "book": "책", "travel": "여행"}
RECENT_LIMIT = 20


class TasteItem(BaseModel):
    tag: str = Field(..., min_length=1, max_length=20)
    pct: int = Field(..., ge=0, le=100)


class SaveResultRequest(BaseModel):
    topic: Literal["food", "movie", "book", "travel"]
    champion_id: str = Field(..., min_length=1, max_length=48, pattern=r"^[a-z0-9_\-]+$")
    champion_name: str = Field(..., min_length=1, max_length=60)
    runner_up_name: str = Field("", max_length=60)
    type_name: str = Field("", max_length=60)
    taste: list[TasteItem] = Field(default_factory=list, max_length=14)
    picks_count: int = Field(31, ge=1, le=63)

    @field_validator("champion_name", "runner_up_name", "type_name")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip()


class DeleteRequest(BaseModel):
    record_id: int = Field(..., ge=1)


def _bad_request(exc: ValidationError) -> HTTPException:
    # 입력 오류는 4xx 로 돌려줘요 (502 장애로 오인하지 않게, restriction.md §3.3)
    return HTTPException(status_code=422, detail=exc.errors(include_url=False))


def _serialize(row: PickitResult) -> dict[str, Any]:
    try:
        taste = json.loads(row.taste_json or "[]")
    except json.JSONDecodeError:
        taste = []
    return {
        "id": row.id,
        "topic": row.topic,
        "topic_name": TOPICS.get(row.topic, row.topic),
        "champion_id": row.champion_id,
        "champion_name": row.champion_name,
        "runner_up_name": row.runner_up_name,
        "type_name": row.type_name,
        "taste": taste,
        "picks_count": row.picks_count,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def _summary(db, user_id: int) -> dict[str, Any]:
    rows = (
        db.query(PickitResult)
        .filter(PickitResult.user_id == user_id)
        .order_by(PickitResult.id.desc())
        .all()
    )
    by_topic = {key: 0 for key in TOPICS}
    for row in rows:
        if row.topic in by_topic:
            by_topic[row.topic] += 1
    return {
        "records": [_serialize(r) for r in rows[:RECENT_LIMIT]],
        "stats": {"total": len(rows), "by_topic": by_topic},
    }


async def run_next_pickit(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for next-pickit: 취향 월드컵 결과 기록."""
    action = str((payload or {}).get("action") or "init").strip().lower()
    db = get_next_pickit_session()
    try:
        if action == "init":
            return {"action": "init", "topics": TOPICS, **_summary(db, user_id)}

        if action == "save_result":
            try:
                req = SaveResultRequest(**payload)
            except ValidationError as exc:
                raise _bad_request(exc)
            row = PickitResult(
                user_id=user_id,
                topic=req.topic,
                champion_id=req.champion_id,
                champion_name=req.champion_name,
                runner_up_name=req.runner_up_name,
                type_name=req.type_name,
                taste_json=json.dumps([t.model_dump() for t in req.taste[:6]], ensure_ascii=False),
                picks_count=req.picks_count,
            )
            db.add(row)
            db.commit()
            db.refresh(row)
            return {"action": "save_result", "record": _serialize(row), **_summary(db, user_id)}

        if action == "delete":
            try:
                req = DeleteRequest(**payload)
            except ValidationError as exc:
                raise _bad_request(exc)
            # 내 기록만 지울 수 있어요
            row = (
                db.query(PickitResult)
                .filter(PickitResult.id == req.record_id, PickitResult.user_id == user_id)
                .first()
            )
            if row is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="기록을 찾을 수 없어요.")
            db.delete(row)
            db.commit()
            return {"action": "delete", "deleted_id": req.record_id, **_summary(db, user_id)}

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"지원하지 않는 action 입니다: {action}",
        )
    finally:
        db.close()
