import random
from typing import Any

# 4 Ally Unit Classes: 총병 (Rifleman) -> 경화병 (Light Gunner) -> 중화병 (Heavy Gatling Gunner) -> 포병 (Artillery Cannon)
WEAPONS_CATALOG: dict[str, dict[str, Any]] = {
    "rifleman": {
        "id": "rifleman",
        "name": "총병 (소총)",
        "unit_class": "총병",
        "ally_sprite": "ally_rifleman",
        "projectile": "bullet",
        "fire_rate_mult": 1.0,
        "damage_mult": 1.0,
        "bullet_color": "#fde047",
        "bullet_radius": 3.8,
        "description": "강철 투구와 소총으로 무장한 기본 총병 (연사 1.0× · 화력 1.0×)",
    },
    "light": {
        "id": "light",
        "name": "경화병 (속사 연발총)",
        "unit_class": "경화병",
        "ally_sprite": "ally_light",
        "projectile": "rapid_bullet",
        "fire_rate_mult": 2.1,
        "damage_mult": 3.0,
        "bullet_color": "#38bdf8",
        "bullet_radius": 4.4,
        "description": "드럼 탄창 속사 연발총으로 빠른 연사(2.1×)와 날카로운 화력(3.0×)을 발휘하는 경화병",
    },
    "heavy": {
        "id": "heavy",
        "name": "중화병 (개틀링 중화기)",
        "unit_class": "중화병",
        "ally_sprite": "ally_heavy",
        "projectile": "heavy_gatling",
        "fire_rate_mult": 2.8,
        "damage_mult": 6.2,
        "bullet_color": "#fb923c",
        "bullet_radius": 5.4,
        "description": "중갑옷과 회전식 개틀링 중화기로 초고속 연사(2.8×)·강화력(6.2×) 탄막을 쏟아붓는 중화병",
    },
    "artillery": {
        "id": "artillery",
        "name": "포병 (핸드 캐논)",
        "unit_class": "포병",
        "ally_sprite": "ally_artillery",
        "projectile": "cannonball",
        "fire_rate_mult": 1.7,
        "damage_mult": 9.8,
        "bullet_color": "#f97316",
        "bullet_radius": 7.0,
        "description": "휴대용 대구경 핸드 캐논으로 초대형 화염 포탄(9.8×)을 발사해 거대 보스를 일격에 섬멸하는 포병",
    },
}

WEAPON_ALIASES = {
    "bow": "rifleman",
    "pistol": "rifleman",
    "archer": "rifleman",
    "rifle": "rifleman",
    "smg": "light",
    "shotgun": "light",
    "plasma": "heavy",
    "cannon": "artillery",
    "railgun": "artillery",
}


def normalize_weapon_id(raw_id: Any) -> str:
    wid = str(raw_id or "rifleman").strip().lower()
    wid = WEAPON_ALIASES.get(wid, wid)
    return wid if wid in WEAPONS_CATALOG else "rifleman"


# Base monster radius at defense=1 (20px -> diameter 40px).
# Scales linearly with defense up to 5x (100px radius -> diameter 200px) when defense >= 100!
BASE_MONSTER_RADIUS = 20.0
MAX_MONSTER_SCALE = 5.0


def compute_monster_radius(defense: int) -> int:
    """Proportional monster radius: 1x base size at defense=1, scaling linearly to 5x at defense>=100."""
    d = max(1, int(defense))
    scale = 1.0 + (MAX_MONSTER_SCALE - 1.0) * min(99, d - 1) / 99.0
    return int(round(BASE_MONSTER_RADIUS * scale))


