// Logical gameplay coordinate system (exact Game Gear layout & physics)
export const LOGIC_W = 160;
export const LOGIC_H = 144;
export const LOGIC_HUD_H = 16;
export const LOGIC_VIEW_W = LOGIC_W;
export const LOGIC_VIEW_H = LOGIC_H - LOGIC_HUD_H; // 128
export const LOGIC_TILE = 16;

// 4x High-Definition canvas rendering resolution (640x576 native)
export const HD_SCALE = 4;
export const NATIVE_W = LOGIC_W * HD_SCALE; // 640
export const NATIVE_H = LOGIC_H * HD_SCALE; // 576
export const RENDER_HUD_H = LOGIC_HUD_H * HD_SCALE; // 64
export const RENDER_TILE = LOGIC_TILE * HD_SCALE; // 64

export const HUD_H = LOGIC_HUD_H;
export const VIEW_W = LOGIC_VIEW_W;
export const VIEW_H = LOGIC_VIEW_H;
export const TILE_SIZE = LOGIC_TILE;
export const COLS = VIEW_W / TILE_SIZE; // 10
export const VISIBLE_ROWS = VIEW_H / TILE_SIZE; // 8

// Physics tuning (logical pixels / second)
export const GRAVITY = 380.0;
export const MAX_FALL_SPEED = 150.0;
export const PLAYER_SPEED = 56.0;
export const PLAYER_JUMP_VEL = -148.0;
export const PUSH_SPEED = 42.0;
export const EGG_FALL_SPEED = 88.0;
export const BOULDER_FALL_SPEED = 112.0;
export const MAX_SAFE_EGG_DROP_TILES = 2;

// Timings (seconds)
export const DIG_DURATION = 0.2;
export const CRUMBLE_DELAY = 0.45;
export const LOSE_LIFE_DELAY = 1.8;
export const STAGE_CLEAR_DELAY = 2.6;

// Palette
export const COL_BLACK = 'rgb(8,12,24)';
export const COL_NAVY = 'rgb(16,32,72)';
export const COL_ICE_WHITE = 'rgb(232,248,255)';
export const COL_PURE_WHITE = 'rgb(255,255,255)';
export const COL_ICE_LIGHT = 'rgb(168,232,255)';
export const COL_ICE_MID = 'rgb(88,176,232)';
export const COL_ICE_DARK = 'rgb(40,108,176)';
export const COL_ROCK_LIGHT = 'rgb(104,108,144)';
export const COL_ROCK_MID = 'rgb(64,68,100)';
export const COL_ROCK_DARK = 'rgb(36,40,68)';
export const COL_ROCK_EDGE = 'rgb(144,152,188)';
export const COL_FRAG_LIGHT = 'rgb(216,248,255)';
export const COL_FRAG_MID = 'rgb(128,208,232)';
export const COL_FRAG_CRACK = 'rgb(32,80,136)';
export const COL_CUSH_TOP = 'rgb(255,244,224)';
export const COL_CUSH_MID = 'rgb(248,168,192)';
export const COL_CUSH_DARK = 'rgb(196,88,128)';
export const COL_GOLD = 'rgb(255,224,48)';
export const COL_RED = 'rgb(240,56,64)';
export const COL_CYAN = 'rgb(64,240,240)';
export const COL_HUD_BG = 'rgb(12,20,48)';
export const COL_HUD_BORDER = 'rgb(64,140,216)';
export const COL_EGG_SHELL = 'rgb(255,248,216)';
export const COL_EGG_GOLD = 'rgb(255,216,64)';
export const COL_EGG_YOLK = 'rgb(255,196,24)';

// Tile types
export const TILE_EMPTY = 0;
export const TILE_DIG = 1;
export const TILE_SOLID = 2;
export const TILE_FRAGILE = 3;
export const TILE_CUSHION = 4;
export const TILE_GOAL = 5;

// Game states
export const STATE_TITLE = 'title';
export const STATE_STAGE_INTRO = 'stage_intro';
export const STATE_PLAYING = 'playing';
export const STATE_PAUSED = 'paused';
export const STATE_LOSE_LIFE = 'lose_life';
export const STATE_STAGE_CLEAR = 'stage_clear';
export const STATE_GAME_OVER = 'game_over';
export const STATE_VICTORY = 'victory';
