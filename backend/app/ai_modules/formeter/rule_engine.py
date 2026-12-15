import json
import re
from typing import Any

from app.core.config import get_settings
from app.core.openai_client import get_openai_client

MAX_CHUNK_CHARS = 6000


def _strip_code_fence(text: str) -> str:
    raw = (text or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    if raw.startswith("```"):
        raw = re.sub(r"^```[A-Za-z0-9_-]*\n?", "", raw)
        raw = re.sub(r"\n?```$", "", raw)
    return raw


def _extract_json_object(raw: str) -> dict[str, Any]:
    text = _strip_code_fence(raw)
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        m = re.search(r"\{[\s\S]*\}", text)
        if m:
            try:
                parsed = json.loads(m.group(0))
                return parsed if isinstance(parsed, dict) else {}
            except Exception:
                return {}
    return {}


def _guess_extension(after_example: str) -> str:
    sample = (after_example or "").strip()
    if "<" in sample and ">" in sample:
        return ".html"
    if sample.startswith("{") or sample.startswith("["):
        return ".json"
    if sample.startswith("|") or sample.startswith("#"):
        return ".md"
    return ".txt"


def _build_default_prompt(before_example: str, after_example: str, instruction: str = "") -> dict[str, Any]:
    """Deterministic prompt template builder used in mock mode or as a clean fallback."""
    ext = _guess_extension(after_example)
    extra_block = f"\n- 추가 요구사항: {instruction.strip()}" if instruction.strip() else ""
    system_prompt = (
        "너는 입력 텍스트를 지정된 형식으로 정확하게 변환하는 전문 텍스트 포매터야.\n"
        "아래 규칙과 예시를 엄격히 따라 입력 텍스트를 변환하고, 설명이나 코드블록(```) 없이 변환된 결과 텍스트만 출력해.\n\n"
        "[변환 규칙]\n"
        "- 입력의 각 항목/줄 구조를 분석해 [수정 후 예시]와 완전히 동일한 태그·구분자·형식으로 변환한다.\n"
        "- 순번이나 id 번호가 1, 2, 3... 형태로 증가하는 패턴이면 입력 순서대로 빠짐없이 증가시킨다.\n"
        "- 원문에 없는 내용을 임의로 지어내지 말고, 원본 텍스트의 값과 의미를 그대로 유지한다.\n"
        "- 불필요한 머리말, 해설, 마크다운 코드펜스 없이 최종 변환 텍스트만 출력한다."
        f"{extra_block}\n\n"
        f"[수정 전 예시]\n{before_example.strip()}\n\n"
        f"[수정 후 예시]\n{after_example.strip()}"
    )
    return {
        "name": "HTML 태그 변환 프롬프트" if ext == ".html" else "텍스트 포맷 변환 프롬프트",
        "description": "수정 전·후 예시의 구조와 순번 규칙을 반영해 입력 텍스트 파일을 일관된 형식으로 변환하는 AI 프롬프트입니다.",
        "system_prompt": system_prompt,
        "output_extension": ext,
    }


def _mock_transform_text(text: str, before_example: str = "", after_example: str = "") -> str:
    """Deterministic mock transformer for OPENAI_MOCK_MODE=true (no external API calls)."""
    raw = (text or "").replace("\r\n", "\n").replace("\r", "\n")
    lines = [ln for ln in raw.split("\n") if ln.strip()]
    if not lines:
        return ""

    b_lines = [ln for ln in (before_example or "").replace("\r\n", "\n").split("\n") if ln.strip()]
    a_lines = [ln for ln in (after_example or "").replace("\r\n", "\n").split("\n") if ln.strip()]

    # Infer delimiter-based template from examples when available
    for sep in (":", "\t", "|", ","):
        if b_lines and a_lines and all(sep in ln for ln in b_lines):
            c1, c2 = (p.strip() for p in b_lines[0].split(sep, 1))
            a0 = a_lines[0]
            if c1 and c2 and c1 in a0 and c2 in a0:
                tmpl = a0.replace(c1, "__COL1__", 1).replace(c2, "__COL2__", 1)
                if len(b_lines) >= 2 and len(a_lines) >= 2:
                    c1_2, c2_2 = (p.strip() for p in b_lines[1].split(sep, 1))
                    tmpl2 = a_lines[1].replace(c1_2, "__COL1__", 1).replace(c2_2, "__COL2__", 1)
                    if tmpl != tmpl2:
                        for m_num in re.finditer(r"1", tmpl):
                            pos = m_num.start()
                            if tmpl[:pos] + "2" + tmpl[pos + 1 :] == tmpl2:
                                tmpl = tmpl[:pos] + "__INDEX__" + tmpl[pos + 1 :]
                                break
                out_lines: list[str] = []
                idx = 0
                for ln in lines:
                    if sep in ln:
                        idx += 1
                        p1, p2 = (p.strip() for p in ln.split(sep, 1))
                        out_lines.append(
                            tmpl.replace("__COL1__", p1)
                            .replace("__COL2__", p2)
                            .replace("__INDEX__", str(idx))
                        )
                    else:
                        out_lines.append(ln)
                return "\n".join(out_lines)

    # Generic fallback in mock mode
    return "\n".join(lines)


def _split_into_chunks(text: str, max_chars: int = MAX_CHUNK_CHARS) -> list[str]:
    normalized = (text or "").replace("\r\n", "\n").replace("\r", "\n")
    if len(normalized) <= max_chars:
        return [normalized]
    lines = normalized.split("\n")
    chunks: list[str] = []
    buf: list[str] = []
    buf_len = 0
    for ln in lines:
        add_len = len(ln) + 1
        if buf and buf_len + add_len > max_chars:
            chunks.append("\n".join(buf))
            buf = [ln]
            buf_len = len(ln)
        else:
            buf.append(ln)
            buf_len += add_len
    if buf:
        chunks.append("\n".join(buf))
    return chunks


async def generate_prompt_from_examples(
    before_example: str,
    after_example: str,
    instruction: str = "",
) -> dict[str, Any]:
    """Ask AI to author a reusable System Prompt from before/after examples, then preview it."""
    client = get_openai_client()
    settings = get_settings()
    model = client.default_model

    fallback = _build_default_prompt(before_example, after_example, instruction)

    if settings.OPENAI_MOCK_MODE:
        rule = dict(fallback)
    else:
        meta_system = (
            "너는 텍스트·파일 포맷 변환 작업을 수행할 AI 모델용 '시스템 프롬프트(System Prompt)'를 설계하는 프롬프트 엔지니어다.\n"
            "사용자가 제공한 [수정 전 예시]와 [수정 후 예시]의 구조·태그·구분자·순번 증가 규칙·공백/문체 규칙을 정밀하게 분석해, "
            "다른 텍스트 파일을 입력받았을 때도 AI 모델이 정확하고 일관되게 변환할 수 있는 한국어 시스템 프롬프트를 작성해라.\n\n"
            "[작성 지침]\n"
            "- 생성하는 `system_prompt`에는 구체적인 변환 규칙, 순번/ID 증가 규칙(있는 경우), 예외 줄 처리 방법, "
            "그리고 '설명이나 마크다운 코드블록(```) 없이 변환 결과 본문만 출력하라'는 지시를 반드시 포함해라.\n"
            "- 정규식을 쓰라는 지시 대신, AI 모델이 직접 텍스트를 읽고 변환하도록 명확한 규칙과 예시를 담아라.\n"
            "- 반드시 아래 JSON 객체 하나만 출력해라 (코드블록/설명 금지):\n"
            '{"name": "프롬프트 이름", "description": "한두 줄 요약 설명", '
            '"system_prompt": "AI 모델에 전달할 완성된 시스템 프롬프트", "output_extension": ".html"}'
        )
        meta_user = (
            f"[수정 전 예시]\n{before_example.strip()}\n\n"
            f"[수정 후 예시]\n{after_example.strip()}\n"
        )
        if instruction.strip():
            meta_user += f"\n[추가 요청사항]\n{instruction.strip()}\n"

        try:
            raw = await client.chat_completion(
                messages=[
                    {"role": "system", "content": meta_system},
                    {"role": "user", "content": meta_user},
                ],
                model=model,
                temperature=0.2,
            )
            parsed = _extract_json_object(raw)
        except Exception:
            parsed = {}

        sys_prompt = str(parsed.get("system_prompt") or "").strip()
        if not sys_prompt:
            rule = dict(fallback)
        else:
            ext = str(parsed.get("output_extension") or fallback["output_extension"]).strip()
            if not ext.startswith(".") or len(ext) > 12:
                ext = fallback["output_extension"]
            rule = {
                "name": str(parsed.get("name") or fallback["name"]).strip()[:160],
                "description": str(parsed.get("description") or fallback["description"]).strip()[:500],
                "system_prompt": sys_prompt,
                "output_extension": ext,
            }

    preview = await transform_text_with_prompt(
        before_example,
        rule["system_prompt"],
        before_example=before_example,
        after_example=after_example,
    )
    expected_norm = after_example.replace("\r\n", "\n").strip()
    actual_norm = preview["output"].replace("\r\n", "\n").strip()

    return {
        **rule,
        "preview_output": preview["output"],
        "exact_match": actual_norm == expected_norm,
        "chunk_count": preview["chunk_count"],
        "provider": client.provider,
        "model": model,
    }


async def transform_text_with_prompt(
    text: str,
    system_prompt: str,
    *,
    before_example: str = "",
    after_example: str = "",
) -> dict[str, Any]:
    """Transform a text document using the active AI model + user/AI system_prompt."""
    client = get_openai_client()
    settings = get_settings()
    model = client.default_model

    raw = (text or "").replace("\r\n", "\n").replace("\r", "\n")
    total_lines = len(raw.split("\n")) if raw else 0

    if not raw.strip():
        return {
            "output": "",
            "total_lines": total_lines,
            "output_lines": 0,
            "chunk_count": 0,
        }

    if settings.OPENAI_MOCK_MODE:
        out = _mock_transform_text(raw, before_example=before_example, after_example=after_example)
        return {
            "output": out,
            "total_lines": total_lines,
            "output_lines": len(out.split("\n")) if out else 0,
            "chunk_count": 1,
        }

    chunks = _split_into_chunks(raw, max_chars=MAX_CHUNK_CHARS)
    outputs: list[str] = []

    base_system = (
        f"{system_prompt.strip()}\n\n"
        "[출력 형식 강제]\n"
        "- 설명, 인사말, 마크다운 코드펜스(```)를 절대 붙이지 말고 변환된 결과 텍스트만 출력해."
    )

    for idx, chunk in enumerate(chunks):
        messages: list[dict[str, str]] = [{"role": "system", "content": base_system}]
        if before_example.strip() and after_example.strip():
            messages.append({"role": "user", "content": before_example.strip()})
            messages.append({"role": "assistant", "content": after_example.strip()})

        if idx == 0:
            user_content = chunk
        else:
            prev_tail = "\n".join(outputs[-1].splitlines()[-3:])
            user_content = (
                f"[이어서 변환 — 직전 출력의 마지막 줄 참고 (순번·id가 있다면 바로 이어서 증가시켜 주세요)]\n"
                f"{prev_tail}\n\n"
                f"[변환할 다음 입력]\n{chunk}"
            )
        messages.append({"role": "user", "content": user_content})

        reply = await client.chat_completion(
            messages=messages,
            model=model,
            temperature=0.1,
        )
        outputs.append(_strip_code_fence(reply))

    final_output = "\n".join(o for o in outputs if o != "")
    return {
        "output": final_output,
        "total_lines": total_lines,
        "output_lines": len(final_output.split("\n")) if final_output else 0,
        "chunk_count": len(chunks),
    }
