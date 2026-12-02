from datetime import datetime, timezone
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.service import AIService
from app.models.usage import ServiceUsageLog, UserServiceStat


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _get_or_create_stat(
    db: Session, user_id: int, service_id: int, now: datetime
) -> UserServiceStat:
    stat = (
        db.query(UserServiceStat)
        .filter(
            UserServiceStat.user_id == user_id,
            UserServiceStat.service_id == service_id,
        )
        .first()
    )
    if stat is None:
        stat = UserServiceStat(
            user_id=user_id,
            service_id=service_id,
            click_count=0,
            total_duration_seconds=0,
            last_used_at=now,
        )
        db.add(stat)
    return stat


def start_usage_session(db: Session, user_id: int, service: AIService) -> ServiceUsageLog:
    now = datetime.now(timezone.utc)
    session_log = ServiceUsageLog(
        user_id=user_id,
        service_id=service.id,
        clicked_at=now,
        last_active_at=now,
        duration_seconds=0,
        status="ACTIVE",
    )
    db.add(session_log)

    stat = _get_or_create_stat(db, user_id, service.id, now)
    stat.click_count += 1
    stat.last_used_at = now

    db.commit()
    db.refresh(session_log)
    return session_log


def _update_session_duration(
    db: Session, user_id: int, session_id: int, close: bool
) -> ServiceUsageLog:
    settings = get_settings()
    session_log = (
        db.query(ServiceUsageLog)
        .filter(
            ServiceUsageLog.id == session_id,
            ServiceUsageLog.user_id == user_id,
        )
        .first()
    )
    if session_log is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="이용 세션을 찾을 수 없습니다.",
        )

    if session_log.status == "CLOSED":
        return session_log

    now = datetime.now(timezone.utc)
    elapsed = int((now - ensure_utc(session_log.clicked_at)).total_seconds())
    capped_duration = min(settings.MAX_SESSION_DURATION_SECONDS, max(0, elapsed))
    delta = max(0, capped_duration - session_log.duration_seconds)

    session_log.duration_seconds = capped_duration
    session_log.last_active_at = now
    if close:
        session_log.status = "CLOSED"

    stat = _get_or_create_stat(db, user_id, session_log.service_id, now)
    stat.total_duration_seconds += delta
    stat.last_used_at = now

    db.commit()
    db.refresh(session_log)
    return session_log


def heartbeat_usage_session(db: Session, user_id: int, session_id: int) -> ServiceUsageLog:
    return _update_session_duration(db, user_id, session_id, close=False)


def end_usage_session(db: Session, user_id: int, session_id: int) -> ServiceUsageLog:
    return _update_session_duration(db, user_id, session_id, close=True)
