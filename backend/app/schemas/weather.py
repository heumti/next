from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class TodayWeatherResponse(BaseModel):
    city: str
    resolved_location: str
    condition: str
    icon_key: str = "partly_cloudy"
    temperature_c: Optional[float] = None
    feels_like_c: Optional[float] = None
    temp_min_c: Optional[float] = None
    temp_max_c: Optional[float] = None
    humidity_pct: Optional[int] = None
    wind_speed_kmh: Optional[float] = None
    precipitation_prob_pct: Optional[int] = None
    advice: str = ""
    summary: str = ""
    source: str = "Open-Meteo"
    # "browser" | "manual" | "ip" | "default_fallback"
    location_source: str = "default_fallback"
    cached: bool = False
    hour_slot: Optional[str] = None
    fetched_at: datetime
    error: Optional[str] = None
