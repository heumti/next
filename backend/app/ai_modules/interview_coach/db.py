"""서비스 전용 DB (설계서 §7, 팀 restriction.md §2 Database-per-Service).

왜 포털 DB(app.db)를 안 쓰나: 회원 정보 테이블과 섞이지 않게, 그리고 이 서비스 DB만 따로 지우거나
옮길 수 있게 파일 자체를 나눕니다. 그래서 포털의 Base·engine·get_db를 쓰지 않고 여기서 따로 만듭니다.

DB 위치 (먼저 있는 것을 씀)
1. 환경 변수 INTERVIEW_COACH_DATABASE_URL
2. 포털 DATABASE_URL이 PostgreSQL이면 같은 서버 (배포 환경)
   - 배포 서버의 파일은 다시 배포할 때 사라질 수 있어, 파일 대신 포털과 같은 외부 DB에 저장합니다.
   - 표 이름이 모두 app_interview_coach_로 시작해 다른 표와 섞이지 않습니다.
3. 환경 변수 SERVICE_DB_DIR / interview_coach.db
4. 포털 DATABASE_URL이 sqlite 파일이면 그 옆 service_dbs/ 폴더
   - 포털 DB가 app.db(운영·개발)면 interview_coach.db
   - 그 밖(테스트용 test_app.db 등)이면 interview_coach.<이름>.db → 테스트가 개발용 기록을 건드리지 않음
"""

import os
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterator, Optional

from sqlalchemy import JSON, Boolean, DateTime, Integer, String, Text, UniqueConstraint, create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[3]
DB_NAME = "interview_coach"


KST = timezone(timedelta(hours=9))


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def kst_date(dt: datetime) -> str:
    """저장된 시각을 화면에 보일 한국 날짜로 바꿉니다.

    SQLite는 시간대 없는 UTC로, PostgreSQL은 DB 서버 시간대를 붙여 돌려줍니다. 바로 날짜를 자르면
    DB에 따라 달라지고, 한국 오전 9시 전 기록이 전날로 보입니다.
    """
    aware = dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    return aware.astimezone(KST).strftime("%Y-%m-%d")


class InterviewCoachBase(DeclarativeBase):
    """포털 Base와 분리된 이 서비스만의 테이블 묶음."""


