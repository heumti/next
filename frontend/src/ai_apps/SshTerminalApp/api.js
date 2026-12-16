import apiClient from '../../api/client';

export async function callSshTerminal(slug, action, payload = {}) {
  const res = await apiClient.post(`/api/ai-apps/${slug}/run`, {
    action,
    ...payload,
  });
  return res.data?.result ?? res.data;
}
