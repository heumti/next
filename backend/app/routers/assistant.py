import asyncio
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.core.openai_client import use_active_ai_config
from app.core.security import get_current_user
from app.core.service_model_specs import build_active_ai_config
from app.db.database import get_db
from app.db.seed import format_service_display_name
from app.db.user_cache_db import (
    append_assistant_chat_messages,
    clear_assistant_chat_history,
    read_assistant_chat_history,
)
from app.models.service import AIService
from app.models.user import User
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantGreetingResponse,
    AssistantHistoryResponse,
    ChatHistoryItem,
)
from app.services.assistant import (
    DEFAULT_QUICK_REPLIES,
    generate_secretary_chat_reply,
    generate_secretary_greeting,
)
from app.services.news_rss import fetch_today_news
from app.services.weather import extract_client_ip, fetch_today_weather

router = APIRouter(prefix="/api/assistant", tags=["Assistant"])


def _load_active_ai_config(db: Session, user_id: int):
    return build_active_ai_config(db, user_id, service_key="assistant")


@router.get("/history", response_model=AssistantHistoryResponse)
async def get_assistant_history(
    current_user: User = Depends(get_current_user),
):
    stored = read_assistant_chat_history(current_user.id)
    return AssistantHistoryResponse(
        messages=stored["messages"],
        total_bytes=stored["total_bytes"],
        max_messages=stored["max_messages"],
        max_bytes=stored["max_bytes"],
        quick_replies=list(DEFAULT_QUICK_REPLIES),
    )


@router.delete("/history")
async def delete_assistant_history(
    current_user: User = Depends(get_current_user),
):
    clear_assistant_chat_history(current_user.id)
    return {"cleared": True}


@router.get("/greeting", response_model=AssistantGreetingResponse)
async def get_assistant_greeting(
    request: Request,
    city: Optional[str] = Query(default=None, max_length=60),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    client_ip = extract_client_ip(
        x_forwarded_for=request.headers.get("x-forwarded-for"),
        x_real_ip=request.headers.get("x-real-ip"),
        remote_host=request.client.host if request.client else None,
    )
    # Fetch weather and news in parallel (each reuses per-user hourly SQLite DB cache)
    weather, news = await asyncio.gather(
        fetch_today_weather(
            city=city,
            client_ip=client_ip,
            force_refresh=False,
            user_id=current_user.id,
        ),
        fetch_today_news(
            force_refresh=False,
            user_id=current_user.id,
        ),
    )

    active_cfg = _load_active_ai_config(db, current_user.id)
    with use_active_ai_config(active_cfg):
        result = await generate_secretary_greeting(
            user_id=current_user.id,
            user_name=current_user.name,
            weather=weather,
            news=news,
        )

    append_assistant_chat_messages(
        current_user.id,
        [{"role": "assistant", "content": result.greeting, "is_greeting": True}],
    )
    return result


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
        city=payload.city,
        client_ip=client_ip,
        force_refresh=False,
        user_id=current_user.id,
    )
    news = await fetch_today_news(
        force_refresh=False,
        user_id=current_user.id,
    )
    active_services = (
        db.query(AIService.slug, AIService.name)
        .filter(AIService.is_active.is_(True))
        .order_by(AIService.default_order.asc())
        .all()
    )
    service_names = [format_service_display_name(row[0], row[1]) for row in active_services]

    effective_history = list(payload.history)
    if not effective_history:
        stored = read_assistant_chat_history(current_user.id)
        effective_history = [
            ChatHistoryItem(role=m["role"], content=m["content"][:3000])
            for m in stored["messages"][-12:]
        ]

    active_cfg = _load_active_ai_config(db, current_user.id)
    with use_active_ai_config(active_cfg):
        reply_resp = await generate_secretary_chat_reply(
            user_name=current_user.name,
            message=payload.message,
            history=effective_history,
            weather=weather,
            news=news,
            service_names=service_names,
        )

    saved = append_assistant_chat_messages(
        current_user.id,
        [
            {"role": "user", "content": payload.message.strip(), "is_greeting": False},
            {"role": "assistant", "content": reply_resp.reply, "is_greeting": False},
        ],
    )
    reply_resp.pruned_count = saved["pruned_count"]
    reply_resp.total_bytes = saved["total_bytes"]
    reply_resp.max_messages = saved["max_messages"]
    reply_resp.max_bytes = saved["max_bytes"]
    return reply_resp
