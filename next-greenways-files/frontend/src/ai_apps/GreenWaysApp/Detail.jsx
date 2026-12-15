// =========================================================
// 길 상세: 사진, 지도, 날씨, 완주 버튼, 높낮이, 소개
// =========================================================

import { useEffect, useRef, useState } from 'react';
import { sidoCenter } from './data';
import { lineColor, loadLeaflet, makeMap, pinIcon } from './leaflet';
import { Icon, Photo, typeName } from './shared';

// ---------- 날씨 ----------
function wxIcon(d) {
  if (d.pty === 2 || d.pty === 3) return '🌨️';
  if (d.pty === 4) return '🌦️';
  if (d.pty === 1) return '🌧️';
  if (d.sky === 4) return '☁️';
  if (d.sky === 3) return '⛅';
  return '☀️';
}
const wxDate = (s) => `${s.slice(4, 6)}.${s.slice(6, 8)}`;

function wxTip(days, type) {
  const [today, tomorrow] = days;
  const act = type === 'bike' ? '달리기' : '걷기';
  const parts = [];
  if (today) {
    if (today.pty || today.pop >= 60) parts.push(`오늘은 ${today.pty === 3 ? '눈' : '비'} 소식이 있어요`);
    else if (today.tmax <= 0) parts.push('오늘은 많이 추워요, 따뜻하게 입으세요');
    else if (today.tmax >= 31) parts.push('오늘은 많이 더워요, 물을 꼭 챙기세요');
    else parts.push(`오늘 ${act} 좋아요`);
  }
  if (tomorrow && (tomorrow.pty || tomorrow.pop >= 60)) parts.push(`내일은 ${tomorrow.pty === 3 ? '눈' : '비'} 소식이 있어요`);
  return `${type === 'bike' ? '🚴' : '🥾'} ${parts.join(' · ')}`;
}

const weatherMemo = {};   // 길 id → 날씨 (다시 열 때 바로)

