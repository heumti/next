import apiClient from '../../api/client';

// BuddyTrip 백엔드(next-buddytrip): 장소 · 날씨 · 내 기록
const run = (slug, body) =>
  apiClient.post(`/api/ai-apps/${slug}/run`, body).then((res) => res.data.result);

export const btApi = (slug) => ({
  init: () => run(slug, { action: 'init' }),
  near: (lat, lng, type = '', radius = 10000) => run(slug, { action: 'near', lat, lng, type, radius }),
  search: (q, type = '') => run(slug, { action: 'search', q, type }),
  list: (type = '') => run(slug, { action: 'list', type }),
  region: (code, type, page) => run(slug, { action: 'region', code, type, page }),
  place: (id) => run(slug, { action: 'place', id }),
  weather: (lat, lng) => run(slug, { action: 'weather', lat, lng }),
  profile: (name, size) => run(slug, { action: 'profile', name, size }),
  like: (place, on) => run(slug, { action: 'like', place, on }),
  visit: (place, on) => run(slug, { action: 'visit', place, on }),
  memo: (id, memo) => run(slug, { action: 'memo', id, memo }),
  photoAdd: (id, data) => run(slug, { action: 'photo_add', id, data }),
  photoDel: (id, index) => run(slug, { action: 'photo_del', id, index }),
  courseSave: (course) => run(slug, { action: 'course_save', course }),
  courseDelete: (id) => run(slug, { action: 'course_delete', id }),
});

// 오류 메시지를 사람이 읽을 수 있는 글로 바꿔요
export function errorText(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  return fallback;
}
