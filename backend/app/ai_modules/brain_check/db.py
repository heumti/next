"""서비스 전용 DB (설계서 §5, 팀 restriction.md §2 Database-per-Service).

왜 포털의 Base·engine·get_db를 안 쓰나: 회원 정보 테이블과 섞이지 않게, 그리고 이 서비스 기록만 따로
지우거나 옮길 수 있게 여기서 따로 만듭니다. 로컬·테스트에서는 DB 파일 자체도 나뉩니다.

DB 위치 (먼저 있는 것을 씀)
1. 환경 변수 BRAIN_CHECK_DATABASE_URL
2. 포털 DATABASE_URL이 PostgreSQL이면 같은 서버 (배포 환경, 설계서 §19)
   - 배포 서버의 파일은 다시 배포할 때 사라질 수 있어, 파일 대신 포털과 같은 외부 DB에 저장합니다.
   - 표 이름이 모두 app_brain_check_로 시작해 다른 표와 섞이지 않습니다.
3. 환경 변수 SERVICE_DB_DIR / brain_check.db
4. 포털 DATABASE_URL이 sqlite 파일이면 그 옆 service_dbs/ 폴더
   - 포털 DB가 app.db(운영·개발)면 brain_check.db
   - 그 밖(테스트용 test_app.db 등)이면 brain_check.<이름>.db → 테스트가 개발용 기록을 건드리지 않음
"""

import os
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator, Optional

from sqlalchemy import JSON, Boolean, DateTime, Float, Integer, String, create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[3]
DB_NAME = "brain_check"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class BrainCheckBase(DeclarativeBase):
    """포털 Base와 분리된 이 서비스만의 테이블 묶음."""


class GameSession(BrainCheckBase):
    """게임 한 판. 문제 원본(정답 포함)은 여기에만 있고, 화면에는 정답을 뺀 사본만 보냅니다."""

    __tablename__ = "app_brain_check_sessions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)  # uuid4 hex: 번호를 추측해 남의 판을 찾기 어렵게
    # 포털 users 테이블과 다른 DB 파일이라 외래키를 걸 수 없어, 검증된 user_id를 숫자로만 저장합니다.
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    game: Mapped[str] = mapped_column(String(16), nullable=False)
    seed: Mapped[int] = mapped_column(Integer, nullable=False)  # 같은 seed면 같은 문제 → 나중에 다시 만들어 확인 가능
    # 게임마다 모양이 다른 설정·문제를 JSON 칸에 담는 이유: 2차 게임을 더해도 컬럼을 바꾸지 않으려고
    # (마이그레이션 도구 없이 create_all만 써서, 이미 만든 테이블에는 새 컬럼이 생기지 않습니다).
    config: Mapped[dict] = mapped_column(JSON, nullable=False)
    items: Mapped[list] = mapped_column(JSON, nullable=False)
    submitted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    submitted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class GameResult(BrainCheckBase):
    """채점 결과 한 건. 세션 하나에 결과는 하나뿐입니다(다시 제출하면 이 결과를 그대로 돌려줌)."""

    __tablename__ = "app_brain_check_results"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    game: Mapped[str] = mapped_column(String(16), nullable=False)
    score: Mapped[int] = mapped_column(Integer, nullable=False)
    accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    avg_rt_ms: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 반응을 하나도 안 했으면 없음
    answers: Mapped[list] = mapped_column(JSON, nullable=False)
    details: Mapped[dict] = mapped_column(JSON, nullable=False)
    flags: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    explanation: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)  # AI 해설. 한 번 만들면 다시 부르지 않음
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)


class GameSet(BrainCheckBase):
    """종합 모의 세트(설계서 §11). 세트에 속한 게임은 GameSession.config["set_id"]로 묶습니다.

    기존 표에 set_id 컬럼을 더하지 않고 새 표를 만든 이유: create_all은 이미 있는 표에 컬럼을 더해 주지 않지만,
    없는 표는 새로 만들어 주기 때문입니다(마이그레이션 도구 없이도 안전하게 늘릴 수 있는 방법).
    """

    __tablename__ = "app_brain_check_sets"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    nback_level: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="in_progress")  # in_progress/done/expired/replaced
    report: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)  # AI 종합 해설. 한 번 만들면 저장
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class HabitGoal(BrainCheckBase):
    """주간 목표(설계서 §13). 이용자당 한 줄. 연습한 날은 결과 기록에서 계산하므로 여기엔 목표만 둡니다."""

    __tablename__ = "app_brain_check_goals"

    user_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    goal_days: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 1~7, 없으면 목표 꺼짐
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Profile(BrainCheckBase):
    """리더보드 별명과 참여 여부(설계서 §15). 이름 대신 쓰는 별명이라 포털 회원 정보와 연결하지 않습니다."""

    __tablename__ = "app_brain_check_profiles"

    user_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nickname: Mapped[str] = mapped_column(String(12), nullable=False)
    # 대소문자만 다른 별명을 막으려고 소문자로 바꾼 값을 따로 두고 고유하게 합니다.
    nickname_key: Mapped[str] = mapped_column(String(12), unique=True, nullable=False)
    leaderboard_on: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


