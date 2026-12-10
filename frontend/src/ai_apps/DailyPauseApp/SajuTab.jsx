import { useState } from 'react';
import FortuneResult from './FortuneResult';

// 서버 스키마와 같은 범위: 1900-01-01 ~ 오늘(한국 날짜)
const MIN_DATE = '1900-01-01';
const todayKst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

export default function SajuTab({ run }) {
  const [birthDate, setBirthDate] = useState('');
  const [hour, setHour] = useState(''); // '' = 모름
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    const res = await run({
      mode: 'saju',
      birth_date: birthDate,
      birth_hour: hour === '' ? null : Number(hour),
    });
    setLoading(false);
    if (res.error) setError(res.error);
    else setResult(res.result);
  };

  return (
    <div>
      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
        <label className="text-sm text-slate-600">
          생년월일 (양력)
          <input
            type="date"
            data-testid="daily-pause-saju-date"
            value={birthDate}
            min={MIN_DATE}
            max={todayKst()}
            onChange={(e) => setBirthDate(e.target.value)}
            className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm text-slate-600">
          태어난 시각 (선택)
          <select
            data-testid="daily-pause-saju-hour"
            value={hour}
            onChange={(e) => setHour(e.target.value)}
            className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">모름</option>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {h}시
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          data-testid="daily-pause-saju-submit"
          disabled={loading || !birthDate}
          className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {loading ? '기운을 살피는 중...' : '오늘의 운세 보기'}
        </button>
      </form>
      <p className="mt-2 text-xs text-slate-400">
        생년월일은 계산에만 쓰고 저장하지 않아요. 일주(태어난 날의 기운)와 시주(태어난 시각의 기운)로 오늘을 봐요.
      </p>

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
          <p className="mt-3 text-sm text-slate-700">
            오늘의 일진 {result.today_pillar.hanja}({result.today_pillar.hangul}) ·{' '}
            <b className="text-violet-700">{result.relation.label}</b>
            <span className="block text-xs text-slate-500 mt-0.5">{result.relation.description}</span>
          </p>
        </FortuneResult>
      )}
    </div>
  );
}
