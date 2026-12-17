"""AI-assisted Time column detection & seconds conversion for EDA Tool."""
from datetime import datetime
import json
import re
from typing import Any

from app.core.config import get_settings

DERIVED_TIME_SEC_COL = "time_sec"

TIME_UNIT_OPTIONS: list[dict[str, str]] = [
    {"value": "s", "label": "초 (s)"},
    {"value": "ms", "label": "밀리초 (ms)"},
    {"value": "us", "label": "마이크로초 (μs)"},
    {"value": "ns", "label": "나노초 (ns)"},
    {"value": "min", "label": "분 (min)"},
    {"value": "hour", "label": "시간 (hr)"},
    {"value": "datetime", "label": "날짜/시간 문자열 (YYYY-MM-DD HH:MM:SS 등)"},
]

VALID_TIME_UNITS = {opt["value"] for opt in TIME_UNIT_OPTIONS}

_NUMERIC_MULTIPLIERS: dict[str, float] = {
    "s": 1.0,
    "ms": 1e-3,
    "us": 1e-6,
    "ns": 1e-9,
    "min": 60.0,
    "hour": 3600.0,
}

_DATETIME_FORMATS = (
    "%Y-%m-%d %H:%M:%S.%f",
    "%Y-%m-%d %H:%M:%S",
    "%Y/%m/%d %H:%M:%S.%f",
    "%Y/%m/%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S.%f",
    "%Y-%m-%dT%H:%M:%S",
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%H:%M:%S.%f",
    "%H:%M:%S",
    "%Y%m%d %H:%M:%S.%f",
    "%Y%m%d %H:%M:%S",
    "%Y%m%d%H%M%S",
)

_TIME_COL_NAME_RE = re.compile(
    r"(time|timestamp|ts|date|datetime|clock|sec|msec|usec|nsec|epoch|utc|kst|logged_at|created_at|event_time)",
    re.IGNORECASE,
)


def _strip_code_fences(text: str) -> str:
    s = (text or "").strip()
    if s.startswith("```"):
        lines = s.splitlines()
        if len(lines) >= 2 and lines[-1].strip().startswith("```"):
            return "\n".join(lines[1:-1]).strip()
    return s


def _parse_numeric_raw(val: str) -> float | None:
    s = (val or "").strip()
    if not s:
        return None
    # Strip trailing unit suffixes if present (e.g., "123.4ms", "50s")
    cleaned = re.sub(r"(ns|us|μs|ms|sec|s|min|hr|h)$", "", s, flags=re.IGNORECASE).replace(",", "").strip()
    try:
        return float(cleaned)
    except ValueError:
        return None


def _parse_datetime_to_seconds(val: str) -> float | None:
    s = (val or "").strip()
    if not s:
        return None
    # Try ISO 8601 first (handles timezone offsets & Z)
    try:
        iso_str = s[:-1] + "+00:00" if s.endswith("Z") else s
        dt = datetime.fromisoformat(iso_str)
        return dt.timestamp()
    except ValueError:
        pass

    # Trim >6 fractional second digits (nanoseconds) for strptime compatibility
    normalized = re.sub(r"(\.\d{6})\d+", r"\1", s)
    for fmt in _DATETIME_FORMATS:
        try:
            dt = datetime.strptime(normalized, fmt)
            if fmt.startswith("%H:"):
                return dt.hour * 3600.0 + dt.minute * 60.0 + dt.second + dt.microsecond / 1_000_000.0
            return dt.timestamp()
        except ValueError:
            continue
    return None


def parse_value_to_seconds(val: Any, unit: str) -> float | None:
    """Convert a single cell value into seconds according to `unit`."""
    if val is None:
        return None
    s = str(val).strip()
    if not s:
        return None

    u = (unit or "s").strip().lower()
    if u == "datetime":
        dt_sec = _parse_datetime_to_seconds(s)
        if dt_sec is not None:
            return dt_sec
        # Fallback if numeric epoch/seconds stored in column
        num = _parse_numeric_raw(s)
        if num is not None:
            return num
        return None

    mult = _NUMERIC_MULTIPLIERS.get(u, 1.0)
    num = _parse_numeric_raw(s)
    if num is not None:
        return num * mult

    # Fallback if user selected numeric unit but value is datetime string
    return _parse_datetime_to_seconds(s)


def _guess_numeric_unit(col_name: str, values: list[float]) -> str:
    lower = col_name.lower()
    if "ns" in lower or "nano" in lower:
        return "ns"
    if "us" in lower or "micro" in lower:
        return "us"
    if "ms" in lower or "milli" in lower:
        return "ms"
    if "min" in lower:
        return "min"
    if "hour" in lower or "hr" in lower:
        return "hour"
    if "sec" in lower or lower.endswith("_s"):
        return "s"

    # Magnitude heuristic for epoch timestamps
    max_abs = max((abs(v) for v in values), default=0.0)
    if max_abs >= 1e17:
        return "ns"
    if max_abs >= 1e14:
        return "us"
    if max_abs >= 1e11:
        return "ms"
    return "s"


