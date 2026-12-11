"""서비스용 포털 이용 기록 요약 (읽기 전용).

왜 코어에 두나: 서비스는 포털 코어 DB(app.db)에 직접 접근할 수 없다(restriction.md §1·§2.2).
그런데 "오늘 다른 서비스를 써 봤는지"처럼 포털 이용 기록이 필요한 서비스가 있어서, 코어가 대신 읽어
**값만** 건네준다. 서비스는 DB 세션·ORM 객체를 받지 않으므로 코어 표를 바꾸거나 다른 사용자 기록을 볼 수 없다.

- 읽기만 한다 (쓰기·수정 없음). 세션은 여기서 열고 바로 닫는다.
- 요청한 사용자 한 명의 기록만, 켜져 있는(is_active) 서비스만 돌려준다.
- 이용 시간은 '그 기간 안에 시작된 이용(세션)'의 시간을 더한다. 자정을 넘긴 이용은 시작한 날로 친다.
"""

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

from app.db.database import SessionLocal
from app.models.service import AIService
from app.models.usage import ServiceUsageLog


@dataclass(frozen=True)
class ServiceUsage:
    slug: str
    name: str
    route_path: str
    first_used_at: Optional[datetime]  # 이 사용자가 이 서비스를 처음 연 시각 (UTC). 한 번도 안 열었으면 None
    seconds_in_range: int  # [start, end) 안에 시작된 이용의 시간 합 (초)
    opened_in_range: bool  # [start, end) 안에 한 번이라도 열었는지


def _utc(dt: datetime) -> datetime:
    # SQLite는 시간대를 저장하지 않아 읽으면 시간대가 빠져 있다 → 시간대가 없으면 UTC로 본다(tracker.ensure_utc와 같은 규칙).
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def get_user_service_usage(user_id: int, start: datetime, end: datetime) -> list[ServiceUsage]:
    """user_id의 서비스별 이용 요약. 서비스는 포털 진열 순서(default_order)대로 온다."""
    start, end = _utc(start), _utc(end)
    if start >= end:
        raise ValueError("start는 end보다 앞이어야 합니다.")

    db = SessionLocal()
    try:
        services = (
            db.query(AIService.id, AIService.slug, AIService.name, AIService.route_path)
            .filter(AIService.is_active.is_(True))
            .order_by(AIService.default_order, AIService.id)
            .all()
        )
        logs = (
            db.query(ServiceUsageLog.service_id, ServiceUsageLog.clicked_at, ServiceUsageLog.duration_seconds)
            .filter(ServiceUsageLog.user_id == user_id)
            .all()
        )
    finally:
        db.close()

    first: dict[int, datetime] = {}
    seconds: dict[int, int] = {}
    opened: set[int] = set()
    for service_id, clicked_at, duration in logs:
        at = _utc(clicked_at)
        if service_id not in first or at < first[service_id]:
            first[service_id] = at
        if start <= at < end:
            opened.add(service_id)
            seconds[service_id] = seconds.get(service_id, 0) + int(duration or 0)

    return [
        ServiceUsage(
            slug=slug,
            name=name,
            route_path=route_path,
            first_used_at=first.get(sid),
            seconds_in_range=seconds.get(sid, 0),
            opened_in_range=sid in opened,
        )
        for sid, slug, name, route_path in services
    ]
