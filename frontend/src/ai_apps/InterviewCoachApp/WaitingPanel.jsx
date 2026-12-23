import { useEffect, useState } from 'react';

// 채점을 기다리는 화면 (설계서 §22-4). 실제 모델로 1~2분 걸려, 멈춘 것처럼 보이지 않게 지난 시간을 보여 주고
// 그동안 용어 하나씩 복습하게 합니다. 용어는 서버가 '이번 연습 밖 문항'에서만 골라 보내므로 정답을 흘리지 않습니다.
const SLOW_AFTER_SEC = 90; // 이보다 오래 걸리면 '조금 더 걸리고 있어요'로 바꿈

export function StudyTermCard({ terms, testid, onRead }) {
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  if (!terms?.length) return null;
  const term = terms[at % terms.length];

  const toggle = () => {
    setOpen(!open);
    if (!open) onRead?.();
  };
  const nextTerm = () => {
    setAt(at + 1);
    setOpen(false);
  };

  return (
    <div data-testid={testid} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
      <p className="text-xs text-slate-400">기다리는 동안 용어 하나 · {term.topic ? `${term.topic} 질문에 나오는 말` : '이번 지적에 나온 말'}</p>
      <button
        type="button"
        data-testid={`${testid}-word`}
        onClick={toggle}
        aria-expanded={open}
        className="mt-1 font-semibold text-slate-900 underline decoration-dotted underline-offset-4"
      >
        {term.word}
      </button>
      {open && (
        <p data-testid={`${testid}-short`} className="mt-1 text-slate-600">
          {term.short}
        </p>
      )}
      {terms.length > 1 && (
        <button
          type="button"
          data-testid={`${testid}-next`}
          onClick={nextTerm}
          className="mt-2 block text-xs text-slate-500 hover:text-slate-700"
        >
          다른 용어 보기 ({(at % terms.length) + 1}/{terms.length})
        </button>
      )}
    </div>
  );
}

// recovering: 연결이 끊겨 저장된 결과를 다시 확인하는 중 ({ attempt, max })
// onShowResult: 용어를 읽는 사이 결과가 도착했으면 '보기' 버튼으로 보여 줌
export default function WaitingPanel({ studyTerms, recovering, onStop, onRead, onShowResult }) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div data-testid="interview-coach-waiting" className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
      {onShowResult ? (
        <button
          type="button"
          data-testid="interview-coach-show-result"
          onClick={onShowResult}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white"
        >
          결과가 나왔어요 · 보기
        </button>
      ) : recovering ? (
        <div className="space-y-2 text-sm text-sky-900">
          <p data-testid="interview-coach-recovering">
            연결이 끊겼어요. 서버에 저장된 결과를 확인하고 있어요 ({recovering.attempt}/{recovering.max})
          </p>
          <p className="text-xs text-sky-700">채점이 서버에서 아직 진행 중일 수 있어 잠시 간격을 두고 다시 확인합니다.</p>
          <button
            type="button"
            data-testid="interview-coach-recover-stop"
            onClick={onStop}
            className="rounded-lg border border-sky-300 bg-white px-3 py-1 text-xs text-sky-800 hover:bg-sky-100"
          >
            확인 그만하고 다시 제출하기
          </button>
        </div>
      ) : (
        <p data-testid="interview-coach-waiting-time" className="text-sm text-sky-900">
          {seconds < SLOW_AFTER_SEC ? '채점 중이에요 · 보통 1~2분 걸려요' : '조금 더 걸리고 있어요 · 창을 닫지 말고 기다려 주세요'}
          <span className="ml-2 text-xs text-sky-700">{seconds}초</span>
        </p>
      )}
      <StudyTermCard terms={studyTerms} testid="interview-coach-study-term" onRead={onRead} />
    </div>
  );
}
