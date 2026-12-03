"""stock-check 전용 테이블. 이름은 하네스 규칙대로 app_stock_check_ 접두사를 씁니다.

코어 테이블(users 등)은 읽기만 하고 고치지 않습니다. users.id는 외래키로 "누가 조회했는지"만 연결합니다.
"""

from datetime import datetime, timezone

from datetime import date

from sqlalchemy import Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


def _now() -> datetime:
    return datetime.now(timezone.utc)


class StockCheckCorp(Base):
    """DART 상장사 목록 캐시. 매 요청마다 전체 목록(수 MB)을 받지 않으려고 저장해 둡니다."""

    __tablename__ = "app_stock_check_corp"

    corp_code: Mapped[str] = mapped_column(String(8), primary_key=True)
    stock_code: Mapped[str] = mapped_column(String(6), index=True)
    corp_name: Mapped[str] = mapped_column(String(100), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class StockCheckPrice(Base):
    """일별 시세 저장 (금융위 API). 지난 날짜의 시세는 바뀌지 않으므로 한 번 받으면 다시 받지 않습니다."""

    __tablename__ = "app_stock_check_price"

    # (종목코드, 날짜) 두 칸을 합쳐 기본키로 씁니다: 같은 종목의 같은 날 시세가 두 번 저장되지 않게.
    stock_code: Mapped[str] = mapped_column(String(6), primary_key=True)
    bas_dt: Mapped[date] = mapped_column(Date, primary_key=True)
    open: Mapped[float] = mapped_column(Float)
    high: Mapped[float] = mapped_column(Float)
    low: Mapped[float] = mapped_column(Float)
    close: Mapped[float] = mapped_column(Float)
    volume: Mapped[float] = mapped_column(Float)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class StockCheckResult(Base):
    """체크 결과 저장. 같은 글을 다시 넣으면 AI를 다시 부르지 않고 이 결과를 돌려줍니다 (월 1만 원 이하 목표)."""

    __tablename__ = "app_stock_check_result"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    input_hash: Mapped[str] = mapped_column(String(64), index=True)  # 원문 대신 해시로 찾음
    result_json: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
