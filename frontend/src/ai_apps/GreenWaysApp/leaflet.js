// =========================================================
// 지도(Leaflet) 불러오기
// 팀 공용 package.json 을 건드리지 않으려고, 지도 기능을 인터넷(cdnjs)에서 한 번만 불러와요.
// 지도 그림은 OpenStreetMap 을 써요 (키 필요 없음, 출처 표시 필수).
// =========================================================

const VERSION = '1.9.4';
const BASE = `https://cdnjs.cloudflare.com/ajax/libs/leaflet/${VERSION}`;
let loading = null;

export function loadLeaflet() {
  if (typeof window !== 'undefined' && window.L) return Promise.resolve(window.L);
  if (loading) return loading;

  loading = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-gw-leaflet]')) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = `${BASE}/leaflet.min.css`;
      css.dataset.gwLeaflet = '1';
      document.head.appendChild(css);
    }
    const js = document.createElement('script');
    js.src = `${BASE}/leaflet.min.js`;
    js.async = true;
    js.onload = () => (window.L ? resolve(window.L) : reject(new Error('지도를 불러오지 못했어요')));
    js.onerror = () => {
      loading = null;
      reject(new Error('지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
    };
    document.head.appendChild(js);
  });
  return loading;
}

export const KOREA_CENTER = [36.4, 127.8];

export function makeMap(L, el, zoom = 7) {
  const map = L.map(el, { zoomControl: false, attributionControl: true, preferCanvas: true }).setView(KOREA_CENTER, zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  L.control.zoom({ position: 'topright' }).addTo(map);
  return map;
}

// 둘레길은 민트, 자전거길은 진한 초록
export function lineColor(type, strong = false) {
  if (type === 'bike') return strong ? '#06281F' : '#0E7A57';
  return strong ? '#0B4D3A' : '#21B989';
}

export function pinIcon(L, text, cls) {
  return L.divIcon({ className: '', html: `<div class="gw-pin ${cls}"><span>${text}</span></div>`, iconSize: [0, 0] });
}
