from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.core.config import get_settings
from app.db.database import Base, SessionLocal, engine
from app.db.seed import seed_initial_data
import app.models  # noqa: F401 - ensure all ORM models are registered
from app.routers import admin, ai_apps, ai_settings, assistant, auth, news, services, usage, weather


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
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


settings = get_settings()

app = FastAPI(
    title="통합 AI App Service 플랫폼 API",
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
app.include_router(ai_settings.router)
app.include_router(news.router)
app.include_router(weather.router)
app.include_router(assistant.router)
app.include_router(services.router)
app.include_router(usage.router)
app.include_router(ai_apps.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok"}
