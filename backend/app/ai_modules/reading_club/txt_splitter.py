import io
import re
from dataclasses import dataclass
from typing import Optional

MAX_SCAN_BYTES = 30 * 1024  # 30 KB limit for initial TOC scan & max chunk size
SMALL_CHUNK_BYTES = 4 * 1024  # Read in small 4 KB increments while scanning for Contents

# TOC header lines (English & Korean)
_TOC_HEADER_RE = re.compile(
    r"^\s*(?:table\s+of\s+contents|contents|목\s*차|차\s*례)\s*[:.\-—]*\s*$",
    re.IGNORECASE,
)

# Non-discussion front/back matter to exclude from reading discussions
_EXCLUDED_SECTION_RE = re.compile(
    r"^(?:"
    r"table\s+of\s+contents|contents|목\s*차|차\s*례|"
    r"list\s+of\s+illustrations|table\s+of\s+illustrations|illustrations|"
    r"preface|foreword|introduction|introductory\s+note|acknowledg(?:e)?ments?|dedication|copyright|title\s*page|"
    r"author['’]?s?\s+(?:note|preface|introduction|foreword)|"
    r"publisher['’]?s?\s+(?:note|preface|introduction|foreword)|"
    r"editor['’]?s?\s+(?:note|preface|introduction|foreword)|"
    r"translator['’]?s?\s+(?:note|preface|introduction|foreword)|"
    r"etymology|extracts|epigraph|dramatis\s+personae|cast\s+of\s+characters|list\s+of\s+characters|chronology|"
    r"note\s+to\s+the\s+reader|about\s+the\s+author|on\s+the\s+author|"
    r"서\s*문|머리말|머리글|프롤로그|들어가며|여는\s*글|들어가는\s*글|추천사|감사의\s*글|저자\s*소개|역자\s*서문|역자\s*머리말|옮긴이의\s*글|판권|일러두기|삽화\s*목록|출판사\s*서문|편집자\s*주"
    r")\b",
    re.IGNORECASE,
)

# Project Gutenberg boilerplate start/end markers
_GUTENBERG_START_RE = re.compile(
    r"^\*{3}\s*START\s+OF\s+(?:THE|THIS)\s+PROJECT\s+GUTENBERG\s+EBOOK[^\n]*\*{3}\s*$",
    re.IGNORECASE | re.MULTILINE,
)
_GUTENBERG_END_RE = re.compile(
    r"^\*{3}\s*END\s+OF\s+(?:THE|THIS)\s+PROJECT\s+GUTENBERG\s+EBOOK[^\n]*\*{3}\s*$",
    re.IGNORECASE | re.MULTILINE,
)

# Recognize structured TOC entry lines (e.g. "Chapter 1: ...", "CHAPTER I. ...", "1. ...", "제1장 ...")
_TOC_ENTRY_LINE_RE = re.compile(
    r"^\s*(?:"
    r"(?:chapter|chap\.?|part|book|section|act)\s+[0-9ivxlcdm]+(?:\s*[:.\-—]\s*.*|\s+.*|$)|"
    r"제\s*\d+\s*[장부편절화](?:\s*[:.\-—]\s*.*|\s+.*|$)|"
    r"\d+\s*[장부편절화](?:\s*[:.\-—]\s*.*|\s+.*|$)|"
    r"\d{1,3}\s*[.)]\s+\S.*|"
    r"[ivxlcdm]{1,6}\s*[.)]\s+\S.*"
    r")$",
    re.IGNORECASE,
)

# Strip trailing page numbers or dotted leaders from TOC lines (e.g. "Chapter 1. Dawn .... 12")
_TOC_TRAILING_PAGE_RE = re.compile(r"(?:\s*[.\-·_]{2,}\s*|\s{2,})\d+\s*$")

# Word-form English chapter numbers (for books like "Chapter One", "CHAPTER TWENTY-TWO")
_EN_WORD_NUM = (
    r"(?:one|two|three|four|five|six|seven|eight|nine|ten|"
    r"eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|"
    r"twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\s\-](?:one|two|three|four|five|six|seven|eight|nine))?"
)

