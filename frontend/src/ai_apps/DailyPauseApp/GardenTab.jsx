import { useEffect, useRef, useState } from 'react';
import { BadgeArt, FlowerIcon, PotArt, WateringCan } from './GardenArt';

const T = 'daily-pause-garden';
const POUR_MS = 1500;

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// 물조리개가 기울어 물방울이 떨어지는 모습. keyframes 이름은 다른 앱과 겹치지 않게 dp- 접두사를 붙였다.
const GARDEN_CSS = `
@keyframes dp-can-tilt { 0% { transform: rotate(0) } 25%,75% { transform: rotate(-28deg) } 100% { transform: rotate(0) } }
@keyframes dp-drop-fall { 0% { transform: translateY(0); opacity: 0 } 20% { opacity: 1 } 100% { transform: translateY(66px); opacity: 0 } }
@keyframes dp-pop { 0% { transform: scale(0.6); opacity: 0 } 60% { transform: scale(1.08); opacity: 1 } 100% { transform: scale(1) } }
`;

const REASON_TEXT = {
  cooldown: '물이 아직 스며드는 중이에요.',
  daily_limit: '오늘 물은 다 줬어요. 내일 또 만나요.',
  bloomed: '이미 활짝 피었어요. 도감에 담아 주세요.',
  no_pot: '먼저 씨앗을 심어 주세요.',
  pot_exists: '이미 키우는 화분이 있어요.',
  not_bloomed: '아직 만개하지 않았어요.',
};

function mmss(sec) {
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

// 서버가 알려 준 '남은 초'를 1초마다 줄여 보여 준다. 판정은 서버가 하므로 화면 시계가 조금 틀려도 방울은 늘지 않는다.
function useCountdown(garden) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!garden) return undefined;
    const until = Date.now() + garden.retry_after_sec * 1000;
    const tick = () => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [garden]);
  return left;
}

