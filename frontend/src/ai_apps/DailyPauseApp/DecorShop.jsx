// 장식 교환소 (설계서 §17, §17-11). 포인트·가진 개수·놓은 장식은 모두 서버가 판정해 보내 주고,
// 화면은 보여 주고 요청만 보낸다 (모자란 포인트로 교환하거나 6개보다 많이 놓는 것은 서버가 막는다).
import { DecorIcon } from './DecorArt';

const T = 'daily-pause-garden';

// 서버 reason → 안내 문구 (GardenTab의 REASON_TEXT에 합친다)
export const DECOR_REASON_TEXT = {
  points_short: '포인트가 조금 모자라요. 화분을 키우면 더 모을 수 있어요.',
  decor_max: '같은 장식은 6개까지 가질 수 있어요.',
  decor_full: '장식은 한 화분에 6개까지 놓을 수 있어요. 하나를 빼고 놓아 주세요.',
  decor_not_owned: '내 장식이 아니에요. 화면을 새로 불러와 주세요.',
  decor_not_placed: '화분에 놓은 장식만 옮기거나 돌릴 수 있어요.',
};

// 목적격 조사 을/를: 마지막 글자에 받침이 있으면 '을'(조약돌을), 없으면 '를'(나비를).
// 한글 음절은 (글자 코드 - 0xAC00) % 28 이 0이면 받침이 없다 (서버 prompt.py eul_reul과 같은 규칙).
export function eulReul(word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const has = code >= 0 && code <= 11171 && code % 28 !== 0;
  return word + (has ? '을' : '를');
}

// 교환소는 모양 종류별로 나눠 보여 준다. 자리 제한은 없어서(§17-11) 어디에 놓을지는 옮기기 모드에서 정한다.
// 주제가 있는 장식(§19)은 찾기 쉽게 맨 위에 따로 모으고, 모양 종류 칸에는 다시 넣지 않는다.
const SHOP_GROUPS = [
  ['christmas', '🎄 크리스마스 장식', (d) => d.theme === 'christmas'],
  ['soil', '흙 위 장식', (d) => !d.theme && d.kind === 'soil'],
  ['ground', '화분 옆 장식', (d) => !d.theme && d.kind === 'ground'],
  ['air', '하늘 장식', (d) => !d.theme && d.kind === 'air'],
];

// 서버 decor.py의 표와 같게 맞춘다 (받는 법 안내용).
const EARN_ROWS = [
  ['발아 (3방울)', 5],
  ['새싹 (7방울)', 10],
  ['꽃 (24방울)', 15],
  ['만개 (30방울)', 30],
  ['새 꽃을 도감에 처음 담기 (꽃 뱃지)', 20],
  ['무작위 씨앗 10종 모두 모으기', 100],
];

