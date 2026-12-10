const SESSION_KEY_PREFIX = 'assistant_chat_session_';
const SERVICE_VISITED_KEY = 'assistant_chat_session_service_visited';

export const DEFAULT_MAX_MESSAGES = 30;
export const DEFAULT_MAX_BYTES = 16384;

export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function markServiceVisitedForSession(token) {
  if (!token) return;
  try {
    sessionStorage.setItem(SERVICE_VISITED_KEY, token);
  } catch {
    // ignore
  }
}

export function hasVisitedServiceInSession(token) {
  if (!token) return false;
  try {
    return sessionStorage.getItem(SERVICE_VISITED_KEY) === token;
  } catch {
    return false;
  }
}

export function getUtf8ByteLength(text) {
  const str = String(text || '');
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return str.length * 2;
}

export function getEffectiveChatLimits(overrides = {}) {
  const winLimits =
    typeof window !== 'undefined' && window.__ASSISTANT_CHAT_LIMITS__
      ? window.__ASSISTANT_CHAT_LIMITS__
      : {};
  const baseMaxMessages =
    Number(overrides.maxMessages ?? DEFAULT_MAX_MESSAGES) ||
    DEFAULT_MAX_MESSAGES;
  const maxMessages = Math.max(
    1,
    winLimits.maxMessages != null
      ? Number(winLimits.maxMessages)
      : baseMaxMessages
  );
  const baseMaxBytes =
    Number(overrides.maxBytes ?? DEFAULT_MAX_BYTES) || DEFAULT_MAX_BYTES;
  const maxBytes = Math.max(
    256,
    winLimits.maxBytes != null ? Number(winLimits.maxBytes) : baseMaxBytes
  );
  return { maxMessages, maxBytes };
}

export function trimMessagesToLimit(messages, overrides = {}) {
  const { maxMessages, maxBytes } = getEffectiveChatLimits(overrides);
  const items = Array.isArray(messages) ? [...messages] : [];
  const sizes = items.map((m) => getUtf8ByteLength(m?.content || ''));
  let totalBytes = sizes.reduce((acc, s) => acc + s, 0);
  let removedCount = 0;

  while (
    (items.length > maxMessages || totalBytes > maxBytes) &&
    items.length > 1
  ) {
    items.shift();
    const removedSize = sizes.shift() || 0;
    totalBytes -= removedSize;
    removedCount += 1;
  }

  return {
    messages: items,
    removedCount,
    totalBytes,
    maxMessages,
    maxBytes,
  };
}

function getSessionStorageKey(userId) {
  return `${SESSION_KEY_PREFIX}${userId}`;
}

export function loadAssistantChatSession(userId, token) {
  if (!userId || !token) return null;
  try {
    const storageKey = getSessionStorageKey(userId);
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.token !== token || !Array.isArray(parsed.messages)) {
      return null;
    }
    const todayKey = getLocalDateKey();
    if (!parsed.dateKey || parsed.dateKey !== todayKey) {
      sessionStorage.removeItem(storageKey);
      return null;
    }
    const trimmed = trimMessagesToLimit(parsed.messages, {
      maxMessages: parsed.limits?.maxMessages,
      maxBytes: parsed.limits?.maxBytes,
    });
    return {
      token: parsed.token,
      dateKey: parsed.dateKey,
      messages: trimmed.messages,
      meta: parsed.meta || null,
      totalBytes: trimmed.totalBytes,
      maxMessages: trimmed.maxMessages,
      maxBytes: trimmed.maxBytes,
    };
  } catch {
    return null;
  }
}

export function saveAssistantChatSession(
  userId,
  token,
  { messages, meta },
  limits = {}
) {
  const trimmed = trimMessagesToLimit(messages, limits);
  if (!userId || !token) return trimmed;
  const dateKey = getLocalDateKey();
  try {
    const payload = {
      token,
      dateKey,
      messages: trimmed.messages,
      meta,
      limits: {
        maxMessages: trimmed.maxMessages,
        maxBytes: trimmed.maxBytes,
      },
      savedAt: Date.now(),
    };
    sessionStorage.setItem(
      getSessionStorageKey(userId),
      JSON.stringify(payload)
    );
  } catch {
    // If sessionStorage quota is tight, drop half of older messages and retry once
    try {
      const half = trimmed.messages.slice(
        Math.floor(trimmed.messages.length / 2)
      );
      sessionStorage.setItem(
        getSessionStorageKey(userId),
        JSON.stringify({
          token,
          dateKey,
          messages: half,
          meta,
          limits: {
            maxMessages: trimmed.maxMessages,
            maxBytes: trimmed.maxBytes,
          },
          savedAt: Date.now(),
        })
      );
    } catch {
      // ignore
    }
  }
  return trimmed;
}

export function clearAssistantChatSessions() {
  try {
    const keysToRemove = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(SESSION_KEY_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // ignore
  }
}
