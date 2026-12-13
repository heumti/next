import re
from typing import Optional

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def split_diary_paragraphs(content: str) -> list[str]:
    """Split diary text into paragraphs; each paragraph gets its own embedding vector.

    Blank-line separated paragraphs are preferred. Without blank lines, every non-empty line is a
    paragraph. Mirrors splitDiaryParagraphs in the frontend (PictureDiaryApp/diaryLocalStore.js).
    """
    raw = (content or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    if not raw:
        return []

    blank_parts = [p.strip() for p in re.split(r"\n\s*\n+", raw) if p.strip()]
    if len(blank_parts) >= 2:
        return blank_parts

    line_parts = [ln.strip() for ln in raw.split("\n") if ln.strip()]
    return line_parts if line_parts else [raw]


def normalize_entry_date(raw_date: Optional[str], fallback_date: str) -> str:
    val = (raw_date or "").strip()
    if _DATE_RE.match(val):
        return val
    return fallback_date
