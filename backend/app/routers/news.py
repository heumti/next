from fastapi import APIRouter, Depends, Query

from app.core.security import get_current_user
from app.models.user import User
from app.schemas.news import TodayNewsResponse
from app.services.news_rss import fetch_today_news

router = APIRouter(prefix="/api/news", tags=["News"])


@router.get("/today", response_model=TodayNewsResponse)
async def get_today_news(
    refresh: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
):
    return await fetch_today_news(
        force_refresh=refresh,
        user_id=current_user.id,
    )
