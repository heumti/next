import re
from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Gender = Literal["male", "female"]

# Latin letters (accents allowed), spaces, apostrophes, periods and hyphens: "Gil-dong Hong", "O'Neil", "José"
_NAME_EN_RE = re.compile(r"^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ .'\-]*$")


def normalize_name_en(value: Optional[str]) -> Optional[str]:
    """Blank -> None; otherwise collapse spaces and require an English (Latin-letter) name."""
    if value is None:
        return None
    cleaned = " ".join(str(value).split())
    if not cleaned:
        return None
    if len(cleaned) > 100 or not _NAME_EN_RE.match(cleaned):
        raise ValueError("영어 이름은 영문자, 공백, 하이픈(-), 아포스트로피(')만 사용할 수 있습니다.")
    return cleaned


class EnglishProfileFields(BaseModel):
    name_en: Optional[str] = Field(default=None, max_length=100)
    gender: Optional[Gender] = None

    @field_validator("name_en", mode="before")
    @classmethod
    def _check_name_en(cls, value):
        return normalize_name_en(value)


class RegisterRequest(EnglishProfileFields):
    username: str = Field(..., min_length=2, max_length=64)
    name: str = Field(..., min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=4, max_length=128)


class ProfileUpdateRequest(EnglishProfileFields):
    """Self-service update (설정 / 내 정보): name, email, password, English name and gender."""

    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    email: Optional[EmailStr] = None
    password: Optional[str] = Field(default=None, min_length=4, max_length=128)


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=1, max_length=128)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    name: str
    name_en: Optional[str] = None
    gender: Optional[str] = None
    email: str
    role: str
    created_at: datetime
    last_login_at: Optional[datetime] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
