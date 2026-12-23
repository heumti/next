import { useState } from 'react';
import FortuneResult from './FortuneResult';
import { PeriodPicker, periodLabel } from './PeriodViews';
import { RememberBirthday, Twinkle, useRemembered } from './BirthShared';

// 서버 스키마와 같은 범위: 1900-01-01 ~ 오늘(한국 날짜)
const MIN_YEAR = 1900;
const todayKst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysIn = (y, m) => (m === 2 && (!y || isLeap(y)) ? 29 : DAYS_IN_MONTH[m - 1]);
const pad = (n) => String(n).padStart(2, '0');

// 12시진. 서버에는 각 시진의 대표 시각(자시 0시, 축시 2시 … 해시 22시)을 보낸다:
// 서버의 hour_pillar가 ((시각+1)//2)%12로 시진을 정하므로 2×번호를 보내면 늘 그 시진이 된다 → 계약은 그대로다.
const SIJIN = [
  ['子', '자시', '🐭', '23~01시'],
  ['丑', '축시', '🐮', '01~03시'],
  ['寅', '인시', '🐯', '03~05시'],
  ['卯', '묘시', '🐰', '05~07시'],
  ['辰', '진시', '🐲', '07~09시'],
  ['巳', '사시', '🐍', '09~11시'],
  ['午', '오시', '🐴', '11~13시'],
  ['未', '미시', '🐑', '13~15시'],
  ['申', '신시', '🐵', '15~17시'],
  ['酉', '유시', '🐔', '17~19시'],
  ['戌', '술시', '🐶', '19~21시'],
  ['亥', '해시', '🐷', '21~23시'],
];

const selectCls = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-violet-500 focus:outline-none';

