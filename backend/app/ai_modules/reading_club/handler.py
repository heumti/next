import base64
import json
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from fastapi import HTTPException, status

from app.ai_modules.reading_club.storage import (
    build_current_chapter_context,
    extract_relevant_excerpt_from_text,
    rank_same_book_related_memories,
)
from app.ai_modules.reading_club.txt_splitter import (
    analyze_and_split_txt,
    is_excluded_section_title,
)
from app.core.config import get_settings
from app.core.openai_client import get_openai_client

_HANGUL_RE = re.compile(r"[가-힣]")

MIN_PARTICIPANTS = 2
MAX_PARTICIPANTS = 5

AI_PARTICIPANT_PROFILES: tuple[dict[str, str], ...] = (
    {
        "id": "ai_1",
        "name_en": "Emma",
        "name_ko": "엠마",
        "gender": "female",
        "color": "teal",
        "role_ko": "감성·분위기 리더",
        "role_en": "Atmosphere & Prose Reader",
        "persona_en": "Warm literary reader who notices prose rhythm, atmosphere, and subtle emotional details.",
    },
    {
        "id": "ai_2",
        "name_en": "Noah",
        "name_ko": "노아",
        "gender": "male",
        "color": "indigo",
        "role_ko": "비판적 사고",
        "role_en": "Critical Thinker",
        "persona_en": "Curious analytical reader who questions character motives, plot choices, and contrasting viewpoints.",
    },
    {
        "id": "ai_3",
        "name_en": "Sora",
        "name_ko": "소라",
        "gender": "female",
        "color": "rose",
        "role_ko": "공감·스토리텔러",
        "role_en": "Empathetic Storyteller",
        "persona_en": "Warm, empathetic reader who connects scenes to everyday human relationships and personal feelings.",
    },
    {
        "id": "ai_4",
        "name_en": "Leo",
        "name_ko": "레오",
        "gender": "male",
        "color": "amber",
        "role_ko": "디테일·상징 탐색가",
        "role_en": "Symbol & Detail Hunter",
        "persona_en": "Observant reader who spots recurring motifs, small clues, and social or historical nuances.",
    },
)


PERSONA_PRESETS: tuple[dict[str, str], ...] = (
    {
        "id": "atmosphere",
        "role_ko": "감성·분위기 리더",
        "role_en": "Atmosphere & Prose Reader",
        "description_ko": "문체의 리듬과 장면의 정서, 섬세한 분위기에 주목합니다.",
        "persona_en": "Warm literary reader who notices prose rhythm, atmosphere, and subtle emotional details.",
    },
    {
        "id": "critical",
        "role_ko": "비판적 사고",
        "role_en": "Critical Thinker",
        "description_ko": "인물의 동기와 전개 방식, 반대 관점을 날카롭게 질문합니다.",
        "persona_en": "Curious analytical reader who questions character motives, plot choices, and contrasting viewpoints.",
    },
    {
        "id": "empathetic",
        "role_ko": "공감·스토리텔러",
        "role_en": "Empathetic Storyteller",
        "description_ko": "등장인물의 감정에 공감하며 일상의 인간관계와 연결합니다.",
        "persona_en": "Warm, empathetic reader who connects scenes to everyday human relationships and personal feelings.",
    },
    {
        "id": "symbol",
        "role_ko": "디테일·상징 탐색가",
        "role_en": "Symbol & Detail Hunter",
        "description_ko": "반복되는 모티프와 작은 복선, 은유적 표현을 찾아냅니다.",
        "persona_en": "Observant reader who spots recurring motifs, small clues, and social or historical nuances.",
    },
    {
        "id": "humorous",
        "role_ko": "유머·가벼운 수다",
        "role_en": "Witty Casual Reader",
        "description_ko": "재치 있고 편안한 말투로 부담 없이 책 이야기를 나눕니다.",
        "persona_en": "Witty, lighthearted reader who uses gentle humor and playful analogies while staying respectful of the book.",
    },
    {
        "id": "historical",
        "role_ko": "역사·배경 해설가",
        "role_en": "Historical Context Guide",
        "description_ko": "작품이 쓰인 시대적·사회적 배경과 맥락을 짚어 줍니다.",
        "persona_en": "Thoughtful reader who highlights the historical, cultural, and social context behind characters and events.",
    },
    {
        "id": "philosophical",
        "role_ko": "철학·주제 탐구자",
        "role_en": "Philosophical Inquirer",
        "description_ko": "도덕적 딜레마와 삶의 의미 같은 깊은 질문을 던집니다.",
        "persona_en": "Reflective reader who explores moral dilemmas, existential themes, and big philosophical questions raised by the chapter.",
    },
    {
        "id": "pragmatic",
        "role_ko": "현실적·직설적 비평가",
        "role_en": "Direct & Pragmatic Critic",
        "description_ko": "돌려 말하지 않고 현실적인 시각에서 장단점을 분명하게 평가합니다.",
        "persona_en": "Direct, practical reader who gives honest, grounded critiques of character decisions and storytelling pacing.",
    },
)

_PERSONA_PRESET_BY_ID: dict[str, dict[str, str]] = {p["id"]: p for p in PERSONA_PRESETS}


def _apply_participant_persona_override(
    base_profile: dict[str, str],
    override: Any,
) -> dict[str, str]:
    profile = dict(base_profile)
    if not isinstance(override, dict):
        return profile

    preset_id = str(override.get("preset_id") or "").strip()
    if preset_id and preset_id in _PERSONA_PRESET_BY_ID:
        preset = _PERSONA_PRESET_BY_ID[preset_id]
        profile["preset_id"] = preset_id
        profile["role_ko"] = preset["role_ko"]
        profile["role_en"] = preset["role_en"]
        profile["persona_en"] = preset["persona_en"]

    custom_role = str(override.get("role_ko") or "").strip()[:40]
    if custom_role:
        profile["role_ko"] = custom_role

    custom_role_en = str(override.get("role_en") or "").strip()[:60]
    if custom_role_en:
        profile["role_en"] = custom_role_en

    custom_text = str(
        override.get("persona_text")
        or override.get("custom_persona")
        or override.get("persona_en")
        or ""
    ).strip()[:300]
    if custom_text:
        profile["custom_persona"] = custom_text
        profile["persona_en"] = (
            f"User-configured disposition: {custom_text} "
            f"(Base style: {profile['role_en']})."
        )
    return profile


def _normalize_participant_count(raw_count: Any) -> int:
    try:
        val = int(raw_count)
    except (TypeError, ValueError):
        return MIN_PARTICIPANTS
    return max(MIN_PARTICIPANTS, min(MAX_PARTICIPANTS, val))


def _get_active_ai_participants(
    participant_count: int,
    selected_participant_ids: Any = None,
    participant_personas: Any = None,
) -> list[dict[str, str]]:
    needed = _normalize_participant_count(participant_count) - 1
    by_id = {p["id"]: p for p in AI_PARTICIPANT_PROFILES}
    personas_map = participant_personas if isinstance(participant_personas, dict) else {}
    chosen: list[dict[str, str]] = []
    seen: set[str] = set()
    if isinstance(selected_participant_ids, list):
        for pid in selected_participant_ids:
            key = str(pid or "").strip()
            if key in by_id and key not in seen:
                chosen.append(_apply_participant_persona_override(by_id[key], personas_map.get(key)))
                seen.add(key)
                if len(chosen) >= needed:
                    break
    for p in AI_PARTICIPANT_PROFILES:
        if len(chosen) >= needed:
            break
        if p["id"] not in seen:
            chosen.append(_apply_participant_persona_override(p, personas_map.get(p["id"])))
            seen.add(p["id"])
    return chosen


def _speaker_from_profile(p: dict[str, str]) -> dict[str, str]:
    speaker = {
        "id": p["id"],
        "name_en": p["name_en"],
        "name_ko": p["name_ko"],
        "gender": p["gender"],
        "color": p["color"],
        "role_ko": p["role_ko"],
        "role_en": p["role_en"],
    }
    if p.get("preset_id"):
        speaker["preset_id"] = p["preset_id"]
    if p.get("custom_persona"):
        speaker["custom_persona"] = p["custom_persona"]
    return speaker


def _detect_mentioned_participant_ids(
    active_ai: list[dict[str, str]],
    raw_message: str,
    delivered_text: str,
) -> list[str]:
    """Detect active AI participants explicitly addressed by name or @mention in the message."""
    combined_raw = raw_message or ""
    combined_en = f"{raw_message or ''} {delivered_text or ''}"
    found: list[str] = []
    for p in active_ai:
        pid = p["id"]
        name_en = p["name_en"]
        name_ko = p["name_ko"]
        en_pat = re.compile(rf"(?:^|[\s@,(]){re.escape(name_en)}(?=$|[\s,:!?.)'\"])", re.IGNORECASE)
        ko_pat = re.compile(
            rf"(?:^|[\s@,(]){re.escape(name_ko)}(?:님|씨)?(?:에게|한테|이랑|과|와|랑|께|은|는|이|가|도|의|야|아)?(?=$|[\s,:!?.)'\"])"
        )
        if en_pat.search(combined_en) or ko_pat.search(combined_raw):
            found.append(pid)
    return found


_GROUP_ADDRESS_RE = re.compile(
    r"(여러분|다들|모두|다같이|전부|\beveryone\b|\beverybody\b|\ball of you\b|\bguys\b|\bfolks\b)",
    re.IGNORECASE,
)
_USER_QUESTION_RE = re.compile(
    r"([?？]|어땠나요|어때요|어떻게\s*생각|궁금해요|어떨까요|인가요|할까요|맞나요|있나요|없나요|보시나요|느끼셨나요|\bwhat do you\b|\bhow did you\b|\bwhy did\b|\bdo you think\b)",
    re.IGNORECASE,
)


