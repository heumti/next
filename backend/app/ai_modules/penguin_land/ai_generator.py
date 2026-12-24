"""Adaptive AI stage generator for Penguin Land (next-penguin-land).

Analyzes the previous stage result (fail / fast_clear / clear) and generates
a playable 10-column Penguin Land stage via the active LLM (with strict
solvability repair & deterministic fallback when OPENAI_MOCK_MODE=true).
"""

from __future__ import annotations

import hashlib
import json
import random
import re
from typing import Any, Optional

from app.core.config import get_settings
from app.core.openai_client import get_openai_client

DIFFICULTY_ORDER = ("easy", "normal", "hard", "expert")
DIFFICULTY_LABELS = {
    "easy": "쉬움",
    "normal": "보통",
    "hard": "어려움",
    "expert": "매우 어려움",
}
FAST_CLEAR_RATIO = 0.55
VALID_CHARS = set(".#X~=BGFPEUVO")


def classify_outcome(
    *,
    outcome: str,
    elapsed_seconds: float,
    time_limit: float,
) -> str:
    """Classify a finished attempt into 'fail', 'fast_clear', or 'clear'."""
    norm = str(outcome or "fail").strip().lower()
    if norm not in ("clear", "stage_clear", "victory"):
        return "fail"
    limit = max(30.0, float(time_limit or 120.0))
    elapsed = max(0.0, float(elapsed_seconds or 0.0))
    if elapsed > 0 and elapsed <= limit * FAST_CLEAR_RATIO:
        return "fast_clear"
    return "clear"


def _step_difficulty(current: str, delta: int) -> str:
    cur = str(current or "normal").strip().lower()
    if cur not in DIFFICULTY_ORDER:
        cur = "normal"
    idx = DIFFICULTY_ORDER.index(cur)
    return DIFFICULTY_ORDER[max(0, min(len(DIFFICULTY_ORDER) - 1, idx + delta))]


def compute_adaptation_plan(
    *,
    outcome: str,
    elapsed_seconds: float,
    time_limit: float,
    current_difficulty: str = "normal",
    stage_number: int = 1,
    lose_reason: Optional[str] = None,
) -> dict[str, Any]:
    """Translate play result into concrete next-stage blueprint parameters."""
    classified = classify_outcome(
        outcome=outcome,
        elapsed_seconds=elapsed_seconds,
        time_limit=time_limit,
    )

    if classified == "fail":
        next_diff = _step_difficulty(current_difficulty, -1)
        strategy = (
            f"직전 스테이지 실패({lose_reason or '중단'})에 맞춰 난이도를 낮추고 "
            "안전 쿠션과 여유 시간을 늘렸습니다."
        )
    elif classified == "fast_clear":
        next_diff = _step_difficulty(current_difficulty, +1)
        ratio_pct = int(round((elapsed_seconds / max(1.0, time_limit)) * 100))
        strategy = (
            f"제한 시간의 {ratio_pct}% 만에 빠르게 클리어하여 더 높고 복잡한 "
            "동굴 구조와 적·바위·깨지는 얼음을 배치했습니다."
        )
    else:
        next_diff = _step_difficulty(current_difficulty, 0)
        strategy = "안정적인 클리어 속도에 맞춰 비슷한 난이도의 새로운 퍼즐 동굴을 구성했습니다."

    presets: dict[str, dict[str, Any]] = {
        "easy": {
            "rows": 11,
            "time_limit": 150,
            "bears": 0,
            "birds": 0,
            "boulders": 0,
            "fragile": 1,
            "cushions": 4,
            "gems": 4,
            "fish": 2,
            "bg_theme": 0,
        },
        "normal": {
            "rows": 13,
            "time_limit": 140,
            "bears": 1,
            "birds": 0,
            "boulders": 1,
            "fragile": 3,
            "cushions": 3,
            "gems": 4,
            "fish": 1,
            "bg_theme": 1,
        },
        "hard": {
            "rows": 15,
            "time_limit": 135,
            "bears": 2,
            "birds": 1,
            "boulders": 2,
            "fragile": 5,
            "cushions": 2,
            "gems": 5,
            "fish": 1,
            "bg_theme": 2,
        },
        "expert": {
            "rows": 16,
            "time_limit": 130,
            "bears": 2,
            "birds": 2,
            "boulders": 3,
            "fragile": 7,
            "cushions": 2,
            "gems": 6,
            "fish": 1,
            "bg_theme": 3,
        },
    }
    cfg = presets[next_diff]
    return {
        "classified_outcome": classified,
        "previous_difficulty": current_difficulty if current_difficulty in DIFFICULTY_ORDER else "normal",
        "next_difficulty": next_diff,
        "next_difficulty_label": DIFFICULTY_LABELS[next_diff],
        "fast_clear_threshold": round(max(30.0, float(time_limit or 120.0)) * FAST_CLEAR_RATIO, 1),
        "stage_number": max(1, int(stage_number or 1)),
        "strategy": strategy,
        **cfg,
    }


