import { useState } from 'react';
import { GAME_INFO } from './gameInfo';

// 결과 화면. 점수는 서버(코드)가 매긴 값을 그대로 보여 주고, AI 해설은 사용자가 원할 때만 부릅니다(호출 비용 절약).
const CATEGORY_LABELS = {
  target: '같은 칸 알아채기',
  non_target: '다른 칸에서 참기',
  count: '개수 규칙',
  color: '색 규칙',
  rotate: '회전 규칙',
  combo: '두 규칙 조합',
};

export default function ResultView({ result, run, onRetry, onHome }) {
  const [explanation, setExplanation] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const info = GAME_INFO[result.game];

  const explain = async () => {
    setLoading(true);
    setError('');
    const { result: ex, error: err } = await run({ mode: 'explain', session_id: result.session_id });
    setLoading(false);
    if (ex) setExplanation(ex);
    else if (err) setError(err);
  };

  return (
    <div data-testid="brain-check-result" className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-br from-indigo-50 to-white border border-indigo-100 p-6 text-center">
        <p className="text-sm font-medium text-indigo-500">
          {info.title}
          {result.level ? ` · ${result.level}단계` : ''}
        </p>
        <p className="mt-1 text-5xl font-extrabold text-slate-900">
          <span data-testid="brain-check-score">{result.score}</span>
          <span className="text-xl font-semibold text-slate-400">점</span>
        </p>
        <div className="mt-3 flex justify-center gap-6 text-sm text-slate-600">
          <span>정확도 {Math.round(result.accuracy * 100)}%</span>
          <span>평균 반응 {result.avg_rt_ms != null ? `${(result.avg_rt_ms / 1000).toFixed(2)}초` : '—'}</span>
        </div>
      </div>

      {result.next_level && (
        <p
          data-testid="brain-check-next-level"
          className="rounded-xl bg-indigo-50 px-4 py-3 text-center text-sm text-indigo-800"
        >
          {/* 추천 기준(85점 이상 ↑, 60점 미만 ↓)은 서버 games.recommend_level이 정합니다. */}
          {result.next_level > result.level
            ? `잘했어요! 다음 판은 ${result.next_level}단계에 도전해 보세요.`
            : result.next_level < result.level
              ? `${result.next_level}단계에서 감을 먼저 잡아 보면 좋아요.`
              : `${result.level}단계를 한 번 더 연습해 보세요. 85점을 넘으면 다음 단계를 추천해요.`}
        </p>
      )}

      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-700">유형별 정답</h3>
        <div className="space-y-2">
          {Object.entries(result.by_category)
            .filter(([, v]) => v.total > 0)
            .map(([key, v]) => (
              <div key={key} className="flex items-center gap-3 text-sm">
                <span className="w-32 shrink-0 text-slate-600">{CATEGORY_LABELS[key] ?? key}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full bg-indigo-500" style={{ width: `${(v.correct / v.total) * 100}%` }} />
                </div>
                <span className="w-12 text-right tabular-nums text-slate-500">
                  {v.correct}/{v.total}
                </span>
              </div>
            ))}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-700">문항별 결과</h3>
        <div className="flex flex-wrap gap-1.5">
          {result.items.map((it) => (
            <span
              key={it.index}
              title={`${it.index + 1}번`}
              className={`flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold ${
                it.correct ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-600'
              }`}
            >
              {it.index + 1}
            </span>
          ))}
        </div>
        {result.flags.length > 0 && (
          <p data-testid="brain-check-flags" className="mt-2 text-xs text-amber-700">
            사람이 반응하기 어려운 속도(0.15초 미만)로 누른 응답 {result.flags.length}개는 오답으로 처리했어요.
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 p-5">
        {!explanation && (
          <button
            type="button"
            data-testid="brain-check-explain"
            onClick={explain}
            disabled={loading}
            className="w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {loading ? 'AI가 기록을 읽는 중…' : 'AI 해설 보기'}
          </button>
        )}
        {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
        {explanation && (
          <div data-testid="brain-check-explanation" className="space-y-3 text-sm leading-relaxed text-slate-700">
            <p>{explanation.summary}</p>
            <div>
              <p className="font-semibold text-emerald-700">잘한 점</p>
              <ul className="list-disc pl-5">
                {explanation.strengths.map((s) => <li key={s}>{s}</li>)}
              </ul>
            </div>
            <div>
              <p className="font-semibold text-rose-600">더 연습할 점</p>
              <ul className="list-disc pl-5">
                {explanation.improvements.map((s) => <li key={s}>{s}</li>)}
              </ul>
            </div>
            <p className="rounded-lg bg-indigo-50 p-3 text-indigo-800">💡 {explanation.practice_tip}</p>
            {explanation.source === 'basic' && (
              <p className="text-xs text-slate-400">AI 연결이 원활하지 않아 기본 해설을 보여 드려요.</p>
            )}
          </div>
        )}
      </section>

      <p className="text-center text-xs text-slate-400">
        이 결과는 연습용 참고 자료이며 실제 채용 평가 결과를 예측하지 않습니다.
      </p>

      <div className="flex gap-3">
        <button
          type="button"
          data-testid="brain-check-retry"
          onClick={onRetry}
          className="flex-1 rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white"
        >
          {result.next_level ? `${result.next_level}단계로 한 판 더` : '한 판 더'}
        </button>
        <button
          type="button"
          data-testid="brain-check-home"
          onClick={onHome}
          className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold text-slate-700"
        >
          처음으로
        </button>
      </div>
    </div>
  );
}