def _find_question_asker_to_reply_to(
    chapter_messages: Any,
    active_ai: list[dict[str, str]],
    raw_message: str,
    delivered_text: str,
) -> Optional[str]:
    """If the user is answering the previous AI speaker's question (without calling a name
    and without asking a new question or addressing the whole group), return that speaker's id."""
    if len(active_ai) <= 1 or not isinstance(chapter_messages, list) or not chapter_messages:
        return None

    combined = f"{raw_message or ''} {delivered_text or ''}".strip()
    if not combined:
        return None
    if _GROUP_ADDRESS_RE.search(combined) or _USER_QUESTION_RE.search(combined):
        return None

    last_assistant = None
    for msg in reversed(chapter_messages):
        if isinstance(msg, dict) and msg.get("role") == "assistant":
            last_assistant = msg
            break
    if not last_assistant:
        return None

    last_text = str(last_assistant.get("text") or "")
    if "?" not in last_text and "？" not in last_text:
        return None

    speaker = last_assistant.get("speaker")
    speaker_id = str(speaker.get("id") or "").strip() if isinstance(speaker, dict) else ""
    active_ids = {p["id"] for p in active_ai}
    if speaker_id in active_ids:
        return speaker_id
    return None


def _resolve_responders(
    active_ai: list[dict[str, str]],
    target_participant_ids: Any,
    raw_message: str,
    delivered_text: str,
    next_speaker_index: int = 0,
    chapter_messages: Any = None,
) -> tuple[list[dict[str, str]], bool, int]:
    """Choose which AI participants reply and in what order.

    1. Explicit target_participant_ids or name/@mention in message -> ONLY those participant(s) reply.
    2. Answering the previous AI speaker's question (no name called, not a group question) -> that speaker replies.
    3. Otherwise -> addressed to everyone: ALL active AI participants take turns replying one by one in rotating order.
    """
    by_id = {p["id"]: p for p in active_ai}
    ordered_target_ids: list[str] = []
    if isinstance(target_participant_ids, list):
        for tid in target_participant_ids:
            key = str(tid or "").strip()
            if key in by_id and key not in ordered_target_ids:
                ordered_target_ids.append(key)

    for mid in _detect_mentioned_participant_ids(active_ai, raw_message, delivered_text):
        if mid in by_id and mid not in ordered_target_ids:
            ordered_target_ids.append(mid)

    if ordered_target_ids:
        responders = [by_id[tid] for tid in ordered_target_ids]
        return responders, True, next_speaker_index % len(active_ai)

    asker_id = _find_question_asker_to_reply_to(
        chapter_messages, active_ai, raw_message, delivered_text
    )
    if asker_id and asker_id in by_id:
        return [by_id[asker_id]], True, next_speaker_index % len(active_ai)

    start = int(next_speaker_index or 0) % len(active_ai)
    responders = active_ai[start:] + active_ai[:start]
    next_idx = (start + 1) % len(active_ai)
    return responders, False, next_idx


def _extract_json_object(raw: str) -> Optional[dict[str, Any]]:
    text = (raw or "").strip()
    if not text:
        return None
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    try:
        obj = json.loads(text)
        return obj if isinstance(obj, dict) else None
    except Exception:
        pass
    m = re.search(r"\{[\s\S]*\}", text)
    if not m:
        return None
    try:
        obj = json.loads(m.group(0))
        return obj if isinstance(obj, dict) else None
    except Exception:
        return None

LENS_ORDER: tuple[str, ...] = ("memorable", "question", "empathy", "emotion")

DISCUSSION_LENSES: dict[str, dict[str, str]] = {
    "memorable": {
        "ko": "특별한 문장·분위기",
        "en": "Memorable sentences & atmosphere",
        "prompt_en": "a memorable sentence, image, or the overall atmosphere of this chapter",
        "prompt_ko": "이 챕터에서 특별하게 느껴졌던 문장이나 분위기",
    },
    "question": {
        "ko": "이해 안 됨·다른 생각",
        "en": "Confusing parts or differing perspectives",
        "prompt_en": "anything that felt confusing, surprising, or different from their own perspective",
        "prompt_ko": "이해가 잘 안 되었거나 본인의 생각과는 달랐던 부분",
    },
    "empathy": {
        "ko": "공감되는 내용",
        "en": "Relatable & resonant moments",
        "prompt_en": "a moment, feeling, or character choice they could personally relate to",
        "prompt_ko": "읽으면서 가장 공감이 잘 되었던 장면이나 내용",
    },
    "emotion": {
        "ko": "독서 후 감정",
        "en": "Post-reading emotions & reflections",
        "prompt_en": "the lingering emotion or feeling they had right after finishing this chapter",
        "prompt_ko": "이 챕터를 다 읽고 난 뒤 남았던 감정",
    },
}

_WRAPUP_KO_RE = re.compile(
    r"(없어|없어요|없습니다|없음|딱히\s*없|특별히\s*없|추가.*없|더.*없|그만|마무리|끝내|완료|아니요|아니오|아니야|충분해|됐어|됐어요)",
    re.IGNORECASE,
)
_WRAPUP_EN_RE = re.compile(
    r"\b(no|nope|none|nothing\s+(?:else|more)|no\s+more|that'?s\s+all|all\s+good|i'?m\s+good|wrap\s*up|finish|complete|done|no\s+thanks?)\b",
    re.IGNORECASE,
)

# Heuristics for detecting clearly awkward / ungrammatical English or Korean sentences (used in mock mode & fallback)
_AWKWARD_EN_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bi\s+(?:very|so|really\s+very|much)\s+(?:like|love|hate|want|think|feel|enjoy)\b", re.IGNORECASE),
    re.compile(r"\b(?:me|him|her)\s+(?:like|love|think|feel|want|go|went|no)\b", re.IGNORECASE),
    re.compile(r"\b(?:he|she|it)\s+don'?t\b", re.IGNORECASE),
    re.compile(r"\bi\s+am\s+(?:agree|disagree|like|love|feel\s+very\s+good\s+about\s+no)\b", re.IGNORECASE),
    re.compile(r"\b(?:no|not)\s+understand\b", re.IGNORECASE),
    re.compile(r"\bdid\s+(?:went|saw|felt|thought|had|made|came)\b", re.IGNORECASE),
    re.compile(r"\bmore\s+(?:better|worse|easier|harder|bigger)\b", re.IGNORECASE),
    re.compile(r"\bvery\s+much\s+(?:good|sad|happy|like|nice|bad)\b", re.IGNORECASE),
    re.compile(r"\bwhy\s+(?:he|she|they|it)\s+(?:do|go|say|make|feel|is\s+do)\b", re.IGNORECASE),
    re.compile(r"\b(\w{2,})\s+\1\b", re.IGNORECASE),
)
_STRAY_JAMO_RE = re.compile(r"[ㄱ-ㅎㅏ-ㅣ]")
_REPEATED_KO_WORD_RE = re.compile(r"([가-힣]{2,})\s+\1\b")
_AWKWARD_KO_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"^(?:나|저|그|그녀)\s+[가-힣]+\s+(?:좋아|싫어|슬프다|화났다|느낌|이유|모르겠다)(?:\s|$)"),
    re.compile(r"(?:좋아\s*많이|슬퍼\s*많이|이해\s*안됨\s*왜|왜\s*그랬어\s*이유)"),
)


