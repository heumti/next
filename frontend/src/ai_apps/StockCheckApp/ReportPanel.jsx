import { useCallback, useEffect, useState } from 'react';
import apiClient from '../../api/client';

// 판단 습관 리포트 (§18). 숫자·약점·문구는 모두 서버(rules.py)가 정한 값을 그대로 보여 줍니다.
// 점수·순위는 만들지 않습니다: 결과보다 과정(어떤 상황에서 어떻게 골랐나)에 초점을 두려는 것.

const CHOICE_ROWS = [
  ['up', '상승', 'bg-rose-400'],
  ['flat', '보합', 'bg-slate-400'],
  ['down', '하락', 'bg-blue-400'],
];

// 한 줄 막대: 상승·보합·하락 비율을 이어 붙여 보여 줌
function MixBar({ title, mix, testid }) {
  return (
    <div data-testid={testid}>
      <p className="mb-1 text-xs text-slate-500">{title}</p>
      <div className="flex h-5 w-full overflow-hidden rounded bg-slate-100 text-[10px] font-semibold text-white">
        {CHOICE_ROWS.map(([key, label, color]) =>
          mix[key] > 0 ? (
            <div key={key} className={`${color} flex items-center justify-center`} style={{ width: `${mix[key]}%` }}>
              {mix[key] >= 15 ? `${label} ${Math.round(mix[key])}%` : ''}
            </div>
          ) : null
        )}
      </div>
    </div>
  );
}

export default function ReportPanel({ slug, onFatal, active }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.post(`/api/ai-apps/${slug}/run`, { action: 'report' });
      setReport(res.data?.result ?? null);
    } catch (err) {
      onFatal(new Error(err.response?.data?.detail || '서비스 오류')); // 이 앱 안에서만 오류 화면
    } finally {
      setLoading(false);
    }
  }, [slug, onFatal]);

  // 이 화면을 열 때마다 새로 받습니다 (다른 방식에서 문제를 풀고 돌아오면 바로 반영되게)
  useEffect(() => {
    if (active) load();
  }, [active, load]);

  if (!report) {
    return <p className="text-sm text-slate-500">{loading ? '기록을 모으는 중…' : ''}</p>;
  }

  const { counts } = report;
  return (
    <div data-testid="stock-check-report" className="space-y-5">
      <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">{report.disclaimer}</p>

      <div data-testid="stock-check-report-counts" className="grid grid-cols-3 gap-2 text-center">
        {[
          ['결과 예상', counts.quiz, '문제'],
          ['모의 투자', counts.sim, '판'],
          ['실전 체크', counts.check, '회'],
        ].map(([name, n, unit]) => (
          <div key={name} className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-500">{name}</p>
            <p className="text-lg font-bold text-slate-900">
              {n}
              <span className="ml-0.5 text-xs font-normal text-slate-500">{unit}</span>
            </p>
          </div>
        ))}
      </div>

      {report.choice_mine && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-800">내 선택 경향</h3>
          <MixBar title="내가 고른 방향" mix={report.choice_mine} testid="stock-check-report-mine" />
          <MixBar title="실제 결과" mix={report.choice_actual} testid="stock-check-report-actual" />
          {report.tilt && <p className="text-sm text-slate-700">{report.tilt}</p>}
        </section>
      )}

      {!report.enough && (
        <p data-testid="stock-check-report-more" className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          결과 예상 5문제 이상(또는 모의 투자 3판 이상) 풀면 습관이 보입니다.
        </p>
      )}

      {report.weaknesses.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-800">눈에 띄는 습관</h3>
          {report.weaknesses.map((w) => (
            <div key={w.code} data-testid="stock-check-report-weakness" className="rounded-xl border border-indigo-200 bg-indigo-50 p-3">
              <p className="text-sm font-semibold text-indigo-900">{w.title}</p>
              <p className="mt-1 text-sm text-slate-700">{w.evidence}</p>
              {w.warning_example && (
                <p className="mt-2 text-xs text-indigo-800">
                  실전 체크에서 이런 글을 만나면 이렇게 알려 드립니다: “{w.warning_example}”
                </p>
              )}
            </div>
          ))}
        </section>
      )}

      {report.kinds.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-800">공시 종류별</h3>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-1">공시 종류</th>
                <th className="py-1 text-right">푼 문제</th>
                <th className="py-1 text-right">상승 선택</th>
                <th className="py-1 text-right">실제 상승</th>
                <th className="py-1 text-right text-slate-400">맞힘(참고)</th>
              </tr>
            </thead>
            <tbody>
              {report.kinds.map((k) => (
                <tr key={k.kind_label} data-testid="stock-check-report-kind-row" className="border-t border-slate-100">
                  <td className="py-1.5">{k.kind_label}</td>
                  <td className="py-1.5 text-right">{k.solved}</td>
                  <td className="py-1.5 text-right">{k.chose_up}</td>
                  <td className="py-1.5 text-right">{k.actual_up}</td>
                  <td className="py-1.5 text-right text-xs text-slate-400">{k.correct}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {report.sim_habits.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-semibold text-slate-800">모의 투자 습관</h3>
          <ul className="text-sm text-slate-700">
            {report.sim_habits.map((h) => (
              <li key={h.code} data-testid="stock-check-report-habit">
                {h.label}: {counts.sim}판 중 {h.plays}판
              </li>
            ))}
          </ul>
        </section>
      )}

      {report.top_signals.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-semibold text-slate-800">실전 체크에서 자주 만난 신호</h3>
          <ul className="text-sm text-slate-700">
            {report.top_signals.map((s) => (
              <li key={s.code} data-testid="stock-check-report-signal">
                {s.label} {s.count}회
              </li>
            ))}
          </ul>
        </section>
      )}

      <button
        type="button"
        data-testid="stock-check-report-refresh"
        onClick={load}
        disabled={loading}
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-50"
      >
        {loading ? '새로 모으는 중…' : '다시 보기'}
      </button>
    </div>
  );
}
