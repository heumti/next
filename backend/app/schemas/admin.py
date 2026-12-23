from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.auth import EnglishProfileFields


class AdminUserCreateRequest(EnglishProfileFields):
    username: str = Field(..., min_length=2, max_length=50)
    name: str = Field(..., min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=4, max_length=128)
    role: Literal["USER", "ADMIN"] = "USER"


class AdminUserUpdateRequest(EnglishProfileFields):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    email: Optional[EmailStr] = None
    role: Optional[Literal["USER", "ADMIN"]] = None
    password: Optional[str] = Field(default=None, min_length=4, max_length=128)


class BlockedEmailCreateRequest(BaseModel):
    email_pattern: str = Field(..., min_length=2, max_length=255)
    match_type: Literal["EXACT", "DOMAIN"] = "EXACT"
    reason: Optional[str] = Field(default=None, max_length=255)


class BlockedEmailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email_pattern: str
    match_type: str
    reason: Optional[str] = None
    created_by: Optional[int] = None
    created_at: datetime


class AnnouncementCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    content: str = Field(..., min_length=1, max_length=5000)
    is_active: bool = True


class AnnouncementUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    content: Optional[str] = Field(default=None, min_length=1, max_length=5000)
    is_active: Optional[bool] = None


class AnnouncementResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    content: str
    is_active: bool
    created_by: Optional[int] = None
    created_at: datetime
    updated_at: datetime
