import json
from typing import Any

from app.ai_modules.aqua_quest.ai_generator import (
    classify_stage_outcome,
    generate_ai_next_stage,
)
from app.ai_modules.aqua_quest.db import (
    AquaGeneratedStage,
    AquaStageRun,
    get_aqua_quest_session,
)
from app.ai_modules.aqua_quest.stages import (
    DIFFICULTY_LABELS,
    get_preset_stage_by_number,
    get_preset_stages,
)
from app.core.openai_client import get_openai_client


def _summarize_presets() -> list[dict[str, Any]]:
    summaries = []
    for st in get_preset_stages():
        summaries.append(
            {
                "stage_number": st["stage_number"],
                "preset_id": st["preset_id"],
                "title": st["title"],
                "subtitle": st["subtitle"],
                "difficulty": st["difficulty"],
                "difficulty_label": st["difficulty_label"],
                "rows": st["rows"],
                "cols": st["cols"],
                "treasure_count": len(st["treasures"]),
                "enemy_count": len(st["enemies"]),
                "target_clear_seconds": st["target_clear_seconds"],
            }
        )
    return summaries


def _serialize_run(row: AquaStageRun) -> dict[str, Any]:
    return {
        "id": row.id,
        "stage_number": row.stage_number,
        "stage_title": row.stage_title,
        "difficulty": row.difficulty,
        "difficulty_label": DIFFICULTY_LABELS.get(row.difficulty, row.difficulty),
        "source": row.source,
        "outcome": row.outcome,
        "death_reason": row.death_reason,
        "elapsed_seconds": round(float(row.elapsed_seconds or 0.0), 1),
        "steps_taken": row.steps_taken,
        "max_dry_steps": row.max_dry_steps,
        "treasures_collected": row.treasures_collected,
        "treasures_total": row.treasures_total,
        "ai_provider": row.ai_provider,
        "ai_model": row.ai_model,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


async def run_aqua_quest(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for AI Service 08 (app-08): Aqua Treasure Hunter game."""
    action = str(payload.get("action") or "init").strip().lower()
    client = get_openai_client()
    db = get_aqua_quest_session()

    try:
        if action in ("init", "list_presets"):
            stage_num = int(payload.get("stage_number") or 1)
            initial_stage = get_preset_stage_by_number(stage_num)
            recent_runs = (
                db.query(AquaStageRun)
                .filter(AquaStageRun.user_id == user_id)
                .order_by(AquaStageRun.id.desc())
                .limit(12)
                .all()
            )
            presets = _summarize_presets()
            counts = {
                "easy": sum(1 for p in presets if p["difficulty"] == "easy"),
                "normal": sum(1 for p in presets if p["difficulty"] == "normal"),
                "hard": sum(1 for p in presets if p["difficulty"] == "hard"),
                "master": sum(1 for p in presets if p["difficulty"] == "master"),
            }
            return {
                "action": "init",
                "provider": client.provider,
                "model": client.default_model,
                "presets": presets,
                "preset_counts": counts,
                "initial_stage": initial_stage,
                "recent_runs": [_serialize_run(r) for r in recent_runs],
            }

        if action == "get_preset_stage":
            stage_num = int(payload.get("stage_number") or 1)
            stage = get_preset_stage_by_number(stage_num)
            return {
                "action": "get_preset_stage",
                "provider": client.provider,
                "model": client.default_model,
                "stage": stage,
            }

        if action == "record_result":
            cleared = bool(payload.get("cleared", False))
            elapsed = float(payload.get("elapsed_seconds") or 0.0)
            target_sec = float(payload.get("target_clear_seconds") or 45.0)
            max_dry = int(payload.get("max_dry_steps") or 0)
            retries = int(payload.get("retries") or 0)
            outcome = str(payload.get("outcome") or "").strip().lower()
            if outcome not in ("easy_clear", "clear", "hard_clear", "gameover"):
                outcome = classify_stage_outcome(
                    cleared=cleared,
                    elapsed_seconds=elapsed,
                    target_clear_seconds=target_sec,
                    max_dry_steps=max_dry,
                    retries=retries,
                )

            row = AquaStageRun(
                user_id=user_id,
                stage_number=int(payload.get("stage_number") or 1),
                stage_title=str(payload.get("stage_title") or "")[:160],
                difficulty=str(payload.get("difficulty") or "easy")[:24],
                source=str(payload.get("source") or "preset")[:24],
                outcome=outcome,
                death_reason=str(payload.get("death_reason") or "").strip()[:64] or None,
                elapsed_seconds=elapsed,
                steps_taken=int(payload.get("steps_taken") or 0),
                max_dry_steps=max_dry,
                treasures_collected=int(payload.get("treasures_collected") or 0),
                treasures_total=int(payload.get("treasures_total") or 0),
                ai_provider=client.provider,
                ai_model=client.default_model,
            )
            db.add(row)
            db.commit()
            db.refresh(row)
            recent_runs = (
                db.query(AquaStageRun)
                .filter(AquaStageRun.user_id == user_id)
                .order_by(AquaStageRun.id.desc())
                .limit(12)
                .all()
            )
            return {
                "action": "record_result",
                "outcome": outcome,
                "run": _serialize_run(row),
                "recent_runs": [_serialize_run(r) for r in recent_runs],
            }

        if action == "generate_next_stage":
            current_stage_num = int(payload.get("current_stage_number") or 1)
            current_diff = str(payload.get("current_difficulty") or "easy").lower()
            cleared = bool(payload.get("cleared", True))
            elapsed = float(payload.get("elapsed_seconds") or 0.0)
            target_sec = float(payload.get("target_clear_seconds") or 45.0)
            max_dry = int(payload.get("max_dry_steps") or 0)
            retries = int(payload.get("retries") or 0)
            death_reason = str(payload.get("death_reason") or "").strip()[:64] or None

            outcome = str(payload.get("outcome") or "").strip().lower()
            if outcome not in ("easy_clear", "clear", "hard_clear", "gameover"):
                outcome = classify_stage_outcome(
                    cleared=cleared,
                    elapsed_seconds=elapsed,
                    target_clear_seconds=target_sec,
                    max_dry_steps=max_dry,
                    retries=retries,
                )

            next_stage_num = current_stage_num + 1 if outcome != "gameover" else current_stage_num

            # Record the completed/failed run
            run_row = AquaStageRun(
                user_id=user_id,
                stage_number=current_stage_num,
                stage_title=str(payload.get("stage_title") or f"Stage {current_stage_num}")[:160],
                difficulty=current_diff[:24],
                source=str(payload.get("source") or "preset")[:24],
                outcome=outcome,
                death_reason=death_reason,
                elapsed_seconds=elapsed,
                steps_taken=int(payload.get("steps_taken") or 0),
                max_dry_steps=max_dry,
                treasures_collected=int(payload.get("treasures_collected") or 0),
                treasures_total=int(payload.get("treasures_total") or 0),
                ai_provider=client.provider,
                ai_model=client.default_model,
            )
            db.add(run_row)

            stage, provider_used, model_used = await generate_ai_next_stage(
                next_stage_number=next_stage_num,
                outcome=outcome,
                current_difficulty=current_diff,
                elapsed_seconds=elapsed,
                max_dry_steps=max_dry,
                death_reason=death_reason,
                user_id=user_id,
                enemy_count_adj=str(payload.get("enemy_count_adj") or "normal"),
                obstacle_count_adj=str(payload.get("obstacle_count_adj") or "normal"),
                obstacle_size_adj=str(payload.get("obstacle_size_adj") or "normal"),
                prey_count_adj=str(payload.get("prey_count_adj") or "normal"),
                custom_comment=str(payload.get("custom_comment") or ""),
            )

            gen_row = AquaGeneratedStage(
                user_id=user_id,
                stage_number=stage["stage_number"],
                title=stage["title"],
                difficulty=stage["difficulty"],
                trigger_outcome=outcome,
                ai_note=stage.get("ai_note") or "",
                stage_json=json.dumps(stage, ensure_ascii=False),
                ai_provider=provider_used,
                ai_model=model_used,
            )
            db.add(gen_row)
            db.commit()

            recent_runs = (
                db.query(AquaStageRun)
                .filter(AquaStageRun.user_id == user_id)
                .order_by(AquaStageRun.id.desc())
                .limit(12)
                .all()
            )
            return {
                "action": "generate_next_stage",
                "outcome": outcome,
                "provider": provider_used,
                "model": model_used,
                "stage": stage,
                "recent_runs": [_serialize_run(r) for r in recent_runs],
            }

        return {
            "action": action,
            "error": f"지원하지 않는 action입니다: {action}",
        }
    finally:
        db.close()