export default function SajuTab({ run, owner }) {
  const [year, setYear] = useState(0);
  const [month, setMonth] = useState(0);
  const [day, setDay] = useState(0);
  const [sijin, setSijin] = useState(-1); // -1 = 모름
  const { remembered, setRemembered, remember } = useRemembered('saju', owner, (saved) => {
    if (year || month || day) return; // 이미 고르기 시작했으면 덮어쓰지 않는다
    setYear(saved.year ?? 0);
    setMonth(saved.month ?? 0);
    setDay(saved.day ?? 0);
    setSijin(saved.sijin ?? -1);
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [period, setPeriod] = useState('day');
  const [offset, setOffset] = useState(0);
  // 마지막으로 운세를 본 생일. 기간 단추를 바꾸면 생일을 다시 고르지 않고 이 값으로 다시 묻는다.
  const [asked, setAsked] = useState(null);

  const today = todayKst();
  const thisYear = Number(today.slice(0, 4));
  const birthDate = year && month && day ? `${year}-${pad(month)}-${pad(day)}` : '';
  const future = birthDate && birthDate > today;
  const ready = birthDate && !future;

  // 2월 29일을 고른 뒤 윤년이 아닌 해로 바꾸는 경우처럼, 없는 날짜가 되면 일을 비운다.
  const fixDay = (y, m) => {
    if (m && day > daysIn(y, m)) setDay(0);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!ready) return;
    remember({ year, month, day, sijin });
    await ask({ mode: 'saju', birth_date: birthDate, birth_hour: sijin < 0 ? null : sijin * 2 }, period, offset);
  };

  const ask = async (birth, p, o) => {
    setLoading(true);
    setError('');
    setAsked(birth);
    const res = await run({ ...birth, period: p, offset: o });
    setLoading(false);
    if (res.error) setError(res.error);
    else setResult(res.result);
  };

  const changePeriod = (p, o) => {
    setPeriod(p);
    setOffset(o);
    if (asked) ask(asked, p, o); // 이미 결과를 봤다면 같은 생일로 바로 다시 보여 준다
  };

  const s = sijin >= 0 ? SIJIN[sijin] : null;

  return (
    <div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl bg-violet-50 px-4 py-3">
          <span aria-hidden="true" className="text-2xl leading-none">☯️</span>
          <p className="text-sm text-violet-900">
            태어난 날과 시의 기운으로 오늘의 흐름을 살펴봐요.
            <span className="block text-xs text-violet-700/80">
              일주(태어난 날의 기운)와 시주(태어난 시의 기운)로 봐요. 생년월일은 계산에만 쓰고 저장하지 않아요.
            </span>
          </p>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">생년월일 (양력)</legend>
          <div className="flex gap-2">
            <select
              data-testid="daily-pause-saju-year"
              aria-label="태어난 해"
              value={year || ''}
              onChange={(e) => {
                const y = Number(e.target.value);
                setYear(y);
                fixDay(y, month);
              }}
              className={`${selectCls} flex-[1.4]`}
            >
              <option value="">년</option>
              {Array.from({ length: thisYear - MIN_YEAR + 1 }, (_, i) => thisYear - i).map((y) => (
                <option key={y} value={y}>
                  {y}년
                </option>
              ))}
            </select>
            <select
              data-testid="daily-pause-saju-month"
              aria-label="태어난 달"
              value={month || ''}
              onChange={(e) => {
                const m = Number(e.target.value);
                setMonth(m);
                fixDay(year, m);
              }}
              className={`${selectCls} flex-1`}
            >
              <option value="">월</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {m}월
                </option>
              ))}
            </select>
            <select
              data-testid="daily-pause-saju-day"
              aria-label="태어난 날"
              value={day || ''}
              onChange={(e) => setDay(Number(e.target.value))}
              className={`${selectCls} flex-1`}
            >
              <option value="">일</option>
              {Array.from({ length: month ? daysIn(year, month) : 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}일
                </option>
              ))}
            </select>
          </div>
          <p className="mt-1 text-xs text-slate-400">음력 생일은 양력으로 바꿔 넣어 주세요.</p>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">
            태어난 시 <span className="font-normal text-slate-400">(선택 · 모르면 일주만 봐요)</span>
          </legend>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {[...SIJIN.map((x, i) => [i, x]), [-1, null]].map(([i, x]) => (
              <button
                key={i}
                type="button"
                data-testid={`daily-pause-saju-sijin-${i < 0 ? 'unknown' : i}`}
                aria-pressed={sijin === i}
                onClick={() => setSijin(i)}
                className={`rounded-lg border px-2 py-2 text-left text-xs leading-snug transition ${
                  sijin === i ? 'border-violet-500 bg-violet-50 text-violet-800' : 'border-slate-200 text-slate-600 hover:border-violet-300'
                }`}
              >
                {x ? (
                  <>
                    <span className="text-sm font-semibold">
                      <span aria-hidden="true">{x[2]} </span>
                      {x[0]} {x[1]}
                    </span>
                    <span className="block text-[11px] text-slate-400">{x[3]}</span>
                  </>
                ) : (
                  <>
                    <span className="text-sm font-semibold">모름</span>
                    <span className="block text-[11px] text-slate-400">시주 없이 봐요</span>
                  </>
                )}
              </button>
            ))}
          </div>
        </fieldset>

        <div
          data-testid="daily-pause-saju-preview"
          aria-live="polite"
          className={`rounded-xl px-4 py-3 text-sm ${ready ? 'bg-white text-slate-800 ring-1 ring-violet-200' : 'bg-slate-50 text-slate-400'}`}
        >
          {future
            ? '오늘 이후의 날짜는 고를 수 없어요.'
            : ready
              ? `${year}년 ${month}월 ${day}일${s ? `, ${s[1]}(${s[3]})` : ''}에 태어난 당신의 ${periodLabel(period, offset)}`
              : '생년월일을 골라 주세요'}
        </div>

        <RememberBirthday checked={remembered} onChange={setRemembered} testid="daily-pause-saju-remember" />

        <PeriodPicker prefix="saju" period={period} offset={offset} onChange={changePeriod} disabled={loading} />

        <button
          type="submit"
          data-testid="daily-pause-saju-submit"
          disabled={loading || !ready}
          className="w-full rounded-xl bg-violet-600 py-3 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-40"
        >
          {loading ? <Twinkle label="기운을 살피는 중" /> : `${periodLabel(period, offset)}의 기운 살피기`}
        </button>
      </form>

      {error && (
        <p data-testid="daily-pause-error" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
      {result && (
        <FortuneResult result={result}>
          <p className="text-lg font-semibold text-slate-900">
            {result.day_pillar.hanja}
            <span className="ml-1 text-base font-normal text-slate-600">({result.day_pillar.hangul}) 일주</span>
          </p>
          <p className="mt-1 text-sm text-slate-700">
            {result.day_pillar.stem_element} · {result.day_pillar.yin_yang} — {result.day_pillar.image}
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {result.day_pillar.keywords.map((k) => (
              <span key={k} className="rounded-full bg-violet-100 text-violet-700 px-2 py-0.5 text-xs">
                {k}
              </span>
            ))}
          </div>
          {result.hour_pillar && (
            <p className="mt-2 text-xs text-slate-500">
              시주 {result.hour_pillar.hanja}({result.hour_pillar.hangul}) · {result.hour_pillar.time_range}
            </p>
          )}
          {/* 주간·월간에서는 날짜별 관계를 달력·막대 아래에 따로 보여 주므로 오늘 일진 줄은 일간에만 둔다. */}
          {(!result.period || result.period === 'day') && (
          <p className="mt-3 text-sm text-slate-700">
            오늘의 일진 {result.today_pillar.hanja}({result.today_pillar.hangul}) ·{' '}
            <b className="text-violet-700">{result.relation.label}</b>
            <span className="block text-xs text-slate-500 mt-0.5">{result.relation.description}</span>
          </p>
          )}
        </FortuneResult>
      )}
    </div>
  );
}
