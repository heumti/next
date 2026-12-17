// 장식 교환소 (설계서 §17). 포인트·가진 장식·놓은 자리는 모두 서버가 판정해 보내 주고,
// 화면은 보여 주고 요청만 보낸다 (모자란 포인트로 교환하거나 안 가진 장식을 놓는 것은 서버가 막는다).
import { DecorIcon } from './DecorArt';

const T = 'daily-pause-garden';

// 서버 reason → 안내 문구 (GardenTab의 REASON_TEXT에 합친다)
export const DECOR_REASON_TEXT = {
  points_short: '포인트가 조금 모자라요. 화분을 키우면 더 모을 수 있어요.',
  decor_owned: '이미 가진 장식이에요.',
  decor_not_owned: '아직 교환하지 않은 장식이에요.',
  decor_slot_empty: '그 자리에 놓은 장식이 없어요.',
};

// 목적격 조사 을/를: 마지막 글자에 받침이 있으면 '을'(조약돌을), 없으면 '를'(나비를).
// 한글 음절은 (글자 코드 - 0xAC00) % 28 이 0이면 받침이 없다 (서버 prompt.py eul_reul과 같은 규칙).
export function eulReul(word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const has = code >= 0 && code <= 11171 && code % 28 !== 0;
  return word + (has ? '을' : '를');
}

const SLOT_GROUPS = [
  ['soil', '흙 위'],
  ['ground', '화분 옆'],
  ['air', '위쪽 하늘'],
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
  const { points, decor, decor_layout: layout } = garden;
  const owned = decor.filter((d) => d.owned).length;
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
          지금까지 받은 {points.earned}P · 교환에 쓴 {points.spent}P · 장식 {owned}/{decor.length}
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

      {SLOT_GROUPS.map(([slot, label]) => {
        const placed = decor.find((d) => d.id === layout[slot]);
        return (
          <div key={slot}>
            <p className="mb-1.5 text-xs font-medium text-slate-600">
              {label}
              <span className="font-normal text-slate-400"> · {placed ? `${placed.name} 놓음` : '비어 있음'}</span>
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {decor
                .filter((d) => d.slot === slot)
                .map((d) => {
                  const isPlaced = layout[slot] === d.id;
                  const short = !d.owned && points.balance < d.price;
                  return (
                    <div
                      key={d.id}
                      data-testid={`${T}-decor-${d.id}`}
                      data-owned={d.owned}
                      className={`flex flex-col items-center rounded-lg border px-2 pb-2 pt-1.5 text-center text-xs ${
                        isPlaced ? 'border-amber-300 bg-amber-50 ring-2 ring-amber-200' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <DecorIcon id={d.id} slot={slot} size={40} muted={!d.owned} />
                      <span className="mt-0.5 font-medium text-slate-700">{d.name}</span>
                      {d.owned ? (
                        <button
                          type="button"
                          data-testid={`${T}-decor-place-${d.id}`}
                          aria-pressed={isPlaced}
                          disabled={busy}
                          onClick={() => onPlace(slot, isPlaced ? null : d.id)}
                          className={`mt-1 w-full rounded-md px-2 py-1 font-medium transition disabled:opacity-50 ${
                            isPlaced ? 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50' : 'bg-amber-500 text-white hover:bg-amber-600'
                          }`}
                        >
                          {isPlaced ? '빼기' : '놓기'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`${T}-decor-buy-${d.id}`}
                          disabled={busy || short}
                          title={short ? `${d.price - points.balance}P 더 모으면 교환할 수 있어요` : undefined}
                          onClick={() => onBuy(d.id)}
                          className="mt-1 w-full whitespace-nowrap rounded-md bg-white px-2 py-1 font-medium text-amber-700 ring-1 ring-amber-300 transition hover:bg-amber-50 disabled:text-slate-400 disabled:ring-slate-200"
                        >
                          교환 · {d.price}P
                        </button>
                      )}
                      {short && <span className="mt-0.5 text-[10px] text-slate-400">{d.price - points.balance}P 더 필요</span>}
                    </div>
                  );
                })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
