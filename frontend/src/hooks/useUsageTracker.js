import { useCallback, useEffect, useRef, useState } from 'react';
import apiClient, { API_BASE_URL } from '../api/client';
import { getStoredToken } from '../utils/authStorage';

const HEARTBEAT_INTERVAL_MS = Number(
  import.meta.env.VITE_HEARTBEAT_INTERVAL_MS || 15000
);

export function formatTimer(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = String(Math.floor(s / 60)).padStart(2, '0');
  const secs = String(s % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function useUsageTracker({ slug, initialSessionId }) {
  const [sessionId, setSessionId] = useState(() => {
    const parsed = Number(initialSessionId);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  });
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const sessionIdRef = useRef(sessionId);
  const startedSlugRef = useRef(null);
  const endedRef = useRef(false);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  useEffect(() => {
    endedRef.current = false;
    const parsed = Number(initialSessionId);
    if (Number.isFinite(parsed) && parsed > 0) {
      setSessionId(parsed);
      sessionIdRef.current = parsed;
      return;
    }

    if (!slug || startedSlugRef.current === slug) return;
    startedSlugRef.current = slug;

    let cancelled = false;
    apiClient
      .post('/api/usage/start', { slug })
      .then((res) => {
        if (!cancelled && res.data?.session_id) {
          setSessionId(res.data.session_id);
          sessionIdRef.current = res.data.session_id;
        }
      })
      .catch(() => {
        // Session start errors should not break workspace rendering
      });

    return () => {
      cancelled = true;
    };
  }, [slug, initialSessionId]);

  // 1-second local elapsed timer
  useEffect(() => {
    setElapsedSeconds(0);
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [slug]);

  // Periodic heartbeat
  useEffect(() => {
    if (!sessionId) return undefined;
    const interval = setInterval(() => {
      if (endedRef.current) return;
      apiClient.post('/api/usage/heartbeat', { session_id: sessionId }).catch(() => {});
    }, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [sessionId]);

  const sendKeepaliveEnd = useCallback(() => {
    const sid = sessionIdRef.current;
    if (!sid || endedRef.current) return;
    endedRef.current = true;
    const token = getStoredToken() || localStorage.getItem('access_token');
    if (!token) return;

    fetch(`${API_BASE_URL}/api/usage/end`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ session_id: sid }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  const endSession = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (!sid || endedRef.current) return;
    endedRef.current = true;
    try {
      await apiClient.post('/api/usage/end', { session_id: sid });
    } catch {
      // Best-effort flush
    }
  }, []);

  useEffect(() => {
    const mountTime = Date.now();
    const onUnloadOrHide = () => {
      sendKeepaliveEnd();
    };
    window.addEventListener('pagehide', onUnloadOrHide);
    window.addEventListener('beforeunload', onUnloadOrHide);
    window.addEventListener('popstate', onUnloadOrHide);

    return () => {
      window.removeEventListener('pagehide', onUnloadOrHide);
      window.removeEventListener('beforeunload', onUnloadOrHide);
      window.removeEventListener('popstate', onUnloadOrHide);
      // Skip React StrictMode's immediate dev-mode mount->unmount->remount cleanup
      if (Date.now() - mountTime >= 250) {
        sendKeepaliveEnd();
      }
    };
  }, [sendKeepaliveEnd]);

  return {
    sessionId,
    elapsedSeconds,
    endSession,
  };
}
