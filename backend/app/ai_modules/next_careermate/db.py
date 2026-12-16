"""CareerMate(next-careermate) 서비스 전용 DB.

restriction.md §2.2 규칙에 따라 포털 코어 DB(app.db)와 완전히 분리된
backend/service_dbs/next_careermate.db 파일만 사용합니다.
- 코어 Base / get_db 를 import 하지 않습니다.
- users 테이블과 외래키 없이 user_id 를 정수 인덱스로만 저장합니다.
- 테스트에서는 NEXT_CAREERMATE_DATABASE_URL 또는 SERVICE_DB_DIR 로 경로를 바꿀 수 있습니다.
"""

from datetime import datetime, timezone
import os
from pathlib import Path
from typing import Optional

from sqlalchemy import DateTime, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from app.core.config import BACKEND_DIR


class NextCareerMateBase(DeclarativeBase):
    pass


class CareerMateResult(NextCareerMateBase):
    """흥미 검사 한 번의 결과 (로그인한 사용자별)."""

    __tablename__ = "careermate_results"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    top1: Mapped[str] = mapped_column(String(1), nullable=False)               # R / I / A / S / E / C
    top2: Mapped[str] = mapped_column(String(1), nullable=False)
    ranking: Mapped[str] = mapped_column(String(6), nullable=False)            # 예: "IASECR" (점수 높은 순)
    pct_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")  # {"R": 12, "I": 25, ...} 합계 100
    jobs_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]") # 추천 직업 TOP 5 [{"id": "I05", "name": "...", "match": 97}]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


_engine = None
_SessionLocal = None
_current_db_url: Optional[str] = None


def resolve_next_careermate_db_url() -> str:
    explicit = os.getenv("NEXT_CAREERMATE_DATABASE_URL", "").strip()
    if explicit:
        return explicit

    service_dir = os.getenv("SERVICE_DB_DIR", "").strip()
    db_dir = Path(service_dir) if service_dir else (BACKEND_DIR / "service_dbs")
    db_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(db_dir / 'next_careermate.db').as_posix()}"


def _ensure_engine() -> None:
    global _engine, _SessionLocal, _current_db_url
    target_url = resolve_next_careermate_db_url()
    if _engine is not None and _current_db_url == target_url:
        return

    if _engine is not None:
        _engine.dispose()

    connect_args = {"check_same_thread": False} if target_url.startswith("sqlite") else {}
    _engine = create_engine(target_url, connect_args=connect_args, future=True)
    _SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_engine, future=True)
    # 처음 쓸 때 이 서비스의 표만 만들어요 (Lazy Init, 코어 main.py 수정 없음)
    NextCareerMateBase.metadata.create_all(bind=_engine)
    _current_db_url = target_url


def get_next_careermate_session() -> Session:
    _ensure_engine()
    return _SessionLocal()


def reset_next_careermate_engine() -> None:
    """테스트에서 DB 경로를 바꾼 뒤 엔진을 다시 만들 때 씁니다."""
    global _engine, _SessionLocal, _current_db_url
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _SessionLocal = None
    _current_db_url = None


def purge_user_data(user_id: int) -> int:
    """회원이 삭제될 때 이 서비스의 개인 기록을 지웁니다 (restriction.md §2.2-3). 지운 개수를 돌려줍니다."""
    session = get_next_careermate_session()
    try:
        deleted = session.query(CareerMateResult).filter(CareerMateResult.user_id == user_id).delete()
        session.commit()
        return deleted
    finally:
        session.close()