function Weather({ api, r, where }) {
  const [data, setData] = useState(weatherMemo[r.id] || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (weatherMemo[r.id] || !where) return undefined;
    let alive = true;
    api
      .weather(where[0], where[1])
      .then((res) => {
        if (!alive) return;
        if (res.ok && res.days?.length) {
          weatherMemo[r.id] = res;
          setData(res);
        } else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [api, r.id, where]);

  if (!data) {
    return <p className="gw-wx-wait">🌤 {failed ? '지금은 날씨를 불러오지 못했어요.' : '날씨를 불러오는 중…'}</p>;
  }
  const place = String(r.sigun || r.region || '').split('→')[0].trim();
  return (
    <section className="gw-wx">
      <div className="gw-wx-top"><b>🌤 {place} 날씨</b><span>기상청 단기예보</span></div>
      <div className="gw-wx-days">
        {data.days.map((d, i) => (
          <div key={d.date} className="gw-wx-day">
            <small>{i === 0 ? '오늘' : '내일'} {wxDate(d.date)}</small>
            <div className="gw-wx-ic" title={d.text}>{wxIcon(d)}</div>
            <div className="gw-wx-tmp">{d.tmax}° <span>/ {d.tmin}°</span></div>
            <p className="gw-wx-rn">{d.text} · 비 올 확률 {d.pop}%</p>
          </div>
        ))}
      </div>
      <p className="gw-wx-tip">{wxTip(data.days, r.type)}</p>
    </section>
  );
}

// ---------- 높낮이 그래프 ----------
function EleChart({ shape }) {
  if (!shape?.ele || shape.ele_max == null) return null;
  const W = 320;
  const H = 90;
  const min = shape.ele_min;
  const max = Math.max(shape.ele_max, min + 10);
  const pts = shape.ele.map((e, i) => {
    const x = (i / (shape.ele.length - 1)) * W;
    const y = H - 8 - ((e - min) / (max - min)) * (H - 20);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <section className="gw-dsec">
      <h3>높낮이</h3>
      <div className="gw-ele">
        <div className="gw-ele-top"><span>최저 {shape.ele_min}m</span><span>최고 {shape.ele_max}m</span></div>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <defs>
            <linearGradient id="gwEle" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#21B989" stopOpacity=".35" />
              <stop offset="1" stopColor="#21B989" stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points={`0,${H} ${pts.join(' ')} ${W},${H}`} fill="url(#gwEle)" />
          <polyline points={pts.join(' ')} fill="none" stroke="#21B989" strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
    </section>
  );
}

function Lines({ title, icon, lines }) {
  if (!lines?.length) return null;
  return (
    <section className="gw-dsec">
      <h3>{icon && <Icon name={icon} size={17} />}{title}</h3>
      <ul className="gw-dlist">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
    </section>
  );
}

// ---------- 지도 ----------
function RouteMap({ r, shape }) {
  const box = useRef(null);
  const [msg, setMsg] = useState('길 모양을 불러오는 중…');

  useEffect(() => {
    if (!shape) return undefined;
    if (!shape.ok) {
      setMsg(shape.image ? '' : '🗺️ 이 길은 지도 경로가 없어요');
      return undefined;
    }
    let map = null;
    let alive = true;
    loadLeaflet()
      .then((L) => {
        if (!alive || !box.current) return;
        setMsg('');
        map = makeMap(L, box.current, 7);
        L.polyline(shape.line, { color: '#fff', weight: 10, opacity: 0.95 }).addTo(map);
        L.polyline(shape.line, { color: lineColor(r.type), weight: 5.5, opacity: 1, dashArray: shape.approx ? '10 10' : null }).addTo(map);
        L.marker(shape.start, { icon: pinIcon(L, '시작', 'start') }).addTo(map);
        L.marker(shape.end, { icon: pinIcon(L, '도착', 'end') }).addTo(map);
        const bounds = L.latLngBounds(shape.line);
        if (bounds.isValid()) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
      })
      .catch((err) => alive && setMsg(err.message));
    return () => {
      alive = false;
      if (map) map.remove();
    };
  }, [r.type, shape]);

  return (
    <div className="gw-dmap">
      {shape?.image ? (
        <img src={shape.image} alt={`${r.name} 코스 그림`} />
      ) : (
        <div ref={box} className="gw-dmap-box" />
      )}
      {msg && <p className="gw-dmap-msg">{msg}</p>}
    </div>
  );
}

// ---------- 상세 화면 ----------
export default function Detail({ api, id, base, photo, wantPhoto, doneInfo, onToggleDone, onBack }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setInfo(null);
    setError('');
    api
      .route(id)
      .then((res) => alive && setInfo(res))
      .catch(() => alive && setError('길 정보를 불러오지 못했어요.'));
    return () => {
      alive = false;
    };
  }, [api, id]);

  const r = info?.route || base;
  useEffect(() => {
    if (r) wantPhoto(r);
  }, [r, wantPhoto]);

  if (!r) {
    return (
      <div className="gw-detail">
        <button type="button" className="gw-back" onClick={onBack}><Icon name="back" size={18} />목록으로</button>
        <p className="gw-empty">{error || '불러오는 중…'}</p>
      </div>
    );
  }

  const shape = info?.shape;
  const where = shape?.ok ? shape.start : base?.start || (info ? sidoCenter(r) : null);
  const levelCls = { 쉬움: 'lv1', 보통: 'lv2', 어려움: 'lv3' }[r.level] || 'lv2';

  return (
    <div className="gw-detail">
      <button type="button" className="gw-back" onClick={onBack}><Icon name="back" size={18} />목록으로</button>

      <div className="gw-dgrid">
        <div className="gw-dleft">
          <Photo r={r} photo={photo} big className="gw-dphoto">
            {photo && (
              <span className="gw-credit-chip">
                <Icon name="camera" size={12} />사진: 한국관광공사 ({photo.title}){photo.near ? ' · 주변 관광지' : ''}
              </span>
            )}
          </Photo>
          <RouteMap r={r} shape={shape} />
          {r.approx && shape?.ok && (
            <p className="gw-approx"><Icon name="map" size={15} />지도의 점선은 시작점과 끝점을 이은 거예요. 실제 길은 경유지를 따라 이어져요.</p>
          )}
        </div>

        <div className="gw-dright">
          <span className={`gw-tag ${r.type}`}>{r.route || typeName(r.type)} · {r.sigun || r.region}</span>
          <h1 className="gw-dtitle" data-testid="greenways-detail-title">{r.name}</h1>
          {r.desc && <p className="gw-ddesc">{r.desc}</p>}

          <div className="gw-dstats">
            <div><small>거리</small><b>{r.km}km</b></div>
            <div><small>시간</small><b>{r.time}</b></div>
            <div><small>난이도</small><b className={levelCls}>{r.level}</b></div>
            <div><small>{r.type === 'bike' ? '종류' : '형태'}</small><b className="small">{r.cycle || '-'}</b></div>
          </div>

          <div className="gw-dactions">
            <button type="button" data-testid="greenways-done-btn" className={`gw-done-btn ${doneInfo ? 'on' : ''}`} onClick={() => onToggleDone(r)}>
              <Icon name="check" size={18} stroke={2.1} />
              {doneInfo ? `완주했어요 · ${String(doneInfo.date || '').replaceAll('-', '.')}` : '완주했어요'}
            </button>
            {r.gpx && /^https?:/.test(r.gpx) && (
              <a className={`gw-gpx ${r.type}`} href={r.gpx} target="_blank" rel="noopener noreferrer">
                <Icon name="dl" size={18} stroke={2.1} />GPX 받기
              </a>
            )}
          </div>

          {info && <Weather api={api} r={r} where={where} />}
          <EleChart shape={shape} />

          {r.contents && (
            <section className="gw-dsec"><h3>코스 소개</h3><p className="gw-dtext">{r.contents}</p></section>
          )}
          {r.summary?.length > 1 && <Lines title={r.type === 'bike' ? '주요 경유지' : '코스 포인트'} icon="star" lines={r.summary} />}
          <Lines title="볼거리" icon="camera" lines={r.tour_info} />
          <Lines title="찾아가는 길" icon="bus" lines={r.traveler} />

          <p className="gw-credit">
            {r.type === 'bike' && r.approx ? '자전거길 정보: 전국자전거도로표준데이터 (공공데이터포털)' : '길 정보: 한국관광공사 두루누비'} · 지도: © OpenStreetMap · 날씨: 기상청
          </p>
        </div>
      </div>
    </div>
  );
}
