"""서비스 레지스트리: slug <-> 서비스 모듈 매핑.

신규 서비스는 아래 SERVICE MODULES 블록에 import 1줄 + 목록 1항목만 추가합니다.
(`scripts/new_service.py`가 자동으로 추가합니다. 다른 서비스 줄은 수정하지 않습니다.)
"""

from app.ai_modules.base import ServiceHandler, ServiceModule

# --- SERVICE MODULE IMPORTS (서비스당 1줄) ---
from app.ai_modules.stock_check import MODULE as stock_check_module
from app.ai_modules.interview_coach import MODULE as interview_coach_module
from app.ai_modules.daily_pause import MODULE as daily_pause_module
from app.ai_modules.brain_check import MODULE as brain_check_module
# --- END SERVICE MODULE IMPORTS ---

SERVICE_MODULES: list[ServiceModule] = [
    # --- SERVICE MODULES (서비스당 1줄) ---
    stock_check_module,
    interview_coach_module,
    daily_pause_module,
    brain_check_module,
    # --- END SERVICE MODULES ---
]

MODULES_BY_SLUG: dict[str, ServiceModule] = {m.slug: m for m in SERVICE_MODULES}

# 라우터가 실행에 사용하는 핸들러 맵 (테스트에서 장애 주입용으로 덮어쓸 수 있음)
SERVICE_HANDLERS: dict[str, ServiceHandler] = {
    m.slug: m.handler for m in SERVICE_MODULES
}
