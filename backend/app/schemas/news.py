from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class RelatedNewsLink(BaseModel):
    title: str
    source: Optional[str] = None
    link: Optional[str] = None


class NewsItem(BaseModel):
    id: str
    title: str
    summary: str
    link: str
    source: Optional[str] = None
    published_at: Optional[str] = None
    related_links: list[RelatedNewsLink] = Field(default_factory=list)


class TodayNewsResponse(BaseModel):
    feed_title: str
    feed_url: str
    fetched_at: datetime
    items: list[NewsItem] = Field(default_factory=list)
    cached: bool = False
    hour_slot: Optional[str] = None
    error: Optional[str] = None
