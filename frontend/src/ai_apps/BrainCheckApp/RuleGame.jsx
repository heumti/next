import { useCallback, useEffect, useRef, useState } from 'react';
import { Tile } from './Shapes';

// 규칙 찾기 진행 화면. 정답 번호는 서버에만 있으므로, 여기서는 고른 보기와 걸린 시간만 모읍니다.
export default function RuleGame({ game, onFinish }) {
  const { items, config } = game;
  const limit = config.time_limit_ms;
  const [index, setIndex] = useState(0);
  const [left, setLeft] = useState(limit);
  const answers = useRef([]);
  const shownAt = useRef(performance.now());

  const choose = useCallback(
    (choice) => {
      // 빠른 두 번 클릭이나 시간 초과와 클릭이 겹쳐도 한 문항에는 답을 하나만 남깁니다(서버가 중복을 거절하므로).
      if (answers.current.some((a) => a.index === items[index].index)) return;
      const rt = Math.min(60000, Math.round(performance.now() - shownAt.current));
      answers.current = [...answers.current, { index: items[index].index, choice, rt_ms: rt }];
      if (index + 1 >= items.length) {
        onFinish(answers.current);
        return;
      }
      setIndex(index + 1);
    },
    [index, items, onFinish]
  );

  useEffect(() => {
    // 문항이 바뀔 때마다 시계를 새로 겁니다. 시간이 다 되면 -1(시간 초과)로 넘어갑니다.
    shownAt.current = performance.now();
    setLeft(limit);
    const tick = setInterval(() => {
      const remain = limit - (performance.now() - shownAt.current);
      if (remain <= 0) {
        clearInterval(tick);
        choose(-1);
      } else {
        setLeft(remain);
      }
    }, 200);
    return () => clearInterval(tick);
    // choose는 index와 함께 바뀌므로 index만 기준으로 다시 겁니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const q = items[index];
  const ratio = Math.max(0, left / limit);

  return (
    <div data-testid="brain-check-rule" className="flex flex-col gap-6 py-2">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>규칙을 찾아 ? 자리에 올 그림을 고르세요</span>
        <span data-testid="brain-check-progress">
          {index + 1} / {items.length}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full transition-[width] duration-200 ${ratio < 0.25 ? 'bg-rose-500' : 'bg-indigo-500'}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>

      <div data-testid="brain-check-rule-question" className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
        {q.sequence.map((t, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-1.5">
            <Tile tile={t} size={68} />
          </div>
        ))}
        <div className="flex h-[82px] w-[82px] items-center justify-center rounded-xl border-2 border-dashed border-indigo-300 text-3xl font-bold text-indigo-400">
          ?
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {q.options.map((t, i) => (
          <button
            key={i}
            type="button"
            data-testid={`brain-check-rule-option-${i}`}
            onClick={() => choose(i)}
            className="flex flex-col items-center gap-1 rounded-2xl border-2 border-slate-200 bg-white p-3 transition hover:border-indigo-400 hover:bg-indigo-50 active:scale-95"
          >
            <Tile tile={t} size={76} />
            <span className="text-xs font-semibold text-slate-400">{i + 1}번</span>
          </button>
        ))}
      </div>
    </div>
  );
}
