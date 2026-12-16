import { ICON } from './data';

// =========================================================
// 작은 도구 · 공통 조각
// =========================================================

export function km(m) {
  if (m == null || Number.isNaN(m)) return '';
  return m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`;
}

export function distance(a, b) {
  if (!a || !b || !a.lat || !b.lat) return null;
  const R = 6371000;
  const D = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * D) / 2) ** 2 + Math.cos(a.lat * D) * Math.cos(b.lat * D) * Math.sin(((b.lng - a.lng) * D) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export const dateText = (t) => {
  const d = new Date(t);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
};

// "몽이" → "몽이랑", "콩" → "콩이랑"
export function withRang(n) {
  const c = n.charCodeAt(n.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return `${n}랑`;
  return n + ((c - 0xac00) % 28 ? '이랑' : '랑');
}

// "몽이" → "몽이야", "콩" → "콩아"
export function withYa(n) {
  const c = n.charCodeAt(n.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return n;
  return n + ((c - 0xac00) % 28 ? '아' : '야');
}

// 저장할 때 쓰는 장소 정보 (필요한 것만)
export const mini = (p) => ({
  id: String(p.id),
  title: p.title || '',
  area: p.area || '',
  img: p.img || '',
  type: p.type || '',
  typeId: p.typeId || '',
  lat: p.lat || null,
  lng: p.lng || null,
});

// 쇼핑(면세점 등)은 빼고 보여줘요
export const cleanList = (items, type) => (items || []).filter((p) => type || p.typeId !== '38');

export const petShort = (p) => p.type + (p.area ? ` · ${p.area.split(' ')[1] || p.area}` : '');

export const newId = () => `c${Date.now().toString(36)}`;

// 사진을 작게 줄여서 보내요 (서버 저장 공간 절약)
export function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const max = 640;
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * s);
      cv.height = Math.round(img.height * s);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('사진을 읽지 못했어요'));
    };
    img.src = url;
  });
}

// 내 위치 (한 번 받으면 기억해요)
let myPos = null;
export function getPos() {
  return new Promise((resolve) => {
    if (myPos) return resolve(myPos);
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        myPos = { lat: p.coords.latitude, lng: p.coords.longitude };
        resolve(myPos);
      },
      () => resolve(null),
      { timeout: 8000, maximumAge: 600000 }
    );
  });
}
export const knownPos = () => myPos;

// ---------------------------------------------------------
// 화면 조각
// ---------------------------------------------------------
export const PAW = (
  <svg className="bt-paw" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="5.5" cy="9.5" r="2.3" />
    <circle cx="9.5" cy="5.5" r="2.3" />
    <circle cx="14.5" cy="5.5" r="2.3" />
    <circle cx="18.5" cy="9.5" r="2.3" />
    <path d="M12 11c-3.5 0-6.2 4-6.2 6.3 0 1.8 1.6 2.4 3 2.4 1.2 0 1.9-.6 3.2-.6s2 .6 3.2.6c1.4 0 3-.6 3-2.4C18.2 15 15.5 11 12 11z" />
  </svg>
);

export function ImgBox({ p, cls = '', url, children }) {
  const src = url ?? p.img;
  if (src) {
    return (
      <div className={`bt-img ${cls}`} style={{ backgroundImage: `url("${src}")` }}>
        {children}
      </div>
    );
  }
  return (
    <div className={`bt-img noimg ${cls}`}>
      {ICON[p.typeId] || '🐾'}
      {children}
    </div>
  );
}

export function Empty({ title, children }) {
  return (
    <div className="bt-empty">
      <b>{title}</b>
      {children}
    </div>
  );
}

export function HeartBtn({ id, liked, onLike, place, className = 'bt-heart' }) {
  return (
    <button
      type="button"
      className={className}
      data-testid="buddytrip-like"
      aria-label={liked[id] ? '찜 취소' : '찜하기'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onLike(place, e.currentTarget);
      }}
    >
      {liked[id] ? '♥' : '♡'}
    </button>
  );
}

// 안에 버튼(하트)이 있어서 카드는 div 로 만들고 버튼처럼 동작하게 해요
export const clickable = (fn) => ({
  role: 'button',
  tabIndex: 0,
  onClick: fn,
  onKeyDown: (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fn(e);
    }
  },
});

// 가로 카드 (사진 큰 것)
export function HCard({ p, liked, onLike, onOpen }) {
  const d = p.dist != null ? km(p.dist) : km(distance(knownPos(), p));
  return (
    <div className="bt-hc" data-testid="buddytrip-card" {...clickable(() => onOpen(p))}>
      <ImgBox p={p}>
        {d && <span className="bt-dist">📍 {d}</span>}
        <HeartBtn id={p.id} liked={liked} onLike={onLike} place={p} />
      </ImgBox>
      <div className="t">
        <b>{p.title}</b>
        <small>{petShort(p)}</small>
      </div>
    </div>
  );
}

// 세로 목록 한 줄
export function LRow({ p, sub, liked, onLike, onOpen, right }) {
  return (
    <div className="bt-ln" data-testid="buddytrip-row" {...clickable(() => onOpen(p))}>
      <ImgBox p={p} />
      <div className="txt">
        <b>{p.title}</b>
        <small>{sub ?? p.area}</small>
      </div>
      <div className="r">
        {right || (
          <>
            <HeartBtn id={p.id} liked={liked} onLike={onLike} place={p} className="bt-lk" />
            <span className="bt-tg">{p.type}</span>
          </>
        )}
      </div>
    </div>
  );
}

export const skelCards = (n) =>
  Array.from({ length: n }, (_, i) => (
    <div className="bt-hc" key={`sk${i}`}>
      <div className="bt-img bt-skel" />
      <div className="t">
        <b className="bt-skel" style={{ height: 16, borderRadius: 6 }} />
      </div>
    </div>
  ));
