import threading
import time
from typing import Any
from fastapi import APIRouter, Body, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from app.ai_modules.registry import SERVICE_HANDLERS
from app.core.openai_client import use_active_ai_config
from app.core.security import get_current_user
from app.core.service_model_specs import build_active_ai_config
from app.db.database import get_db
from app.models.service import AIService
from app.models.user import User

router = APIRouter(prefix="/api/ai-apps", tags=["AI Apps"])

_ACTIVE_SLUGS_CACHE_TTL = 60.0
_ACTIVE_SLUGS_LOCK = threading.Lock()
_ACTIVE_SLUGS_TS: float = 0.0
_ACTIVE_SLUGS: set[str] = set()


def _is_service_active(db: Session, slug: str) -> bool:
    global _ACTIVE_SLUGS_TS, _ACTIVE_SLUGS
    bind = db.get_bind()
    use_cache = bind is not None and bind.dialect.name != "sqlite"
    if use_cache:
        now_mono = time.monotonic()
        with _ACTIVE_SLUGS_LOCK:
            if _ACTIVE_SLUGS and (now_mono - _ACTIVE_SLUGS_TS) < _ACTIVE_SLUGS_CACHE_TTL:
                return slug in _ACTIVE_SLUGS
        rows = db.query(AIService.slug).filter(AIService.is_active.is_(True)).all()
        slugs = {r[0] for r in rows}
        with _ACTIVE_SLUGS_LOCK:
            _ACTIVE_SLUGS = slugs
            _ACTIVE_SLUGS_TS = now_mono
        return slug in slugs

    return (
        db.query(AIService.id)
        .filter(AIService.slug == slug, AIService.is_active.is_(True))
        .first()
        is not None
    )


def _prepare_run_context(db: Session, slug: str, user_id: int):
    is_active = _is_service_active(db, slug)
    if not is_active:
        return False, None
    active_cfg = build_active_ai_config(db, user_id, service_key=slug)
    return True, active_cfg


@router.post("/{slug}/run")
async def run_ai_app(
    slug: str,
    payload: dict[str, Any] = Body(default_factory=dict),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_id = current_user.id
    user_name_en = current_user.name_en
    user_name = current_user.name
    user_username = current_user.username
    user_gender = current_user.gender or ""

    is_active, active_cfg = await run_in_threadpool(_prepare_run_context, db, slug, user_id)
    if not is_active:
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

    effective_payload = payload
    if slug == "app-10":
        effective_payload = dict(payload or {})
        if not str(effective_payload.get("reader_name") or "").strip():
            book_info = effective_payload.get("book") or {}
            lang_mode = str(book_info.get("language_mode") or "en").strip().lower()
            if lang_mode == "en":
                effective_payload["reader_name"] = user_name_en or user_name or user_username
            else:
                effective_payload["reader_name"] = user_name or user_username
    elif slug in ("app-11", "app-13", "app-14", "app-15"):
        effective_payload = dict(payload or {})
        # Language study apps address the learner by the English name given at sign-up
        if not str(effective_payload.get("learner_name") or "").strip():
            effective_payload["learner_name"] = user_name_en or user_name or user_username
        # Account gender (server-trusted): learner voice + opposite-gender date partner
        effective_payload["learner_profile_gender"] = user_gender

    # Release the core DB connection before awaiting slow service/AI handlers
    # to avoid holding pool connections (and triggering TimeoutError on nested reads).
    db.close()

    try:
        with use_active_ai_config(active_cfg):
            result = await handler(effective_payload, user_id)
        return {"slug": slug, "status": "ok", "result": result}
    except HTTPException:
        raise
    except Exception as exc:
        err_type = type(exc).__name__
        err_msg = str(exc).strip() or "상세 원인 메시지가 없습니다."
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI 서비스({slug}) 모델 호출 실패 [{err_type}]: {err_msg}",
        )
