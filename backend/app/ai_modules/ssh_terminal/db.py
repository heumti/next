"""Isolated SQLite database for SSH Terminal (app-19) profiles. Passwords are NEVER persisted."""
import os
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import Boolean, Column, DateTime, Integer, String, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import get_settings
from app.db.database import normalize_database_url

BACKEND_DIR = Path(__file__).resolve().parents[3]
Base = declarative_base()


class SshProfile(Base):
    __tablename__ = "ssh_terminal_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=False, index=True)
    name = Column(String(120), nullable=False)
    host = Column(String(255), nullable=False)
    port = Column(Integer, nullable=False, default=22)
    username = Column(String(120), nullable=False)
    logging_enabled = Column(Boolean, nullable=False, default=False)
    log_mode = Column(String(20), nullable=False, default="all")  # "all" | "filter"
    filter_pattern = Column(String(500), nullable=False, default="")
    created_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


_ENGINE = None
_SESSION_LOCAL = None
_CURRENT_DB_URL = None


def _get_service_db_dir() -> Path:
    env_dir = (os.getenv("SERVICE_DB_DIR") or "").strip()
    base = Path(env_dir) if env_dir else (BACKEND_DIR / "service_dbs")
    base.mkdir(parents=True, exist_ok=True)
    return base


def _get_db_path() -> Path:
    return _get_service_db_dir() / "ssh_terminal.db"


def _fallback_postgres_url() -> str:
    core_url = os.getenv("DATABASE_URL", "").strip() or (get_settings().DATABASE_URL or "").strip()
    normalized = normalize_database_url(core_url)
    if normalized.startswith("postgresql"):
        return normalized
    return ""


def resolve_ssh_db_url() -> str:
    explicit = os.getenv("SSH_TERMINAL_DATABASE_URL", "").strip()
    if explicit:
        return normalize_database_url(explicit)

    pg_url = _fallback_postgres_url()
    if pg_url:
        return pg_url

    return f"sqlite:///{_get_db_path().as_posix()}"


def get_ssh_session():
    global _ENGINE, _SESSION_LOCAL, _CURRENT_DB_URL
    target_url = resolve_ssh_db_url()
    if _ENGINE is None or _CURRENT_DB_URL != target_url:
        if _ENGINE is not None:
            _ENGINE.dispose()
        connect_args = {"check_same_thread": False} if target_url.startswith("sqlite") else {}
        _ENGINE = create_engine(target_url, connect_args=connect_args, pool_pre_ping=True)
        Base.metadata.create_all(bind=_ENGINE)
        _SESSION_LOCAL = sessionmaker(autocommit=False, autoflush=False, bind=_ENGINE)
        _CURRENT_DB_URL = target_url
    return _SESSION_LOCAL()
