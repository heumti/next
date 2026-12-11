import { useCallback, useEffect, useRef, useState } from 'react';
import { SHAPE_LABELS, ShapeMark } from './Shapes';
import { nbackTarget } from './gameInfo';

// 기억 짝 찾기(N-back, 1~6단계) 진행 화면.
// 판정은 서버가 하므로 여기서는 "언제 무엇을 보여 줬고, 언제 눌렀는지"만 정확히 기록합니다.
const GAP_RATIO = 0.18; // 도형 사이에 잠깐 빈 화면을 둡니다. 같은 도형이 연달아 나와도 바뀐 것을 알아보게.

export default function NbackGame({ game, showMs, onFinish }) {
  const { items, config } = game;
  const [index, setIndex] = useState(-1); // -1: 준비 중
  const [visible, setVisible] = useState(false);
  const [pressed, setPressed] = useState({}); // { index: rt_ms }
  // 타이머 콜백 안에서도 최신 값을 읽어야 해서 state 대신 ref에 둡니다(state는 렌더가 끝나야 바뀜).
  const shownAt = useRef(0);
  const pressedRef = useRef({});
  const indexRef = useRef(-1);

  useEffect(() => {
    // 준비 1초 → 도형을 showMs 간격으로 하나씩. 마지막 도형 뒤에 결과를 넘깁니다.
    const gap = Math.round(showMs * GAP_RATIO);
    const timers = [];
    const start = Math.min(1000, showMs);
    items.forEach((it, i) => {
      timers.push(
        setTimeout(() => {
          indexRef.current = i;
          setIndex(i);
          setVisible(true);
          shownAt.current = performance.now(); // Date.now()보다 정밀하고, 시계를 바꿔도 흔들리지 않음
        }, start + i * showMs),
        setTimeout(() => setVisible(false), start + i * showMs + (showMs - gap))
      );
    });
    timers.push(
      setTimeout(() => {
        const answers = Object.entries(pressedRef.current).map(([idx, rt]) => ({
          index: Number(idx),
          choice: 1,
          rt_ms: rt,
        }));
        onFinish(answers);
      }, start + items.length * showMs)
    );
    return () => timers.forEach(clearTimeout);
    // 게임 한 판 동안 타이머는 한 번만 겁니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const press = useCallback(() => {
    const i = indexRef.current;
    // 처음 N칸은 비교할 "N칸 전"이 없어 판단 대상이 아닙니다. 한 칸에는 한 번만 누를 수 있습니다.
    if (i < config.n || pressedRef.current[i] !== undefined) return;
    const rt = Math.min(60000, Math.round(performance.now() - shownAt.current));
    pressedRef.current = { ...pressedRef.current, [i]: rt };
    setPressed(pressedRef.current);
  }, [config.n]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.code === 'Space') {
        e.preventDefault(); // 스페이스로 페이지가 스크롤되지 않게
        press();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press]);

  const current = index >= 0 ? items[index] : null;
  const canPress = index >= config.n && pressed[index] === undefined;

  return (
    <div data-testid="brain-check-nback" className="flex flex-col items-center gap-6 py-4">
      <div className="flex w-full items-center justify-between text-sm text-slate-500">
        <span>
          <b className="text-indigo-600">{config.n}단계</b> · {nbackTarget(config.n)}과 같으면 누르세요
        </span>
        <span data-testid="brain-check-progress">
          {Math.max(0, index + 1)} / {items.length}
        </span>
      </div>
      <div className="flex h-56 w-56 items-center justify-center rounded-3xl border-2 border-slate-200 bg-slate-50">
        {index < 0 && <span className="text-lg font-semibold text-slate-400">준비…</span>}
        {current && visible && (
          <svg
            viewBox="-1.1 -1.1 2.2 2.2"
            width="150"
            height="150"
            role="img"
            aria-label={SHAPE_LABELS[current.shape]}
            data-testid="brain-check-nback-shape"
            data-index={current.index}
            data-shape={current.shape}
          >
            <ShapeMark shape={current.shape} color="slate" />
          </svg>
        )}
      </div>
      <button
        type="button"
        data-testid="brain-check-nback-match"
        onClick={press}
        disabled={!canPress}
        className="w-56 rounded-2xl bg-indigo-600 py-4 text-lg font-bold text-white shadow-sm transition active:scale-95 disabled:bg-slate-300"
      >
        {pressed[index] !== undefined ? '눌렀어요' : '같아요 (Space)'}
      </button>
    </div>
  );
}
