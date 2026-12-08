from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class UserAISetting(Base):
    __tablename__ = "user_ai_settings"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    # Provider: openai | nvidia | custom
    provider: Mapped[str] = mapped_column(String(32), default="openai", nullable=False)
    model: Mapped[str] = mapped_column(String(160), nullable=False)
    custom_base_url: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    temperature: Mapped[float] = mapped_column(Float, default=0.7, nullable=False)
    # JSON map of per-service, per-role model overrides: {service_key: {slot_key: {provider, model, custom_base_url}}}
    service_models_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
