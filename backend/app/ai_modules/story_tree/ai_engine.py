import difflib
import hashlib
import json
import re
from typing import Optional

from app.core.config import get_settings
from app.core.openai_client import get_openai_client

SIMILARITY_THRESHOLD = 0.82
MIN_EXPANDABLE_NORM_LEN = 5
MAX_EXPANDABLE_CHAR_LEN = 420


def resolve_story_text_model(client) -> Optional[str]:
    """Resolve text LLM for AI Storybook Studio story expansion (custom -> solar-open-100b)."""
    if getattr(client, "provider", None) == "custom":
        return get_settings().CUSTOM_AI_STORY_MODEL.strip() or "solar-open-100b"
    return getattr(client, "default_model", None)

_MOCK_EXPANSION_TEMPLATES = [
    (
        "그 찰나 주위의 정적이 한층 짙어졌다.{note}"
        "인물은 숨을 낮추며 시야 끝의 미세한 움직임을 놓치지 않으려 애썼고, "
        "\"아직 끝나지 않았어. 저 너머에 분명 답이 있을 거야.\"라고 조용히 다짐했다."
    ),
    (
        "차갑게 스치는 공기가 귓가를 흔들며 장면의 긴장감을 끌어올렸다.{note}"
        "손끝에 전해지는 감촉은 오래된 기억의 한 조각을 떠올리게 했고, "
        "잠시 망설이던 발걸음은 결국 새로운 선택을 향해 앞으로 내디뎌졌다."
    ),
    (
        "희미한 그림자 사이로 예상치 못한 단서가 천천히 윤곽을 드러냈다.{note}"
        "\"잠깐, 방금 지나친 흔적을 다시 봐야 해.\" 낮은 목소리가 공간을 가르며 "
        "이야기는 한 걸음 더 깊은 국면으로 접어들었다."
    ),
    (
        "멀리서 울려 퍼진 낮은 울림이 인물들의 표정을 순식간에 굳게 만들었다.{note}"
        "서로의 시선이 교차하는 짧은 침묵 속에서, 지금까지 감춰져 있던 진실의 실마리가 "
        "선명한 장면 묘사와 함께 모습을 드러내기 시작했다."
    ),
]


def normalize_sentence(text: str) -> str:
    cleaned = (text or "").strip().lower()
    # Remove punctuation, quotes, brackets, and whitespace for semantic/surface comparison
    cleaned = re.sub(r"[\s\"'`“”‘’.,!?…·\-—:;()\[\]{}]+", "", cleaned)
    return cleaned


def _char_bigrams(s: str) -> set[str]:
    if len(s) < 2:
        return {s} if s else set()
    return {s[i : i + 2] for i in range(len(s) - 1)}


