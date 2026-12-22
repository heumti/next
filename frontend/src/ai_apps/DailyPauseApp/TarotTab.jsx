import { useEffect, useRef, useState } from 'react';
import CardBack from './CardBack';
import { PeriodPicker, periodLabel } from './PeriodViews';
import TarotCard from './TarotCard';

const TOPICS = [
  { key: 'today', label: '오늘 하루' },
  { key: 'work', label: '일' },
  { key: 'relation', label: '관계' },
];
const SPREADS = [
  { key: 'one', label: '오늘의 한 장', size: 1 },
  { key: 'three', label: '세 장 흐름 (지금·조언·흐름)', size: 3 },
];
const PICK_LABELS = { one: ['오늘'], three: ['지금', '조언', '흐름'] };

// 주간·월간(설계서 §20)에서는 이름만 바꿉니다. 고르는 방법은 오늘 타로와 같습니다.
const PERIOD_TEXT = {
  week: { whole: '한 주 전체', limit: '한 주에 한 번 고를 수 있어요. 주가 바뀌면 새로 섞여요.', renew: '주가 바뀌면 새로 섞여요.' },
  month: { whole: '한 달 전체', limit: '한 달에 한 번 고를 수 있어요. 달이 바뀌면 새로 섞여요.', renew: '달이 바뀌면 새로 섞여요.' },
};
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;

function textsFor(period, offset) {
  if (period === 'day') {
    return { topics: TOPICS, spreads: SPREADS, picks: PICK_LABELS, limit: '하루에 한 번 고를 수 있어요. 내일 새로 섞여요.' };
  }
  const name = periodLabel(period, offset);
  return {
    topics: TOPICS.map((t) => (t.key === 'today' ? { ...t, label: PERIOD_TEXT[period].whole } : t)),
    spreads: [
      { ...SPREADS[0], label: `${name}의 한 장` },
      { ...SPREADS[1], label: '세 장 흐름 (초반·중반·후반)' },
    ],
    picks: { one: [name], three: ['초반', '중반', '후반'] },
    limit: PERIOD_TEXT[period].limit,
  };
}
const DECK_SIZE = 22;
const SHUFFLE_MS = 1300;

