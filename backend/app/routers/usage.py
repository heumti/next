from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.database import get_db
from app.models.service import AIService
from app.models.user import User
from app.schemas.usage import (
    UsageSessionActionRequest,
    UsageSessionResponse,
    UsageStartRequest,
    UsageStartResponse,
)
from app.services.tracker import (
    end_usage_session,
    heartbeat_usage_session,
    start_usage_session,
)

router = APIRouter(prefix="/api/usage", tags=["Usage"])


@router.post("/start", response_model=UsageStartResponse)
def start_usage(
    payload: UsageStartRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    service = None
    if payload.service_id is not None:
        service = (
            db.query(AIService)
            .filter(AIService.id == payload.service_id, AIService.is_active.is_(True))
            .first()
        )
    elif payload.slug is not None:
        service = (
            db.query(AIService)
            .filter(AIService.slug == payload.slug, AIService.is_active.is_(True))
            .first()
        )
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="service_id 또는 slug가 필요합니다.",
        )

    if service is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="활성화된 AI 서비스를 찾을 수 없습니다.",
        )

    session_log = start_usage_session(db, current_user.id, service)
    return UsageStartResponse(
        session_id=session_log.id,
        service_id=service.id,
        slug=service.slug,
        clicked_at=session_log.clicked_at,
    )


@router.post("/heartbeat", response_model=UsageSessionResponse)
def heartbeat_usage(
    payload: UsageSessionActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session_log = heartbeat_usage_session(db, current_user.id, payload.session_id)
    return UsageSessionResponse(
        session_id=session_log.id,
        service_id=session_log.service_id,
        duration_seconds=session_log.duration_seconds,
        status=session_log.status,
        last_active_at=session_log.last_active_at,
    )


@router.post("/end", response_model=UsageSessionResponse)
def end_usage(
    payload: UsageSessionActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session_log = end_usage_session(db, current_user.id, payload.session_id)
    return UsageSessionResponse(
        session_id=session_log.id,
        service_id=session_log.service_id,
        duration_seconds=session_log.duration_seconds,
        status=session_log.status,
        last_active_at=session_log.last_active_at,
    )