def sentence_similarity(a: str, b: str) -> float:
    na = normalize_sentence(a)
    nb = normalize_sentence(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0

    seq_ratio = difflib.SequenceMatcher(None, na, nb).ratio()
    bg_a = _char_bigrams(na)
    bg_b = _char_bigrams(nb)
    union = bg_a | bg_b
    jaccard = len(bg_a & bg_b) / len(union) if union else 0.0
    return max(seq_ratio, jaccard)


def find_similar_sentence(
    candidate: str,
    pool: list[str],
    threshold: float = SIMILARITY_THRESHOLD,
) -> Optional[str]:
    cand_norm = normalize_sentence(candidate)
    if not cand_norm:
        return None
    for existing in pool:
        if sentence_similarity(candidate, existing) >= threshold:
            return existing
    return None


def check_sentence_expandability(
    sentence: str,
    used_sentences: list[str],
    current_round_seen: list[str],
) -> tuple[bool, Optional[str]]:
    raw = (sentence or "").strip()
    norm = normalize_sentence(raw)

    if len(norm) < MIN_EXPANDABLE_NORM_LEN:
        return False, "문장이 너무 짧거나 의미 단위가 부족하여 확장을 중단했습니다."

    if len(raw) >= MAX_EXPANDABLE_CHAR_LEN:
        return False, "이미 충분히 상세하게 서술되어 더 이상의 확장이 어렵습니다."

    if find_similar_sentence(raw, used_sentences, threshold=SIMILARITY_THRESHOLD):
        return (
            False,
            "기존에 이미 사용(확장)된 문장과 동일하거나 유사하여 중복 확장을 막았습니다.",
        )

    if find_similar_sentence(raw, current_round_seen, threshold=SIMILARITY_THRESHOLD):
        return (
            False,
            "현재 문서 내 앞선 문장과 동일하거나 유사하여 중복 확장을 막았습니다.",
        )

    return True, None


def summarize_line(text: str, max_len: int = 42) -> str:
    cleaned = re.sub(r"\s+", " ", (text or "").strip())
    if not cleaned:
        return "제목 없는 장면"
    first_sentence = re.split(r"(?<=[.!?。])\s+", cleaned)[0]
    if len(first_sentence) <= max_len:
        return first_sentence
    return first_sentence[: max_len - 1].rstrip() + "…"


def split_into_sentences(text: str) -> list[str]:
    normalized = (text or "").replace("\r\n", "\n").strip()
    if not normalized:
        return []
    parts = [
        s.strip()
        for s in re.split(r"(?<=[.!?。])\s+|\n+", normalized)
        if s.strip()
    ]
    return parts


def _split_rule_based(text: str, mode: str = "auto") -> list[dict[str, str]]:
    normalized = text.replace("\r\n", "\n").strip()
    if not normalized:
        return []

    raw_chunks: list[str] = []

    if mode == "paragraph":
        raw_chunks = [p.strip() for p in re.split(r"\n\s*\n+", normalized) if p.strip()]
    elif mode == "sentence":
        raw_chunks = split_into_sentences(normalized)
    else:
        paragraphs = [p.strip() for p in re.split(r"\n\s*\n+", normalized) if p.strip()]
        if len(paragraphs) >= 2:
            raw_chunks = paragraphs
        else:
            lines = [ln.strip() for ln in normalized.split("\n") if ln.strip()]
            if len(lines) >= 2:
                raw_chunks = lines
            else:
                sentences = split_into_sentences(normalized)
                if len(sentences) <= 3:
                    raw_chunks = sentences
                else:
                    raw_chunks = [
                        " ".join(sentences[i : i + 2])
                        for i in range(0, len(sentences), 2)
                    ]

    return [
        {
            "title": summarize_line(chunk),
            "story_text": chunk,
        }
        for chunk in raw_chunks
        if chunk
    ]


def _extract_json_block(raw: str) -> Optional[dict]:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                return None
    return None


async def split_story_text(text: str, mode: str = "auto") -> list[dict[str, str]]:
    if mode != "ai" or get_settings().OPENAI_MOCK_MODE:
        return _split_rule_based(text, mode="auto" if mode == "ai" else mode)

    client = get_openai_client()
    raw = await client.chat_completion(
        model=resolve_story_text_model(client),
        messages=[
            {
                "role": "system",
                "content": (
                    "당신은 스토리 편집자입니다. 입력된 초안 텍스트를 사건·흐름 단위로 나누어 "
                    "JSON 형식으로만 응답하세요: "
                    '{"segments": [{"title": "한 줄 요약", "story_text": "분리된 본문"}]}'
                ),
            },
            {"role": "user", "content": text},
        ],
        temperature=0.3,
    )
    parsed = _extract_json_block(raw)
    if parsed and isinstance(parsed.get("segments"), list):
        valid = []
        for item in parsed["segments"]:
            if isinstance(item, dict) and str(item.get("story_text", "")).strip():
                body = str(item["story_text"]).strip()
                title = str(item.get("title") or "").strip() or summarize_line(body)
                valid.append({"title": title[:200], "story_text": body})
        if valid:
            return valid

    return _split_rule_based(text, mode="auto")


async def expand_single_sentence_guarded(
    sentence: str,
    used_sentences: list[str],
    current_round_seen: list[str],
    document_context: str = "",
    user_prompt: Optional[str] = None,
    reference_context: str = "",
    sentence_note: Optional[str] = None,
    force_allow_reexpand: bool = False,
) -> dict:
    """Guard against duplicate/similar/already-used/unexpandable sentences before & after AI call."""
    if not force_allow_reexpand:
        can_expand, reason = check_sentence_expandability(
            sentence, used_sentences, current_round_seen
        )
        if not can_expand:
            return {"can_expand": False, "reason": reason, "expanded_text": ""}
    elif len(normalize_sentence(sentence)) < MIN_EXPANDABLE_NORM_LEN:
        return {
            "can_expand": False,
            "reason": "문장이 너무 짧거나 의미 단위가 부족하여 확장을 중단했습니다.",
            "expanded_text": "",
        }

    settings = get_settings()
    prompt_note = (user_prompt or "").strip()
    ref_note = (reference_context or "").strip()
    item_note = (sentence_note or "").strip()

    if settings.OPENAI_MOCK_MODE:
        # Pick a template deterministically by sentence + note + reference hash
        seed_str = f"{sentence}|{item_note}|{ref_note}"
        digest = int(hashlib.sha256(seed_str.encode("utf-8")).hexdigest()[:8], 16)
        template = _MOCK_EXPANSION_TEMPLATES[digest % len(_MOCK_EXPANSION_TEMPLATES)]
        note_clause = f" 특히 '{prompt_note}'의 결을 살려 " if prompt_note else " "
        addition = template.format(note=note_clause)

        if ref_note:
            # Extract concise reference snippet to weave directly into expanded narrative
            ref_snippet = summarize_line(ref_note.replace("\n", " / "), max_len=200)
            addition = (
                f"관련 배경({ref_snippet})이 자연스럽게 겹쳐지며 장면의 의미가 깊어졌다. "
                f"{addition}"
            )

        if item_note:
            # Weave the sentence-specific 비고 (detail note) prominently right after the anchor
            note_snippet = summarize_line(item_note.replace("\n", " "), max_len=200)
            addition = (
                f"자세히 살펴보니 {note_snippet}라는 특징이 또렷하게 드러났다. "
                f"{addition}"
            )

        # Ensure the newly added sentences themselves do not duplicate already-used sentences
        add_sentences = split_into_sentences(addition)
        unique_add = [
            s
            for s in add_sentences
            if not find_similar_sentence(s, used_sentences + current_round_seen + [sentence])
        ]
        if not unique_add:
            anchor = summarize_line(sentence, max_len=18).rstrip("….")
            tail_src = item_note or ref_note
            ref_tail = f" ({summarize_line(tail_src, max_len=60)})" if tail_src else ""
            fallback_addition = (
                f"'{anchor}'의 여운{ref_tail}이 채 가시기도 전에 새로운 세부 정황이 천천히 드러났다. "
                f"인물은 방금 마주한 변화를 곱씹으며 다음 행동을 결정했다."
            )
            if find_similar_sentence(
                fallback_addition, used_sentences + current_round_seen + [sentence]
            ):
                return {
                    "can_expand": False,
                    "reason": "더 이상 중복 없는 새로운 문장으로 확장하기 어렵습니다.",
                    "expanded_text": "",
                }
            unique_add = split_into_sentences(fallback_addition)

        expanded_body = f"{sentence.strip()} " + " ".join(unique_add)
        return {"can_expand": True, "reason": None, "expanded_text": expanded_body}

    client = get_openai_client()
    used_preview = (
        "\n".join(f"- {u}" for u in (used_sentences + current_round_seen)[-12:])
        if (used_sentences or current_round_seen)
        else "없음"
    )
    ref_block = ref_note[:3000] if ref_note else "없음"
    note_block = item_note[:1500] if item_note else "없음"
    raw = await client.chat_completion(
        model=resolve_story_text_model(client),
        messages=[
            {
                "role": "system",
                "content": (
                    "당신은 한국어 스토리 확장 편집자입니다. 주어진 단일 문장을 바탕으로 "
                    "문장별 비고(세부 설정·속성·정체·크기 등)와 관련 참고 정보(인물 설정·세계관·배경 지식·사건 단서 등)를 "
                    "자연스럽게 녹여 2~3문장으로 확장하세요.\n"
                    "중요 제약사항:\n"
                    "1) 이미 사용된 문장 목록과 동일하거나 유사한 문장을 절대 반복 생성하지 마세요.\n"
                    "2) 문장별 비고가 주어졌다면 해당 비고의 구체적 속성·정보를 최우선으로 반영하세요. "
                    "원문 표현과 비고 사이에 세부 설정 보완·차이가 있다면(예: 원문 '작은 상자' vs 비고 '장난감 상자이고 크기가 크다') "
                    "비고의 설정을 중심으로 자연스럽게 묘사·확장하세요.\n"
                    "3) 관련 참고 정보가 주어졌다면 사실 관계와 설정을 정확히 반영하세요.\n"
                    "4) 문장이 이미 완결적이거나 더 이상 자연스럽고 의미 있는 확장이 어렵다면 "
                    "억지로 늘리지 말고 can_expand를 false로 반환하세요.\n"
                    '반드시 JSON으로만 응답하세요: '
                    '{"can_expand": true, "reason": "", "expanded_text": "확장된 문장들"}'
                ),
            },
            {
                "role": "user",
                "content": (
                    f"전체 문서 맥락:\n{document_context[:1500]}\n\n"
                    f"프로젝트 공통 참고 정보:\n{ref_block}\n\n"
                    f"이미 사용된 문장 목록 (중복/유사 금지):\n{used_preview}\n\n"
                    f"확장 대상 문장:\n{sentence}\n\n"
                    f"이 문장의 비고 (최우선 반영 정보):\n{note_block}\n\n"
                    f"추가 요청사항: {prompt_note or '생생한 묘사와 자연스러운 전개를 덧붙이세요.'}"
                ),
            },
        ],
    )
    parsed = _extract_json_block(raw)
    if parsed is not None:
        if parsed.get("can_expand") is False:
            return {
                "can_expand": False,
                "reason": str(parsed.get("reason") or "더 이상 의미 있는 확장이 어렵습니다."),
                "expanded_text": "",
            }
        expanded_body = str(parsed.get("expanded_text") or "").strip()
    else:
        expanded_body = raw.strip()

    if not expanded_body or sentence_similarity(sentence, expanded_body) >= 0.92:
        return {
            "can_expand": False,
            "reason": "더 이상 의미 있는 새로운 확장이 어려워 확장을 중단했습니다.",
            "expanded_text": "",
        }

    # Filter out any individual generated sentence that duplicates already-used sentences
    gen_sentences = split_into_sentences(expanded_body)
    existing_pool = used_sentences + current_round_seen
    filtered: list[str] = []
    for gs in gen_sentences:
        # Keep the original anchor if AI included it once, but drop duplicates of other used sentences
        if sentence_similarity(gs, sentence) >= 0.92:
            if not any(sentence_similarity(gs, prev) >= 0.92 for prev in filtered):
                filtered.append(gs)
            continue
        if find_similar_sentence(gs, existing_pool + filtered):
            continue
        filtered.append(gs)

    final_text = " ".join(filtered).strip()
    if not final_text or sentence_similarity(sentence, final_text) >= 0.92:
        return {
            "can_expand": False,
            "reason": "중복/유사 문장을 제외하면 추가 확장 내용이 없어 확장을 중단했습니다.",
            "expanded_text": "",
        }

    return {"can_expand": True, "reason": None, "expanded_text": final_text}


async def generate_expanded_story(
    base_text: str,
    lineage_context: list[str],
    user_prompt: Optional[str] = None,
    reference_context: str = "",
) -> dict[str, str]:
    settings = get_settings()
    prompt_note = (user_prompt or "").strip()
    ref_note = (reference_context or "").strip()

    if settings.OPENAI_MOCK_MODE:
        extra_clause = f" 특히 '{prompt_note}'의 분위기를 살려 " if prompt_note else " "
        ref_sentence = (
            f"관련 정보({summarize_line(ref_note.replace(chr(10), ' / '), max_len=200)})가 장면 속에 자연스럽게 반영되었다. "
            if ref_note
            else ""
        )
        expanded_body = (
            f"{base_text}\n\n"
            f"{ref_sentence}"
            f"그 순간 주변의 공기가 미세하게 흔들렸다.{extra_clause}"
            f"인물은 숨을 고르며 눈앞의 장면을 찬찬히 살폈고, "
            f"\"여기서 멈출 수는 없어. 분명 무언가 더 숨겨져 있을 거야.\"라고 낮게 중얼거렸다. "
            f"발걸음을 옮길 때마다 새로운 단서와 긴장감이 이야기의 결을 한층 깊게 채워 나갔다."
        )
        title = (
            summarize_line(f"[확장] {prompt_note or base_text}")
            if prompt_note
            else summarize_line(f"[확장] {base_text}")
        )
        return {"title": title, "story_text": expanded_body}

    client = get_openai_client()
    context_str = "\n".join(f"- {c}" for c in lineage_context[-4:]) if lineage_context else "없음"
    ref_block = ref_note[:3000] if ref_note else "없음"
    user_instruction = (
        f"이전 흐름 맥락:\n{context_str}\n\n"
        f"관련 참고 정보 (반드시 반영):\n{ref_block}\n\n"
        f"현재 이야기 본문:\n{base_text}\n\n"
        f"추가 요청사항: {prompt_note or '생생한 묘사, 인물 감정, 자연스러운 대사와 다음 전개를 덧붙여 풍성하게 확장하세요.'}"
    )
    raw = await client.chat_completion(
        model=resolve_story_text_model(client),
        messages=[
            {
                "role": "system",
                "content": (
                    "당신은 한국어 소설가입니다. 주어진 이야기의 흐름을 유지하면서 "
                    "묘사, 대사, 정황을 자연스럽게 덧붙여 더 풍성하고 긴 이야기로 확장하세요. "
                    '반드시 JSON으로만 응답하세요: {"title": "한 줄 요약(30자 이내)", "story_text": "확장된 이야기 본문"}'
                ),
            },
            {"role": "user", "content": user_instruction},
        ],
    )
    parsed = _extract_json_block(raw)
    if parsed and str(parsed.get("story_text", "")).strip():
        body = str(parsed["story_text"]).strip()
        title = str(parsed.get("title") or "").strip() or summarize_line(body)
        return {"title": title[:200], "story_text": body}
    body = raw.strip() or base_text
    return {"title": summarize_line(body), "story_text": body}


async def generate_modified_story(
    base_text: str,
    lineage_context: list[str],
    user_prompt: str,
) -> dict[str, str]:
    settings = get_settings()
    prompt_note = user_prompt.strip()

    if settings.OPENAI_MOCK_MODE:
        modified_body = (
            f"[{prompt_note} 방향으로 재작성] {base_text}\n\n"
            f"이전과는 사뭇 다른 결이 장면 전체에 스며들었다. "
            f"'{prompt_note}'라는 전환점을 기점으로 인물의 표정과 말투가 선명하게 달라졌고, "
            f"장면의 초점은 예상치 못한 감정의 진폭으로 재구성되었다."
        )
        return {
            "title": summarize_line(f"[변경] {prompt_note}"),
            "story_text": modified_body,
        }

    client = get_openai_client()
    context_str = "\n".join(f"- {c}" for c in lineage_context[-4:]) if lineage_context else "없음"
    raw = await client.chat_completion(
        model=resolve_story_text_model(client),
        messages=[
            {
                "role": "system",
                "content": (
                    "당신은 한국어 스토리 각색 전문가입니다. 사용자의 변경 지시에 따라 "
                    "현재 노드의 톤, 분위기, 사건 전개를 자연스럽게 다시 작성하세요. "
                    '반드시 JSON으로만 응답하세요: {"title": "한 줄 요약(30자 이내)", "story_text": "변경된 이야기 본문"}'
                ),
            },
            {
                "role": "user",
                "content": (
                    f"이전 흐름 맥락:\n{context_str}\n\n"
                    f"원래 본문:\n{base_text}\n\n"
                    f"변경 지시사항:\n{prompt_note}"
                ),
            },
        ],
    )
    parsed = _extract_json_block(raw)
    if parsed and str(parsed.get("story_text", "")).strip():
        body = str(parsed["story_text"]).strip()
        title = str(parsed.get("title") or "").strip() or summarize_line(body)
        return {"title": title[:200], "story_text": body}
    body = raw.strip() or base_text
    return {"title": summarize_line(body), "story_text": body}


async def generate_modified_and_expanded_story(
    base_text: str,
    lineage_context: list[str],
    user_prompt: str,
    reference_context: str = "",
) -> dict[str, str]:
    settings = get_settings()
    prompt_note = user_prompt.strip()
    ref_note = (reference_context or "").strip()

    if settings.OPENAI_MOCK_MODE:
        ref_line = (
            f"관련 참고 정보({summarize_line(ref_note.replace(chr(10), ' / '), max_len=80)})를 토대로 "
            if ref_note
            else ""
        )
        branch_body = (
            f"[{prompt_note} 반영 분기 확장]\n"
            f"{base_text}\n\n"
            f"그러나 이야기는 곧 {ref_line}'{prompt_note}'의 방향으로 급격히 선회했다. "
            f"\"잠깐, 방금 그 소리 들었어? 우리가 알던 이야기가 완전히 뒤집히고 있어!\" "
            f"긴박한 대사가 오가는 사이, 숨겨져 있던 배경과 새로운 사건의 실마리가 "
            f"구체적인 장면 묘사와 함께 길고 선명하게 펼쳐지기 시작했다."
        )
        return {
            "title": summarize_line(f"[변경확장] {prompt_note}"),
            "story_text": branch_body,
        }

    client = get_openai_client()
    context_str = "\n".join(f"- {c}" for c in lineage_context[-4:]) if lineage_context else "없음"
    ref_block = ref_note[:3000] if ref_note else "없음"
    raw = await client.chat_completion(
        model=resolve_story_text_model(client),
        messages=[
            {
                "role": "system",
                "content": (
                    "당신은 인터랙티브 스토리 작가입니다. 사용자의 변경 지시(프롬프트/키워드)와 관련 참고 정보를 반영해 "
                    "기존 내용의 방향이나 분위기를 전환하면서, 동시에 세부 묘사와 대사를 풍부하게 덧붙여 "
                    "더 긴 분기 이야기로 확장하세요. "
                    '반드시 JSON으로만 응답하세요: {"title": "한 줄 요약(30자 이내)", "story_text": "변경 후 확장된 본문"}'
                ),
            },
            {
                "role": "user",
                "content": (
                    f"이전 흐름 맥락:\n{context_str}\n\n"
                    f"관련 참고 정보 (반드시 반영):\n{ref_block}\n\n"
                    f"기준 노드 본문:\n{base_text}\n\n"
                    f"변경 및 확장 지시사항:\n{prompt_note}"
                ),
            },
        ],
    )
    parsed = _extract_json_block(raw)
    if parsed and str(parsed.get("story_text", "")).strip():
        body = str(parsed["story_text"]).strip()
        title = str(parsed.get("title") or "").strip() or summarize_line(body)
        return {"title": title[:200], "story_text": body}
    body = raw.strip() or base_text
    return {"title": summarize_line(body), "story_text": body}


STAGE_LABELS = {
    0: "원문 (0단계)",
    1: "1단계 확장 · 지역·시간·배경 묘사",
    2: "2단계 확장 · 인물·감정·대사 심화",
    3: "3단계 확장 · 전개·전환·여운 완성",
}


def _content_tokens(text: str) -> set[str]:
    return set(re.findall(r"[가-힣a-zA-Z0-9]{2,}", (text or "").lower()))


def is_near_duplicate(
    candidate: str,
    existing_pool: list[str],
    sim_threshold: float = 0.72,
    token_threshold: float = 0.65,
) -> bool:
    """Detect identical or near-identical repeated sentences across stages."""
    cand_norm = normalize_sentence(candidate)
    if len(cand_norm) < 4:
        return True
    cand_tokens = _content_tokens(candidate)

    for existing in existing_pool:
        if sentence_similarity(candidate, existing) >= sim_threshold:
            return True
        if len(cand_tokens) >= 3:
            ex_tokens = _content_tokens(existing)
            if len(ex_tokens) >= 3:
                union_len = len(cand_tokens | ex_tokens)
                overlap = len(cand_tokens & ex_tokens) / union_len if union_len else 0.0
                if overlap >= token_threshold:
                    return True
    return False


def _generate_mock_stage_sentences(
    stage: int,
    base_sentences: list[str],
    location_info: str,
    time_info: str,
    related_info: str,
    project_references_context: str,
) -> list[str]:
    loc = location_info.strip() or "낯설지만 생생한 현장의 공간"
    t_info = time_info.strip() or "고요한 시간이 흐르는 순간"
    rel = related_info.strip()
    ref_summary = summarize_line(
        (rel or project_references_context or "").replace("\n", " / "),
        max_len=120,
    )
    first_anchor = summarize_line(base_sentences[0] if base_sentences else "", max_len=32)

    if stage == 1:
        s1 = (
            f"{t_info}의 빛과 그림자가 {loc} 구석구석에 천천히 내려앉으며 "
            f"공기의 결까지 선명하게 달라졌다."
        )
        s2 = (
            f"주변을 감싸는 소리와 냄새 속에서 '{first_anchor}'로 시작된 장면은 "
            f"한층 입체적인 공간감과 현장감을 갖추어 나갔다."
        )
        return [s1, s2]

    if stage == 2:
        if ref_summary:
            s1 = (
                f"특히 {ref_summary}라는 배경이 인물들의 시선과 행동에 고스란히 스며들며 "
                f"서로의 의도가 뚜렷하게 교차했다."
            )
        else:
            s1 = (
                "인물은 잠시 숨을 고른 뒤 손끝의 떨림을 감추며 눈앞의 단서를 차분히 되짚어 보았다."
            )
        s2 = (
            f"\"지금 {loc}에서 벌어지는 이 변화는 우연이 아니야.\" "
            f"낮게 울린 목소리가 정적을 가르며 인물의 결심이 분명해졌다."
        )
        return [s1, s2]

    # Stage 3
    s1 = (
        f"이윽고 {t_info}의 절정에 다다르자 예상치 못한 전환점이 열리며 "
        f"그동안 숨겨져 있던 이야기의 핵심 실마리가 수면 위로 떠올랐다."
    )
    s2 = (
        f"마침내 발걸음을 내디딘 순간, {loc} 너머로 새로운 국면이 펼쳐지며 "
        f"깊고 오래 남는 여운으로 이야기가 완성되었다."
    )
    return [s1, s2]


async def auto_expand_story_stages(
    source_text: str,
    location_info: str = "",
    time_info: str = "",
    related_info: str = "",
    project_references_context: str = "",
    target_stages: int = 3,
) -> dict:
    """Automatically expand a story up to target_stages (default 3) using location/time/related info,
    removing identical or near-identical repetitive sentences across all stages.
    """
    stages_limit = max(1, min(3, int(target_stages or 3)))
    loc = (location_info or "").strip()
    t_info = (time_info or "").strip()
    rel = (related_info or "").strip()
    proj_ref = (project_references_context or "").strip()

    staged_sentences: list[dict] = []
    accepted_texts: list[str] = []
    removed_duplicates: list[str] = []

    # Stage 0: Original sentences (also deduplicate near-identical lines in user draft)
    raw_base_sents = split_into_sentences(source_text)
    for sent in raw_base_sents:
        cleaned = sent.strip()
        if not cleaned:
            continue
        if accepted_texts and is_near_duplicate(cleaned, accepted_texts):
            removed_duplicates.append(cleaned)
            continue
        accepted_texts.append(cleaned)
        staged_sentences.append(
            {
                "stage": 0,
                "stage_label": STAGE_LABELS[0],
                "order": len(staged_sentences),
                "text": cleaned,
            }
        )

    settings = get_settings()
    if stages_limit == 1:
        if settings.OPENAI_MOCK_MODE:
            candidates: list[str] = []
            for s_idx in (1, 2, 3):
                candidates.extend(
                    _generate_mock_stage_sentences(
                        stage=s_idx,
                        base_sentences=accepted_texts + candidates,
                        location_info=loc,
                        time_info=t_info,
                        related_info=rel,
                        project_references_context=proj_ref,
                    )
                )
        else:
            client = get_openai_client()
            so_far = "\n".join(f"- {s}" for s in accepted_texts[-18:])
            context_block = "\n".join(
                line
                for line in [
                    f"- 지역 정보: {loc}" if loc else "",
                    f"- 시간 정보: {t_info}" if t_info else "",
                    f"- 관련 정보: {rel}" if rel else "",
                    f"- 프로젝트 참고 자료: {proj_ref[:1500]}" if proj_ref else "",
                ]
                if line
            ) or "- 없음"
            raw = await client.chat_completion(
                model=resolve_story_text_model(client),
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "당신은 한국어 스토리 작가입니다.\n"
                            "주어진 원문 뒤를 자연스럽게 이어 시공간·배경 묘사, 인물의 감정·행동과 대사, 사건의 전개와 여운까지 "
                            "단 한 번에 풍부하게 완성하는 **8~12개의 새로운 문장(2~3문단 분량)**을 작성하세요.\n"
                            "절대 규칙:\n"
                            "1) 원문에 이미 있는 문장이나 말만 바꾼 비슷한 내용, 같은 배경 묘사를 반복하지 마세요.\n"
                            "2) 지역 정보, 시간 정보, 관련 정보가 주어졌다면 이야기에 자연스럽게 녹여 넣으세요.\n"
                            "3) 인물·장소·소품이 자연스럽게 이어지도록 매끄러운 서사를 작성하세요.\n"
                            '4) 반드시 JSON으로만 응답하세요: {"sentences": ["새 문장 1.", "새 문장 2.", ...]}'
                        ),
                    },
                    {
                        "role": "user",
                        "content": (
                            f"제공된 배경 및 관련 정보:\n{context_block}\n\n"
                            f"원문 문장 (중복·유사 반복 절대 금지):\n{so_far}"
                        ),
                    },
                ],
            )
            parsed = _extract_json_block(raw)
            candidates = []
            if parsed and isinstance(parsed.get("sentences"), list):
                for item in parsed["sentences"]:
                    for piece in split_into_sentences(str(item)):
                        if piece.strip():
                            candidates.append(piece.strip())
            else:
                candidates = split_into_sentences(raw)

        for cand in candidates:
            cleaned = cand.strip()
            if not cleaned:
                continue
            if is_near_duplicate(cleaned, accepted_texts):
                removed_duplicates.append(cleaned)
                continue
            accepted_texts.append(cleaned)
            staged_sentences.append(
                {
                    "stage": 1,
                    "stage_label": "글 확장",
                    "order": len(staged_sentences),
                    "text": cleaned,
                }
            )

        return {
            "staged_sentences": staged_sentences,
            "removed_duplicates_count": len(removed_duplicates),
            "removed_duplicates": removed_duplicates[:10],
            "full_text": " ".join(item["text"] for item in staged_sentences),
        }

    stage_goals = {
        1: (
            "1단계(시공간·배경 묘사): 주어진 지역 정보와 시간 정보를 생생하게 반영하여 "
            "장면의 공간, 날씨, 빛, 소리, 분위기를 구체적으로 확장하는 새 문장 2~3개를 작성하세요."
        ),
        2: (
            "2단계(인물·감정·대사 심화): 주어진 관련 정보(인물·사물·설정)를 자연스럽게 녹여 "
            "인물의 내면, 세밀한 행동, 그리고 생동감 있는 대사를 덧붙이는 새 문장 2~3개를 작성하세요."
        ),
        3: (
            "3단계(사건 전개·전환·여운): 앞선 0~2단계 흐름을 자연스럽게 이어받아 "
            "새로운 사건 전개, 발견 또는 전환점과 깊은 여운을 남기는 새 문장 2~3개를 작성하세요."
        ),
    }

    for stage in range(1, stages_limit + 1):
        if settings.OPENAI_MOCK_MODE:
            candidates = _generate_mock_stage_sentences(
                stage=stage,
                base_sentences=accepted_texts,
                location_info=loc,
                time_info=t_info,
                related_info=rel,
                project_references_context=proj_ref,
            )
        else:
            client = get_openai_client()
            so_far = "\n".join(f"- {s}" for s in accepted_texts[-18:])
            context_block = "\n".join(
                line
                for line in [
                    f"- 지역 정보: {loc}" if loc else "",
                    f"- 시간 정보: {t_info}" if t_info else "",
                    f"- 관련 정보: {rel}" if rel else "",
                    f"- 프로젝트 참고 자료: {proj_ref[:1500]}" if proj_ref else "",
                ]
                if line
            ) or "- 없음"
            raw = await client.chat_completion(
                model=resolve_story_text_model(client),
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "당신은 한국어 스토리 다단계 자동 확장 작가입니다.\n"
                            "주어진 단계 목표에 따라 기존 이야기 뒤를 자연스럽게 잇는 2~3개의 **완전히 새로운 문장**만 작성하세요.\n"
                            "절대 규칙:\n"
                            "1) 이미 작성된 문장 목록과 동일하거나 말만 바꾼 거의 동일한 내용을 절대 반복하지 마세요.\n"
                            "2) 지역 정보, 시간 정보, 관련 정보가 주어졌다면 사실과 분위기를 정확히 녹여 넣으세요.\n"
                            '3) 반드시 JSON으로만 응답하세요: {"sentences": ["새 문장 1.", "새 문장 2."]}'
                        ),
                    },
                    {
                        "role": "user",
                        "content": (
                            f"현재 단계 목표:\n{stage_goals[stage]}\n\n"
                            f"제공된 배경 및 관련 정보:\n{context_block}\n\n"
                            f"이미 작성된 이야기 문장 (중복·유사 반복 절대 금지):\n{so_far}"
                        ),
                    },
                ],
            )
            parsed = _extract_json_block(raw)
            candidates = []
            if parsed and isinstance(parsed.get("sentences"), list):
                for item in parsed["sentences"]:
                    for piece in split_into_sentences(str(item)):
                        if piece.strip():
                            candidates.append(piece.strip())
            else:
                candidates = split_into_sentences(raw)

        # Strict near-duplicate removal across all stages
        for cand in candidates:
            cleaned = cand.strip()
            if not cleaned:
                continue
            if is_near_duplicate(cleaned, accepted_texts):
                removed_duplicates.append(cleaned)
                continue
            accepted_texts.append(cleaned)
            staged_sentences.append(
                {
                    "stage": stage,
                    "stage_label": STAGE_LABELS[stage],
                    "order": len(staged_sentences),
                    "text": cleaned,
                }
            )

    return {
        "staged_sentences": staged_sentences,
        "removed_duplicates_count": len(removed_duplicates),
        "removed_duplicates": removed_duplicates[:10],
        "full_text": " ".join(item["text"] for item in staged_sentences),
    }


