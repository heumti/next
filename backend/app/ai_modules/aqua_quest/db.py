from datetime import datetime, timezone
import os
from pathlib import Path
from typing import Optional

from sqlalchemy import DateTime, Float, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from app.core.config import BACKEND_DIR


class AquaQuestBase(DeclarativeBase):
    pass


class AquaStageRun(AquaQuestBase):
    __tablename__ = "aqua_stage_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    stage_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    stage_title: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    difficulty: Mapped[str] = mapped_column(String(24), nullable=False, default="easy")
    source: Mapped[str] = mapped_column(String(24), nullable=False, default="preset")
    outcome: Mapped[str] = mapped_column(String(32), nullable=False, default="clear")
    death_reason: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    elapsed_seconds: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    steps_taken: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_dry_steps: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    treasures_collected: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    treasures_total: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ai_provider: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    ai_model: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class AquaGeneratedStage(AquaQuestBase):
    __tablename__ = "aqua_generated_stages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    stage_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    title: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    difficulty: Mapped[str] = mapped_column(String(24), nullable=False, default="easy")
    trigger_outcome: Mapped[str] = mapped_column(String(32), nullable=False, default="clear")
    ai_note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    stage_json: Mapped[str] = mapped_column(Text, nullable=False)
    ai_provider: Mapped[str] = mapped_column(String(32), nullable=False, default="openai")
    ai_model: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


_engine = None
_SessionLocal = None
_current_db_url: Optional[str] = None


def _fallback_postgres_url() -> str:
    from app.core.config import get_settings
    from app.db.database import normalize_database_url

    core_url = os.getenv("DATABASE_URL", "").strip() or (get_settings().DATABASE_URL or "").strip()
    normalized = normalize_database_url(core_url)
    if normalized.startswith("postgresql"):
        return normalized
    return ""


def resolve_aqua_quest_db_url() -> str:
    from app.db.database import normalize_database_url

    explicit = os.getenv("AQUA_QUEST_DATABASE_URL", "").strip()
    if explicit:
        return normalize_database_url(explicit)

    pg_url = _fallback_postgres_url()
    if pg_url:
        return pg_url

    service_dir = os.getenv("SERVICE_DB_DIR", "").strip()
    db_dir = Path(service_dir) if service_dir else (BACKEND_DIR / "service_dbs")
    db_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(db_dir / 'aqua_quest.db').as_posix()}"


def _ensure_engine():
    global _engine, _SessionLocal, _current_db_url
    target_url = resolve_aqua_quest_db_url()
    if _engine is not None and _current_db_url == target_url:
        return

    if _engine is not None:
        _engine.dispose()

    connect_args = {"check_same_thread": False} if target_url.startswith("sqlite") else {}
    _engine = create_engine(target_url, connect_args=connect_args, future=True, pool_pre_ping=True)
    _SessionLocal = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=_engine,
        future=True,
    )
    AquaQuestBase.metadata.create_all(bind=_engine)
    _current_db_url = target_url


def get_aqua_quest_session() -> Session:
    _ensure_engine()
    return _SessionLocal()


def reset_aqua_quest_engine() -> None:
    global _engine, _SessionLocal, _current_db_url
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _SessionLocal = None
    _current_db_url = None
