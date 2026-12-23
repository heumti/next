"""Unit tests covering legacy upgrade paths in app.db.seed and edge cases in app.db.user_cache_db."""
import sqlite3
from contextlib import closing
from datetime import datetime, timezone

import pytest

from app.core.config import get_settings
from app.core.security import hash_password
from app.db import seed, user_cache_db
from app.db.database import SessionLocal
from app.models.service import AIService
from app.models.user import User


def test_seed_upgrades_legacy_service_slots_and_repairs_admin():
    settings = get_settings()
    db = SessionLocal()
    try:
        # Downgrade admin fields to exercise repair branch
        admin = db.query(User).filter(User.username == settings.ADMIN_USERNAME).first()
        assert admin is not None
        admin.role = "USER"
        admin.email = "wrong@example.com"
        admin.name = "OldAdmin"
        admin.password_hash = hash_password("DifferentPass!1")
        db.add(admin)

        # Downgrade app-01..app-09 to legacy placeholder names/icons
        legacy_map = {
            "app-01": ("AI Service 01", "Layers"),
            "app-02": ("AI Service 02", "Bot"),
            "app-03": ("AI Service 03", "FileText"),
            "app-04": ("AI Service 04", "Code"),
            "app-05": ("AI Service 05", "Sparkles"),
            "app-06": ("AI Service 06", "Languages"),
            "app-07": ("AI Service 07", "Image"),
            "app-08": ("AI Service 08", "BarChart"),
            "app-09": ("AI Service 09", "Palette"),
        }
        for slug, (name, icon) in legacy_map.items():
            svc = db.query(AIService).filter(AIService.slug == slug).first()
            if svc is not None:
                svc.name = name
                svc.icon_key = icon
                db.add(svc)

        # Add prefix to a registered service to cover format_service_display_name branch
        svc_10 = db.query(AIService).filter(AIService.slug == "app-10").first()
        if svc_10 is not None:
            svc_10.name = "AI Service 10 · 독서 토론"
            db.add(svc_10)

        # Insert deprecated standalone story-tree slot
        db.add(
            AIService(
                slug="story-tree",
                name="Legacy Story Tree",
                description="old",
                icon_key="GitBranch",
                badge_color="#000000",
                route_path="/apps/story-tree",
                is_active=True,
            )
        )
        db.commit()

        # Re-run seed_initial_data -> repairs admin, upgrades legacy slots, deletes story-tree
        seed.seed_initial_data(db)

        admin_after = db.query(User).filter(User.username == settings.ADMIN_USERNAME).first()
        assert admin_after.role == "ADMIN"
        assert admin_after.email == settings.ADMIN_EMAIL.lower()
        assert admin_after.name == settings.ADMIN_NAME.strip()
        assert db.query(AIService).filter(AIService.slug == "story-tree").first() is None
        for slug in legacy_map:
            svc = db.query(AIService).filter(AIService.slug == slug).first()
            assert svc is not None and not svc.name.startswith("AI Service 0")
    finally:
        db.close()


def test_user_cache_db_edge_cases(monkeypatch):
    # Invalid env vars fall back to defaults
    monkeypatch.setenv("ASSISTANT_HISTORY_MAX_MESSAGES", "not_a_number")
    monkeypatch.setenv("ASSISTANT_HISTORY_MAX_BYTES", "not_a_number")
    lim_m, lim_b = user_cache_db.get_assistant_history_limits()
    assert lim_m == user_cache_db.DEFAULT_ASSISTANT_MAX_MESSAGES
    assert lim_b == user_cache_db.DEFAULT_ASSISTANT_MAX_BYTES

    # _extract_kst_date_str edge cases
    assert user_cache_db._extract_kst_date_str("") == ""
    assert user_cache_db._extract_kst_date_str("2026-12-21T10:00:00") == "2026-12-21"
    assert user_cache_db._extract_kst_date_str("2026-12-21 invalid") == "2026-12-21"

    # Invalid user_id
    with pytest.raises(ValueError):
        user_cache_db.get_user_cache_db_path(0)

    uid = 888777
    user_cache_db.delete_user_cache_db(uid)
    assert user_cache_db.read_user_login_state(uid) is None
    assert user_cache_db.read_assistant_chat_history(uid)["messages"] == []
    user_cache_db.clear_assistant_chat_history(uid)

    # Create DB with no login_state row -> read returns None
    user_cache_db.write_user_hourly_cache(
        uid, "weather:auto", "weather", "2026-12-21 12", datetime.now(timezone.utc).isoformat(), {"ok": True}
    )
    assert user_cache_db.read_user_login_state(uid) is None

    # Corrupt JSON in hourly_cache -> returns (None, False, None)
    db_path = user_cache_db.get_user_cache_db_path(uid)
    with closing(sqlite3.connect(db_path)) as conn:
        conn.execute("UPDATE hourly_cache SET payload_json = '{bad json' WHERE cache_key = 'weather:auto'")
        conn.commit()
    assert user_cache_db.read_user_hourly_cache(uid, "weather:auto", "2026-12-21 12") == (None, False, None)

    # append_assistant_chat_messages skips blank content
    res = user_cache_db.append_assistant_chat_messages(
        uid, [{"role": "user", "content": "   "}, {"role": "assistant", "content": "hello"}]
    )
    assert len(res["messages"]) == 1
    assert res["messages"][0]["content"] == "hello"

    user_cache_db.delete_user_cache_db(uid)
    assert not db_path.exists()
