import hashlib
import json
import re
from typing import Any, Optional

from app.ai_modules.aqua_quest.stages import (
    DIFFICULTY_LABELS,
    DIFFICULTY_ORDER,
    build_procedural_stage,
    validate_and_repair_stage,
)
from app.core.config import get_settings
from app.core.openai_client import get_openai_client


def classify_stage_outcome(
    *,
    cleared: bool,
    elapsed_seconds: float,
    target_clear_seconds: float,
    max_dry_steps: int,
    retries: int,
) -> str:
    """Classify a stage attempt into easy_clear | clear | hard_clear | gameover."""
    if not cleared:
        return "gameover"
    target = max(15.0, float(target_clear_seconds or 45.0))
    if retries == 0 and elapsed_seconds <= target * 0.65 and max_dry_steps <= 6:
        return "easy_clear"
    if retries >= 2 or elapsed_seconds >= target * 1.25 or max_dry_steps >= 9:
        return "hard_clear"
    return "clear"


def _step_difficulty(current: str, delta: int) -> str:
    cur = current if current in DIFFICULTY_ORDER else "easy"
    idx = DIFFICULTY_ORDER.index(cur)
    next_idx = max(0, min(len(DIFFICULTY_ORDER) - 1, idx + delta))
    return DIFFICULTY_ORDER[next_idx]


def compute_adaptation_plan(
    *,
    outcome: str,
    current_difficulty: str,
    death_reason: Optional[str] = None,
    stage_number: int = 2,
) -> dict[str, Any]:
    """Translate stage outcome (easy_clear / clear / hard_clear / gameover) into concrete next-stage parameters."""
    norm_outcome = outcome if outcome in ("easy_clear", "clear", "hard_clear", "gameover") else "clear"
    cur_diff = current_difficulty if current_difficulty in DIFFICULTY_ORDER else "easy"

    if norm_outcome == "easy_clear":
        next_diff = _step_difficulty(cur_diff, +1)
        strategy = "쉽게 클리어하여 난이도를 한 단계 높이고 적 순찰 밀도와 보물 배치를 강화했습니다."
    elif norm_outcome == "clear":
        next_diff = cur_diff if stage_number % 2 == 0 else _step_difficulty(cur_diff, +1)
        strategy = "안정적으로 클리어하여 새로운 수로 구조와 균형 잡힌 보물·적 배치로 다음 스테이지를 구성했습니다."
    elif norm_outcome == "hard_clear":
        next_diff = cur_diff
        strategy = "어렵게 클리어한 기록을 반영해 난이도는 유지하면서 중간 안전 물웅덩이를 보강했습니다."
    else:  # gameover
        next_diff = _step_difficulty(cur_diff, -1)
        if death_reason == "dry_steps":
            strategy = "최대 10칸 이동 제한으로 게임오버되어 징검다리 물웅덩이를 늘리고 이동 거리를 완화했습니다."
        elif death_reason == "water_evaporated":
            strategy = "3초 임시 물 소멸로 게임오버되어 안전하게 머무를 수 있는 원래 물 구역을 넓혔습니다."
        elif death_reason == "enemy_collision":
            strategy = "적과의 충돌로 게임오버되어 적 수를 조정하고 회피 가능한 벽·수로 우회로를 추가했습니다."
        else:
            strategy = "게임오버 기록을 반영해 재도전하기 좋은 균형 잡힌 수로와 오아시스로 스테이지를 재설계했습니다."

    tier_params = {
        "easy": {"rows": 20, "cols": 20, "enemies": 2, "treasures": 5, "walls": 5, "oases": 3},
        "normal": {"rows": 20, "cols": 20, "enemies": 3, "treasures": 7, "walls": 8, "oases": 2},
        "hard": {"rows": 22, "cols": 22, "enemies": 5, "treasures": 9, "walls": 11, "oases": 2},
        "master": {"rows": 24, "cols": 24, "enemies": 6, "treasures": 11, "walls": 14, "oases": 1},
    }[next_diff]

    params = dict(tier_params)
    if norm_outcome == "gameover":
        if death_reason in ("dry_steps", "water_evaporated"):
            params["oases"] += 3
        elif death_reason == "enemy_collision":
            params["enemies"] = max(1, params["enemies"] - 1)
            params["walls"] += 2
    elif norm_outcome == "easy_clear":
        params["enemies"] = min(8, params["enemies"] + 1)
        params["treasures"] = min(13, params["treasures"] + 1)
    elif norm_outcome == "hard_clear":
        params["oases"] += 2

    return {
        "outcome": norm_outcome,
        "next_difficulty": next_diff,
        "next_difficulty_label": DIFFICULTY_LABELS[next_diff],
        "strategy": strategy,
        **params,
    }