class CoachSession(InterviewCoachBase):
    __tablename__ = "app_interview_coach_sessions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)  # uuid4 hex: 번호를 추측해 남의 세션을 찾기 어렵게
    # 포털 users 테이블과 다른 DB 파일이라 외래키를 걸 수 없어, 검증된 user_id를 숫자로만 저장합니다.
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    track: Mapped[str] = mapped_column(String(16), nullable=False)
    question_ids: Mapped[list] = mapped_column(JSON, nullable=False)
    # 실제로 보여 준 질문 문장(상황 변형). 문항에 처음 도착할 때 한 번 만들어 저장해 두고, 새로고침해도 같은 문장을 씁니다.
    # 아직 만들지 않은 문항은 None입니다.
    question_texts: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    current_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    finished: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    finished_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class CoachAnswer(InterviewCoachBase):
    __tablename__ = "app_interview_coach_answers"
    __table_args__ = (UniqueConstraint("session_id", "idx"),)  # 한 문항에 답은 하나

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    question_id: Mapped[str] = mapped_column(String(64), nullable=False)
    idx: Mapped[int] = mapped_column(Integer, nullable=False)
    answer_text: Mapped[str] = mapped_column(Text, nullable=False)
    judgments: Mapped[list] = mapped_column(JSON, nullable=False)  # 첫 답변 판정 (scoring.verify 결과)
    score: Mapped[int] = mapped_column(Integer, nullable=False)
    grade: Mapped[str] = mapped_column(String(16), nullable=False)
    feedback: Mapped[str] = mapped_column(Text, nullable=False)
    extras: Mapped[list] = mapped_column(JSON, nullable=False, default=list)  # 채점표 밖 좋은 언급
    misconceptions: Mapped[list] = mapped_column(JSON, nullable=False, default=list)  # 틀린 설명 경고
    followup_point_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    followup_question: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # None = 아직 안 함, "" = 건너뜀, 그 밖 = 꼬리질문 답변
    followup_answer: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # 꼬리질문까지 반영한 최종 판정. 꼬리질문 전에는 첫 판정과 같습니다. 약점 통계는 이 값으로 셉니다.
    final_judgments: Mapped[list] = mapped_column(JSON, nullable=False)
    final_score: Mapped[int] = mapped_column(Integer, nullable=False)
    final_grade: Mapped[str] = mapped_column(String(16), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class CoachTermOpen(InterviewCoachBase):
    """답하기 전에 열어 본 용어 (설계서 §11-6). 문항 하나에 용어마다 한 줄.

    answers 테이블에 컬럼을 더하지 않고 새 테이블로 둔 이유: 마이그레이션 도구 없이 create_all만 쓰므로,
    이미 배포된 DB의 기존 테이블에는 새 컬럼이 생기지 않습니다. 없는 테이블은 create_all이 만들어 줍니다.
    """

    __tablename__ = "app_interview_coach_term_opens"
    __table_args__ = (UniqueConstraint("session_id", "idx", "term_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    idx: Mapped[int] = mapped_column(Integer, nullable=False)
    term_id: Mapped[str] = mapped_column(String(40), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class CoachReview(InterviewCoachBase):
    """코드 점검 한 번 (설계서 §13-7). 코드 원문·설명·AI 문장은 저장하지 않습니다.

    왜 원문을 안 남기나: 사용자가 붙여 넣은 코드에는 회사 코드나 비밀 키가 섞일 수 있습니다.
    통계와 하루 제한 계산에 필요한 것(언어·지적 수·시각)만 남깁니다.
    """

    __tablename__ = "app_interview_coach_reviews"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)  # uuid4 hex
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    language: Mapped[str] = mapped_column(String(16), nullable=False)
    self_review_used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    finding_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    # AI 의견을 실제로 받았는지. 하루 제한은 이 값이 참인 점검만 셉니다 (AI 실패는 사용자 잘못이 아니라서).
    ai_ok: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    recheck_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)


class CoachReviewFinding(InterviewCoachBase):
    """점검 한 번에서 걸린 확정 지적 규칙 하나 (규칙 id·곳 수만). AI 의견은 틀릴 수 있어 저장하지 않습니다."""

    __tablename__ = "app_interview_coach_review_findings"
    __table_args__ = (UniqueConstraint("review_id", "rule_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    review_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    rule_id: Mapped[str] = mapped_column(String(40), nullable=False)
    count: Mapped[int] = mapped_column(Integer, nullable=False)  # 처음 점검 때 걸린 곳 수 (다시 확인의 비교 기준)
    found_by_user: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


def _normalize_pg(url: str) -> str:
    """postgres:// 와 postgresql:// 주소를 설치된 드라이버(psycopg 3)용으로 바꿉니다. 그 밖의 주소는 그대로 둡니다.

    팀 포털의 normalize_database_url과 같은 규칙입니다. 개발 환경 코어에는 그 함수가 없어 여기 따로 둡니다.
    """
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def resolve_db_url(core_database_url: Optional[str]) -> str:
    url = _normalize_pg(os.getenv("INTERVIEW_COACH_DATABASE_URL", "").strip())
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
        InterviewCoachBase.metadata.create_all(bind=_engine)
        _SessionLocal = sessionmaker(bind=_engine, autoflush=False, expire_on_commit=False)
    return _SessionLocal


def reset_engine() -> None:
    """엔진을 닫고 다음 사용 때 위치를 다시 정하게 합니다 (테스트가 DB 위치를 바꿀 때 사용)."""
    global _engine, _SessionLocal
    if _engine is not None:
        _engine.dispose()
    _engine, _SessionLocal = None, None


def purge_user_data(user_id: int, core_database_url: Optional[str] = None) -> int:
    """회원이 삭제될 때 이 서비스의 개인 기록을 지웁니다 (팀 restriction.md §2.2-3의 정리 함수 규칙).

    포털 DB와 파일이 달라 외래키로 함께 지워지지 않으므로, 회원 삭제 흐름에서 이 함수를 불러야 합니다.
    지운 세션 수를 돌려줍니다.
    """
    with service_session(core_database_url) as session:
        session.query(CoachReviewFinding).filter(CoachReviewFinding.user_id == user_id).delete()
        session.query(CoachReview).filter(CoachReview.user_id == user_id).delete()
        session.query(CoachTermOpen).filter(CoachTermOpen.user_id == user_id).delete()
        session.query(CoachAnswer).filter(CoachAnswer.user_id == user_id).delete()
        return session.query(CoachSession).filter(CoachSession.user_id == user_id).delete()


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
