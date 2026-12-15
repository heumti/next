import { useEffect, useState } from 'react';
import { GAME_INFO } from './gameInfo';

// 꾸준함 화면 (설계서 §13): 홈의 「이번 주」 카드와 결과 화면의 「오늘 연습 완료」 한 줄.
// 연습한 날·연속 일수 계산은 서버가 하고, 화면은 받은 값을 보여 주기만 합니다.

// 하루의 경계를 이용자 지역 자정으로 맞추려고 브라우저 시간대를 보냅니다.
// getTimezoneOffset()은 한국에서 -540처럼 부호가 반대라 뒤집어서 보냅니다(서버는 +540을 기대).
export const tzOffsetMin = () => -new Date().getTimezoneOffset();

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

export function HabitCard({ run, onPick }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false); // 「목표 달성」 표시를 눌러 펼친 상세

  useEffect(() => {
    let alive = true; // 응답이 오기 전에 화면을 떠나면 상태를 바꾸지 않게
    run({ mode: 'habit', tz_offset_min: tzOffsetMin() }).then(({ result }) => {
      if (alive && result) setData(result);
    });
    return () => {
      alive = false;
    };
  }, [run]);

  const changeGoal = async (value) => {
    setError('');
    const { result, error: err } = await run({
      mode: 'set_goal',
      goal_days: value === '' ? null : Number(value),
      tz_offset_min: tzOffsetMin(),
    });
    if (result) setData(result);
    if (err) setError(err);
  };

  if (!data) return null;
  const { goal_days: goal, week_days: weekDays, streak, best_streak: best } = data;
  const met = goal !== null && weekDays >= goal;

  return (
    <section data-testid="brain-check-habit" className="rounded-2xl border border-slate-200 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">이번 주</h2>
          <p data-testid="brain-check-habit-week" className="mt-1 text-sm text-slate-600">
            {goal !== null ? `목표 ${goal}일 중 ${weekDays}일` : `${weekDays}일 연습했어요`}
            {met && (
              // 눌러서 펼치는 버튼이라 aria-expanded로 열림 상태를 화면 읽기 프로그램에도 알려 줍니다.
              <button
                type="button"
                data-testid="brain-check-habit-met"
                aria-expanded={open}
                aria-controls="brain-check-habit-detail"
                onClick={() => setOpen((v) => !v)}
                className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-200"
              >
                ✓ 목표 달성 {open ? '▴' : '▾'}
              </button>
            )}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          주간 목표
          <select
            data-testid="brain-check-habit-goal"
            value={goal ?? ''}
            onChange={(e) => changeGoal(e.target.value)}
            className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
          >
            <option value="">없음</option>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {n}일
              </option>
            ))}
          </select>
        </label>
      </div>

      <ol className="mt-4 grid grid-cols-7 gap-1.5" aria-label="이번 주 연습한 날">
        {data.this_week.map((d, i) => {
          const done = d.games > 0;
          const isToday = d.date === data.today;
          return (
            <li
              key={d.date}
              data-testid={`brain-check-habit-day-${i}`}
              data-done={done}
              title={done ? `${d.games}판` : '연습 안 함'}
              className={`flex flex-col items-center rounded-lg py-2 text-xs ${
                done ? 'bg-indigo-600 font-semibold text-white' : 'bg-slate-100 text-slate-500'
              } ${isToday ? 'ring-2 ring-indigo-300 ring-offset-1' : ''}`}
            >
              <span>{WEEKDAYS[i]}</span>
              {/* 색만으로 구분하지 않도록 연습한 날에는 판 수도 적습니다. */}
              <span className="mt-0.5">{done ? `${d.games}판` : isToday ? '오늘' : '·'}</span>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-700">
        <span data-testid="brain-check-habit-streak">
          {streak > 0 ? (
            <>
              <strong className="text-indigo-700">{streak}일</strong> 연속
            </>
          ) : (
            '오늘 한 판으로 연속 기록을 시작해 보세요'
          )}
        </span>
        {best > 0 && <span className="text-slate-500">최고 {best}일</span>}
        {goal !== null && <RecentWeeks weeks={data.recent_weeks} goal={goal} />}
      </div>
      {met && open && <MetDetail data={data} />}
      <RecommendLine rec={data.recommend} onPick={onPick} />
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
    </section>
  );
}

// 목표 달성 상세: 이번 주 요일별 판 수와 최근 8주 기록. 이미 받은 habit 응답만으로 그려서 서버를 다시 부르지 않습니다.
function MetDetail({ data }) {
  const played = data.this_week.map((d, i) => [WEEKDAYS[i], d.games]).filter(([, n]) => n > 0);
  const total = played.reduce((sum, [, n]) => sum + n, 0);
  const metWeeks = data.recent_weeks.filter((w) => w.met).length;
  return (
    <div
      id="brain-check-habit-detail"
      data-testid="brain-check-habit-detail"
      className="mt-4 rounded-xl bg-emerald-50/70 px-4 py-3 text-sm text-slate-700"
    >
      <p className="font-semibold text-emerald-800">
        이번 주 목표 {data.goal_days}일을 채웠어요 · {data.week_days}일 동안 {total}판
      </p>
      <p data-testid="brain-check-habit-detail-days" className="mt-1 text-slate-600">
        {played.map(([day, n]) => `${day} ${n}판`).join(' · ')}
      </p>
      <table className="mt-3 w-full text-xs">
        <caption className="mb-1 text-left text-slate-500">
          최근 8주 중 {metWeeks}주 달성 (목표 {data.goal_days}일 기준)
        </caption>
        <thead>
          <tr className="border-b border-emerald-200 text-left text-slate-500">
            <th className="py-1 font-medium">주 시작일</th>
            <th className="py-1 font-medium">연습한 날</th>
            <th className="py-1 text-right font-medium">달성</th>
          </tr>
        </thead>
        <tbody>
          {[...data.recent_weeks].reverse().map((w) => (
            <tr key={w.week_start} className="border-b border-emerald-100 last:border-0">
              <td className="py-1">{w.week_start.slice(5).replace('-', '/')}</td>
              <td className="py-1">{w.days}일</td>
              <td className="py-1 text-right">{w.met ? '✓ 달성' : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// 오늘의 추천 게임 (§16). 어떤 게임을 권할지는 서버가 횟수·날짜로 정하고, 화면은 이유를 문장으로 바꿔 보여 줍니다.
const RECOMMEND_REASON = {
  new: () => '아직 안 해 봤어요',
  rest: (r) => `${r.days}일 동안 안 했어요`,
  less: (r) => `최근 2주에 ${r.count}판만 했어요`,
};

function RecommendLine({ rec, onPick }) {
  if (rec === undefined) return null;
  if (rec === null) {
    return (
      <p data-testid="brain-check-recommend" className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600">
        오늘은 6개 게임을 모두 했어요. 수고했어요!
      </p>
    );
  }
  const info = GAME_INFO[rec.game];
  return (
    <div
      data-testid="brain-check-recommend"
      data-game={rec.game}
      className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 pt-3 text-sm"
    >
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">오늘의 추천</span>
      <span className="flex-1 text-slate-700">
        <strong>{info.title}</strong>({info.skill}) — {RECOMMEND_REASON[rec.reason](rec)}
      </span>
      <button
        type="button"
        data-testid="brain-check-recommend-go"
        // 바로 시작하지 않고 안내 화면으로: 게임을 고를 때와 같은 흐름이라 규칙을 먼저 볼 수 있습니다.
        onClick={() => onPick(rec.game, rec.level ?? undefined)}
        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
      >
        해 보기
      </button>
    </div>
  );
}

function RecentWeeks({ weeks, goal }) {
  const metCount = weeks.filter((w) => w.met).length;
  return (
    <span className="flex items-center gap-2 text-slate-500">
      최근 8주 {metCount}번 달성
      <span className="flex gap-1" aria-hidden="true">
        {weeks.map((w) => (
          <span
            key={w.week_start}
            title={`${w.week_start} 주: ${w.days}일`}
            className={`h-3 w-3 rounded-sm ${w.met ? 'bg-emerald-500' : 'bg-slate-200'}`}
          />
        ))}
      </span>
      {/* 작은 칸은 화면 읽기 프로그램이 읽지 못하므로 같은 내용을 표로도 둡니다. */}
      <table className="sr-only">
        <caption>최근 8주 연습한 날 (목표 {goal}일)</caption>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.week_start}>
              <th scope="row">{w.week_start} 주</th>
              <td>{w.days}일</td>
              <td>{w.met ? '달성' : '미달성'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </span>
  );
}

// 결과 화면 위 한 줄: 오늘 첫 판을 끝냈을 때만 띄웁니다(두 번째 판부터는 반복이라 생략).
export function TodayNote({ run }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let alive = true;
    run({ mode: 'habit', tz_offset_min: tzOffsetMin() }).then(({ result }) => {
      if (alive && result) setData(result);
    });
    return () => {
      alive = false;
    };
  }, [run]);
  if (!data || data.today_games !== 1) return null;
  return (
    <p
      data-testid="brain-check-today-note"
      className="mb-4 rounded-xl bg-emerald-50 px-4 py-2.5 text-center text-sm font-semibold text-emerald-800"
    >
      오늘 연습 완료 · {data.streak}일 연속
    </p>
  );
}