def _extract_json_block(text: str) -> Optional[dict[str, Any]]:
    raw = (text or "").strip()
    if not raw:
        return None
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", raw, flags=re.DOTALL)
    candidate = fenced.group(1) if fenced else raw
    start = candidate.find("{")
    end = candidate.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    try:
        parsed = json.loads(candidate[start : end + 1])
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


async def generate_ai_next_stage(
    *,
    next_stage_number: int,
    outcome: str,
    current_difficulty: str,
    elapsed_seconds: float = 0.0,
    max_dry_steps: int = 0,
    death_reason: Optional[str] = None,
    user_id: int = 0,
) -> tuple[dict[str, Any], str, str]:
    """Generate an adaptive >=20x20 stage via active LLM (with strict solvability validation & fallback)."""
    plan = compute_adaptation_plan(
        outcome=outcome,
        current_difficulty=current_difficulty,
        death_reason=death_reason,
        stage_number=next_stage_number,
    )
    client = get_openai_client()
    settings = get_settings()

    seed_material = f"{user_id}:{next_stage_number}:{outcome}:{current_difficulty}:{int(elapsed_seconds)}:{max_dry_steps}:{death_reason}"
    seed_val = int(hashlib.sha256(seed_material.encode("utf-8")).hexdigest()[:8], 16)

    outcome_kr = {
        "easy_clear": "쉽게 클리어",
        "clear": "보통 클리어",
        "hard_clear": "어렵게 클리어",
        "gameover": "게임오버",
    }.get(plan["outcome"], "보통 클리어")

    default_title = f"AI Stage {next_stage_number} · {plan['next_difficulty_label']} 심해 미궁"
    default_subtitle = f"이전 결과({outcome_kr}) 분석 기반 AI 자동 생성 스테이지"
    default_note = f"[{outcome_kr} 대응] {plan['strategy']}"

    if settings.OPENAI_MOCK_MODE:
        stage = build_procedural_stage(
            stage_number=next_stage_number,
            difficulty=plan["next_difficulty"],
            title=default_title,
            subtitle=default_subtitle,
            ai_note=default_note,
            seed_val=seed_val,
            rows=plan["rows"],
            cols=plan["cols"],
            enemy_count=plan["enemies"],
            treasure_count=plan["treasures"],
            wall_clusters=plan["walls"],
            extra_oases=plan["oases"],
        )
        return stage, client.provider, client.default_model

    prompt = (
        "당신은 2D 수로 보물찾기 퍼즐·액션 게임 '아쿠아 보물 헌터'의 AI 스테이지 디자이너입니다.\n"
        f"- 다음 스테이지 번호: {next_stage_number}\n"
        f"- 직전 결과: {outcome_kr} (소요 {elapsed_seconds:.1f}초, 최대 연속 빈공간 이동 {max_dry_steps}/10칸, 종료사유={death_reason or '없음'})\n"
        f"- 권장 난이도: {plan['next_difficulty']} ({plan['next_difficulty_label']})\n"
        f"- 권장 규격: {plan['rows']}x{plan['cols']} (반드시 20x20 이상), 보물 {plan['treasures']}개, 적 {plan['enemies']}기\n"
        "아래 JSON 형식으로만 답하세요(설명 문장 금지):\n"
        "{\n"
        '  "title": "한국어 스테이지 제목 (18자 이내)",\n'
        '  "subtitle": "한 줄 분위기 설명 (45자 이내)",\n'
        '  "ai_note": "직전 플레이 결과에 따라 어떻게 난이도·지형을 조정했는지 1~2문장 한국어 설명",\n'
        '  "rows": 20,\n'
        '  "cols": 20,\n'
        '  "enemy_count": 3,\n'
        '  "treasure_count": 6,\n'
        '  "wall_clusters": 7,\n'
        '  "extra_oases": 2,\n'
        '  "layout_seed": 12345\n'
        "}"
    )

    try:
        raw_reply = await client.chat_completion(
            messages=[
                {
                    "role": "system",
                    "content": "Respond ONLY with valid JSON for the game stage blueprint.",
                },
                {"role": "user", "content": prompt},
            ],
            temperature=0.7,
        )
        parsed = _extract_json_block(raw_reply)
        if parsed:
            title = str(parsed.get("title") or default_title).strip()[:60] or default_title
            subtitle = str(parsed.get("subtitle") or default_subtitle).strip()[:120] or default_subtitle
            ai_note = str(parsed.get("ai_note") or default_note).strip()[:300] or default_note
            rows = max(20, min(26, int(parsed.get("rows", plan["rows"]))))
            cols = max(20, min(26, int(parsed.get("cols", plan["cols"]))))
            enemy_count = max(1, min(8, int(parsed.get("enemy_count", plan["enemies"]))))
            treasure_count = max(3, min(14, int(parsed.get("treasure_count", plan["treasures"]))))
            wall_clusters = max(3, min(18, int(parsed.get("wall_clusters", plan["walls"]))))
            extra_oases = max(1, min(8, int(parsed.get("extra_oases", plan["oases"]))))
            layout_seed = int(parsed.get("layout_seed", seed_val)) ^ seed_val

            # If LLM returned a full grid directly, validate & repair it; otherwise synthesize from LLM blueprint
            if isinstance(parsed.get("grid"), list) and len(parsed["grid"]) >= 20:
                stage = validate_and_repair_stage(
                    {
                        "stage_number": next_stage_number,
                        "preset_id": None,
                        "title": title,
                        "subtitle": subtitle,
                        "difficulty": plan["next_difficulty"],
                        "source": "ai",
                        "grid": parsed["grid"],
                        "player_start": parsed.get("player_start") or {"r": 2, "c": 2},
                        "treasures": parsed.get("treasures") or [],
                        "enemies": parsed.get("enemies") or [],
                        "ai_note": ai_note,
                    }
                )
            else:
                stage = build_procedural_stage(
                    stage_number=next_stage_number,
                    difficulty=plan["next_difficulty"],
                    title=title,
                    subtitle=subtitle,
                    ai_note=ai_note,
                    seed_val=layout_seed,
                    rows=rows,
                    cols=cols,
                    enemy_count=enemy_count,
                    treasure_count=treasure_count,
                    wall_clusters=wall_clusters,
                    extra_oases=extra_oases,
                )
            return stage, client.provider, client.default_model
    except Exception:
        pass

    # Fallback deterministic adaptive stage if LLM is temporarily unavailable
    stage = build_procedural_stage(
        stage_number=next_stage_number,
        difficulty=plan["next_difficulty"],
        title=default_title,
        subtitle=default_subtitle,
        ai_note=default_note,
        seed_val=seed_val,
        rows=plan["rows"],
        cols=plan["cols"],
        enemy_count=plan["enemies"],
        treasure_count=plan["treasures"],
        wall_clusters=plan["walls"],
        extra_oases=plan["oases"],
    )
    return stage, client.provider, client.default_model
