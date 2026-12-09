// Fantasy Defense full-body sprites matching the reference art:
// - 3 Animated Ally Unit Classes (extracted transparent PNG walk-cycle strips):
//   1. 총병 (Rifleman, 6 frames) -> 2. 경화병 (Light Rapid Gunner, 6 frames) -> 3. 중화병 (Heavy Gatling Gunner, 4 frames)
// - 5 Level-Tier Horde Monsters (17 extracted PNG sprites + 17 walk-cycle strips)

function svgToDataUri(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const BATTLEFIELD_BG_URL = '/squad-bg/battlefield_road.png';
export const TREASURE_CHEST_URL = '/squad-items/treasure_chest.png';

export const OBSTACLE_SPRITE_URLS = {
  obs_puddle: '/squad-obstacles/obs_puddle_2.png',
  obs_puddle_1: '/squad-obstacles/obs_puddle_1.png',
  obs_puddle_2: '/squad-obstacles/obs_puddle_2.png',
  obs_puddle_3: '/squad-obstacles/obs_puddle_3.png',
  obs_rock: '/squad-obstacles/obs_rock_1.png',
  obs_rock_1: '/squad-obstacles/obs_rock_1.png',
  obs_rock_2: '/squad-obstacles/obs_rock_2.png',
  obs_rock_3: '/squad-obstacles/obs_rock_3.png',
  obs_log: '/squad-obstacles/obs_log_1.png',
  obs_log_1: '/squad-obstacles/obs_log_1.png',
  obs_log_2: '/squad-obstacles/obs_log_2.png',
  obs_log_3: '/squad-obstacles/obs_log_3.png',
};

export const ALLY_SPRITE_URLS = {
  ally_rifleman: '/squad-allies/ally_rifleman.png',
  ally_light: '/squad-allies/ally_light.png',
  ally_heavy: '/squad-allies/ally_heavy.png',
  ally_artillery: '/squad-allies/ally_artillery.png',
};

export const ALLY_WALK_SHEETS = {
  ally_rifleman: { url: '/squad-allies/ally_rifleman_walk.png', frames: 6, fps: 10.0 },
  ally_light: { url: '/squad-allies/ally_light_walk.png', frames: 6, fps: 12.0 },
  ally_heavy: { url: '/squad-allies/ally_heavy_walk.png', frames: 6, fps: 13.5 },
  ally_artillery: { url: '/squad-allies/ally_artillery_walk.png', frames: 6, fps: 9.0 },
};

export const MONSTER_VARIANT_COUNTS = {
  1: 4,
  2: 4,
  3: 4,
  4: 4,
  5: 1,
};

export function getMonsterSpriteUrl(tier, variant = 1) {
  const t = Math.max(1, Math.min(5, Number(tier) || 1));
  const maxVar = MONSTER_VARIANT_COUNTS[t] || 1;
  const v = ((Math.max(1, Number(variant) || 1) - 1) % maxVar) + 1;
  return `/squad-monsters/monster_${t}_${v}.png`;
}

export const MONSTER_SPRITE_URLS = (() => {
  const urls = {};
  for (let tier = 1; tier <= 5; tier += 1) {
    const count = MONSTER_VARIANT_COUNTS[tier] || 1;
    urls[`monster_${tier}`] = getMonsterSpriteUrl(tier, 1);
    for (let v = 1; v <= count; v += 1) {
      urls[`monster_${tier}_${v}`] = getMonsterSpriteUrl(tier, v);
    }
  }
  return urls;
})();

// Multi-frame horizontal walk-cycle sprite strips for ALL 17 monsters (Tier 1~5, uniform transparent cells)
export const MONSTER_WALK_SHEETS = {
  // Tier 1: Goblins (nimble footsteps)
  monster_1_1: { url: '/squad-monsters/monster_1_1_walk.png', frames: 8, fps: 9.5, defaultFacing: 1 },
  monster_1_2: { url: '/squad-monsters/monster_1_2_walk.png', frames: 4, fps: 8.0, defaultFacing: 1 },
  monster_1_3: { url: '/squad-monsters/monster_1_3_walk.png', frames: 6, fps: 8.5, defaultFacing: 1 },
  monster_1_4: { url: '/squad-monsters/monster_1_4_walk.png', frames: 8, fps: 9.5, defaultFacing: 1 },

  // Tier 2: Shadow Flame & Dark Wolves (brisk predatory stride)
  monster_2_1: { url: '/squad-monsters/monster_2_1_walk.png', frames: 6, fps: 10.0, defaultFacing: 1 },
  monster_2_2: { url: '/squad-monsters/monster_2_2_walk.png', frames: 6, fps: 10.0, defaultFacing: -1 },
  monster_2_3: { url: '/squad-monsters/monster_2_3_walk.png', frames: 6, fps: 9.5, defaultFacing: 1 },
  monster_2_4: { url: '/squad-monsters/monster_2_4_walk.png', frames: 6, fps: 9.5, defaultFacing: 1 },

  // Tier 3: Armored Orc Warriors (heavy warrior march)
  monster_3_1: { url: '/squad-monsters/monster_3_1_walk.png', frames: 6, fps: 7.8, defaultFacing: 1 },
  monster_3_2: { url: '/squad-monsters/monster_3_2_walk.png', frames: 6, fps: 8.0, defaultFacing: 1 },
  monster_3_3: { url: '/squad-monsters/monster_3_3_walk.png', frames: 6, fps: 7.5, defaultFacing: 1 },
  monster_3_4: { url: '/squad-monsters/monster_3_4_walk.png', frames: 6, fps: 7.5, defaultFacing: 1 },

  // Tier 4: Purple Shadow Beasts & Brute Orcs
  monster_4_1: { url: '/squad-monsters/monster_4_1_walk.png', frames: 6, fps: 8.8, defaultFacing: 1 },
  monster_4_2: { url: '/squad-monsters/monster_4_2_walk.png', frames: 6, fps: 8.8, defaultFacing: 1 },
  monster_4_3: { url: '/squad-monsters/monster_4_3_walk.png', frames: 6, fps: 7.2, defaultFacing: 1 },
  monster_4_4: { url: '/squad-monsters/monster_4_4_walk.png', frames: 6, fps: 7.2, defaultFacing: 1 },

  // Tier 5: Colossal Horned Demon Lord Boss (heavy earth-shaking stomp)
  monster_5_1: { url: '/squad-monsters/monster_5_1_walk.png', frames: 6, fps: 5.5, defaultFacing: 1 },
};

export const SPRITE_SVGS = {
  // 4 Ally Classes (extracted transparent PNG portraits + legacy aliases)
  ally_rifleman: ALLY_SPRITE_URLS.ally_rifleman,
  ally_light: ALLY_SPRITE_URLS.ally_light,
  ally_heavy: ALLY_SPRITE_URLS.ally_heavy,
  ally_artillery: ALLY_SPRITE_URLS.ally_artillery,
  ally_archer: ALLY_SPRITE_URLS.ally_rifleman,
  ally_smg: ALLY_SPRITE_URLS.ally_light,
  ally_rifle: ALLY_SPRITE_URLS.ally_rifleman,
  ally_shotgun: ALLY_SPRITE_URLS.ally_light,
  ally_plasma: ALLY_SPRITE_URLS.ally_heavy,
  ally_cannon: ALLY_SPRITE_URLS.ally_artillery,

  // Monster Tier 1~5 default PNG URLs (extracted from uploaded fantasy monster sprite sheets)
  monster_1: MONSTER_SPRITE_URLS.monster_1,
  monster_2: MONSTER_SPRITE_URLS.monster_2,
  monster_3: MONSTER_SPRITE_URLS.monster_3,
  monster_4: MONSTER_SPRITE_URLS.monster_4,
  monster_5: MONSTER_SPRITE_URLS.monster_5,

  // Obstacles (hand-painted PNGs for rock, log, puddle + SVG for trap)
  obs_rock: OBSTACLE_SPRITE_URLS.obs_rock,
  obs_log: OBSTACLE_SPRITE_URLS.obs_log,
  obs_puddle: OBSTACLE_SPRITE_URLS.obs_puddle,

  obs_trap: svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 58 58">
      <circle cx="29" cy="29" r="22" fill="#334155" stroke="#f43f5e" stroke-width="3"/>
      <circle cx="29" cy="29" r="13" fill="#0f172a" stroke="#94a3b8" stroke-width="2"/>
      <polygon points="29,2 34,14 24,14" fill="#e2e8f0"/>
      <polygon points="29,56 34,44 24,44" fill="#e2e8f0"/>
      <polygon points="2,29 14,24 14,34" fill="#e2e8f0"/>
      <polygon points="56,29 44,24 44,34" fill="#e2e8f0"/>
      <circle cx="29" cy="29" r="5.5" fill="#f43f5e"/>
    </svg>
  `),

  // Items (ally +/-, weapon upgrade, fire rate, damage)
  item_ally_add: svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
      <rect x="4" y="4" width="40" height="40" rx="12" fill="#059669" stroke="#a7f3d0" stroke-width="3"/>
      <circle cx="20" cy="18" r="6" fill="#ecfdf5"/>
      <path d="M11 34 Q20 25 29 34" fill="#ecfdf5"/>
      <path d="M35 14 L35 24 M30 19 L40 19" stroke="#fef08a" stroke-width="3.5" stroke-linecap="round"/>
    </svg>
  `),

  item_ally_sub: svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
      <rect x="4" y="4" width="40" height="40" rx="12" fill="#be123c" stroke="#fecdd3" stroke-width="3"/>
      <circle cx="20" cy="18" r="6" fill="#ffe4e6"/>
      <path d="M11 34 Q20 25 29 34" fill="#ffe4e6"/>
      <path d="M30 19 L40 19" stroke="#fef08a" stroke-width="4" stroke-linecap="round"/>
    </svg>
  `),

  item_weapon: svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
      <rect x="4" y="4" width="40" height="40" rx="12" fill="#7c3aed" stroke="#fde047" stroke-width="3"/>
      <rect x="10" y="19" width="26" height="8" rx="2.5" fill="#fef08a"/>
      <rect x="33" y="21" width="7" height="4" rx="1" fill="#f8fafc"/>
      <polygon points="15,27 21,27 18,36 13,36" fill="#fde047"/>
      <rect x="19" y="14" width="8" height="4" rx="1.5" fill="#38bdf8"/>
    </svg>
  `),

  item_fire_rate_up: svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
      <rect x="4" y="4" width="40" height="40" rx="12" fill="#0284c7" stroke="#bae6fd" stroke-width="3"/>
      <polygon points="27,9 14,26 23,26 20,39 34,21 25,21" fill="#fef08a" stroke="#ffffff" stroke-width="1.5"/>
    </svg>
  `),

  item_damage_up: svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
      <rect x="4" y="4" width="40" height="40" rx="12" fill="#ea580c" stroke="#fed7aa" stroke-width="3"/>
      <path d="M24 9 C31 16 35 22 33 30 C32 35 28 39 24 39 C19 39 15 35 15 29 C15 23 19 19 21 15 C22 18 23 19 24 9 Z" fill="#fef08a"/>
      <circle cx="24" cy="30" r="4.5" fill="#ef4444"/>
    </svg>
  `),
};

