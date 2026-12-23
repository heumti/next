import { useCallback, useEffect, useRef, useState } from 'react';
import { SHAPE_LABELS, ShapeMark } from './Shapes';
import { nbackTarget } from './gameInfo';
import useGameKeys from './useGameKeys';

// 기억 짝 찾기(N-back, 1~6단계) 진행 화면.
// 판정은 서버가 하므로 여기서는 "언제 무엇을 보여 줬고, 언제 눌렀는지"만 정확히 기록합니다.
const GAP_RATIO = 0.18; // 도형 사이에 잠깐 빈 화면을 둡니다. 같은 도형이 연달아 나와도 바뀐 것을 알아보게.

// practice(연습)일 때는 칸마다 정답(is_target)이 들어 있어, 누르거나 놓친 순간 바로 맞음·틀림을 알려 줍니다.
export default function NbackGame({ game, showMs, practice = false, onFinish }) {
  const { items, config } = game;
  const [index, setIndex] = useState(-1); // -1: 준비 중
  const [visible, setVisible] = useState(false);
  const [pressed, setPressed] = useState({}); // { index: rt_ms }
  const [feedback, setFeedback] = useState(null); // 연습 전용 { at, correct, text }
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
        setTimeout(() => {
          setVisible(false);
          // 연습에서 같은 칸인데 누르지 않고 지나가면 "놓쳤어요"를 알려 줍니다.
          if (practice && it.is_target && pressedRef.current[i] === undefined) {
            setFeedback({ at: i, correct: false, text: `놓쳤어요. ${nbackTarget(config.n)} 도형과 같은 칸이었어요.` });
          }
        }, start + i * showMs + (showMs - gap))
      );
    });
    timers.push(
      setTimeout(() => {
        const answers = Object.entries(pressedRef.current).map(([idx, rt]) => ({
          index: Number(idx),
          choice: 1,
          rt_ms: rt,
        }));
        // 연습 요약: 판단 칸 중 "누름 여부 == 같은 칸 여부"인 칸 수
        const judged = items.filter((it) => it.judged);
        const correct = judged.filter((it) => (pressedRef.current[it.index] !== undefined) === it.is_target).length;
        onFinish(answers, { correct, total: judged.length });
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
    if (practice) {
      const hit = items[i].is_target;
      setFeedback({
        at: i,
        correct: hit,
        text: hit ? `${nbackTarget(config.n)} 도형과 같았어요.` : `${nbackTarget(config.n)} 도형과 달라요. 이럴 땐 기다리면 돼요.`,
      });
    }
  }, [config.n, items, practice]);

  // 스페이스로 「같아요」. true를 돌려 페이지가 스크롤되지 않게 합니다.
  useGameKeys((key) => key === 'space' && (press(), true));

  const current = index >= 0 ? items[index] : null;
  // 피드백은 그 칸과 다음 칸까지만 보여 줍니다. 오래 남아 있으면 지금 칸에 대한 말로 오해하기 쉬워서.
  const showFeedback = practice && feedback && index <= feedback.at + 1;
  const canPress = index >= config.n && pressed[index] === undefined;

  return (
    <div data-testid="brain-check-nback" className="flex flex-col items-center gap-6 py-4">
      <div className="flex w-full items-center justify-between text-sm text-slate-500">
        <span>
          {config.adaptive && !practice && (
            <span data-testid="brain-check-block" className="mr-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs">
              구간 {config.block + 1}/{config.blocks}
            </span>
          )}
          <b className="text-indigo-600">{config.n}단계</b> · {nbackTarget(config.n)}과 같으면 누르세요
        </span>
        <span data-testid="brain-check-progress">
          {Math.max(0, index + 1)} / {items.length}
        </span>
      </div>
      {/* 휴대폰에서는 도형 칸 자체를 눌러도 「같아요」로 처리합니다. 눈이 보는 곳과 손가락이 누르는 곳을 같게 해서
          아래 버튼까지 손을 옮기느라 늦어지지 않게 합니다(touch-manipulation: 두 번 탭 확대 지연 없앰). */}
      <div
        data-testid="brain-check-nback-tap"
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') press();
        }}
        className="flex h-56 w-56 touch-manipulation select-none items-center justify-center rounded-3xl border-2 border-slate-200 bg-slate-50"
      >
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
        className="w-56 touch-manipulation rounded-2xl bg-indigo-600 py-4 text-lg font-bold text-white shadow-sm transition active:scale-95 disabled:bg-slate-300"
      >
        {pressed[index] !== undefined ? '눌렀어요' : <>같아요<span className="hidden sm:inline"> (Space)</span></>}
      </button>
      {practice && (
        <p
          data-testid="brain-check-practice-feedback"
          className={`h-10 w-full max-w-md rounded-xl px-3 py-2 text-center text-sm ${
            showFeedback ? (feedback.correct ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700') : 'invisible'
          }`}
        >
          {showFeedback ? `${feedback.correct ? '맞았어요!' : '아쉬워요.'} ${feedback.text}` : '.'}
        </p>
      )}
    </div>
  );
}
