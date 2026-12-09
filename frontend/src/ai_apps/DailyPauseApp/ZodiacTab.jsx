import { useState } from 'react';
import FortuneResult from './FortuneResult';

// 2월은 29일까지 고를 수 있게 둡니다 (윤년 생일). 서버도 같은 규칙으로 없는 날짜를 막습니다.
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export default function ZodiacTab({ run }) {
  const [month, setMonth] = useState('');
  const [day, setDay] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const maxDay = month ? DAYS_IN_MONTH[Number(month) - 1] : 31;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    const res = await run({ mode: 'zodiac', birth_month: Number(month), birth_day: Number(day) });
    setLoading(false);
    if (res.error) setError(res.error);
    else setResult(res.result);
  };

  return (
    <div>
      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
        <label className="text-sm text-slate-600">
          태어난 월
          <select
            data-testid="daily-pause-zodiac-month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              // 31일을 고른 뒤 30일까지인 달로 바꾸면 없는 날짜가 되므로 일을 비웁니다.
              if (day && Number(day) > DAYS_IN_MONTH[Number(e.target.value) - 1]) setDay('');
            }}
            className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">월</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}월
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-slate-600">
          태어난 일
          <select
            data-testid="daily-pause-zodiac-day"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">일</option>
            {Array.from({ length: maxDay }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}일
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          data-testid="daily-pause-zodiac-submit"
          disabled={loading || !month || !day}
          className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {loading ? '별을 읽는 중...' : '오늘의 운세 보기'}
        </button>
      </form>
      <p className="mt-2 text-xs text-slate-400">생일은 운세를 계산하는 데만 쓰고 저장하지 않아요.</p>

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