function SeedPicker({ catalog, busy, onPlant }) {
  const [choice, setChoice] = useState(null); // 'random' 또는 선택 꽃 id
  const chosen = catalog.filter((f) => f.group === 'chosen');
  const label = choice === 'random' ? '무작위 씨앗' : chosen.find((f) => f.id === choice)?.name;
  return (
    <div data-testid={`${T}-seed-picker`} className="space-y-4">
      <p className="text-sm text-slate-600">
        무작위 씨앗은 피기 전까지 이름을 몰라요. 잎과 몽우리를 보고 어떤 꽃일지 맞혀 보세요. 무작위 꽃 10종을 모두 피우면 가장 큰 뱃지를 받아요.
      </p>
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        <button
          type="button"
          data-testid={`${T}-seed-random`}
          aria-pressed={choice === 'random'}
          onClick={() => setChoice('random')}
          className={`col-span-1 flex flex-col items-center rounded-xl border p-2 text-xs transition ${
            choice === 'random' ? 'border-violet-500 bg-violet-50 text-violet-700' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <FlowerIcon flower={null} size={40} />
          <span className="mt-1 font-medium">무작위 씨앗</span>
        </button>
        {chosen.map((f) => (
          <button
            key={f.id}
            type="button"
            data-testid={`${T}-seed-${f.id}`}
            aria-pressed={choice === f.id}
            onClick={() => setChoice(f.id)}
            className={`flex flex-col items-center rounded-xl border p-2 text-xs transition ${
              choice === f.id ? 'border-violet-500 bg-violet-50 text-violet-700' : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <FlowerIcon flower={f.id} size={40} />
            <span className="mt-1">{f.name}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        data-testid={`${T}-plant`}
        disabled={!choice || busy}
        onClick={() => onPlant(choice)}
        className="w-full rounded-xl bg-violet-600 py-3 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-40"
      >
        {choice ? `${label} 심기` : '씨앗을 골라 주세요'}
      </button>
    </div>
  );
}

function Collection({ catalog, collection }) {
  const got = Object.fromEntries(collection.map((c) => [c.flower, c]));
  const [open, setOpen] = useState(null); // 꽃말을 펼쳐 볼 꽃 id
  const picked = open && got[open];
  const groups = [
    { key: 'random', title: '무작위 꽃' },
    { key: 'chosen', title: '선택 꽃' },
  ];
  return (
    <div data-testid={`${T}-collection`} className="space-y-3">
      {groups.map((grp) => {
        const flowers = catalog.filter((f) => f.group === grp.key);
        const count = flowers.filter((f) => got[f.id]).length;
        return (
          <div key={grp.key}>
            <p className="mb-2 text-xs font-medium text-slate-500">
              {grp.title} {count}/{flowers.length}
            </p>
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
              {flowers.map((f) => {
                const c = got[f.id];
                return (
                  <button
                    type="button"
                    key={f.id}
                    data-testid={`${T}-book-${f.id}`}
                    data-collected={c ? 'true' : 'false'}
                    disabled={!c}
                    aria-pressed={open === f.id}
                    onClick={() => setOpen(open === f.id ? null : f.id)}
                    title={c ? `${f.name} · 눌러서 꽃말 보기` : '아직 피우지 않았어요'}
                    className={`flex flex-col items-center rounded-lg border p-1 text-[11px] ${
                      c ? 'border-violet-200 bg-violet-50 hover:border-violet-400' : 'cursor-default border-dashed border-slate-200'
                    } ${open === f.id ? 'ring-2 ring-violet-400' : ''}`}
                  >
                    <FlowerIcon flower={f.id} size={32} muted={!c} />
                    {/* 무작위 꽃은 피우기 전까지 이름도 가린다 */}
                    <span className={c ? 'text-slate-700' : 'text-slate-400'}>{c || grp.key === 'chosen' ? f.name : '?'}</span>
                    {c && c.count > 1 && <span className="text-[10px] text-violet-600">×{c.count}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      {picked && (
        <div data-testid={`${T}-book-detail`} className="rounded-xl border border-violet-200 bg-white px-4 py-3 text-sm">
          <p className="font-semibold text-slate-800">
            {picked.name} <span className="font-normal text-slate-400">· 처음 핀 날 {picked.first_bloomed_on} · {picked.count}번 피움</span>
          </p>
          <p className="mt-1 text-violet-700">전해 오는 꽃말: {picked.meaning}</p>
          <p className="text-slate-600">{picked.meaning_line}</p>
        </div>
      )}
    </div>
  );
}

function Badges({ badges }) {
  if (!badges.length) {
    return <p className="text-sm text-slate-400">처음 꽃을 피우면 뱃지를 받아요.</p>;
  }
  return (
    <div data-testid={`${T}-badges`} className="flex flex-wrap items-end gap-3">
      {badges.map((b) => (
        <div key={b.id} data-testid={`${T}-badge-${b.id.replace(':', '-')}`} className="flex flex-col items-center text-[11px] text-slate-600" title={`${b.name} · ${b.earned_on}`}>
          <BadgeArt badge={b} size={b.kind === 'grand' ? 84 : 44} />
          <span className={b.kind === 'grand' ? 'mt-1 font-semibold text-amber-700' : 'mt-1'}>{b.name}</span>
        </div>
      ))}
    </div>
  );
}

export default function GardenTab({ garden, run, onGarden, active }) {
  const [busy, setBusy] = useState(false);
  const [pouring, setPouring] = useState(false);
  const [notice, setNotice] = useState(null);
  const [newBadges, setNewBadges] = useState([]);
  const [error, setError] = useState(null);
  const left = useCountdown(garden);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  // 머리말 화분이 불러오기에 실패했을 때를 대비해, 탭을 열 때 상태가 없으면 다시 불러온다.
  useEffect(() => {
    if (active && !garden) {
      run({ mode: 'garden' }).then(({ result, error: err }) => {
        if (result) onGarden(result.garden);
        if (err) setError(err);
      });
    }
  }, [active, garden, run, onGarden]);

  const act = async (payload) => {
    setBusy(true);
    setNotice(null);
    setNewBadges([]); // 뱃지 축하는 받은 직후 한 번만 보여 준다
    const { result, error: err } = await run(payload);
    setBusy(false);
    if (err) {
      setError(err);
      return null;
    }
    if (!result) return null;
    onGarden(result.garden);
    if (!result.ok && result.reason) setNotice(REASON_TEXT[result.reason]);
    return result;
  };

  const water = async () => {
    // 애니메이션과 요청을 함께 시작한다. 막힌 요청이어도 판정은 서버가 했으므로 방울은 늘지 않는다.
    const motion = !reducedMotion();
    if (motion) setPouring(true);
    const result = await act({ mode: 'garden_water' });
    if (motion) {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setPouring(false), POUR_MS);
    }
    if (result?.ok) setNotice(result.stage_up ? `🌱 ${result.garden.pot.stage_name} 단계가 되었어요!` : '💧 한 방울 쏙!');
  };

  const plant = (choice) =>
    act(choice === 'random' ? { mode: 'garden_plant', seed: 'random' } : { mode: 'garden_plant', seed: 'chosen', flower: choice });

  const collect = async () => {
    const result = await act({ mode: 'garden_collect' });
    if (result?.ok) setNewBadges(result.new_badges);
  };

  if (error) {
    return <p className="text-sm text-rose-600">{error}</p>;
  }
  if (!garden) {
    return <p className="text-sm text-slate-500">화분을 불러오는 중이에요…</p>;
  }

  const { pot } = garden;
  const bloomed = pot && pot.stage === 6;
  const limitReached = garden.today_waters >= garden.daily_limit;
  const waiting = left > 0;
  const name = pot && (pot.flower_name || (pot.seed_kind === 'random' ? '무작위 씨앗 · 어떤 꽃일까요?' : ''));

  let waterLabel = '💧 물 주기';
  if (limitReached) waterLabel = '오늘 물은 충분해요';
  else if (waiting) waterLabel = `${mmss(left)} 뒤에 다시`;

  return (
    <div data-testid={`${T}-tab`} className="space-y-6">
      <style>{GARDEN_CSS}</style>

      <p data-testid={`${T}-message`} className="rounded-xl bg-violet-50 px-4 py-3 text-sm text-violet-800">
        {garden.message}
      </p>

      {newBadges.length > 0 && (
        <div
          data-testid={`${T}-new-badges`}
          className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 motion-safe:[animation:dp-pop_0.5s_ease-out]"
        >
          <span className="text-sm font-semibold text-amber-800">새 뱃지를 받았어요!</span>
          {newBadges.map((b) => (
            <span key={b.id} className="flex items-center gap-1 text-sm text-amber-900">
              <BadgeArt badge={b} size={b.kind === 'grand' ? 56 : 32} /> {b.name}
            </span>
          ))}
        </div>
      )}

      {pot ? (
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-8">
          <div className="flex w-full flex-col items-center gap-3 sm:w-60 sm:shrink-0">
          <div className="relative" data-testid={`${T}-pot`} data-stage={pot.stage}>
            <PotArt stage={pot.stage} flower={pot.flower} size={170} />
            {pouring && (
              // 흙 오른쪽 위에서 화분 쪽(왼쪽)으로 기울도록, 그림을 좌우로 뒤집은 뒤 기울인다.
              <div data-testid={`${T}-pouring`} className="pointer-events-none absolute right-[-8px] top-[56px]">
                <div style={{ transform: 'scaleX(-1)' }}>
                  <div style={{ transformOrigin: '70% 80%', animation: `dp-can-tilt ${POUR_MS}ms ease-in-out` }}>
                    <WateringCan size={64} />
                  </div>
                </div>
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="absolute block h-2 w-1.5 rounded-full bg-sky-400"
                    style={{ left: -4 + i * 6, top: 26, animation: `dp-drop-fall 0.7s ease-in ${0.35 + i * 0.15}s 2 both` }}
                  />
                ))}
              </div>
            )}
          </div>

          {/* 화분 아래: 자라는 동안엔 응원 글귀, 만개하면 마지막 선물로 꽃말 카드 (§13-5-1) */}
          {bloomed && pot.meaning ? (
            <div
              data-testid={`${T}-meaning`}
              className="w-full rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center motion-safe:[animation:dp-pop_0.6s_ease-out]"
            >
              <p className="text-xs text-amber-700">🌼 {pot.flower_name} · 전해 오는 꽃말</p>
              <p className="mt-1 text-base font-bold text-amber-900">{pot.meaning}</p>
              <p className="mt-1 text-sm text-amber-800">{pot.meaning_line}</p>
            </div>
          ) : (
            <p
              key={pot.cheer}
              data-testid={`${T}-cheer`}
              className="w-full text-center text-sm leading-relaxed text-slate-600 motion-safe:[animation:dp-pop_0.5s_ease-out]"
            >
              “{pot.cheer}”
            </p>
          )}
          </div>

          <div className="w-full flex-1 space-y-3">
            <div>
              <p className="text-xs text-slate-500">{pot.pot_no}번째 화분 · {name}</p>
              <p data-testid={`${T}-stage`} className="text-xl font-bold text-slate-900">
                {pot.stage_name}
              </p>
            </div>
            <div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={pot.bloom_at} aria-valuenow={pot.drops}>
                <div className="h-full rounded-full bg-sky-400 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(pot.drops / pot.bloom_at) * 100}%` }} />
              </div>
              <p data-testid={`${T}-drops`} className="mt-1 text-xs text-slate-500">
                {pot.drops} / {pot.bloom_at}방울
                {pot.next_stage_at != null && ` · 다음 단계까지 ${pot.next_stage_at - pot.drops}방울`}
              </p>
            </div>
            <p data-testid={`${T}-today`} className="text-xs text-slate-500">
              오늘 준 물 {garden.today_waters}/{garden.daily_limit} · 한 번 주면 {garden.cooldown_sec / 60}분 뒤에 다시 줄 수 있어요
            </p>

            {bloomed ? (
              <button
                type="button"
                data-testid={`${T}-collect`}
                disabled={busy}
                onClick={collect}
                className="w-full rounded-xl bg-amber-500 py-3 text-sm font-semibold text-white transition hover:bg-amber-600 disabled:opacity-40"
              >
                🌸 도감에 담기
              </button>
            ) : (
              <button
                type="button"
                data-testid={`${T}-water`}
                disabled={busy || pouring || waiting || limitReached}
                onClick={water}
                className="w-full rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white transition hover:bg-sky-600 disabled:opacity-50"
              >
                {waterLabel}
              </button>
            )}
            {notice && (
              <p data-testid={`${T}-notice`} role="status" className="text-sm text-slate-600">
                {notice}
              </p>
            )}
            {waiting && !limitReached && !bloomed && (
              <p className="text-xs text-slate-400">기다리는 동안 오늘의 카드를 뽑거나 운세를 둘러보고 와요.</p>
            )}
          </div>
        </div>
      ) : (
        <SeedPicker catalog={garden.catalog} busy={busy} onPlant={plant} />
      )}

      <section className="space-y-3 border-t border-slate-100 pt-5">
        <h3 className="text-sm font-semibold text-slate-800">꽃 도감</h3>
        <Collection catalog={garden.catalog} collection={garden.collection} />
      </section>
      <section className="space-y-3 border-t border-slate-100 pt-5">
        <h3 className="text-sm font-semibold text-slate-800">뱃지</h3>
        <Badges badges={garden.badges} />
      </section>
    </div>
  );
}