def _normalize_pg(url: str) -> str:
    """postgres:// 와 postgresql:// 주소를 설치된 드라이버(psycopg 3)용으로 바꿉니다. 그 밖의 주소는 그대로 둡니다.

    팀 포털의 normalize_database_url과 같은 규칙입니다. 개발 환경 코어에는 그 함수가 없어 여기 따로 둡니다.
    """
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def resolve_db_url(core_database_url: Optional[str]) -> str:
    url = _normalize_pg(os.getenv("BRAIN_CHECK_DATABASE_URL", "").strip())
    if url:
        return url
    core_url = _normalize_pg((core_database_url or "").strip())
    if core_url.startswith("postgresql"):
        return core_url
    service_dir = os.getenv("SERVICE_DB_DIR")
    if service_dir:
        return f"sqlite:///{(Path(service_dir) / f'{DB_NAME}.db').as_posix()}"
    core = core_url or "sqlite:///./app.db"
    prefix = "sqlite:///"
    if core.startswith(prefix) and core[len(prefix):] not in ("", ":memory:"):
        core_path = Path(core[len(prefix):])
        if not core_path.is_absolute():
            core_path = Path.cwd() / core_path  # SQLAlchemy도 상대 경로를 실행 폴더 기준으로 엽니다
        name = f"{DB_NAME}.db" if core_path.stem == "app" else f"{DB_NAME}.{core_path.stem}.db"
        return f"sqlite:///{(core_path.parent / 'service_dbs' / name).as_posix()}"
    return f"sqlite:///{(BACKEND_DIR / 'service_dbs' / f'{DB_NAME}.db').as_posix()}"


_engine: Optional[Engine] = None
_SessionLocal: Optional[sessionmaker] = None


def _get_sessionmaker(core_database_url: Optional[str]) -> sessionmaker:
    # 엔진은 처음 쓸 때 만듭니다. 서버 시작이나 테스트 import만으로 DB 파일이 생기지 않게 하려는 것.
    global _engine, _SessionLocal
    if _SessionLocal is None:
        url = resolve_db_url(core_database_url)
        if url.startswith("sqlite:///"):
            Path(url[len("sqlite:///"):]).parent.mkdir(parents=True, exist_ok=True)
            _engine = create_engine(url, connect_args={"check_same_thread": False})
        else:
            # pool_pre_ping: 외부 DB는 한동안 안 쓰면 연결을 끊으므로, 쓰기 전에 살아 있는지 확인하고 다시 맺습니다.
            # 연결 수를 작게 두는 이유: 포털과 다른 서비스가 같은 서버의 연결 수 한도를 나눠 쓰기 때문입니다.
            _engine = create_engine(url, pool_pre_ping=True, pool_size=2, max_overflow=3)
        BrainCheckBase.metadata.create_all(bind=_engine)
        _SessionLocal = sessionmaker(bind=_engine, autoflush=False, expire_on_commit=False)
    return _SessionLocal


def reset_engine() -> None:
    """엔진을 닫고 다음 사용 때 위치를 다시 정하게 합니다 (테스트가 DB 위치를 바꿀 때 사용)."""
    global _engine, _SessionLocal
    if _engine is not None:
        _engine.dispose()
    _engine, _SessionLocal = None, None


@contextmanager
def service_session(core_database_url: Optional[str]) -> Iterator[Session]:
    """작업이 성공하면 커밋, 예외면 롤백하고 항상 닫습니다."""
    session = _get_sessionmaker(core_database_url)()
    try:
        yield session
        session.commit()
    except BaseException:
        session.rollback()
        raise
    finally:
        session.close()


def purge_user_data(user_id: int, core_database_url: Optional[str] = None) -> int:
    """회원이 삭제될 때 이 서비스의 개인 기록을 지웁니다 (팀 restriction.md §2.2-3의 정리 함수 규칙).

    포털 DB와 파일이 달라 외래키로 함께 지워지지 않으므로, 회원 삭제 흐름에서 이 함수를 불러야 합니다.
    지운 세션 수를 돌려줍니다.
    """
    with service_session(core_database_url) as session:
        session.query(GameResult).filter(GameResult.user_id == user_id).delete()
        session.query(GameSet).filter(GameSet.user_id == user_id).delete()
        session.query(HabitGoal).filter(HabitGoal.user_id == user_id).delete()
        session.query(Profile).filter(Profile.user_id == user_id).delete()
        return session.query(GameSession).filter(GameSession.user_id == user_id).delete()
