import { useCallback, useEffect, useRef, useState } from 'react';
import { PracticeFeedback, TimerBar } from './PracticeParts';

// 원판 옮기기 진행 화면. 막대를 눌러 맨 위 원판을 집고, 다른 막대를 눌러 내려놓습니다.
// 화면은 규칙을 어기는 이동을 막지만, 채점은 서버가 이동 목록을 처음부터 다시 둬 보고 합니다(hanoi.replay).
const DISC_COLORS = ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'];

const clonePegs = (pegs) => pegs.map((p) => [...p]);
const samePegs = (a, b) => a.every((p, i) => p.length === b[i].length && p.every((d, j) => d === b[i][j]));

function PegView({ pegs, discs, small = false, selected = null, onPeg, testPrefix }) {
  const width = small ? 64 : 150;
  const unit = small ? 9 : 22;
  return (
    <div className={`grid grid-cols-3 ${small ? 'gap-1' : 'gap-3'}`}>
      {pegs.map((stack, i) => {
        const Comp = onPeg ? 'button' : 'div';
        return (
          <Comp
            key={i}
            type={onPeg ? 'button' : undefined}
            onClick={onPeg ? () => onPeg(i) : undefined}
            data-testid={testPrefix ? `${testPrefix}-${i}` : undefined}
            data-discs={stack.join(',')}
            aria-label={onPeg ? `${i + 1}번 막대` : undefined}
            className={`relative flex flex-col-reverse items-center rounded-xl pb-1 ${
              small ? 'h-16' : 'h-48 border-2 transition'
            } ${onPeg ? (selected === i ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:border-indigo-300') : ''}`}
          >
            {/* 막대 기둥 */}
            <span
              className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-slate-300"
              style={{ width: small ? 3 : 6, height: small ? '85%' : '88%' }}
            />
            {stack.map((size, j) => {
              const lifted = !small && selected === i && j === stack.length - 1;
              return (
                <span
                  key={size}
                  className="relative z-10 mb-0.5 rounded-md transition-transform"
                  style={{
                    width: Math.round((width * (0.3 + (0.7 * size) / discs))),
                    height: unit,
                    background: DISC_COLORS[(size - 1) % DISC_COLORS.length],
                    transform: lifted ? 'translateY(-14px)' : undefined,
                  }}
                />
              );
            })}
            {!small && <span className="absolute -bottom-6 text-xs font-semibold text-slate-400">{i + 1}</span>}
          </Comp>
        );
      })}
    </div>
  );
}

