import os
from pathlib import Path
from typing import Generator, Optional

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[3]


class PlanaBase(DeclarativeBase):
    """Dedicated DeclarativeBase for PLANA (app-16), isolated from core app.db."""


_cached_url: Optional[str] = None
_cached_engine = None
_cached_session_factory = None


def resolve_plana_db_url() -> str:
    explicit_url = os.getenv("PLANA_DATABASE_URL", "").strip()
    if explicit_url:
        if explicit_url.startswith("sqlite:///"):
            file_part = explicit_url.replace("sqlite:///", "", 1)
            if file_part and file_part != ":memory:":
                Path(file_part).parent.mkdir(parents=True, exist_ok=True)
        return explicit_url

    db_dir = Path(os.getenv("SERVICE_DB_DIR", str(BACKEND_DIR / "service_dbs")))
    db_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(db_dir / 'plana.db').as_posix()}"


def _ensure_engine():
    global _cached_url, _cached_engine, _cached_session_factory
    target_url = resolve_plana_db_url()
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

    # Import models so tables are registered on PlanaBase.metadata
    from app.ai_modules.plana import models as _plana_models  # noqa: F401

    PlanaBase.metadata.create_all(bind=eng)
    if target_url.startswith("sqlite"):
        with eng.begin() as conn:
            cols = {
                row[1] for row in conn.execute(text("PRAGMA table_info(projects)")).fetchall()
            }
            for col_name, ddl in (
                ("team", "TEXT DEFAULT ''"),
                ("user_id", "INTEGER"),
                ("category", "VARCHAR(50) DEFAULT ''"),
                ("department", "VARCHAR(50) DEFAULT ''"),
                ("created_at", "DATETIME"),
                ("org_info", "TEXT DEFAULT ''"),
            ):
                if col_name not in cols:
                    conn.execute(text(f"ALTER TABLE projects ADD COLUMN {col_name} {ddl}"))

    _cached_url = target_url
    _cached_engine = eng
    _cached_session_factory = sessionmaker(autocommit=False, autoflush=False, bind=eng)
    return _cached_engine, _cached_session_factory


def get_plana_db() -> Generator[Session, None, None]:
    _, factory = _ensure_engine()
    db = factory()
    try:
        yield db
    finally:
        db.close()


def reset_plana_engine() -> None:
    global _cached_url, _cached_engine, _cached_session_factory
    if _cached_engine is not None:
        _cached_engine.dispose()
    _cached_url = None
    _cached_engine = None
    _cached_session_factory = None
