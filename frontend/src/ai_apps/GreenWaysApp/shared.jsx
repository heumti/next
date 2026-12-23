// =========================================================
// GreenWays 공통 조각 (아이콘, 길 카드, 거리 계산)
// =========================================================

import { fallbackImg } from './data';

const ICONS = {
  ruler: '<path d="M4 17 L17 4 L20 7 L7 20z"/><path d="M8 13 l2 2 M11 10 l2 2 M14 7 l2 2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5 V12 L15 14"/>',
  mount: '<path d="M3 19 L9 9 L13 15 L16 11 L21 19z"/>',
  pin: '<path d="M12 21 c-5 -6 -7 -9 -7 -12 a7 7 0 0 1 14 0 c0 3 -2 6 -7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16 L20 20"/>',
  chev: '<path d="M9 6 L15 12 L9 18"/>',
  back: '<path d="M15 5 L8 12 L15 19"/>',
  home: '<path d="M4 11 L12 4 L20 11 V20 H14 V14 H10 V20 H4z"/>',
  map: '<path d="M3 6 L9 4 L15 6 L21 4 V18 L15 20 L9 18 L3 20z"/><path d="M9 4 V18 M15 6 V20"/>',
  flag: '<path d="M6 21 V4 M6 4 H17 L15 8 L17 12 H6"/>',
  chart: '<path d="M4 20 H20 M7 20 V12 M12 20 V6 M17 20 V14"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5 L11 15.5 L16 9.5"/>',
  camera: '<path d="M4 8 H8 L10 5 H14 L16 8 H20 V19 H4z"/><circle cx="12" cy="13" r="3.5"/>',
  dl: '<path d="M12 4 V15 M7 10 L12 15 L17 10 M5 20 H19"/>',
  walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M10 21 L12 14 L15 16 V21 M12 14 L11 9 L15 10 L17 13 M11 9 L8 11 L7 14"/>',
  bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16 L10 9 H15 L18 16 M10 9 L13 16 H6 M14 6 H16"/>',
  star: '<path d="M12 4 L14.5 9 L20 9.7 L16 13.5 L17 19 L12 16.4 L7 19 L8 13.5 L4 9.7 L9.5 9z"/>',
  bus: '<rect x="5" y="4" width="14" height="13" rx="3"/><path d="M5 11 H19 M8 20 V17 M16 20 V17"/>',
  x: '<path d="M7 7 L17 17 M17 7 L7 17"/>',
};

export function Icon({ name, size = 18, stroke = 1.9 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name] || '' }}
    />
  );
}

export const typeName = (type) => (type === 'walk' ? '둘레길' : '자전거길');

// 두 위치 사이 거리 (km)
export function distKm([lat1, lng1], [lat2, lng2]) {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// "1.2km" / "13km" / "350m"
export function distText(km) {
  if (km == null) return '';
  if (km < 1) return `${Math.round(km * 1000)}m`;
  if (km < 10) return `${km.toFixed(1)}km`;
  return `${Math.round(km)}km`;
}

// 사진 칸 (사진이 없으면 대표 그림 + 이름표)
export function Photo({ r, photo, className = '', big = false, children }) {
  const url = photo ? (big ? photo.url : photo.thumb) : fallbackImg(r);
  const cls = photo ? 'real' : photo === null ? 'nophoto' : '';
  return (
    <div className={`gw-photo ${cls} ${className}`} style={{ backgroundImage: `url('${url}')` }}>
      {children}
    </div>
  );
}

// 길 카드 (목록)
export function RouteCard({ r, photo, done, dist, onOpen }) {
  return (
    <button type="button" className="gw-card" data-testid="greenways-card" onClick={() => onOpen(r.id)}>
      <Photo r={r} photo={photo} className="gw-card-img">
        {done && <span className="gw-done-badge"><Icon name="check" size={13} stroke={2.4} />완주</span>}
        {dist != null && <span className="gw-dist">{distText(dist)}</span>}
      </Photo>
      <div className="gw-card-body">
        <span className={`gw-tag ${r.type}`}>
          {r.route || typeName(r.type)} · {r.region}
          {r.sample ? ' · 예시' : ''}
        </span>
        <h3>{r.name}</h3>
        <p>{r.desc}</p>
        <div className="gw-meta">
          <span><Icon name="ruler" size={13} />{r.km}km</span>
          <span><Icon name="clock" size={13} />{r.time}</span>
          <span><Icon name="mount" size={13} />{r.level}</span>
        </div>
      </div>
    </button>
  );
}