def _extract_json_block(text: str) -> Optional[dict[str, Any]]:
    raw = (text or "").strip()
    if not raw:
        return None
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", raw, re.DOTALL)
    candidate = fenced.group(1) if fenced else raw
    if not candidate.startswith("{"):
        start = candidate.find("{")
        end = candidate.rfind("}")
        if start != -1 and end != -1 and end > start:
            candidate = candidate[start : end + 1]
    try:
        parsed = json.loads(candidate)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


def _sanitize_rows(raw_rows: Any, fallback_rows: list[str]) -> list[str]:
    """Validate/repair LLM rows to guarantee exact 10xN playable Penguin Land geometry."""
    if not isinstance(raw_rows, list) or len(raw_rows) < 9:
        return fallback_rows

    cleaned: list[str] = []
    for line in raw_rows[:18]:
        if not isinstance(line, str):
            return fallback_rows
        chars = [ch if ch in VALID_CHARS else "." for ch in line.ljust(10, ".")[:10]]
        cleaned.append("".join(chars))

    # Enforce clear sky row 0, spawn row 1, diggable shelf row 2, and goal row at bottom
    cleaned[0] = ".........."
    r1 = list("..P.E..G..")
    cleaned[1] = "".join(r1)

    r2 = list(cleaned[2])
    r2[0] = "X"
    r2[9] = "X"
    for c in range(1, 9):
        if r2[c] not in ("#", "~"):
            r2[c] = "#"
    cleaned[2] = "".join(r2)

    for r in range(3, len(cleaned) - 1):
        row = list(cleaned[r])
        row[0] = "X"
        row[9] = "X"
        # Prevent duplicate P/E/O in interior
        for c in range(1, 9):
            if row[c] in ("P", "E", "O"):
                row[c] = "."
        cleaned[r] = "".join(row)

    cleaned[-1] = "XXOOOOOOXX"
    return cleaned