let _cachedImages = null;

export function loadSpriteImages() {
  if (_cachedImages) return _cachedImages;
  const map = {};
  Object.entries(SPRITE_SVGS).forEach(([key, uri]) => {
    const img = new Image();
    img.src = uri;
    map[key] = img;
  });
  const bgImg = new Image();
  bgImg.src = BATTLEFIELD_BG_URL;
  map.battlefield_bg = bgImg;

  const chestImg = new Image();
  chestImg.src = TREASURE_CHEST_URL;
  map.treasure_chest = chestImg;

  Object.entries(OBSTACLE_SPRITE_URLS).forEach(([key, url]) => {
    const img = new Image();
    img.src = url;
    map[key] = img;
  });
  Object.entries(ALLY_SPRITE_URLS).forEach(([key, url]) => {
    const img = new Image();
    img.src = url;
    map[key] = img;
  });
  Object.entries(ALLY_WALK_SHEETS).forEach(([key, cfg]) => {
    const img = new Image();
    img.src = cfg.url;
    map[`${key}_walk`] = img;
  });
  Object.entries(MONSTER_SPRITE_URLS).forEach(([key, url]) => {
    const img = new Image();
    img.src = url;
    map[key] = img;
  });
  Object.entries(MONSTER_WALK_SHEETS).forEach(([key, cfg]) => {
    const img = new Image();
    img.src = cfg.url;
    map[`${key}_walk`] = img;
  });
  _cachedImages = map;
  return map;
}
