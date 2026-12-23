import { useCallback } from 'react';
import { PracticeFeedback, TimerBar } from './PracticeParts';
import useQuestionRunner from './useQuestionRunner';
import useGameKeys from './useGameKeys';

// 색 글자 집중(스트룹) 진행 화면. 버튼 순서는 서버 stroop.COLORS와 같아야 합니다(choice = 색 번호).
// 어두운 바탕에 밝은 잉크를 쓰는 이유: 흰 바탕에서는 노랑 글자가 잘 안 보여서 색마다 읽기 난이도가 달라지기 때문.
export const STROOP_COLORS = [
  // 색맹(적록·청황) 시뮬레이션에서도 네 색이 서로 구분되도록 고른 값입니다(어두운 배경 대비 3:1 이상).
  // 이전 값은 노랑·초록이 적색맹 기준으로 거의 같아 보였습니다. 보기 버튼에는 색 이름도 함께 적어 둡니다.
  { key: 'red', name: '빨강', hex: '#ef4444' },
  { key: 'blue', name: '파랑', hex: '#3b82f6' },
  { key: 'green', name: '초록', hex: '#10b981' },
  { key: 'yellow', name: '노랑', hex: '#fde047' },
];
const NAME_BY_KEY = Object.fromEntries(STROOP_COLORS.map((c) => [c.key, c.name]));

export default function StroopGame({ game, practice = false, onFinish }) {
  const { items, config } = game;
  const explain = useCallback(
    (q, choice) => {
      const inkName = NAME_BY_KEY[q.ink];
      if (choice === -1) return `시간이 지났어요. 잉크 색은 ${inkName}이었어요.`;
      return q.word === inkName
        ? `글자 뜻과 잉크 색이 같은 문항이었어요(${inkName}).`
        : `글자는 "${q.word}"이지만 잉크 색은 ${inkName}이에요.`;
    },
    []
  );
  const { index, q, ratio, choose, feedback, next } = useQuestionRunner({
    items,
    limit: config.time_limit_ms,
    practice,
    explain,
    onFinish,
  });

  // 키보드 1~4로도 고를 수 있습니다. 마우스로 버튼을 찾아가는 시간이 반응 시간에 섞이지 않게.
  useGameKeys((key) => {
    const n = Number(key);
    if (!(n >= 1 && n <= 4)) return false;
    choose(n - 1);
    return true;
  });

  const ink = STROOP_COLORS.find((c) => c.key === q.ink);

  return (
    <div data-testid="brain-check-stroop" className="flex flex-col gap-6 py-2">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>
          글자 뜻 말고 <b className="text-slate-800">잉크 색</b>을 고르세요
        </span>
        <span data-testid="brain-check-progress">
          {index + 1} / {items.length}
        </span>
      </div>
      <TimerBar ratio={ratio} />

      <div className="flex h-48 items-center justify-center rounded-3xl bg-slate-900">
        <span
          key={index /* 같은 글자가 연달아 나와도 바뀐 것을 알아보게 다시 그립니다 */}
          data-testid="brain-check-stroop-word"
          data-ink={q.ink}
          className="text-6xl font-black tracking-wider"
          style={{ color: ink.hex }}
        >
          {q.word}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {STROOP_COLORS.map((c, i) => (
          <button
            key={c.key}
            type="button"
            data-testid={`brain-check-stroop-option-${i}`}
            onClick={() => choose(i)}
            disabled={!!feedback}
            className="flex items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-white py-4 font-bold text-slate-800 transition hover:border-indigo-400 active:scale-95"
          >
            <span className="h-5 w-5 rounded-full ring-1 ring-slate-300" style={{ background: c.hex }} />
            {c.name}
            <span className="text-xs font-semibold text-slate-400">{i + 1}</span>
          </button>
        ))}
      </div>

      <PracticeFeedback feedback={feedback} onNext={next} isLast={index + 1 >= items.length} />
    </div>
  );
}
