// Hand-painted sprite assets for Frog Meadow Hunter (app-08)

export const MEADOW_BG_URL = '/frog-game/meadow_bg.png';
export const FROG_HOP_URL = '/frog-game/frog_hop.png'; // 6-frame horizontal hopping strip
export const FROG_IDLE_URL = '/frog-game/frog_idle.png';
export const FROG_HOP_FRAMES = 6;

export const COBRA_WALK_URL = '/frog-game/cobra_walk.png'; // 6-frame horizontal slither strip
export const COBRA_IDLE_URL = '/frog-game/cobra_idle.png';
export const COBRA_WALK_FRAMES = 6;

export const WATER_CHANNEL_H_URL = '/frog-game/water_channel_h.png'; // 3-4 tile horizontal water channel
export const WATER_CHANNEL_V_URL = '/frog-game/water_channel_v.png'; // 3-4 tile vertical water channel
export const WATER_POOL_URLS = [
  '/frog-game/water_pool_1.png',
  '/frog-game/water_pool_2.png',
  '/frog-game/water_pool_3.png',
];

export const WALL_ROCK_URLS = [
  '/frog-game/wall_rock_1.png',
  '/frog-game/wall_rock_2.png',
  '/frog-game/wall_rock_3.png',
];

export const WALL_LOG_URLS = [
  '/frog-game/wall_log_1.png',
  '/frog-game/wall_log_2.png',
  '/frog-game/wall_log_3.png',
];

export const PREY_ITEMS = [
  { id: 1, name: '파리', url: '/frog-game/prey_1.png' },
  { id: 2, name: '잠자리', url: '/frog-game/prey_2.png' },
  { id: 3, name: '메뚜기', url: '/frog-game/prey_3.png' },
  { id: 4, name: '반딧불이', url: '/frog-game/prey_4.png' },
  { id: 5, name: '애벌레', url: '/frog-game/prey_5.png' },
  { id: 6, name: '지렁이', url: '/frog-game/prey_6.png' },
  { id: 7, name: '풍뎅이', url: '/frog-game/prey_7.png' },
  { id: 8, name: '모기', url: '/frog-game/prey_8.png' },
];

export function loadFrogSprites() {
  const map = {};
  const add = (key, src) => {
    const img = new Image();
    img.src = src;
    map[key] = img;
  };

  add('meadow_bg', MEADOW_BG_URL);
  add('frog_hop', FROG_HOP_URL);
  add('frog_idle', FROG_IDLE_URL);
  add('cobra_walk', COBRA_WALK_URL);
  add('cobra_idle', COBRA_IDLE_URL);
  add('water_channel_h', WATER_CHANNEL_H_URL);
  add('water_channel_v', WATER_CHANNEL_V_URL);

  WATER_POOL_URLS.forEach((url, idx) => {
    add(`water_pool_${idx}`, url);
  });
  WALL_ROCK_URLS.forEach((url, idx) => {
    add(`rock_${idx}`, url);
  });
  WALL_LOG_URLS.forEach((url, idx) => {
    add(`log_${idx}`, url);
  });
  PREY_ITEMS.forEach((item, idx) => {
    add(`prey_${idx}`, item.url);
  });

  return map;
}
