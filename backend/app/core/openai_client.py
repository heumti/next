import json
import re
from typing import Any, Callable, Optional, TypeVar, Union

from openai import AsyncOpenAI
from pydantic import BaseModel, ValidationError

from app.core.config import get_settings

T = TypeVar("T", bound=BaseModel)

OPENAI_DEFAULT_BASE_URL = "https://api.openai.com/v1"

# Mock 모드에서 chat_json이 돌려줄 값: 완성된 모델, dict, 또는 messages를 받아 둘 중 하나를 만드는 함수.
# 함수를 허용하는 이유: 입력 글에 따라 달라지는 "결정적" 가짜 응답을 서비스가 직접 만들 수 있게 하려는 것.
MockValue = Union[BaseModel, dict, Callable[[list[dict[str, Any]]], Union[BaseModel, dict]]]

# 모델이 ```json ... ``` 처럼 코드 블록으로 감싸 답하는 경우가 많아, 안쪽만 꺼내기 위한 패턴
_FENCE_RE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.DOTALL)


def _extract_json(content: str) -> str:
    match = _FENCE_RE.match(content or "")
    return match.group(1) if match else (content or "").strip()


class OpenAIClientWrapper:
    """Common OpenAI API wrapper injected with OPENAI_API_KEY from .env.

    OPENAI_BASE_URL을 바꾸면 OpenAI와 같은 호출 방식을 쓰는 다른 제공자(엔비디아 NIM 등)에도 연결됩니다.
    """

    def __init__(self) -> None:
        settings = get_settings()
        self._mock_mode = settings.OPENAI_MOCK_MODE
        self._default_model = settings.OPENAI_DEFAULT_MODEL
        self._json_strategy = settings.OPENAI_JSON_STRATEGY
        self._vision_model = settings.OPENAI_VISION_MODEL.strip() or self._default_model
        self._client: Optional[AsyncOpenAI] = None
        if not self._mock_mode:
            # base_url이 비어 있으면 OpenAI 기본 주소를 직접 넘깁니다.
            # None을 넘기면 SDK가 OS 환경변수를 다시 읽어, 우리 설정(Settings)과 다른 주소로 갈 수 있기 때문.
            self._client = AsyncOpenAI(
                api_key=settings.OPENAI_API_KEY,
                base_url=settings.OPENAI_BASE_URL.strip() or OPENAI_DEFAULT_BASE_URL,
            )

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

    @property
    def vision_model(self) -> str:
        return self._vision_model

    async def vision_completion(
        self,
        *,
        prompt: str,
        image_data_url: str,
        system_prompt: Optional[str] = None,
        model: Optional[str] = None,
        temperature: Optional[float] = None,
        max_tokens: int = 1200,
    ) -> dict[str, Any]:
        """이미지 한 장과 지시문을 보내 글 답을 받습니다.

        이름·인자·돌려주는 dict 모양을 팀 포털 래퍼와 똑같이 맞췄습니다.
        그래야 서비스 코드가 두 환경에서 분기 없이 같은 줄로 돌아갑니다.
        - image_data_url: "data:image/png;base64,..." 형식. 형식·크기 검사는 서비스의 요청 스키마가 맡습니다.
        - Mock 모드: 실제 API를 부르지 않고 지시문을 되돌려 줍니다 (팀과 같은 모양).
          테스트에서 정해진 결과가 필요하면 서비스가 Mock 모드일 때 자기 샘플을 쓰면 됩니다.
        """
        target_model = (model or self._vision_model).strip()
        if self._mock_mode or self._client is None:
            return {
                "text": f"[MockVision:openai:{target_model}] {prompt}",
                "provider": "openai",
                "vision_model": target_model,
                "is_mock": True,
            }

        messages: list[dict[str, Any]] = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        # OpenAI 호환 API의 이미지 입력 방식: 한 메시지의 content를 [글, 이미지] 조각 목록으로 보냅니다.
        messages.append(
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": image_data_url}},
                ],
            }
        )
        response = await self._client.chat.completions.create(
            model=target_model,
            messages=messages,
            temperature=0.0 if temperature is None else temperature,
            max_tokens=max_tokens,
        )
        return {
            "text": (response.choices[0].message.content or "").strip(),
            "provider": "openai",
            "vision_model": target_model,
            "is_mock": False,
        }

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

        - Mock 모드: 테스트가 실제 API를 부르지 않도록 `mock` 값을 그대로 검증해 돌려줍니다.
          그래서 JSON을 쓰는 서비스는 반드시 mock을 넘겨야 합니다.
        - 실제 모드: OPENAI_JSON_STRATEGY에 따라 방법이 다릅니다.
          schema 는 제공자가 형식을 강제하고, json_object·prompt 는 받은 글을 코드가 스키마로 검사합니다.
          schema의 모든 필드는 기본값 없이 required로 두는 것이 안전합니다 (strict 스키마 규칙).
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

        target_model = model or self._default_model
        if self._json_strategy == "schema":
            return await self._json_by_schema(messages, schema, target_model, temperature, **kwargs)
        return await self._json_by_instruction(messages, schema, target_model, temperature, **kwargs)

    async def _json_by_schema(self, messages, schema: type[T], model, temperature, **kwargs) -> T:
        response = await self._client.chat.completions.parse(
            model=model,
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

    async def _json_by_instruction(self, messages, schema: type[T], model, temperature, **kwargs) -> T:
        """제공자가 스키마 강제를 지원하지 않을 때: 지시문에 스키마를 붙여 요청하고, 받은 글을 코드가 검사합니다.

        한 번 틀리면 '무엇이 틀렸는지'를 알려 주고 딱 한 번만 다시 요청합니다 (비용이 두 배 넘게 늘지 않도록).
        """
        instruction = (
            "반드시 아래 JSON 스키마에 맞는 JSON 객체 하나만 출력하세요. 설명 문장이나 코드 블록 표시는 쓰지 마세요.\n"
            + json.dumps(schema.model_json_schema(), ensure_ascii=False)
        )
        conversation = [{"role": "system", "content": instruction}, *messages]
        if self._json_strategy == "json_object":
            kwargs = {"response_format": {"type": "json_object"}, **kwargs}

        last_error: Exception | None = None
        for _attempt in range(2):
            response = await self._client.chat.completions.create(
                model=model, messages=conversation, temperature=temperature, **kwargs
            )
            content = response.choices[0].message.content or ""
            try:
                return schema.model_validate_json(_extract_json(content))
            except ValidationError as exc:
                last_error = exc
                conversation = [
                    *conversation,
                    {"role": "assistant", "content": content},
                    {
                        "role": "user",
                        "content": "형식 오류가 있습니다. 스키마에 맞는 JSON만 다시 출력하세요.\n"
                        + str(exc)[:1000],
                    },
                ]
        raise RuntimeError(
            f"chat_json({schema.__name__}): {self._json_strategy} 방식으로 올바른 JSON을 받지 못했습니다 ({last_error})."
        )


def get_openai_client() -> OpenAIClientWrapper:
    return OpenAIClientWrapper()
