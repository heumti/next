"""AI 서비스 모듈 공통 계약 (코어).

각 서비스 패키지(`app/ai_modules/{pkg}/__init__.py`)는 `MODULE = ServiceModule(...)` 하나를
노출하고, `registry.py`에 1줄로 등록합니다. 서비스 코드는 이 파일과 `app.core`, `app.db`만
단방향으로 참조할 수 있으며 다른 서비스 패키지는 import 할 수 없습니다.
"""

from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Optional, Type

from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.openai_client import OpenAIClientWrapper
from app.models.user import User


@dataclass(frozen=True)
class ServiceContext:
    """핸들러 실행 시 라우터가 주입하는 실행 컨텍스트."""

    slug: str
    db: Session
    user: User
    settings: Settings
    openai: OpenAIClientWrapper


# payload: request_model이 있으면 검증된 Pydantic 인스턴스, 없으면 dict
ServiceHandler = Callable[[Any, ServiceContext], Awaitable[Any]]


@dataclass(frozen=True)
class ServiceModule:
    """서비스 1개의 메타데이터 + 실행 진입점.

    slot: 1~8이면 같은 번호의 placeholder(app-0N)를 이 서비스로 전환합니다.
          9 이상이면 신규 행으로 추가됩니다.
    """

    slot: int
    slug: str
    name: str
    description: str
    icon_key: str
    badge_color: str
    handler: ServiceHandler
    request_model: Optional[Type[BaseModel]] = None
    is_active: bool = True

    @property
    def route_path(self) -> str:
        return f"/apps/{self.slug}"

    def catalog_entry(self) -> dict[str, Any]:
        return {
            "slug": self.slug,
            "name": self.name,
            "description": self.description,
            "icon_key": self.icon_key,
            "badge_color": self.badge_color,
            "route_path": self.route_path,
            "is_active": self.is_active,
            "default_order": self.slot,
        }
