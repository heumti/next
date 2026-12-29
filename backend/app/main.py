from contextlib import asynccontextmanager
import os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy import text

from app.core.config import get_settings
from app.db.database import Base, SessionLocal, engine
from app.db.seed import seed_initial_data
import app.models  # noqa: F401 - ensure all ORM models are registered
from app.ai_modules.life_doc.router import router as life_doc_router
from app.ai_modules.plana.router import router as plana_router
from app.routers import admin, ai_apps, ai_settings, announcements, assistant, auth, news, services, usage, weather


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    if str(engine.url).startswith("sqlite"):
        with engine.begin() as conn:
            cols = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(user_ai_settings)")).fetchall()
            }
            if "service_models_json" not in cols:
                conn.execute(
                    text(
                        "ALTER TABLE user_ai_settings ADD COLUMN service_models_json TEXT NOT NULL DEFAULT '{}'"
                    )
                )
            user_cols = {
                row[1] for row in conn.execute(text("PRAGMA table_info(users)")).fetchall()
            }
            for col, ddl in (("name_en", "VARCHAR(100)"), ("gender", "VARCHAR(10)")):
                if col not in user_cols:
                    conn.execute(text(f"ALTER TABLE users ADD COLUMN {col} {ddl}"))
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    _log_kokoro_readiness()
    yield


def _log_kokoro_readiness() -> None:
    """Warn at startup when the local Kokoro TTS (default reading/language-study voice) is not ready."""
    import logging

    from app.core.kokoro_tts import kokoro_readiness

    log = logging.getLogger("uvicorn.error")
    try:
        problems = kokoro_readiness()
    except Exception as exc:  # noqa: BLE001 - a status check must never stop the server
        log.warning("Kokoro TTS 상태 확인 실패: %s", exc)
        return
    if not problems:
        log.info("Kokoro TTS 준비 완료 (독서토론·언어 공부 기본 음성)")
        return
    log.warning(
        "Kokoro TTS를 사용할 수 없습니다. 독서토론·언어 공부 음성은 브라우저 기본 음성으로 대신 읽습니다. "
        "해결: download_kokoro.bat 실행"
    )
    for problem in problems:
        log.warning("  - %s", problem)


settings = get_settings()

app = FastAPI(
    title="Next App Portal API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(announcements.router)
app.include_router(ai_settings.router)
app.include_router(news.router)
app.include_router(weather.router)
app.include_router(assistant.router)
app.include_router(services.router)
app.include_router(usage.router)
app.include_router(ai_apps.router)
app.include_router(plana_router)
app.include_router(life_doc_router)


@app.get("/api/health")
def health_check():
    return {"status": "ok"}


def _resolve_frontend_dist() -> Path | None:
    env_path = (os.getenv("FRONTEND_DIST_DIR") or "").strip()
    candidates = [
        Path(env_path) if env_path else None,
        Path(__file__).resolve().parents[2] / "frontend" / "dist",
        Path(__file__).resolve().parents[3] / "frontend" / "dist",
    ]
    for cand in candidates:
        if cand is not None and (cand / "index.html").is_file():
            return cand.resolve()
    return None


_FRONTEND_DIST = _resolve_frontend_dist()

if _FRONTEND_DIST is not None:
    _NO_CACHE_HEADERS = {
        "Cache-Control": "no-cache, no-store, must-revalidate",
        "Pragma": "no-cache",
        "Expires": "0",
    }
    _IMMUTABLE_HEADERS = {
        "Cache-Control": "public, max-age=31536000, immutable",
    }

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_frontend_spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not Found")
        if full_path:
            target = (_FRONTEND_DIST / full_path).resolve()
            if target.is_relative_to(_FRONTEND_DIST) and target.is_file():
                if target.name == "index.html":
                    return FileResponse(target, headers=_NO_CACHE_HEADERS)
                if "assets" in target.relative_to(_FRONTEND_DIST).parts:
                    return FileResponse(target, headers=_IMMUTABLE_HEADERS)
                return FileResponse(target)
        return FileResponse(_FRONTEND_DIST / "index.html", headers=_NO_CACHE_HEADERS)
