import { useEffect, useState } from 'react';
import { GrowthChart, PREVIOUS_COLOR, RadarChart, fmtDateTime } from './Charts';
import { GAME_INFO, NBACK_LEVELS, nbackTarget } from './gameInfo';
import { StandingLine } from './StandingViews';

// 종합 모의 세트·역량 리포트·성장 그래프 화면 (설계서 §11).
// 세트 순서와 진행 판단은 서버가 하고(set_status), 화면은 받은 값을 보여 주기만 합니다.
export const SET_ORDER = ['nback', 'rule', 'stroop', 'rotation', 'hanoi', 'digits'];

// ---------- 홈의 세트 카드 ----------
// 시간이 지나 끝난 세트 안내를 한 번 닫으면 다시 띄우지 않도록 브라우저에 세트 번호를 기억합니다.
const SEEN_KEY = 'brain-check-expired-seen';

export function SetCard({ current, lastExpired, onContinue, onNew }) {
  const [seen, setSeen] = useState(() => window.localStorage.getItem(SEEN_KEY));
  const showExpired = lastExpired && seen !== lastExpired.set_id;
  const closeExpired = () => {
    window.localStorage.setItem(SEEN_KEY, lastExpired.set_id);
    setSeen(lastExpired.set_id);
  };
  return (
    <div className="space-y-2">
    {showExpired && (
      <p
        data-testid="brain-check-set-expired"
        className="flex items-start justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800"
      >
        <span>
          지난 종합 모의 세트({lastExpired.done_count}/6 진행)는 시작한 지 24시간이 지나 끝났어요.
          새 세트를 시작하면 처음부터 다시 해요. 끝낸 게임 기록은 「최근 기록」과 「성장 그래프」에 남아 있어요.
        </span>
        <button
          type="button"
          data-testid="brain-check-set-expired-close"
          onClick={closeExpired}
          className="shrink-0 text-xs font-semibold text-amber-700 hover:underline"
        >
          닫기
        </button>
      </p>
    )}
    <section
      data-testid="brain-check-set-card"
      className="flex flex-col gap-4 rounded-2xl border-2 border-indigo-200 bg-indigo-50/60 p-5 sm:flex-row sm:items-center"
    >
      <div className="flex-1">
        <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white">종합</span>
        <h2 className="mt-2 text-lg font-bold text-slate-900">종합 모의 세트</h2>
        <p className="mt-1 text-sm text-slate-600">
          6개 게임을 순서대로 한 번씩 하고 역량 리포트를 받아요. 약 15~20분, 게임 사이에 쉬어도 돼요.
        </p>
        {current && <SetProgress done={current.done} className="mt-3" />}
      </div>
      <div className="flex shrink-0 gap-2 sm:flex-col">
        {current ? (
          <>
            <button
              type="button"
              data-testid="brain-check-set-continue"
              onClick={onContinue}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white"
            >
              이어 하기 · {current.done.length}/6
            </button>
            <button
              type="button"
              data-testid="brain-check-set-new"
              onClick={() => {
                // 진행 중인 세트는 새로 시작하면 만료됩니다. 실수로 누르지 않게 한 번 묻습니다.
                if (window.confirm('진행 중인 세트를 그만두고 새로 시작할까요?')) onNew();
              }}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-600"
            >
              새로 시작
            </button>
          </>
        ) : (
          <button
            type="button"
            data-testid="brain-check-set-new"
            onClick={onNew}
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            세트 시작
          </button>
        )}
      </div>
    </section>
    </div>
  );
}