_KO_VISUAL_TERMS: list[tuple[str, str]] = [
    ("장난감 상자", "wooden toy box"),
    ("장난감", "colorful toys"),
    ("크기가 크다", "oversized large"),
    ("큰 상자", "large box"),
    ("작은 상자", "small box"),
    ("상자", "mysterious box"),
    ("부두", "harbor pier"),
    ("항구", "coastal harbor"),
    ("등대", "old stone lighthouse"),
    ("바다", "dark sea"),
    ("안개", "thick swirling mist"),
    ("자정", "deep midnight"),
    ("밤", "nighttime"),
    ("새벽", "quiet dawn"),
    ("노을", "glowing sunset"),
    ("석양", "warm sunset"),
    ("오후", "late afternoon"),
    ("비", "falling rain"),
    ("폭풍", "dramatic storm"),
    ("눈", "falling snow"),
    ("숲", "dense mystical forest"),
    ("창밖", "outside the window"),
    ("창문", "rain-streaked window"),
    ("시계탑", "ancient clock tower"),
    ("회중시계", "antique silver pocket watch"),
    ("열쇠", "weathered brass key"),
    ("리본", "bright red ribbon"),
    ("지도", "aged hand-drawn map"),
    ("일지", "old leather journal"),
    ("계단", "spiral staircase"),
    ("골목", "narrow atmospheric alleyway"),
    ("한옥", "traditional Korean hanok"),
    ("창고", "weathered wooden warehouse"),
    ("여객선", "vintage passenger ship"),
    ("푸른 빛", "faint glowing blue light"),
]


