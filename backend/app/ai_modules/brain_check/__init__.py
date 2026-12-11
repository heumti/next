"""역량 게임 연습장 서비스 패키지. 설계: docs/services/brain-check.md

이 패키지는 app.core / app.db / app.ai_modules.base 만 참조합니다 (다른 서비스 import 금지).
"""

from app.ai_modules.base import ServiceModule

from .handler import run
from .schema import BrainCheckRequest

MODULE = ServiceModule(
    slot=1,
    slug="brain-check",
    name="역량 게임 연습장",
    description="작업기억·규칙 추론 게임으로 역량을 연습하고 AI 해설을 받아요",
    icon_key="Brain",
    badge_color="indigo",
    handler=run,
    request_model=BrainCheckRequest,
)
