"""AI-assisted log analysis & safe restricted-Python search engine for EDA Tool."""
import ast
from collections import Counter, defaultdict
from datetime import datetime
import itertools
import json
import math
import re
import statistics
from typing import Any

from app.core.config import get_settings

MAX_RETURN_ROWS = 1000

_FORBIDDEN_CALLS = {
    "open",
    "eval",
    "exec",
    "compile",
    "__import__",
    "input",
    "getattr",
    "setattr",
    "delattr",
    "globals",
    "locals",
    "vars",
    "dir",
    "breakpoint",
    "memoryview",
    "type",
    "object",
    "super",
    "help",
    "exit",
    "quit",
}

_SAFE_BUILTINS: dict[str, Any] = {
    "len": len,
    "range": range,
    "enumerate": enumerate,
    "zip": zip,
    "map": map,
    "filter": filter,
    "sorted": sorted,
    "reversed": reversed,
    "min": min,
    "max": max,
    "sum": sum,
    "abs": abs,
    "round": round,
    "int": int,
    "float": float,
    "str": str,
    "bool": bool,
    "list": list,
    "dict": dict,
    "set": set,
    "tuple": tuple,
    "any": any,
    "all": all,
    "isinstance": isinstance,
    "ValueError": ValueError,
    "TypeError": TypeError,
    "KeyError": KeyError,
    "IndexError": IndexError,
    "ZeroDivisionError": ZeroDivisionError,
    "Exception": Exception,
}


def _strip_code_fences(text: str) -> str:
    s = (text or "").strip()
    if s.startswith("```"):
        lines = s.splitlines()
        if len(lines) >= 2 and lines[-1].strip().startswith("```"):
            return "\n".join(lines[1:-1]).strip()
    return s


def _validate_safe_ast(code: str) -> ast.Module:
    """Validate that user/AI Python code contains no imports, dunder access, or dangerous calls."""
    try:
        tree = ast.parse(code, mode="exec")
    except SyntaxError as exc:
        raise ValueError(f"Python 문법 오류 (줄 {exc.lineno}): {exc.msg}") from exc

    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            raise ValueError(
                "보안상 import 문은 사용할 수 없습니다. "
                "(re, math, statistics, Counter, defaultdict, itertools, datetime이 기본 제공됩니다.)"
            )
        if isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            raise ValueError(f"보안상 이중 언더스코어 속성 접근({node.attr})은 허용되지 않습니다.")
        if isinstance(node, ast.Name) and node.id.startswith("__"):
            raise ValueError(f"보안상 내부 식별자({node.id})는 사용할 수 없습니다.")
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            if node.func.id in _FORBIDDEN_CALLS:
                raise ValueError(f"보안상 함수 '{node.func.id}' 호출은 허용되지 않습니다.")
    return tree


def execute_python_search(
    code: str,
    rows: list[dict[str, str]],
    columns: list[str],
    *,
    max_rows: int = MAX_RETURN_ROWS,
) -> dict[str, Any]:
    """Execute restricted Python search code against dataset rows and return matched logs & summary."""
    src = _strip_code_fences(code)
    if not src:
        raise ValueError("실행할 Python 코드를 입력해 주세요.")

    tree = _validate_safe_ast(src)
    compiled = compile(tree, "<eda_python_search>", "exec")

    stdout_lines: list[str] = []

    def _safe_print(*args: Any, **kwargs: Any) -> None:
        sep = str(kwargs.get("sep", " "))
        line = sep.join(str(a) for a in args)
        if len(stdout_lines) < 200:
            stdout_lines.append(line)

    def _to_float(val: Any, default: float | None = None) -> float | None:
        if val is None:
            return default
        s = str(val).strip().replace(",", "").replace("%", "")
        try:
            return float(s)
        except ValueError:
            return default

    builtins_copy = dict(_SAFE_BUILTINS)
    builtins_copy["print"] = _safe_print

    env: dict[str, Any] = {
        "__builtins__": builtins_copy,
        "re": re,
        "math": math,
        "statistics": statistics,
        "Counter": Counter,
        "defaultdict": defaultdict,
        "itertools": itertools,
        "datetime": datetime,
        "to_float": _to_float,
        "rows": rows,
        "columns": list(columns),
    }

    try:
        exec(compiled, env, env)  # noqa: S102 - AST-validated restricted sandbox
    except Exception as exc:
        raise ValueError(f"Python 코드 실행 오류: {type(exc).__name__}: {exc}") from exc

    raw_result: Any = None
    if callable(env.get("search")):
        try:
            raw_result = env["search"](rows)
        except Exception as exc:
            raise ValueError(f"search(rows) 실행 오류: {type(exc).__name__}: {exc}") from exc
    elif "result" in env:
        raw_result = env["result"]
    elif "matched_rows" in env:
        raw_result = env["matched_rows"]
    else:
        raise ValueError(
            "코드에 `def search(rows):` 함수를 정의하거나 `result` 변수에 검색 결과를 저장해 주세요."
        )

    matched_rows: list[dict[str, Any]] = []
    summary_text = ""
    stats_obj: dict[str, Any] = {}

    if isinstance(raw_result, dict):
        cand = raw_result.get("matched_rows")
        if cand is None:
            cand = raw_result.get("rows")
        if isinstance(cand, list):
            matched_rows = [r for r in cand if isinstance(r, dict)]
        summary_text = str(raw_result.get("summary") or "").strip()
        if isinstance(raw_result.get("stats"), dict):
            stats_obj = {str(k): v for k, v in raw_result["stats"].items()}
    elif isinstance(raw_result, list):
        matched_rows = [r for r in raw_result if isinstance(r, dict)]
    else:
        summary_text = str(raw_result)

    total_matched = len(matched_rows)
    cap = max(1, min(int(max_rows or MAX_RETURN_ROWS), 2000))
    shown_rows = matched_rows[:cap]

    # Collect columns preserving original order + any extra derived keys
    out_cols = list(columns)
    for r in shown_rows[:20]:
        for k in r.keys():
            if k not in out_cols:
                out_cols.append(str(k))

    # Normalize cell values to strings for safe JSON serialization
    safe_rows = [{str(k): "" if v is None else str(v) for k, v in r.items()} for r in shown_rows]

    return {
        "code": src,
        "summary": summary_text,
        "stats": stats_obj,
        "stdout": "\n".join(stdout_lines),
        "columns": out_cols,
        "matched_rows": safe_rows,
        "total_matched": total_matched,
        "shown_rows": len(safe_rows),
        "truncated": total_matched > len(safe_rows),
        "all_matched_rows": [
            {str(k): "" if v is None else str(v) for k, v in r.items()}
            for r in matched_rows
        ],
    }