# Standalone body chapter/section marker patterns (used when no explicit Contents/TOC exists)
_CHAPTER_MARKER_RE = re.compile(
    rf"^(?:\[)?(?:chapter|chap\.?)\s+(?P<num>[0-9]{{1,3}}|[ivxlcdm]{{1,7}}|{_EN_WORD_NUM})(?P<rest>.*)$",
    re.IGNORECASE,
)
_KOREAN_CHAPTER_MARKER_RE = re.compile(
    r"^(?:\[)?(?:제\s*(?P<num1>\d{1,3})\s*[장부편절화]|(?P<num2>\d{1,3})\s*[장부편절화])(?P<rest>.*)$"
)
_PART_BOOK_MARKER_RE = re.compile(
    rf"^(?:\[)?(?:part|book|volume|vol\.?|act|letter|canto)\s+(?P<num>[0-9]{{1,3}}|[ivxlcdm]{{1,7}}|{_EN_WORD_NUM})(?P<rest>.*)$",
    re.IGNORECASE,
)
_SECTION_MARKER_RE = re.compile(
    r"^(?:\[)?(?:section|sec\.?)\s+(?P<num>[0-9]{1,3}|[ivxlcdm]{1,7})(?P<rest>.*)$",
    re.IGNORECASE,
)
_BARE_ROMAN_MARKER_RE = re.compile(r"^(?P<num>[IVXLCDM]{1,7})\.?\s*$")
_BARE_ARABIC_MARKER_RE = re.compile(r"^(?:[-—*#]+\s*)?(?P<num>\d{1,3})\.?(?:\s*[-—*#]+)?\s*$")

# Guard against English narrative prose lines starting with "Chapter 3 was..."
_PROSE_VERB_AFTER_NUM_RE = re.compile(
    r"^\s+(?:is|are|was|were|be|been|being|has|have|had|will|would|shall|should|can|could|may|might|must|"
    r"begins|began|ends|ended|opens|closes|tells|told|shows|showed|describes|contains|follows|gives|takes|makes)\b",
    re.IGNORECASE,
)

# Front-matter heading detector used when summarizing excluded front-matter before Chapter 1
_FRONT_MATTER_LINE_RE = re.compile(
    r"^(?:\[Illustration:\s*)?"
    r"(table\s+of\s+contents|contents|목\s*차|차\s*례|"
    r"list\s+of\s+illustrations|table\s+of\s+illustrations|"
    r"preface|foreword|introduction|introductory\s+note|dedication|acknowledg(?:e)?ments?|"
    r"author['’]?s?\s+(?:note|preface|introduction|foreword)|"
    r"publisher['’]?s?\s+(?:note|preface|introduction|foreword)|"
    r"editor['’]?s?\s+(?:note|preface|introduction|foreword)|"
    r"translator['’]?s?\s+(?:note|preface|introduction|foreword)|"
    r"서\s*문|머리말|머리글|프롤로그|추천사|감사의\s*글|역자\s*서문|역자\s*머리말|옮긴이의\s*글|일러두기|삽화\s*목록)"
    r"[\s.:—\-\]]*$",
    re.IGNORECASE,
)


@dataclass
class SplitChapter:
    chapter_index: int
    title: str
    text: str
    byte_size: int


@dataclass
class TxtSplitResult:
    split_method: str  # "txt_toc" | "txt_chapter_markers" | "txt_chunk_30k"
    toc_detected: bool
    initial_scan_bytes: int
    total_bytes: int
    excluded_sections: list[str]
    chapters: list[SplitChapter]


def decode_txt_bytes(raw_bytes: bytes) -> str:
    """Decode uploaded .txt bytes gracefully across UTF-8, UTF-8-BOM, CP949/EUC-KR, and Latin-1."""
    for enc in ("utf-8-sig", "utf-8", "cp949", "euc-kr", "utf-16"):
        try:
            return raw_bytes.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw_bytes.decode("latin-1", errors="replace")


def is_excluded_section_title(title: str) -> bool:
    cleaned = re.sub(r"^[\s\-—*#•·]+", "", (title or "").strip())
    if not cleaned:
        return True
    return bool(_EXCLUDED_SECTION_RE.match(cleaned))


def _normalize_heading_key(text: str) -> str:
    s = _TOC_TRAILING_PAGE_RE.sub("", (text or "").strip())
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"[:.\-—_]+$", "", s).strip()
    return s.lower()


