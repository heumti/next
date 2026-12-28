"""포털 이용 기록 읽기 (설계서 §13-11-5). '다른 AI 서비스 써 보기' 미션을 판정하는 데만 쓴다.

포털은 서비스를 열 때마다 (누가, 어느 서비스를, 언제 열어, 몇 초 썼는지)를 기록한다.
쉼표는 그 표를 직접 읽지 않고, 코어의 읽기 전용 함수 app.core.usage_summary.get_user_service_usage만 부른다.
팀 포털 규칙(restriction.md §1·§2.4)이 서비스의 코어 DB 접근을 금지하기 때문이다. 그래서 DB 세션도 받지 않는다.

읽기에 실패해도 쉼표가 멈추면 안 되므로 None을 돌려주고, 부르는 쪽은 포털 미션만 "확인할 수 없어요"로 둔다.
"""

import logging
import re
import threading
import time
from dataclasses import dataclass
from datetime import date, datetime, time as dt_time, timedelta
from typing import Optional

from app.core.usage_summary import get_user_service_usage

from .clock import KST

logger = logging.getLogger(__name__)

_CACHE_TTL_SECONDS = 30.0
_CACHE_LOCK = threading.Lock()
_CACHE: dict[tuple[int, date, str], tuple[float, list["PortalService"]]] = {}


def clear_cache() -> None:
    """Clear in-memory portal usage cache (mainly for tests)."""
    with _CACHE_LOCK:
        _CACHE.clear()

# 아직 서비스가 연결되지 않은 빈 자리("AI Service 03")는 '써 볼 서비스'로 권하지 않는다.
# 팀 포털은 실제 서비스도 주소가 app-0N이라 주소가 아니라 이름으로 구분한다.
_PLACEHOLDER_NAME = re.compile(r"^AI Service \d+$")
_TEST_ONLY_PREFIX = "fx-"  # 개발 포털의 코어 테스트 전용 서비스


@dataclass(frozen=True)
class PortalService:
    slug: str
    name: str
    route: str
    first_used_on: Optional[date]  # 처음 연 날(한국 날짜). 한 번도 안 열었으면 None
    today_sec: int  # 오늘(한국 날짜) 쓴 시간 합계(초)
    used_today: bool


def read_services(
    user_id: int,
    today: date,
    own_slug: str,
    *,
    use_cache: bool = False,
) -> Optional[list[PortalService]]:
    """쉼표를 뺀 포털 서비스 목록과 이 사용자의 오늘 이용 현황. 읽지 못하면 None.

    use_cache=True(예: 물 주기 등 이용 기록을 바꾸지 않는 작업)일 때만 짧은 TTL 캐시를 재사용한다.
    """
    cache_key = (user_id, today, own_slug)
    if use_cache:
        now_mono = time.monotonic()
        with _CACHE_LOCK:
            cached = _CACHE.get(cache_key)
            if cached and (now_mono - cached[0]) < _CACHE_TTL_SECONDS:
                return cached[1]

    # '오늘'은 한국 날짜 기준: 한국 자정부터 다음 자정까지를 코어에 기간으로 넘긴다.
    start = datetime.combine(today, dt_time.min, tzinfo=KST)
    try:
        items = get_user_service_usage(user_id, start, start + timedelta(days=1))
    except Exception as exc:  # noqa: BLE001 - 포털 기록을 못 읽어도 쉼표는 계속 동작해야 한다
        logger.warning("daily-pause: 포털 이용 기록을 읽지 못함 (%s)", type(exc).__name__)
        return None

    result = [
        PortalService(
            slug=u.slug,
            name=u.name,
            route=u.route_path or f"/apps/{u.slug}",
            first_used_on=u.first_used_at.astimezone(KST).date() if u.first_used_at else None,
            today_sec=u.seconds_in_range,
            used_today=u.opened_in_range,
        )
        for u in items
        if u.slug != own_slug and not u.slug.startswith(_TEST_ONLY_PREFIX) and not _PLACEHOLDER_NAME.match(u.name)
    ]
    with _CACHE_LOCK:
        _CACHE[cache_key] = (time.monotonic(), result)
    return result