def heuristic_detect_time_column(
    columns: list[str],
    sample_rows: list[dict[str, str]],
) -> dict[str, Any]:
    """Deterministic fallback detector scanning up to 100 sample rows."""
    sample = sample_rows[:100]
    if not columns or not sample:
        return {
            "has_time": False,
            "column": None,
            "unit": "s",
            "reason": "데이터가 비어 있어 시간 컬럼을 감지할 수 없습니다.",
            "detected_by": "none",
        }

    # Pass 1: Check columns with datetime strings (prioritize time-like names)
    ordered_cols = sorted(
        [c for c in columns if c != DERIVED_TIME_SEC_COL],
        key=lambda c: (0 if _TIME_COL_NAME_RE.search(c) else 1),
    )

    for col in ordered_cols:
        non_empty = [str(r.get(col) or "").strip() for r in sample if str(r.get(col) or "").strip()]
        if not non_empty:
            continue
        dt_hits = sum(1 for v in non_empty if _parse_datetime_to_seconds(v) is not None)
        if dt_hits >= max(1, int(len(non_empty) * 0.7)):
            return {
                "has_time": True,
                "column": col,
                "unit": "datetime",
                "reason": f"'{col}' 컬럼에서 날짜/시간 형식의 데이터가 감지되었습니다.",
                "detected_by": "heuristic",
            }

    # Pass 2: Check numeric columns whose name clearly indicates time
    for col in ordered_cols:
        if not _TIME_COL_NAME_RE.search(col):
            continue
        non_empty = [str(r.get(col) or "").strip() for r in sample if str(r.get(col) or "").strip()]
        if not non_empty:
            continue
        nums = [_parse_numeric_raw(v) for v in non_empty]
        valid_nums = [n for n in nums if n is not None]
        if len(valid_nums) >= max(1, int(len(non_empty) * 0.7)):
            unit = _guess_numeric_unit(col, valid_nums)
            return {
                "has_time": True,
                "column": col,
                "unit": unit,
                "reason": f"'{col}' 컬럼에서 숫자형 시간 데이터({unit})가 감지되었습니다.",
                "detected_by": "heuristic",
            }

    return {
        "has_time": False,
        "column": None,
        "unit": "s",
        "reason": "시간 정보를 나타내는 컬럼을 찾지 못했습니다. 필요 시 직접 선택해 주세요.",
        "detected_by": "none",
    }


def _build_100_line_summary(columns: list[str], rows: list[dict[str, str]], max_chars: int = 12000) -> str:
    """Serialize up to 100 rows compactly for the AI prompt without overflowing context."""
    sample = rows[:100]
    lines: list[str] = [",".join(columns)]
    total_len = len(lines[0])
    for row in sample:
        line = ",".join(str(row.get(c, "")).replace("\n", " ").strip()[:40] for c in columns)
        if total_len + len(line) + 1 > max_chars:
            lines.append(f"... (총 {len(sample)}줄 중 문자 한도까지 포함)")
            break
        lines.append(line)
        total_len += len(line) + 1
    return "\n".join(lines)


