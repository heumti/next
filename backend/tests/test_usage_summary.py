"""app.core.usage_summary: 서비스에 건네주는 포털 이용 기록 요약(읽기 전용) 테스트."""

from datetime import datetime, timedelta, timezone

import pytest

from app.core.usage_summary import get_user_service_usage
from app.db.database import SessionLocal
from app.models.service import AIService
from app.models.usage import ServiceUsageLog

DAY = datetime(2026, 12, 10, tzinfo=timezone.utc)
NEXT_DAY = DAY + timedelta(days=1)


def _user(client, username: str) -> int:
    reg = client.post(
        "/api/auth/register",
        json={"username": username, "name": username, "email": f"{username}@example.com", "password": "Pass!1234"},
    )
    assert reg.status_code == 201, reg.text
    return _user_id(username)


def _user_id(username: str) -> int:
    from app.models.user import User

    with SessionLocal() as s:
        return s.query(User.id).filter(User.username == username).scalar()


def _services(n: int = 2) -> list[str]:
    with SessionLocal() as s:
        rows = s.query(AIService.slug).filter(AIService.is_active.is_(True)).order_by(AIService.id).all()
    assert len(rows) >= n
    return [r[0] for r in rows[:n]]


def _log(user_id: int, slug: str, at: datetime, seconds: int) -> None:
    """포털 tracker가 남기는 이용 기록을 직접 적는다 (SQLite에는 시간대 없는 UTC로 저장됨)."""
    with SessionLocal() as s:
        sid = s.query(AIService.id).filter(AIService.slug == slug).scalar()
        naive = at.astimezone(timezone.utc).replace(tzinfo=None)
        s.add(ServiceUsageLog(user_id=user_id, service_id=sid, clicked_at=naive, last_active_at=naive,
                              duration_seconds=seconds, status="ENDED"))
        s.commit()


def _by_slug(items):
    return {u.slug: u for u in items}


def test_sums_only_sessions_started_in_range_and_keeps_first_use(client):
    uid = _user(client, "usage_a")
    a, b = _services(2)
    _log(uid, a, DAY - timedelta(days=3), 500)  # 기간 밖: 처음 쓴 날로만 남는다
    _log(uid, a, DAY + timedelta(hours=1), 120)
    _log(uid, a, DAY + timedelta(hours=5), 60)
    _log(uid, a, NEXT_DAY, 999)  # end는 포함하지 않는다

    got = _by_slug(get_user_service_usage(uid, DAY, NEXT_DAY))
    assert got[a].seconds_in_range == 180 and got[a].opened_in_range is True
    assert got[a].first_used_at == DAY - timedelta(days=3)
    assert got[b].seconds_in_range == 0 and got[b].opened_in_range is False and got[b].first_used_at is None
    assert got[a].route_path and got[a].name


def test_other_users_records_are_not_mixed(client):
    me, other = _user(client, "usage_me"), _user(client, "usage_other")
    (a,) = _services(1)
    _log(other, a, DAY + timedelta(hours=2), 600)
    got = _by_slug(get_user_service_usage(me, DAY, NEXT_DAY))
    assert got[a].seconds_in_range == 0 and got[a].first_used_at is None


def test_inactive_services_are_left_out(client):
    uid = _user(client, "usage_inactive")
    a, b = _services(2)
    with SessionLocal() as s:
        s.query(AIService).filter(AIService.slug == b).update({"is_active": False})
        s.commit()
    slugs = [u.slug for u in get_user_service_usage(uid, DAY, NEXT_DAY)]
    assert a in slugs and b not in slugs


def test_empty_history_and_naive_times(client):
    uid = _user(client, "usage_empty")
    # 시간대 없는 값은 UTC로 본다
    items = get_user_service_usage(uid, DAY.replace(tzinfo=None), NEXT_DAY.replace(tzinfo=None))
    assert items and all(u.seconds_in_range == 0 and u.first_used_at is None for u in items)


def test_rejects_reversed_range():
    with pytest.raises(ValueError):
        get_user_service_usage(1, NEXT_DAY, DAY)


def test_returns_plain_values_not_db_objects(client):
    """서비스가 받은 값으로 코어 표를 바꿀 수 없어야 한다: ORM 객체가 아니라 고정된(frozen) 값만 돌려준다."""
    import dataclasses

    uid = _user(client, "usage_plain")
    item = get_user_service_usage(uid, DAY, NEXT_DAY)[0]
    assert dataclasses.is_dataclass(item)
    with pytest.raises(dataclasses.FrozenInstanceError):
        item.seconds_in_range = 1  # type: ignore[misc]