export default function DecorShop({ garden, busy, onBuy, onPlace }) {
  const { points, decor, decor_pieces: pieces = [], decor_max_placed: maxPlaced, decor_max_per_item: maxEach } = garden;
  const placedCount = pieces.filter((p) => p.placed).length;
  const full = placedCount >= maxPlaced;
  const nameOf = Object.fromEntries(decor.map((d) => [d.id, d.name]));
  // 같은 장식이 여러 개면 「조약돌 2」처럼 순번을 붙여 구분한다 (번호 순 = 교환한 순서).
  const order = {};
  [...pieces].sort((a, b) => a.id - b.id).forEach((p) => {
    order[p.id] = pieces.filter((q) => q.decor_id === p.decor_id && q.id <= p.id).length;
  });
  const label = (p) => {
    const many = pieces.filter((q) => q.decor_id === p.decor_id).length > 1;
    return many ? `${nameOf[p.decor_id]} ${order[p.id]}` : nameOf[p.decor_id];
  };

  return (
    <div data-testid={`${T}-decor`} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-slate-700">
          내 쉼 포인트{' '}
          <span data-testid={`${T}-points`} className="text-xl font-bold text-amber-600">
            {points.balance}
          </span>
          <span className="text-xs text-slate-500">P</span>
        </p>
        <p className="text-xs text-slate-500">
          지금까지 받은 {points.earned}P · 교환에 쓴 {points.spent}P · 가진 장식 {pieces.length}개
        </p>
      </div>
      <details className="rounded-lg bg-amber-50/60 px-3 py-2 text-xs text-slate-600">
        <summary className="cursor-pointer font-medium text-amber-800">포인트는 어떻게 받나요?</summary>
        <ul className="mt-2 space-y-0.5">
          {EARN_ROWS.map(([what, p]) => (
            <li key={what} className="flex justify-between gap-3">
              <span>{what}</span>
              <span className="font-medium text-amber-700">+{p}P</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-slate-500">화분 하나를 만개까지 키우면 60P예요. 포인트는 장식으로만 교환하는 놀이용이에요.</p>
      </details>

      {/* 내 장식: 가진 장식 하나하나를 놓거나 뺀다. 한 화분에 6개까지. */}
      {pieces.length > 0 && (
        <div data-testid={`${T}-decor-mine`} className="rounded-lg border border-amber-200 bg-amber-50/40 p-2.5">
          <p className="mb-1.5 flex flex-wrap items-baseline justify-between gap-1 text-xs font-medium text-slate-600">
            <span>내 장식</span>
            <span className="font-normal text-slate-500">
              놓은 장식{' '}
              <span data-testid={`${T}-decor-placed-count`} className="font-semibold text-amber-700">
                {placedCount}/{maxPlaced}
              </span>
            </span>
          </p>
          <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {pieces.map((p) => {
              const lock = !p.placed && full;
              return (
                <li
                  key={p.id}
                  data-testid={`${T}-decor-piece-${p.id}`}
                  data-decor={p.decor_id}
                  data-placed={p.placed ? 'on' : 'off'}
                  className={`flex items-center gap-1.5 rounded-md border px-1.5 py-1 text-xs ${
                    p.placed ? 'border-amber-300 bg-white' : 'border-slate-200 bg-white/70'
                  }`}
                >
                  <DecorIcon id={p.decor_id} size={26} muted={!p.placed} />
                  <span className="min-w-0 flex-1 truncate text-slate-700">{label(p)}</span>
                  <button
                    type="button"
                    data-testid={`${T}-decor-toggle-${p.id}`}
                    aria-pressed={p.placed}
                    aria-label={`${label(p)} ${p.placed ? '빼기' : '놓기'}`}
                    disabled={busy || lock}
                    title={lock ? `한 화분에 ${maxPlaced}개까지 놓을 수 있어요` : undefined}
                    onClick={() => onPlace(p.id, !p.placed)}
                    className={`shrink-0 rounded px-2 py-0.5 font-medium transition disabled:opacity-50 ${
                      p.placed ? 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50' : 'bg-amber-500 text-white hover:bg-amber-600'
                    }`}
                  >
                    {p.placed ? '빼기' : '놓기'}
                  </button>
                </li>
              );
            })}
          </ul>
          {full && pieces.some((p) => !p.placed) && (
            <p data-testid={`${T}-decor-full`} className="mt-1.5 text-[11px] text-slate-500">
              {maxPlaced}개까지 놓을 수 있어요. 다른 장식을 놓으려면 하나를 먼저 빼 주세요.
            </p>
          )}
        </div>
      )}

      {SHOP_GROUPS.map(([group, groupLabel, belongs]) => (
        <div key={group} data-testid={`${T}-decor-group-${group}`}>
          <p className="mb-1.5 text-xs font-medium text-slate-600">{groupLabel}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {decor
              .filter(belongs)
              .map((d) => {
                const short = points.balance < d.price;
                const maxed = d.owned_count >= maxEach;
                return (
                  <div
                    key={d.id}
                    data-testid={`${T}-decor-${d.id}`}
                    data-owned-count={d.owned_count}
                    className={`flex flex-col items-center rounded-lg border px-2 pb-2 pt-1.5 text-center text-xs ${
                      d.owned_count ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <DecorIcon id={d.id} size={40} muted={!d.owned_count} />
                    <span className="mt-0.5 font-medium text-slate-700">{d.name}</span>
                    <span className="text-[10px] text-slate-500">{d.owned_count ? `가진 ${d.owned_count}개` : '아직 없음'}</span>
                    <button
                      type="button"
                      data-testid={`${T}-decor-buy-${d.id}`}
                      disabled={busy || short || maxed}
                      title={
                        maxed ? `같은 장식은 ${maxEach}개까지예요` : short ? `${d.price - points.balance}P 더 모으면 교환할 수 있어요` : undefined
                      }
                      onClick={() => onBuy(d.id)}
                      className="mt-1 w-full whitespace-nowrap rounded-md bg-white px-2 py-1 font-medium text-amber-700 ring-1 ring-amber-300 transition hover:bg-amber-50 disabled:text-slate-400 disabled:ring-slate-200"
                    >
                      {maxed ? `${maxEach}개 모두 가짐` : `교환 · ${d.price}P`}
                    </button>
                    {short && !maxed && <span className="mt-0.5 text-[10px] text-slate-400">{d.price - points.balance}P 더 필요</span>}
                  </div>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}