# Monster tiers matching the fantasy defense horde (larger defense -> proportionally larger up to 10x)
MONSTER_TIERS: dict[int, dict[str, Any]] = {
    1: {
        "tier": 1,
        "kind": "goblin_raider",
        "name": "고블린 병사",
        "base_defense": 3,
        "radius": compute_monster_radius(3),
        "color": "#4d7c0f",
    },
    2: {
        "tier": 2,
        "kind": "shadow_wolf",
        "name": "그림자 늑대",
        "base_defense": 12,
        "radius": compute_monster_radius(12),
        "color": "#4c1d95",
    },
    3: {
        "tier": 3,
        "kind": "armored_orc",
        "name": "중갑 오크 전사",
        "base_defense": 30,
        "radius": compute_monster_radius(30),
        "color": "#334155",
    },
    4: {
        "tier": 4,
        "kind": "purple_beast",
        "name": "어둠 보라 괴수",
        "base_defense": 60,
        "radius": compute_monster_radius(60),
        "color": "#7e22ce",
    },
    5: {
        "tier": 5,
        "kind": "horned_demon_lord",
        "name": "거대 뿔 악마 군주",
        "base_defense": 110,
        "radius": compute_monster_radius(110),
        "color": "#581c87",
    },
}

OBSTACLE_TYPES = {
    "rock": {
        "type": "rock",
        "name": "바위",
        "radius": 20,
        "width": 40,
        "height": 40,
        "blocks_bullets": True,
        "destructible": True,
        "base_hp": 10,
    },
    "log": {
        "type": "log",
        "name": "통나무",
        "radius": 22,
        "width": 60,
        "height": 34,
        "blocks_bullets": True,
        "destructible": True,
        "base_hp": 12,
    },
    "puddle": {
        "type": "puddle",
        "name": "물 웅덩이",
        "radius": 26,
        "width": 70,
        "height": 48,
        "blocks_bullets": False,
        "destructible": False,
        "base_hp": 0,
    },
    "trap": {
        "type": "trap",
        "name": "가시 함정",
        "radius": 18,
        "width": 36,
        "height": 36,
        "blocks_bullets": True,
        "destructible": True,
        "base_hp": 8,
    },
}