def _mock_generate_search_code(columns: list[str], query: str) -> dict[str, str]:
    """Deterministic Python search generator for OPENAI_MOCK_MODE=true tests."""
    q = (query or "").strip()

    # Pattern 1: Sequence failure / missing event detection (e.g. ue_context_id + RA_001..RA_003 -> RA_004 missing or FAIL)
    raw_events = re.findall(r"(?<![A-Za-z0-9_])([A-Z]{2,}_[0-9A-Z]+)(?![A-Za-z0-9_])", q)
    events = list(dict.fromkeys(raw_events))
    group_col = next(
        (c for c in columns if c.lower() in q.lower() and ("id" in c.lower() or "ue" in c.lower() or "session" in c.lower())),
        None,
    )
    event_col = next((c for c in columns if "event" in c.lower()), None)
    result_col = next((c for c in columns if "result" in c.lower() or "status" in c.lower()), None)

    if group_col and event_col and len(events) >= 2:
        prereq = events[:-1]
        target_ev = events[-1]
        check_fail = "fail" in q.lower()
        code = f"""def search(rows):
    groups = defaultdict(list)
    for idx, r in enumerate(rows, start=1):
        key = (r.get({group_col!r}) or "").strip()
        if key:
            groups[key].append((idx, r))

    prereq = {prereq!r}
    target_event = {target_ev!r}
    matched = []
    issue_groups = []
    missing_cnt = 0
    fail_cnt = 0

    for key, items in groups.items():
        ev_list = [(r.get({event_col!r}) or "").strip() for _, r in items]
        # Find last index where prerequisite sequence completes in order
        pos = 0
        last_prereq_idx = -1
        for i, ev in enumerate(ev_list):
            if pos < len(prereq) and ev == prereq[pos]:
                pos += 1
                if pos == len(prereq):
                    last_prereq_idx = i
                    break
        if last_prereq_idx == -1:
            continue

        after_items = items[last_prereq_idx + 1 :]
        target_items = [
            (idx, r) for idx, r in after_items
            if (r.get({event_col!r}) or "").strip() == target_event
        ]
        is_missing = len(target_items) == 0
        is_fail = False
        if {check_fail!r} and target_items and {result_col!r}:
            is_fail = any(
                (r.get({result_col!r}) or "").strip().upper() == "FAIL"
                for _, r in target_items
            )

        if is_missing or is_fail:
            reason = "MISSING_" + target_event if is_missing else target_event + "_FAIL"
            if is_missing:
                missing_cnt += 1
            if is_fail:
                fail_cnt += 1
            issue_groups.append(key)
            for _, r in items:
                row_copy = dict(r)
                row_copy["_detect_reason"] = reason
                matched.append(row_copy)

    return {{
        "matched_rows": matched,
        "summary": f"총 {{len(issue_groups)}}개 {group_col}에서 이상 시퀀스 감지 ({{target_event}} 누락 {{missing_cnt}}건, FAIL {{fail_cnt}}건) — 관련 로그 {{len(matched)}}행 추출",
        "stats": {{
            "issue_group_count": len(issue_groups),
            "missing_count": missing_cnt,
            "fail_count": fail_cnt,
            "matched_log_rows": len(matched),
        }},
    }}
"""
        return {
            "explanation": f"동일한 '{group_col}'별로 로그를 묶어 {prereq} 이후 '{target_ev}' 누락 또는 FAIL 발생 그룹의 전체 관련 로그를 추출합니다.",
            "code": code.strip(),
        }

    # Pattern 2: Generic keyword / column filter
    matched_col = next((c for c in columns if c.lower() in q.lower()), columns[0] if columns else "")
    keyword_m = re.search(r"['\"]([^'\"]+)['\"]", q)
    keyword = keyword_m.group(1) if keyword_m else ("FAIL" if "fail" in q.lower() else "")
    if keyword and matched_col:
        code = f"""def search(rows):
    matched = [
        r for r in rows
        if {keyword.lower()!r} in (r.get({matched_col!r}) or "").lower()
    ]
    return {{
        "matched_rows": matched,
        "summary": f"'{matched_col}' 컬럼에 '{keyword}'이(가) 포함된 로그 {{len(matched)}}행을 찾았습니다.",
        "stats": {{"matched_log_rows": len(matched)}},
    }}
"""
    else:
        code = """def search(rows):
    matched = rows[:100]
    return {
        "matched_rows": matched,
        "summary": f"전체 {len(rows)}행 중 상위 {len(matched)}행을 반환했습니다.",
        "stats": {"total_rows": len(rows), "matched_log_rows": len(matched)},
    }
"""
    return {
        "explanation": f"요청 조건('{q[:60]}')에 맞춰 데이터를 검색하는 Python 코드를 생성했습니다.",
        "code": code.strip(),
    }


