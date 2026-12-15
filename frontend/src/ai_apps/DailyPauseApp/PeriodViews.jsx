// 운세 기간 3단계(설계서 §14): 기간 고르는 단추, 주간 막대, 월간 달력.
// 점수·좋은 날은 모두 서버가 정해 보내고, 화면은 그리기만 한다 (주간 수요일 점수 = 수요일의 오늘 운세 점수).

const PERIODS = [
  ['day', '오늘'],
  ['week', '이번 주'],
  ['month', '이번 달'],
];

// 백엔드 saju.py의 _RELATIONS 이름과 같다. 날짜 칸에는 key만 오므로 화면에서 이름으로 바꾼다.
const RELATION_LABELS = {
  same: '같은 기운의 날',
  supported: '도움을 받는 날',
  giving: '기운을 나누는 날',
  leading: '내가 이끄는 날',
  resting: '쉬어 가는 날',
};

export function periodLabel(period, offset) {
  if (period === 'day') return '오늘';
  return `${offset ? '다음' : '이번'} ${period === 'week' ? '주' : '달'}`;
}

const seg = (on) =>
  `flex-1 rounded-lg py-1.5 text-sm transition ${
    on ? 'bg-white font-semibold text-violet-700 shadow-sm' : 'text-slate-500 hover:text-violet-600'
  }`;

