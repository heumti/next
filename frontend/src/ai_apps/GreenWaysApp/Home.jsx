// =========================================================
// 홈: 둘레길 / 자전거길 목록 + 테마 + 검색 + 내 주변 길
// =========================================================

import { useEffect, useMemo, useState } from 'react';
import { THEMES } from './data';
import { Icon, Photo, RouteCard, distKm, distText, typeName } from './shared';

const PAGE_SIZE = 20;

// 검색 안내글: 지금 검색되는 길 목록 (길이 늘어나면 여기만 고치면 돼요)
const SEARCH_INFO = {
  walk: {
    before: '코리아둘레길의 ',
    names: ['DMZ 평화의 길', '남파랑길', '해파랑길', '서해랑길'],
  },
  bike: {
    before: '',
    names: [
      '해안 자전거길', '해변 자전거길', '솔숲 자전거길', '중랑천 자전거길', '공원순환 자전거길',
      '탄천 자전거길', '한강 자전거길', '안양천 자전거길', '진천천 자전거길', '천내천 자전거길',
    ],
  },
};

// 내 위치 받기 (내 위치는 이 브라우저 안에서만 거리 계산에 써요)
function useMyLocation() {
  const [me, setMe] = useState(null);
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState('');

  const find = () => {
    if (!navigator.geolocation) {
      setError('이 브라우저는 위치 찾기를 지원하지 않아요.');
      return;
    }
    setFinding(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMe([pos.coords.latitude, pos.coords.longitude]);
        setFinding(false);
      },
      (err) => {
        setFinding(false);
        setError(
          err.code === 1
            ? '위치 사용을 허용하지 않았어요. 주소창 왼쪽 자물쇠 아이콘에서 위치를 허용해 주세요.'
            : '위치를 찾지 못했어요. 잠시 뒤에 다시 눌러 주세요.'
        );
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 }
    );
  };
  return { me, finding, error, find };
}

