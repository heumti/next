// 쉼 화분 전시관 (설계서 §15): 내 전시 설정 상자와, 모두가 보는 전시관 카드 목록.
// 켜기·별명·대표 꽃·하트 판정은 모두 서버가 한다. 화면은 보내고 받은 결과를 그리기만 한다.
import { useCallback, useEffect, useState } from 'react';
import { FlowerIcon, PotArt } from './GardenArt';

const T = 'daily-pause-garden';
const NICK_MAX = 10;
const MAX_FEATURED = 3;
// ♥ 뒤에 '글자 모양으로 보여 줘'(U+FE0E)를 붙인다. 안 붙이면 윈도우가 회색 그림 문자로 그려 글자 색이 먹지 않는다.
const HEART = '\u2665\uFE0E';
const HEART_EMPTY = '\u2661\uFE0E';

export const SHOWCASE_REASON_TEXT = {
  nickname_invalid: '별명은 2~10자의 한글·영문·숫자·띄어쓰기로 지어 주세요.',
  nickname_banned: '쓸 수 없는 낱말이 들어 있어요. 다른 별명을 지어 주세요.',
  nickname_taken: '이미 다른 정원사가 쓰는 별명이에요.',
  flower_not_collected: '도감에 담은 꽃만 대표 꽃으로 고를 수 있어요.',
};