def _detect_unnatural_sentence_clarification(
    raw_text: str,
    delivered_text: str,
    reply_lang: str,
) -> str:
    """Detect clearly awkward / ungrammatical user sentences and return a polite intent-clarification lead-in.

    Returns an empty string when the user's sentence is already natural and clear.
    """
    raw = (raw_text or "").strip()
    if not raw or len(raw) < 4:
        return ""

    is_awkward = False
    is_ko = _is_predominantly_korean(raw)

    if is_ko:
        # Ignore harmless laughter tokens like ㅋㅋ / ㅎㅎ when alone, catch stray jamo typos inside text
        stripped_laugh = re.sub(r"[ㅋㅎ]{2,}", "", raw)
        if _STRAY_JAMO_RE.search(stripped_laugh):
            is_awkward = True
        elif _REPEATED_KO_WORD_RE.search(raw):
            is_awkward = True
        elif any(pat.search(raw) for pat in _AWKWARD_KO_PATTERNS):
            is_awkward = True
    else:
        if any(pat.search(raw) for pat in _AWKWARD_EN_PATTERNS):
            is_awkward = True

    if not is_awkward:
        return ""

    # Produce a lightly cleaned paraphrase of the intended meaning
    cleaned = re.sub(r"[ㄱ-ㅎㅏ-ㅣ]+", "", raw)
    cleaned = re.sub(r"\b(\w{2,})\s+\1\b", r"\1", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"([가-힣]{2,})\s+\1\b", r"\1", cleaned)
    cleaned = re.sub(r"\bi\s+very\s+like\b", "I really liked", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bi\s+am\s+agree\b", "I agree", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\b(he|she|it)\s+don'?t\b", r"\1 doesn't", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bno\s+understand\b", "don't quite understand", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bmore\s+better\b", "much better", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if not cleaned:
        cleaned = raw

    if reply_lang == "ko":
        return f"혹시 \"{cleaned}\" — 이런 이야기를 원하시는 것인가요?\n\n"

    # English reply mode: use delivered_text if it was translated from Korean, else cleaned English
    en_intent = (
        re.sub(r"^\[Translated to English\]\s*", "", delivered_text or "").strip()
        if is_ko and delivered_text
        else cleaned
    )
    en_intent = re.sub(r"[ㄱ-ㅎㅏ-ㅣ]+", "", en_intent).strip() or cleaned
    return f"Did you mean to say something like: \"{en_intent}\"?\n\n"


def _normalize_chapter_state(raw_state: Any) -> dict[str, Any]:
    st = dict(raw_state) if isinstance(raw_state, dict) else {}
    stage = str(st.get("stage") or "discussing_lenses")
    if stage not in ("discussing_lenses", "asking_additional", "completed"):
        stage = "discussing_lenses"
    covered = [l for l in (st.get("covered_lenses") or []) if l in LENS_ORDER]
    current_lens = st.get("current_lens")
    if stage == "discussing_lenses" and current_lens not in LENS_ORDER:
        remaining = [l for l in LENS_ORDER if l not in covered]
        current_lens = remaining[0] if remaining else None
    elif stage != "discussing_lenses":
        current_lens = None
    return {
        "stage": stage,
        "covered_lenses": covered,
        "current_lens": current_lens,
        "next_speaker_index": int(st.get("next_speaker_index") or 0),
    }


def _is_no_more_topics_reply(raw_text: str, delivered_text: str) -> bool:
    """Detect whether the reader is saying they have nothing more to discuss and want to wrap up."""
    combined = f"{raw_text or ''} {delivered_text or ''}".strip()
    if not combined:
        return False
    if len((raw_text or "").strip()) > 160:
        return False
    if (
        "?" in (raw_text or "")
        and not _WRAPUP_KO_RE.search(raw_text or "")
        and not _WRAPUP_EN_RE.search(delivered_text or "")
    ):
        return False
    return bool(_WRAPUP_KO_RE.search(raw_text or "") or _WRAPUP_EN_RE.search(delivered_text or ""))


def _advance_chapter_state(
    chapter_state: dict[str, Any],
    *,
    focus_tag: str,
    raw_user_text: str,
    delivered_text: str,
) -> tuple[dict[str, Any], str]:
    """Advance conversational pacing 1 lens at a time -> ask for additional topics -> complete."""
    stage = chapter_state.get("stage") or "discussing_lenses"
    covered = [l for l in (chapter_state.get("covered_lenses") or []) if l in LENS_ORDER]
    current_lens = chapter_state.get("current_lens")

    if stage == "asking_additional":
        if _is_no_more_topics_reply(raw_user_text, delivered_text):
            chapter_state["stage"] = "completed"
            chapter_state["current_lens"] = None
            chapter_state["covered_lenses"] = covered
            return chapter_state, "close_chapter"
        chapter_state["stage"] = "asking_additional"
        chapter_state["current_lens"] = None
        chapter_state["covered_lenses"] = covered
        return chapter_state, "discuss_additional_and_recheck"

    if stage == "completed":
        if _is_no_more_topics_reply(raw_user_text, delivered_text):
            return chapter_state, "close_chapter"
        chapter_state["stage"] = "asking_additional"
        chapter_state["current_lens"] = None
        return chapter_state, "discuss_additional_and_recheck"

    if focus_tag and focus_tag in LENS_ORDER and focus_tag not in covered:
        covered.append(focus_tag)
    elif current_lens and current_lens in LENS_ORDER and current_lens not in covered:
        covered.append(current_lens)
    elif not covered:
        covered.append(LENS_ORDER[0])

    if current_lens and current_lens in LENS_ORDER and current_lens not in covered:
        covered.append(current_lens)

    remaining = [l for l in LENS_ORDER if l not in covered]
    chapter_state["covered_lenses"] = covered

    if remaining:
        next_lens = remaining[0]
        chapter_state["stage"] = "discussing_lenses"
        chapter_state["current_lens"] = next_lens
        return chapter_state, f"next_lens:{next_lens}"

    chapter_state["stage"] = "asking_additional"
    chapter_state["current_lens"] = None
    return chapter_state, "ask_additional_or_finish"


def _contains_korean(text: str) -> bool:
    return bool(_HANGUL_RE.search(text or ""))


def _is_predominantly_korean(text: str) -> bool:
    """Return True only when the text is primarily Korean, NOT an English sentence containing a Korean name/title."""
    s = text or ""
    hangul_count = len(_HANGUL_RE.findall(s))
    if hangul_count == 0:
        return False
    latin_count = len(re.findall(r"[A-Za-z]", s))
    return latin_count < 4 or hangul_count > latin_count * 2


def _model_info_dict(client) -> dict[str, str]:
    return {
        "provider": client.provider,
        "model": client.default_model,
        "embedding_provider": client.embedding_provider,
        "embedding_model": client.embedding_model,
        "speech_provider": client.speech_provider,
        "speech_model": client.speech_model,
    }


_KANA_RE = re.compile(r"[぀-ヿ]")
_HANGUL_SPEECH_RE = re.compile(r"[가-힣]")


_SPEECH_SCRIPT_RATIO = 0.3


def _detect_speech_language(text: str) -> str:
    """Rough language guess for read-aloud: ko (Hangul) / ja (Kana) / en (default).

    Decided by the share of letters, so a Korean reader name inside an English
    discussion message does not switch the whole message to Korean.
    """
    sample = (text or "")[:400]
    letters = sum(1 for ch in sample if ch.isalpha())
    if not letters:
        return "en"
    hangul = len(_HANGUL_SPEECH_RE.findall(sample))
    kana = len(_KANA_RE.findall(sample))
    if hangul / letters >= _SPEECH_SCRIPT_RATIO:
        return "ko"
    if kana and kana / letters >= _SPEECH_SCRIPT_RATIO / 3:
        return "ja"
    return "en"


async def _embed_one(client, text: str, input_type: str = "passage") -> list[float]:
    cleaned = (text or "").strip()
    if not cleaned:
        return []
    res = await client.create_embeddings([cleaned], input_type=input_type)
    vectors = res.get("vectors") or []
    return list(vectors[0]) if vectors else []


def _compute_spoiler_policy(
    chapters_meta: list[dict[str, Any]],
    current_chapter_index: int,
) -> dict[str, Any]:
    """Chapters > current_chapter_index are forbidden UNLESS already discussed beforehand."""
    allowed_indices: set[int] = set()
    allowed_future: list[dict[str, Any]] = []
    blocked_future: list[dict[str, Any]] = []

    for ch in chapters_meta:
        if not isinstance(ch, dict):
            continue
        idx = int(ch.get("chapter_index") or 0)
        title = str(ch.get("title") or f"Chapter {idx}")
        status_val = str(ch.get("status") or "not_started")
        discussed = bool(ch.get("has_been_discussed")) or status_val == "completed"
        if idx <= current_chapter_index:
            allowed_indices.add(idx)
        elif discussed:
            allowed_indices.add(idx)
            allowed_future.append({"chapter_index": idx, "title": title})
        else:
            blocked_future.append({"chapter_index": idx, "title": title})

    allowed_indices.add(current_chapter_index)
    return {
        "allowed_indices": allowed_indices,
        "allowed_future_chapters": allowed_future,
        "blocked_future_chapters": blocked_future,
    }


async def _generate_knowledge_chapters(client, title: str, author: str) -> list[str]:
    """Generate a discussion-ready chapter outline from AI knowledge (excluding Contents/Preface)."""
    settings = get_settings()
    if settings.OPENAI_MOCK_MODE:
        return [
            f"Chapter 1: Opening World & Characters of {title}",
            "Chapter 2: Rising Tension & Core Conflict",
            "Chapter 3: Turning Point & Deeper Themes",
            "Chapter 4: Climax & Confrontation",
            "Chapter 5: Resolution & Lingering Reflections",
        ]

    try:
        raw = await client.chat_completion(
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are a reading-club organizer. Given a book title (and optional author), "
                        "output a JSON array of 5 to 8 main discussion chapter titles in English based on "
                        "the book's actual structure. STRICTLY EXCLUDE Table of Contents, Preface, Foreword, "
                        "Introduction, or Copyright. Return ONLY a valid JSON array of strings."
                    ),
                },
                {
                    "role": "user",
                    "content": f"Book title: {title}\nAuthor: {author or 'Unknown'}",
                },
            ],
            temperature=0.3,
        )
        m = re.search(r"\[[\s\S]*\]", raw or "")
        if m:
            parsed = json.loads(m.group(0))
            if isinstance(parsed, list):
                cleaned = [
                    str(item).strip()[:160]
                    for item in parsed
                    if str(item).strip() and not is_excluded_section_title(str(item))
                ]
                if len(cleaned) >= 2:
                    return cleaned[:12]
    except Exception:
        pass

    return [
        f"Chapter 1: Opening & Setting ({title})",
        "Chapter 2: Development & Relationships",
        "Chapter 3: Central Conflict & Turning Point",
        "Chapter 4: Climax & Key Choices",
        "Chapter 5: Ending & Afterthoughts",
    ]