def sanitize_stage_definition(raw: dict[str, Any]) -> dict[str, Any]:
    """Validate and normalize a stage timeline so enemies, obstacles, and items are fair and playable."""
    stage_num = max(1, int(raw.get("stage_number", 1)))
    title = str(raw.get("title") or f"Stage {stage_num} · 전선 방어").strip()[:120]
    subtitle = str(raw.get("subtitle") or "괴물 군단의 진격을 막고 95% 이상 섬멸하세요").strip()[:200]
    source = str(raw.get("source") or "preset")
    ai_note = str(raw.get("ai_note") or "").strip()[:300]
    scroll_speed = max(34.0, min(62.0, float(raw.get("scroll_speed", 42.0))))

    enemies: list[dict[str, Any]] = []
    for idx, e in enumerate(raw.get("enemies") or []):
        tier = max(1, min(5, int(e.get("tier", 1))))
        meta = MONSTER_TIERS[tier]
        defense = max(1, min(260, int(e.get("defense", meta["base_defense"]))))
        # Size scales proportionally with defense: 1x at defense=1 up to 10x at defense>=100
        radius = compute_monster_radius(defense)
        x_ratio = max(0.08, min(0.92, float(e.get("x_ratio", 0.5))))
        spawn_time = max(0.4, min(65.0, float(e.get("spawn_time", 1.0 + idx * 0.7))))
        enemies.append(
            {
                "id": f"m{idx + 1}",
                "tier": tier,
                "kind": meta["kind"],
                "name": meta["name"],
                "defense": defense,
                "max_defense": defense,
                "radius": radius,
                "size_multiplier": round(radius / BASE_MONSTER_RADIUS, 2),
                "x_ratio": round(x_ratio, 3),
                "spawn_time": round(spawn_time, 2),
            }
        )

    if not enemies:
        enemies.append(
            {
                "id": "m1",
                "tier": 1,
                "kind": MONSTER_TIERS[1]["kind"],
                "name": MONSTER_TIERS[1]["name"],
                "defense": 3,
                "max_defense": 3,
                "radius": 16,
                "x_ratio": 0.5,
                "spawn_time": 1.0,
            }
        )
    enemies.sort(key=lambda item: item["spawn_time"])

    obstacles: list[dict[str, Any]] = []
    for idx, o in enumerate(raw.get("obstacles") or []):
        otype = str(o.get("type") or "rock").lower()
        if otype not in OBSTACLE_TYPES:
            otype = "rock"
        ometa = OBSTACLE_TYPES[otype]
        # Logs & puddles can span 1..4; rocks come in varied sizes (span 1..3: small / medium / giant boulder)
        if otype in ("log", "puddle"):
            span = max(1, min(4, int(o.get("span", 1))))
        elif otype == "rock":
            span = max(1, min(3, int(o.get("span", 1))))
        else:
            span = 1
        base_w = int(ometa["width"])
        base_h = int(ometa["height"])
        if otype == "rock":
            rock_scale = {1: 1.0, 2: 1.75, 3: 2.55}.get(span, 1.0)
            default_w = int(round(base_w * rock_scale))
            default_h = int(round(base_h * rock_scale * 0.92))
            width = max(base_w, min(140, int(o.get("width", default_w))))
            height = max(base_h, min(124, int(o.get("height", default_h))))
        else:
            width = max(base_w, min(240, int(o.get("width", base_w * span))))
            height = max(
                base_h,
                min(
                    96,
                    int(
                        o.get(
                            "height",
                            base_h + (span - 1) * (12 if otype == "puddle" else 4),
                        )
                    ),
                ),
            )
        destructible = bool(ometa.get("destructible", otype != "puddle"))
        base_hp = int(ometa.get("base_hp", 0))
        if destructible:
            default_hp = max(4, int(round(base_hp * (1.0 + (span - 1) * 0.9))))
            obs_hp = max(4, min(120, int(o.get("hp", default_hp))))
        else:
            obs_hp = 0
        obs_name = (
            f"거대 {ometa['name']}"
            if otype == "rock" and span >= 3
            else f"중형 {ometa['name']}"
            if otype == "rock" and span == 2
            else f"대형 {ometa['name']}"
            if span >= 2
            else ometa["name"]
        )
        half_ratio = min(0.32, (width / 2.0 + 12.0) / 640.0)
        x_ratio = max(half_ratio, min(1.0 - half_ratio, float(o.get("x_ratio", 0.5))))
        spawn_time = max(0.8, min(62.0, float(o.get("spawn_time", 2.0 + idx * 3.0))))
        obstacles.append(
            {
                "id": f"o{idx + 1}",
                "type": otype,
                "name": obs_name,
                "span": span,
                "radius": max(int(ometa["radius"]), int(min(width, height) / 2)),
                "width": width,
                "height": height,
                "blocks_bullets": bool(ometa["blocks_bullets"]),
                "destructible": destructible,
                "hp": obs_hp,
                "max_hp": obs_hp,
                "x_ratio": round(x_ratio, 3),
                "spawn_time": round(spawn_time, 2),
            }
        )
    obstacles.sort(key=lambda item: item["spawn_time"])

    items: list[dict[str, Any]] = []
    for idx, it in enumerate(raw.get("items") or []):
        itype = str(it.get("type") or "ally_add").lower()
        if itype not in ("ally_add", "ally_sub", "weapon", "fire_rate_up", "damage_up"):
            itype = "ally_add"
        x_ratio = max(0.10, min(0.90, float(it.get("x_ratio", 0.5))))
        spawn_time = max(0.6, min(60.0, float(it.get("spawn_time", 1.5 + idx * 3.0))))
        entry: dict[str, Any] = {
            "id": f"i{idx + 1}",
            "type": itype,
            "x_ratio": round(x_ratio, 3),
            "spawn_time": round(spawn_time, 2),
        }
        if itype == "ally_add":
            val = max(1, min(6, int(it.get("value", 2))))
            entry["value"] = val
            entry["ally_delta"] = val
            entry["defense"] = 0
            entry["max_defense"] = 0
            entry["shootable"] = False
            entry["apply_on_contact_only"] = True
            entry["label"] = f"+{val} 아군"
        elif itype == "ally_sub":
            val = max(1, min(10, int(it.get("value", 6))))
            entry["value"] = val
            entry["ally_delta"] = -val
            entry["defense"] = 0
            entry["max_defense"] = 0
            entry["shootable"] = True
            entry["apply_on_contact_only"] = True
            entry["label"] = f"-{val} 아군"
        elif itype == "weapon":
            wid = normalize_weapon_id(it.get("weapon_id") or "light")
            weapon_def_map = {"rifleman": 6, "light": 10, "heavy": 18, "artillery": 26}
            chest_def = max(4, min(60, int(it.get("defense", weapon_def_map.get(wid, 12)))))
            entry["weapon_id"] = wid
            entry["defense"] = chest_def
            entry["max_defense"] = chest_def
            entry["shootable"] = True
            entry["apply_on_contact_only"] = False
            entry["label"] = WEAPONS_CATALOG[wid]["name"]
        elif itype == "fire_rate_up":
            val = max(0.15, min(0.8, float(it.get("value", 0.35))))
            chest_def = max(4, min(40, int(it.get("defense", 6))))
            entry["value"] = round(val, 2)
            entry["defense"] = chest_def
            entry["max_defense"] = chest_def
            entry["shootable"] = True
            entry["apply_on_contact_only"] = False
            entry["label"] = f"연사 +{val:.2g}×"
        else:  # damage_up
            val = max(0.4, min(2.0, float(it.get("value", 1.0))))
            chest_def = max(4, min(40, int(it.get("defense", 8))))
            entry["value"] = round(val, 2)
            entry["defense"] = chest_def
            entry["max_defense"] = chest_def
            entry["shootable"] = True
            entry["apply_on_contact_only"] = False
            entry["label"] = f"화력 +{val:.2g}×"
        items.append(entry)
    items.sort(key=lambda item: item["spawn_time"])

    return {
        "stage_number": stage_num,
        "title": title,
        "subtitle": subtitle,
        "source": source,
        "ai_note": ai_note,
        "scroll_speed": round(scroll_speed, 1),
        "homing_y_ratio": 0.90,
        "clear_max_survived_ratio": 0.05,
        "max_allies": 20,
        "max_fire_rate_mult": 3.0,
        "max_damage_mult": 10.0,
        "base_monster_radius": BASE_MONSTER_RADIUS,
        "max_monster_scale": MAX_MONSTER_SCALE,
        "total_enemies": len(enemies),
        "enemies": enemies,
        "obstacles": obstacles,
        "items": items,
    }