def _extract_toc_from_prefix(prefix_text: str) -> tuple[bool, list[str], int]:
    """Inspect a small prefix buffer for a Table of Contents block.

    Returns (toc_found, raw_toc_entries, body_start_char_offset).
    """
    lines = prefix_text.splitlines(keepends=True)
    char_offsets: list[int] = []
    pos = 0
    for ln in lines:
        char_offsets.append(pos)
        pos += len(ln)

    toc_header_idx: Optional[int] = None
    for idx, ln in enumerate(lines):
        if _TOC_HEADER_RE.match(ln.strip()):
            toc_header_idx = idx
            break

    if toc_header_idx is None:
        return False, [], 0

    entries: list[str] = []
    blank_streak = 0
    end_idx = toc_header_idx + 1

    for idx in range(toc_header_idx + 1, len(lines)):
        stripped = lines[idx].strip()
        if not stripped:
            blank_streak += 1
            if entries and blank_streak >= 2:
                end_idx = idx + 1
                break
            continue

        blank_streak = 0
        # Stop if the line is too long to be a TOC entry (looks like narrative prose)
        if len(stripped) > 130:
            end_idx = idx
            break

        cleaned = _TOC_TRAILING_PAGE_RE.sub("", stripped).strip()
        if _TOC_ENTRY_LINE_RE.match(cleaned) or is_excluded_section_title(cleaned):
            # If we already collected >=2 entries and encounter the FIRST entry repeated,
            # the real body has started!
            if len(entries) >= 2 and _normalize_heading_key(cleaned) == _normalize_heading_key(entries[0]):
                end_idx = idx
                break
            entries.append(cleaned)
            end_idx = idx + 1
        elif entries and len(stripped) <= 80 and not stripped.endswith((".", "!", "?", "다.", "요.")):
            # Allow unnumbered short TOC lines (e.g. "Preface", "Epilogue", "The Arrival")
            if len(entries) >= 2 and _normalize_heading_key(cleaned) == _normalize_heading_key(entries[0]):
                end_idx = idx
                break
            entries.append(cleaned)
            end_idx = idx + 1
        else:
            end_idx = idx
            break

    if len(entries) < 2:
        return False, [], 0

    body_offset = char_offsets[end_idx] if end_idx < len(char_offsets) else len(prefix_text)
    return True, entries, body_offset


def _find_heading_positions(full_text: str, toc_entries: list[str], start_offset: int) -> list[tuple[str, int, int]]:
    """Locate each TOC heading sequentially in the body text after the TOC block.

    Returns list of (entry_title, heading_line_start, heading_line_end).
    """
    lines = full_text.splitlines(keepends=True)
    line_spans: list[tuple[int, int, str, str]] = []
    pos = 0
    for ln in lines:
        ln_end = pos + len(ln)
        if pos >= start_offset:
            stripped = ln.strip()
            if stripped and len(stripped) <= 160:
                line_spans.append((pos, ln_end, stripped, _normalize_heading_key(stripped)))
        pos = ln_end

    found: list[tuple[str, int, int]] = []
    search_cursor = 0

    for entry in toc_entries:
        target_key = _normalize_heading_key(entry)
        if not target_key:
            continue

        # Also extract leading chapter marker e.g. "chapter 1" / "제1장" for resilient matching
        marker_match = re.match(
            r"^((?:chapter|chap\.?|part|book|section)\s+[0-9ivxlcdm]+|제\s*\d+\s*[장부편절화]|\d+\s*[장부편절화])",
            target_key,
            re.IGNORECASE,
        )
        marker_prefix = marker_match.group(1).lower() if marker_match else None

        matched_idx: Optional[int] = None
        for i in range(search_cursor, len(line_spans)):
            _, _, _raw, norm_line = line_spans[i]
            if norm_line == target_key:
                matched_idx = i
                break
            if len(target_key) >= 4 and (norm_line.startswith(target_key) or target_key.startswith(norm_line) and len(norm_line) >= 4):
                matched_idx = i
                break
            if marker_prefix and (
                norm_line == marker_prefix
                or norm_line.startswith(marker_prefix + " ")
                or norm_line.startswith(marker_prefix + ":")
                or norm_line.startswith(marker_prefix + ".")
                or norm_line.startswith(marker_prefix + "-")
            ):
                matched_idx = i
                break

        if matched_idx is not None:
            l_start, l_end, _, _ = line_spans[matched_idx]
            found.append((entry, l_start, l_end))
            search_cursor = matched_idx + 1

    return found


