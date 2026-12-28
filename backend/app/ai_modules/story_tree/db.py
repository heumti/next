import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[3]


# Dedicated DeclarativeBase completely isolated from core app.db.database.Base
class StoryTreeBase(DeclarativeBase):
    pass


class StoryProject(StoryTreeBase):
    __tablename__ = "story_projects"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    # Physical DB isolation: logical user_id index only (NO ForeignKey to core users table)
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    source_text: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    nodes = relationship(
        "StoryNode",
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    round_items = relationship(
        "StoryRoundItem",
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    used_sentences = relationship(
        "StoryUsedSentence",
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    references = relationship(
        "StoryReference",
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    auto_expansions = relationship(
        "StoryAutoExpansion",
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class StoryAutoExpansion(StoryTreeBase):
    __tablename__ = "story_auto_expansions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("story_projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    location_info: Mapped[str] = mapped_column(Text, default="", nullable=False)
    time_info: Mapped[str] = mapped_column(Text, default="", nullable=False)
    related_info: Mapped[str] = mapped_column(Text, default="", nullable=False)
    target_stages: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    # JSON list of {"stage": 0|1|2|3, "stage_label": str, "order": int, "text": str}
    staged_sentences_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    removed_duplicates_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    image_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    image_prompt: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    image_model: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    image_provider: Mapped[str] = mapped_column(String(32), default="openai", nullable=False)
    image_fallback_notice: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    project = relationship("StoryProject", back_populates="auto_expansions")


class StoryReference(StoryTreeBase):
    __tablename__ = "story_references"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("story_projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    # 카테고리: 인물 설정 | 세계관/배경 | 사건/복선 | 참고 자료
    category: Mapped[str] = mapped_column(String(64), default="참고 자료", nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    is_enabled: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    project = relationship("StoryProject", back_populates="references")


class StoryRoundItem(StoryTreeBase):
    __tablename__ = "story_round_items"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("story_projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    round_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    original_sentence: Mapped[str] = mapped_column(Text, nullable=False)
    expanded_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    modified_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # pending | expanded | skipped
    expansion_status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    skip_reason: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    # keep_original | use_expanded | use_modified | deleted
    choice: Mapped[str] = mapped_column(String(32), default="keep_original", nullable=False)
    # 문장별 비고 (확장 시 해당 문장에만 집중 반영할 세부 참고 정보)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    user_prompt: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # 0 = active editing round, 1 = committed to base document
    is_committed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    project = relationship("StoryProject", back_populates="round_items")


class StoryUsedSentence(StoryTreeBase):
    __tablename__ = "story_used_sentences"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("story_projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    sentence_text: Mapped[str] = mapped_column(Text, nullable=False)
    normalized_text: Mapped[str] = mapped_column(String(1000), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    project = relationship("StoryProject", back_populates="used_sentences")


class StoryNode(StoryTreeBase):
    __tablename__ = "story_nodes"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("story_projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    parent_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("story_nodes.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    story_text: Mapped[str] = mapped_column(Text, nullable=False)
    # 생성 구분: 원본 | 확장 | 변경 | 변경 후 확장
    action_type: Mapped[str] = mapped_column(String(32), default="원본", nullable=False)
    user_prompt: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # 상태: 대기 | 생성됨 | 유지 확정
    status: Mapped[str] = mapped_column(String(32), default="대기", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    project = relationship("StoryProject", back_populates="nodes")


_cached_url: Optional[str] = None
_cached_engine = None
_cached_session_factory = None


def _normalize_pg_url(url: str) -> str:
    url = (url or "").strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def resolve_story_tree_db_url() -> str:
    explicit_url = _normalize_pg_url(os.getenv("STORY_TREE_DATABASE_URL", ""))
    if explicit_url:
        if explicit_url.startswith("sqlite:///"):
            file_part = explicit_url.replace("sqlite:///", "", 1)
            if file_part and file_part != ":memory:":
                Path(file_part).parent.mkdir(parents=True, exist_ok=True)
        return explicit_url

    core_url = _normalize_pg_url(os.getenv("DATABASE_URL", ""))
    if core_url.startswith("postgresql"):
        return core_url

    db_dir = Path(os.getenv("SERVICE_DB_DIR", str(BACKEND_DIR / "service_dbs")))
    db_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(db_dir / 'story_tree.db').as_posix()}"


def _ensure_engine():
    global _cached_url, _cached_engine, _cached_session_factory
    target_url = resolve_story_tree_db_url()
    if _cached_engine is not None and _cached_url == target_url:
        return _cached_engine, _cached_session_factory

    if _cached_engine is not None:
        _cached_engine.dispose()

    is_sqlite = target_url.startswith("sqlite")
    connect_args = {"check_same_thread": False} if is_sqlite else {}
    engine_kwargs = {"connect_args": connect_args}
    if not is_sqlite:
        engine_kwargs.update(
            pool_pre_ping=True,
            pool_size=3,
            max_overflow=5,
            pool_recycle=300,
        )
    eng = create_engine(target_url, **engine_kwargs)
    if is_sqlite:
        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    StoryTreeBase.metadata.create_all(bind=eng)
    if is_sqlite:
        with eng.begin() as conn:
            cols = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(story_round_items)")).fetchall()
            }
            if "note" not in cols:
                conn.execute(text("ALTER TABLE story_round_items ADD COLUMN note TEXT"))
    _cached_url = target_url
    _cached_engine = eng
    _cached_session_factory = sessionmaker(autocommit=False, autoflush=False, bind=eng)
    return _cached_engine, _cached_session_factory


def get_story_tree_session() -> Session:
    _, factory = _ensure_engine()
    return factory()


def reset_story_tree_engine() -> None:
    """Dispose cached engine so isolated tests can safely clean up temp DB files."""
    global _cached_url, _cached_engine, _cached_session_factory
    if _cached_engine is not None:
        _cached_engine.dispose()
    _cached_url = None
    _cached_engine = None
    _cached_session_factory = None
