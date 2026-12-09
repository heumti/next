import { useEffect, useState } from 'react';
import WorkStyleResult from './WorkStyleResult';

// 진행 단계: intro(안내 문구) → quiz(40문항) → result
// 답은 이 화면의 상태에만 있고 서버에 저장하지 않습니다. 제출할 때 한 번에 보내 채점만 받습니다.
const SIZES = { 2: 'h-9 w-9', 1: 'h-7 w-7', 0: 'h-6 w-6', '-1': 'h-7 w-7', '-2': 'h-9 w-9' };

export default function WorkStyleTab({ run, active }) {
  const [test, setTest] = useState(null);
  const [stage, setStage] = useState('intro');
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // 탭을 처음 열 때 한 번만 문항을 받아 옵니다 (다른 탭만 쓰는 사람에게 불필요한 요청을 보내지 않도록).
  useEffect(() => {
    if (!active || test) return;
    let cancelled = false;
    run({ mode: 'test_list' }).then((res) => {
      if (cancelled) return;
      if (res.error) setError(res.error);
      else if (res.result) setTest(res.result.tests[0]);
    });
    return () => {
      cancelled = true;
    };
  }, [active, test, run]);

  if (!test) {
    return <p className="text-sm text-slate-400">{error || '문항을 불러오는 중...'}</p>;
  }

  const total = test.questions.length;
  const answeredAll = answers.length === total && answers.every((a) => a !== null && a !== undefined);

  const start = () => {
    setAnswers(Array(total).fill(null));
    setIndex(0);
    setResult(null);
    setStage('quiz');
  };

  const choose = (value) => {
    const next = [...answers];
    next[index] = value;
    setAnswers(next);
    // 고르면 바로 다음 문항으로. 마지막 문항에서는 머물러 '결과 보기'를 누르게 합니다.
    if (index < total - 1) setIndex(index + 1);
  };

  const submit = async () => {
    setLoading(true);
    setError('');
    const res = await run({ mode: 'test_submit', test_id: test.id, answers });
    setLoading(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.result) {
      setResult(res.result);
      setStage('result');
    }
  };

  if (stage === 'intro') {
    return (
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{test.title}</h2>
        <p className="text-sm text-slate-500 mt-1">
          {test.description} · {total}문항, 약 7~9분
        </p>
        <div
          data-testid="daily-pause-test-notice"
          className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900"
        >
          {test.notice}
        </div>
        <button
          type="button"
          data-testid="daily-pause-test-start"
          onClick={start}
          className="mt-4 rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium"
        >
          안내를 확인했어요, 시작하기
        </button>
      </div>
    );
  }

  if (stage === 'result' && result) {
    return <WorkStyleResult result={result} onRetry={start} />;
  }

  const q = test.questions[index];
  const current = answers[index];
  return (
    <div>
      <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
        <span data-testid="daily-pause-test-progress">
          {index + 1} / {total}
        </span>
        <span>{answers.filter((a) => a !== null).length}개 답함</span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div className="h-full bg-violet-400 transition-all" style={{ width: `${((index + 1) / total) * 100}%` }} />
      </div>

      <p data-testid="daily-pause-test-question" className="mt-6 text-center text-base font-medium text-slate-900">
        {q.text}
      </p>

      <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <p className="text-sm text-slate-700 text-right">{q.a}</p>
        <div className="flex items-center gap-2" role="radiogroup" aria-label="얼마나 가까운지 고르기">
          {test.scale.map((s) => (
            <button
              key={s.value}
              type="button"
              role="radio"
              aria-checked={current === s.value}
              aria-label={s.label}
              title={s.label}
              data-testid={`daily-pause-test-option-${s.value}`}
              onClick={() => choose(s.value)}
              className={`${SIZES[s.value]} rounded-full border-2 transition ${
                current === s.value
                  ? 'border-violet-600 bg-violet-500'
                  : 'border-slate-300 bg-white hover:border-violet-400'
              }`}
            />
          ))}
        </div>
        <p className="text-sm text-slate-700">{q.b}</p>
      </div>
      <div className="mt-1 grid grid-cols-[1fr_auto_1fr] text-[11px] text-slate-400">
        <span className="text-right">A에 가까워요</span>
        <span className="px-6">중간</span>
        <span>B에 가까워요</span>
      </div>

      <div className="mt-6 flex items-center justify-between">
        <button
          type="button"
          data-testid="daily-pause-test-prev"
          onClick={() => setIndex(Math.max(0, index - 1))}
          disabled={index === 0}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
        >
          이전
        </button>
        {index === total - 1 || answeredAll ? (
          <button
            type="button"
            data-testid="daily-pause-test-submit"
            onClick={submit}
            disabled={!answeredAll || loading}
            className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            {loading ? '정리하는 중...' : '결과 보기'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIndex(Math.min(total - 1, index + 1))}
            disabled={current === null || current === undefined}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            다음
          </button>
        )}
      </div>
      {index === total - 1 && !answeredAll && (
        <p className="mt-2 text-right text-xs text-slate-400">답하지 않은 문항이 있어요. '이전'으로 돌아가 확인해 주세요.</p>
      )}
      {error && (
        <p data-testid="daily-pause-error" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