// 6칸 진행 막대. 끝낸 게임은 채우고, 칸마다 게임 이름을 title로 둡니다.
export function SetProgress({ done, current, className = '' }) {
  return (
    <ol data-testid="brain-check-set-progress" className={`grid grid-cols-6 gap-1 ${className}`} aria-label="세트 진행">
      {SET_ORDER.map((g) => {
        const isDone = done.includes(g);
        const isNow = g === current;
        return (
          <li key={g} title={GAME_INFO[g].title} data-done={isDone ? 'true' : 'false'}>
            <span
              className={`block h-2 rounded-full ${isDone ? 'bg-indigo-600' : isNow ? 'bg-indigo-300' : 'bg-slate-200'}`}
            />
            <span className={`mt-1 block truncate text-[10px] ${isNow ? 'font-semibold text-indigo-700' : 'text-slate-500'}`}>
              {GAME_INFO[g].skill}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ---------- 세트 시작 전 안내 ----------
export function SetIntro({ level, onLevel, busy, onStart, onBack }) {
  return (
    <div data-testid="brain-check-set-intro" className="space-y-5">
      <h2 className="text-xl font-bold text-slate-900">종합 모의 세트</h2>
      <ol className="grid gap-2 sm:grid-cols-2">
        {SET_ORDER.map((g, i) => (
          <li key={g} className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-2.5 text-sm">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
              {i + 1}
            </span>
            <span className="font-semibold text-slate-800">{GAME_INFO[g].title}</span>
            <span className="text-xs text-slate-500">{GAME_INFO[g].skill}</span>
          </li>
        ))}
      </ol>
      <div>
        <p className="mb-2 text-sm font-medium text-slate-600">기억 짝 찾기 단계</p>
        <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="기억 짝 찾기 단계">
          {NBACK_LEVELS.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={level === n}
              data-testid={`brain-check-set-level-${n}`}
              onClick={() => onLevel(n)}
              className={`rounded-xl border-2 py-1.5 text-center transition ${
                level === n ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'
              }`}
            >
              <span className="block font-bold">{n}</span>
              <span className="block text-[11px]">{nbackTarget(n)}</span>
            </button>
          ))}
        </div>
      </div>
      <ul className="space-y-1.5 rounded-2xl bg-slate-50 p-5 text-sm text-slate-700">
        <li>• 세트 안에서는 연습 라운드가 없어요. 처음 하는 게임이면 개별 게임에서 연습해 보고 오세요.</li>
        <li>• 게임 사이에 「잠깐 쉬기」로 나갔다가 홈에서 이어 할 수 있어요. 시작 후 24시간이 지나면 세트가 끝나요.</li>
        <li>• 끝낸 게임은 세트 안에서 다시 할 수 없어요.</li>
      </ul>
      <div className="flex gap-3">
        <button
          type="button"
          data-testid="brain-check-set-start"
          onClick={onStart}
          disabled={busy}
          className="flex-1 rounded-xl bg-indigo-600 py-3 font-semibold text-white disabled:opacity-50"
        >
          {busy ? '준비 중…' : '세트 시작하기'}
        </button>
        <button
          type="button"
          onClick={onBack}
          className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-600"
        >
          뒤로
        </button>
      </div>
    </div>
  );
}

// ---------- 세트 안 게임 결과 화면의 버튼 ----------
export function SetResultActions({ status, onNext, onRest, onReport }) {
  // status: 제출 직후 다시 읽은 세트 상태. finished면 리포트로, 아니면 다음 게임으로.
  if (!status) return null;
  if (status.finished) {
    return (
      <button
        type="button"
        data-testid="brain-check-set-report-open"
        onClick={onReport}
        className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white"
      >
        6개 게임 완료 · 역량 리포트 보기
      </button>
    );
  }
  return (
    <div className="space-y-3">
      <SetProgress done={status.done} current={status.next_game} />
      <div className="flex gap-3">
        <button
          type="button"
          data-testid="brain-check-set-next"
          onClick={onNext}
          className="flex-1 rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white"
        >
          다음 게임: {GAME_INFO[status.next_game].title}
        </button>
        <button
          type="button"
          data-testid="brain-check-set-rest"
          onClick={onRest}
          className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold text-slate-700"
        >
          잠깐 쉬기
        </button>
      </div>
    </div>
  );
}

// ---------- 역량 리포트 ----------
export function SetReport({ setId, run, onHome }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true; // 화면을 떠난 뒤 도착한 응답은 버립니다
    run({ mode: 'set_report', set_id: setId }).then(({ result, error: err }) => {
      if (!alive) return;
      if (result) setReport(result);
      else if (err) setError(err);
    });
    return () => {
      alive = false;
    };
  }, [setId, run]);

  if (error) return <p className="py-10 text-center text-sm text-rose-600">{error}</p>;
  if (!report) {
    return (
      <p data-testid="brain-check-report-loading" className="py-16 text-center text-slate-500">
        리포트를 만드는 중…
      </p>
    );
  }
  const ex = report.explanation;
  const prev = report.previous?.scores ?? null;
  return (
    <div data-testid="brain-check-report" className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">역량 리포트</h2>
        <p className="mt-1 text-sm text-slate-500">
          {fmtDateTime(report.completed_at)} 완료 · 기억 짝 찾기 {report.nback_level}단계
        </p>
      </div>

      {/* 작업기억 점수는 단계에 따라 의미가 달라, 차트 이름에도 단계를 붙입니다 */}
      <RadarChart
        scores={report.scores.map((x) =>
          x.game === 'nback' ? { ...x, competency: `${x.competency}·${report.nback_level}단계` } : x
        )}
        previous={prev}
      />
      <p className="text-center text-xs text-slate-500">
        게임마다 난이도가 달라 역량끼리 점수를 바로 비교하기는 어려워요. 같은 역량의 변화를 보는 데 쓰세요.
      </p>
      {report.level_changed && (
        <p data-testid="brain-check-report-level-note" className="text-center text-xs text-amber-700">
          작업기억은 직전 세트({report.previous.nback_level}단계)와 단계가 달라 직접 비교하기 어려워요.
        </p>
      )}

      {/* 차트와 같은 숫자를 표로도 둡니다(화면 읽기 프로그램, 색 구분이 어려운 경우) */}
      <table data-testid="brain-check-report-table" className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="py-2 font-medium">역량</th>
            <th className="py-2 font-medium">게임</th>
            <th className="py-2 text-right font-medium">이번</th>
            {prev && <th className="py-2 text-right font-medium">직전</th>}
          </tr>
        </thead>
        <tbody>
          {report.scores.map((s) => (
            <tr key={s.game} className="border-b border-slate-100">
              <td className="py-2 font-semibold text-slate-800">{s.competency}</td>
              <td className="py-2 text-slate-500">{GAME_INFO[s.game].title}</td>
              <td className="py-2 text-right font-bold tabular-nums text-slate-900">{s.score}</td>
              {prev && (
                <td className="py-2 text-right tabular-nums text-slate-500">
                  <span className="mr-1 inline-block h-0.5 w-3 align-middle" style={{ background: PREVIOUS_COLOR }} />
                  {prev[s.game] ?? '-'}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      <section data-testid="brain-check-report-explanation" className="space-y-3 rounded-2xl border border-slate-200 p-5 text-sm text-slate-700">
        <h3 className="font-semibold text-slate-800">AI 종합 해설</h3>
        <p>{ex.summary}</p>
        <div>
          <p className="font-semibold text-emerald-700">강한 역량</p>
          <ul className="list-disc pl-5">{ex.strengths.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
        <div>
          <p className="font-semibold text-rose-600">더 연습할 역량</p>
          <ul className="list-disc pl-5">{ex.improvements.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
        <p className="rounded-lg bg-indigo-50 p-3 text-indigo-800">📅 다음 주 계획: {ex.practice_tip}</p>
        {report.source === 'basic' && (
          <p className="text-xs text-slate-400">AI 연결이 원활하지 않아 기본 해설을 보여 드려요.</p>
        )}
      </section>

      <p className="text-center text-xs text-slate-400">
        이 결과는 연습용 참고 자료이며 실제 채용 평가 결과를 예측하지 않습니다.
      </p>
      <button
        type="button"
        data-testid="brain-check-home"
        onClick={onHome}
        className="w-full rounded-xl border border-slate-300 py-3 text-sm font-semibold text-slate-700"
      >
        처음으로
      </button>
    </div>
  );
}

// ---------- 홈 탭: 성장 그래프 ----------
export function GrowthPanel({ run }) {
  const [game, setGame] = useState('nback');
  const [level, setLevel] = useState(null);
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    const payload = { mode: 'growth', game };
    if (game === 'nback' && level) payload.level = level;
    run(payload).then(({ result }) => {
      if (alive && result) setData(result);
    });
    return () => {
      alive = false;
    };
  }, [game, level, run]);

  const pickGame = (g) => {
    setGame(g);
    setLevel(null); // 기억 짝 찾기 단계는 서버가 가장 최근 단계로 정해 줍니다
    setData(null);
  };
  // 숫자 순서 기억은 점수와 함께 기억폭도 보여 줍니다(설계서 §11-3)
  const detail =
    game === 'digits'
      ? (p) => (p.extra?.forward_span != null ? `바로 ${p.extra.forward_span}자리 · 거꾸로 ${p.extra.backward_span}자리` : '')
      : null;
  const points = data?.game === game ? data.points : null;

  return (
    <div data-testid="brain-check-growth" className="space-y-4">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="게임 고르기">
        {SET_ORDER.map((g) => (
          <button
            key={g}
            type="button"
            role="tab"
            aria-selected={game === g}
            data-testid={`brain-check-growth-game-${g}`}
            onClick={() => pickGame(g)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              game === g ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {GAME_INFO[g].title}
          </button>
        ))}
      </div>
      {game === 'nback' && data?.levels?.length > 0 && (
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span>단계</span>
          {data.levels.map((n) => (
            <button
              key={n}
              type="button"
              data-testid={`brain-check-growth-level-${n}`}
              aria-pressed={data.level === n}
              onClick={() => setLevel(n)}
              className={`rounded-md border px-2 py-0.5 ${
                data.level === n ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200'
              }`}
            >
              {n}
            </button>
          ))}
          <span className="text-slate-400">단계마다 점수 의미가 달라 나눠서 보여 줘요.</span>
        </div>
      )}
      <h3 className="text-sm font-semibold text-slate-700">
        {GAME_INFO[game].title}
        {game === 'nback' && data?.level ? ` ${data.level}단계` : ''} 점수 (최근 {points?.length ?? 0}판, 0~100점)
      </h3>
      {game === 'nback' && data?.adaptive_excluded > 0 && (
        // 자동 단계 판은 판 도중 단계가 바뀌어 단계별 점수선에 넣지 않습니다. 빠진 이유를 알려 줍니다.
        <p data-testid="brain-check-growth-adaptive-note" className="text-xs text-slate-500">
          자동 단계로 한 {data.adaptive_excluded}판은 단계가 판 도중에 바뀌어 그래프에 넣지 않았어요. 최근 기록에서 볼 수
          있어요.
        </p>
      )}
      {!points ? (
        <p className="py-8 text-center text-sm text-slate-400">불러오는 중…</p>
      ) : points.length === 0 ? (
        <p data-testid="brain-check-growth-empty" className="py-8 text-center text-sm text-slate-400">
          {data?.adaptive_excluded > 0
            ? '아직 단계 고정으로 한 기록이 없어요.'
            : '아직 이 게임 기록이 없어요.'}
        </p>
      ) : (
        <>
          {(game !== 'nback' || data.level) && (
            <StandingLine
              run={run}
              target={game === 'nback' ? { game, level: data.level } : { game }}
              label="내 최고 점수는"
            />
          )}
          <GrowthChart points={points} detail={detail} />
          <details className="text-sm">
            <summary className="cursor-pointer text-xs text-slate-500">표로 보기</summary>
            <table data-testid="brain-check-growth-table" className="mt-2 w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-1.5 font-medium">날짜</th>
                  <th className="py-1.5 font-medium">구분</th>
                  {detail && <th className="py-1.5 font-medium">기억폭</th>}
                  <th className="py-1.5 text-right font-medium">점수</th>
                </tr>
              </thead>
              <tbody>
                {[...points].reverse().map((p) => (
                  <tr key={p.created_at} className="border-b border-slate-100">
                    <td className="py-1.5 text-slate-600">{fmtDateTime(p.created_at)}</td>
                    <td className="py-1.5 text-slate-500">{p.set_id ? '세트' : '개별'}</td>
                    {detail && <td className="py-1.5 text-slate-500">{detail(p)}</td>}
                    <td className="py-1.5 text-right font-semibold tabular-nums text-slate-900">{p.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </div>
  );
}

// ---------- 홈 탭: 세트 리포트 목록 ----------
export function ReportList({ finished, onOpen }) {
  if (!finished.length) {
    return <p className="text-sm text-slate-400">아직 끝낸 세트가 없어요. 종합 모의 세트를 시작해 보세요.</p>;
  }
  return (
    <ul data-testid="brain-check-report-list" className="divide-y divide-slate-100 rounded-xl border border-slate-200">
      {finished.map((s) => (
        <li key={s.set_id}>
          <button
            type="button"
            data-testid="brain-check-report-item"
            onClick={() => onOpen(s.set_id)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm hover:bg-slate-50"
          >
            <span className="font-semibold text-slate-700">{fmtDateTime(s.completed_at)} 세트</span>
            <span className="text-xs text-slate-500">기억 짝 찾기 {s.nback_level}단계</span>
            <span className="text-xs font-semibold text-indigo-600">리포트 보기 →</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
