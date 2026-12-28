from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


def normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs (e.g. Neon/Render postgres://) to SQLAlchemy psycopg v3."""
    url = (database_url or "").strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def _build_engine(database_url: str):
    normalized_url = normalize_database_url(database_url)
    is_sqlite = normalized_url.startswith("sqlite")
    is_sqlite_memory = is_sqlite and (
        ":memory:" in normalized_url or normalized_url in ("sqlite://", "sqlite:///")
    )
    connect_args = (
        {"check_same_thread": False, "timeout": 30}
        if is_sqlite
        else {}
    )
    engine_kwargs: dict = {
        "connect_args": connect_args,
        "pool_pre_ping": not is_sqlite,
    }
    if is_sqlite and not is_sqlite_memory:
        engine_kwargs["poolclass"] = NullPool
    elif not is_sqlite:
        engine_kwargs["pool_size"] = 10
        engine_kwargs["max_overflow"] = 20
        engine_kwargs["pool_recycle"] = 300

    eng = create_engine(normalized_url, **engine_kwargs)
    if is_sqlite:
        @event.listens_for(eng, "connect")
        def set_sqlite_pragma(dbapi_connection, connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA busy_timeout=30000")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.close()
    return eng


settings = get_settings()
engine = _build_engine(settings.DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
