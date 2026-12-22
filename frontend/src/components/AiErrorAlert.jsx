import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function AiErrorAlert() {
  const [alertInfo, setAlertInfo] = useState(null);

  useEffect(() => {
    const onAiError = (event) => {
      const detail = event?.detail || {};
      const reason = String(detail.reason || '알 수 없는 AI 모델 호출 오류가 발생했습니다.').trim();
      setAlertInfo({
        slug: detail.slug || '',
        status: detail.status || null,
        reason,
        timestamp: Date.now(),
      });
    };
    window.addEventListener('ai-model-error', onAiError);
    return () => window.removeEventListener('ai-model-error', onAiError);
  }, []);

  if (!alertInfo) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      data-testid="ai-error-alert"
      className="fixed top-4 right-4 z-[9999] w-[calc(100vw-2rem)] max-w-md rounded-2xl border border-rose-300 bg-rose-50 shadow-2xl overflow-hidden"
    >
      <div className="flex items-start gap-3 p-4">
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-extrabold text-rose-950">AI 모델 호출 실패</h3>
            {alertInfo.slug && (
              <span className="rounded-md bg-rose-100 border border-rose-200 px-1.5 py-0.5 font-mono text-[11px] font-bold text-rose-800">
                {alertInfo.slug}
              </span>
            )}
            {alertInfo.status && (
              <span className="rounded-md bg-white border border-rose-200 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-rose-700">
                HTTP {alertInfo.status}
              </span>
            )}
          </div>
          <p
            data-testid="ai-error-alert-reason"
            className="text-xs leading-relaxed text-rose-900 break-words whitespace-pre-wrap"
          >
            {alertInfo.reason}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAlertInfo(null)}
          aria-label="오류 알림 닫기"
          data-testid="ai-error-alert-close"
          className="rounded-lg p-1 text-rose-600 hover:bg-rose-100 hover:text-rose-900 shrink-0"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
