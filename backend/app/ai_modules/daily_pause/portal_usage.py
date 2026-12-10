"""포털 이용 기록 읽기 (설계서 §13-11-5). '다른 AI 서비스 써 보기' 미션을 판정하는 데만 쓴다.

포털은 서비스를 열 때마다 service_usage_logs에 (누가, 어느 서비스를, 언제 열어, 몇 초 썼는지)를 남긴다.
쉼표는 이 표를 **읽기만** 한다: 다른 서비스 코드를 import하거나 고치지 않고도 "오늘 무엇을 써 봤는지"를 알 수 있어서다.
(하네스 §4: 서비스는 app.models.*를 읽기 용도로 쓸 수 있다.)

읽기에 실패해도 쉼표가 멈추면 안 되므로 None을 돌려주고, 부르는 쪽은 포털 미션만 "확인할 수 없어요"로 둔다.
"""

import logging
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any, Optional

from .clock import KST

logger = logging.getLogger(__name__)

# 슬롯 자리만 차지한 placeholder(app-)와 테스트 전용 서비스(fx-)는 '써 볼 서비스'로 권하지 않는다.
_RESERVED_PREFIXES = ("app-", "fx-")


@dataclass(frozen=True)
class PortalService:
    slug: str
    name: str
    route: str
    first_used_on: Optional[date]  # 처음 연 날(한국 날짜). 한 번도 안 열었으면 None
    today_sec: int  # 오늘 쓴 시간 합계(초)
    used_today: bool


def _kst_day(dt: datetime) -> date:
    # 포털은 UTC로 적지만 SQLite에서 읽으면 시간대가 빠져 있다 → 시간대가 없으면 UTC로 본다(포털 tracker와 같은 규칙).
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(KST).date()


def _query(db: Any, user_id: int, today: date, own_slug: str) -> list[PortalService]:
    from app.models.service import AIService
    from app.models.usage import ServiceUsageLog

    services = (
        db.query(AIService.id, AIService.slug, AIService.name, AIService.route_path, AIService.default_order)
        .filter(AIService.is_active.is_(True))
        .order_by(AIService.default_order, AIService.id)
        .all()
    )
    logs = (
        db.query(ServiceUsageLog.service_id, ServiceUsageLog.clicked_at, ServiceUsageLog.duration_seconds)
        .filter(ServiceUsageLog.user_id == user_id)
        .all()
    )
    first: dict[int, date] = {}
    today_sec: dict[int, int] = {}
    used_today: set[int] = set()
    for service_id, clicked_at, duration in logs:
        day = _kst_day(clicked_at)
        if service_id not in first or day < first[service_id]:
            first[service_id] = day
        if day == today:
            used_today.add(service_id)
            today_sec[service_id] = today_sec.get(service_id, 0) + int(duration or 0)

    return [
        PortalService(
            slug=slug,
            name=name,
            route=route or f"/apps/{slug}",
            first_used_on=first.get(sid),
            today_sec=today_sec.get(sid, 0),
            used_today=sid in used_today,
        )
        for sid, slug, name, route, _ in services
        if slug != own_slug and not slug.startswith(_RESERVED_PREFIXES)
    ]


def read_services(db: Any, user_id: int, today: date, own_slug: str) -> Optional[list[PortalService]]:
    """쉼표를 뺀 포털 서비스 목록과 이 사용자의 오늘 이용 현황. 읽지 못하면 None.

    db: 개발 포털은 라우터가 넘긴 포털 DB 세션(ctx.db). 팀 포털은 None을 넘기므로 여기서 잠깐 열고 바로 닫는다.
    """
    own_session = None
    try:
        if db is None:
            from app.db.database import SessionLocal

            db = own_session = SessionLocal()
        return _query(db, user_id, today, own_slug)
    except Exception as exc:  # noqa: BLE001 - 표가 없거나 포털 구조가 달라도 쉼표는 계속 동작해야 한다
        logger.warning("daily-pause: 포털 이용 기록을 읽지 못함 (%s)", type(exc).__name__)
        return None
    finally:
        if own_session is not None:
            own_session.close()
