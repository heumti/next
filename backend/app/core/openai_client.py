from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any, Optional

from openai import AsyncOpenAI

from app.core.config import get_settings


@dataclass(frozen=True)
class ActiveAIConfig:
    provider: str
    model: str
    custom_base_url: Optional[str] = None
    temperature: float = 0.7


_active_ai_config: ContextVar[Optional[ActiveAIConfig]] = ContextVar(
    "active_ai_config", default=None
)


@contextmanager
def use_active_ai_config(config: Optional[ActiveAIConfig]):
    token = _active_ai_config.set(config)
    try:
        yield
    finally:
        _active_ai_config.reset(token)


def get_active_ai_config() -> Optional[ActiveAIConfig]:
    return _active_ai_config.get()


class OpenAIClientWrapper:
    """Common multi-provider OpenAI-compatible wrapper (OpenAI / NVIDIA / Custom).

    All API keys are strictly loaded from backend/.env; active provider & model are
    automatically resolved from the logged-in user's AI settings when bound via
    use_active_ai_config().
    """

    def __init__(self, active_config: Optional[ActiveAIConfig] = None) -> None:
        settings = get_settings()
        cfg = active_config or _active_ai_config.get()

        self._mock_mode = settings.OPENAI_MOCK_MODE
        self._provider = (cfg.provider if cfg else "openai").lower()
        self._default_temperature = cfg.temperature if cfg else 0.7

        if self._provider == "nvidia":
            self._default_model = (cfg.model if cfg and cfg.model else settings.NVIDIA_DEFAULT_MODEL)
            self._base_url: Optional[str] = settings.NVIDIA_BASE_URL.strip() or "https://integrate.api.nvidia.com/v1"
            self._api_key = settings.NVIDIA_API_KEY.strip()
            self._key_configured = settings.is_key_configured(self._api_key)
        elif self._provider == "custom":
            self._default_model = (cfg.model if cfg and cfg.model else settings.CUSTOM_AI_DEFAULT_MODEL)
            self._base_url = (
                (cfg.custom_base_url or "").strip()
                or settings.CUSTOM_AI_BASE_URL.strip()
                or "http://localhost:11434/v1"
            )
            self._api_key = settings.CUSTOM_AI_API_KEY.strip()
            self._key_configured = settings.is_key_configured(self._api_key)
        else:
            self._provider = "openai"
            self._default_model = (cfg.model if cfg and cfg.model else settings.OPENAI_DEFAULT_MODEL)
            self._base_url = settings.OPENAI_BASE_URL.strip() or None
            self._api_key = settings.OPENAI_API_KEY.strip()
            self._key_configured = settings.is_key_configured(self._api_key)

        self._client: Optional[AsyncOpenAI] = None
        if not self._mock_mode:
            if self._provider == "nvidia" and not self._key_configured:
                # Raise cleanly on call if NVIDIA key isn't configured in .env
                self._client = None
            else:
                effective_key = self._api_key if self._key_configured else "not-required"
                client_kwargs: dict[str, Any] = {"api_key": effective_key}
                if self._base_url:
                    client_kwargs["base_url"] = self._base_url
                self._client = AsyncOpenAI(**client_kwargs)

    @property
    def provider(self) -> str:
        return self._provider

    @property
    def default_model(self) -> str:
        return self._default_model

    async def chat_completion(
        self,
        messages: list[dict[str, str]],
        model: Optional[str] = None,
        temperature: Optional[float] = None,
        **kwargs: Any,
    ) -> str:
        target_model = model or self._default_model
        target_temp = self._default_temperature if temperature is None else temperature

        if self._mock_mode:
            last_user = next(
                (m["content"] for m in reversed(messages) if m.get("role") == "user"),
                "",
            )
            return f"[Mock:{self._provider}:{target_model}] {last_user}"

        if self._client is None:
            raise RuntimeError(
                f"선택한 공급자({self._provider.upper()})의 API Key가 backend/.env에 설정되어 있지 않습니다."
            )

        response = await self._client.chat.completions.create(
            model=target_model,
            messages=messages,
            temperature=target_temp,
            **kwargs,
        )
        return response.choices[0].message.content or ""


def get_openai_client() -> OpenAIClientWrapper:
    return OpenAIClientWrapper()
