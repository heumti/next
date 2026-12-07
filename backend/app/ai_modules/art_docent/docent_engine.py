import json
import re
from typing import Any, Optional

from app.core.openai_client import get_openai_client

STYLE_PROMPTS: dict[str, dict[str, str]] = {
    "docent": {
        "label": "미술관 도슨트 상세 해설",
        "instruction": (
            "미술관 전문 도슨트처럼 관람객에게 친절하고 깊이 있게 그림을 해설해 주세요. "
            "작품의 첫인상과 핵심 주제, 구도·색채·빛의 표현 기법, 그리고 감상할 때 놓치지 말아야 할 핵심 포인트를 담아 주세요."
        ),
    },
    "easy": {
        "label": "어린이·입문자 쉬운 설명",
        "instruction": (
            "미술에 익숙하지 않은 사람이나 어린이도 쉽고 재미있게 이해할 수 있도록 "
            "어려운 전문 용어를 피하고 일상적인 비유를 사용해 다정하게 설명해 주세요."
        ),
    },
    "story": {
        "label": "그림 속 스토리텔링",
        "instruction": (
            "그림 속 장면을 한 편의 짧은 이야기처럼 생생하게 묘사해 주세요. "
            "화면 속 인물이나 풍경이 전하는 감정과 그 순간의 분위기를 문학적으로 풀어내 주세요."
        ),
    },
    "expert": {
        "label": "미술사·기법 심층 분석",
        "instruction": (
            "미술사학자의 관점에서 사조적 의의, 조형 원리(구도·명암·색채 대비·붓터치), "
            "도상학적 상징과 역사적 맥락을 체계적으로 분석해 주세요."
        ),
    },
}


def _has_hangul(text: str) -> bool:
    return bool(re.search(r"[가-힣]", text or ""))


def _parse_sections_from_text(raw_text: str) -> list[dict[str, str]]:
    """Parse structured JSON or markdown sections from vision model output."""
    cleaned = (raw_text or "").strip()
    if not cleaned:
        return []

    # Try JSON extraction first
    json_match = re.search(r"\{[\s\S]*\}", cleaned)
    if json_match:
        try:
            parsed = json.loads(json_match.group(0))
            if isinstance(parsed, dict) and isinstance(parsed.get("sections"), list):
                secs = []
                for s in parsed["sections"]:
                    if isinstance(s, dict) and s.get("title") and s.get("content"):
                        secs.append(
                            {
                                "title": str(s["title"]).strip(),
                                "content": str(s["content"]).strip(),
                            }
                        )
                if secs:
                    return secs
        except Exception:
            pass

    # Fallback: split by markdown headings (### / ## / 1. ...)
    sections: list[dict[str, str]] = []
    current_title = "AI 그림 해설"
    current_lines: list[str] = []

    for line in cleaned.splitlines():
        stripped = line.strip()
        heading_match = re.match(r"^(?:#{1,4}\s*|\*\*)(.+?)(?:\*\*)?:?$", stripped)
        if heading_match and len(heading_match.group(1).strip()) <= 40:
            if current_lines:
                sections.append(
                    {"title": current_title, "content": "\n".join(current_lines).strip()}
                )
                current_lines = []
            current_title = heading_match.group(1).strip().strip("*")
        else:
            if stripped:
                current_lines.append(stripped)

    if current_lines:
        sections.append(
            {"title": current_title, "content": "\n".join(current_lines).strip()}
        )

    return sections or [{"title": "AI 그림 해설", "content": cleaned}]


