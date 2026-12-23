"""BuddyTrip(next-buddytrip) 서비스 전용 DB.

restriction.md §2.2 규칙에 따라 포털 코어 DB(app.db)와 완전히 분리된
backend/service_dbs/next_buddytrip.db 파일만 사용합니다.
- 코어 Base / get_db 를 import 하지 않습니다.
- users 테이블과 외래키 없이 user_id 를 정수 인덱스로만 저장합니다.
- 테스트에서는 NEXT_BUDDYTRIP_DATABASE_URL 또는 SERVICE_DB_DIR 로 경로를 바꿀 수 있습니다.

표 4개
- buddytrip_profiles : 우리 아이 이름 · 크기 (사용자당 1줄)
- buddytrip_places   : 다녀온 곳(kind=visit, 메모 · 사진 포함) / 찜한 곳(kind=like)
- buddytrip_courses  : 여행 코스 (장소 순서 + 준비물 체크리스트)
- buddytrip_cache    : 공공데이터에서 받은 결과 기억 (하루 사용 횟수 절약, 사용자와 무관)
"""

from datetime import datetime, timezone
import os
from pathlib import Path
from typing import Optional

from sqlalchemy import DateTime, Integer, String, Text, UniqueConstraint, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from app.core.config import BACKEND_DIR


class NextBuddytripBase(DeclarativeBase):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


class BuddytripProfile(NextBuddytripBase):
    __tablename__ = "buddytrip_profiles"

    user_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(20), nullable=False, default="우리 아이")
    size: Mapped[str] = mapped_column(String(10), nullable=False, default="중형견")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now, nullable=False)


class BuddytripPlace(NextBuddytripBase):
    """다녀온 곳 / 찜한 곳 1개. info 에는 장소 요약(JSON), photos 에는 줄인 사진(JSON 배열)이 들어가요."""

    __tablename__ = "buddytrip_places"
    __table_args__ = (UniqueConstraint("user_id", "kind", "place_id", name="uq_buddytrip_place"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)        # visit / like
    place_id: Mapped[str] = mapped_column(String(40), nullable=False)
    info: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    memo: Mapped[str] = mapped_column(Text, nullable=False, default="")
    photos: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    t: Mapped[int] = mapped_column(Integer, nullable=False, default=0)    # 기록한 시각(ms)


class BuddytripCourse(NextBuddytripBase):
    __tablename__ = "buddytrip_courses"
    __table_args__ = (UniqueConstraint("user_id", "course_id", name="uq_buddytrip_course"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    course_id: Mapped[str] = mapped_column(String(30), nullable=False)
    name: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    items: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    checklist: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)


class BuddytripCache(NextBuddytripBase):
    """공공데이터 결과 기억. 사용자 정보는 들어 있지 않아요."""

    __tablename__ = "buddytrip_cache"

    key: Mapped[str] = mapped_column(String(200), primary_key=True)
    value: Mapped[str] = mapped_column(Text, nullable=False, default="null")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now, nullable=False)


_engine = None
_SessionLocal = None
_current_db_url: Optional[str] = None


def resolve_next_buddytrip_db_url() -> str:
    explicit = os.getenv("NEXT_BUDDYTRIP_DATABASE_URL", "").strip()
    if explicit:
        return explicit

    service_dir = os.getenv("SERVICE_DB_DIR", "").strip()
    db_dir = Path(service_dir) if service_dir else (BACKEND_DIR / "service_dbs")
    db_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(db_dir / 'next_buddytrip.db').as_posix()}"


def _ensure_engine() -> None:
    global _engine, _SessionLocal, _current_db_url
    target_url = resolve_next_buddytrip_db_url()
    if _engine is not None and _current_db_url == target_url:
        return

    if _engine is not None:
        _engine.dispose()

    connect_args = {"check_same_thread": False} if target_url.startswith("sqlite") else {}
    _engine = create_engine(target_url, connect_args=connect_args, future=True)
    _SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_engine, future=True)
    # 처음 쓸 때 이 서비스의 표만 만들어요 (Lazy Init, 코어 main.py 수정 없음)
    NextBuddytripBase.metadata.create_all(bind=_engine)
    _current_db_url = target_url


def get_next_buddytrip_session() -> Session:
    _ensure_engine()
    return _SessionLocal()


def reset_next_buddytrip_engine() -> None:
    """테스트에서 DB 경로를 바꾼 뒤 엔진을 다시 만들 때 씁니다."""
    global _engine, _SessionLocal, _current_db_url
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _SessionLocal = None
    _current_db_url = None


def purge_user_data(user_id: int) -> int:
    """회원이 삭제될 때 이 서비스의 개인 기록을 지웁니다 (restriction.md §2.2-3). 지운 개수를 돌려줍니다."""
    session = get_next_buddytrip_session()
    try:
        deleted = 0
        for model in (BuddytripProfile, BuddytripPlace, BuddytripCourse):
            deleted += session.query(model).filter(model.user_id == user_id).delete()
        session.commit()
        return deleted
    finally:
        session.close()
