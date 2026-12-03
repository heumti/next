from typing import Any, Callable, Optional, TypeVar, Union

from openai import AsyncOpenAI
from pydantic import BaseModel

from app.core.config import get_settings

T = TypeVar("T", bound=BaseModel)

# Mock 모드에서 chat_json이 돌려줄 값: 완성된 모델, dict, 또는 messages를 받아 둘 중 하나를 만드는 함수.
# 함수를 허용하는 이유: 입력 글에 따라 달라지는 "결정적" 가짜 응답을 서비스가 직접 만들 수 있게 하려는 것.
MockValue = Union[BaseModel, dict, Callable[[list[dict[str, Any]]], Union[BaseModel, dict]]]


class OpenAIClientWrapper:
    """Common OpenAI API wrapper injected with OPENAI_API_KEY from .env."""

    def __init__(self) -> None:
        settings = get_settings()
        self._mock_mode = settings.OPENAI_MOCK_MODE
        self._default_model = settings.OPENAI_DEFAULT_MODEL
        self._client: Optional[AsyncOpenAI] = None
        if not self._mock_mode:
            self._client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)

    async def chat_completion(
        self,
        messages: list[dict[str, str]],
        model: Optional[str] = None,
        temperature: float = 0.7,
        **kwargs: Any,
    ) -> str:
        target_model = model or self._default_model
        if self._mock_mode or self._client is None:
            last_user = next(
                (m["content"] for m in reversed(messages) if m.get("role") == "user"),
                "",
            )
            return f"[Mock:{target_model}] {last_user}"

        response = await self._client.chat.completions.create(
            model=target_model,
            messages=messages,
            temperature=temperature,
            **kwargs,
        )
        return response.choices[0].message.content or ""

    async def chat_json(
        self,
        messages: list[dict[str, Any]],
        schema: type[T],
        *,
        mock: Optional[MockValue] = None,
        model: Optional[str] = None,
        temperature: float = 0.0,
        **kwargs: Any,
    ) -> T:
        """AI 응답을 `schema`(pydantic 모델) 형식으로 받아 검증된 객체로 돌려줍니다.

        - 실제 모드: OpenAI 구조화 출력(JSON 스키마 강제)을 쓰므로 형식이 어긋난 답이 오지 않습니다.
          schema의 모든 필드는 기본값 없이 required로 두는 것이 안전합니다 (strict 스키마 규칙).
        - Mock 모드: 테스트가 실제 OpenAI를 부르지 않도록 `mock` 값을 그대로 검증해 돌려줍니다.
          그래서 JSON을 쓰는 서비스는 반드시 mock을 넘겨야 합니다.
        - temperature 기본값 0: 같은 입력에 최대한 같은 구조를 받기 위해서입니다.
        """
        if self._mock_mode or self._client is None:
            if mock is None:
                raise ValueError(
                    f"chat_json({schema.__name__}): Mock 모드에서는 mock 값을 넘겨야 합니다."
                )
            value = mock(messages) if callable(mock) else mock
            # 가짜 값도 실제 응답과 똑같이 스키마 검증을 거치게 해, 테스트가 계약 위반을 잡도록 합니다.
            return schema.model_validate(
                value.model_dump() if isinstance(value, BaseModel) else value
            )

        response = await self._client.chat.completions.parse(
            model=model or self._default_model,
            messages=messages,
            response_format=schema,
            temperature=temperature,
            **kwargs,
        )
        message = response.choices[0].message
        if message.parsed is None:
            # 모델이 답을 거절했거나(refusal) 형식을 못 맞춘 경우: 라우터가 502로 격리합니다.
            raise RuntimeError(
                f"chat_json({schema.__name__}): 구조화 응답을 받지 못했습니다 ({message.refusal or 'parsed=None'})."
            )
        return message.parsed


def get_openai_client() -> OpenAIClientWrapper:
    return OpenAIClientWrapper()
