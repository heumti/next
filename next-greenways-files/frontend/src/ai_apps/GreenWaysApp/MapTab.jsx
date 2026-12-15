// =========================================================
// 지도 탭: 전국 둘레길 · 자전거길을 한 지도에
// =========================================================

import { useEffect, useRef, useState } from 'react';
import { lineColor, loadLeaflet, makeMap } from './leaflet';

const FILTERS = [
  ['all', '전체'],
  ['walk', '둘레길'],
  ['bike', '자전거길'],
];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

export default function MapTab({ routes, minis, needBikes, needShapes, onOpen }) {
  const box = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const [filter, setFilter] = useState('all');
  const [msg, setMsg] = useState('지도를 불러오는 중…');

  useEffect(() => {
    needBikes();
    needShapes();
  }, [needBikes, needShapes]);

  // 지도 만들기 (한 번)
  useEffect(() => {
    let alive = true;
    loadLeaflet()
      .then((L) => {
        if (!alive || !box.current) return;
        const map = makeMap(L, box.current, 7);
        mapRef.current = { L, map };
        layerRef.current = L.layerGroup().addTo(map);
        setMsg('');
        // 팝업 안의 "자세히 보기" 버튼
        box.current.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-gw-open]');
          if (btn) onOpen(btn.dataset.gwOpen);
        });
      })
      .catch((err) => alive && setMsg(err.message));
    return () => {
      alive = false;
      mapRef.current?.map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 선 그리기 (필터나 데이터가 바뀌면 다시)
  useEffect(() => {
    const ctx = mapRef.current;
    if (!ctx || !layerRef.current) return;
    const { L } = ctx;
    const layer = layerRef.current;
    layer.clearLayers();
    for (const r of routes) {
      if (filter !== 'all' && r.type !== filter) continue;
      const line = r.start && r.end ? [r.start, r.end] : minis[r.id]?.mini;
      if (!line) continue;
      const pl = L.polyline(line, {
        color: lineColor(r.type),
        weight: r.type === 'bike' ? 3 : 4,
        opacity: 0.85,
        dashArray: r.approx ? '6 6' : null,
      });
      pl.bindPopup(
        `<div class="gw-pop"><b>${esc(r.name)}</b><span>${esc(r.sigun || r.region)} · ${r.km}km</span>` +
          `<button type="button" data-gw-open="${esc(r.id)}">자세히 보기 ›</button></div>`
      );
      pl.addTo(layer);
    }
  }, [routes, minis, filter, msg]);

  const walkCount = routes.filter((r) => r.type === 'walk').length;
  const drawnWalk = routes.filter((r) => r.type === 'walk' && minis[r.id]).length;

  return (
    <div className="gw-maptab">
      <div className="gw-chips">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" className={filter === key ? 'on' : ''} onClick={() => setFilter(key)}>{label}</button>
        ))}
      </div>
      <div className="gw-bigmap">
        <div ref={box} className="gw-bigmap-box" />
        {msg && <p className="gw-dmap-msg">{msg}</p>}
      </div>
      <p className="gw-map-note">
        선을 누르면 길 이름이 나와요 · 둘레길 모양 {drawnWalk}/{walkCount}개 (나머지는 받아 오는 중) · 자전거길은 시작·끝을 이은 점선이에요
      </p>
    </div>
  );
}