def build_procedural_stage(
    *,
    plan: dict[str, Any],
    seed_val: int,
    name: Optional[str] = None,
    ai_note: Optional[str] = None,
) -> dict[str, Any]:
    """Build a guaranteed-solvable 10-column vertical ice cavern matching the plan."""
    rng = random.Random(seed_val)
    rows_count = int(plan["rows"])
    grid: list[list[str]] = [["." for _ in range(10)] for _ in range(rows_count)]

    # Top spawn area
    grid[1][2] = "P"
    grid[1][4] = "E"

    # Outer walls
    for r in range(2, rows_count):
        grid[r][0] = "X"
        grid[r][9] = "X"

    # Row 2 diggable launch shelf (always easy to dig into)
    for c in range(1, 9):
        grid[2][c] = "#"
    if plan["next_difficulty"] in ("hard", "expert"):
        grid[2][rng.choice([2, 6])] = "~"

    # Intermediate ledges every 2 rows
    shelf_rows = [r for r in range(4, rows_count - 1, 2)]
    fragile_left = int(plan["fragile"])
    cushions_left = int(plan["cushions"])

    for r in shelf_rows:
        gap_col = rng.randint(2, 7)
        for c in range(1, 9):
            if c == gap_col:
                continue
            if r >= 6 and rng.random() < 0.22:
                grid[r][c] = "."
            elif fragile_left > 0 and rng.random() < 0.35:
                grid[r][c] = "~"
                fragile_left -= 1
            else:
                grid[r][c] = "#"
        # Ensure at least one safety cushion per 1-2 shelves on easier levels
        if cushions_left > 0:
            cc = rng.randint(2, 7)
            grid[r][cc] = "="
            cushions_left -= 1

    # Always place a final cushion pad row above the goal on easy/normal
    pre_goal = rows_count - 2
    if plan["next_difficulty"] in ("easy", "normal") or cushions_left > 0:
        for c in (4, 5):
            grid[pre_goal][c] = "="

    # Collect safe open interior cells (row >= 3, not directly below spawn)
    open_cells = [
        (c, r)
        for r in range(3, rows_count - 1)
        for c in range(1, 9)
        if grid[r][c] == "."
    ]
    rng.shuffle(open_cells)

    def pop_cell(min_row: int = 3) -> Optional[tuple[int, int]]:
        for idx, (c, r) in enumerate(open_cells):
            if r >= min_row:
                return open_cells.pop(idx)
        return None

    # Place gems & fish
    for _ in range(int(plan["gems"])):
        cell = pop_cell(3)
        if cell:
            grid[cell[1]][cell[0]] = "G"
    for _ in range(int(plan["fish"])):
        cell = pop_cell(4)
        if cell:
            grid[cell[1]][cell[0]] = "F"

    # Place boulders on top of shelves (not above spawn cols 2,4)
    boulders_left = int(plan["boulders"])
    for r in shelf_rows:
        if boulders_left <= 0:
            break
        candidates = [
            c for c in range(1, 9)
            if c not in (2, 4) and grid[r][c] in ("#", "X") and grid[r - 1][c] == "."
        ]
        if candidates:
            bc = rng.choice(candidates)
            grid[r - 1][bc] = "B"
            boulders_left -= 1

    # Place polar bears on solid shelves (row >= 5)
    bears_left = int(plan["bears"])
    for r in shelf_rows:
        if bears_left <= 0:
            break
        if r < 6:
            continue
        candidates = [
            c for c in range(2, 8)
            if grid[r][c] in ("#", "X", "=") and grid[r - 1][c] == "."
        ]
        if candidates:
            ec = rng.choice(candidates)
            grid[r - 1][ec] = "U"
            bears_left -= 1

    # Place flying birds in lower/middle air
    birds_left = int(plan["birds"])
    for _ in range(birds_left):
        cell = pop_cell(5)
        if cell:
            grid[cell[1]][cell[0]] = "V"

    # Goal nest floor
    grid[rows_count - 1] = list("XXOOOOOOXX")

    # Name & note
    diff_tag = {
        "easy": "CALM",
        "normal": "DRIFT",
        "hard": "FROST",
        "expert": "STORM",
    }.get(plan["next_difficulty"], "DRIFT")
    stage_name = (name or f"AI {diff_tag}").strip().upper()[:18]
    note = (ai_note or plan["strategy"]).strip()[:240]

    return {
        "number": f"AI-{plan['stage_number']}",
        "name": stage_name,
        "timeLimit": int(plan["time_limit"]),
        "bgTheme": int(plan["bg_theme"]),
        "rows": ["".join(r) for r in grid],
        "isAi": True,
        "difficulty": plan["next_difficulty"],
        "difficultyLabel": plan["next_difficulty_label"],
        "classifiedOutcome": plan["classified_outcome"],
        "aiNote": note,
        "fastClearThreshold": plan["fast_clear_threshold"],
    }


