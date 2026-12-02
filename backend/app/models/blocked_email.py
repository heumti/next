from datetime import datetime, timezone
from sqlalchemy import DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class BlockedEmail(Base):
    __tablename__ = "blocked_emails"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    email_pattern: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )
    match_type: Mapped[str] = mapped_column(String(20), nullable=False)  # EXACT | DOMAIN
    reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
