from typing import Literal, Optional
from pydantic import BaseModel, Field


class ChatHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=3000)


class AssistantGreetingResponse(BaseModel):
    greeting: str
    login_status: Literal["first_login", "long_absence", "returning"]
    days_since_last_login: Optional[int] = None
    weather_brief: str = ""
    news_highlights: list[str] = Field(default_factory=list)
    quick_replies: list[str] = Field(default_factory=list)
    provider: str = "openai"
    model: str = ""


class AssistantChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=20)


class AssistantChatResponse(BaseModel):
    reply: str
    provider: str = "openai"
    model: str = ""