// 내 전시 설정. 저장 전까지는 화면 안에서만 바뀐다(실수로 켜지지 않게 「저장」을 눌러야 반영).
export function ShowcaseSettings({ garden, busy, onSave }) {
  const mine = garden.my_showcase;
  const [isOn, setIsOn] = useState(mine.is_on);
  const [nickname, setNickname] = useState(mine.nickname ?? '');
  const [flowers, setFlowers] = useState(mine.flowers);
  const names = Object.fromEntries(garden.catalog.map((f) => [f.id, f.name]));

  // 저장에 성공하면 서버 값으로 다시 맞춘다 (별명 앞뒤 공백 정리 등)
  useEffect(() => {
    setIsOn(mine.is_on);
    setNickname(mine.nickname ?? '');
    setFlowers(mine.flowers);
  }, [mine.is_on, mine.nickname, mine.flowers.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleFlower = (id) =>
    setFlowers((cur) => (cur.includes(id) ? cur.filter((f) => f !== id) : cur.length < MAX_FEATURED ? [...cur, id] : cur));

  const changed = isOn !== mine.is_on || nickname.trim() !== (mine.nickname ?? '') || flowers.join(',') !== mine.flowers.join(',');

  return (
    <div data-testid={`${T}-showcase-settings`} className="space-y-3 rounded-xl border border-rose-100 bg-rose-50/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-800">내 화분 전시하기</p>
          <p className="text-xs text-slate-500">켜면 포털 사용자 모두가 전시관에서 내 화분을 볼 수 있어요. 언제든 끌 수 있어요.</p>
        </div>
        {/* 스위치 모양 버튼: 눌러도 바로 저장되지 않고 아래 「저장」으로 반영한다 */}
        <button
          type="button"
          role="switch"
          aria-checked={isOn}
          aria-label="내 화분 전시하기"
          data-testid={`${T}-showcase-toggle`}
          onClick={() => setIsOn((v) => !v)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${isOn ? 'bg-rose-500' : 'bg-slate-300'}`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${isOn ? 'left-[22px]' : 'left-0.5'}`} />
        </button>
      </div>

      <label className="block text-xs text-slate-600">
        별명 <span className="text-slate-400">(전시관에 보이는 이름, 2~{NICK_MAX}자)</span>
        <input
          data-testid={`${T}-showcase-nickname`}
          value={nickname}
          maxLength={NICK_MAX}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="예: 쉼표정원사"
          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-rose-300 focus:outline-none"
        />
      </label>

      <div>
        <p className="text-xs text-slate-600">
          대표 꽃 <span className="text-slate-400">(도감에서 최대 {MAX_FEATURED}개, {flowers.length}/{MAX_FEATURED})</span>
        </p>
        {garden.collection.length === 0 ? (
          <p className="mt-1 text-xs text-slate-400">아직 도감에 담은 꽃이 없어요. 꽃을 피우면 여기서 고를 수 있어요.</p>
        ) : (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {garden.collection.map((c) => {
              const on = flowers.includes(c.flower);
              return (
                <button
                  type="button"
                  key={c.flower}
                  data-testid={`${T}-showcase-flower-${c.flower}`}
                  aria-pressed={on}
                  disabled={!on && flowers.length >= MAX_FEATURED}
                  onClick={() => toggleFlower(c.flower)}
                  className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition disabled:opacity-40 ${
                    on ? 'border-rose-400 bg-white text-rose-700' : 'border-slate-200 bg-white text-slate-600 hover:border-rose-300'
                  }`}
                >
                  <FlowerIcon flower={c.flower} size={18} /> {names[c.flower]}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <p data-testid={`${T}-showcase-hearts`} className="text-xs text-slate-500">
          받은 응원 {HEART} {mine.hearts_total}
          {mine.hearts_today > 0 && <span className="text-rose-600"> (오늘 +{mine.hearts_today})</span>}
        </p>
        <button
          type="button"
          data-testid={`${T}-showcase-save`}
          disabled={busy || !changed}
          onClick={() => onSave({ is_on: isOn, nickname: nickname.trim() || null, flowers })}
          className="shrink-0 rounded-lg bg-rose-500 px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-rose-600 disabled:opacity-40"
        >
          저장
        </button>
      </div>
    </div>
  );
}

function ShowcaseCard({ card, names, busy, onHeart }) {
  const pot = card.pot;
  return (
    <li
      data-testid={`${T}-showcase-card-${card.showcase_id}`}
      className={`flex flex-col items-center gap-1.5 rounded-xl border bg-white p-3 text-center ${
        card.is_mine ? 'border-rose-300 ring-1 ring-rose-200' : 'border-slate-200'
      }`}
    >
      <p className="w-full truncate text-sm font-semibold text-slate-800">
        {card.nickname}
        {card.is_mine && <span className="ml-1 rounded bg-rose-100 px-1 text-[10px] font-medium text-rose-700">내 화분</span>}
      </p>
      <PotArt stage={pot ? pot.stage : 0} flower={pot ? pot.flower : null} size={96} potStyle={card.pot_style} decor={card.decor_layout} decorPos={card.decor_pos} decorPose={card.decor_pose} />
      <p className="text-xs text-slate-500">
        {pot ? `${pot.stage_name}${pot.flower_name ? ` · ${pot.flower_name}` : ''}` : '잠시 쉬는 중'}
      </p>
      {card.flowers.length > 0 && (
        <div className="flex gap-1" aria-label="대표 꽃">
          {card.flowers.map((f) => (
            <span key={f} title={names[f]}>
              <FlowerIcon flower={f} size={24} />
            </span>
          ))}
        </div>
      )}
      <p className="text-[11px] text-slate-400">
        도감 {card.book_count} · 뱃지 {card.badge_count}
      </p>
      <button
        type="button"
        data-testid={`${T}-showcase-heart-${card.showcase_id}`}
        aria-pressed={card.hearted_today}
        aria-label={card.is_mine ? `받은 응원 ${card.hearts}개` : `${card.nickname}님 화분 응원하기, 지금 ${card.hearts}개`}
        disabled={busy || card.is_mine || card.hearted_today}
        onClick={() => onHeart(card)}
        className={`rounded-full border px-3 py-0.5 text-sm transition ${
          card.hearted_today ? 'border-rose-300 bg-rose-50 text-rose-600' : 'border-slate-200 text-slate-500 hover:border-rose-300 hover:text-rose-500'
        } disabled:cursor-default`}
      >
        {card.hearted_today || card.is_mine ? HEART : HEART_EMPTY} {card.hearts}
      </button>
    </li>
  );
}

// 전시관: 켜 둔 화분만 서버가 보내 준다. 다른 사람의 아이디·이름은 응답에 없다.
export function ShowcaseGallery({ run, active, catalog }) {
  const [sort, setSort] = useState('recent');
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const names = Object.fromEntries(catalog.map((f) => [f.id, f.name]));

  const load = useCallback(
    async (nextSort, nextPage) => {
      setLoading(true);
      const { result, error: err } = await run({ mode: 'garden_showcase_list', sort: nextSort, page: nextPage });
      setLoading(false);
      if (err) return setError(err);
      if (!result) return;
      // 첫 쪽이면 새로, 「더 보기」면 이어 붙인다
      setItems((cur) => (nextPage === 0 ? result.items : [...cur, ...result.items]));
      setPage(nextPage);
      setHasMore(result.has_more);
    },
    [run]
  );

  // 전시관을 열 때와 정렬을 바꿀 때마다 처음부터 다시 불러온다 (그 사이 켜고 끈 사람이 있을 수 있어서)
  useEffect(() => {
    if (active) load(sort, 0);
  }, [active, sort, load]);

  const heart = async (card) => {
    setBusy(true);
    const { result } = await run({ mode: 'garden_heart', showcase_id: card.showcase_id });
    setBusy(false);
    if (!result) return;
    if (result.reason === 'not_found') {
      // 그 사이 주인이 전시를 껐다: 목록에서 뺀다
      setItems((cur) => cur.filter((c) => c.showcase_id !== card.showcase_id));
      return;
    }
    setItems((cur) =>
      cur.map((c) => (c.showcase_id === card.showcase_id ? { ...c, hearts: result.hearts, hearted_today: result.hearted_today } : c))
    );
  };

  if (error) return <p className="text-sm text-rose-600">{error}</p>;

  return (
    <div data-testid={`${T}-showcase`} className="space-y-3">
      {/* 휴대폰에서는 안내와 정렬 단추를 위아래로, 넓은 화면에서는 한 줄로 */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">전시를 켠 정원사들의 화분이에요. 하루에 한 번씩 응원 {HEART}을 보낼 수 있어요.</p>
        <div role="group" aria-label="정렬" className="flex shrink-0 justify-end gap-1 text-xs">
          {[
            ['recent', '최근 가꾼 순'],
            ['hearts', `${HEART} 많은 순`],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              data-testid={`${T}-showcase-sort-${k}`}
              aria-pressed={sort === k}
              onClick={() => setSort(k)}
              className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 transition ${
                sort === k ? 'border-rose-400 bg-rose-50 text-rose-700' : 'border-slate-200 text-slate-500 hover:border-rose-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {items.length === 0 && !loading ? (
        <p data-testid={`${T}-showcase-empty`} className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
          아직 전시된 화분이 없어요. 「내 화분」에서 첫 전시를 켜 보세요!
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((card) => (
            <ShowcaseCard key={card.showcase_id} card={card} names={names} busy={busy} onHeart={heart} />
          ))}
        </ul>
      )}

      {hasMore && (
        <button
          type="button"
          data-testid={`${T}-showcase-more`}
          disabled={loading}
          onClick={() => load(sort, page + 1)}
          className="w-full rounded-lg border border-slate-200 py-2 text-sm text-slate-600 hover:border-rose-300 disabled:opacity-50"
        >
          {loading ? '불러오는 중…' : '더 보기'}
        </button>
      )}
    </div>
  );
}
