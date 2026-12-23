"""PLANA 전용 키 이름 (PLANA_OPENAI_API_KEY / PLANA_OPENAI_MODEL / PLANA_OPENAI_MOCK_MODE) 테스트.

- 외부 AI 를 부르지 않아요. 키를 읽는 순서만 확인해요.
"""

from types import SimpleNamespace

import pytest

from app.ai_modules.plana import ai_runtime

NAMES = ("PLANA_OPENAI_API_KEY", "PLANA_OPENAI_MODEL", "PLANA_OPENAI_MOCK_MODE", "PLANA_SECRET_KEY")


@pytest.fixture(autouse=True)
def clean_plana_keys(monkeypatch):
    for name in NAMES:
        monkeypatch.setenv(name, "")


def _settings(**kw):
    base = dict(OPENAI_MOCK_MODE=False, OPENAI_API_KEY="common-key", OPENAI_DEFAULT_MODEL="common-model", OPENAI_BASE_URL="")
    base.update(kw)
    return SimpleNamespace(**base)


def _active(model=""):
    return lambda db, uid, service_key=None: SimpleNamespace(provider="openai", model=model, custom_base_url=None)


def test_plana_keys_win_over_common(monkeypatch):
    monkeypatch.setenv("PLANA_OPENAI_API_KEY", "plana-key")
    monkeypatch.setenv("PLANA_OPENAI_MODEL", "plana-model")
    assert ai_runtime.plana_openai_api_key(_settings()) == "plana-key"
    assert ai_runtime.plana_openai_model("common-model") == "plana-model"


def test_empty_plana_keys_use_common():
    assert ai_runtime.plana_openai_api_key(_settings()) == "common-key"
    assert ai_runtime.plana_openai_model("common-model") == "common-model"
    assert ai_runtime.plana_mock_mode(_settings()) is False


def test_mock_mode(monkeypatch):
    monkeypatch.setenv("PLANA_OPENAI_MOCK_MODE", "true")
    assert ai_runtime.plana_mock_mode(_settings()) is True
    monkeypatch.setenv("PLANA_OPENAI_MOCK_MODE", "false")
    # 팀 공통 OPENAI_MOCK_MODE=true 이면 PLANA 도 항상 모의 응답 (테스트 안전)
    assert ai_runtime.plana_mock_mode(_settings(OPENAI_MOCK_MODE=True)) is True


def test_runtime_uses_plana_key_and_model(monkeypatch):
    monkeypatch.setenv("PLANA_OPENAI_API_KEY", "plana-key")
    monkeypatch.setenv("PLANA_OPENAI_MODEL", "plana-model")
    monkeypatch.setattr(ai_runtime, "get_settings", lambda: _settings())
    monkeypatch.setattr(ai_runtime, "build_active_ai_config", _active("portal-model"))
    made = {}

    class FakeOpenAI:
        def __init__(self, **kw):
            made.update(kw)

    monkeypatch.setattr(ai_runtime, "OpenAI", FakeOpenAI)
    rt = ai_runtime.get_plana_ai_runtime(None, 1)
    assert rt.mock is False and rt.model == "plana-model"
    assert made["api_key"] == "plana-key"


def test_runtime_mock_by_plana_flag(monkeypatch):
    monkeypatch.setenv("PLANA_OPENAI_MOCK_MODE", "true")
    monkeypatch.setattr(ai_runtime, "get_settings", lambda: _settings())
    monkeypatch.setattr(ai_runtime, "build_active_ai_config", _active())
    rt = ai_runtime.get_plana_ai_runtime(None, 1)
    assert rt.mock is True and rt.client is None
