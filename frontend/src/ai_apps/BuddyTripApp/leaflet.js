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
    if (!document.querySelector('link[data-bt-leaflet]')) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = `${BASE}/leaflet.min.css`;
      css.dataset.btLeaflet = '1';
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

export function addTiles(L, map) {
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
}