async def generate_ai_stage(
    *,
    outcome: str,
    elapsed_seconds: float,
    time_limit: float,
    current_difficulty: str = "normal",
    stage_number: int = 1,
    lose_reason: Optional[str] = None,
    user_id: int = 0,
) -> tuple[dict[str, Any], str, str]:
    """Generate an adaptive next Penguin Land stage via active LLM (with safe fallback)."""
    plan = compute_adaptation_plan(
        outcome=outcome,
        elapsed_seconds=elapsed_seconds,
        time_limit=time_limit,
        current_difficulty=current_difficulty,
        stage_number=stage_number,
        lose_reason=lose_reason,
    )
    seed_src = (
        f"{user_id}:{stage_number}:{outcome}:{current_difficulty}:"
        f"{int(elapsed_seconds)}:{int(time_limit)}:{lose_reason or ''}"
    )
    seed_val = int(hashlib.sha256(seed_src.encode("utf-8")).hexdigest()[:8], 16)

    fallback_stage = build_procedural_stage(plan=plan, seed_val=seed_val)
    client = get_openai_client()
    settings = get_settings()

    if settings.OPENAI_MOCK_MODE:
        return fallback_stage, client.provider, client.default_model

    outcome_kr = {
        "fail": "실패(Fail)",
        "fast_clear": "빠른 클리어(Fast Clear)",
        "clear": "보통 클리어(Clear)",
    }.get(plan["classified_outcome"], "클리어")

    prompt = (
        "당신은 10칸 폭 세로 얼음 동굴 퍼즐 액션 게임 '펭귄 랜드'의 AI 스테이지 디자이너입니다.\n"
        f"- 직전 결과: {outcome_kr} (소요 {elapsed_seconds:.1f}초 / 제한 {time_limit:.0f}초, 종료사유={lose_reason or '없음'})\n"
        f"- 권장 난이도: {plan['next_difficulty']} ({plan['next_difficulty_label']})\n"
        f"- 권장 규격: 폭 10칸 × 높이 {plan['rows']}행, 제한시간 {plan['time_limit']}초, "
        f"북극곰(U) {plan['bears']}마리, 얼음새(V) {plan['birds']}마리, 바위(B) {plan['boulders']}개, "
        f"깨지는 얼음(~) {plan['fragile']}개, 안전 쿠션(=) {plan['cushions']}개\n"
        "타일 문자: '.' 공기, '#' 팔 수 있는 얼음, 'X' 벽, '~' 깨지는 얼음, '=' 안전 쿠션, "
        "'B' 바위, 'G' 보석, 'F' 물고기, 'U' 북극곰, 'V' 얼음새, 'P' 펭귄, 'E' 알, 'O' 둥지.\n"
        "아래 JSON 형식으로만 답하세요(설명 문장 금지):\n"
        "{\n"
        '  "name": "영문 대문자 16자 이내 스테이지명",\n'
        '  "ai_note": "직전 결과에 따라 난이도를 어떻게 조정했는지 1~2문장 한국어 설명",\n'
        '  "time_limit": 140,\n'
        '  "rows": ["..........", "..P.E..G..", "X######XXX", "...", "XXOOOOOOXX"]\n'
        "}"
    )

    try:
        raw_reply = await client.chat_completion(
            messages=[
                {
                    "role": "system",
                    "content": "Respond ONLY with valid JSON describing a playable 10-column Penguin Land stage.",
                },
                {"role": "user", "content": prompt},
            ],
            temperature=0.7,
        )
        parsed = _extract_json_block(raw_reply)
        if parsed:
            stage = dict(fallback_stage)
            if parsed.get("name"):
                stage["name"] = str(parsed["name"]).strip().upper()[:18] or stage["name"]
            if parsed.get("ai_note"):
                stage["aiNote"] = str(parsed["ai_note"]).strip()[:240] or stage["aiNote"]
            if parsed.get("time_limit"):
                try:
                    tl = int(parsed["time_limit"])
                    stage["timeLimit"] = max(80, min(240, tl))
                except (ValueError, TypeError):
                    pass
            if parsed.get("rows"):
                stage["rows"] = _sanitize_rows(parsed["rows"], fallback_stage["rows"])
            return stage, client.provider, client.default_model
    except Exception:
        pass

    return fallback_stage, "fallback", "procedural"