export default function Home({ routes, loading, notes, type, setType, photos, wantPhoto, done, starts, onOpen, needBikes, needShapes }) {
  const [theme, setTheme] = useState(null);
  const [keyword, setKeyword] = useState('');
  const [shown, setShown] = useState(PAGE_SIZE);
  const [sort, setSort] = useState('rec');
  const loc = useMyLocation();

  useEffect(() => {
    if (type === 'bike') needBikes();
  }, [type, needBikes]);
  useEffect(() => setShown(PAGE_SIZE), [type, theme, keyword, sort]);
  useEffect(() => {
    if (loc.me) {
      setSort('near');
      needBikes();
      needShapes();   // 둘레길 시작점
    }
  }, [loc.me, needBikes, needShapes]);

  const startOf = (r) => r.start || starts[r.id] || null;
  const distOf = (r) => (loc.me && startOf(r) ? distKm(loc.me, startOf(r)) : null);

  const list = useMemo(() => {
    const kw = keyword.trim().replace(/\s+/g, '');
    let out = routes.filter((r) => {
      if (kw) return `${r.name}${r.route}${r.sigun}${r.region}${r.desc}`.replace(/\s+/g, '').includes(kw);
      if (r.type !== type) return false;
      return !theme || r.themes?.includes(theme);
    });
    if (loc.me && sort === 'near' && !kw) {
      out = [...out].sort((a, b) => (distOf(a) ?? 99999) - (distOf(b) ?? 99999));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routes, keyword, type, theme, sort, loc.me, starts]);

  const nearList = useMemo(() => {
    if (!loc.me) return [];
    return routes
      .filter((r) => r.type === type && distOf(r) != null)
      .sort((a, b) => distOf(a) - distOf(b))
      .slice(0, 5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routes, type, loc.me, starts]);

  const visible = list.slice(0, shown);
  useEffect(() => {
    visible.forEach(wantPhoto);
    nearList.forEach(wantPhoto);
  });

  const themeLabel = THEMES.find((t) => t.key === theme)?.label;
  const title = keyword.trim()
    ? `"${keyword.trim()}" 검색 결과`
    : theme
      ? `${themeLabel} ${typeName(type)}`
      : type === 'walk'
        ? '전국 코리아둘레길'
        : '전국 자전거길';

  return (
    <div className="gw-home">
      <div className="gw-search">
        <Icon name="search" size={18} />
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="길 이름, 지역으로 찾기"
          aria-label="길 찾기"
        />
        {keyword && (
          <button type="button" className="gw-search-x" onClick={() => setKeyword('')} aria-label="지우기">
            <Icon name="x" size={16} />
          </button>
        )}
      </div>

      {SEARCH_INFO[type] && (
        <div className="gw-info" role="note" data-testid="greenways-search-info">
          <span className="gw-info-ic" aria-hidden="true">ℹ️</span>
          <p>
            <b>지금은 일부 길만 검색돼요.</b> {SEARCH_INFO[type].before}
            <b>{SEARCH_INFO[type].names.join(' · ')}</b> 중 일부 구간만 나와요. 다른 길은 차례로 추가할 예정이에요.
          </p>
        </div>
      )}

      <div className="gw-seg">
        {['walk', 'bike'].map((t) => (
          <button key={t} type="button" className={type === t ? 'on' : ''} onClick={() => setType(t)}>
            <Icon name={t} size={17} />
            {typeName(t)}
          </button>
        ))}
      </div>

      <div className="gw-themes">
        {THEMES.map((t) => (
          <button
            key={t.key}
            type="button"
            className={theme === t.key ? 'on' : ''}
            onClick={() => setTheme(theme === t.key ? null : t.key)}
          >
            <span>{t.emoji}</span>
            {t.label}
          </button>
        ))}
      </div>

      {!keyword.trim() && (
        <section className="gw-near">
          {!loc.me ? (
            <>
              <div className="gw-near-head"><b>📍 내 주변 길</b></div>
              <p className="gw-near-desc">{loc.error || '지금 있는 곳에서 가까운 길을 찾아드려요.'}</p>
              <button type="button" className="gw-near-find" onClick={loc.find} disabled={loc.finding}>
                <Icon name="pin" size={16} stroke={2.2} />
                {loc.finding ? '위치 찾는 중…' : '내 위치로 찾기'}
              </button>
              <p className="gw-near-safe">🔒 내 위치는 이 기기 안에서만 써요</p>
            </>
          ) : (
            <>
              <div className="gw-near-head">
                <b>📍 내 주변 {typeName(type)}</b>
                <button type="button" className="gw-near-again" onClick={loc.find}>
                  {loc.finding ? '찾는 중…' : '다시 찾기'}
                </button>
              </div>
              {nearList.length ? (
                <div className="gw-near-scroll">
                  {nearList.map((r) => (
                    <button key={r.id} type="button" className="gw-near-card" onClick={() => onOpen(r.id)}>
                      <Photo r={r} photo={photos[r.id]} className="gw-near-pic">
                        <span className="gw-dist">{distText(distOf(r))}</span>
                      </Photo>
                      <div className="gw-near-bd">
                        <h4>{r.name}</h4>
                        <p>{r.sigun || r.region} · {r.km}km</p>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="gw-near-desc">가까운 길을 찾고 있어요…</p>
              )}
            </>
          )}
        </section>
      )}

      <div className="gw-sec">
        <h2>{loading ? `${typeName(type)} 불러오는 중…` : title}</h2>
        {loc.me && !keyword.trim() && (
          <div className="gw-sort">
            <button type="button" className={sort === 'rec' ? 'on' : ''} onClick={() => setSort('rec')}>추천순</button>
            <button type="button" className={sort === 'near' ? 'on' : ''} onClick={() => setSort('near')}>가까운 순</button>
          </div>
        )}
        {!loading && <span className="gw-count" data-testid="greenways-count">{list.length.toLocaleString()}개</span>}
      </div>
      {notes && <p className="gw-note">{notes}</p>}

      {loading ? (
        <div className="gw-list">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="gw-card gw-skel"><div className="gw-card-img" /><div className="gw-card-body"><i /><i /><i /></div></div>
          ))}
        </div>
      ) : list.length ? (
        <>
          <div className="gw-list">
            {visible.map((r) => (
              <RouteCard
                key={r.id}
                r={r}
                photo={photos[r.id]}
                done={!!done[r.id]}
                dist={sort === 'near' ? distOf(r) : null}
                onOpen={onOpen}
              />
            ))}
          </div>
          {list.length > shown && (
            <button type="button" className="gw-more" onClick={() => setShown((n) => n + PAGE_SIZE)}>
              {Math.min(list.length - shown, PAGE_SIZE)}개 더 보기
            </button>
          )}
        </>
      ) : (
        <div className="gw-empty">찾는 길이 없어요 🌱<br />다른 이름이나 지역으로 찾아보세요.</div>
      )}
    </div>
  );
}
