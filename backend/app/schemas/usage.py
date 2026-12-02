from datetime import datetime
from typing import Optional
from pydantic import BaseModel


class UsageStartRequest(BaseModel):
    service_id: Optional[int] = None
    slug: Optional[str] = None


class UsageStartResponse(BaseModel):
    session_id: int
    service_id: int
    slug: str
    clicked_at: datetime


class UsageSessionActionRequest(BaseModel):
    session_id: int


class UsageSessionResponse(BaseModel):
    session_id: int
    service_id: int
    duration_seconds: int
    status: str
    last_active_at: datetime