async def detect_time_column_with_ai(
    *,
    filename: str,
    columns: list[str],
    rows: list[dict[str, str]],
    ai_client: Any,
) -> dict[str, Any]:
    """Use AI Model API to inspect up to 100 lines and detect any Time column and its unit."""
    sample = rows[:100]
    if not columns or not sample:
        return heuristic_detect_time_column(columns, sample)

    if getattr(ai_client, "_mock_mode", False) or get_settings().OPENAI_MOCK_MODE:
        return heuristic_detect_time_column(columns, sample)

    try:
        table_text = _build_100_line_summary(columns, sample)
        system_prompt = (
            "당신은 로그/테이블 데이터 분석 전문가입니다. "
            "주어진 데이터(최대 100줄)를 분석하여 시간(Time/Timestamp/경과시간 등) 정보를 나타내는 컬럼이 있는지 판별하고 "
            "마크다운 코드펜스 없이 순수 JSON만 반환하세요.\n"
            "반환 JSON 형식:\n"
            '{"has_time": true 또는 false, "column": "컬럼명 또는 null", '
            '"unit": "datetime" | "s" | "ms" | "us" | "ns" | "min" | "hour", '
            '"reason": "한 줄 한국어 설명"}\n'
            "규칙:\n"
            "- 날짜/시간 문자열(YYYY-MM-DD HH:MM:SS, ISO8601, HH:MM:SS.fff 등)이면 unit은 \"datetime\".\n"
            "- 숫자형 타임스탬프나 경과 시간이면 값의 크기와 컬럼명을 보고 s, ms, us, ns, min, hour 중 가장 적합한 단위를 선택.\n"
            "- 시간 컬럼이 여러 개면 가장 정밀한 대표 시간 컬럼 1개를 선택.\n"
            "- 시간 관련 컬럼이 전혀 없으면 has_time: false, column: null."
        )
        user_prompt = (
            f"파일명: {filename}\n"
            f"컬럼 목록 ({len(columns)}개): {json.dumps(columns, ensure_ascii=False)}\n"
            f"상위 데이터 (최대 100줄):\n{table_text}"
        )
        raw = await ai_client.chat_completion(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.0,
        )
        parsed = json.loads(_strip_code_fences(raw))
        has_time = bool(parsed.get("has_time"))
        col = str(parsed.get("column") or "").strip() if has_time else None
        unit = str(parsed.get("unit") or "s").strip().lower()
        if unit not in VALID_TIME_UNITS:
            unit = "s"
        reason = str(parsed.get("reason") or "").strip()

        if has_time and col and col in columns:
            return {
                "has_time": True,
                "column": col,
                "unit": unit,
                "reason": reason or f"AI가 '{col}' 컬럼을 시간 정보({unit})로 감지했습니다.",
                "detected_by": "ai",
            }
        return {
            "has_time": False,
            "column": None,
            "unit": "s",
            "reason": reason or "AI 분석 결과 시간 정보를 나타내는 컬럼이 감지되지 않았습니다.",
            "detected_by": "ai",
        }
    except Exception:
        # Never fail file loading if AI call fails; fall back to deterministic detector
        return heuristic_detect_time_column(columns, sample)


def apply_time_seconds(
    columns: list[str],
    rows: list[dict[str, str]],
    *,
    time_column: str | None,
    time_unit: str = "s",
    detected_by: str = "manual",
    reason: str = "",
) -> dict[str, Any]:
    """Compute elapsed seconds into DERIVED_TIME_SEC_COL on every row and return time_config."""
    unit = (time_unit or "s").strip().lower()
    if unit not in VALID_TIME_UNITS:
        unit = "s"

    # Clear derived column if disabled
    if not time_column or time_column not in columns or time_column == DERIVED_TIME_SEC_COL:
        if DERIVED_TIME_SEC_COL in columns:
            columns.remove(DERIVED_TIME_SEC_COL)
        for r in rows:
            r.pop(DERIVED_TIME_SEC_COL, None)
        return {
            "enabled": False,
            "column": None,
            "unit": unit,
            "detected_by": detected_by,
            "reason": reason or "시간 컬럼이 선택되지 않았습니다.",
            "derived_column": None,
            "valid_count": 0,
            "total_rows": len(rows),
            "duration_sec": 0.0,
        }

    parsed_secs: list[float | None] = [parse_value_to_seconds(r.get(time_column), unit) for r in rows]
    valid_secs = [v for v in parsed_secs if v is not None]

    if not valid_secs:
        if DERIVED_TIME_SEC_COL in columns:
            columns.remove(DERIVED_TIME_SEC_COL)
        for r in rows:
            r.pop(DERIVED_TIME_SEC_COL, None)
        return {
            "enabled": False,
            "column": time_column,
            "unit": unit,
            "detected_by": detected_by,
            "reason": f"'{time_column}' 컬럼에서 단위({unit})로 변환 가능한 시간 값을 찾지 못했습니다.",
            "derived_column": None,
            "valid_count": 0,
            "total_rows": len(rows),
            "duration_sec": 0.0,
        }

    base_sec = min(valid_secs)
    max_elapsed = round(max(valid_secs) - base_sec, 6)

    if DERIVED_TIME_SEC_COL not in columns:
        # Insert right after the source time_column for easy visual verification
        insert_idx = columns.index(time_column) + 1
        columns.insert(insert_idx, DERIVED_TIME_SEC_COL)

    for r, sec_val in zip(rows, parsed_secs):
        if sec_val is None:
            r[DERIVED_TIME_SEC_COL] = ""
        else:
            elapsed = round(sec_val - base_sec, 6)
            # Clean formatting: drop unnecessary trailing zeros
            r[DERIVED_TIME_SEC_COL] = f"{elapsed:.6f}".rstrip("0").rstrip(".")

    return {
        "enabled": True,
        "column": time_column,
        "unit": unit,
        "detected_by": detected_by,
        "reason": reason or f"'{time_column}' ({unit}) 기준으로 초 정보({DERIVED_TIME_SEC_COL})를 업데이트했습니다.",
        "derived_column": DERIVED_TIME_SEC_COL,
        "valid_count": len(valid_secs),
        "total_rows": len(rows),
        "duration_sec": max_elapsed,
    }
