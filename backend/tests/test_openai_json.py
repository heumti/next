"""코어 확장 테스트: ctx.openai.chat_json (구조화 JSON 응답) 과 외부 데이터 설정 필드."""

from types import SimpleNamespace

import pytest
from pydantic import BaseModel, ValidationError

from app.core.config import get_settings
from app.core.openai_client import OpenAIClientWrapper


class _Claim(BaseModel):
    text: str
    kind: str


class _Claims(BaseModel):
    claims: list[_Claim]


MESSAGES = [{"role": "user", "content": "매출 2배 증가"}]


@pytest.mark.asyncio
async def test_mock_mode_returns_validated_model_from_dict():
    out = await OpenAIClientWrapper().chat_json(
        MESSAGES, _Claims, mock={"claims": [{"text": "매출 2배", "kind": "실적"}]}
    )
    assert isinstance(out, _Claims)
    assert out.claims[0].kind == "실적"


@pytest.mark.asyncio
async def test_mock_mode_accepts_callable_using_messages():
    def fake(messages):
        return _Claims(claims=[_Claim(text=messages[-1]["content"], kind="실적")])

    out = await OpenAIClientWrapper().chat_json(MESSAGES, _Claims, mock=fake)
    assert out.claims[0].text == "매출 2배 증가"


@pytest.mark.asyncio
async def test_mock_mode_without_mock_fails_loudly():
    with pytest.raises(ValueError):
        await OpenAIClientWrapper().chat_json(MESSAGES, _Claims)


@pytest.mark.asyncio
async def test_mock_value_is_schema_checked():
    with pytest.raises(ValidationError):
        await OpenAIClientWrapper().chat_json(MESSAGES, _Claims, mock={"claims": [{"text": "x"}]})


def _fake_client(parsed, refusal=None):
    calls = {}

    async def parse(**kwargs):
        calls.update(kwargs)
        message = SimpleNamespace(parsed=parsed, refusal=refusal)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])

    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(parse=parse)))
    return client, calls


@pytest.mark.asyncio
async def test_real_mode_uses_structured_output():
    wrapper = OpenAIClientWrapper()
    expected = _Claims(claims=[_Claim(text="a", kind="전망")])
    wrapper._client, calls = _fake_client(expected)
    wrapper._mock_mode = False

    out = await wrapper.chat_json(MESSAGES, _Claims, mock={"claims": []})
    assert out is expected  # 실제 모드에서는 mock이 무시됨
    assert calls["response_format"] is _Claims
    assert calls["temperature"] == 0.0


@pytest.mark.asyncio
async def test_real_mode_refusal_raises():
    wrapper = OpenAIClientWrapper()
    wrapper._client, _ = _fake_client(None, refusal="거절")
    wrapper._mock_mode = False
    with pytest.raises(RuntimeError, match="거절"):
        await wrapper.chat_json(MESSAGES, _Claims)


def test_external_data_settings_are_optional_and_mocked_in_tests():
    settings = get_settings()
    assert settings.EXTERNAL_DATA_MOCK_MODE is True
    assert isinstance(settings.DART_API_KEY, str)
    assert isinstance(settings.DATA_GO_KR_API_KEY, str)
