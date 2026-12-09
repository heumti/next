import { useEffect, useState } from 'react';
import TarotCard from './TarotCard';

const TOPICS = [
  { key: 'today', label: '오늘 하루' },
  { key: 'work', label: '일' },
  { key: 'relation', label: '관계' },
];
const SPREADS = [
  { key: 'one', label: '오늘의 한 장' },
  { key: 'three', label: '세 장 흐름 (지금·조언·흐름)' },
];

function Choice({ items, value, onChange, testPrefix }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={value === item.key}
          data-testid={`${testPrefix}-${item.key}`}
          onClick={() => onChange(item.key)}
          className={`rounded-full border px-4 py-1.5 text-sm transition ${
            value === item.key
              ? 'border-violet-500 bg-violet-50 text-violet-700 font-medium'
              : 'border-slate-200 text-slate-600 hover:border-slate-300'
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export default function TarotTab({ run }) {
  const [topic, setTopic] = useState('today');
  const [spread, setSpread] = useState('one');
  const [result, setResult] = useState(null);
  const [flipped, setFlipped] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // 결과가 오면 뒷면으로 먼저 그린 뒤 다음 틈에 뒤집습니다. 처음부터 앞면이면 애니메이션이 보이지 않기 때문입니다.
  useEffect(() => {
    if (!result) return undefined;
    setFlipped(false);
    const timer = setTimeout(() => setFlipped(true), 60);
    return () => clearTimeout(timer);
  }, [result]);

  // 주제나 방식을 바꾸면 이전 카드는 다른 질문의 답이므로 지웁니다.
  const change = (setter) => (value) => {
    setter(value);
    setResult(null);
  };

  const draw = async () => {
    setLoading(true);
    setError('');
    const res = await run({ mode: 'tarot', spread, topic });
    setLoading(false);
    if (res.error) setError(res.error);
    else setResult(res.result);
  };

  return (
    <div>
      <div className="space-y-3">
        <div>
          <p className="mb-1.5 text-sm text-slate-600">무엇이 궁금한가요?</p>
          <Choice items={TOPICS} value={topic} onChange={change(setTopic)} testPrefix="daily-pause-tarot-topic" />
        </div>
        <div>
          <p className="mb-1.5 text-sm text-slate-600">몇 장을 볼까요?</p>
          <Choice items={SPREADS} value={spread} onChange={change(setSpread)} testPrefix="daily-pause-tarot-spread" />
        </div>
        <button
          type="button"
          data-testid="daily-pause-tarot-draw"
          onClick={draw}
          disabled={loading}
          className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {loading ? '카드를 섞는 중...' : '카드 뒤집기'}
        </button>
        <p className="text-xs text-slate-400">오늘 같은 주제로 다시 뽑아도 같은 카드가 나와요. 내일 새로 섞여요.</p>
      </div>

      {error && (
        <p data-testid="daily-pause-error" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}

      {result && (
        <div data-testid="daily-pause-tarot-result" className="mt-6 rounded-xl border border-violet-100 bg-violet-50/40 p-5">
          <p className="text-xs text-slate-400 mb-4">
            {result.date} 기준 · 주제: {result.topic_label}
          </p>

          <div className="flex flex-wrap justify-center gap-4">
            {result.cards.map((card, i) => (
              <TarotCard key={card.key} card={card} flipped={flipped} index={i} />
            ))}
          </div>

          {/* 카드 설명과 풀이는 카드가 다 뒤집힌 뒤 보이도록 살짝 늦게 나타냅니다. */}
          <div
            className={`transition-opacity duration-500 motion-reduce:transition-none ${flipped ? 'opacity-100' : 'opacity-0'}`}
            style={{ transitionDelay: flipped ? `${result.cards.length * 250 + 400}ms` : '0ms' }}
          >
            <ul className="mt-5 space-y-2 text-sm">
              {result.cards.map((card) => (
                <li key={card.key} className="rounded-lg bg-white border border-slate-200 px-4 py-3">
                  <p className="font-medium text-slate-900">
                    <span className="mr-2 text-xs text-violet-600">{card.position_label}</span>
                    {card.name}
                    <span className={`ml-2 text-xs ${card.reversed ? 'text-amber-600' : 'text-slate-400'}`}>
                      {card.orientation_label}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{card.keywords.join(' · ')}</p>
                  <p className="mt-1 text-slate-700">{card.meaning}</p>
                </li>
              ))}
            </ul>

            <p data-testid="daily-pause-tarot-message" className="mt-4 text-sm leading-relaxed text-slate-800">
              {result.message}
            </p>
            {result.message_source === 'fallback' && (
              <p className="mt-1 text-xs text-slate-400">AI 문장을 불러오지 못해 기본 문장을 보여 드려요.</p>
            )}
            <p className="mt-4 text-xs text-slate-400">{result.notice}</p>
          </div>
        </div>
      )}
    </div>
  );
}
