import { useEffect, useState } from 'react';
import { ICON } from './data';
import { dateText, distance, Empty, HeartBtn, km, knownPos } from './shared';

// =========================================================
// 장소 상세: 사진 넘기기 · 반려동물 동반 정보 · 날씨 · 소개 · 길찾기
// 아래 버튼: 찜 / 코스에 담기 / 다녀왔어요
// =========================================================

function Tile({ label, val, cls }) {
  return (
    <div className={`bt-ptile ${val ? cls || '' : 'none'}`}>
      <small>{label}</small>
      <b>{val || '정보 없음'}</b>
    </div>
  );
}

export default function Place({ api, id, back, liked, onLike, visited, onVisit, pickCourse }) {
  const [data, setData] = useState(null);
  const [wx, setWx] = useState(null);
  const [shown, setShown] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .place(id)
      .then((r) => alive && setData(r))
      .catch(() => alive && setData({ ok: false, message: '정보를 불러오지 못했어요.' }));
    return () => {
      alive = false;
    };
  }, [api, id]);

  const p = data?.ok ? data.place : null;

  useEffect(() => {
    if (!p?.lat) return undefined;
    let alive = true;
    api
      .weather(p.lat, p.lng)
      .then((w) => alive && setWx(w))
      .catch(() => alive && setWx({ ok: false, message: '날씨를 불러오지 못했어요.' }));
    return () => {
      alive = false;
    };
  }, [api, p?.lat, p?.lng]);

  if (!data) {
    return (
      <div className="bt-narrow">
        <div className="bt-gal bt-skel" />
        <div className="bt-sheet">
          <h1>불러오는 중…</h1>
        </div>
      </div>
    );
  }
  if (!p) {
    return (
      <div className="bt-narrow">
        <div className="bt-gal">
          <div className="track">
            <div className="bt-img noimg">🐾</div>
          </div>
          <button type="button" className="bt-round" aria-label="뒤로" onClick={back}>
            ‹
          </button>
        </div>
        <div className="bt-sheet">
          <h1>앗!</h1>
        </div>
        <Empty title="정보를 불러오지 못했어요">{data.message}</Empty>
      </div>
    );
  }

  const d = km(distance(knownPos(), p));
  const pet = p.pet || {};
  const photos = p.photos || [];
  const zoneShort = pet.zone ? pet.zone.replace(' 동반가능', ' 동반').replace('동반가능', '동반') : '정보 없음';
  const part = pet.zone && pet.zone.includes('일부');
  const kakaoUrl = p.lat ? `https://map.kakao.com/link/to/${encodeURIComponent(p.title)},${p.lat},${p.lng}` : '';
  const naverUrl = `https://map.naver.com/p/search/${encodeURIComponent(p.title)}`;
  const v = visited[p.id];
  const w = wx?.ok ? wx.weather : null;

  return (
    <div className="bt-narrow">
      <div className="bt-gal">
        <div
          className="track"
          onScroll={(e) => {
            const el = e.currentTarget;
            const i = Math.round(el.scrollLeft / el.clientWidth);
            if (i !== shown) setShown(i);
          }}
        >
          {photos.length ? (
            photos.map((u) => <div key={u} className="bt-img" style={{ backgroundImage: `url("${u}")` }} />)
          ) : (
            <div className="bt-img noimg">{ICON[p.typeId] || '🐾'}</div>
          )}
        </div>
        <button type="button" className="bt-round" aria-label="뒤로" onClick={back}>
          ‹
        </button>
        <HeartBtn id={p.id} liked={liked} onLike={onLike} place={p} />
        {photos.length > 1 && (
          <div className="dots">
            {photos.map((u, i) => (
              <i key={u} className={i === shown ? 'on' : ''} />
            ))}
          </div>
        )}
      </div>

      <div className="bt-sheet">
        <span className="bt-tg">{p.type}</span>
        <h1 data-testid="buddytrip-place-title">{p.title}</h1>
        <div className="addr">
          {p.addr}
          {p.tel && (
            <>
              {' · '}
              <a href={`tel:${p.tel}`}>📞 {p.tel}</a>
            </>
          )}
        </div>
        <div className="bt-qi">
          <span>
            <i>🐕</i>
            {zoneShort}
          </span>
          <span>
            <i>📍</i>
            {d || p.area || '-'}
          </span>
          <span>
            <i>{w ? w.icon : '🌤️'}</i>
            {w ? `${w.temp}° ${w.text}` : wx ? '-' : '날씨…'}
          </span>
        </div>

        <div className="bt-ptitle">🐾 반려동물 동반 정보</div>
        <div className="bt-ptiles">
          <Tile label="✅ 동반 구역" val={pet.zone} cls={part ? 'part' : 'hl'} />
          <Tile label="🐾 함께 갈 친구" val={pet.animals} />
          <Tile label="🎒 꼭 챙겨요" val={pet.need} />
          <Tile label="🚰 있는 시설" val={pet.facility} />
        </div>
        {pet.etc && (
          <div className="bt-pbox">
            <b>📢 기타 안내</b>
            {pet.etc}
          </div>
        )}
        {pet.risk && (
          <div className="bt-pbox">
            <b>⚠️ 안전 안내</b>
            {pet.risk}
          </div>
        )}
        {!pet.zone && !pet.animals && !pet.need && <div className="bt-pbox">아직 자세한 동반 조건이 없어요. 가기 전에 전화로 꼭 확인해요.</div>}

        {p.lat && (
          <div className="bt-wxbox">
            <i>{w ? w.icon : wx ? '🌤️' : '⏳'}</i>
            <div>
              {w ? (
                <>
                  <b>
                    {w.temp}° {w.tip}
                  </b>
                  <small>
                    오늘 {w.text}
                    {w.min != null && w.max != null ? ` · 최저 ${w.min}° / 최고 ${w.max}°` : ''}
                  </small>
                </>
              ) : wx ? (
                <>
                  <b>날씨를 불러오지 못했어요</b>
                  <small>{wx.message}</small>
                </>
              ) : (
                <b>날씨 불러오는 중…</b>
              )}
            </div>
          </div>
        )}

        {p.overview && (
          <>
            <div className="bt-ptitle">📖 소개</div>
            <div className={`bt-overview ${moreOpen ? '' : 'short'}`}>{p.overview}</div>
            <button type="button" className="bt-morelink" onClick={() => setMoreOpen(!moreOpen)}>
              {moreOpen ? '접기 ▴' : '더 보기 ▾'}
            </button>
          </>
        )}
        <div className="bt-links">
          {kakaoUrl && (
            <a href={kakaoUrl} target="_blank" rel="noopener noreferrer">
              🧭 길찾기
            </a>
          )}
          <a href={naverUrl} target="_blank" rel="noopener noreferrer">
            🔎 지도에서 보기
          </a>
        </div>
      </div>

      <div className="bt-dbtn">
        <HeartBtn id={p.id} liked={liked} onLike={onLike} place={p} className="h" />
        <button type="button" className="c" data-testid="buddytrip-course-btn" onClick={() => pickCourse(p)}>
          ＋ 코스에 담기
        </button>
        <button type="button" className={`v ${v ? 'done' : ''}`} data-testid="buddytrip-visit-btn" onClick={() => onVisit(p)}>
          {v ? `✓ ${dateText(v.t)} 다녀옴` : '✓ 다녀왔어요'}
        </button>
      </div>
      <div style={{ height: 24 }} />
    </div>
  );
}
