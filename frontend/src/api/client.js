import axios from 'axios';
import { clearStoredToken, getStoredToken } from '../utils/authStorage';

const rawApiBase = (import.meta.env.VITE_API_BASE_URL || '').trim();
export const API_BASE_URL =
  rawApiBase || (import.meta.env.DEV ? 'http://localhost:8000' : '');

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = String(error.config?.url || '');

    if (status === 401) {
      const isAuthAction =
        url.includes('/api/auth/login') || url.includes('/api/auth/register');
      if (!isAuthAction) {
        clearStoredToken();
        if (
          window.location.pathname !== '/login' &&
          window.location.pathname !== '/register'
        ) {
          window.location.assign('/login');
        }
      }
    } else if (
      !error.config?.suppressAiErrorAlert &&
      (url.includes('/api/ai-apps/') ||
        url.includes('/api/assistant/') ||
        url.includes('/api/plana/') ||
        url.includes('/api/life-doc/'))
    ) {
      const slugMatch = url.match(/\/api\/ai-apps\/([^/?]+)/);
      const slug = slugMatch
        ? slugMatch[1]
        : url.includes('/api/plana/')
          ? 'app-16'
          : url.includes('/api/life-doc/')
            ? 'app-17'
            : url.includes('/api/assistant/')
              ? 'assistant'
              : '';
      const rawDetail = error.response?.data?.detail || error.response?.data?.message;
      const reason =
        typeof rawDetail === 'string' && rawDetail.trim()
          ? rawDetail.trim()
          : error.message || '네트워크 또는 AI 서버 오류가 발생했습니다.';
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('ai-model-error', {
            detail: { url, slug, status: status || null, reason },
          })
        );
      }
    }
    return Promise.reject(error);
  }
);

export default apiClient;
