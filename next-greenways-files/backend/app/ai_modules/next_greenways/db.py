"""GreenWays(next-greenways) 서비스 전용 DB.

restriction.md §2.2 규칙에 따라 포털 코어 DB(app.db)와 완전히 분리된
backend/service_dbs/next_greenways.db 파일만 사용합니다.
- 코어 Base / get_db 를 import 하지 않습니다.
- users 테이블과 외래키 없이 user_id 를 정수 인덱스로만 저장합니다.
- 테스트에서는 NEXT_GREENWAYS_DATABASE_URL 또는 SERVICE_DB_DIR 로 경로를 바꿀 수 있습니다.

표 2개
- greenways_marks : 사용자별 기록 (완주한 길 / 종주 목표 · 완주)
- greenways_cache : 공공데이터에서 받은 사진 · 길 모양을 기억 (하루 사용 횟수 절약, 사용자와 무관)
"""

from datetime import datetime, timezone
import os
from pathlib import Path
from typing import Optional

from sqlalchemy import DateTime, Float, Integer, String, Text, UniqueConstraint, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from app.core.config import BACKEND_DIR


class NextGreenwaysBase(DeclarativeBase):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


class GreenwaysMark(NextGreenwaysBase):
    """사용자 기록 1개.

    kind="done"   : 길 상세에서 '완주했어요'를 누른 길 (status 는 항상 done)
    kind="jongju" : 종주 탭의 구간 (status: go=진행 중, done=완주)
    """

    __tablename__ = "greenways_marks"
    __table_args__ = (UniqueConstraint("user_id", "kind", "item_id", name="uq_greenways_mark"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)          # done / jongju
    item_id: Mapped[str] = mapped_column(String(60), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False)        # go / done
    name: Mapped[str] = mapped_column(String(80), nullable=False, default="")
    route_type: Mapped[str] = mapped_column(String(10), nullable=False, default="")  # walk / bike
    region: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    km: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    date: Mapped[str] = mapped_column(String(10), nullable=False, default="")       # 2026-12-15
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now, nullable=False)


class GreenwaysCache(NextGreenwaysBase):
    """공공데이터 결과 기억 (사진 · 길 모양). 사용자 정보는 들어 있지 않아요."""

    __tablename__ = "greenways_cache"

    key: Mapped[str] = mapped_column(String(160), primary_key=True)
    value: Mapped[str] = mapped_column(Text, nullable=False, default="null")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now, nullable=False)


_engine = None
_SessionLocal = None
_current_db_url: Optional[str] = None


def resolve_next_greenways_db_url() -> str:
    explicit = os.getenv("NEXT_GREENWAYS_DATABASE_URL", "").strip()
    if explicit:
        return explicit

    service_dir = os.getenv("SERVICE_DB_DIR", "").strip()
    db_dir = Path(service_dir) if service_dir else (BACKEND_DIR / "service_dbs")
    db_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(db_dir / 'next_greenways.db').as_posix()}"


def _ensure_engine() -> None:
    global _engine, _SessionLocal, _current_db_url
    target_url = resolve_next_greenways_db_url()
    if _engine is not None and _current_db_url == target_url:
        return

    if _engine is not None:
        _engine.dispose()

    connect_args = {"check_same_thread": False} if target_url.startswith("sqlite") else {}
    _engine = create_engine(target_url, connect_args=connect_args, future=True)
    _SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_engine, future=True)
    # 처음 쓸 때 이 서비스의 표만 만들어요 (Lazy Init, 코어 main.py 수정 없음)
    NextGreenwaysBase.metadata.create_all(bind=_engine)
    _current_db_url = target_url


def get_next_greenways_session() -> Session:
    _ensure_engine()
    return _SessionLocal()


def reset_next_greenways_engine() -> None:
    """테스트에서 DB 경로를 바꾼 뒤 엔진을 다시 만들 때 씁니다."""
    global _engine, _SessionLocal, _current_db_url
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _SessionLocal = None
    _current_db_url = None


def purge_user_data(user_id: int) -> int:
    """회원이 삭제될 때 이 서비스의 개인 기록을 지웁니다 (restriction.md §2.2-3). 지운 개수를 돌려줍니다."""
    session = get_next_greenways_session()
    try:
        deleted = session.query(GreenwaysMark).filter(GreenwaysMark.user_id == user_id).delete()
        session.commit()
        return deleted
    finally:
        session.close()
