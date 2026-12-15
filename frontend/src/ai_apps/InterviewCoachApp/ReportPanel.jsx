// 내 기록: 트랙별 평균, 자주 놓친 포인트 Top 5, 최근 연습, 코드 점검에서 자주 나온 실수 Top 3.
// 모두 서버가 코드로 집계한 값입니다(AI 없음).

function CodeMistakes({ items }) {
  if (!items || items.length === 0) return null;
  return (
    <section>
      <p className="mb-2 text-sm font-semibold text-slate-700">코드 점검에서 자주 나온 실수</p>
      <ol data-testid="interview-coach-code-mistakes" className="space-y-2 text-sm">
        {items.map((m) => (
          <li key={m.rule_id} data-testid={`interview-coach-code-mistake-${m.rule_id}`} className="rounded-lg border border-slate-200 p-3">
            <div className="flex justify-between gap-3">
              <span className="text-slate-800">{m.title}</span>
              <span className="shrink-0 text-rose-600">{m.count}회</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {m.self_found_rate === null ? '먼저 짚어 본 기록 없음' : `직접 짚은 비율 ${m.self_found_rate}%`} · 고쳐서 해결한 비율{' '}
              {m.resolved_rate}%
              {m.linked_question && <> · 관련 면접 포인트: {m.linked_question.point_label}</>}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function ReportPanel({ report, loading, onRetry }) {
  if (!report) {
    return <p className="text-sm text-slate-500">{loading ? '기록을 불러오는 중...' : '기록을 불러오지 못했습니다.'}</p>;
  }
  if (report.session_count === 0) {
    return (
      <div className="space-y-6">
        <p data-testid="interview-coach-report-empty" className="text-sm text-slate-500">
          아직 연습 기록이 없습니다. 첫 연습을 시작해 보세요.
        </p>
        <CodeMistakes items={report.code_mistakes} />
      </div>
    );
  }
  return (
    <div data-testid="interview-coach-report" className="space-y-6">
      <section>
        <p className="mb-2 text-sm font-semibold text-slate-700">트랙별 평균 (연습 {report.session_count}회)</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {report.by_track.map((t) => (
            <div key={t.track} className="rounded-xl border border-slate-200 p-4">
              <p className="text-sm text-slate-500">{t.track_label}</p>
              <p className="text-2xl font-bold text-slate-900">{t.average}점</p>
              <p className="text-xs text-slate-400">답한 문항 {t.count}개</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <p className="mb-2 text-sm font-semibold text-slate-700">자주 놓친 포인트</p>
        {report.weak_points.length === 0 ? (
          <p className="text-sm text-slate-500">놓친 포인트가 없습니다.</p>
        ) : (
          <ol data-testid="interview-coach-weak-points" className="space-y-1 text-sm">
            {report.weak_points.map((w) => (
              <li key={`${w.question_id}-${w.point_id}`} className="flex items-center justify-between gap-3">
                {/* 가장 최근 답에서 다룬 포인트는 흐리게 (설계서 §24-5). 횟수는 기록이라 그대로 둡니다. */}
                <span className={w.fixed ? 'text-slate-400' : 'text-slate-800'}>
                  <span className="mr-2 rounded bg-slate-100 px-1.5 text-xs text-slate-500">{w.topic}</span>
                  {w.label}
                  {w.fixed && (
                    <span
                      data-testid={`interview-coach-weak-fixed-${w.question_id}-${w.point_id}`}
                      className="ml-2 whitespace-nowrap text-xs text-emerald-600"
                    >
                      최근에 다룸 ✓
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className={w.fixed ? 'text-slate-400' : 'text-rose-600'}>{w.missed}회</span>
                  <button
                    type="button"
                    data-testid={`interview-coach-retry-${w.question_id}-${w.point_id}`}
                    onClick={() => onRetry(w.question_id)}
                    disabled={loading}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-300 px-2 py-0.5 text-xs text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    다시 풀기
                  </button>
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-2 text-xs text-slate-400">
          다음 연습에서는 이 포인트가 들어 있는 질문이 먼저 나옵니다. '다시 풀기'로 그 질문만 바로 풀고 지난번과 비교할 수 있어요.
        </p>
      </section>

      <CodeMistakes items={report.code_mistakes} />

      <section>
        <p className="mb-2 text-sm font-semibold text-slate-700">최근 연습</p>
        <ul className="space-y-1 text-sm text-slate-700">
          {report.recent.map((r, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span>
                {r.date} · {r.track_label} · {r.answered}문항
                {r.retry && (
                  <span
                    data-testid={`interview-coach-recent-retry-${i}`}
                    className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700"
                  >
                    다시 풀기
                  </span>
                )}
              </span>
              <span>{r.average}점</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
