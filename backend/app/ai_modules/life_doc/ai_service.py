"""OpenAI-compatible REST 호출 (표준 urllib). 포털 Model 설정(OpenAI/NVIDIA/Custom) 및 Mock 모드 연동."""
from contextvars import ContextVar
import json
import os
import urllib.error
import urllib.request


class LLMError(Exception):
    pass


_active_ai_ctx: ContextVar[dict | None] = ContextVar("life_doc_ai_ctx", default=None)


def set_active_ai_ctx(ctx: dict | None):
    return _active_ai_ctx.set(ctx)


def reset_active_ai_ctx(token) -> None:
    _active_ai_ctx.reset(token)


def _runtime() -> dict:
    ctx = _active_ai_ctx.get()
    if ctx is not None:
        return ctx
    key = os.getenv("OPENAI_API_KEY", "").strip()
    mock = os.getenv("OPENAI_MOCK_MODE", "false").strip().lower() == "true"
    return {
        "mock": mock or not key,
        "api_key": key,
        "base_url": os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").strip() or "https://api.openai.com/v1",
        "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini",
        "embedding_model": os.getenv("OPENAI_EMBEDDING_MODEL", "text-embedding-3-small").strip() or "text-embedding-3-small",
    }


def has_key() -> bool:
    rt = _runtime()
    return (not rt.get("mock")) and bool((rt.get("api_key") or "").strip())


def _post(path: str, body: dict, timeout: int = 60) -> dict:
    rt = _runtime()
    if rt.get("mock"):
        raise LLMError("OPENAI_MOCK_MODE가 활성화되어 있습니다")
    key = (rt.get("api_key") or "").strip()
    if not key:
        raise LLMError("API 키가 설정되지 않았습니다")
    base = (rt.get("base_url") or "https://api.openai.com/v1").rstrip("/")
    req = urllib.request.Request(
        f"{base}{path}",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.load(resp)
    except urllib.error.HTTPError as e:
        try:
            detail = json.load(e).get("error", {}).get("message", "")
        except Exception:
            detail = ""
        raise LLMError(f"AI API 오류 {e.code}: {detail or e.reason}") from e
    except (urllib.error.URLError, TimeoutError) as e:
        raise LLMError(f"AI 서버에 연결하지 못했습니다: {e}") from e


def chat(messages: list[dict], tools: list[dict] | None = None) -> dict:
    """assistant message(dict)를 돌려준다. tool_calls가 있을 수 있다."""
    rt = _runtime()
    body = {"model": rt.get("model") or "gpt-4o-mini", "temperature": 0.2, "messages": messages}
    if tools:
        body["tools"] = tools
    data = _post("/chat/completions", body)
    try:
        return data["choices"][0]["message"]
    except (KeyError, IndexError) as e:
        raise LLMError("AI 응답 형식이 올바르지 않습니다") from e


def embed(texts: list[str]) -> list[list[float]]:
    rt = _runtime()
    model = rt.get("embedding_model") or "text-embedding-3-small"
    data = _post("/embeddings", {"model": model, "input": texts})
    try:
        return [item["embedding"] for item in sorted(data["data"], key=lambda x: x["index"])]
    except (KeyError, TypeError) as e:
        raise LLMError("임베딩 응답 형식이 올바르지 않습니다") from e
