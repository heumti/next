from datetime import datetime, timezone
from sqlalchemy import DateTime, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = {"sqlite_autoincrement": True}

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    # English name used by the language study apps (영어/프랑스어/일본어/스페인어 공부)
    name_en: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # "male" | "female": learner voice gender and date-partner gender in the language study apps
    gender: Mapped[str | None] = mapped_column(String(10), nullable=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), default="USER", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    last_login_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    usage_logs = relationship(
        "ServiceUsageLog",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    service_stats = relationship(
        "UserServiceStat",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
