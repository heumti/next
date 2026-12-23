import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from sqlalchemy import DateTime, Integer, String, Text, create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from app.core.config import get_settings
from app.db.database import normalize_database_url

BACKEND_DIR = Path(__file__).resolve().parents[3]


class SmartSchedulerBase(DeclarativeBase):
    """Dedicated DeclarativeBase completely isolated from core app.db.database.Base."""


class ScheduleMemo(SmartSchedulerBase):
    __tablename__ = "schedule_memos"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    # Physical DB isolation: logical user_id index only (NO ForeignKey to core users table)
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    memo_text: Mapped[str] = mapped_column(Text, nullable=False)
    # Target date & time in KST (YYYY-MM-DD, HH:MM)
    target_date: Mapped[str] = mapped_column(String(10), index=True, nullable=False)
    target_time: Mapped[str] = mapped_column(String(5), nullable=False)
    # Status: 시작전 | 진행중 | 시작예정 | 완료
    status: Mapped[str] = mapped_column(String(16), default="시작전", nullable=False)
    todo_title: Mapped[str] = mapped_column(String(200), nullable=False)
    todo_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    analysis_detail: Mapped[str] = mapped_column(Text, default="", nullable=False)
    place_name: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    place_phone: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    place_address: Mapped[str] = mapped_column(String(300), default="", nullable=False)
    place_category: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    place_link: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    provider: Mapped[str] = mapped_column(String(32), default="openai", nullable=False)
    model: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


_cached_url: Optional[str] = None
_cached_engine = None
_cached_session_factory = None


def _fallback_postgres_url() -> str:
    core_url = os.getenv("DATABASE_URL", "").strip() or (get_settings().DATABASE_URL or "").strip()
    normalized = normalize_database_url(core_url)
    if normalized.startswith("postgresql"):
        return normalized
    return ""


def resolve_smart_scheduler_db_url() -> str:
    explicit_url = os.getenv("SMART_SCHEDULER_DATABASE_URL", "").strip()
    if explicit_url:
        normalized = normalize_database_url(explicit_url)
        if normalized.startswith("sqlite:///"):
            file_part = normalized.replace("sqlite:///", "", 1)
            if file_part and file_part != ":memory:":
                Path(file_part).parent.mkdir(parents=True, exist_ok=True)
        return normalized

    pg_url = _fallback_postgres_url()
    if pg_url:
        return pg_url

    db_dir = Path(os.getenv("SERVICE_DB_DIR", str(BACKEND_DIR / "service_dbs")))
    db_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(db_dir / 'smart_scheduler.db').as_posix()}"


def _ensure_engine():
    global _cached_url, _cached_engine, _cached_session_factory
    target_url = resolve_smart_scheduler_db_url()
    if _cached_engine is not None and _cached_url == target_url:
        return _cached_engine, _cached_session_factory

    if _cached_engine is not None:
        _cached_engine.dispose()

    is_sqlite = target_url.startswith("sqlite")
    connect_args = {"check_same_thread": False} if is_sqlite else {}
    eng = create_engine(target_url, connect_args=connect_args, pool_pre_ping=True)
    if is_sqlite:

        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    SmartSchedulerBase.metadata.create_all(bind=eng)
    if is_sqlite:
        with eng.begin() as conn:
            existing_cols = {
                row[1] for row in conn.execute(text("PRAGMA table_info(schedule_memos)")).fetchall()
            }
            for col_name, ddl in (
                ("place_name", "VARCHAR(200) NOT NULL DEFAULT ''"),
                ("place_phone", "VARCHAR(64) NOT NULL DEFAULT ''"),
                ("place_address", "VARCHAR(300) NOT NULL DEFAULT ''"),
                ("place_category", "VARCHAR(160) NOT NULL DEFAULT ''"),
                ("place_link", "VARCHAR(500) NOT NULL DEFAULT ''"),
            ):
                if col_name not in existing_cols:
                    conn.execute(text(f"ALTER TABLE schedule_memos ADD COLUMN {col_name} {ddl}"))
    _cached_url = target_url
    _cached_engine = eng
    _cached_session_factory = sessionmaker(autocommit=False, autoflush=False, bind=eng)
    return _cached_engine, _cached_session_factory


def get_smart_scheduler_session() -> Session:
    _, factory = _ensure_engine()
    return factory()


def reset_smart_scheduler_engine() -> None:
    global _cached_url, _cached_engine, _cached_session_factory
    if _cached_engine is not None:
        _cached_engine.dispose()
    _cached_url = None
    _cached_engine = None
    _cached_session_factory = None
