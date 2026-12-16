"""Isolated SQLite database for SSH Terminal (app-19) profiles. Passwords are NEVER persisted."""
import os
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import Boolean, Column, DateTime, Integer, String, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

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


def _get_service_db_dir() -> Path:
    env_dir = (os.getenv("SERVICE_DB_DIR") or "").strip()
    base = Path(env_dir) if env_dir else (BACKEND_DIR / "service_dbs")
    base.mkdir(parents=True, exist_ok=True)
    return base


def _get_db_path() -> Path:
    return _get_service_db_dir() / "ssh_terminal.db"


def get_ssh_session():
    global _ENGINE, _SESSION_LOCAL
    if _ENGINE is None:
        db_path = _get_db_path()
        _ENGINE = create_engine(
            f"sqlite:///{db_path.as_posix()}",
            connect_args={"check_same_thread": False},
        )
        Base.metadata.create_all(bind=_ENGINE)
        _SESSION_LOCAL = sessionmaker(autocommit=False, autoflush=False, bind=_ENGINE)
    return _SESSION_LOCAL()