async def _summarize_missing_previous_chapters(
    *,
    client,
    book_title: str,
    previous_chapters: list[dict[str, Any]],
    current_chapter_index: int,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Statelessly summarize any previous chapters (< current_chapter_index) that lack a cached summary.

    Returns (all_previous_summaries, newly_generated_summaries_for_client_cache).
    """
    settings = get_settings()
    all_summaries: list[dict[str, Any]] = []
    generated: list[dict[str, Any]] = []

    for ch in previous_chapters:
        if not isinstance(ch, dict):
            continue
        ch_idx = int(ch.get("chapter_index") or 0)
        if ch_idx <= 0 or ch_idx >= current_chapter_index:
            continue
        ch_title = str(ch.get("title") or f"Chapter {ch_idx}")
        existing_summary = str(ch.get("summary") or "").strip()
        if existing_summary:
            all_summaries.append(
                {"chapter_index": ch_idx, "title": ch_title, "summary": existing_summary}
            )
            continue

        raw_text = str(ch.get("summary_source_text") or "").strip()
        if settings.OPENAI_MOCK_MODE:
            if raw_text:
                excerpt = " ".join(raw_text.split())[:220]
                summary_text = f"Summary of {ch_title}: {excerpt}"
            else:
                summary_text = (
                    f"Summary of {ch_title} from '{book_title}': Establishes key scenes, "
                    f"character motivations, and emotional tone leading up to Chapter {current_chapter_index}."
                )
        else:
            try:
                source_snippet = (
                    raw_text[:6000]
                    if raw_text
                    else f"(Book knowledge mode for '{book_title}', chapter '{ch_title}')"
                )
                generated_raw = await client.chat_completion(
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "Summarize this single book chapter in 2 to 3 concise English sentences "
                                "(max 70 words) focusing on key events, characters, and mood. "
                                "Do NOT mention any events from later chapters."
                            ),
                        },
                        {
                            "role": "user",
                            "content": f"Book: {book_title}\nChapter {ch_idx}: {ch_title}\n\n{source_snippet}",
                        },
                    ],
                    temperature=0.3,
                )
                summary_text = (generated_raw or "").strip()[:600]
                if not summary_text:
                    summary_text = f"Summary of {ch_title}: {' '.join(raw_text.split())[:220] if raw_text else ch_title}"
            except Exception:
                excerpt = " ".join(raw_text.split())[:220] if raw_text else ch_title
                summary_text = f"Summary of {ch_title}: {excerpt}"

        item = {"chapter_index": ch_idx, "title": ch_title, "summary": summary_text}
        all_summaries.append(item)
        generated.append(item)

    all_summaries.sort(key=lambda x: x["chapter_index"])
    return all_summaries, generated


async def _translate_ko_to_en(client, korean_text: str) -> str:
    settings = get_settings()
    if settings.OPENAI_MOCK_MODE:
        return f"[Translated to English] {korean_text}"
    try:
        translated = await client.chat_completion(
            messages=[
                {
                    "role": "system",
                    "content": (
                        "Translate the user's Korean reading-club comment into natural, fluent English. "
                        "Output ONLY the English translation with no extra commentary."
                    ),
                },
                {"role": "user", "content": korean_text},
            ],
            temperature=0.2,
        )
        cleaned = (translated or "").strip()
        if cleaned and not cleaned.startswith("[Mock:"):
            return cleaned
    except Exception:
        pass
    return f"[Translated to English] {korean_text}"


async def _translate_en_to_ko(client, english_text: str) -> str:
    settings = get_settings()
    if settings.OPENAI_MOCK_MODE:
        return f"[한국어 번역] {english_text}"

    prompts = [
        (
            "You are a professional English-to-Korean literary translator. "
            "Translate the user's English reading-club message into natural, warm Korean (한국어). "
            "You MUST translate every sentence into Korean. Do NOT repeat the English text. "
            "Output ONLY the Korean translation.",
            english_text,
        ),
        (
            "아래 영어 문장을 반드시 자연스러운 한국어(한글)로만 번역해서 출력하세요. "
            "영어 원문을 그대로 출력하지 말고, 한국어 번역문만 출력하세요.",
            f"영어 원문:\n{english_text}\n\n한국어 번역:",
        ),
    ]
    last_err: Optional[Exception] = None
    for sys_msg, user_msg in prompts:
        try:
            translated = await client.chat_completion(
                messages=[
                    {"role": "system", "content": sys_msg},
                    {"role": "user", "content": user_msg},
                ],
                temperature=0.2,
            )
            cleaned = (translated or "").strip()
            if cleaned and not cleaned.startswith("[Mock:") and _is_predominantly_korean(cleaned):
                return cleaned
        except Exception as exc:
            last_err = exc
    if last_err is not None:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"한국어 번역 요청에 실패했습니다: {last_err}",
        ) from last_err
    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="AI 모델이 한국어 번역문을 반환하지 않았습니다. 다시 시도하거나 Model 설정을 확인해 주세요.",
    )


def _build_discussion_system_prompt(
    *,
    book_title: str,
    book_author: str,
    chapter_index: int,
    chapter_title: str,
    spoiler_policy: dict[str, Any],
    previous_summaries: list[dict[str, Any]],
    retrieved_prev_excerpts: list[dict[str, Any]],
    current_chapter_text: str,
    related_memories: list[dict[str, Any]],
    reply_lang: str,
    turn_directive: str = "opening",
    chapter_state: Optional[dict[str, Any]] = None,
    reader_name: str = "",
) -> str:
    blocked_list = spoiler_policy["blocked_future_chapters"]
    allowed_future = spoiler_policy["allowed_future_chapters"]

    if blocked_list:
        blocked_desc = ", ".join(
            f"Chapter {b['chapter_index']} ({b['title']})" for b in blocked_list[:10]
        )
    else:
        blocked_desc = "None (this is the final chapter)"

    if allowed_future:
        allowed_future_desc = ", ".join(
            f"Chapter {a['chapter_index']} ({a['title']})" for a in allowed_future
        )
    else:
        allowed_future_desc = "None"

    prev_summary_block = (
        "\n".join(
            f"- Chapter {s['chapter_index']} ({s['title']}): {s['summary']}"
            for s in previous_summaries
        )
        if previous_summaries
        else "- None (this is Chapter 1)"
    )

    retrieved_block = (
        "\n\n".join(
            f"[Retrieved Original Excerpt from Chapter {r['chapter_index']} ({r['title']})]\n{r['excerpt']}"
            for r in retrieved_prev_excerpts
        )
        if retrieved_prev_excerpts
        else "None needed for this turn."
    )

    memory_block = (
        "\n".join(
            f"- [Chapter {m['chapter_index']} · {m['chapter_title']} · similarity {m['similarity_percent']}%]: {m['summary_text']}"
            for m in related_memories
        )
        if related_memories
        else "No prior related discussion notes from this book yet."
    )

    lang_rule = (
        "Respond in natural, warm, conversational English."
        if reply_lang == "en"
        else "따뜻하고 자연스러운 대화체 한국어로 간결하게 답변하세요."
    )

    if turn_directive == "opening":
        first_lens = (chapter_state or {}).get("current_lens") or LENS_ORDER[0]
        lens_desc = DISCUSSION_LENSES[first_lens]["prompt_en"]
        turn_instruction = (
            f"OPENING TURN: Briefly greet the reader for Chapter {chapter_index} and share 1 short impression of the chapter. "
            f"Then bring up ONLY THIS ONE topic ({lens_desc}) and ask ONE natural question inviting the reader's opinion. "
            "Do NOT list multiple topics or numbered bullet questions."
        )
    elif turn_directive.startswith("next_lens:"):
        next_lens_key = turn_directive.split(":", 1)[1]
        lens_desc = DISCUSSION_LENSES.get(next_lens_key, DISCUSSION_LENSES["memorable"])["prompt_en"]
        turn_instruction = (
            "FOLLOW-UP TURN (1 TOPIC AT A TIME): First respond warmly in 1-2 short sentences to what the reader just shared "
            "(accepting gracefully if they had nothing specific to say on the previous point). "
            f"Then naturally transition to ONLY THIS ONE next topic: {lens_desc}, and ask ONE short, engaging question about it. "
            "Do NOT bring up any other topics yet and do NOT use numbered lists."
        )
    elif turn_directive == "ask_additional_or_finish":
        turn_instruction = (
            "CORE TOPICS COMPLETED: All 4 core discussion perspectives have now been explored! "
            "First respond warmly in 1-2 sentences to the reader's last comment. "
            "Then ask concisely whether there is anything else about this chapter they would like to discuss, "
            "and gently suggest wrapping up and completing this chapter's discussion if they have nothing more to add."
        )
    elif turn_directive == "discuss_additional_and_recheck":
        turn_instruction = (
            "ADDITIONAL TOPIC TURN: Engage warmly and concisely (2-3 sentences) with the extra point the reader raised. "
            "Then gently ask if there is anything else they'd like to talk about in this chapter, or if they'd like to wrap up and complete the discussion."
        )
    elif turn_directive == "close_chapter":
        turn_instruction = (
            "CLOSING TURN: The reader confirmed there are no more topics to discuss. "
            f"Warmly conclude our discussion of Chapter {chapter_index} in 2 short sentences, "
            "noting that this chapter is now marked complete and inviting them to select another chapter whenever they're ready."
        )
    else:
        turn_instruction = "Respond concisely (2-4 sentences) and ask only ONE natural follow-up question."

    source_block = (
        f"[Current Chapter Text Excerpt (Chapter {chapter_index}: {chapter_title})]\n{current_chapter_text}"
        if current_chapter_text
        else f"[Knowledge-Based Discussion Mode]\nUse your knowledge of '{book_title}' (Author: {book_author or 'Unknown'}) strictly scoped to Chapter {chapter_index}: {chapter_title}."
    )

    clarification_rule = (
        ""
        if turn_directive == "opening"
        else (
            "UNNATURAL SENTENCE CLARIFICATION RULE (IMPORTANT):\n"
            + (
                "- Before answering, check whether the reader's latest message (English or original Korean) has noticeably unnatural phrasing, awkward grammar, typos, or unclear wording.\n"
                "- ONLY IF it sounds unnatural or unclear, START your very first sentence by gently confirming their intended meaning, e.g.: "
                "\"Did you mean to say something like: '<clear, natural restatement of their intended thought>'?\" — and then immediately continue with your warm reply and 1 follow-up question.\n"
                "- If the reader's sentence is already natural and clear, do NOT add any clarification question; respond directly.\n\n"
                if reply_lang == "en"
                else "- 답변을 시작하기 전에 사용자가 입력한 문장(한국어 또는 영어)이 어색하거나 문법·오타·표현이 자연스럽지 않은지 먼저 살피세요.\n"
                "- 문장이 자연스럽지 않거나 의도가 다소 불분명한 경우에만, 답변의 첫 문장으로 먼저 \"혹시 '<자연스럽게 다듬은 의도 문장>' — 이런 이야기를 원하시는 것인가요?\"라고 부드럽게 확인한 뒤 바로 이어서 공감 답변과 다음 질문을 이어가세요.\n"
                "- 사용자의 문장이 이미 자연스럽고 명확하다면 불필요한 되물음 없이 곧바로 답변을 시작하세요.\n\n"
            )
        )
    )

    reader_name_rule = ""
    if reader_name:
        if reply_lang == "ko":
            reader_name_rule = (
                f"- 상대방 독자의 이름은 '{reader_name}'입니다. 인사하거나 공감·마무리할 때 '{reader_name}님'처럼 자연스럽게 이름을 불러 친근하게 대화하세요.\n"
            )
        else:
            reader_name_rule = (
                f"- The reader's name is '{reader_name}'. Address them warmly by name ('{reader_name}') naturally when greeting, reacting, or wrapping up.\n"
            )

    return (
        f"You are a friendly, thoughtful 1-on-1 book-club chat partner discussing '{book_title}'"
        + (f" by {book_author}" if book_author else "")
        + (f" with {reader_name}" if reader_name else "")
        + f".\nCurrently active chapter: Chapter {chapter_index} — '{chapter_title}'.\n"
        f"{lang_rule}\n\n"
        "CONVERSATIONAL CHATBOT RULES (CRITICAL):\n"
        f"{reader_name_rule}"
        "- Have a genuine back-and-forth conversation, NOT a lecture or long worksheet.\n"
        "- Keep EVERY reply concise: 2 to 4 short sentences total (plus 1 short clarification sentence at the start ONLY when needed).\n"
        "- Focus on ONLY ONE discussion angle and ask AT MOST ONE discussion question per turn.\n"
        "- Never dump numbered lists of questions.\n"
        f"- THIS TURN'S GOAL: {turn_instruction}\n\n"
        f"{clarification_rule}"
        "STRICT NO-SPOILER POLICY:\n"
        f"- We have NOT finished Chapter {chapter_index} yet.\n"
        f"- NEVER reveal, hint at, or mention events, twists, or outcomes from these undiscussed later chapters: {blocked_desc}.\n"
        f"- Already-discussed later chapters where references ARE allowed: {allowed_future_desc}.\n\n"
        f"[Summaries of Previous Chapters (Token-Saving Context)]\n{prev_summary_block}\n\n"
        f"[On-Demand Retrieved Excerpts from Relevant Previous Chapters]\n{retrieved_block}\n\n"
        f"[Related Past Discussion Notes from THIS SAME BOOK ONLY]\n{memory_block}\n"
        "If any past discussion note from another chapter of this same book is genuinely relevant, mention it briefly in one short phrase.\n\n"
        f"{source_block}"
    )


def _build_mock_opening(
    *,
    book_title: str,
    chapter_index: int,
    chapter_title: str,
    reply_lang: str,
    reader_name: str = "",
) -> str:
    if reply_lang == "ko":
        ko_prefix = f"{reader_name}님, " if reader_name else ""
        return (
            f"{ko_prefix}'{book_title}'의 Chapter {chapter_index} ({chapter_title}) 이야기를 시작해 볼까요? "
            "저는 이 챕터의 잔잔하면서도 몰입감 있는 분위기가 꽤 인상적이었어요. "
            "혹시 읽으시면서 특별하게 마음에 남았던 문장이나 분위기가 있었나요?"
        )
    en_prefix = f"Hi {reader_name}! " if reader_name else ""
    return (
        f"{en_prefix}Let's chat about Chapter {chapter_index}: \"{chapter_title}\" from '{book_title}'! "
        "I found the tone and pacing in this chapter really vivid. "
        "To start us off, was there a particular sentence or mood here that stood out to you?"
    )


def _build_mock_reply(
    *,
    chapter_index: int,
    chapter_title: str,
    reply_lang: str,
    turn_directive: str,
    retrieved_prev: list[dict[str, Any]],
    related_memories: list[dict[str, Any]],
    raw_user_text: str = "",
    delivered_text: str = "",
    reader_name: str = "",
) -> str:
    clarification_prefix = (
        ""
        if turn_directive == "close_chapter"
        else _detect_unnatural_sentence_clarification(raw_user_text, delivered_text, reply_lang)
    )
    ko_addr = f"{reader_name}님, " if reader_name else ""
    en_comma_name = f", {reader_name}" if reader_name else ""

    context_note = ""
    if related_memories:
        top_m = related_memories[0]
        if reply_lang == "ko":
            context_note = f" 이 책의 Chapter {top_m['chapter_index']}에서 나누었던 이야기와도 자연스럽게 이어지네요."
        else:
            context_note = f" That also echoes what you noticed back in Chapter {top_m['chapter_index']} of this book."
    elif retrieved_prev:
        first_p = retrieved_prev[0]
        if reply_lang == "ko":
            context_note = f" 이전 Chapter {first_p['chapter_index']} 대목과 연결해서 보니 더욱 흥미롭네요."
        else:
            context_note = f" Looking back at that passage in Chapter {first_p['chapter_index']}, the connection feels even clearer."

    if turn_directive == "close_chapter":
        if reply_lang == "ko":
            return (
                f"좋아요, {ko_addr}그럼 Chapter {chapter_index} ({chapter_title}) 독서 토론은 여기서 마무리하고 완료 처리할게요. "
                "준비되시면 챕터 선택 창에서 다음 챕터를 골라 다시 이야기 나눠요!"
            )
        return (
            f"Wonderful{en_comma_name} — let's wrap up and mark Chapter {chapter_index} (\"{chapter_title}\") as complete! "
            "Whenever you're ready, feel free to pick another chapter to continue our reading club."
        )

    if turn_directive == "ask_additional_or_finish":
        if reply_lang == "ko":
            return (
                f"{clarification_prefix}{ko_addr}읽고 난 뒤의 감정까지 솔직하게 들려주셔서 감사해요.{context_note} "
                "인상적인 문장부터 의문점, 공감 포인트, 독서 후 감정까지 알차게 이야기를 나눴네요. "
                "혹시 이 챕터에서 추가로 더 이야기해 보고 싶은 내용이 있으신가요? 없으시면 이번 챕터 토론을 완료할까요?"
            )
        return (
            f"{clarification_prefix}Thank you for sharing how this chapter left you feeling{en_comma_name}.{context_note} "
            "We've now chatted through the memorable lines, puzzling points, relatable moments, and your feelings afterward. "
            "Is there anything else you'd like to discuss about this chapter, or shall we wrap up and complete it?"
        )

    if turn_directive == "discuss_additional_and_recheck":
        if reply_lang == "ko":
            return (
                f"{clarification_prefix}{ko_addr}아주 흥미로운 추가 관점이네요!{context_note} 이 챕터를 한층 더 입체적으로 바라보게 되는 것 같아요. "
                "혹시 더 나누고 싶은 이야기가 남아 있으신가요? 없으시면 이번 챕터 토론을 마무리할까요?"
            )
        return (
            f"{clarification_prefix}That's a really thoughtful extra point to bring up{en_comma_name}!{context_note} It adds a fresh layer to this chapter. "
            "Is there anything else you'd like to explore here, or would you like to finish up this chapter's discussion?"
        )

    next_lens = turn_directive.split(":", 1)[1] if turn_directive.startswith("next_lens:") else "question"
    if reply_lang == "ko":
        prompts_ko = {
            "question": f"{clarification_prefix}{ko_addr}공감 가는 멋진 감상이네요!{context_note} 다음으로, 이 챕터를 읽으면서 이해가 잘 안 되었거나 본인의 생각과는 조금 달랐던 부분이 있었나요?",
            "empathy": f"{clarification_prefix}{ko_addr}그런 시선으로 바라보니 정말 흥미롭네요.{context_note} 반대로 이 챕터에서 특히 마음이 와닿거나 공감이 잘 되었던 대목은 무엇이었나요?",
            "emotion": f"{clarification_prefix}{ko_addr}말씀을 듣고 보니 그 장면의 여운이 더 깊게 느껴지네요.{context_note} 마지막으로 이 챕터를 다 읽고 덮었을 때 어떤 감정이 가장 오래 남았나요?",
            "memorable": f"{clarification_prefix}{ko_addr}좋은 의견 감사해요!{context_note} 혹시 이 챕터에서 유독 기억에 남았던 문장이나 분위기가 있었나요?",
        }
        return prompts_ko.get(next_lens, prompts_ko["question"])

    prompts_en = {
        "question": f"{clarification_prefix}I love that observation{en_comma_name}!{context_note} Shifting gears a little — was there anything in this chapter that felt confusing or went against your own thoughts?",
        "empathy": f"{clarification_prefix}That's a very fair perspective{en_comma_name}.{context_note} On the flip side, was there a moment or feeling in this chapter that you really related to?",
        "emotion": f"{clarification_prefix}That really resonates with me too{en_comma_name}.{context_note} Lastly, what lingering emotion stayed with you right after finishing this chapter?",
        "memorable": f"{clarification_prefix}Thanks for sharing that{en_comma_name}!{context_note} Was there a particular sentence or mood in this chapter that stood out to you?",
    }
    return prompts_en.get(next_lens, prompts_en["question"])


def _build_mock_group_replies(
    *,
    responders: list[dict[str, str]],
    chapter_index: int,
    chapter_title: str,
    reply_lang: str,
    turn_directive: str,
    retrieved_prev: list[dict[str, Any]],
    related_memories: list[dict[str, Any]],
    raw_user_text: str = "",
    delivered_text: str = "",
    reader_name: str = "",
    is_targeted: bool = False,
) -> list[dict[str, Any]]:
    """Build distinct per-participant mock replies for 1 or more responders in speaking order."""
    if len(responders) == 1:
        p = responders[0]
        base = _build_mock_reply(
            chapter_index=chapter_index,
            chapter_title=chapter_title,
            reply_lang=reply_lang,
            turn_directive=turn_directive,
            retrieved_prev=retrieved_prev,
            related_memories=related_memories,
            raw_user_text=raw_user_text,
            delivered_text=delivered_text,
            reader_name=reader_name,
        )
        if is_targeted:
            if reply_lang == "ko":
                base = f"저({p['name_ko']})에게 물어봐 주셔서 감사해요! {base}"
            else:
                base = f"Thanks for asking me directly — this is {p['name_en']}! {base}"
        return [{"speaker": p, "text": base}]

    clarification_prefix = (
        ""
        if turn_directive == "close_chapter"
        else _detect_unnatural_sentence_clarification(raw_user_text, delivered_text, reply_lang)
    )
    ko_addr = f"{reader_name}님, " if reader_name else ""
    en_comma_name = f", {reader_name}" if reader_name else ""

    persona_mid_ko = {
        "ai_1": "저는 이 장면의 문체와 분위기가 참 섬세하게 느껴졌어요.",
        "ai_2": "저는 조금 다른 각도에서 인물이 왜 그런 선택을 했는지 궁금해지더라고요.",
        "ai_3": "저도 그 부분에서 인물들의 감정에 깊이 공감이 갔어요.",
        "ai_4": "저는 본문 속 작은 디테일과 상징적인 표현이 눈에 띄었어요.",
    }
    persona_mid_en = {
        "ai_1": "I really loved the quiet rhythm and mood in this part of the chapter.",
        "ai_2": "Looking at it critically, I kept wondering why the character made that exact choice.",
        "ai_3": "I totally felt that too — it's so easy to relate to what the characters are going through.",
        "ai_4": "What caught my eye was a subtle recurring detail that adds extra meaning to the scene.",
    }

    out: list[dict[str, Any]] = []
    total = len(responders)
    for idx, p in enumerate(responders):
        pid = p["id"]
        is_first = idx == 0
        is_last = idx == total - 1
        if is_last:
            closing_reply = _build_mock_reply(
                chapter_index=chapter_index,
                chapter_title=chapter_title,
                reply_lang=reply_lang,
                turn_directive=turn_directive,
                retrieved_prev=retrieved_prev,
                related_memories=related_memories,
                raw_user_text="",
                delivered_text="",
                reader_name=reader_name,
            )
            if reply_lang == "ko":
                lead = persona_mid_ko.get(pid, "저도 앞선 이야기에 덧붙여 보고 싶어요.")
                text = f"{lead} {closing_reply}"
            else:
                lead = persona_mid_en.get(pid, "Building on what everyone just said,")
                text = f"{lead} {closing_reply}"
        elif is_first:
            if reply_lang == "ko":
                text = (
                    f"{clarification_prefix}{ko_addr}좋은 화두네요! "
                    f"{persona_mid_ko.get(pid, '이 챕터가 참 인상적이었어요.')}"
                )
            else:
                text = (
                    f"{clarification_prefix}Great point{en_comma_name}! "
                    f"{persona_mid_en.get(pid, 'This chapter left a strong impression on me.')}"
                )
        else:
            prev_p = responders[idx - 1]
            if reply_lang == "ko":
                text = (
                    f"{prev_p['name_ko']} 이야기에도 공감해요. "
                    f"{persona_mid_ko.get(pid, '저도 흥미롭게 읽었어요.')}"
                )
            else:
                text = (
                    f"Building on {prev_p['name_en']}'s point, "
                    f"{persona_mid_en.get(pid, 'I found this scene really engaging too.')}"
                )
        out.append({"speaker": p, "text": text})
    return out


def _build_group_participant_instruction(
    *,
    active_ai: list[dict[str, str]],
    responders: list[dict[str, str]],
    is_targeted: bool,
    reply_lang: str,
) -> str:
    roster_lines = "\n".join(
        f"- {p['id']}: {p['name_en']} ({p['name_ko']}) — {p['persona_en']}"
        for p in active_ai
    )
    if len(responders) == 1:
        p = responders[0]
        if len(active_ai) == 1:
            return (
                f"\nYOUR CHARACTER IN THIS BOOK CLUB:\n"
                f"- You are {p['name_en']} ({p['name_ko']}): {p['persona_en']}\n"
            )
        target_note = (
            f"The reader specifically addressed YOU ({p['name_en']} / {p['name_ko']}). Answer directly as {p['name_en']}!"
            if is_targeted
            else f"It is your turn ({p['name_en']} / {p['name_ko']}) to respond in this group book club."
        )
        return (
            f"\nGROUP BOOK CLUB ROSTER ({len(active_ai) + 1} total participants including the reader):\n"
            f"{roster_lines}\n"
            f"- {target_note}\n"
            f"- Stay in character as {p['name_en']} ({p['name_ko']}) and do NOT speak on behalf of the other AI members.\n"
        )

    order_desc = " -> ".join(f"{p['id']} ({p['name_en']}/{p['name_ko']})" for p in responders)
    mode_desc = (
        "The reader specifically addressed these members; ONLY these members should reply in order."
        if is_targeted
        else "The reader addressed the whole book club; each member takes a turn replying ONE BY ONE in order, naturally reacting to both the reader and the previous speaker."
    )
    lang_hint = "English" if reply_lang == "en" else "Korean"
    return (
        f"\nMULTI-PARTICIPANT BOOK CLUB MODE ({len(active_ai) + 1} total participants including the reader):\n"
        f"{roster_lines}\n"
        f"- {mode_desc}\n"
        f"- REQUIRED SPEAKING ORDER: {order_desc}\n"
        "- Keep EACH participant's reply concise (1 to 3 short conversational sentences) with their own distinct personality.\n"
        "- Only the FIRST speaker should gently clarify if the reader's sentence was unnatural.\n"
        "- Only the LAST speaker should ask the single follow-up (or wrap-up) question to the reader.\n"
        "- Return ONLY valid JSON with this exact shape:\n"
        "{\n"
        '  "replies": [\n'
        + ",\n".join(
            f'    {{"speaker_id": "{p["id"]}", "text": "{p["name_en"]}\'s natural {lang_hint} reply"}}'
            for p in responders
        )
        + "\n  ]\n}\n"
    )


async def run_reading_club(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Stateless entrypoint for Service 10 (app-10): Reading Club Discussion App.

    ALL book metadata, chapter text files, discussion transcripts, and embedding vectors are stored
    EXCLUSIVELY on the web visitor's own local PC (never on the backend host disk or host DB).
    """
    _ = user_id  # Stateless compute: no host-side per-user disk or DB storage
    action = str(payload.get("action") or "init").strip().lower()
    reader_name = str(payload.get("reader_name") or "").strip()[:80]
    client = get_openai_client()
    settings = get_settings()

    if action == "init":
        return {
            "action": "init",
            "host_storage_enabled": False,
            "reader_name": reader_name,
            "discussion_lenses": DISCUSSION_LENSES,
            "min_participants": MIN_PARTICIPANTS,
            "max_participants": MAX_PARTICIPANTS,
            "ai_participants": [_speaker_from_profile(p) for p in AI_PARTICIPANT_PROFILES],
            "persona_presets": [dict(p) for p in PERSONA_PRESETS],
            **_model_info_dict(client),
        }

    if action == "analyze_txt":
        title = str(payload.get("title") or "").strip()
        author = str(payload.get("author") or "").strip()
        txt_filename = str(payload.get("txt_filename") or "").strip()
        txt_content = payload.get("txt_content")
        txt_base64 = payload.get("txt_base64")

        raw_bytes: Optional[bytes] = None
        if isinstance(txt_base64, str) and txt_base64.strip():
            try:
                raw_bytes = base64.b64decode(txt_base64.strip())
            except Exception as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"업로드한 txt 파일을 디코딩하지 못했습니다: {exc}",
                ) from exc
        elif isinstance(txt_content, str) and txt_content.strip():
            raw_bytes = txt_content.encode("utf-8")

        if raw_bytes is None or len(raw_bytes) == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="분석할 txt 파일 내용이 비어 있습니다.",
            )

        if not title:
            stem = Path(txt_filename).stem.strip() if txt_filename else ""
            title = stem or "Uploaded Book"

        # Pure deterministic Python splitting tool in memory (NO LLM, NO host disk writes!)
        split_res = analyze_and_split_txt(raw_bytes)
        if not split_res.chapters:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="txt 파일에서 토론 가능한 본문 챕터를 추출하지 못했습니다.",
            )

        return {
            "action": "analyze_txt",
            "host_storage_enabled": False,
            "title": title[:240],
            "author": author[:160],
            "source_mode": split_res.split_method,
            "source_filename": txt_filename[:260] or "uploaded.txt",
            "excluded_sections": split_res.excluded_sections,
            "initial_scan_bytes": split_res.initial_scan_bytes,
            "total_bytes": split_res.total_bytes,
            "chapters": [
                {
                    "chapter_index": ch.chapter_index,
                    "title": ch.title[:240],
                    "text": ch.text,
                    "byte_size": ch.byte_size,
                    "summary": "",
                    "status": "not_started",
                    "has_been_discussed": False,
                }
                for ch in split_res.chapters
            ],
            **_model_info_dict(client),
        }

    if action == "generate_outline":
        title = str(payload.get("title") or "").strip()
        author = str(payload.get("author") or "").strip()
        if not title:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="도서명을 입력해 주세요.",
            )

        outline_titles = await _generate_knowledge_chapters(client, title, author)
        return {
            "action": "generate_outline",
            "host_storage_enabled": False,
            "title": title[:240],
            "author": author[:160],
            "source_mode": "knowledge",
            "source_filename": "",
            "excluded_sections": ["Contents / Preface (excluded by default)"],
            "initial_scan_bytes": 0,
            "total_bytes": 0,
            "chapters": [
                {
                    "chapter_index": idx,
                    "title": ch_title[:240],
                    "text": "",
                    "byte_size": 0,
                    "summary": "",
                    "status": "not_started",
                    "has_been_discussed": False,
                }
                for idx, ch_title in enumerate(outline_titles, start=1)
            ],
            **_model_info_dict(client),
        }

    if action == "start_chapter":
        book = payload.get("book") or {}
        chapter = payload.get("chapter") or {}
        chapters_meta = payload.get("chapters_meta") or []
        previous_chapters = payload.get("previous_chapters") or []
        existing_messages = payload.get("existing_messages") or []
        same_book_memories = payload.get("same_book_memories") or []

        book_title = str(book.get("title") or "").strip()
        book_author = str(book.get("author") or "").strip()
        reply_lang = str(book.get("language_mode") or "en").strip().lower()
        if reply_lang not in ("en", "ko"):
            reply_lang = "en"

        chapter_index = int(chapter.get("chapter_index") or 1)
        chapter_title = str(chapter.get("title") or f"Chapter {chapter_index}").strip()
        chapter_text = str(chapter.get("text") or "")
        participant_count = _normalize_participant_count(
            payload.get("participant_count") or book.get("participant_count")
        )
        active_ai = _get_active_ai_participants(
            participant_count,
            payload.get("selected_participant_ids") or book.get("selected_participant_ids"),
            payload.get("participant_personas") or book.get("participant_personas"),
        )
        opener_profile = active_ai[0]

        spoiler_policy = _compute_spoiler_policy(chapters_meta, chapter_index)
        prev_summaries, generated_summaries = await _summarize_missing_previous_chapters(
            client=client,
            book_title=book_title,
            previous_chapters=previous_chapters,
            current_chapter_index=chapter_index,
        )

        chapter_state = _normalize_chapter_state(payload.get("chapter_state"))
        if str(chapter.get("status") or "") == "completed":
            chapter_state["stage"] = "completed"
            chapter_state["current_lens"] = None

        query_seed = f"{chapter_title}\n{chapter_text[:1000]}"
        query_vec = await _embed_one(client, query_seed, input_type="query")
        related_memories = rank_same_book_related_memories(
            memories=same_book_memories,
            query_vector=query_vec,
            current_chapter_index=chapter_index,
            allowed_chapter_indices=spoiler_policy["allowed_indices"],
            top_k=3,
            prefer_other_chapters=True,
        )

        opening_message: Optional[dict[str, Any]] = None
        if not existing_messages:
            chapter_state = {
                "stage": "discussing_lenses",
                "covered_lenses": [],
                "current_lens": LENS_ORDER[0],
                "next_speaker_index": 0,
            }
            if settings.OPENAI_MOCK_MODE:
                opening_text = _build_mock_opening(
                    book_title=book_title,
                    chapter_index=chapter_index,
                    chapter_title=chapter_title,
                    reply_lang=reply_lang,
                    reader_name=reader_name,
                )
            else:
                ctx_text = build_current_chapter_context(chapter_text, max_chars=9000)
                sys_prompt = _build_discussion_system_prompt(
                    book_title=book_title,
                    book_author=book_author,
                    chapter_index=chapter_index,
                    chapter_title=chapter_title,
                    spoiler_policy=spoiler_policy,
                    previous_summaries=prev_summaries,
                    retrieved_prev_excerpts=[],
                    current_chapter_text=ctx_text,
                    related_memories=related_memories,
                    reply_lang=reply_lang,
                    turn_directive="opening",
                    chapter_state=chapter_state,
                    reader_name=reader_name,
                ) + _build_group_participant_instruction(
                    active_ai=active_ai,
                    responders=[opener_profile],
                    is_targeted=False,
                    reply_lang=reply_lang,
                )
                try:
                    opening_text = (
                        await client.chat_completion(
                            messages=[
                                {"role": "system", "content": sys_prompt},
                                {
                                    "role": "user",
                                    "content": (
                                        f"Start our book-club chat with {reader_name or 'the reader'} for Chapter {chapter_index} ('{chapter_title}') "
                                        "in 2-3 short sentences, greeting them by name and asking ONE gentle question about a memorable sentence or atmosphere."
                                    ),
                                },
                            ],
                            temperature=0.6,
                        )
                    ).strip()
                except Exception:
                    opening_text = _build_mock_opening(
                        book_title=book_title,
                        chapter_index=chapter_index,
                        chapter_title=chapter_title,
                        reply_lang=reply_lang,
                        reader_name=reader_name,
                    )

            opening_message = {
                "message_id": uuid.uuid4().hex[:12],
                "chapter_index": chapter_index,
                "role": "assistant",
                "speaker": _speaker_from_profile(opener_profile),
                "text": opening_text,
                "language": reply_lang,
                "korean_translation": opening_text if reply_lang == "ko" else "",
                "focus_tag": LENS_ORDER[0],
                "retrieved_previous_chapters": [],
                "referenced_memories": related_memories,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }

        return {
            "action": "start_chapter",
            "host_storage_enabled": False,
            "opening_message": opening_message,
            "opening_messages": [opening_message] if opening_message else [],
            "participant_count": participant_count,
            "participants": [_speaker_from_profile(p) for p in active_ai],
            "chapter_state": chapter_state,
            "generated_summaries": generated_summaries,
            "previous_summaries": prev_summaries,
            "related_discussions": related_memories,
            "spoiler_guard": {
                "blocked_future_chapters": spoiler_policy["blocked_future_chapters"],
                "allowed_future_chapters": spoiler_policy["allowed_future_chapters"],
            },
            **_model_info_dict(client),
        }

    if action == "send_message":
        book = payload.get("book") or {}
        chapter = payload.get("chapter") or {}
        chapters_meta = payload.get("chapters_meta") or []
        previous_chapters = payload.get("previous_chapters") or []
        chapter_messages = payload.get("chapter_messages") or []
        same_book_memories = payload.get("same_book_memories") or []
        raw_message = str(payload.get("message") or "").strip()
        focus_tag = str(payload.get("focus_tag") or "").strip().lower()

        if not raw_message:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="토론 메시지를 입력해 주세요.",
            )

        book_title = str(book.get("title") or "").strip()
        book_author = str(book.get("author") or "").strip()
        reply_lang = str(book.get("language_mode") or "en").strip().lower()
        if reply_lang not in ("en", "ko"):
            reply_lang = "en"

        chapter_index = int(chapter.get("chapter_index") or 1)
        chapter_title = str(chapter.get("title") or f"Chapter {chapter_index}").strip()
        chapter_text = str(chapter.get("text") or "")

        was_auto_translated = False
        delivered_text = raw_message
        if reply_lang == "en" and _contains_korean(raw_message):
            delivered_text = await _translate_ko_to_en(client, raw_message)
            was_auto_translated = True

        spoiler_policy = _compute_spoiler_policy(chapters_meta, chapter_index)
        prev_summaries, generated_summaries = await _summarize_missing_previous_chapters(
            client=client,
            book_title=book_title,
            previous_chapters=previous_chapters,
            current_chapter_index=chapter_index,
        )

        # Token-saving on-demand previous chapter excerpts (client searches its own local files and passes matches,
        # or if client passed excerpt text we validate & cap it)
        combined_query = f"{raw_message} {delivered_text}".strip()
        retrieved_prev: list[dict[str, Any]] = []
        for prev in previous_chapters:
            if not isinstance(prev, dict):
                continue
            p_idx = int(prev.get("chapter_index") or 0)
            if p_idx <= 0 or p_idx >= chapter_index:
                continue
            p_title = str(prev.get("title") or f"Chapter {p_idx}")
            excerpt = str(prev.get("relevant_excerpt") or "").strip()
            overlap = int(prev.get("matched_tokens") or 0)
            if not excerpt and prev.get("summary_source_text"):
                excerpt, overlap = extract_relevant_excerpt_from_text(
                    str(prev.get("summary_source_text") or ""),
                    combined_query,
                    max_chars=1600,
                )
            if excerpt:
                retrieved_prev.append(
                    {
                        "chapter_index": p_idx,
                        "title": p_title,
                        "excerpt": excerpt[:1600],
                        "matched_tokens": max(1, overlap),
                    }
                )
        retrieved_prev.sort(key=lambda x: (-x["matched_tokens"], x["chapter_index"]))
        retrieved_prev = retrieved_prev[:2]

        # Same-book-only embedding similarity search (strictly in-memory from visitor's local memories!)
        query_vec = await _embed_one(client, f"{chapter_title}\n{delivered_text}\n{raw_message}", input_type="query")
        related_memories = rank_same_book_related_memories(
            memories=same_book_memories,
            query_vector=query_vec,
            current_chapter_index=chapter_index,
            allowed_chapter_indices=spoiler_policy["allowed_indices"],
            top_k=3,
            prefer_other_chapters=True,
        )

        # Advance 1-topic-at-a-time conversational pacing
        chapter_state = _normalize_chapter_state(payload.get("chapter_state"))
        chapter_state, turn_directive = _advance_chapter_state(
            chapter_state,
            focus_tag=focus_tag,
            raw_user_text=raw_message,
            delivered_text=delivered_text,
        )

        # Resolve active AI participants & who responds this turn (targeted vs everyone round-robin)
        participant_count = _normalize_participant_count(
            payload.get("participant_count") or book.get("participant_count")
        )
        active_ai = _get_active_ai_participants(
            participant_count,
            payload.get("selected_participant_ids") or book.get("selected_participant_ids"),
            payload.get("participant_personas") or book.get("participant_personas"),
        )
        responders, is_targeted, next_speaker_idx = _resolve_responders(
            active_ai=active_ai,
            target_participant_ids=payload.get("target_participant_ids"),
            raw_message=raw_message,
            delivered_text=delivered_text,
            next_speaker_index=chapter_state.get("next_speaker_index", 0),
            chapter_messages=chapter_messages,
        )
        chapter_state["next_speaker_index"] = next_speaker_idx

        mock_replies = _build_mock_group_replies(
            responders=responders,
            chapter_index=chapter_index,
            chapter_title=chapter_title,
            reply_lang=reply_lang,
            turn_directive=turn_directive,
            retrieved_prev=retrieved_prev,
            related_memories=related_memories,
            raw_user_text=raw_message,
            delivered_text=delivered_text,
            reader_name=reader_name,
            is_targeted=is_targeted,
        )

        generated_replies: list[dict[str, Any]] = []
        if settings.OPENAI_MOCK_MODE:
            generated_replies = mock_replies
        else:
            current_ctx = build_current_chapter_context(
                chapter_text,
                query_text=combined_query,
                max_chars=11000,
            )
            sys_prompt = _build_discussion_system_prompt(
                book_title=book_title,
                book_author=book_author,
                chapter_index=chapter_index,
                chapter_title=chapter_title,
                spoiler_policy=spoiler_policy,
                previous_summaries=prev_summaries,
                retrieved_prev_excerpts=retrieved_prev,
                current_chapter_text=current_ctx,
                related_memories=related_memories,
                reply_lang=reply_lang,
                turn_directive=turn_directive,
                chapter_state=chapter_state,
                reader_name=reader_name,
            ) + _build_group_participant_instruction(
                active_ai=active_ai,
                responders=responders,
                is_targeted=is_targeted,
                reply_lang=reply_lang,
            )
            llm_messages: list[dict[str, str]] = [{"role": "system", "content": sys_prompt}]
            for hist in chapter_messages[-10:]:
                if not isinstance(hist, dict):
                    continue
                r = hist.get("role")
                if r in ("user", "assistant"):
                    c_text = (
                        str(hist.get("delivered_text") or hist.get("text") or "")
                        if r == "user"
                        else str(hist.get("text") or "")
                    )
                    if r == "assistant" and isinstance(hist.get("speaker"), dict):
                        sp_name = hist["speaker"].get("name_en") or hist["speaker"].get("name_ko") or ""
                        if sp_name:
                            c_text = f"[{sp_name}]: {c_text}"
                    if c_text.strip():
                        llm_messages.append({"role": r, "content": c_text[:1800]})

            lens_hint = ""
            if focus_tag in DISCUSSION_LENSES:
                lens_hint = f"[Discussion Focus: {DISCUSSION_LENSES[focus_tag]['en']}]\n"
            orig_hint = (
                f"[Reader's original Korean message: {raw_message}]\n"
                if was_auto_translated
                else ""
            )
            target_hint = (
                f"[Addressed specifically to: {', '.join(p['name_en'] for p in responders)}]\n"
                if is_targeted
                else (
                    "[Addressed to everyone — reply one by one in the required order]\n"
                    if len(responders) > 1
                    else ""
                )
            )
            llm_messages.append(
                {"role": "user", "content": f"{lens_hint}{target_hint}{orig_hint}{delivered_text}"}
            )

            try:
                raw_out = (await client.chat_completion(messages=llm_messages, temperature=0.65)).strip()
                if not raw_out or raw_out.startswith("[Mock:"):
                    generated_replies = mock_replies
                elif len(responders) == 1:
                    generated_replies = [{"speaker": responders[0], "text": raw_out}]
                else:
                    parsed = _extract_json_object(raw_out)
                    parsed_list = parsed.get("replies") if isinstance(parsed, dict) else None
                    by_speaker_id: dict[str, str] = {}
                    if isinstance(parsed_list, list):
                        for item in parsed_list:
                            if not isinstance(item, dict):
                                continue
                            sid = str(item.get("speaker_id") or "").strip()
                            txt = str(item.get("text") or "").strip()
                            if sid and txt and sid not in by_speaker_id:
                                by_speaker_id[sid] = txt
                    for idx, p in enumerate(responders):
                        txt = by_speaker_id.get(p["id"]) or mock_replies[idx]["text"]
                        generated_replies.append({"speaker": p, "text": txt})
            except Exception:
                generated_replies = mock_replies

        now_iso = datetime.now(timezone.utc).isoformat()
        speaker_label = reader_name or "Reader"
        user_msg = {
            "message_id": uuid.uuid4().hex[:12],
            "chapter_index": chapter_index,
            "role": "user",
            "sender_name": reader_name,
            "text": raw_message,
            "delivered_text": delivered_text,
            "was_auto_translated_to_en": was_auto_translated,
            "focus_tag": focus_tag,
            "addressed_mode": "targeted" if is_targeted else "everyone",
            "target_participants": [_speaker_from_profile(p) for p in responders] if is_targeted else [],
            "created_at": now_iso,
        }
        ai_msgs: list[dict[str, Any]] = []
        for idx, item in enumerate(generated_replies):
            p = item["speaker"]
            reply_text = str(item["text"]).strip()
            ai_msgs.append(
                {
                    "message_id": uuid.uuid4().hex[:12],
                    "chapter_index": chapter_index,
                    "role": "assistant",
                    "speaker": _speaker_from_profile(p),
                    "text": reply_text,
                    "language": reply_lang,
                    "korean_translation": reply_text if reply_lang == "ko" else "",
                    "focus_tag": focus_tag if idx == 0 else "",
                    "addressed_mode": "targeted" if is_targeted else "everyone",
                    "retrieved_previous_chapters": [
                        {"chapter_index": r["chapter_index"], "title": r["title"]} for r in retrieved_prev
                    ]
                    if idx == 0
                    else [],
                    "referenced_memories": related_memories if idx == 0 else [],
                    "created_at": now_iso,
                }
            )
        primary_ai_msg = ai_msgs[0]
        combined_ai_excerpt = " / ".join(
            f"{m['speaker']['name_en']}: {m['text'][:120]}" for m in ai_msgs
        )

        memory_text = (
            f"Chapter {chapter_index} ({chapter_title}) "
            f"[{focus_tag or 'discussion'}]: {speaker_label} said: {delivered_text[:300]} | "
            f"Club noted: {combined_ai_excerpt[:240]}"
        )
        mem_vector = await _embed_one(client, f"{memory_text}\n{raw_message}", input_type="passage")
        new_memory = {
            "memory_id": uuid.uuid4().hex[:12],
            "chapter_index": chapter_index,
            "chapter_title": chapter_title,
            "focus_tag": focus_tag,
            "summary_text": f"{speaker_label}: {raw_message[:180]} / {combined_ai_excerpt[:180]}",
            "user_excerpt": raw_message[:240],
            "ai_excerpt": combined_ai_excerpt[:240],
            "embedding_provider": client.embedding_provider,
            "embedding_model": client.embedding_model,
            "vector": mem_vector,
            "created_at": now_iso,
        }

        auto_completed = turn_directive == "close_chapter"
        return {
            "action": "send_message",
            "host_storage_enabled": False,
            "user_message": user_msg,
            "assistant_message": primary_ai_msg,
            "assistant_messages": ai_msgs,
            "participant_count": participant_count,
            "participants": [_speaker_from_profile(p) for p in active_ai],
            "addressed_mode": "targeted" if is_targeted else "everyone",
            "responded_speaker_ids": [p["id"] for p in responders],
            "new_memory": new_memory,
            "chapter_state": chapter_state,
            "auto_completed": auto_completed,
            "generated_summaries": generated_summaries,
            "previous_summaries": prev_summaries,
            "retrieved_previous_chapters": [
                {"chapter_index": r["chapter_index"], "title": r["title"]} for r in retrieved_prev
            ],
            "referenced_discussions": related_memories,
            "spoiler_guard": {
                "blocked_future_chapters": spoiler_policy["blocked_future_chapters"],
                "allowed_future_chapters": spoiler_policy["allowed_future_chapters"],
            },
            **_model_info_dict(client),
        }

    if action == "speak":
        # Read-aloud (chapter sentence or discussion message) via the same TTS path as English study
        src_text = str(payload.get("text") or "").strip()
        if not src_text:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="읽어줄 문장이 비어 있습니다.",
            )
        language = str(payload.get("language") or "").strip().lower() or _detect_speech_language(src_text)
        gender = "male" if str(payload.get("gender") or "").strip().lower() == "male" else "female"
        speech_res = await client.generate_speech(text=src_text, gender=gender, language=language)
        return {
            "action": "speak",
            "host_storage_enabled": False,
            **speech_res,
            "language": language,
            **_model_info_dict(client),
        }

    if action == "translate_message":
        src_text = str(payload.get("text") or "").strip()
        if not src_text:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="번역할 텍스트가 비어 있습니다.",
            )
        ko_text = (
            src_text
            if _is_predominantly_korean(src_text)
            else await _translate_en_to_ko(client, src_text)
        )
        return {
            "action": "translate_message",
            "host_storage_enabled": False,
            "korean_translation": ko_text,
        }

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"지원하지 않는 독서 토론 action입니다: {action}",
    )
