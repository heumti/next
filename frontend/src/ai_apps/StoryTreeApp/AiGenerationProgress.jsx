import { useEffect, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';

const DEFAULT_STEPS = [
  '1단계 · 시공간·배경 확장',
  '2단계 · 인물·감정·대사 심화',
  '3단계 · 전개·여운 완성',
  '영문 번역 및 삽화 생성',
];

export default function AiGenerationProgress({
  title = 'AI 생성 요청이 진행 중입니다...',
  description = '선택하신 AI 모델로 스토리를 자동 확장하고 영문 번역 후 맞춤 삽화를 그리고 있습니다. 잠시만 기다려 주세요.',
  steps = DEFAULT_STEPS,
}) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    setElapsedSec(0);
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [title]);

  const activeIdx = Math.min(steps.length - 1, Math.floor(elapsedSec / 3));

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="ai-generation-progress"
      className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-violet-50 p-5 shadow-sm space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-indigo-600 text-white inline-flex items-center justify-center shrink-0 shadow-xs">
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
          </span>
          <div>
            <div className="text-sm font-bold text-indigo-950 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              <span>{title}</span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">{description}</p>
          </div>
        </div>
        <span
          data-testid="ai-generation-elapsed"
          className="rounded-full bg-indigo-100 border border-indigo-200 px-3 py-1 text-xs font-semibold text-indigo-800 tabular-nums"
        >
          진행 중 · {elapsedSec}초
        </span>
      </div>

      {/* 애니메이션 진행 바 */}
      <div className="h-2 w-full rounded-full bg-indigo-100 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-sky-500 transition-all duration-700 animate-pulse"
          style={{
            width: `${Math.min(92, 22 + activeIdx * 23 + (elapsedSec % 3) * 5)}%`,
          }}
        />
      </div>

      {/* 단계 상태 배지 */}
      {steps.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {steps.map((stepLabel, idx) => {
            const isCurrent = idx === activeIdx;
            const isDone = idx < activeIdx;
            return (
              <span
                key={stepLabel}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                  isCurrent
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : isDone
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-white text-slate-500 border-slate-200'
                }`}
              >
                {isCurrent && (
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                )}
                <span>{stepLabel}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
