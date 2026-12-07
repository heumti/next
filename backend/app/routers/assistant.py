from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.openai_client import ActiveAIConfig, use_active_ai_config
from app.core.security import get_current_user
from app.db.database import get_db
from app.models.ai_setting import UserAISetting
from app.models.service import AIService
from app.models.user import User
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantGreetingResponse,
)
from app.services.assistant import (
    generate_secretary_chat_reply,
    generate_secretary_greeting,
)
from app.services.news_rss import fetch_today_news
from app.services.weather import extract_client_ip, fetch_today_weather

router = APIRouter(prefix="/api/assistant", tags=["Assistant"])


def _load_active_ai_config(db: Session, user_id: int) -> ActiveAIConfig | None:
    setting = (
        db.query(UserAISetting)
        .filter(UserAISetting.user_id == user_id)
        .first()
    )
    if setting is None:
        return None
    return ActiveAIConfig(
        provider=setting.provider,
        model=setting.model,
        custom_base_url=setting.custom_base_url,
        temperature=setting.temperature,
    )


@router.get("/greeting", response_model=AssistantGreetingResponse)
async def get_assistant_greeting(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    client_ip = extract_client_ip(
        x_forwarded_for=request.headers.get("x-forwarded-for"),
        x_real_ip=request.headers.get("x-real-ip"),
        remote_host=request.client.host if request.client else None,
    )
    # Reuse user's per-user hourly SQLite DB cache for both weather and news
    weather = await fetch_today_weather(
        city=None,
        client_ip=client_ip,
        force_refresh=False,
        user_id=current_user.id,
    )
    news = await fetch_today_news(
        force_refresh=False,
        user_id=current_user.id,
    )

    active_cfg = _load_active_ai_config(db, current_user.id)
    with use_active_ai_config(active_cfg):
        return await generate_secretary_greeting(
            user_id=current_user.id,
            user_name=current_user.name,
            weather=weather,
            news=news,
        )


@router.post("/chat", response_model=AssistantChatResponse)
async def chat_with_assistant(
    payload: AssistantChatRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    client_ip = extract_client_ip(
        x_forwarded_for=request.headers.get("x-forwarded-for"),
        x_real_ip=request.headers.get("x-real-ip"),
        remote_host=request.client.host if request.client else None,
    )
    weather = await fetch_today_weather(
        city=None,
        client_ip=client_ip,
        force_refresh=False,
        user_id=current_user.id,
    )
    news = await fetch_today_news(
        force_refresh=False,
        user_id=current_user.id,
    )
    active_services = (
        db.query(AIService.name)
        .filter(AIService.is_active.is_(True))
        .order_by(AIService.default_order.asc())
        .all()
    )
    service_names = [row[0] for row in active_services]

    active_cfg = _load_active_ai_config(db, current_user.id)
    with use_active_ai_config(active_cfg):
        return await generate_secretary_chat_reply(
            user_name=current_user.name,
            message=payload.message,
            history=payload.history,
            weather=weather,
            news=news,
            service_names=service_names,
        )
