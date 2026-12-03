import apiClient from '../../api/client';

export async function callStoryTree(slug, action, params = {}) {
  const res = await apiClient.post(`/api/ai-apps/${slug}/run`, {
    action,
    ...params,
  });
  return res.data.result;
}
