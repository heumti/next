import os
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

# Ensure test env vars are set before importing app modules
TEST_DB_PATH = Path(__file__).resolve().parent / "pytest_test.db"
TEST_USER_CACHE_DB_DIR = Path(__file__).resolve().parent / "pytest_user_cache_dbs"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"
os.environ["USER_CACHE_DB_DIR"] = str(TEST_USER_CACHE_DB_DIR)
os.environ["OPENAI_API_KEY"] = "sk-pytest-mock-key-123456"
os.environ["OPENAI_MOCK_MODE"] = "true"
os.environ["JWT_SECRET_KEY"] = "pytest-jwt-secret-key-0123456789abcdef"
os.environ["ADMIN_USERNAME"] = "admin"
os.environ["ADMIN_NAME"] = "테스트관리자"
os.environ["ADMIN_EMAIL"] = "admin@test.local"
os.environ["ADMIN_PASSWORD"] = "PytestAdmin!123"

from app.core.config import get_settings  # noqa: E402
from app.db.database import Base, SessionLocal, engine  # noqa: E402
from app.db.seed import seed_initial_data  # noqa: E402
from app.db.user_cache_db import clear_all_user_cache_dbs  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def clean_db():
    get_settings.cache_clear()
    clear_all_user_cache_dbs()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield
    Base.metadata.drop_all(bind=engine)
    clear_all_user_cache_dbs()


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session", autouse=True)
def remove_test_db_file():
    yield
    engine.dispose()
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink(missing_ok=True)
