import asyncio
import json
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

BACKEND_DIR = Path(__file__).resolve().parents[2]
KST = timezone(timedelta(hours=9))
_USER_CACHE_LOCKS: dict[tuple[int, str], asyncio.Lock] = {}


def get_user_cache_lock(user_id: int, cache_key: str) -> asyncio.Lock:
    """Return an asyncio.Lock scoped to (user_id, cache_key) to prevent duplicate concurrent fetches."""
    key = (int(user_id), cache_key)
    lock = _USER_CACHE_LOCKS.get(key)
    if lock is None:
        lock = asyncio.Lock()
        _USER_CACHE_LOCKS[key] = lock
    return lock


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
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS login_state (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            previous_login_at TEXT,
            current_login_at TEXT NOT NULL,
            login_count INTEGER NOT NULL DEFAULT 1
        )
        """
    )


def record_user_login_event(
    user_id: int,
    previous_login_at: Optional[datetime],
    current_login_at: datetime,
) -> None:
    """Persist previous & current login timestamps into the user's dedicated local DB."""
    db_path = get_user_cache_db_path(user_id)
    prev_iso = previous_login_at.isoformat() if previous_login_at is not None else None
    cur_iso = current_login_at.isoformat()
    with closing(sqlite3.connect(db_path)) as conn:
        _ensure_schema(conn)
        row = conn.execute("SELECT login_count FROM login_state WHERE id = 1").fetchone()
        next_count = (int(row[0]) + 1) if row is not None else (1 if prev_iso is None else 2)
        conn.execute(
            """
            INSERT INTO login_state (id, previous_login_at, current_login_at, login_count)
            VALUES (1, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                previous_login_at = excluded.previous_login_at,
                current_login_at = excluded.current_login_at,
                login_count = excluded.login_count
            """,
            (prev_iso, cur_iso, next_count),
        )
        conn.commit()


def read_user_login_state(user_id: int) -> Optional[dict[str, Any]]:
    """Read stored login recency metadata from the user's dedicated local DB."""
    db_path = get_user_cache_db_path(user_id)
    if not db_path.exists():
        return None
    with closing(sqlite3.connect(db_path)) as conn:
        _ensure_schema(conn)
        row = conn.execute(
            "SELECT previous_login_at, current_login_at, login_count FROM login_state WHERE id = 1"
        ).fetchone()
        if row is None:
            return None
        return {
            "previous_login_at": row[0],
            "current_login_at": row[1],
            "login_count": int(row[2]),
        }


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
    _USER_CACHE_LOCKS.clear()
    db_dir = get_user_cache_db_dir()
    for p in db_dir.glob("user_*.db*"):
        try:
            p.unlink(missing_ok=True)
        except Exception:
            pass
