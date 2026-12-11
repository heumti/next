"""역량 게임 연습장 서비스 패키지. 설계: docs/services/brain-check.md

이 패키지는 app.core / app.db / app.ai_modules.base 만 참조합니다 (다른 서비스 import 금지).
"""

from .handler import run
from .schema import BrainCheckRequest

try:
    from app.ai_modules.base import ServiceModule
except ImportError:  # 팀 포털에는 ServiceModule이 없음: 등록은 team_entry.run_team으로 함
    ServiceModule = None

MODULE = (
    ServiceModule(
        slot=1,  # 개발 포털의 첫 번째 자리(app-01)를 이 서비스로 바꿈. 팀 포털은 app-12 (team_entry.TEAM_SLUG)
        slug="brain-check",
        name="역량 게임 연습장",
        description="기억 짝 찾기·규칙 찾기·색 글자 집중·도형 회전·원판 옮기기·숫자 순서 기억 6가지 게임으로 작업기억·추론·주의력·공간지각·계획·기억폭을 연습하고 AI 해설을 받아요",
        icon_key="Brain",
        badge_color="indigo",
        handler=run,
        request_model=BrainCheckRequest,
    )
    if ServiceModule is not None
    else None
)
