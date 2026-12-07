import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Send,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import apiClient from '../api/client';

function getVisitBadge(loginStatus, daysSince) {
  if (loginStatus === 'first_login') {
    return {
      label: '첫 방문 환영',
      className: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    };
  }
  if (loginStatus === 'long_absence' && daysSince != null) {
    return {
      label: `${daysSince}일 만의 재방문`,
      className: 'bg-amber-50 border-amber-200 text-amber-800',
    };
  }
  return {
    label: '오늘의 비서 브리핑',
    className: 'bg-indigo-50 border-indigo-200 text-indigo-700',
  };
}

export default function AssistantChatbot() {
  const [isOpen, setIsOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [meta, setMeta] = useState({
    login_status: 'returning',
    days_since_last_login: null,
    quick_replies: [],
    provider: 'openai',
    model: '',
  });
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const endRef = useRef(null);

  const loadGreeting = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiClient.get('/api/assistant/greeting');
      const data = res.data;
      setMeta({
        login_status: data.login_status || 'returning',
        days_since_last_login: data.days_since_last_login ?? null,
        quick_replies: data.quick_replies || [],
        provider: data.provider || 'openai',
        model: data.model || '',
      });
      setMessages([
        {
          id: 'greeting',
          role: 'assistant',
          content: data.greeting,
          isGreeting: true,
        },
      ]);
    } catch {
      setMessages([
        {
          id: 'greeting-fallback',
          role: 'assistant',
          content:
            '안녕하세요! 오늘의 날씨와 주요 뉴스를 확인해 보세요.\n무엇을 도와 드릴까요?',
          isGreeting: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGreeting();
  }, [loadGreeting]);

  useEffect(() => {
    if (messages.length > 1) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length]);

  const sendMessage = async (text) => {
    const trimmed = (text || '').trim();
    if (!trimmed || sending) return;

    const historyPayload = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);
    setErrorMsg('');

    try {
      const res = await apiClient.post('/api/assistant/chat', {
        message: trimmed,
        history: historyPayload,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: res.data.reply,
        },
      ]);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail ||
          'AI 비서 응답 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage(input);
  };

  const visitBadge = getVisitBadge(meta.login_status, meta.days_since_last_login);

  return (
    <section
      data-testid="assistant-chatbot"
      aria-labelledby="assistant-chatbot-heading"
      className="mb-6 rounded-2xl bg-white border border-indigo-200/80 shadow-sm overflow-hidden"
    >
      {/* 헤더 바 */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-gradient-to-r from-indigo-50/80 via-white to-violet-50/70 border-b border-indigo-100">
        <div className="flex flex-wrap items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-indigo-600 text-white inline-flex items-center justify-center shrink-0 shadow-xs">
            <Bot className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="assistant-chatbot-heading"
                className="text-base sm:text-lg font-bold text-slate-900"
              >
                AI 비서 챗봇
              </h2>
              {!loading && (
                <span
                  data-testid="assistant-login-status-badge"
                  data-login-status={meta.login_status}
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${visitBadge.className}`}
                >
                  {visitBadge.label}
                </span>
              )}
              {meta.model && (
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-mono text-slate-600">
                  <Sparkles className="w-3 h-3 text-indigo-500" aria-hidden="true" />
                  <span>
                    {meta.provider.toUpperCase()} · {meta.model}
                  </span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              오늘의 날씨·뉴스 브리핑과 포털 이용을 도와드립니다.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          data-testid="assistant-toggle-btn"
          aria-expanded={isOpen}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <span>{isOpen ? '접기' : '비서 열기'}</span>
          {isOpen ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {isOpen && (
        <div className="p-5 sm:p-6 space-y-4">
          {/* 대화 영역 (약 2배 확대) */}
          <div
            data-testid="assistant-chat-messages"
            className="space-y-4 min-h-[340px] sm:min-h-[400px] max-h-[540px] overflow-y-auto rounded-xl bg-slate-50/60 border border-slate-100 p-4 pr-3"
          >
            {loading ? (
              <div className="rounded-xl bg-white border border-slate-200 px-4 py-3.5 text-sm text-slate-500">
                AI 비서가 오늘의 날씨와 주요 뉴스를 정리하고 있습니다...
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${
                    msg.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <span className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 inline-flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" aria-hidden="true" />
                    </span>
                  )}

                  <div
                    data-testid={
                      msg.isGreeting
                        ? 'assistant-greeting-message'
                        : `assistant-msg-${idx}`
                    }
                    className={`rounded-2xl px-4 py-3 text-sm sm:text-[15px] leading-relaxed whitespace-pre-line max-w-[85%] ${
                      msg.role === 'user'
                        ? 'bg-indigo-600 text-white rounded-tr-sm shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-800 rounded-tl-sm shadow-xs'
                    }`}
                  >
                    {msg.content}
                  </div>

                  {msg.role === 'user' && (
                    <span className="w-9 h-9 rounded-full bg-slate-200 text-slate-700 inline-flex items-center justify-center shrink-0 mt-0.5">
                      <UserIcon className="w-4 h-4" aria-hidden="true" />
                    </span>
                  )}
                </div>
              ))
            )}
            {sending && (
              <div className="flex items-center gap-2 text-sm text-slate-400 pl-12">
                <span>AI 비서가 답변을 작성 중입니다...</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
            >
              {errorMsg}
            </div>
          )}

          {/* 빠른 질문 칩 */}
          {!loading && meta.quick_replies.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {meta.quick_replies.map((q, idx) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending}
                  onClick={() => sendMessage(q)}
                  data-testid={`assistant-quick-reply-${idx}`}
                  className="rounded-full border border-indigo-200 bg-indigo-50/70 px-3.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* 채팅 입력창 */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading || sending}
              placeholder="AI 비서에게 질문하거나 도움을 요청하세요 (예: 오늘 날씨에 어울리는 옷차림 알려줘)"
              aria-label="AI 비서에게 메시지 입력"
              data-testid="assistant-chat-input"
              className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
            <button
              type="submit"
              disabled={loading || sending || !input.trim()}
              data-testid="assistant-chat-send-btn"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors shrink-0"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>전송</span>
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
