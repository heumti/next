import { useEffect, useState } from 'react';
import { GAME_INFO } from './gameInfo';

// 본 게임 직전 준비 화면과, 게임 중 나가기 확인 줄 (설계서 §20-1, §20-3).

const COUNT = 3;

// 게임 부품은 이 화면이 끝난 뒤에 그려집니다. 그래서 준비 시간이 반응 시간에 섞이지 않고, 미리 누른 키도 답이 되지 않습니다.
export function ReadyCount({ gameKey, level, stepMs, onDone }) {
  const [left, setLeft] = useState(COUNT);
  useEffect(() => {
    const t = setTimeout(() => (left > 1 ? setLeft(left - 1) : onDone()), stepMs);
    return () => clearTimeout(t);
  }, [left, stepMs, onDone]);
  return (
    <div data-testid="brain-check-ready" className="flex flex-col items-center gap-4 py-14 text-center">
      <p className="text-sm font-semibold text-indigo-600">{GAME_INFO[gameKey].title}</p>
      <p className="text-7xl font-extrabold tabular-nums text-slate-900" aria-live="assertive">
        {left}
      </p>
      <p className="text-sm text-slate-600">{GAME_INFO[gameKey].hint(level)}</p>
    </div>
  );
}

// 브라우저 확인 창(window.confirm)을 쓰지 않는 이유: 창이 떠 있는 동안 화면 타이머가 멈췄다가 한꺼번에 실행돼,
// 「취소」하고 돌아오면 도형이 건너뛰거나 시간 초과가 됩니다. 이 줄은 게임을 멈추지 않습니다.
// 화면 위에 고정하는 이유: 게임 안에 끼워 넣으면 버튼 자리가 밀려 엉뚱한 답을 누르게 됩니다.
export function LeaveBar({ inSet, onStay, onLeave }) {
  return (
    <div
      role="alertdialog"
      aria-label="게임 그만두기 확인"
      data-testid="brain-check-leave"
      className="fixed inset-x-3 top-3 z-50 mx-auto flex max-w-xl flex-col gap-3 rounded-2xl bg-slate-900 p-4 text-sm text-white shadow-xl sm:flex-row sm:items-center sm:justify-between"
    >
      <p>
        <b>그만둘까요?</b> 시간은 계속 가요.
        <span className="block text-xs text-slate-300">
          {inSet ? '이 판은 기록되지 않고, 세트는 이 게임부터 이어 할 수 있어요.' : '이 판은 기록되지 않아요.'}
        </span>
      </p>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          data-testid="brain-check-leave-stay"
          onClick={onStay}
          className="flex-1 rounded-lg bg-white px-4 py-2 font-semibold text-slate-900"
        >
          계속하기
        </button>
        <button
          type="button"
          data-testid="brain-check-leave-confirm"
          onClick={onLeave}
          className="flex-1 rounded-lg border border-slate-500 px-4 py-2 font-semibold text-white"
        >
          그만두기
        </button>
      </div>
    </div>
  );
}