export default function HanoiGame({ game, practice = false, onFinish }) {
  const { items, config } = game;
  const limit = config.time_limit_ms;
  const factor = config.move_limit_factor ?? 3;
  const [index, setIndex] = useState(0);
  const [pegs, setPegs] = useState(() => clonePegs(items[0].start));
  const [moves, setMoves] = useState([]);
  // 타이머 콜백에서도 최신 이동 목록을 읽어야 해서 ref에도 같이 둡니다.
  const movesRef = useRef([]);
  const [selected, setSelected] = useState(null);
  const [left, setLeft] = useState(limit);
  const [feedback, setFeedback] = useState(null);
  const answers = useRef([]);
  const solvedCount = useRef(0);
  const shownAt = useRef(performance.now());
  const firstMoveAt = useRef(null);
  const done = useRef(false); // 한 문제의 답은 한 번만 남깁니다(시간 초과와 마지막 이동이 겹쳐도).

  const q = items[index];
  const limitMoves = q.min_moves * factor;

  const goNext = useCallback(() => {
    if (index + 1 >= items.length) {
      onFinish(answers.current, { correct: solvedCount.current, total: items.length });
      return;
    }
    setIndex(index + 1);
  }, [index, items.length, onFinish]);

  const record = useCallback(
    (finalMoves, solved) => {
      if (done.current) return;
      done.current = true;
      const now = performance.now();
      answers.current = [
        ...answers.current,
        {
          index: q.index,
          moves: finalMoves,
          plan_ms: Math.round((firstMoveAt.current ?? now) - shownAt.current),
          rt_ms: Math.min(120000, Math.round(now - shownAt.current)),
        },
      ];
      if (solved) solvedCount.current += 1;
      if (practice) {
        const extra = finalMoves.length - q.min_moves;
        setFeedback({
          correct: solved,
          text: !solved
            ? `이번 문제는 최소 ${q.min_moves}수로 풀 수 있어요.`
            : extra === 0
              ? '최소 이동으로 풀었어요.'
              : `최소보다 ${extra}수 더 썼어요.`,
        });
        return;
      }
      goNext();
    },
    [goNext, practice, q]
  );

  useEffect(() => {
    // 문제가 바뀌면 판·시계·기록을 새로 준비합니다.
    setPegs(clonePegs(q.start));
    setMoves([]);
    movesRef.current = [];
    setSelected(null);
    setFeedback(null);
    done.current = false;
    firstMoveAt.current = null;
    shownAt.current = performance.now();
    setLeft(limit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  useEffect(() => {
    if (feedback) return undefined;
    const tick = setInterval(() => {
      const remain = limit - (performance.now() - shownAt.current);
      if (remain <= 0) {
        clearInterval(tick);
        record(movesRef.current, false);
      } else {
        setLeft(remain);
      }
    }, 200);
    return () => clearInterval(tick);
  }, [index, feedback, limit, record]);

  // 원판 한 개를 src → dst로 옮깁니다. 규칙에 어긋나면 아무것도 하지 않고 false를 돌려줍니다.
  const move = useCallback(
    (src, dst) => {
      const from = pegs[src];
      const to = pegs[dst];
      const disc = from[from.length - 1];
      // 작은 원판 위에 큰 원판은 못 올립니다. 화면에서 막고 이동 수에도 넣지 않습니다.
      if (disc === undefined || (to.length && to[to.length - 1] < disc)) return false;
      const next = clonePegs(pegs);
      next[src].pop();
      next[dst].push(disc);
      const nextMoves = [...movesRef.current, [src, dst]];
      if (firstMoveAt.current === null) firstMoveAt.current = performance.now();
      movesRef.current = nextMoves;
      setPegs(next);
      setMoves(nextMoves);
      if (samePegs(next, q.goal)) record(nextMoves, true);
      else if (nextMoves.length >= limitMoves) record(nextMoves, false); // 이동 한도에 닿으면 다음 문제로
      return true;
    },
    [limitMoves, pegs, q.goal, record]
  );

  const onPeg = useCallback(
    (peg) => {
      if (done.current) return;
      if (selected === null) {
        if (pegs[peg].length) setSelected(peg);
        return;
      }
      if (selected !== peg) move(selected, peg);
      setSelected(null);
    },
    [move, pegs, selected]
  );

  useEffect(() => {
    // 키보드 1·2·3으로 막대를 고를 수 있습니다.
    const onKey = (e) => {
      const n = Number(e.key);
      if (n >= 1 && n <= 3) onPeg(n - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onPeg]);

  const undo = () => {
    // 되돌리기도 실제 한 수로 셉니다(서버는 이동 목록만 보고 다시 두기 때문).
    if (!moves.length || done.current) return;
    const [from, to] = moves[moves.length - 1];
    setSelected(null);
    move(to, from);
  };

  return (
    <div data-testid="brain-check-hanoi" className="flex flex-col gap-5 py-2">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>목표 모양과 똑같이 만드세요. 작은 원판 위에 큰 원판은 올릴 수 없어요.</span>
        <span data-testid="brain-check-progress">
          {index + 1} / {items.length}
        </span>
      </div>
      <TimerBar ratio={Math.max(0, left / limit)} />

      <div className="flex items-center justify-between gap-4 rounded-2xl bg-slate-50 p-3">
        <div data-testid="brain-check-hanoi-goal">
          <p className="mb-1 text-xs font-semibold text-slate-500">목표 모양</p>
          <PegView pegs={q.goal} discs={q.discs} small />
        </div>
        <div className="text-right text-sm text-slate-600">
          <p>
            이동 <b data-testid="brain-check-hanoi-moves" className="text-lg text-slate-900">{moves.length}</b>
            <span className="text-slate-400"> / 최소 {q.min_moves}</span>
          </p>
          <p className="text-xs text-slate-400">{limitMoves}수를 넘기면 다음 문제로 넘어가요</p>
        </div>
      </div>

      <div className="pb-6">
        <PegView pegs={pegs} discs={q.discs} selected={selected} onPeg={onPeg} testPrefix="brain-check-hanoi-peg" />
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          data-testid="brain-check-hanoi-undo"
          onClick={undo}
          disabled={!moves.length || !!feedback}
          className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 disabled:opacity-40"
        >
          한 수 되돌리기 (이동 수에 포함)
        </button>
      </div>

      <PracticeFeedback feedback={feedback} onNext={goNext} isLast={index + 1 >= items.length} />
    </div>
  );
}
