"""기술 면접 모의 코치 서비스 패키지. 설계: docs/services/interview-coach.md

이 패키지는 app.core / app.db / app.ai_modules.base 만 참조합니다 (다른 서비스 import 금지).
"""

from .handler import run
from .schema import InterviewCoachRequest

try:
    from app.ai_modules.base import ServiceModule
except ImportError:  # 팀 포털에는 ServiceModule이 없음: 등록은 team_entry.run_team으로 함
    ServiceModule = None

MODULE = (
    ServiceModule(
        slot=4,  # 포털의 네 번째 자리(app-04)를 이 서비스로 바꿈
        slug="interview-coach",
        name="기술 면접 모의 코치",
        description="직무별 기술 면접 질문에 답하면 채점표 기준으로 빠진 포인트와 꼬리질문을 돌려줍니다",
        icon_key="Bot",
        badge_color="emerald",
        handler=run,
        request_model=InterviewCoachRequest,
    )
    if ServiceModule is not None
    else None
)
