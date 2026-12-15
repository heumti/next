import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from sqlalchemy import Boolean, DateTime, Integer, String, Text, create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[3]


class FormeterBase(DeclarativeBase):
    """Dedicated DeclarativeBase for Formeter (app-18), isolated from core app.db."""


class FormeterRule(FormeterBase):
    __tablename__ = "formeter_rules"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    system_prompt: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # Legacy columns retained with safe defaults for existing local DB compatibility
    mode: Mapped[str] = mapped_column(String(24), default="ai_prompt", nullable=False)
    pattern: Mapped[str] = mapped_column(Text, default="", nullable=False)
    template: Mapped[str] = mapped_column(Text, default="", nullable=False)
    skip_empty_lines: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    unmatched_policy: Mapped[str] = mapped_column(String(16), default="keep", nullable=False)
    output_extension: Mapped[str] = mapped_column(String(16), default=".txt", nullable=False)
    before_example: Mapped[str] = mapped_column(Text, default="", nullable=False)
    after_example: Mapped[str] = mapped_column(Text, default="", nullable=False)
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


def resolve_formeter_db_url() -> str:
    explicit_url = os.getenv("FORMETER_DATABASE_URL", "").strip()
    if explicit_url:
        if explicit_url.startswith("sqlite:///"):
            file_part = explicit_url.replace("sqlite:///", "", 1)
            if file_part and file_part != ":memory:":
                Path(file_part).parent.mkdir(parents=True, exist_ok=True)
        return explicit_url

    db_dir = Path(os.getenv("SERVICE_DB_DIR", str(BACKEND_DIR / "service_dbs")))
    db_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(db_dir / 'formeter.db').as_posix()}"


def _ensure_engine():
    global _cached_url, _cached_engine, _cached_session_factory
    target_url = resolve_formeter_db_url()
    if _cached_engine is not None and _cached_url == target_url:
        return _cached_engine, _cached_session_factory

    if _cached_engine is not None:
        _cached_engine.dispose()

    connect_args = {"check_same_thread": False} if target_url.startswith("sqlite") else {}
    eng = create_engine(target_url, connect_args=connect_args)
    if target_url.startswith("sqlite"):

        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    FormeterBase.metadata.create_all(bind=eng)
    if target_url.startswith("sqlite"):
        with eng.begin() as conn:
            cols = {
                row[1] for row in conn.execute(text("PRAGMA table_info(formeter_rules)")).fetchall()
            }
            if "system_prompt" not in cols:
                conn.execute(
                    text("ALTER TABLE formeter_rules ADD COLUMN system_prompt TEXT NOT NULL DEFAULT ''")
                )

    _cached_url = target_url
    _cached_engine = eng
    _cached_session_factory = sessionmaker(autocommit=False, autoflush=False, bind=eng)
    return _cached_engine, _cached_session_factory


def get_formeter_session() -> Session:
    _, factory = _ensure_engine()
    return factory()


def reset_formeter_engine() -> None:
    global _cached_url, _cached_engine, _cached_session_factory
    if _cached_engine is not None:
        _cached_engine.dispose()
    _cached_url = None
    _cached_engine = None
    _cached_session_factory = None
