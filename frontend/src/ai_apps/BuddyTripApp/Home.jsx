import { useEffect, useState } from 'react';
import { REGIONS, TYPES } from './data';
import { cleanList, distance, Empty, getPos, HCard, km, knownPos, LRow, skelCards, withRang, withYa } from './shared';

// =========================================================
// 홈: 인사 · 날씨 추천 · 검색 · 지역별 둘러보기 · 내 주변 · 가까운 식당
// =========================================================

export default function Home({ api, liked, onLike, open, go, name, courses, hasKey, state }) {
  const [query, setQuery] = useState(state.query);
  const [typed, setTyped] = useState(state.query);
  const [type, setType] = useState(state.type);
  const [pos, setPos] = useState(undefined); // undefined = 아직 모름, null = 허용 안 함
  const [retry, setRetry] = useState(0);
  const [weather, setWeather] = useState(null);
  const [near, setNear] = useState(null);
  const [nearNote, setNearNote] = useState('');
  const [food, setFood] = useState(null);
  const [found, setFound] = useState(null);

  useEffect(() => {
    state.query = query;
    state.type = type;
  }, [state, query, type]);

  // 내 위치
  useEffect(() => {
    let alive = true;
    getPos().then((p) => alive && setPos(p));
    return () => {
      alive = false;
    };
  }, [retry]);

  // 날씨 추천
  useEffect(() => {
    if (!pos) return undefined;
    let alive = true;
    api
      .weather(pos.lat, pos.lng)
      .then((w) => alive && setWeather(w.ok ? w.weather : false))
      .catch(() => alive && setWeather(false));
    return () => {
      alive = false;
    };
  }, [api, pos]);

  // 내 주변 (없으면 넓혀서 한 번 더)
  useEffect(() => {
    if (pos === undefined || query) return undefined;
    let alive = true;
    setNear(null);
    const load = async () => {
      let r;
      if (pos) {
        r = await api.near(pos.lat, pos.lng, type, 10000);
        if (r.ok && !cleanList(r.items, type).length) r = await api.near(pos.lat, pos.lng, type, 20000);
      } else {
        r = await api.list(type);
      }
      return r;
    };
    load()
      .then((r) => {
        if (!alive) return;
        setNearNote(r.ok ? r.note || '' : r.message);
        setNear(r.ok ? cleanList(r.items, type).slice(0, 12) : []);
      })
      .catch(() => alive && (setNear([]), setNearNote('장소를 불러오지 못했어요.')));
    return () => {
      alive = false;
    };
  }, [api, pos, type, query]);

  // 가까운 동반 식당
  useEffect(() => {
    if (pos === undefined || query) return undefined;
    let alive = true;
    const load = async () => {
      let r = pos ? await api.near(pos.lat, pos.lng, '39', 10000) : await api.list('39');
      if (pos && r.ok && !r.items.length) r = await api.near(pos.lat, pos.lng, '39', 20000);
      return r;
    };
    load()
      .then((r) => alive && setFood(r.ok ? r.items.slice(0, 5) : []))
      .catch(() => alive && setFood([]));
    return () => {
      alive = false;
    };
  }, [api, pos, query]);

  // 검색
  useEffect(() => {
    if (!query) return undefined;
    let alive = true;
    setFound(null);
    api
      .search(query)
      .then((r) => alive && setFound(r.ok ? { items: cleanList(r.items, '') } : { error: r.message }))
      .catch(() => alive && setFound({ error: '검색하지 못했어요.' }));
    return () => {
      alive = false;
    };
  }, [api, query]);

  const hi = withYa(name);
  let talk;
  if (pos === null) {
    talk = { ic: '📍', html: <b>{hi}! 위치를 허용하면<br /><em>날씨에 맞춰</em> 추천해 줄게요</b> };
  } else if (weather) {
    const inside = weather.pop >= 60 || weather.text.includes('비') || weather.text.includes('눈') || weather.temp <= 2 || weather.temp >= 30;
    const rec = inside ? { type: '39', word: '실내 동반 식당·카페', btn: '🍽️ 식당 추천 보기' } : { type: '12', word: '야외 관광지 산책', btn: '🏞️ 관광지 추천 보기' };
    talk = {
      ic: weather.icon,
      html: (
        <>
          <b>
            {hi}! 오늘 {weather.temp}° {weather.text}이에요
            <br />
            <em>{rec.word}</em> 어때요?
          </b>
          <small>{weather.tip}</small>
          <button type="button" data-testid="buddytrip-rec-btn" onClick={() => setType(rec.type)}>
            {rec.btn} ›
          </button>
        </>
      ),
    };
  }

  const nLiked = Object.keys(liked).length;
  const sub = (p) => [p.area, km(p.dist != null ? p.dist : distance(knownPos(), p))].filter(Boolean).join(' · ');

  return (
    <>
      <div className="bt-head">
        <div className="bt-greet" data-testid="buddytrip-greet">
          {withRang(name)} 오늘은 <br />
          <em>어디로</em> 떠나볼까요?
        </div>
        {talk && (
          <div className="bt-talk">
            <div className="ic">{talk.ic}</div>
            <div className="bt-bubble">{talk.html}</div>
          </div>
        )}
        <form
          className="bt-srch"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(typed.trim());
          }}
        >
          <span>🔍</span>
          <input data-testid="buddytrip-search" placeholder="지역, 장소 이름으로 검색" value={typed} maxLength={40} onChange={(e) => setTyped(e.target.value)} />
          <button type="submit">찾기</button>
        </form>
      </div>

      {query ? (
        <>
          <div className="bt-sec">
            ‘{query}’ 검색 결과
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setTyped('');
              }}
            >
              지우기 ✕
            </button>
          </div>
          <div className="bt-grid2">
            {!found && <Empty title="찾는 중…" />}
            {found?.error && <Empty title="앗!">{found.error}</Empty>}
            {found?.items && !found.items.length && <Empty title="검색 결과가 없어요">다른 이름이나 지역으로 찾아봐요</Empty>}
            {found?.items?.map((p) => (
              <LRow key={p.id} p={p} sub={sub(p)} liked={liked} onLike={onLike} onOpen={open} />
            ))}
          </div>
        </>
      ) : (
        <>
          {pos === null && (
            <div className="bt-notice">
              📍 위치를 허용하면 내 주변 장소를 보여줘요
              <button type="button" onClick={() => { setPos(undefined); setRetry((n) => n + 1); }}>
                다시 시도
              </button>
            </div>
          )}
          {!hasKey && <div className="bt-notice" data-testid="buddytrip-sample-note">ℹ️ 공공데이터 키가 없어서 예시 장소를 보여줘요</div>}
          <div className="bt-home-grid">
            <div>
              <div className="bt-sec">지역별 둘러보기</div>
              <div className="bt-regions">
                {REGIONS.map((r) => (
                  <button key={r.code} type="button" className="bt-rg" data-testid={`buddytrip-region-${r.code}`} onClick={() => go('region', r.code)}>
                    <i>{r.emo}</i>
                    {r.name}
                  </button>
                ))}
              </div>
              <div className="bt-sec">
                <span>{pos === null ? '추천 동반 장소' : '지금 내 주변'}</span>
                <button type="button" onClick={() => go('map')}>
                  지도 ›
                </button>
              </div>
              <div className="bt-chips">
                {TYPES.map((t) => (
                  <button key={t.id} type="button" className={`bt-chip ${t.id === type ? 'on' : ''}`} onClick={() => setType(t.id)}>
                    {t.name}
                  </button>
                ))}
              </div>
              <div className="bt-hs" style={{ marginTop: 12 }} data-testid="buddytrip-near">
                {near === null && skelCards(3)}
                {near && !near.length && (
                  <div style={{ flex: 1 }}>
                    <Empty title={nearNote && !hasKey ? '앗!' : '근처에 동반 장소가 없어요'}>{nearNote || '지역별 둘러보기나 검색으로 찾아봐요'}</Empty>
                  </div>
                )}
                {near?.map((p) => (
                  <HCard key={p.id} p={p} liked={liked} onLike={onLike} onOpen={open} />
                ))}
              </div>
            </div>
            <div>
              <button type="button" className="bt-banner" onClick={() => go('course')}>
                <span className="ic">🗺️</span>
                <div>
                  <b>{courses.length ? '내 여행 코스 보기' : '찜한 곳으로 코스 만들기'}</b>
                  <small>{courses.length ? `코스 ${courses.length}개 · 찜 ${nLiked}곳` : `찜 ${nLiked}곳 · 하루 코스로 묶어봐요`}</small>
                </div>
                <span className="go">›</span>
              </button>
              <div className="bt-sec">가까운 동반 식당</div>
              {food === null && <Empty title="불러오는 중…" />}
              {food && !food.length && <Empty title="근처에 동반 식당이 없어요" />}
              {food?.map((p) => (
                <LRow key={p.id} p={p} sub={sub(p)} liked={liked} onLike={onLike} onOpen={open} />
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
}
