"""AI-guided CSV splitting engine (safe declarative plan execution, zero eval)."""
import json
import re
from pathlib import Path
from typing import Any

from app.core.config import get_settings


def _strip_code_fences(text: str) -> str:
    s = (text or "").strip()
    if s.startswith("```"):
        lines = s.splitlines()
        if len(lines) >= 2 and lines[-1].strip().startswith("```"):
            return "\n".join(lines[1:-1]).strip()
    return s


def _safe_filename(name: str, fallback: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\s]+', "_", (name or "").strip()).strip("_.")
    if not cleaned:
        cleaned = fallback
    if not cleaned.lower().endswith(".csv"):
        cleaned = f"{cleaned}.csv"
    return cleaned[:100]


def _to_float_or_none(val: Any) -> float | None:
    if val is None:
        return None
    s = str(val).strip().replace(",", "").replace("%", "")
    try:
        return float(s)
    except ValueError:
        return None


def _eval_rule(row: dict[str, str], rule: dict[str, Any]) -> bool:
    col = str(rule.get("column") or "").strip()
    op = str(rule.get("op") or "==").strip().lower()
    target = rule.get("value")
    cell = (row.get(col) or "").strip()

    if op in (">", ">=", "<", "<="):
        a = _to_float_or_none(cell)
        b = _to_float_or_none(target)
        if a is None or b is None:
            return False
        if op == ">":
            return a > b
        if op == ">=":
            return a >= b
        if op == "<":
            return a < b
        return a <= b

    t_str = "" if target is None else str(target).strip()
    if op in ("==", "eq", "="):
        return cell.lower() == t_str.lower()
    if op in ("!=", "ne"):
        return cell.lower() != t_str.lower()
    if op == "contains":
        return t_str.lower() in cell.lower()
    if op == "startswith":
        return cell.lower().startswith(t_str.lower())
    if op == "endswith":
        return cell.lower().endswith(t_str.lower())
    if op == "regex":
        try:
            return bool(re.search(t_str, cell))
        except re.error:
            return False
    return False


def _mock_split_plan(
    filename: str,
    columns: list[str],
    criteria: str,
) -> dict[str, Any]:
    """Deterministic mock plan for OPENAI_MOCK_MODE=true tests."""
    stem = Path(filename or "data.csv").stem
    crit = (criteria or "").strip()

    # Check if criteria mentions a numeric threshold (e.g. "100 이상", ">= 50")
    num_m = re.search(r"(\d+(?:\.\d+)?)\s*(이상|초과|이하|미만)", crit)
    matched_col = next((c for c in columns if c.lower() in crit.lower()), None)
    if num_m and matched_col:
        threshold = float(num_m.group(1))
        word = num_m.group(2)
        op_map = {"이상": ">=", "초과": ">", "이하": "<=", "미만": "<"}
        op = op_map.get(word, ">=")
        return {
            "mode": "rules",
            "explanation": f"'{matched_col}' 값이 {threshold} {word}인 행과 나머지 행으로 CSV를 분리합니다.",
            "rules": [
                {
                    "filename": f"{stem}_high.csv",
                    "column": matched_col,
                    "op": op,
                    "value": threshold,
                }
            ],
            "default_filename": f"{stem}_other.csv",
        }

    # Otherwise group_by matched column or first column
    target_col = matched_col or (columns[0] if columns else "col_1")
    return {
        "mode": "group_by",
        "column": target_col,
        "explanation": f"'{target_col}' 컬럼의 고유 항목별로 CSV 파일을 분리합니다.",
    }


async def generate_and_apply_split(
    *,
    filename: str,
    columns: list[str],
    rows: list[dict[str, str]],
    criteria: str,
    ai_client: Any,
) -> dict[str, Any]:
    """Ask AI model for a declarative split plan, then split all rows into separate CSV datasets."""
    if not columns or not rows:
        raise ValueError("분리할 데이터가 비어 있습니다.")
    if not (criteria or "").strip():
        raise ValueError("CSV 파일 분리 기준을 입력해 주세요.")

    if getattr(ai_client, "_mock_mode", False) or get_settings().OPENAI_MOCK_MODE:
        plan = _mock_split_plan(filename, columns, criteria)
    else:
        sample_rows = rows[:12]
        system_prompt = (
            "당신은 CSV 데이터 분류 및 파일 분리 전문가입니다. "
            "사용자의 분리 기준과 CSV 컬럼/샘플 데이터를 보고 안전한 선언적 분리 계획 JSON만 반환하세요. "
            "마크다운 코드펜스나 추가 설명 없이 순수 JSON만 출력하세요.\n"
            "지원 형식 1 (특정 컬럼의 고유값별 분리):\n"
            '{"mode": "group_by", "column": "컬럼명", "explanation": "한 줄 한국어 설명"}\n'
            "지원 형식 2 (조건 규칙별 분리 — op는 ==, !=, >, >=, <, <=, contains, startswith, endswith, regex 중 선택):\n"
            '{"mode": "rules", "rules": [{"filename": "high.csv", "column": "컬럼명", "op": ">=", "value": 100}], '
            '"default_filename": "other.csv", "explanation": "한 줄 한국어 설명"}'
        )
        user_prompt = (
            f"원본 파일명: {filename}\n"
            f"컬럼 목록: {json.dumps(columns, ensure_ascii=False)}\n"
            f"샘플 데이터(최대 12행): {json.dumps(sample_rows, ensure_ascii=False)}\n"
            f"분리 기준: {criteria}"
        )
        raw = await ai_client.chat_completion(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.1,
        )
        plan = json.loads(_strip_code_fences(raw))

    stem = Path(filename or "data.csv").stem
    mode = str(plan.get("mode") or "group_by").strip().lower()
    explanation = str(plan.get("explanation") or "AI 분리 기준에 따라 CSV 파일을 분리했습니다.").strip()

    buckets: dict[str, list[dict[str, str]]] = {}

    if mode == "rules" and isinstance(plan.get("rules"), list) and plan["rules"]:
        rules = plan["rules"]
        default_fname = _safe_filename(str(plan.get("default_filename") or f"{stem}_other.csv"), f"{stem}_other.csv")
        for row in rows:
            matched_fname = None
            for idx, rule in enumerate(rules):
                if isinstance(rule, dict) and _eval_rule(row, rule):
                    matched_fname = _safe_filename(
                        str(rule.get("filename") or f"{stem}_part{idx + 1}.csv"),
                        f"{stem}_part{idx + 1}.csv",
                    )
                    break
            target_name = matched_fname or default_fname
            buckets.setdefault(target_name, []).append(row)
    else:
        col = str(plan.get("column") or "").strip()
        if col not in columns:
            # Fuzzy fallback to first column
            col = columns[0]
        for row in rows:
            val = (row.get(col) or "").strip() or "empty"
            target_name = _safe_filename(f"{stem}_{val}.csv", f"{stem}_group.csv")
            buckets.setdefault(target_name, []).append(row)

    split_files = [
        {
            "filename": fname,
            "columns": list(columns),
            "rows": bucket_rows,
        }
        for fname, bucket_rows in buckets.items()
        if bucket_rows
    ]

    return {
        "plan": plan,
        "explanation": explanation,
        "split_files": split_files,
    }