def _build_english_fallback_prompt(
    title: str,
    story_excerpt: str,
    location_info: str = "",
    time_info: str = "",
    related_info: str = "",
    custom_image_prompt: Optional[str] = None,
) -> str:
    combined = " ".join(
        p for p in (title, location_info, time_info, related_info, story_excerpt, custom_image_prompt or "") if p
    )
    matched: list[str] = []
    for ko, en in _KO_VISUAL_TERMS:
        if ko in combined and en not in matched:
            matched.append(en)

    # Preserve any ASCII/English phrases the user already wrote (e.g. "1920", "watercolor", "cyberpunk")
    ascii_words = re.findall(r"[A-Za-z][A-Za-z0-9\-']{2,}|\b1[89]\d{2}s?\b|\b20\d{2}s?\b", combined)
    extra_en = " ".join(dict.fromkeys(ascii_words[:12]))

    elements = ", ".join(matched) if matched else "evocative storybook landscape with a quiet dramatic focal point"
    parts = [
        f"A cinematic storybook illustration depicting {elements}.",
        f"Additional visual cues: {extra_en}." if extra_en else "",
        "Rich atmospheric lighting, painterly detail, expressive composition, vivid depth, no text or letters in the image.",
    ]
    cleaned = " ".join(p for p in parts if p).strip()
    # Guarantee zero Korean characters in the English prompt
    cleaned = re.sub(r"[가-힣]+", "", cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    return cleaned


async def translate_story_to_english_image_prompt(
    title: str,
    staged_sentences: list[dict],
    location_info: str = "",
    time_info: str = "",
    related_info: str = "",
    custom_image_prompt: Optional[str] = None,
) -> str:
    """Translate Korean story details into a pure English image-generation prompt via the active LLM."""
    story_excerpt = " ".join(s.get("text", "") for s in staged_sentences[:6]).strip()
    settings = get_settings()

    if settings.OPENAI_MOCK_MODE:
        return _build_english_fallback_prompt(
            title=title,
            story_excerpt=story_excerpt,
            location_info=location_info,
            time_info=time_info,
            related_info=related_info,
            custom_image_prompt=custom_image_prompt,
        )

    source_lines = [
        f"- 제목: {title.strip()}" if title.strip() else "",
        f"- 지역 정보: {location_info.strip()}" if location_info.strip() else "",
        f"- 시간 정보: {time_info.strip()}" if time_info.strip() else "",
        f"- 관련 정보: {related_info.strip()[:500]}" if related_info.strip() else "",
        f"- 이야기 본문: {story_excerpt[:700]}" if story_excerpt else "",
        f"- 추가 그림 스타일/요청: {custom_image_prompt.strip()[:300]}"
        if (custom_image_prompt and custom_image_prompt.strip())
        else "",
    ]
    korean_brief = "\n".join(line for line in source_lines if line)

    client = get_openai_client()
    try:
        translated = await client.chat_completion(
            model=resolve_story_text_model(client),
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are an expert Korean-to-English visual prompt translator for AI image generation models "
                        "(gpt-image-2.5-flare and Qwen-Image). Translate the provided Korean story scene, location, "
                        "time of day, weather, objects, characters, and optional style direction into ONE vivid, "
                        "cohesive English image-generation prompt (60 to 120 words).\n"
                        "Strict Rules:\n"
                        "1) Output ONLY pure English text. Do NOT include any Korean characters, quotes, bullets, or markdown.\n"
                        "2) Faithfully capture key details (e.g., object size/type, setting, era, lighting, mood).\n"
                        "3) End with 'cinematic storybook illustration, rich lighting, no text or letters in the image.'"
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        "Translate the following story scene into a detailed English image generation prompt:\n\n"
                        f"{korean_brief}"
                    ),
                },
            ],
            temperature=0.4,
        )
        cleaned = re.sub(r"```[a-zA-Z]*|```", "", (translated or "")).strip().strip('"').strip("'")
        # Strip any accidental Hangul leftovers
        if re.search(r"[가-힣]", cleaned):
            cleaned = re.sub(r"[가-힣]+", "", cleaned)
            cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
        if len(cleaned) >= 15:
            return cleaned[:1500]
    except Exception:
        pass

    return _build_english_fallback_prompt(
        title=title,
        story_excerpt=story_excerpt,
        location_info=location_info,
        time_info=time_info,
        related_info=related_info,
        custom_image_prompt=custom_image_prompt,
    )


async def generate_story_illustration(
    title: str,
    staged_sentences: list[dict],
    location_info: str = "",
    time_info: str = "",
    related_info: str = "",
    custom_image_prompt: Optional[str] = None,
) -> dict:
    """1) Translate Korean story context to English via the active LLM,
    2) Request illustration from the active provider's image model using the English prompt.

    - OpenAI provider -> gpt-image-2.5-flare (never text LLM)
    - NVIDIA / Custom provider -> Qwen-Image
    """
    story_excerpt = " ".join(s.get("text", "") for s in staged_sentences[:5]).strip()
    english_prompt = await translate_story_to_english_image_prompt(
        title=title,
        staged_sentences=staged_sentences,
        location_info=location_info,
        time_info=time_info,
        related_info=related_info,
        custom_image_prompt=custom_image_prompt,
    )

    client = get_openai_client()
    return await client.generate_image(
        prompt=english_prompt,
        metadata={
            "title": title,
            "location_info": location_info,
            "time_info": time_info,
            "excerpt": story_excerpt[:100],
        },
    )
