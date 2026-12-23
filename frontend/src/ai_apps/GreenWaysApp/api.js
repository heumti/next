import apiClient from '../../api/client';

// GreenWays 백엔드(next-greenways): 길 목록 · 사진 · 날씨 · 내 기록
const run = (slug, body) =>
  apiClient.post(`/api/ai-apps/${slug}/run`, body).then((res) => res.data.result);

export const gwApi = (slug) => ({
  init: () => run(slug, { action: 'init' }),
  walks: () => run(slug, { action: 'walks' }),
  bikes: () => run(slug, { action: 'bikes' }),
  route: (id) => run(slug, { action: 'route', id }),
  shapes: () => run(slug, { action: 'shapes' }),
  photo: (id) => run(slug, { action: 'photo', id }),
  placePhoto: (keyword, sido) => run(slug, { action: 'place_photo', keyword, sido }),
  weather: (lat, lng) => run(slug, { action: 'weather', lat, lng }),
  mark: (body) => run(slug, { action: 'mark', ...body }),
});

// 오류 메시지를 사람이 읽을 수 있는 글로 바꿔요
export function errorText(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  return fallback;
}
