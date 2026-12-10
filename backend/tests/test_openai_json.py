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


# ---------------- core/llm-provider: 접속 주소와 JSON 전략 ----------------
def _fake_create_client(replies: list[str]):
    """chat.completions.create만 있는 가짜 클라이언트. replies를 차례로 답합니다."""
    calls: list[dict] = []

    async def create(**kwargs):
        calls.append(kwargs)
        message = SimpleNamespace(content=replies[len(calls) - 1])
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])

    return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create))), calls


def _real_wrapper(strategy: str, replies: list[str]):
    wrapper = OpenAIClientWrapper()
    wrapper._mock_mode = False
    wrapper._json_strategy = strategy
    wrapper._client, calls = _fake_create_client(replies)
    return wrapper, calls


VALID = '{"claims": [{"text": "매출 2배", "kind": "실적"}]}'


def test_base_url_is_passed_to_client(monkeypatch):
    monkeypatch.setenv("OPENAI_MOCK_MODE", "false")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://integrate.api.nvidia.com/v1")
    get_settings.cache_clear()
    try:
        wrapper = OpenAIClientWrapper()  # 실제 클라이언트를 만들기만 하고 호출은 하지 않음
        assert str(wrapper._client.base_url).rstrip("/") == "https://integrate.api.nvidia.com/v1"
    finally:
        get_settings.cache_clear()


def test_empty_base_url_means_openai_default(monkeypatch):
    monkeypatch.setenv("OPENAI_MOCK_MODE", "false")
    monkeypatch.setenv("OPENAI_BASE_URL", "")  # 빈 값 = 개인 .env와 무관하게 OpenAI 기본 주소
    get_settings.cache_clear()
    try:
        assert "api.openai.com" in str(OpenAIClientWrapper()._client.base_url)
    finally:
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_json_object_strategy_validates_text_and_strips_code_fence():
    wrapper, calls = _real_wrapper("json_object", [f"```json\n{VALID}\n```"])
    out = await wrapper.chat_json(MESSAGES, _Claims)
    assert out.claims[0].kind == "실적"
    assert calls[0]["response_format"] == {"type": "json_object"}
    assert calls[0]["messages"][0]["role"] == "system" and "JSON 스키마" in calls[0]["messages"][0]["content"]


@pytest.mark.asyncio
async def test_prompt_strategy_sends_no_response_format():
    wrapper, calls = _real_wrapper("prompt", [VALID])
    await wrapper.chat_json(MESSAGES, _Claims)
    assert "response_format" not in calls[0]


@pytest.mark.asyncio
async def test_instruction_strategy_retries_once_with_error_feedback():
    wrapper, calls = _real_wrapper("prompt", ["형식 없는 답", VALID])
    out = await wrapper.chat_json(MESSAGES, _Claims)
    assert out.claims[0].text == "매출 2배"
    assert len(calls) == 2
    assert "형식 오류" in calls[1]["messages"][-1]["content"]  # 무엇이 틀렸는지 알려 주고 재요청


@pytest.mark.asyncio
async def test_instruction_strategy_gives_up_after_two_attempts():
    wrapper, calls = _real_wrapper("json_object", ["{}", '{"claims": "x"}'])
    with pytest.raises(RuntimeError, match="json_object"):
        await wrapper.chat_json(MESSAGES, _Claims)
    assert len(calls) == 2  # 비용이 끝없이 늘지 않도록 최대 2번


def test_external_data_settings_are_optional_and_mocked_in_tests():
    settings = get_settings()
    assert settings.EXTERNAL_DATA_MOCK_MODE is True
    assert isinstance(settings.DART_API_KEY, str)
    assert isinstance(settings.DATA_GO_KR_API_KEY, str)


# ---------------- core/openai-vision: 이미지 입력 ----------------
PNG_URL = "data:image/png;base64,iVBORw0KGgo="


@pytest.mark.asyncio
async def test_vision_mock_mode_returns_team_shaped_dict():
    out = await OpenAIClientWrapper().vision_completion(prompt="글자만 옮기세요", image_data_url=PNG_URL)
    # 팀 포털 래퍼와 같은 키를 돌려줘야 서비스 코드가 두 환경에서 같게 돕니다
    assert set(out) == {"text", "provider", "vision_model", "is_mock"}
    assert out["is_mock"] is True and "글자만 옮기세요" in out["text"]


@pytest.mark.asyncio
async def test_vision_real_mode_sends_text_and_image_parts():
    wrapper, calls = _real_wrapper("schema", ["  옮긴 글  "])
    wrapper._vision_model = "vision-x"
    out = await wrapper.vision_completion(prompt="옮기세요", image_data_url=PNG_URL, system_prompt="규칙")
    assert out == {"text": "옮긴 글", "provider": "openai", "vision_model": "vision-x", "is_mock": False}
    sent = calls[0]
    assert sent["model"] == "vision-x" and sent["temperature"] == 0.0
    assert sent["messages"][0] == {"role": "system", "content": "규칙"}
    parts = sent["messages"][1]["content"]
    assert parts[0] == {"type": "text", "text": "옮기세요"}
    assert parts[1] == {"type": "image_url", "image_url": {"url": PNG_URL}}


def test_vision_model_falls_back_to_default(monkeypatch):
    monkeypatch.setenv("OPENAI_VISION_MODEL", "")
    get_settings.cache_clear()
    try:
        wrapper = OpenAIClientWrapper()
        assert wrapper.vision_model == get_settings().OPENAI_DEFAULT_MODEL
    finally:
        get_settings.cache_clear()
    monkeypatch.setenv("OPENAI_VISION_MODEL", "my-vision")
    get_settings.cache_clear()
    try:
        assert OpenAIClientWrapper().vision_model == "my-vision"
    finally:
        get_settings.cache_clear()