import apiClient from '../../api/client';

export async function callEnglishStudy(slug, action, payload = {}) {
  const res = await apiClient.post(`/api/ai-apps/${slug}/run`, {
    action,
    ...payload,
  });
  return res.data?.result;
}
