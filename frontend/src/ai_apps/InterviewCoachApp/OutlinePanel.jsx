import { useState } from 'react';
import CodeView from './CodeView';

// AI가 볼 범위 고르기 (설계서 §17). 큰 파일은 규칙 검사가 전체를 보고, AI는 여기서 고른 범위(200줄·6,000자)만 봅니다.
// 고르는 방법은 두 가지: ① 코드 지도에서 함수 누르기 ② 시작 줄·끝 줄 차례로 누르기.
// 드래그로 고르지 않는 이유: 모바일에서 불편하고, '먼저 짚어 보기'의 줄 누르기와 조작이 겹치기 때문입니다.

export const MAX_RANGE_LINES = 200;
export const MAX_RANGE_CHARS = 6000;

const KIND_LABEL = { function: '함수', class: '클래스', method: '메서드' };

export function rangeChars(lines, [start, end]) {
  return lines.slice(start - 1, end).join('\n').length;
}

export function rangeOk(lines, [start, end]) {
  return (
    start >= 1 && start <= end && end <= lines.length
    && end - start + 1 <= MAX_RANGE_LINES && rangeChars(lines, [start, end]) <= MAX_RANGE_CHARS
  );
}

// 상한에 맞게 끝 줄을 당깁니다 (서버 outline.fit_range와 같은 규칙). 긴 함수를 눌러도 앞부분은 볼 수 있게.
export function fitRange(lines, start, end) {
  let e = Math.min(end, start + MAX_RANGE_LINES - 1, lines.length);
  while (e > start && rangeChars(lines, [start, e]) > MAX_RANGE_CHARS) e -= 1;
  return [start, e];
}

export default function OutlinePanel({ lines, outline, exact, findingTotal, range, onChange, onNext, onBack }) {
  const [mode, setMode] = useState('outline'); // outline: 지도에서 고르기 · lines: 줄로 고르기
  const [anchor, setAnchor] = useState(null); // 줄로 고를 때 먼저 누른 시작 줄

  const pickItem = (item) => onChange(fitRange(lines, item.start, item.end));
  const pickLine = (n) => {
    if (anchor === null) {
      setAnchor(n);
      onChange([n, n]);
    } else {
      onChange([Math.min(anchor, n), Math.max(anchor, n)]);
      setAnchor(null);
    }
  };

  const ok = rangeOk(lines, range);
  const marks = {};
  for (let n = range[0]; n <= range[1]; n += 1) marks[n] = 'range';
  const count = range[1] - range[0] + 1;

  return (
    <div data-testid="interview-coach-review-pick" className="space-y-4">
      <div>
        <p className="font-semibold text-slate-900">AI가 자세히 볼 부분을 골라 주세요</p>
        <p className="text-sm text-slate-500">
          자동 검사는 전체 {lines.length}줄을 이미 봤어요{findingTotal > 0 ? ` (문제 ${findingTotal}곳)` : ''}. AI는 한 번에{' '}
          {MAX_RANGE_LINES}줄·{MAX_RANGE_CHARS.toLocaleString()}자까지 볼 수 있어요. 자동 검사 문제가 가장 많은 곳을 미리 골라
          두었어요.
        </p>
      </div>

      <div className="flex gap-2 text-sm">
        {[
          ['outline', '코드 지도에서 고르기'],
          ['lines', '줄로 직접 고르기'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            data-testid={`interview-coach-review-pick-${key}`}
            aria-pressed={mode === key}
            onClick={() => {
              setMode(key);
              setAnchor(null);
            }}
            className={`rounded-lg border px-3 py-1.5 ${
              mode === key ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-slate-300 text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'outline' && (
        <div data-testid="interview-coach-review-outline" className="space-y-2">
          {!exact && (
            <p data-testid="interview-coach-review-outline-approx" className="text-xs text-slate-400">
              JavaScript는 함수 경계를 대략적으로 구분해요. 맞지 않으면 줄로 직접 골라 주세요.
            </p>
          )}
          {outline.length === 0 ? (
            <p className="text-sm text-slate-500">함수나 클래스를 찾지 못했어요. 줄로 직접 골라 주세요.</p>
          ) : (
            <ul className="max-h-96 space-y-1 overflow-auto">
              {outline.map((item) => {
                const fitted = fitRange(lines, item.start, item.end);
                const picked = range[0] === fitted[0] && range[1] === fitted[1];
                return (
                  <li key={`${item.name}-${item.start}`}>
                    <button
                      type="button"
                      data-testid={`interview-coach-review-outline-${item.name}`}
                      aria-pressed={picked}
                      onClick={() => pickItem(item)}
                      className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${
                        picked ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 hover:bg-slate-50'
                      } ${item.kind === 'method' ? 'ml-4 w-[calc(100%-1rem)]' : ''}`}
                    >
                      <span className="font-mono text-slate-900">{item.name}</span>
                      <span className="ml-2 text-xs text-slate-500">
                        {KIND_LABEL[item.kind]} · {item.start}~{item.end}줄 ({item.length}줄)
                      </span>
                      {item.finding_count > 0 && (
                        <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-xs text-rose-700">
                          자동 검사 {item.finding_count}곳
                        </span>
                      )}
                      {/* 참고 표시: 확정 지적이 아니라 '살펴볼 만한 곳'이라는 뜻이라 회색으로 둡니다 */}
                      {item.notes.map((note) => (
                        <span key={note} className="mt-1 block text-xs text-slate-500">참고 · {note}</span>
                      ))}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {mode === 'lines' && (
        <div className="space-y-2">
          <p data-testid="interview-coach-review-pick-help" className="text-xs text-slate-500">
            {anchor === null ? '시작 줄 번호를 누르세요.' : `${anchor}줄부터 시작해요. 끝 줄 번호를 누르세요.`}
          </p>
          <CodeView lines={lines} marks={marks} selectable selected={anchor ? [anchor] : []} onPick={pickLine}
            pickTitle="범위의 시작·끝 줄로 고르기" />
        </div>
      )}

      <p
        data-testid="interview-coach-review-range"
        className={`text-sm ${ok ? 'text-slate-700' : 'text-rose-600'}`}
      >
        고른 범위: {range[0]}~{range[1]}줄 ({count}줄 · {rangeChars(lines, range).toLocaleString()}자)
        {!ok && ` · ${MAX_RANGE_LINES}줄·${MAX_RANGE_CHARS.toLocaleString()}자 안으로 줄여 주세요`}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="interview-coach-review-range-next"
          disabled={!ok || anchor !== null}
          onClick={onNext}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          다음: 먼저 짚어 보기
        </button>
        <button type="button" onClick={onBack} className="text-sm text-slate-500 hover:underline">
          코드 고치기
        </button>
      </div>
    </div>
  );
}
