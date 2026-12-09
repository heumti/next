import hashlib
import json
import re
from typing import Any, Optional

from app.ai_modules.squad_defense.stages import (
    WEAPONS_CATALOG,
    build_wave_stage,
    sanitize_stage_definition,
)
from app.core.config import get_settings
from app.core.openai_client import get_openai_client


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


def _normalize_adj(raw: Any, allowed: tuple[str, ...], default: str = "normal") -> str:
    val = str(raw or default).strip().lower()
    return val if val in allowed else default


def _default_stage_blueprint(
    *,
    next_stage: int,
    cleared: bool,
    squad_remaining: int,
    survived_ratio: float,
    weapon_id: str,
    enemy_count_adj: str = "normal",
    enemy_level_adj: str = "normal",
    item_adj: str = "normal",
    custom_comment: str = "",
) -> dict[str, Any]:
    # Choose ally class progression tier (총병 -> 경화병 -> 중화병 -> 포병)
    weapon_ladder = ["light", "heavy", "artillery"]
    featured_weapon = weapon_ladder[min(len(weapon_ladder) - 1, max(0, next_stage - 2))]

    if not cleared:
        # Player failed -> supportive reinforcement blueprint
        enemy_count = max(14, min(32, 14 + next_stage * 2))
        max_tier = min(4, max(2, next_stage))
        defense_scale = max(0.85, 0.85 + (next_stage - 1) * 0.12)
        obstacle_count = max(4, min(10, 3 + next_stage))
        scroll_speed = max(36.0, min(48.0, 38.0 + next_stage * 1.2))
        item_plan = [
            {"type": "ally_add", "value": 3},
            {"type": "weapon", "weapon_id": featured_weapon},
            {"type": "damage_up", "value": 1.2},
            {"type": "ally_add", "value": 3},
            {"type": "fire_rate_up", "value": 0.45},
            {"type": "ally_sub", "value": 5},
            {"type": "ally_add", "value": 2},
        ]
        base_note = (
            f"이전 Stage 돌파율({survived_ratio * 100:.1f}%)을 반영해 아군 증원(+3)과 "
            f"{WEAPONS_CATALOG[featured_weapon]['name']}·화력 강화 아이템을 보강해 재구성했습니다."
        )
    else:
        # Cleared -> escalate enemy size/defense, mix obstacles, & tactical +/- items
        strong_clear = squad_remaining >= 8 and survived_ratio == 0.0
        enemy_count = min(44, 18 + next_stage * 4 + (3 if strong_clear else 0))
        max_tier = min(5, 2 + (next_stage // 2) + (1 if strong_clear else 0))
        defense_scale = round(1.0 + (next_stage - 1) * 0.22 + (0.12 if strong_clear else 0.0), 2)
        obstacle_count = min(14, 5 + next_stage)
        scroll_speed = min(58.0, 42.0 + next_stage * 1.8)
        item_plan = [
            {"type": "ally_add", "value": 2},
            {"type": "weapon", "weapon_id": featured_weapon},
            {"type": "ally_sub", "value": 8},
            {"type": "fire_rate_up", "value": 0.4},
            {"type": "damage_up", "value": 1.1},
            {"type": "ally_add", "value": 3},
            {"type": "ally_sub", "value": 5},
            {"type": "damage_up", "value": 1.2},
        ]
        base_note = (
            f"Stage {next_stage - 1} 클리어(생존 아군 {squad_remaining}명, 현재 병종 {WEAPONS_CATALOG.get(weapon_id, WEAPONS_CATALOG['rifleman'])['name']}) "
            f"전력을 분석해 구성했습니다."
        )

    # Apply explicit user-selected AI director adjustments
    applied_tags: list[str] = []
    if enemy_count_adj == "increase":
        enemy_count = min(48, enemy_count + 10)
        applied_tags.append("적군 수 증가")
    elif enemy_count_adj == "decrease":
        enemy_count = max(12, enemy_count - 8)
        applied_tags.append("적군 수 감소")

    if enemy_level_adj == "increase":
        max_tier = min(5, max_tier + 1)
        defense_scale = round(min(2.4, defense_scale + 0.28), 2)
        applied_tags.append("적군 레벨 증가")
    elif enemy_level_adj == "decrease":
        max_tier = max(1, max_tier - 1)
        defense_scale = round(max(0.6, defense_scale - 0.25), 2)
        applied_tags.append("적군 레벨 감소")

    if item_adj == "increase":
        item_plan.extend(
            [
                {"type": "ally_add", "value": 2},
                {"type": "damage_up", "value": 1.0},
                {"type": "weapon", "weapon_id": featured_weapon},
            ]
        )
        applied_tags.append("ITEM 증가")
    elif item_adj == "boost":
        item_plan.extend(
            [
                {"type": "ally_add", "value": 3},
                {"type": "fire_rate_up", "value": 0.45},
                {"type": "damage_up", "value": 1.4},
                {"type": "weapon", "weapon_id": "artillery"},
                {"type": "ally_add", "value": 2},
            ]
        )
        applied_tags.append("ITEM 대폭 증가")

    note_parts = [base_note]
    if applied_tags:
        note_parts.append(f"[적용 조건: {', '.join(applied_tags)} → 최대 Tier {max_tier}, 적 {enemy_count}기, 보물상자 {len(item_plan)}개]")
    if custom_comment:
        note_parts.append(f"[사용자 코멘트 반영: {custom_comment}]")
    note = " ".join(note_parts)[:300]

    return {
        "title": f"Stage {next_stage} · AI 전술 침공 웨이브",
        "subtitle": f"최대 Tier {max_tier} 괴물 {enemy_count}기 · 장애물 {obstacle_count}개 · 보물상자 {len(item_plan)}개",
        "ai_note": note,
        "enemy_count": enemy_count,
        "max_tier": max_tier,
        "defense_scale": defense_scale,
        "obstacle_count": obstacle_count,
        "scroll_speed": scroll_speed,
        "item_plan": item_plan,
        "applied_tags": applied_tags,
    }


async def generate_ai_battle_stage(
    *,
    next_stage_number: int,
    cleared: bool,
    squad_remaining: int,
    survived_ratio: float,
    weapon_id: str,
    fire_rate_mult: float,
    damage_mult: float,
    user_id: int = 0,
    enemy_count_adj: str = "normal",
    enemy_level_adj: str = "normal",
    item_adj: str = "normal",
    custom_comment: str = "",
) -> tuple[dict[str, Any], str, str]:
    """Use active LLM to compose enemies (tiers/defenses/counts), obstacles, and items for the next stage."""
    client = get_openai_client()
    settings = get_settings()

    enemy_count_adj = _normalize_adj(enemy_count_adj, ("decrease", "normal", "increase"))
    enemy_level_adj = _normalize_adj(enemy_level_adj, ("decrease", "normal", "increase"))
    item_adj = _normalize_adj(item_adj, ("normal", "increase", "boost"))
    clean_comment = str(custom_comment or "").strip()[:240]

    bp = _default_stage_blueprint(
        next_stage=next_stage_number,
        cleared=cleared,
        squad_remaining=squad_remaining,
        survived_ratio=survived_ratio,
        weapon_id=weapon_id,
        enemy_count_adj=enemy_count_adj,
        enemy_level_adj=enemy_level_adj,
        item_adj=item_adj,
        custom_comment=clean_comment,
    )
    seed_raw = (
        f"{user_id}:{next_stage_number}:{cleared}:{squad_remaining}:{weapon_id}:"
        f"{int(survived_ratio * 100)}:{enemy_count_adj}:{enemy_level_adj}:{item_adj}:{clean_comment}"
    )
    seed_val = int(hashlib.sha256(seed_raw.encode("utf-8")).hexdigest()[:8], 16)

    if settings.OPENAI_MOCK_MODE:
        stage = build_wave_stage(
            stage_number=next_stage_number,
            title=bp["title"],
            subtitle=bp["subtitle"],
            source="ai",
            ai_note=bp["ai_note"],
            seed_val=seed_val,
            enemy_count=bp["enemy_count"],
            max_tier=bp["max_tier"],
            defense_scale=bp["defense_scale"],
            obstacle_count=bp["obstacle_count"],
            item_plan=bp["item_plan"],
            scroll_speed=bp["scroll_speed"],
        )
        return stage, client.provider, client.default_model

    prompt = (
        "당신은 세로 스크롤 슈팅 방어 게임 '몬스터 디펜스'의 AI 스테이지 디렉터입니다.\n"
        f"- 다음 스테이지 번호: Stage {next_stage_number}\n"
        f"- 직전 전투 결과: {'CLEAR' if cleared else 'GAMEOVER'} "
        f"(남은 아군 {squad_remaining}/20명, 적 생존 돌파율 {survived_ratio * 100:.1f}%, "
        f"현재 무기={weapon_id}, 발사속도={fire_rate_mult:.2f}x/3.0x, 데미지={damage_mult:.2f}x/10.0x)\n"
        f"- 사용자 선택 조정 옵션: 적군 수={enemy_count_adj}, 적군 레벨={enemy_level_adj}, 보물 상자(ITEM)={item_adj}\n"
        + (f"- 사용자 커스텀 코멘트(최우선 반영): {clean_comment}\n" if clean_comment else "")
        + "- 사용 가능 병종/무기 ID: rifleman(총병), light(경화병), heavy(중화병), artillery(포병)\n"
        "- 사용 가능 아이템 type: ally_add(value 1~5), ally_sub(value 1~3), weapon(weapon_id), fire_rate_up(value 0.2~0.6), damage_up(value 0.6~1.8)\n"
        "- 사용 가능 장애물 type: rock(바위, span 1~3 다양한 크기, 파괴 가능), trap(가시 함정, 파괴 가능), log(통나무, span 1~3 연속 대형, 파괴 가능), puddle(물 웅덩이, span 1~4 연속 대형, 파괴 불가)\n"
        "- 괴물 티어(1~5): 티어가 높을수록 크기가 크고 방어력이 높음 (방어력 100 이상 = 최대 5배 대형)\n"
        "아래 JSON 형식으로만 답하세요(다른 텍스트 금지):\n"
        "{\n"
        '  "title": "한국어 스테이지 제목 (18자 이내)",\n'
        '  "subtitle": "한 줄 전투 상황 설명 (48자 이내)",\n'
        '  "ai_note": "어떠한 괴물(방어력·수)과 장애물·아이템을 왜 배치했는지 1~2문장 한국어 설명",\n'
        f'  "enemy_count": {bp["enemy_count"]},\n'
        f'  "max_tier": {bp["max_tier"]},\n'
        f'  "defense_scale": {bp["defense_scale"]},\n'
        f'  "obstacle_count": {bp["obstacle_count"]},\n'
        f'  "scroll_speed": {bp["scroll_speed"]},\n'
        '  "items": [\n'
        '    {"type": "ally_add", "value": 2},\n'
        '    {"type": "weapon", "weapon_id": "light"},\n'
        '    {"type": "ally_sub", "value": 1},\n'
        '    {"type": "fire_rate_up", "value": 0.4},\n'
        '    {"type": "damage_up", "value": 1.1}\n'
        "  ]\n"
        "}"
    )

    try:
        raw_reply = await client.chat_completion(
            messages=[
                {"role": "system", "content": "Respond ONLY with valid JSON describing the next battle stage."},
                {"role": "user", "content": prompt},
            ],
            temperature=0.7,
        )
        parsed = _extract_json_block(raw_reply)
        if parsed:
            title = str(parsed.get("title") or bp["title"]).strip()[:60] or bp["title"]
            subtitle = str(parsed.get("subtitle") or bp["subtitle"]).strip()[:120] or bp["subtitle"]
            ai_note = str(parsed.get("ai_note") or bp["ai_note"]).strip()[:300] or bp["ai_note"]
            if clean_comment and clean_comment not in ai_note:
                ai_note = f"{ai_note} [코멘트: {clean_comment}]"[:300]

            if isinstance(parsed.get("enemies"), list) and len(parsed["enemies"]) >= 8:
                stage = sanitize_stage_definition(
                    {
                        "stage_number": next_stage_number,
                        "title": title,
                        "subtitle": subtitle,
                        "source": "ai",
                        "ai_note": ai_note,
                        "scroll_speed": float(parsed.get("scroll_speed", bp["scroll_speed"])),
                        "enemies": parsed["enemies"],
                        "obstacles": parsed.get("obstacles") or [],
                        "items": parsed.get("items") or bp["item_plan"],
                    }
                )
            else:
                raw_items = parsed.get("items")
                item_plan = raw_items if isinstance(raw_items, list) and len(raw_items) >= 3 else bp["item_plan"]
                stage = build_wave_stage(
                    stage_number=next_stage_number,
                    title=title,
                    subtitle=subtitle,
                    source="ai",
                    ai_note=ai_note,
                    seed_val=seed_val ^ len(title),
                    enemy_count=int(parsed.get("enemy_count", bp["enemy_count"])),
                    max_tier=int(parsed.get("max_tier", bp["max_tier"])),
                    defense_scale=float(parsed.get("defense_scale", bp["defense_scale"])),
                    obstacle_count=int(parsed.get("obstacle_count", bp["obstacle_count"])),
                    item_plan=item_plan,
                    scroll_speed=float(parsed.get("scroll_speed", bp["scroll_speed"])),
                )
            return stage, client.provider, client.default_model
    except Exception:
        pass

    stage = build_wave_stage(
        stage_number=next_stage_number,
        title=bp["title"],
        subtitle=bp["subtitle"],
        source="ai",
        ai_note=bp["ai_note"],
        seed_val=seed_val,
        enemy_count=bp["enemy_count"],
        max_tier=bp["max_tier"],
        defense_scale=bp["defense_scale"],
        obstacle_count=bp["obstacle_count"],
        item_plan=bp["item_plan"],
        scroll_speed=bp["scroll_speed"],
    )
    return stage, client.provider, client.default_model
