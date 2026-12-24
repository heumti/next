"""Penguin Land (next-penguin-land) 서비스 전용 DB.

포털 코어 DB(app.db)와 완전히 분리된 backend/service_dbs/next_penguin_land.db 파일만 사용합니다.
- 코어 Base / get_db 를 import 하지 않습니다.
- users 테이블과 외래키 없이 user_id 를 정수 인덱스로만 저장합니다.
- 테스트에서는 NEXT_PENGUIN_LAND_DATABASE_URL 또는 SERVICE_DB_DIR 로 경로를 바꿀 수 있습니다.
"""

from datetime import datetime, timezone
import os
from pathlib import Path
from typing import Optional

from sqlalchemy import Boolean, DateTime, Integer, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from app.core.config import BACKEND_DIR


class PenguinLandBase(DeclarativeBase):
    pass


class PenguinLandProgress(PenguinLandBase):
    """사용자별 펭귄 랜드 최고 기록 및 스테이지 클리어 현황."""

    __tablename__ = "penguin_land_progress"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False, unique=True, index=True)
    high_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    best_stage: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    cleared_stages_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    lcd_filter: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    total_plays: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


_engine = None
_SessionLocal = None
_current_db_url: Optional[str] = None


def resolve_penguin_land_db_url() -> str:
    explicit = os.getenv("NEXT_PENGUIN_LAND_DATABASE_URL", "").strip()
    if explicit:
        return explicit

    service_dir = os.getenv("SERVICE_DB_DIR", "").strip()
    db_dir = Path(service_dir) if service_dir else (BACKEND_DIR / "service_dbs")
    db_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(db_dir / 'next_penguin_land.db').as_posix()}"


def _ensure_engine() -> None:
    global _engine, _SessionLocal, _current_db_url
    target_url = resolve_penguin_land_db_url()
    if _engine is not None and _current_db_url == target_url:
        return

    if _engine is not None:
        _engine.dispose()

    connect_args = {"check_same_thread": False} if target_url.startswith("sqlite") else {}
    _engine = create_engine(target_url, connect_args=connect_args, future=True)
    _SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_engine, future=True)
    PenguinLandBase.metadata.create_all(bind=_engine)
    _current_db_url = target_url


def get_penguin_land_session() -> Session:
    _ensure_engine()
    return _SessionLocal()


def reset_penguin_land_engine() -> None:
    """테스트에서 DB 경로를 바꾼 뒤 엔진을 다시 만들 때 씁니다."""
    global _engine, _SessionLocal, _current_db_url
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _SessionLocal = None
    _current_db_url = None


def purge_user_data(user_id: int) -> int:
    """회원 삭제 시 이 서비스의 개인 기록을 정리합니다."""
    session = get_penguin_land_session()
    try:
        deleted = (
            session.query(PenguinLandProgress)
            .filter(PenguinLandProgress.user_id == user_id)
            .delete()
        )
        session.commit()
        return deleted
    finally:
        session.close()