def build_wave_stage(
    *,
    stage_number: int,
    title: str,
    subtitle: str,
    source: str,
    ai_note: str,
    seed_val: int,
    enemy_count: int,
    max_tier: int,
    defense_scale: float,
    obstacle_count: int,
    item_plan: list[dict[str, Any]],
    scroll_speed: float = 42.0,
) -> dict[str, Any]:
    """Synthesize a well-paced vertical battle wave timeline with enemies, obstacles, and items."""
    rng = random.Random(seed_val)
    enemy_count = max(12, min(48, enemy_count))
    max_tier = max(1, min(5, max_tier))
    duration_sec = max(22.0, min(46.0, 16.0 + enemy_count * 0.85))

    enemies: list[dict[str, Any]] = []
    for i in range(enemy_count):
        progress = i / max(1, enemy_count - 1)
        spawn_t = 0.8 + progress * (duration_sec - 2.0) + rng.uniform(-0.25, 0.25)
        spawn_t = max(0.6, spawn_t)

        # Final wave includes tougher boss/elite monsters!
        if i == enemy_count - 1 and max_tier >= 3:
            tier = max_tier
        elif progress > 0.72:
            tier = rng.randint(max(1, max_tier - 1), max_tier)
        elif progress > 0.35:
            tier = rng.randint(1, max(1, min(max_tier, 3)))
        else:
            tier = rng.randint(1, min(max_tier, 2))

        base_def = MONSTER_TIERS[tier]["base_defense"]
        defense = max(2, int(round(base_def * defense_scale * rng.uniform(0.9, 1.15))))
        x_ratio = rng.choice([0.14, 0.26, 0.38, 0.50, 0.62, 0.74, 0.86]) + rng.uniform(-0.04, 0.04)
        enemies.append(
            {
                "tier": tier,
                "defense": defense,
                "x_ratio": max(0.10, min(0.90, x_ratio)),
                "spawn_time": spawn_t,
            }
        )

    obstacles: list[dict[str, Any]] = []
    obs_kinds = ["rock", "log", "puddle", "rock", "trap"]
    total_obs = max(5, min(16, obstacle_count))
    rock_size_idx = 0
    for i in range(total_obs):
        frac = (i + 0.5) / max(1, total_obs)
        otype = obs_kinds[(i + seed_val) % len(obs_kinds)]
        # Guarantee varied rock sizes (small/medium/giant) plus continuous wide logs & water puddles
        if otype == "rock":
            span = [1, 2, 3][rock_size_idx % 3]
            rock_size_idx += 1
        elif otype == "log":
            span = 3 if i % 4 == 0 else rng.choice([2, 3])
        elif otype == "puddle":
            span = 3 if i % 4 == 1 else rng.choice([2, 3, 4])
        else:
            span = 1
        obstacles.append(
            {
                "type": otype,
                "span": span,
                "x_ratio": rng.uniform(0.18, 0.82),
                "spawn_time": 1.6 + frac * (duration_sec - 3.0),
            }
        )

    items: list[dict[str, Any]] = []
    for idx, spec in enumerate(item_plan):
        frac = (idx + 0.35) / max(1, len(item_plan))
        entry = dict(spec)
        entry.setdefault("x_ratio", round(rng.uniform(0.16, 0.84), 3))
        entry.setdefault("spawn_time", round(1.2 + frac * (duration_sec - 3.5), 2))
        items.append(entry)

    return sanitize_stage_definition(
        {
            "stage_number": stage_number,
            "title": title,
            "subtitle": subtitle,
            "source": source,
            "ai_note": ai_note,
            "scroll_speed": scroll_speed,
            "enemies": enemies,
            "obstacles": obstacles,
            "items": items,
        }
    )


