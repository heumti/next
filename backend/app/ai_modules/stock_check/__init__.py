"""주식 판단 훈련 서비스 패키지. 팀원용 설명: README.md

이 패키지는 app.core / app.db / app.models / app.ai_modules.base 와 자기 패키지만 참조합니다 (다른 서비스 import 금지).
"""

from . import models  # noqa: F401 - 전용 테이블을 Base에 등록해 create_all이 만들도록 함
from .handler import run
from .schema import StockCheckRequest

try:
    from app.ai_modules.base import ServiceModule
except ImportError:  # 팀 포털에는 ServiceModule이 없음: 등록은 team_entry.run_team으로 함
    ServiceModule = None

MODULE = (
    ServiceModule(
        slot=3,  # 포털의 세 번째 자리(app-03)를 이 서비스로 바꿈
        slug="stock-check",
        name="주식 판단 훈련",
        description="과거 공시 사례로 투자 판단을 연습하고, 받은 주식 정보를 DART·주가와 대조합니다",
        icon_key="BarChart",
        badge_color="rose",
        handler=run,
        request_model=StockCheckRequest,
    )
    if ServiceModule is not None
    else None
)
