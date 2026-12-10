import os
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import Column, DateTime, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class PictureDiaryBase(DeclarativeBase):
    pass


class DiaryUserConfig(PictureDiaryBase):
    """Per-user local directory setting for encrypted Picture Diary storage."""

    __tablename__ = "picture_diary_user_configs"

    user_id = Column(Integer, primary_key=True, index=True)
    storage_dir = Column(Text, nullable=True, default="")
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class DiaryEntryIndex(PictureDiaryBase):
    """Lightweight index pointing to local YYYY/MM encrypted diary & unencrypted embedding files."""

    __tablename__ = "picture_diary_entries"

    id = Column(String(64), primary_key=True)
    user_id = Column(Integer, nullable=False, index=True)
    entry_date = Column(String(16), nullable=False, index=True)  # YYYY-MM-DD
    year = Column(String(4), nullable=False, index=True)
    month = Column(String(2), nullable=False, index=True)
    weather = Column(String(120), nullable=False, default="")
    encrypted_file_path = Column(Text, nullable=False)
    embedding_file_path = Column(Text, nullable=False)
    embedding_provider = Column(String(32), nullable=False, default="openai")
    embedding_model = Column(String(160), nullable=False, default="text-embedding-3-small")
    image_model = Column(String(160), nullable=False, default="")
    paragraph_count = Column(Integer, nullable=False, default=1)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


_ENGINE = None
_SESSION_LOCAL = None
_ACTIVE_URL = None


def _resolve_db_url() -> str:
    env_url = os.getenv("PICTURE_DIARY_DATABASE_URL", "").strip()
    if env_url:
        return env_url
    svc_dir = os.getenv("SERVICE_DB_DIR", "").strip()
    if svc_dir:
        base_dir = Path(svc_dir).resolve()
        base_dir.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{(base_dir / 'picture_diary.db').as_posix()}"
    db_path = Path(__file__).resolve().parents[3] / "picture_diary.db"
    return f"sqlite:///{db_path.as_posix()}"


def reset_picture_diary_engine() -> None:
    global _ENGINE, _SESSION_LOCAL, _ACTIVE_URL
    if _ENGINE is not None:
        _ENGINE.dispose()
    _ENGINE = None
    _SESSION_LOCAL = None
    _ACTIVE_URL = None


def get_picture_diary_session() -> Session:
    global _ENGINE, _SESSION_LOCAL, _ACTIVE_URL
    url = _resolve_db_url()
    if _ENGINE is None or _ACTIVE_URL != url:
        if _ENGINE is not None:
            _ENGINE.dispose()
        connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
        _ENGINE = create_engine(url, connect_args=connect_args)
        PictureDiaryBase.metadata.create_all(bind=_ENGINE)
        _SESSION_LOCAL = sessionmaker(autocommit=False, autoflush=False, bind=_ENGINE)
        _ACTIVE_URL = url
    return _SESSION_LOCAL()