def get_initial_stage_1() -> dict[str, Any]:
    """Balanced, action-packed Stage 1 progressing from Rifleman -> Light -> Heavy -> Artillery."""
    return build_wave_stage(
        stage_number=1,
        title="성벽 전초기지 방어전",
        subtitle="총병에서 경화병·중화병·포병으로 진화하며 고블린·그림자 늑대·중갑 오크 군단을 섬멸하세요",
        source="preset",
        ai_note="기본 1단계 스테이지: 총병으로 시작해 경화병 → 중화병 → 포병으로 진화하며 삼각대형으로 고블린·그림자 늑대·중갑 오크 군단과 대형 통나무·물 웅덩이를 돌파하세요.",
        seed_val=101,
        enemy_count=18,
        max_tier=3,
        defense_scale=1.0,
        obstacle_count=8,
        scroll_speed=42.0,
        item_plan=[
            {"type": "ally_add", "value": 2, "x_ratio": 0.32, "spawn_time": 1.4},
            {"type": "weapon", "weapon_id": "light", "x_ratio": 0.66, "spawn_time": 4.0},
            {"type": "ally_add", "value": 2, "x_ratio": 0.44, "spawn_time": 6.8},
            {"type": "weapon", "weapon_id": "heavy", "x_ratio": 0.28, "spawn_time": 9.8},
            {"type": "fire_rate_up", "value": 0.35, "x_ratio": 0.60, "spawn_time": 12.2},
            {"type": "ally_sub", "value": 6, "x_ratio": 0.72, "spawn_time": 14.2},
            {"type": "weapon", "weapon_id": "artillery", "x_ratio": 0.48, "spawn_time": 16.4},
            {"type": "ally_add", "value": 3, "x_ratio": 0.36, "spawn_time": 18.6},
        ],
    )