def _strip_gutenberg_boilerplate(text: str) -> tuple[str, int, list[str]]:
    """Strip Project Gutenberg header/license boilerplate if present.

    Returns (cleaned_text, header_cut_char_offset, excluded_labels).
    """
    excluded: list[str] = []
    start_offset = 0
    end_offset = len(text)

    m_start = _GUTENBERG_START_RE.search(text)
    if m_start and m_start.end() < len(text) // 2:
        start_offset = m_start.end()
        excluded.append("Project Gutenberg Header")

    m_end = _GUTENBERG_END_RE.search(text, start_offset)
    if m_end and m_end.start() > start_offset:
        end_offset = m_end.start()
        excluded.append("Project Gutenberg License / Footer")

    return text[start_offset:end_offset], start_offset, excluded


def _roman_to_int(roman: str) -> Optional[int]:
    """Convert standard Roman numeral (I..MMMCMXCIX) to integer, or None if invalid."""
    s = (roman or "").strip().upper()
    if not s or not re.fullmatch(r"[IVXLCDM]+", s):
        return None
    vals = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100, "D": 500, "M": 1000}
    total = 0
    prev = 0
    for ch in reversed(s):
        v = vals[ch]
        if v < prev:
            total -= v
        else:
            total += v
            prev = v
    return total if 1 <= total <= 500 else None


def _clean_chapter_marker_title(raw_line: str) -> str:
    """Clean stray illustration brackets (e.g. 'Chapter I.]' -> 'Chapter I.') from a chapter heading."""
    t = raw_line.strip()
    if t.startswith("[") and t.endswith("]"):
        t = t[1:-1].strip()
    elif t.endswith("]") and "[" not in t:
        t = t[:-1].strip()
    t = re.sub(r"\s+", " ", t).strip()
    return t


def _extract_front_matter_labels(front_text: str) -> list[str]:
    """Identify excluded front-matter headings (Preface, List of Illustrations, 서문, etc.) before Chapter 1."""
    labels: list[str] = []
    seen: set[str] = set()
    for ln in front_text.splitlines():
        st = ln.strip()
        if not st or len(st) > 90:
            continue
        m = _FRONT_MATTER_LINE_RE.match(st)
        if m:
            label = re.sub(r"\s+", " ", m.group(1)).strip()
            key = label.lower()
            if key not in seen:
                seen.add(key)
                labels.append(label)
    if not labels and len(front_text.strip()) >= 80:
        labels.append("Front Matter / 서문·표지")
    return labels


def _is_valid_marker_rest(rest: str, full_stripped: str) -> bool:
    """Validate text trailing a chapter/part number to avoid narrative prose false positives."""
    if len(full_stripped) > 100:
        return False
    if _TOC_TRAILING_PAGE_RE.search(full_stripped):
        return False
    if full_stripped.endswith((",", ";")):
        return False

    r = rest.strip()
    if not r:
        return True
    # Allow pure punctuation or Gutenberg closing bracket (e.g. "Chapter I.", "Chapter I.]", "Chapter 1:")
    if re.fullmatch(r"[\].:;\-—*#]+", r):
        return True
    # If separated by explicit heading punctuation (: . - —), allow concise subtitle up to 80 chars
    if re.match(r"^\s*[:.\-—]\s*\S", rest):
        subtitle = re.sub(r"^\s*[:.\-—]\s*", "", rest).rstrip("]").strip()
        if len(subtitle) <= 80 and not _PROSE_VERB_AFTER_NUM_RE.match(" " + subtitle):
            return True
        return False
    # If followed by whitespace + words without punctuation (e.g. "Chapter 1 The Arrival" or "제1장 시작")
    if re.match(r"^\s+\S", rest):
        if _PROSE_VERB_AFTER_NUM_RE.match(rest):
            return False
        if len(full_stripped) <= 65 and not full_stripped.endswith((".", "!", "?", "다.", "요.")):
            return True
    return False


