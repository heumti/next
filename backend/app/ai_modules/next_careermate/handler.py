"""CareerMate(next-careermate) 백엔드 핸들러.

검사 문항 · 점수 계산 · 직업 추천은 모두 프론트엔드에서 하고,
백엔드는 로그인한 사용자의 '검사 결과 기록'만 서비스 전용 DB 에 저장 · 조회 · 삭제합니다.
AI(OpenAI) 호출은 하지 않으므로 API 비용이 들지 않습니다.

POST /api/ai-apps/next-careermate/run 의 payload.action
- "init"        : 내 최근 기록 + 유형별 통계
- "save_result" : 검사 결과 1개 저장
- "delete"      : 내 기록 1개 삭제 (record_id)
"""

import json
from typing import Any

from fastapi import HTTPException, status
from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator

from app.ai_modules.next_careermate.db import CareerMateResult, get_next_careermate_session

TYPES: dict[str, str] = {"R": "현실형", "I": "탐구형", "A": "예술형", "S": "사회형", "E": "진취형", "C": "관습형"}
RECENT_LIMIT = 20


class JobItem(BaseModel):
    id: str = Field(..., min_length=2, max_length=8, pattern=r"^[RIASEC]\d{2}$")
    name: str = Field(..., min_length=1, max_length=40)
    match: int = Field(..., ge=0, le=100)


class SaveResultRequest(BaseModel):
    ranking: str = Field(..., min_length=6, max_length=6)
    pct: dict[str, int]
    jobs: list[JobItem] = Field(default_factory=list, max_length=5)

    @field_validator("ranking")
    @classmethod
    def _ranking(cls, value: str) -> str:
        value = value.strip().upper()
        if sorted(value) != sorted(TYPES):
            raise ValueError("ranking 은 R, I, A, S, E, C 를 한 번씩 써야 해요")
        return value

    @model_validator(mode="after")
    def _pct(self):
        if set(self.pct) != set(TYPES):
            raise ValueError("pct 에는 R, I, A, S, E, C 6개 점수가 있어야 해요")
        if any(v < 0 or v > 100 for v in self.pct.values()) or sum(self.pct.values()) != 100:
            raise ValueError("pct 는 0~100 이고, 합계가 100 이어야 해요")
        return self


class DeleteRequest(BaseModel):
    record_id: int = Field(..., ge=1)


def _bad_request(exc: ValidationError) -> HTTPException:
    # 입력 오류는 4xx 로 돌려줘요 (502 장애로 오인하지 않게, restriction.md §3.3)
    return HTTPException(status_code=422, detail=exc.errors(include_url=False, include_context=False))


def _load(text: str, default):
    try:
        return json.loads(text or "")
    except json.JSONDecodeError:
        return default


def _serialize(row: CareerMateResult) -> dict[str, Any]:
    return {
        "id": row.id,
        "top1": row.top1,
        "top2": row.top2,
        "top1_name": TYPES.get(row.top1, row.top1),
        "top2_name": TYPES.get(row.top2, row.top2),
        "ranking": row.ranking,
        "pct": _load(row.pct_json, {}),
        "jobs": _load(row.jobs_json, []),
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def _summary(db, user_id: int) -> dict[str, Any]:
    rows = (
        db.query(CareerMateResult)
        .filter(CareerMateResult.user_id == user_id)
        .order_by(CareerMateResult.id.desc())
        .all()
    )
    by_type = {key: 0 for key in TYPES}
    for row in rows:
        if row.top1 in by_type:
            by_type[row.top1] += 1
    return {
        "records": [_serialize(r) for r in rows[:RECENT_LIMIT]],
        "stats": {"total": len(rows), "by_type": by_type},
    }


async def run_next_careermate(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for next-careermate: 흥미 검사 결과 기록."""
    action = str((payload or {}).get("action") or "init").strip().lower()
    db = get_next_careermate_session()
    try:
        if action == "init":
            return {"action": "init", "types": TYPES, **_summary(db, user_id)}

        if action == "save_result":
            try:
                req = SaveResultRequest(**payload)
            except ValidationError as exc:
                raise _bad_request(exc)
            row = CareerMateResult(
                user_id=user_id,
                top1=req.ranking[0],
                top2=req.ranking[1],
                ranking=req.ranking,
                pct_json=json.dumps({k: req.pct[k] for k in TYPES}, ensure_ascii=False),
                jobs_json=json.dumps([j.model_dump() for j in req.jobs], ensure_ascii=False),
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
                db.query(CareerMateResult)
                .filter(CareerMateResult.id == req.record_id, CareerMateResult.user_id == user_id)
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
