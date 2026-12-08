"""기술 면접 모의 코치 서비스 패키지. 설계: docs/services/interview-coach.md

이 패키지는 app.core / app.db / app.ai_modules.base 만 참조합니다 (다른 서비스 import 금지).
"""

from app.ai_modules.base import ServiceModule

from .handler import run
from .schema import InterviewCoachRequest

MODULE = ServiceModule(
    slot=4,
    slug="interview-coach",
    name="기술 면접 모의 코치",
    description="직무별 기술 면접 질문에 답하면 채점표 기준으로 빠진 포인트와 꼬리질문을 돌려줍니다",
    icon_key="Bot",
    badge_color="emerald",
    handler=run,
    request_model=InterviewCoachRequest,
)
