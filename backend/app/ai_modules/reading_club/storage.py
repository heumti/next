import math
import re
from typing import Any

_TOKEN_RE = re.compile(r"[0-9A-Za-z가-힣]{2,}")


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = 0.0
    na = 0.0
    nb = 0.0
    for a, b in zip(vec_a, vec_b):
        fa = float(a)
        fb = float(b)
        dot += fa * fb
        na += fa * fa
        nb += fb * fb
    if na <= 1e-12 or nb <= 1e-12:
        return 0.0
    return dot / (math.sqrt(na) * math.sqrt(nb))


def rank_same_book_related_memories(
    *,
    memories: list[dict[str, Any]],
    query_vector: list[float],
    current_chapter_index: int,
    allowed_chapter_indices: set[int],
    top_k: int = 4,
    min_score: float = 0.12,
    prefer_other_chapters: bool = True,
) -> list[dict[str, Any]]:
    """Rank similar past discussions strictly from in-memory SAME-BOOK memories supplied by the client.

    No host disk or host DB is read or written. Enforces spoiler guard via `allowed_chapter_indices`.
    """
    if not memories or not query_vector:
        return []

    scored: list[dict[str, Any]] = []
    for mem in memories:
        if not isinstance(mem, dict):
            continue
        ch_idx = int(mem.get("chapter_index") or 0)
        if ch_idx not in allowed_chapter_indices:
            continue
        vec = mem.get("vector") or []
        sim = cosine_similarity(query_vector, vec)
        if sim < min_score:
            continue
        cross_bonus = 0.04 if (prefer_other_chapters and ch_idx != current_chapter_index) else 0.0
        scored.append(
            {
                "memory_id": str(mem.get("memory_id") or ""),
                "chapter_index": ch_idx,
                "chapter_title": str(mem.get("chapter_title") or f"Chapter {ch_idx}"),
                "focus_tag": str(mem.get("focus_tag") or ""),
                "summary_text": str(mem.get("summary_text") or ""),
                "user_excerpt": str(mem.get("user_excerpt") or ""),
                "ai_excerpt": str(mem.get("ai_excerpt") or ""),
                "created_at": str(mem.get("created_at") or ""),
                "similarity": round(sim, 4),
                "similarity_percent": round(sim * 100, 1),
                "_rank": sim + cross_bonus,
            }
        )

    scored.sort(key=lambda x: x["_rank"], reverse=True)
    results: list[dict[str, Any]] = []
    for item in scored[:top_k]:
        item.pop("_rank", None)
        results.append(item)
    return results


def extract_relevant_excerpt_from_text(
    chapter_text: str,
    query_text: str,
    max_chars: int = 2200,
) -> tuple[str, int]:
    """Find the most relevant paragraphs from a chapter's text for token-saving lookup."""
    if not (chapter_text or "").strip():
        return "", 0
    query_tokens = {tok.lower() for tok in _TOKEN_RE.findall(query_text or "")}
    if not query_tokens:
        return "", 0

    paragraphs = [p.strip() for p in re.split(r"\n\s*\n+", chapter_text) if p.strip()]
    if not paragraphs:
        return "", 0

    scored: list[tuple[int, int, str]] = []
    for idx, para in enumerate(paragraphs):
        para_tokens = {tok.lower() for tok in _TOKEN_RE.findall(para)}
        overlap = len(query_tokens & para_tokens)
        if overlap > 0:
            scored.append((overlap, idx, para))

    if not scored:
        return "", 0

    scored.sort(key=lambda x: (-x[0], x[1]))
    chosen: list[tuple[int, str]] = []
    total_len = 0
    best_overlap = scored[0][0]
    for _ov, idx, para in scored[:4]:
        if total_len + len(para) > max_chars and chosen:
            break
        chosen.append((idx, para))
        total_len += len(para) + 2

    chosen.sort(key=lambda x: x[0])
    return "\n\n".join(p for _, p in chosen)[:max_chars], best_overlap


def build_current_chapter_context(chapter_text: str, query_text: str = "", max_chars: int = 12000) -> str:
    """Keep current chapter context within a predictable token budget while preserving relevance."""
    cleaned = (chapter_text or "").strip()
    if len(cleaned) <= max_chars:
        return cleaned

    head = cleaned[:4500]
    tail = cleaned[-2500:]
    mid = cleaned[4500:-2500]
    excerpt, _ = extract_relevant_excerpt_from_text(mid, query_text, max_chars=4200)
    if excerpt:
        return f"{head}\n\n[...Relevant Passage...]\n{excerpt}\n\n[...Chapter Ending...]\n{tail}"
    return f"{head}\n\n[...Middle Excerpt...]\n{mid[:4200]}\n\n[...Chapter Ending...]\n{tail}"