async def generate_python_search_with_ai(
    *,
    filename: str,
    columns: list[str],
    rows: list[dict[str, str]],
    query: str,
    ai_client: Any,
) -> dict[str, str]:
    """Ask AI Model API to write a safe `def search(rows):` Python function for the user's query."""
    if not columns or not rows:
        raise ValueError("분석할 데이터가 비어 있습니다.")
    if not (query or "").strip():
        raise ValueError("AI 분석/검색 조건을 입력해 주세요.")

    if getattr(ai_client, "_mock_mode", False) or get_settings().OPENAI_MOCK_MODE:
        return _mock_generate_search_code(columns, query)

    sample_rows = rows[:15]
    system_prompt = (
        "당신은 대용량 로그/CSV 데이터 분석 및 Python 검색 코드 전문가입니다. "
        "사용자의 분석/검색 요청을 해결하는 안전한 Python 함수를 작성하고, "
        "마크다운 코드펜스 없이 순수 JSON만 반환하세요.\n"
        "반환 JSON 형식:\n"
        '{"explanation": "분석 접근 방법 1~2문장 한국어 설명", "code": "def search(rows):\\n    ..."}\n'
        "필수 코드 작성 규칙:\n"
        "1. 반드시 `def search(rows):` 함수를 정의하고, 반환값은 "
        '`{"matched_rows": [...], "summary": "한국어 분석 결과 요약", "stats": {"키": 값}}` 딕셔너리여야 합니다.\n'
        "2. `import` 문은 절대 사용하지 마세요. 대신 `re`, `math`, `statistics`, `Counter`, `defaultdict`, `itertools`, `datetime`, `to_float(val, default=None)`이 전역으로 이미 제공됩니다.\n"
        "3. `rows`는 `list[dict[str, str]]`이며 모든 셀 값은 문자열입니다. 숫자 비교 시 `to_float(r.get('col'))`을 사용하세요.\n"
        "4. 그룹/시퀀스 이상 탐지(예: 특정 ID별로 이벤트 순서 누락 또는 FAIL 탐지) 요청 시, 조건에 해당하는 그룹의 **모든 관련 로그 행**을 `matched_rows`에 포함하고, 각 행 복사본(`dict(r)`)에 `_detect_reason` 같은 사유 컬럼을 추가하면 좋습니다.\n"
        "5. 파일 입출력(`open`), `eval`, `exec`, `__...__` 속성은 절대 사용하지 마세요."
    )
    user_prompt = (
        f"파일명: {filename}\n"
        f"컬럼 목록 ({len(columns)}개): {json.dumps(columns, ensure_ascii=False)}\n"
        f"상위 샘플 데이터 (최대 15행): {json.dumps(sample_rows, ensure_ascii=False)}\n"
        f"사용자 분석/검색 요청:\n{query}"
    )
    raw = await ai_client.chat_completion(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        temperature=0.1,
    )
    parsed = json.loads(_strip_code_fences(raw))
    code = _strip_code_fences(str(parsed.get("code") or ""))
    explanation = str(parsed.get("explanation") or "AI가 데이터 검색 Python 코드를 생성했습니다.").strip()
    if not code:
        raise ValueError("AI가 유효한 Python 검색 코드를 생성하지 못했습니다.")
    return {"explanation": explanation, "code": code}
