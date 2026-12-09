import json
from typing import Any

from app.ai_modules.squad_defense.ai_generator import generate_ai_battle_stage
from app.ai_modules.squad_defense.db import (
    SquadGeneratedStage,
    SquadStageRun,
    get_squad_defense_session,
)
from app.ai_modules.squad_defense.stages import (
    MONSTER_TIERS,
    OBSTACLE_TYPES,
    WEAPONS_CATALOG,
    get_initial_stage_1,
    normalize_weapon_id,
)
from app.core.openai_client import get_openai_client


def _serialize_run(row: SquadStageRun) -> dict[str, Any]:
    return {
        "id": row.id,
        "stage_number": row.stage_number,
        "stage_title": row.stage_title,
        "source": row.source,
        "cleared": row.cleared,
        "total_enemies": row.total_enemies,
        "killed_enemies": row.killed_enemies,
        "escaped_enemies": row.escaped_enemies,
        "survived_ratio": round(float(row.survived_ratio or 0.0), 4),
        "squad_remaining": row.squad_remaining,
        "weapon_id": row.weapon_id,
        "fire_rate_mult": round(float(row.fire_rate_mult or 1.0), 2),
        "damage_mult": round(float(row.damage_mult or 1.0), 2),
        "ai_provider": row.ai_provider,
        "ai_model": row.ai_model,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


async def run_squad_defense(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for AI Service 07 (app-07): Squad Rush Defense battle game."""
    action = str(payload.get("action") or "init").strip().lower()
    client = get_openai_client()
    db = get_squad_defense_session()

    try:
        if action == "init":
            initial_stage = get_initial_stage_1()
            recent_runs = (
                db.query(SquadStageRun)
                .filter(SquadStageRun.user_id == user_id)
                .order_by(SquadStageRun.id.desc())
                .limit(10)
                .all()
            )
            return {
                "action": "init",
                "provider": client.provider,
                "model": client.default_model,
                "weapons": list(WEAPONS_CATALOG.values()),
                "monster_tiers": list(MONSTER_TIERS.values()),
                "obstacles": list(OBSTACLE_TYPES.values()),
                "initial_stage": initial_stage,
                "recent_runs": [_serialize_run(r) for r in recent_runs],
            }

        if action == "generate_next_stage":
            cur_stage = max(1, int(payload.get("current_stage_number") or 1))
            total_enemies = max(1, int(payload.get("total_enemies") or 18))
            killed_enemies = max(0, int(payload.get("killed_enemies") or 0))
            escaped_enemies = max(0, int(payload.get("escaped_enemies") or 0))
            squad_remaining = max(0, int(payload.get("squad_remaining") or 0))
            survived_ratio = escaped_enemies / total_enemies
            # Stage Clear rule: squad alive AND (all enemies dead OR < 5% survived)
            cleared = bool(payload.get("cleared")) if "cleared" in payload else (
                squad_remaining > 0 and survived_ratio < 0.05
            )
            weapon_id = normalize_weapon_id(payload.get("weapon_id") or "rifleman")
            fire_rate_mult = max(1.0, min(3.0, float(payload.get("fire_rate_mult") or 1.0)))
            damage_mult = max(1.0, min(10.0, float(payload.get("damage_mult") or 1.0)))

            # Persist finished stage run
            run_row = SquadStageRun(
                user_id=user_id,
                stage_number=cur_stage,
                stage_title=str(payload.get("stage_title") or f"Stage {cur_stage}")[:160],
                source=str(payload.get("source") or "preset")[:24],
                cleared=cleared,
                total_enemies=total_enemies,
                killed_enemies=killed_enemies,
                escaped_enemies=escaped_enemies,
                survived_ratio=survived_ratio,
                squad_remaining=squad_remaining,
                weapon_id=weapon_id,
                fire_rate_mult=fire_rate_mult,
                damage_mult=damage_mult,
                ai_provider=client.provider,
                ai_model=client.default_model,
            )
            db.add(run_row)

            next_stage_num = cur_stage + 1 if cleared else cur_stage
            stage, provider_used, model_used = await generate_ai_battle_stage(
                next_stage_number=next_stage_num,
                cleared=cleared,
                squad_remaining=squad_remaining,
                survived_ratio=survived_ratio,
                weapon_id=weapon_id,
                fire_rate_mult=fire_rate_mult,
                damage_mult=damage_mult,
                user_id=user_id,
                enemy_count_adj=str(payload.get("enemy_count_adj") or "normal"),
                enemy_level_adj=str(payload.get("enemy_level_adj") or "normal"),
                item_adj=str(payload.get("item_adj") or "normal"),
                custom_comment=str(payload.get("custom_comment") or ""),
            )

            gen_row = SquadGeneratedStage(
                user_id=user_id,
                stage_number=stage["stage_number"],
                title=stage["title"],
                ai_note=stage.get("ai_note") or "",
                stage_json=json.dumps(stage, ensure_ascii=False),
                ai_provider=provider_used,
                ai_model=model_used,
            )
            db.add(gen_row)
            db.commit()

            recent_runs = (
                db.query(SquadStageRun)
                .filter(SquadStageRun.user_id == user_id)
                .order_by(SquadStageRun.id.desc())
                .limit(10)
                .all()
            )
            return {
                "action": "generate_next_stage",
                "cleared": cleared,
                "provider": provider_used,
                "model": model_used,
                "stage": stage,
                "recent_runs": [_serialize_run(r) for r in recent_runs],
            }

        return {"action": action, "error": f"지원하지 않는 action입니다: {action}"}
    finally:
        db.close()
