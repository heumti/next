"""주식 정보 30초 체크 서비스 패키지. 설계: docs/services/stock-check.md

이 패키지는 app.core / app.db / app.ai_modules.base 만 참조합니다 (다른 서비스 import 금지).
"""

from app.ai_modules.base import ServiceModule

from . import models  # noqa: F401 - 전용 테이블을 Base에 등록해 create_all이 만들도록 함
from .handler import run
from .schema import StockCheckRequest

MODULE = ServiceModule(
    slot=3,  # 2026-12-03: 슬롯 1 → 3으로 옮김 (app-01은 자리 표시로 원복)
    slug="stock-check",
    name="주식 정보 30초 체크",
    description="리딩방·커뮤니티 주식 정보를 주장별로 DART·주가와 대조하고 판단을 훈련합니다",
    icon_key="BarChart",
    badge_color="rose",
    handler=run,
    request_model=StockCheckRequest,
)
