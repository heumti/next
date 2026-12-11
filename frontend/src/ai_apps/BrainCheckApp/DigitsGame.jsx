import { useCallback, useEffect, useRef, useState } from 'react';
import { PracticeFeedback } from './PracticeParts';

// 숫자 순서 기억 진행 화면. 숫자를 하나씩 보여 준 뒤(show) 숫자 패드로 입력받습니다(input).
// 멈추는 규칙(한 자리 수에서 2번 모두 틀리면 그 단계 끝)은 여기서 적용하고, 채점은 서버가 다시 합니다(digits.score).
const expectedOf = (q) => (q.direction === 'forward' ? q.digits : [...q.digits].reverse().join(''));
const DIRECTION_LABEL = { forward: '나온 순서대로', backward: '거꾸로' };
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'ok'];

// 멈춤 규칙을 적용해 다음에 보여 줄 문항 위치를 찾습니다. 없으면 -1(끝).
function nextIndex(items, i, results) {
  const q = items[i];
  const sameLength = items.filter((it) => it.direction === q.direction && it.length === q.length);
  const lastOfLength = sameLength[sameLength.length - 1].index === q.index;
  const allWrong = sameLength.every((it) => results[it.index] === false);
  if (lastOfLength && allWrong) {
    // 이 방향은 끝. 다른 방향(거꾸로)이 남아 있으면 그 첫 문항으로 갑니다.
    return items.findIndex((it, k) => k > i && it.direction !== q.direction);
  }
  return i + 1 < items.length ? i + 1 : -1;
}

// 한 문항(보여 주기 → 입력). 부모가 문항마다 key를 바꿔 새로 만들기 때문에, 이전 문항의 "입력 중" 상태나
// 입력한 숫자가 다음 문항에 한순간이라도 남지 않습니다(남으면 그 사이 누른 키가 사라지는 문제가 있었음).
function Trial({ q, showMs, locked, onSubmit }) {
  const [phase, setPhase] = useState('ready'); // ready → show → input
  const [shown, setShown] = useState(-1);
  const [typed, setTyped] = useState('');
  const inputAt = useRef(0);
  const sent = useRef(false);

  useEffect(() => {
    // 준비(0.8초) → 숫자를 showMs 간격으로 하나씩 → 입력.
    const gap = Math.round(showMs * 0.2); // 같은 숫자 모양이 이어 보이지 않게 잠깐 비웁니다.
    const timers = [setTimeout(() => setPhase('show'), 800)];
    [...q.digits].forEach((_, i) => {
      timers.push(setTimeout(() => setShown(i), 800 + i * showMs));
      timers.push(setTimeout(() => setShown(-1), 800 + i * showMs + showMs - gap));
    });
    timers.push(
      setTimeout(() => {
        inputAt.current = performance.now();
        setPhase('input');
      }, 800 + q.digits.length * showMs)
    );
    return () => timers.forEach(clearTimeout);
  }, [q, showMs]);

  const press = useCallback(
    (key) => {
      if (phase !== 'input' || locked || sent.current) return;
      if (key === 'back') setTyped((t) => t.slice(0, -1));
      else if (key === 'ok') {
        sent.current = true;
        onSubmit(typed, Math.min(120000, Math.round(performance.now() - inputAt.current)));
      } else setTyped((t) => (t.length < 12 ? t + key : t));
    },
    [locked, onSubmit, phase, typed]
  );

  useEffect(() => {
    const onKey = (e) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('back');
      else if (e.key === 'Enter') press('ok');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press]);

  return (
    <>
      <div
        data-testid="brain-check-digits-display"
        data-index={q.index}
        data-phase={phase}
        className="flex h-40 w-full max-w-sm items-center justify-center rounded-3xl bg-slate-900"
      >
        {phase === 'ready' && <span className="text-lg font-semibold text-slate-400">준비…</span>}
        {phase === 'show' && shown >= 0 && (
          <span className="text-7xl font-black tabular-nums text-white">{q.digits[shown]}</span>
        )}
        {phase === 'input' && (
          <span data-testid="brain-check-digits-typed" className="text-4xl font-bold tracking-[0.3em] text-white tabular-nums">
            {typed || <span className="text-slate-500">_</span>}
          </span>
        )}
      </div>

      <div className="grid w-full max-w-sm grid-cols-3 gap-2">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            data-testid={`brain-check-digits-key-${k}`}
            onClick={() => press(k)}
            disabled={phase !== 'input' || locked}
            className={`rounded-2xl py-3 text-lg font-bold transition active:scale-95 disabled:opacity-40 ${
              k === 'ok' ? 'bg-indigo-600 text-white' : 'border-2 border-slate-200 bg-white text-slate-800'
            }`}
          >
            {k === 'back' ? '지우기' : k === 'ok' ? '확인' : k}
          </button>
        ))}
      </div>
    </>
  );
}

export default function DigitsGame({ game, showMs, practice = false, onFinish }) {
  const { items } = game;
  const [index, setIndex] = useState(0);
  const [feedback, setFeedback] = useState(null);
  const answers = useRef([]);
  const results = useRef({});
  const q = items[index];

  const goNext = useCallback(() => {
    setFeedback(null);
    const next = nextIndex(items, index, results.current);
    if (next < 0) {
      const correct = Object.values(results.current).filter(Boolean).length;
      onFinish(answers.current, { correct, total: answers.current.length });
      return;
    }
    setIndex(next);
  }, [index, items, onFinish]);

  const submit = useCallback(
    (typed, rt) => {
      const correct = typed === expectedOf(q);
      results.current = { ...results.current, [q.index]: correct };
      answers.current = [...answers.current, { index: q.index, digits: typed, rt_ms: rt }];
      if (practice) {
        setFeedback({ correct, text: `정답은 ${expectedOf(q)}이에요.` });
        return;
      }
      goNext();
    },
    [goNext, practice, q]
  );

  return (
    <div data-testid="brain-check-digits" className="flex flex-col items-center gap-5 py-2">
      <div className="flex w-full items-center justify-between text-sm text-slate-500">
        <span>
          <b className="text-indigo-600">{q.length}자리</b> · {DIRECTION_LABEL[q.direction]} 입력하세요
        </span>
        <span data-testid="brain-check-progress">
          {q.direction === 'forward' ? '바로 따라 하기' : '거꾸로 따라 하기'}
        </span>
      </div>

      <Trial key={q.index} q={q} showMs={showMs} locked={!!feedback} onSubmit={submit} />

      <div className="w-full">
        <PracticeFeedback feedback={feedback} onNext={goNext} isLast={nextIndex(items, index, results.current) < 0} />
      </div>
    </div>
  );
}
