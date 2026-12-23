import { useEffect, useState } from 'react';
import { REGIONS, TYPES } from './data';
import { cleanList, distance, Empty, km, knownPos, LRow } from './shared';

// =========================================================
// 지역별 둘러보기: 지역 사진 · 시·군·구 버튼 · 종류 탭 · 더 보기
// =========================================================

const remember = {}; // 지역마다 { type, sig, page, items, total } (다시 들어와도 그대로)

export default function Region({ api, code, back, liked, onLike, open }) {
  const rg = REGIONS.find((r) => r.code === code) || REGIONS[0];
  const [st, setSt] = useState(() => remember[rg.code] || { type: '', sig: '', page: 0, items: [], total: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    remember[rg.code] = st;
  }, [rg.code, st]);

  const load = (base) => {
    setLoading(true);
    setError('');
    api
      .region(rg.code, base.type, base.page + 1)
      .then((r) => {
        if (!r.ok) {
          setError(r.message);
          setSt(base);
          return;
        }
        setSt({ ...base, page: base.page + 1, items: base.items.concat(cleanList(r.items, base.type)), total: r.total });
      })
      .catch(() => setError('정보를 불러오지 못했어요.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!st.items.length && st.page === 0) load(st);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickType = (type) => {
    const base = { type, sig: '', page: 0, items: [], total: 0 };
    setSt(base);
    load(base);
  };

  const withImg = st.items.find((p) => p.img);
  const sigs = [...new Set(st.items.map((p) => (p.addr || '').split(' ')[1]).filter(Boolean))].slice(0, 20);
  const list = st.sig ? st.items.filter((p) => (p.addr || '').split(' ')[1] === st.sig) : st.items;
  const sub = (p) => [p.area, km(distance(knownPos(), p))].filter(Boolean).join(' · ');

  return (
    <>
      <div className="bt-rhero" style={withImg ? { backgroundImage: `url("${withImg.img}")` } : undefined}>
        <button type="button" className="bt-round" aria-label="뒤로" onClick={back}>
          ‹
        </button>
        <div className="t">
          <small>지역별 둘러보기</small>
          <b data-testid="buddytrip-region-title">{rg.name}</b>
          <span>{st.page ? `반려동물 동반 장소 ${Number(st.total).toLocaleString()}곳` : '반려동물 동반 장소 불러오는 중…'}</span>
        </div>
        <span className="emo">{rg.emo}</span>
      </div>
      <div className="bt-pad">
        {sigs.length > 0 && (
          <div className="bt-chips" style={{ marginTop: 14 }}>
            {[''].concat(sigs).map((s) => (
              <button key={s || 'all'} type="button" className={`bt-chip ${s === st.sig ? 'on' : ''}`} onClick={() => setSt({ ...st, sig: s })}>
                {s || '전체'}
              </button>
            ))}
          </div>
        )}
        <div className="bt-tabsline">
          {TYPES.map((t) => (
            <button key={t.id} type="button" className={t.id === st.type ? 'on' : ''} onClick={() => pickType(t.id)}>
              {t.name}
            </button>
          ))}
        </div>
        <div className="bt-grid2">
          {error && <Empty title="앗!">{error}</Empty>}
          {!error && !list.length && <Empty title={loading ? '불러오는 중…' : '이 지역에는 아직 동반 장소가 없어요'} />}
          {list.map((p) => (
            <LRow key={p.id} p={p} sub={sub(p)} liked={liked} onLike={onLike} onOpen={open} />
          ))}
        </div>
        {st.items.length < st.total && st.page * 40 < st.total && (
          <button type="button" className="bt-more" disabled={loading} onClick={() => load(st)}>
            {loading ? '불러오는 중…' : `더 보기 (${st.items.length} / ${st.total})`}
          </button>
        )}
      </div>
    </>
  );
}
