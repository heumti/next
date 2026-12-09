"""오늘의 쉼표 서비스 패키지. 설계: docs/services/daily-pause.md

이 패키지는 app.core / app.db / app.ai_modules.base 만 참조합니다 (다른 서비스 import 금지).
"""

from .handler import run
from .schema import DailyPauseRequest

try:
    from app.ai_modules.base import ServiceModule
except ImportError:  # 팀 포털에는 ServiceModule이 없음: 등록은 team_entry.run_team으로 함
    ServiceModule = None

MODULE = (
    ServiceModule(
        slot=5,
        slug="daily-pause",
        name="오늘의 쉼표",
        description="별자리·사주 오늘의 운세와 가벼운 성향테스트로 잠깐 쉬어 가기",
        icon_key="Sparkles",
        badge_color="violet",
        handler=run,
        request_model=DailyPauseRequest,
    )
    if ServiceModule is not None
    else None
)
