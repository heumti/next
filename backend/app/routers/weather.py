from typing import Optional

from fastapi import APIRouter, Depends, Query, Request

from app.core.security import get_current_user
from app.models.user import User
from app.schemas.weather import TodayWeatherResponse
from app.services.weather import extract_client_ip, fetch_today_weather

router = APIRouter(prefix="/api/weather", tags=["Weather"])


@router.get("/today", response_model=TodayWeatherResponse)
async def get_today_weather(
    request: Request,
    city: Optional[str] = Query(default=None, max_length=60),
    lat: Optional[float] = Query(default=None, ge=-90.0, le=90.0),
    lon: Optional[float] = Query(default=None, ge=-180.0, le=180.0),
    refresh: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
):
    client_ip = extract_client_ip(
        x_forwarded_for=request.headers.get("x-forwarded-for"),
        x_real_ip=request.headers.get("x-real-ip"),
        remote_host=request.client.host if request.client else None,
    )
    return await fetch_today_weather(
        city=city,
        lat=lat,
        lon=lon,
        client_ip=client_ip,
        force_refresh=refresh,
        user_id=current_user.id,
    )