def _detect_and_split_by_chapter_markers(text: str) -> Optional[tuple[list[SplitChapter], list[str]]]:
    """Tier 2 deterministic splitter: detect standalone chapter/section markers when no explicit TOC exists.

    Supports English (Chapter I., CHAPTER II., Chapter I.], Chapter 1, Part I, Book I, Section 1, bare Roman/Arabic)
    and Korean (제1장, 1장, 제1화, 제1부) markers while rejecting TOC/List-of-Illustrations lines and narrative prose.
    Automatically excludes all front-matter appearing before the first real chapter.
    """
    lines = text.splitlines(keepends=True)
    if not lines:
        return None

    # Precompute offsets and stripped lines
    line_meta: list[tuple[int, int, str]] = []
    pos = 0
    for ln in lines:
        end = pos + len(ln)
        line_meta.append((pos, end, ln.strip()))
        pos = end

    def _is_blank(idx: int) -> bool:
        if idx < 0 or idx >= len(line_meta):
            return True
        return line_meta[idx][2] == ""

    def _collect_family(family_name: str) -> list[tuple[str, int, int, Optional[int]]]:
        """Return list of (clean_title, line_start, line_end, optional_numeric_order)."""
        matches: list[tuple[str, int, int, Optional[int]]] = []
        for idx, (l_start, l_end, stripped) in enumerate(line_meta):
            if not stripped or len(stripped) > 100:
                continue
            if stripped[0] in ('"', "'", "“", "‘", "「", "『"):
                continue

            if family_name == "chapter":
                m = _CHAPTER_MARKER_RE.match(stripped)
                if not m:
                    continue
                if not _is_valid_marker_rest(m.group("rest"), stripped):
                    continue
                # Must not be embedded mid-paragraph (either preceded by blank line, start, or Gutenberg [Illustration:)
                prev_ok = _is_blank(idx - 1) or (
                    idx > 0 and line_meta[idx - 1][2].startswith("[Illustration")
                )
                if not prev_ok:
                    continue
                matches.append((_clean_chapter_marker_title(stripped), l_start, l_end, None))

            elif family_name == "korean_chapter":
                m = _KOREAN_CHAPTER_MARKER_RE.match(stripped)
                if not m:
                    continue
                if not _is_valid_marker_rest(m.group("rest"), stripped):
                    continue
                if not _is_blank(idx - 1):
                    continue
                num_str = m.group("num1") or m.group("num2")
                matches.append((_clean_chapter_marker_title(stripped), l_start, l_end, int(num_str)))

            elif family_name == "part_book":
                m = _PART_BOOK_MARKER_RE.match(stripped)
                if not m:
                    continue
                if not _is_valid_marker_rest(m.group("rest"), stripped):
                    continue
                if not _is_blank(idx - 1):
                    continue
                matches.append((_clean_chapter_marker_title(stripped), l_start, l_end, None))

            elif family_name == "section":
                m = _SECTION_MARKER_RE.match(stripped)
                if not m:
                    continue
                if not _is_valid_marker_rest(m.group("rest"), stripped):
                    continue
                if not _is_blank(idx - 1):
                    continue
                matches.append((_clean_chapter_marker_title(stripped), l_start, l_end, None))

            elif family_name == "bare_roman":
                if not (_is_blank(idx - 1) and _is_blank(idx + 1)):
                    continue
                m = _BARE_ROMAN_MARKER_RE.match(stripped)
                if not m:
                    continue
                val = _roman_to_int(m.group("num"))
                if val is not None:
                    matches.append((f"Chapter {m.group('num').upper()}", l_start, l_end, val))

            elif family_name == "bare_arabic":
                if not (_is_blank(idx - 1) and _is_blank(idx + 1)):
                    continue
                m = _BARE_ARABIC_MARKER_RE.match(stripped)
                if not m:
                    continue
                val = int(m.group("num"))
                if 1 <= val <= 500:
                    matches.append((f"Chapter {val}", l_start, l_end, val))

        return matches

    def _build_chapters_from_candidates(
        candidates: list[tuple[str, int, int, Optional[int]]],
        require_sequential: bool = False,
        min_chapters: int = 2,
    ) -> Optional[tuple[list[SplitChapter], list[str]]]:
        if len(candidates) < min_chapters:
            return None

        if require_sequential:
            # Keep longest monotonically increasing sequence starting at 1 or 2
            seq: list[tuple[str, int, int, Optional[int]]] = []
            for cand in candidates:
                val = cand[3]
                if val is None:
                    continue
                if not seq:
                    if val in (1, 2):
                        seq.append(cand)
                else:
                    prev_val = seq[-1][3] or 0
                    if prev_val < val <= prev_val + 3:
                        seq.append(cand)
            candidates = seq
            if len(candidates) < min_chapters:
                return None

        # Discard any leading cluster of empty/tiny-body TOC-like lines (e.g. untitled TOC before Chapter 1)
        real_candidates: list[tuple[str, int, int, Optional[int]]] = []
        for idx, cand in enumerate(candidates):
            next_start = candidates[idx + 1][1] if idx + 1 < len(candidates) else len(text)
            body = text[cand[2]:next_start].strip()
            if len(body.encode("utf-8")) >= 45:
                real_candidates.append(cand)

        if len(real_candidates) < min_chapters:
            return None

        chapters: list[SplitChapter] = []
        excluded: list[str] = []

        first_start = real_candidates[0][1]
        if first_start > 0:
            excluded.extend(_extract_front_matter_labels(text[:first_start]))

        total_body_bytes = 0
        for idx, (title, _h_start, h_end, _ord) in enumerate(real_candidates):
            next_start = real_candidates[idx + 1][1] if idx + 1 < len(real_candidates) else len(text)
            body = text[h_end:next_start].strip()
            if is_excluded_section_title(title):
                excluded.append(title)
                continue
            if not body:
                continue
            body_bytes = len(body.encode("utf-8"))
            total_body_bytes += body_bytes
            chapters.append(
                SplitChapter(
                    chapter_index=len(chapters) + 1,
                    title=title,
                    text=body,
                    byte_size=body_bytes,
                )
            )

        if len(chapters) < min_chapters:
            return None
        # Average chapter body must look like real content, not a sparse list of titles
        if (total_body_bytes / len(chapters)) < 70:
            return None

        return chapters, excluded

    # Try marker families in priority order so specific Chapter/장 markers win over Part/bare numbers
    family_specs = [
        ("chapter", False, 2),
        ("korean_chapter", False, 2),
        ("part_book", False, 2),
        ("section", False, 2),
        ("bare_roman", True, 3),
        ("bare_arabic", True, 3),
    ]
    for fam_name, req_seq, min_ch in family_specs:
        cands = _collect_family(fam_name)
        built = _build_chapters_from_candidates(cands, require_sequential=req_seq, min_chapters=min_ch)
        if built is not None:
            return built

    return None


