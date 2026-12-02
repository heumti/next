import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import apiClient from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('access_token'));
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('access_token')));

  const refreshMe = useCallback(async () => {
    const savedToken = localStorage.getItem('access_token');
    if (!savedToken) {
      setUser(null);
      setToken(null);
      setLoading(false);
      return null;
    }
    try {
      const res = await apiClient.get('/api/auth/me');
      setUser(res.data);
      setToken(savedToken);
      return res.data;
    } catch {
      localStorage.removeItem('access_token');
      setUser(null);
      setToken(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      refreshMe();
    } else {
      setLoading(false);
    }
  }, [token, refreshMe]);

  const login = async (username, password) => {
    const res = await apiClient.post('/api/auth/login', { username, password });
    const { access_token, user: loggedInUser } = res.data;
    localStorage.setItem('access_token', access_token);
    setToken(access_token);
    setUser(loggedInUser);
    return loggedInUser;
  };

  const register = async ({ username, name, email, password }) => {
    const res = await apiClient.post('/api/auth/register', {
      username,
      name,
      email,
      password,
    });
    return res.data;
  };

  const logout = () => {
    localStorage.removeItem('access_token');
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, token, loading, login, register, logout, refreshMe }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