def _build_mock_explanation(
    artwork: Optional[dict[str, Any]],
    custom_title: Optional[str],
    style: str,
    question: Optional[str],
    provider: str,
    vision_model: str,
) -> dict[str, Any]:
    style_meta = STYLE_PROMPTS.get(style, STYLE_PROMPTS["docent"])
    title = (
        artwork["title_ko"]
        if artwork
        else (custom_title or "업로드한 그림")
    )
    artist_line = (
        f"{artwork['artist_ko']} ({artwork['year']}, {artwork['movement']})"
        if artwork
        else "사용자 업로드 이미지"
    )
    summary_hint = (
        artwork["summary_hint"]
        if artwork
        else "이미지의 주요 피사체, 색상 조화, 배경 구도와 분위기 요소들이 자연스럽게 어우러진 장면입니다."
    )

    if style == "easy":
        intro = (
            f"「{title}」은(는) {artist_line}의 작품이에요. {summary_hint} "
            f"그림의 중심을 먼저 바라본 뒤 주변의 색감과 표정을 천천히 따라가면 훨씬 재미있게 감상할 수 있습니다."
        )
    elif style == "story":
        intro = (
            f"「{title}」의 화면 안으로 한 걸음 들어가 보면, {summary_hint} "
            f"마치 시간이 잠시 멈춘 듯한 고요함과 깊은 감정이 눈앞에 펼쳐지는 듯한 인상을 줍니다."
        )
    elif style == "expert":
        intro = (
            f"「{title}」({artist_line})은(는) 조형적 완성도와 시대적 미학이 집약된 작품입니다. {summary_hint}"
        )
    else:
        intro = (
            f"안녕하세요, AI 도슨트입니다. 지금 감상하고 계신 작품은 {artist_line}의 「{title}」입니다. {summary_hint}"
        )

    sections = [
        {
            "title": "작품 한눈에 보기",
            "content": intro,
        },
        {
            "title": "구도와 색채 · 표현 기법",
            "content": (
                f"[{provider.upper()} · {vision_model} 비전 분석] "
                f"화면의 시선 유도 구도와 명암 대비가 명확하며, 전경과 배경의 색채 온도가 조화를 이루어 "
                f"주제부의 입체감과 감정선을 또렷하게 드러냅니다."
            ),
        },
        {
            "title": "핵심 감상 포인트",
            "content": (
                f"• 해설 스타일: {style_meta['label']}\n"
                f"• 소장/출처: {artwork['museum'] if artwork else '사용자 직접 업로드 이미지'}\n"
                "• 세부 묘사와 빛의 방향, 배경에 담긴 상징적 요소를 함께 살펴보시면 작품의 깊이를 더욱 풍부하게 느끼실 수 있습니다."
            ),
        },
    ]

    if question and question.strip():
        sections.append(
            {
                "title": f"질문에 대한 답변: {question.strip()}",
                "content": (
                    f"「{title}」에서 문의하신 \"{question.strip()}\" 부분을 비전 모델({vision_model})로 살펴보면, "
                    f"작가는 화면의 시선 집중 구도와 명암·색채 배치를 통해 해당 요소가 작품 전체의 핵심 정서를 이끌도록 의도했습니다."
                ),
            }
        )

    full_text = "\n\n".join(f"### {s['title']}\n{s['content']}" for s in sections)
    return {
        "explanation": full_text,
        "sections": sections,
        "provider": provider,
        "vision_model": vision_model,
        "style": style,
        "style_label": style_meta["label"],
        "artwork": artwork,
        "custom_title": custom_title,
        "question": (question or "").strip(),
    }