def _strip_front_matter_blocks(text: str) -> tuple[str, list[str]]:
    """Strip leading Contents / Preface / 서문 / 머리말 blocks before 30KB paragraph chunking."""
    excluded: list[str] = []
    lines = text.splitlines(keepends=True)
    if not lines:
        return text, excluded

    # Check if the very start contains a preface/foreword/서문 heading followed by another section heading
    section_starts: list[tuple[int, str]] = []
    pos = 0
    for ln in lines:
        st = ln.strip()
        if st and len(st) <= 90 and (is_excluded_section_title(st) or _TOC_ENTRY_LINE_RE.match(st)):
            section_starts.append((pos, st))
        pos += len(ln)

    if len(section_starts) >= 2 and section_starts[0][0] < 600:
        cut_pos = 0
        for idx, (s_pos, s_title) in enumerate(section_starts):
            if is_excluded_section_title(s_title):
                excluded.append(s_title)
                if idx + 1 < len(section_starts):
                    cut_pos = section_starts[idx + 1][0]
                else:
                    break
            else:
                break
        if cut_pos > 0:
            return text[cut_pos:].lstrip(), excluded

    return text, excluded


def split_text_by_30k_paragraphs(
    text: str,
    max_bytes: int = MAX_SCAN_BYTES,
) -> list[SplitChapter]:
    """Deterministic paragraph-boundary splitter guaranteeing each section <= max_bytes (30 KB)."""
    normalized = (text or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    if not normalized:
        return []

    raw_paragraphs = [p.strip() for p in re.split(r"\n\s*\n+", normalized) if p.strip()]
    if len(raw_paragraphs) <= 1 and len(normalized.encode("utf-8")) > max_bytes:
        # Fallback to line-level paragraphs if the file uses single newlines
        raw_paragraphs = [ln.strip() for ln in normalized.split("\n") if ln.strip()]

    # Sub-split any pathological single paragraph that alone exceeds max_bytes
    safe_paragraphs: list[str] = []
    for para in raw_paragraphs:
        if len(para.encode("utf-8")) <= max_bytes:
            safe_paragraphs.append(para)
            continue
        # Split on sentence boundaries, then hard-slice by character budget if needed
        sentences = re.split(r"(?<=[.!?。])\s+", para)
        buf = ""
        for sent in sentences:
            cand = f"{buf} {sent}".strip() if buf else sent
            if len(cand.encode("utf-8")) <= max_bytes:
                buf = cand
            else:
                if buf:
                    safe_paragraphs.append(buf)
                if len(sent.encode("utf-8")) <= max_bytes:
                    buf = sent
                else:
                    # Hard UTF-8 safe slice
                    cur = ""
                    for ch in sent:
                        if len((cur + ch).encode("utf-8")) > max_bytes:
                            if cur:
                                safe_paragraphs.append(cur)
                            cur = ch
                        else:
                            cur += ch
                    buf = cur
        if buf:
            safe_paragraphs.append(buf)

    chunks: list[SplitChapter] = []
    current_parts: list[str] = []
    current_bytes = 0

    for para in safe_paragraphs:
        para_bytes = len(para.encode("utf-8"))
        sep_bytes = 2 if current_parts else 0  # "\n\n"
        if current_parts and (current_bytes + sep_bytes + para_bytes) > max_bytes:
            body = "\n\n".join(current_parts)
            bsize = len(body.encode("utf-8"))
            idx = len(chunks) + 1
            first_line = current_parts[0].splitlines()[0][:44].strip()
            chunks.append(
                SplitChapter(
                    chapter_index=idx,
                    title=f"Section {idx} · {first_line}" if first_line else f"Section {idx}",
                    text=body,
                    byte_size=bsize,
                )
            )
            current_parts = [para]
            current_bytes = para_bytes
        else:
            current_parts.append(para)
            current_bytes += sep_bytes + para_bytes

    if current_parts:
        body = "\n\n".join(current_parts)
        bsize = len(body.encode("utf-8"))
        idx = len(chunks) + 1
        first_line = current_parts[0].splitlines()[0][:44].strip()
        chunks.append(
            SplitChapter(
                chapter_index=idx,
                title=f"Section {idx} · {first_line}" if first_line else f"Section {idx}",
                text=body,
                byte_size=bsize,
            )
        )

    return chunks


def analyze_and_split_txt(raw_bytes: bytes) -> TxtSplitResult:
    """Read txt in small chunks (<=30KB) to detect Contents/TOC; split deterministically without LLM.

    3-tier deterministic pipeline:
    1. If explicit Contents/TOC exists within <=30KB scan: split by TOC headings (excluding Contents/Preface/서문).
    2. Else if standalone chapter/section markers exist in the text (e.g. Chapter I., CHAPTER II., 제1장, Part I):
       split directly by those chapter markers and exclude front-matter before Chapter 1 & Gutenberg boilerplate.
    3. Otherwise: strip leading Preface/서문 and split on paragraph boundaries <=30KB each.
    """
    total_bytes = len(raw_bytes)
    stream = io.BytesIO(raw_bytes)

    # 1) Read in small 4KB increments up to MAX_SCAN_BYTES (30KB) checking for Contents/TOC
    scanned = bytearray()
    toc_found = False
    toc_entries: list[str] = []
    body_start_offset = 0

    while len(scanned) < MAX_SCAN_BYTES:
        to_read = min(SMALL_CHUNK_BYTES, MAX_SCAN_BYTES - len(scanned))
        piece = stream.read(to_read)
        if not piece:
            break
        scanned.extend(piece)
        prefix_text = decode_txt_bytes(bytes(scanned)).replace("\r\n", "\n").replace("\r", "\n")
        found, entries, offset = _extract_toc_from_prefix(prefix_text)
        if found:
            toc_found = True
            toc_entries = entries
            body_start_offset = offset
            # If the TOC looks truncated near buffer end and we haven't hit 30KB yet, read one more small chunk
            if offset >= len(prefix_text) - 80 and len(scanned) < MAX_SCAN_BYTES:
                continue
            break

    initial_scan_bytes = len(scanned)
    raw_full_text = decode_txt_bytes(raw_bytes).replace("\r\n", "\n").replace("\r", "\n")
    full_text, gb_header_cut, gb_excluded = _strip_gutenberg_boilerplate(raw_full_text)
    adjusted_body_offset = max(0, body_start_offset - gb_header_cut)

    # 2) Tier 1: If explicit TOC detected, deterministically slice the full text by TOC headings
    if toc_found and toc_entries:
        excluded_sections: list[str] = list(gb_excluded) + ["Contents / 목차"]
        located = _find_heading_positions(full_text, toc_entries, adjusted_body_offset)
        if len(located) >= 2:
            # Skip any front-matter / container headings (e.g. ETYMOLOGY, EXTRACTS, TRANSLATOR'S PREFACE, PART I)
            # that appear before the very first numbered Chapter heading.
            first_chapter_idx: Optional[int] = None
            for i, (et, _hs, _he) in enumerate(located):
                cleaned_et = et.strip()
                if (
                    _CHAPTER_MARKER_RE.match(cleaned_et)
                    or _KOREAN_CHAPTER_MARKER_RE.match(cleaned_et)
                ):
                    first_chapter_idx = i
                    break

            chapters: list[SplitChapter] = []
            for idx, (entry_title, _h_start, h_end) in enumerate(located):
                next_start = located[idx + 1][1] if idx + 1 < len(located) else len(full_text)
                section_body = full_text[h_end:next_start].strip()
                if first_chapter_idx is not None and idx < first_chapter_idx:
                    excluded_sections.append(entry_title)
                    continue
                if is_excluded_section_title(entry_title):
                    excluded_sections.append(entry_title)
                    continue
                if not section_body:
                    continue
                # Skip header-only container headings (e.g. "PART I" right before "CHAPTER I")
                if (
                    _PART_BOOK_MARKER_RE.match(entry_title.strip())
                    and len(section_body) < 80
                    and idx + 1 < len(located)
                ):
                    excluded_sections.append(entry_title)
                    continue
                chapters.append(
                    SplitChapter(
                        chapter_index=len(chapters) + 1,
                        title=entry_title.strip(),
                        text=section_body,
                        byte_size=len(section_body.encode("utf-8")),
                    )
                )

            if chapters:
                return TxtSplitResult(
                    split_method="txt_toc",
                    toc_detected=True,
                    initial_scan_bytes=initial_scan_bytes,
                    total_bytes=total_bytes,
                    excluded_sections=excluded_sections,
                    chapters=chapters,
                )

    # 3) Tier 2: No explicit TOC -> detect standalone chapter/section markers (e.g. Chapter I., CHAPTER II., 제1장)
    marker_split = _detect_and_split_by_chapter_markers(full_text)
    if marker_split is not None:
        marker_chapters, marker_excluded = marker_split
        combined_excluded: list[str] = []
        for item in list(gb_excluded) + list(marker_excluded):
            if item not in combined_excluded:
                combined_excluded.append(item)
        return TxtSplitResult(
            split_method="txt_chapter_markers",
            toc_detected=False,
            initial_scan_bytes=initial_scan_bytes,
            total_bytes=total_bytes,
            excluded_sections=combined_excluded,
            chapters=marker_chapters,
        )

    # 4) Tier 3: Neither TOC nor chapter markers -> strip leading Preface/서문 and split into <=30KB paragraph chunks
    cleaned_body, excluded_front = _strip_front_matter_blocks(full_text)
    chunks = split_text_by_30k_paragraphs(cleaned_body, max_bytes=MAX_SCAN_BYTES)
    combined_excluded = list(gb_excluded) + [x for x in excluded_front if x not in gb_excluded]
    return TxtSplitResult(
        split_method="txt_chunk_30k",
        toc_detected=False,
        initial_scan_bytes=initial_scan_bytes,
        total_bytes=total_bytes,
        excluded_sections=combined_excluded,
        chapters=chunks,
    )
