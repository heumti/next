import { useState } from 'react';
import FortuneResult from './FortuneResult';
import { PeriodPicker, periodLabel } from './PeriodViews';
import { RememberBirthday, Twinkle, useRemembered } from './BirthShared';

// 2월은 29일까지 고를 수 있게 둡니다 (윤년 생일). 서버도 같은 규칙으로 없는 날짜를 막습니다.
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// 고르는 즉시 별자리를 미리 보여 주려고 화면에도 경계표를 둔다. 결과(운세)는 서버가 같은 표로 다시 정한다.
// 백엔드 zodiac.py의 SIGNS와 같아야 한다 → tests/apps/test_daily_pause.py가 두 표를 비교한다.
// [key, 이름, 기호, 시작 월, 시작 일, 기간]
const SIGNS = [
  ['capricorn', '염소자리', '♑', 12, 25, '12/25~1/19'],
  ['aquarius', '물병자리', '♒', 1, 20, '1/20~2/18'],
  ['pisces', '물고기자리', '♓', 2, 19, '2/19~3/20'],
  ['aries', '양자리', '♈', 3, 21, '3/21~4/19'],
  ['taurus', '황소자리', '♉', 4, 20, '4/20~5/20'],
  ['gemini', '쌍둥이자리', '♊', 5, 21, '5/21~6/21'],
  ['cancer', '게자리', '♋', 6, 22, '6/22~7/22'],
  ['leo', '사자자리', '♌', 7, 23, '7/23~8/22'],
  ['virgo', '처녀자리', '♍', 8, 23, '8/23~9/23'],
  ['libra', '천칭자리', '♎', 9, 24, '9/24~10/22'],
  ['scorpio', '전갈자리', '♏', 10, 23, '10/23~11/22'],
  ['sagittarius', '사수자리', '♐', 11, 23, '11/23~12/24'],
];

function findSign(month, day) {
  const key = month * 100 + day; // 3월 14일 → 314: 숫자 크기가 곧 날짜 순서
  let found = SIGNS[0];
  for (const s of SIGNS.slice(1)) if (key >= s[3] * 100 + s[4]) found = s;
  if (key >= 1225) found = SIGNS[0];
  return found;
}

const chip = (on) =>
  `rounded-lg border text-sm transition ${
    on ? 'border-violet-500 bg-violet-50 font-semibold text-violet-700' : 'border-slate-200 text-slate-600 hover:border-violet-300'
  }`;

export default function ZodiacTab({ run, owner }) {
  const [month, setMonth] = useState(0);
  const [day, setDay] = useState(0);
  const { remembered, setRemembered, remember } = useRemembered('zodiac', owner, (saved) => {
    if (month || day) return; // 이미 고르기 시작했으면 덮어쓰지 않는다
    setMonth(saved.month ?? 0);
    setDay(saved.day ?? 0);
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [period, setPeriod] = useState('day');
  const [offset, setOffset] = useState(0);
  // 마지막으로 운세를 본 생일. 기간 단추를 바꾸면 생일을 다시 고르지 않고 이 값으로 다시 묻는다.
  const [asked, setAsked] = useState(null);

  const maxDay = month ? DAYS_IN_MONTH[month - 1] : 31;
  const sign = month && day ? findSign(month, day) : null;

  const pickMonth = (m) => {
    setMonth(m);
    // 31일을 고른 뒤 30일까지인 달로 바꾸면 없는 날짜가 되므로 일을 비웁니다.
    if (day > DAYS_IN_MONTH[m - 1]) setDay(0);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!sign) return;
    remember({ month, day });
    await ask({ mode: 'zodiac', birth_month: month, birth_day: day }, period, offset);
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

  return (
    <div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl bg-violet-50 px-4 py-3">
          <span aria-hidden="true" className="text-2xl leading-none">🌙</span>
          <p className="text-sm text-violet-900">
            생일을 알려 주시면 오늘 별이 건네는 이야기를 읽어 드릴게요.
            <span className="block text-xs text-violet-700/80">생일은 운세를 계산하는 데만 쓰고 서버에 저장하지 않아요.</span>
          </p>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">태어난 달</legend>
          <div className="grid grid-cols-6 gap-1.5">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <button
                key={m}
                type="button"
                data-testid={`daily-pause-zodiac-month-${m}`}
                aria-pressed={month === m}
                onClick={() => pickMonth(m)}
                className={`${chip(month === m)} py-2`}
              >
                {m}월
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">태어난 날</legend>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: maxDay }, (_, i) => i + 1).map((d) => (
              <button
                key={d}
                type="button"
                data-testid={`daily-pause-zodiac-day-${d}`}
                aria-pressed={day === d}
                onClick={() => setDay(d)}
                className={`${chip(day === d)} py-1.5`}
              >
                {d}
              </button>
            ))}
          </div>
        </fieldset>

        <div
          data-testid="daily-pause-zodiac-preview"
          aria-live="polite"
          className={`rounded-xl px-4 py-3 text-sm ${sign ? 'bg-white ring-1 ring-violet-200' : 'bg-slate-50 text-slate-400'}`}
        >
          {sign ? (
            <span className="text-slate-800">
              <span className="mr-2 text-xl text-violet-600" aria-hidden="true">{sign[2]}</span>
              <b>{month}월 {day}일</b> · {sign[1]} <span className="text-xs text-slate-400">({sign[5]})</span>
            </span>
          ) : (
            '달과 날을 고르면 별자리가 보여요'
          )}
        </div>

        <RememberBirthday checked={remembered} onChange={setRemembered} testid="daily-pause-zodiac-remember" />

        <PeriodPicker prefix="zodiac" period={period} offset={offset} onChange={changePeriod} disabled={loading} />

        <button
          type="submit"
          data-testid="daily-pause-zodiac-submit"
          disabled={loading || !sign}
          className="w-full rounded-xl bg-violet-600 py-3 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-40"
        >
          {loading ? <Twinkle label="별을 읽는 중" /> : sign ? `${sign[1]}의 ${periodLabel(period, offset)} 읽기` : '달과 날을 골라 주세요'}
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
            <span className="mr-1">{result.sign.symbol}</span>
            {result.sign.name}
            <span className="ml-2 text-xs font-normal text-slate-400">{result.sign.period}</span>
          </p>
        </FortuneResult>
      )}
    </div>
  );
}
