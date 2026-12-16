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
    if (error.response?.status === 401) {
      const url = error.config?.url || '';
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
    }
    return Promise.reject(error);
  }
);

export default apiClient;
