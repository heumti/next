import apiClient from '../../api/client';
import { getSavedWeatherCity } from '../../components/LocationSettingsModal';

export async function callSmartScheduler(slug, action, payload = {}) {
  const defaultRegion =
    payload.default_region !== undefined ? payload.default_region : getSavedWeatherCity();
  const res = await apiClient.post(`/api/ai-apps/${slug}/run`, {
    action,
    ...payload,
    ...(defaultRegion ? { default_region: defaultRegion } : {}),
  });
  return res.data?.result;
}
