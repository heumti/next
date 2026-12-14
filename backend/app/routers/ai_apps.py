import logging
import traceback
from typing import Any
from fastapi import APIRouter, Body, Depends, HTTPException, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.ai_modules.base import ServiceContext
from app.ai_modules.registry import MODULES_BY_SLUG, SERVICE_HANDLERS
from app.core.config import get_settings
from app.core.openai_client import get_openai_client
from app.core.redact import redact
from app.core.security import get_current_user
from app.db.database import get_db
from app.models.service import AIService
from app.models.user import User

router = APIRouter(prefix="/api/ai-apps", tags=["AI Apps"])
logger = logging.getLogger(__name__)


@router.post("/{slug}/run")
async def run_ai_app(
    slug: str,
    payload: dict[str, Any] = Body(default_factory=dict),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    service = (
        db.query(AIService)
        .filter(AIService.slug == slug, AIService.is_active.is_(True))
        .first()
    )
    if service is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="해당 AI 서비스를 찾을 수 없습니다.",
        )

    handler = SERVICE_HANDLERS.get(slug)
    if handler is None:
        return {
            "slug": slug,
            "status": "placeholder",
            "message": "이 AI 서비스는 연결 슬롯만 준비된 상태입니다. 추후 독립 모듈이 연결됩니다.",
        }

    # 서비스별 입력 스키마 검증 (검증 실패는 해당 요청에만 422)
    module = MODULES_BY_SLUG.get(slug)
    request_data: Any = payload
    if module is not None and module.request_model is not None:
        try:
            request_data = module.request_model.model_validate(payload)
        except ValidationError as exc:
            # include_input=False: 틀린 입력값을 응답에 되돌려 싣지 않습니다.
            # 이미지(수 MB)나 글 원문이 그대로 되돌아가면 전송량이 커지고, 개인정보가 응답·브라우저 기록에 한 번 더 남기 때문.
            # 어느 칸이 왜 틀렸는지(loc, msg, type)는 그대로 알려 줍니다.
            raise HTTPException(
                status_code=422,
                detail=exc.errors(include_url=False, include_context=False, include_input=False),
            )

    ctx = ServiceContext(
        slug=slug,
        db=db,
        user=current_user,
        settings=get_settings(),
        openai=get_openai_client(),
    )

    try:
        result = await handler(request_data, ctx)
        return {"slug": slug, "status": "ok", "result": result}
    except HTTPException:
        raise
    except Exception as exc:
        # 서비스 내부 예외는 해당 서비스 요청에만 격리 (DB 변경 롤백)
        db.rollback()
        # 예외 내용은 서버 로그에만, 비밀 값을 가린 뒤 남깁니다.
        # 응답(브라우저)에 str(exc)를 넣지 않는 이유: 외부 API 오류 메시지에 키가 든 주소가 포함될 수 있기 때문.
        logger.error(
            "AI 서비스(%s) 실행 오류\n%s",
            slug,
            redact("".join(traceback.format_exception(exc)), ctx.settings),
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI 서비스({slug}) 실행 중 격리된 오류가 발생했습니다. 잠시 뒤 다시 시도해 주세요.",
        )
