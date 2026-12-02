from typing import Any, Optional
from openai import AsyncOpenAI
from app.core.config import get_settings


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


def get_openai_client() -> OpenAIClientWrapper:
    return OpenAIClientWrapper()