export function PeriodPicker({ prefix, period, offset, onChange, disabled }) {
  return (
    <div className="space-y-1.5">
      <div role="group" aria-label="운세 기간" className="flex gap-1 rounded-xl bg-slate-100 p-1">
        {PERIODS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            data-testid={`daily-pause-${prefix}-period-${k}`}
            aria-pressed={period === k}
            disabled={disabled}
            onClick={() => onChange(k, 0)}
            className={seg(period === k)}
          >
            {label}
          </button>
        ))}
      </div>
      {period !== 'day' && (
        <div role="group" aria-label="이번 또는 다음" className="flex justify-end gap-1 text-xs">
          {[0, 1].map((n) => (
            <button
              key={n}
              type="button"
              data-testid={`daily-pause-${prefix}-offset-${n}`}
              aria-pressed={offset === n}
              disabled={disabled}
              onClick={() => onChange(period, n)}
              className={`rounded-full border px-3 py-1 transition ${
                offset === n ? 'border-violet-400 bg-violet-50 text-violet-700' : 'border-slate-200 text-slate-500 hover:border-violet-300'
              }`}
            >
              {periodLabel(period, n)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;

// 총운 2~5점을 진하기 4단계로. 1점은 서버가 만들지 않는다(fortune_seed.py).
const CELL = {
  2: 'bg-slate-100 text-slate-500',
  3: 'bg-violet-100 text-violet-800',
  4: 'bg-violet-300 text-violet-950',
  5: 'bg-violet-500 text-white',
};

function DayMarks({ result }) {
  const best = result.best_days.map(md).join(', ');
  const rest = result.rest_days.map(md).join(', ');
  return (
    <div className="mt-3 space-y-1 text-xs">
      <p>
        <span className="mr-1 rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">힘내기 좋은 날</span>
        <span data-testid={`daily-pause-${result.mode}-best-days`} className="text-slate-700">{best}</span>
      </p>
      <p>
        <span className="mr-1 rounded bg-sky-100 px-1.5 py-0.5 font-medium text-sky-800">쉬어 가기 좋은 날</span>
        <span className="text-slate-700">{rest}</span>
      </p>
    </div>
  );
}

function WeekBars({ result }) {
  const best = new Set(result.best_days);
  const rest = new Set(result.rest_days);
  return (
    <div data-testid={`daily-pause-${result.mode}-week`}>
      <div className="flex items-end gap-1.5" style={{ height: 112 }}>
        {result.days.map((d) => {
          const isToday = d.date === result.date;
          const color = best.has(d.date) ? 'bg-amber-400' : rest.has(d.date) ? 'bg-sky-300' : 'bg-violet-300';
          return (
            <div
              key={d.date}
              data-testid={`daily-pause-${result.mode}-day-${d.date}`}
              className="flex h-full flex-1 flex-col items-center justify-end gap-1"
              title={`${md(d.date)} 총운 ${d.overall}점${d.relation_key ? ` · ${RELATION_LABELS[d.relation_key]}` : ''}`}
            >
              <span className="text-[10px] text-slate-500">{d.overall}</span>
              {/* 막대 높이 = 총운. 2점도 보이도록 바닥을 깔고 시작한다. */}
              <div className={`w-full rounded-t-md ${color}`} style={{ height: `${d.overall * 13}px` }} />
              <span className={`text-xs ${isToday ? 'font-bold text-violet-700' : 'text-slate-600'}`}>{d.weekday}</span>
              <span className={`text-[10px] ${isToday ? 'font-bold text-violet-700' : 'text-slate-400'}`}>
                {isToday ? '오늘' : Number(d.date.slice(8, 10))}
              </span>
            </div>
          );
        })}
      </div>
      <DayMarks result={result} />
    </div>
  );
}

function MonthCalendar({ result }) {
  const best = new Set(result.best_days);
  const rest = new Set(result.rest_days);
  // 1일이 무슨 요일인지만큼 앞을 비운다 (달력은 월요일부터 시작: 주간 운세와 같은 기준).
  const lead = '월화수목금토일'.indexOf(result.days[0].weekday);
  return (
    // 넓은 화면에서 정사각형 칸이 너무 커지지 않게 폭을 제한한다.
    <div data-testid={`daily-pause-${result.mode}-month`} className="mx-auto max-w-xs">
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-400">
        {'월화수목금토일'.split('').map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`e${i}`} />
        ))}
        {result.days.map((d) => {
          const isToday = d.date === result.date;
          const mark = best.has(d.date) ? '★' : rest.has(d.date) ? '☾' : '';
          return (
            <div
              key={d.date}
              data-testid={`daily-pause-${result.mode}-day-${d.date}`}
              title={`${md(d.date)} 총운 ${d.overall}점${d.relation_key ? ` · ${RELATION_LABELS[d.relation_key]}` : ''}`}
              className={`relative flex aspect-square items-center justify-center rounded-md text-xs ${CELL[d.overall] ?? CELL[3]} ${
                isToday ? 'ring-2 ring-violet-700 ring-offset-1' : ''
              }`}
            >
              {Number(d.date.slice(8, 10))}
              {mark && <span className={`absolute right-0.5 top-0 text-[9px] ${mark === '★' ? 'text-amber-500' : 'text-sky-600'}`}>{mark}</span>}
            </div>
          );
        })}
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
        <span>총운</span>
        {[2, 3, 4, 5].map((v) => (
          <span key={v} className="flex items-center gap-1">
            <span className={`inline-block h-3 w-3 rounded ${CELL[v]}`} /> {v}
          </span>
        ))}
        <span className="text-amber-500">★ 힘내기</span>
        <span className="text-sky-600">☾ 쉬어 가기</span>
      </p>
      <DayMarks result={result} />
    </div>
  );
}

function RelationCounts({ result }) {
  const items = Object.entries(result.relation_counts).sort((a, b) => b[1] - a[1]);
  if (!items.length) return null;
  return (
    <div data-testid={`daily-pause-${result.mode}-relations`} className="mt-3 flex flex-wrap gap-1.5 text-xs">
      {items.map(([k, n]) => (
        <span key={k} className="rounded-full border border-violet-200 bg-white px-2.5 py-0.5 text-violet-800">
          {RELATION_LABELS[k] ?? k} {n}일
        </span>
      ))}
    </div>
  );
}

export function PeriodChart({ result }) {
  if (!result.period || result.period === 'day') return null;
  return (
    <div className="mt-4 rounded-lg bg-white/70 p-3 ring-1 ring-violet-100">
      {result.period === 'week' ? <WeekBars result={result} /> : <MonthCalendar result={result} />}
      <RelationCounts result={result} />
    </div>
  );
}