async def explain_artwork_with_vision(
    *,
    image_data_url: str,
    artwork: Optional[dict[str, Any]] = None,
    custom_title: Optional[str] = None,
    style: str = "docent",
    question: Optional[str] = None,
) -> dict[str, Any]:
    client = get_openai_client()
    style_key = style if style in STYLE_PROMPTS else "docent"
    style_meta = STYLE_PROMPTS[style_key]

    artwork_context = ""
    if artwork:
        artwork_context = (
            f"참고 작품 정보: 제목 '{artwork['title_ko']} ({artwork['title_en']})', "
            f"작가 '{artwork['artist_ko']} ({artwork['artist_en']})', "
            f"제작연도 '{artwork['year']}', 사조 '{artwork['movement']}', 소장처 '{artwork['museum']}'."
        )
    elif custom_title:
        artwork_context = f"사용자가 지정한 그림 제목: '{custom_title}'."

    question_block = (
        f"\n사용자 추가 질문: {question.strip()}\n추가 질문에 대한 답변 섹션도 반드시 포함해 주세요."
        if question and question.strip()
        else ""
    )

    is_paligemma = "paligemma" in client.vision_model.lower()
    if is_paligemma:
        # Concise vision prompt tailored for PaliGemma VLM
        vision_prompt = (
            "Describe this painting in detail: subjects, colors, composition, lighting, mood, and artistic style."
            + (f" Artwork: {artwork['title_en']} by {artwork['artist_en']}." if artwork else "")
            + (f" User question: {question.strip()}" if question and question.strip() else "")
        )
        system_prompt = None
    else:
        system_prompt = (
            "당신은 세계 명화와 다양한 그림을 분석해 설명해 주는 전문 한국어 AI 도슨트입니다.\n"
            f"{style_meta['instruction']}\n"
            "반드시 한국어로 답변하고, 아래 3개(추가 질문이 있으면 4개) 마크다운 소제목 형식으로 구조화해 주세요:\n"
            "### 작품 한눈에 보기\n"
            "### 구도와 색채 · 표현 기법\n"
            "### 핵심 감상 포인트\n"
            "(추가 질문이 있다면 ### 질문에 대한 답변 추가)"
        )
        vision_prompt = (
            "첨부된 이미지를 자세히 관찰하고 풍부하고 정확하게 설명해 주세요.\n"
            f"{artwork_context}{question_block}"
        ).strip()

    vision_res = await client.vision_completion(
        prompt=vision_prompt,
        image_data_url=image_data_url,
        system_prompt=system_prompt,
        temperature=0.5,
        max_tokens=1200,
    )

    if vision_res.get("is_mock"):
        return _build_mock_explanation(
            artwork=artwork,
            custom_title=custom_title,
            style=style_key,
            question=question,
            provider=vision_res["provider"],
            vision_model=vision_res["vision_model"],
        )

    raw_text = (vision_res.get("text") or "").strip()

    # If PaliGemma returned an English-only visual caption, enrich it into structured Korean docent text
    if is_paligemma and raw_text and not _has_hangul(raw_text):
        try:
            enriched = await client.chat_completion(
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "당신은 미술관 한국어 AI 도슨트입니다. "
                            "PaliGemma 비전 모델이 그림을 관찰한 영문 설명을 바탕으로 자연스럽고 풍부한 한국어 그림 해설을 작성하세요.\n"
                            f"해설 스타일: {style_meta['instruction']}\n"
                            "소제목(### 작품 한눈에 보기, ### 구도와 색채 · 표현 기법, ### 핵심 감상 포인트)으로 구성해 주세요."
                        ),
                    },
                    {
                        "role": "user",
                        "content": (
                            f"{artwork_context}\n"
                            f"PaliGemma 비전 관찰 결과:\n{raw_text}\n"
                            f"{question_block}"
                        ),
                    },
                ],
                temperature=0.6,
            )
            if enriched and enriched.strip():
                raw_text = (
                    f"{enriched.strip()}\n\n"
                    f"### PaliGemma 원문 시각 관찰\n{raw_text}"
                )
        except Exception:
            # Keep raw PaliGemma description cleanly if text enrichment is unavailable
            pass

    sections = _parse_sections_from_text(raw_text)
    return {
        "explanation": raw_text,
        "sections": sections,
        "provider": vision_res["provider"],
        "vision_model": vision_res["vision_model"],
        "style": style_key,
        "style_label": style_meta["label"],
        "artwork": artwork,
        "custom_title": custom_title,
        "question": (question or "").strip(),
    }