// 동작 줄이기 설정을 켠 사용자에게는 섞기 애니메이션을 건너뜁니다(어지러움 방지).
const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function Choice({ items, value, onChange, testPrefix, disabled }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={value === item.key}
          data-testid={`${testPrefix}-${item.key}`}
          onClick={() => onChange(item.key)}
          disabled={disabled}
          className={`rounded-full border px-4 py-1.5 text-sm transition disabled:opacity-50 ${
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

// 섞기 애니메이션: 덱을 두 묶음으로 나눴다가 번갈아 끼워 넣는 모습을 CSS keyframes로 흉내 냅니다.
// keyframes 이름은 다른 앱과 겹치지 않게 dp- 접두사를 붙였습니다.
const SHUFFLE_CSS = `
@keyframes dp-shuffle-left { 0%,100% { transform: translateX(0) } 30%,60% { transform: translateX(-46px) rotate(-6deg) } }
@keyframes dp-shuffle-right { 0%,100% { transform: translateX(0) } 30%,60% { transform: translateX(46px) rotate(6deg) } }
`;

function ShuffleDeck() {
  return (
    <div data-testid="daily-pause-tarot-shuffling" className="flex flex-col items-center py-8">
      <style>{SHUFFLE_CSS}</style>
      <div className="relative h-32 w-20">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="absolute inset-0"
            style={{
              animation: `${i % 2 ? 'dp-shuffle-right' : 'dp-shuffle-left'} ${SHUFFLE_MS / 2}ms ease-in-out ${i * 40}ms 2`,
              top: `${-i * 1.5}px`,
            }}
          >
            <CardBack />
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm text-slate-500">카드를 섞고 있어요...</p>
    </div>
  );
}

// 뒷면 22장을 펼쳐 놓고 고르게 합니다. 넓은 화면은 부채꼴, 좁은 화면은 3줄 격자입니다(2줄이면 카드가 너무 작아 누르기 어렵습니다).
// 부채꼴: 모든 카드를 같은 자리에 겹친 뒤, 카드 아래쪽 먼 점을 축으로 장마다 조금씩 돌립니다.
// 각도는 CSS 변수(--rot)로 넘겨 sm: 이상에서만 적용하므로, 같은 버튼 22개로 두 배치를 모두 처리합니다.
function CardFan({ picks, size, labels, onToggle, disabled }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // 처음에는 모아 둔 채로 그린 뒤 다음 틈에 펼쳐야 펼치는 움직임이 보입니다.
    const timer = setTimeout(() => setOpen(true), 30);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      data-testid="daily-pause-tarot-fan"
      className="grid grid-cols-8 gap-1.5 sm:relative sm:block sm:h-60 sm:mx-auto sm:max-w-xl"
    >
      {Array.from({ length: DECK_SIZE }, (_, i) => {
        const order = picks.indexOf(i);
        const chosen = order >= 0;
        const full = picks.length >= size;
        const angle = open ? -40 + (80 / (DECK_SIZE - 1)) * i : 0;
        return (
          <button
            key={i}
            type="button"
            data-testid={`daily-pause-tarot-slot-${i}`}
            aria-pressed={chosen}
            aria-label={chosen ? `${i + 1}번째 카드, ${labels[order]} 자리로 고름` : `${i + 1}번째 카드`}
            disabled={disabled || (full && !chosen)}
            onClick={() => onToggle(i)}
            style={{
              '--rot': `${angle}deg`,
              '--lift': chosen ? '-22px' : '0px',
              transitionDelay: open ? '0ms' : `${i * 15}ms`,
            }}
            className={`relative aspect-[7/12] rounded-lg transition-[transform,opacity] duration-500 motion-reduce:transition-none
              [transform:translateY(var(--lift))]
              sm:absolute sm:top-6 sm:left-[calc(50%-28px)] sm:w-14 sm:origin-[50%_400%]
              sm:[transform:rotate(var(--rot))_translateY(var(--lift))]
              focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500
              ${full && !chosen ? 'opacity-60' : 'hover:brightness-125'}
              ${chosen ? 'z-10 ring-2 ring-amber-300 ring-offset-1' : ''}`}
          >
            <CardBack />
            {chosen && (
              <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-300 px-1.5 text-[10px] font-bold text-slate-900">
                {labels[order]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default function TarotTab({ run, active }) {
  const [topic, setTopic] = useState('today');
  const [spread, setSpread] = useState('one');
  const [when, setWhen] = useState({ period: 'day', offset: 0 });
  const { period, offset } = when;
  const texts = textsFor(period, offset);
  // 단계: checking(오늘 뽑았는지 확인) → ready → shuffling → picking → result
  const [phase, setPhase] = useState('checking');
  const [picks, setPicks] = useState([]);
  const [result, setResult] = useState(null);
  const [flipped, setFlipped] = useState(false);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);
  const size = SPREADS.find((s) => s.key === spread).size;
  const request = useRef(0);

  // 기간·주제·방식이 바뀔 때마다 "오늘(그 주·그 달) 이미 뽑았는지" 먼저 묻습니다. 뽑았으면 섞기·고르기를 건너뛰고 결과로 갑니다.
  // 탭을 실제로 열었을 때만 묻습니다. 숨겨진 채로 미리 부르면 다른 탭을 쓰는 사람에게 필요 없는 요청이 갑니다.
  const checked = useRef('');
  useEffect(() => {
    const key = `${period}-${offset}-${spread}-${topic}`;
    if (!active || checked.current === key) return;
    checked.current = key;
    const id = ++request.current; // 빠르게 여러 번 바꿨을 때 늦게 온 옛 응답이 화면을 덮지 않게 합니다.
    setPhase('checking');
    setResult(null);
    setPicks([]);
    setError('');
    run({ mode: 'tarot_today', spread, topic, period, offset }).then((res) => {
      if (id !== request.current) return;
      if (res.result?.drawn) {
        setResult(res.result.result);
        setPhase('result');
      } else {
        if (res.error) setError(res.error);
        setPhase('ready');
      }
    });
  }, [active, run, spread, topic, period, offset]);

  // 결과가 오면 뒷면으로 먼저 그린 뒤 다음 틈에 뒤집습니다. 처음부터 앞면이면 애니메이션이 보이지 않기 때문입니다.
  useEffect(() => {
    if (!result) return undefined;
    setFlipped(false);
    const timer = setTimeout(() => setFlipped(true), 60);
    return () => clearTimeout(timer);
  }, [result]);

  const shuffle = () => {
    setPicks([]);
    if (reducedMotion()) {
      setPhase('picking');
      return;
    }
    setPhase('shuffling');
    setTimeout(() => setPhase((p) => (p === 'shuffling' ? 'picking' : p)), SHUFFLE_MS);
  };

  // 다시 누르면 선택 취소. 고른 순서가 곧 지금·조언·흐름 자리입니다.
  const toggle = (slot) =>
    setPicks((prev) =>
      prev.includes(slot) ? prev.filter((p) => p !== slot) : prev.length < size ? [...prev, slot] : prev
    );

  const open = async () => {
    setOpening(true);
    setError('');
    const res = await run({ mode: 'tarot', spread, topic, period, offset, picks });
    setOpening(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setResult(res.result);
    setPhase('result');
  };

  const labels = texts.picks[spread];
  const busy = phase === 'checking' || phase === 'shuffling' || opening;

  return (
    <div>
      <div className="space-y-3">
        <PeriodPicker
          prefix="tarot"
          period={period}
          offset={offset}
          onChange={(p, o) => setWhen({ period: p, offset: o })}
          disabled={opening}
        />
        <div>
          <p className="mb-1.5 text-sm text-slate-600">무엇이 궁금한가요?</p>
          <Choice items={texts.topics} value={topic} onChange={setTopic} testPrefix="daily-pause-tarot-topic" disabled={opening} />
        </div>
        <div>
          <p className="mb-1.5 text-sm text-slate-600">몇 장을 볼까요?</p>
          <Choice items={texts.spreads} value={spread} onChange={setSpread} testPrefix="daily-pause-tarot-spread" disabled={opening} />
        </div>
        {(phase === 'ready' || phase === 'checking') && (
          <button
            type="button"
            data-testid="daily-pause-tarot-shuffle"
            onClick={shuffle}
            disabled={busy}
            className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            카드 섞기
          </button>
        )}
        <p data-testid="daily-pause-tarot-limit" className="text-xs text-slate-400">주제·방식마다 {texts.limit}</p>
      </div>

      {error && (
        <p data-testid="daily-pause-error" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}

      {phase === 'shuffling' && <ShuffleDeck />}

      {phase === 'picking' && (
        <div className="mt-6">
          <p data-testid="daily-pause-tarot-pick-guide" className="mb-6 text-center text-sm text-slate-600">
            마음이 가는 카드를 {size === 1 ? '한 장' : '세 장'} 골라 주세요
            {size === 3 && ` (고른 순서대로 ${labels.join(' · ')})`}
            <span className="ml-2 font-medium text-violet-700">
              {picks.length} / {size}
            </span>
          </p>
          <CardFan picks={picks} size={size} labels={labels} onToggle={toggle} disabled={opening} />
          <div className="mt-6 flex justify-center gap-2">
            <button
              type="button"
              data-testid="daily-pause-tarot-open"
              onClick={open}
              disabled={picks.length !== size || opening}
              className="rounded-lg bg-violet-600 text-white px-5 py-2 text-sm font-medium disabled:opacity-40"
            >
              {opening ? '카드를 여는 중...' : '카드 열기'}
            </button>
          </div>
        </div>
      )}

      {phase === 'result' && result && (
        <div data-testid="daily-pause-tarot-result" className="mt-6 rounded-xl border border-violet-100 bg-violet-50/40 p-5">
          <p className="text-xs text-slate-400 mb-1">
            {result.period === 'day'
              ? `${result.date} 기준`
              : `${result.period_label} (${md(result.range_start)} ~ ${md(result.range_end)})`}{' '}
            · 주제: {result.topic_label}
          </p>
          {result.locked && (
            <p data-testid="daily-pause-tarot-locked" className="mb-4 text-sm text-violet-700">
              {result.period === 'day'
                ? '오늘 이미 뽑은 카드예요. 내일 새로 섞여요.'
                : `${result.period_label} 카드는 이미 뽑았어요. ${PERIOD_TEXT[result.period].renew}`}
            </p>
          )}

          <div className="mt-3 flex flex-wrap justify-center gap-4">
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
            <p data-testid="daily-pause-tarot-attribution" className="mt-1 text-[11px] text-slate-400">
              {result.attribution}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
