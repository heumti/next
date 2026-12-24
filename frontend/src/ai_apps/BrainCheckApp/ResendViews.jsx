import { useState } from 'react';
import { GAME_INFO } from './gameInfo';
import { clearPending, loadPending } from './pendingSubmit';

// 답을 보내지 못했을 때의 화면들 (설계서 §18-2).

// 게임을 끝낸 직후 연결이 끊긴 경우. saved: 브라우저에 보관했는지(자동 단계 중간 구간은 보관하지 않음).
export function SubmitFailed({ saved, onRetry, onHome }) {
  return (
    <div data-testid="brain-check-submit-failed" className="space-y-5 py-8 text-center">
      <h2 className="text-xl font-bold text-slate-900">답을 보내지 못했어요</h2>
      <p className="text-sm text-slate-600">
        인터넷 연결을 확인하고 다시 보내 주세요.
        <br />
        {saved
          ? '답은 이 브라우저에 보관했어요. 창을 닫아도 24시간 안에 이 서비스 첫 화면에서 보낼 수 있어요.'
          : '이 화면을 벗어나면 이번 판은 사라져요.'}
      </p>
      <div className="flex justify-center gap-3">
        <button
          type="button"
          data-testid="brain-check-resend"
          onClick={onRetry}
          className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white"
        >
          다시 보내기
        </button>
        <button
          type="button"
          onClick={onHome}
          className="rounded-xl border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-700"
        >
          {saved ? '나중에 보내기' : '그만두기'}
        </button>
      </div>
    </div>
  );
}

// 홈 맨 위 안내. 보관한 답이 없으면 아무것도 그리지 않습니다.
export function PendingNotice({ onSend }) {
  const [pending, setPending] = useState(loadPending);
  if (!pending) return null;
  const discard = () => {
    if (!window.confirm('보내지 못한 답을 지울까요? 이 판은 기록에 남지 않아요.')) return;
    clearPending();
    setPending(null);
  };
  return (
    <section
      data-testid="brain-check-pending"
      className="mb-6 flex flex-col gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"
    >
      <p>
        보내지 못한 판이 있어요 · <b>{GAME_INFO[pending.game]?.title}</b>
      </p>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          data-testid="brain-check-pending-send"
          onClick={() => onSend(pending)}
          className="rounded-lg bg-amber-900 px-4 py-1.5 text-xs font-semibold text-white"
        >
          보내기
        </button>
        <button
          type="button"
          data-testid="brain-check-pending-discard"
          onClick={discard}
          className="rounded-lg border border-amber-300 bg-white px-4 py-1.5 text-xs font-semibold text-amber-900"
        >
          지우기
        </button>
      </div>
    </section>
  );
}
