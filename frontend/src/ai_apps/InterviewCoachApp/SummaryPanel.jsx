// 세션 요약: 문항별 점수, 평균, 잘한 점, 보완할 점
// '우수'가 아닌 문항에는 '다시 풀기'(설계서 §24)를 둡니다. 같은 채점표로 다시 채점해 지난번과 비교합니다.
export default function SummaryPanel({ summary, trackLabel, onRestart, onReport, onRetry, loading }) {
  return (
    <div data-testid="interview-coach-summary" className="space-y-5">
      <div className="flex items-baseline gap-3">
        <p className="text-lg font-semibold text-slate-900">{trackLabel} 연습 결과</p>
        <span data-testid="interview-coach-average" className="text-2xl font-bold text-emerald-700">
          평균 {summary.average}점
        </span>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-slate-500">
            <th className="py-2 pr-2">문항</th>
            <th className="py-2 pr-2 w-16">점수</th>
            <th className="py-2 w-28">등급</th>
          </tr>
        </thead>
        <tbody>
          {summary.items.map((item, i) => (
            <tr key={item.question_id} className="border-b border-slate-100">
              <td className="py-2 pr-2 text-slate-800">
                {i + 1}. {item.question}
                {item.term_help && (
                  <span
                    data-testid={`interview-coach-summary-term-help-${i}`}
                    className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600"
                  >
                    용어 도움
                  </span>
                )}
              </td>
              <td className="py-2 pr-2">{item.score}</td>
              <td className="py-2">
                <div className="flex flex-wrap items-center gap-2">
                  {item.grade}
                  {item.grade !== '우수' && (
                    <button
                    type="button"
                    data-testid={`interview-coach-summary-retry-${i}`}
                    onClick={() => onRetry(item.question_id)}
                    disabled={loading}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-300 px-2 py-0.5 text-xs text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    다시 풀기
                  </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-emerald-50 p-4">
          <p className="mb-2 text-sm font-semibold text-emerald-800">잘한 점</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-emerald-900">
            {summary.strengths.length ? summary.strengths.map((s) => <li key={s}>{s}</li>) : <li>다음 연습에서 찾아봐요</li>}
          </ul>
        </div>
        <div className="rounded-xl bg-amber-50 p-4">
          <p className="mb-2 text-sm font-semibold text-amber-800">보완할 점</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-amber-900">
            {summary.to_improve.length ? summary.to_improve.map((s) => <li key={s}>{s}</li>) : <li>모든 포인트를 다뤘습니다</li>}
          </ul>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          data-testid="interview-coach-restart"
          onClick={onRestart}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
        >
          다시 연습하기
        </button>
        <button
          type="button"
          data-testid="interview-coach-open-report"
          onClick={onReport}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
        >
          내 기록 보기
        </button>
      </div>
    </div>
  );
}
