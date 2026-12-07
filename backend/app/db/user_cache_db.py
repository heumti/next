import json
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

BACKEND_DIR = Path(__file__).resolve().parents[2]
KST = timezone(timedelta(hours=9))


def current_kst_now() -> datetime:
    """Return current timezone-aware KST datetime (separated for easy test monkeypatching)."""
    return datetime.now(KST)


def get_current_hour_slot(now: Optional[datetime] = None) -> str:
    """Return KST hourly bucket string, e.g. '2026-12-07 09'."""
    dt = (now or current_kst_now()).astimezone(KST)
    return dt.strftime("%Y-%m-%d %H")


def get_user_cache_db_dir() -> Path:
    raw = os.getenv("USER_CACHE_DB_DIR", "").strip()
    db_dir = Path(raw) if raw else (BACKEND_DIR / "user_cache_dbs")
    db_dir.mkdir(parents=True, exist_ok=True)
    return db_dir


def get_user_cache_db_path(user_id: int) -> Path:
    safe_uid = int(user_id)
    if safe_uid < 1:
        raise ValueError("user_id must be a positive integer")
    return get_user_cache_db_dir() / f"user_{safe_uid}.db"


def _ensure_schema(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS hourly_cache (
            cache_key TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            hour_slot TEXT NOT NULL,
            fetched_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
        )
        """
    )


def read_user_hourly_cache(
    user_id: int,
    cache_key: str,
    current_hour_slot: Optional[str] = None,
) -> tuple[Optional[dict[str, Any]], bool, Optional[str]]:
    """Read cached payload from the user's dedicated SQLite DB (`user_{user_id}.db`).

    Returns:
        (payload_dict_or_none, is_same_hour_slot, stored_hour_slot)
    """
    db_path = get_user_cache_db_path(user_id)
    if not db_path.exists():
        return None, False, None

    target_slot = current_hour_slot or get_current_hour_slot()
    with closing(sqlite3.connect(db_path)) as conn:
        _ensure_schema(conn)
        row = conn.execute(
            "SELECT hour_slot, payload_json FROM hourly_cache WHERE cache_key = ?",
            (cache_key,),
        ).fetchone()
        if row is None:
            return None, False, None

        stored_slot, payload_json = row
        try:
            payload = json.loads(payload_json)
        except Exception:
            return None, False, None

        return payload, (stored_slot == target_slot), stored_slot


def write_user_hourly_cache(
    user_id: int,
    cache_key: str,
    category: str,
    hour_slot: str,
    fetched_at: str,
    payload: dict[str, Any],
) -> Path:
    """Persist fetched payload + hour slot into the user's dedicated SQLite DB."""
    db_path = get_user_cache_db_path(user_id)
    serialized = json.dumps(payload, ensure_ascii=False, default=str)
    with closing(sqlite3.connect(db_path)) as conn:
        _ensure_schema(conn)
        conn.execute(
            """
            INSERT INTO hourly_cache (cache_key, category, hour_slot, fetched_at, payload_json)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(cache_key) DO UPDATE SET
                category = excluded.category,
                hour_slot = excluded.hour_slot,
                fetched_at = excluded.fetched_at,
                payload_json = excluded.payload_json
            """,
            (cache_key, category, hour_slot, fetched_at, serialized),
        )
        conn.commit()
    return db_path


def delete_user_cache_db(user_id: int) -> None:
    """Remove a user's dedicated local cache DB file (best-effort)."""
    try:
        db_path = get_user_cache_db_path(user_id)
        for suffix in ("", "-journal", "-wal", "-shm"):
            target = Path(f"{db_path}{suffix}")
            if target.exists():
                target.unlink(missing_ok=True)
    except Exception:
        pass


def clear_all_user_cache_dbs() -> None:
    """Delete all per-user cache DB files inside the active USER_CACHE_DB_DIR (used by tests)."""
    db_dir = get_user_cache_db_dir()
    for p in db_dir.glob("user_*.db*"):
        try:
            p.unlink(missing_ok=True)
        except Exception:
            pass
