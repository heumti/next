import apiClient from '../../api/client';

// CareerMate 백엔드(next-careermate): 검사 결과 기록 저장 · 목록 · 삭제
const run = (slug, body) =>
  apiClient.post(`/api/ai-apps/${slug}/run`, body).then((res) => res.data.result);

export const loadRecords = (slug) => run(slug, { action: 'init' });
export const saveRecord = (slug, record) => run(slug, { action: 'save_result', ...record });
export const deleteRecord = (slug, recordId) => run(slug, { action: 'delete', record_id: recordId });

// 오류 메시지를 사람이 읽을 수 있는 글로 바꿔요
export function errorText(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  return fallback;
}
