import { useEffect, useRef, useState } from 'react';
import { ICON, TYPES } from './data';
import { addTiles, loadLeaflet } from './leaflet';
import { cleanList, distance, getPos, ImgBox, km, knownPos, clickable } from './shared';

// =========================================================
// 지도: 내 주변 / 이름으로 찾기, 종류 고르기, "이 지역에서 다시 찾기"
// =========================================================

const SEOUL = { lat: 37.5665, lng: 126.978 };
const remember = { type: '', mode: 'near', query: '' };

const pinIcon = (L, p, on) =>
  L.divIcon({
    className: '',
    html: `<div class="bt-pin t${p.typeId} ${on ? 'on' : ''}"><span>${ICON[p.typeId] || '🐾'}</span></div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
  });

export default function MapTab({ api, open }) {
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const pinsRef = useRef({});
  const skipMove = useRef(0);
  const [mapError, setMapError] = useState('');
  const [type, setType] = useState(remember.type);
  const [mode, setMode] = useState(remember.mode);
  const [query, setQuery] = useState(remember.query);
  const [typed, setTyped] = useState(remember.mode === 'search' ? remember.query : '');
  const [center, setCenter] = useState(null);
  const [items, setItems] = useState(null);
  const [note, setNote] = useState('');
  const [here, setHere] = useState(false);
  const [focused, setFocused] = useState(null);

  useEffect(() => {
    Object.assign(remember, { type, mode, query });
  }, [type, mode, query]);

  // 지도 만들기
  useEffect(() => {
    let alive = true;
    Promise.all([loadLeaflet(), getPos()])
      .then(([L, pos]) => {
        if (!alive || !boxRef.current) return;
        const start = pos || SEOUL;
        const map = L.map(boxRef.current, { zoomControl: false }).setView([start.lat, start.lng], 13);
        addTiles(L, map);
        if (pos) {
          L.marker([pos.lat, pos.lng], { icon: L.divIcon({ className: '', html: '<div class="bt-me-dot"></div>', iconSize: [18, 18] }), interactive: false }).addTo(map);
        }
        layerRef.current = L.layerGroup().addTo(map);
        map.on('moveend', () => {
          if (skipMove.current > 0) {
            skipMove.current -= 1;
            return;
          }
          setHere(true);
        });
        mapRef.current = map;
        setCenter(start);
      })
      .catch((err) => {
        if (!alive) return;
        setMapError(err.message || '지도를 불러오지 못했어요.');
        getPos().then((p) => alive && setCenter(p || SEOUL)); // 지도가 없어도 목록은 보여줘요
      });
    return () => {
      alive = false;
      if (mapRef.current) mapRef.current.remove();
      mapRef.current = null;
    };
  }, []);

  // 장소 불러오기
  useEffect(() => {
    if (!center) return undefined;
    let alive = true;
    setItems(null);
    setHere(false);
    const req = mode === 'search' && query ? api.search(query, type) : api.near(center.lat, center.lng, type, 10000);
    req
      .then((r) => {
        if (!alive) return;
        setNote(r.ok ? '' : r.message);
        setItems(r.ok ? cleanList(r.items, type).filter((p) => p.lat && p.lng) : []);
      })
      .catch(() => alive && (setItems([]), setNote('장소를 불러오지 못했어요.')));
    return () => {
      alive = false;
    };
  }, [api, mode, query, type, center]);

  // 핀 그리기
  useEffect(() => {
    const L = window.L;
    const map = mapRef.current;
    if (!L || !map || !layerRef.current || !items) return;
    layerRef.current.clearLayers();
    pinsRef.current = {};
    items.forEach((p) => {
      const m = L.marker([p.lat, p.lng], { icon: pinIcon(L, p, false) }).addTo(layerRef.current);
      m.on('click', () => setFocused(p.id));
      pinsRef.current[p.id] = m;
    });
    if (mode === 'search' && items.length) {
      skipMove.current += 1;
      map.fitBounds(L.latLngBounds(items.map((p) => [p.lat, p.lng])), { padding: [70, 70], maxZoom: 15 });
    }
  }, [items, mode]);

  // 고른 핀 강조 + 카드로 이동
  useEffect(() => {
    const L = window.L;
    if (!L || !items) return;
    items.forEach((p) => pinsRef.current[p.id]?.setIcon(pinIcon(L, p, p.id === focused)));
    const card = document.getElementById(`bt-mc-${focused}`);
    if (card) card.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [focused, items]);

  const searchHere = () => {
    if (!mapRef.current) return;
    const c = mapRef.current.getCenter();
    setMode('near');
    setTyped('');
    setCenter({ lat: c.lat, lng: c.lng });
  };
  const toMe = async () => {
    const p = await getPos();
    if (!p || !mapRef.current) return;
    skipMove.current += 1;
    mapRef.current.setView([p.lat, p.lng], 14);
    setMode('near');
    setCenter(p);
  };

  return (
    <div className="bt-mapwrap">
      <div className="bt-map" ref={boxRef} data-testid="buddytrip-map" />
      <div className="bt-mtop">
        <form
          className="bt-srch"
          onSubmit={(e) => {
            e.preventDefault();
            const q = typed.trim();
            if (!q) return;
            setMode('search');
            setQuery(q);
          }}
        >
          <span>🔍</span>
          <input placeholder="장소 이름으로 찾기" value={typed} maxLength={40} onChange={(e) => setTyped(e.target.value)} />
          <button type="submit">찾기</button>
        </form>
        <div className="bt-chips">
          {TYPES.map((t) => (
            <button key={t.id} type="button" className={`bt-chip ${t.id === type ? 'on' : ''}`} onClick={() => setType(t.id)}>
              {t.name}
            </button>
          ))}
        </div>
      </div>
      {here && (
        <button type="button" className="bt-here" onClick={searchHere}>
          🔄 이 지역에서 다시 찾기
        </button>
      )}
      <button type="button" className="bt-me" title="내 위치" onClick={toMe}>
        📍
      </button>
      <div className="bt-mcards">
        {mapError && !items?.length && <div className="bt-mc-empty">{mapError}</div>}
        {!mapError && items === null && <div className="bt-mc-empty">불러오는 중…</div>}
        {!mapError && items && !items.length && (
          <div className="bt-mc-empty">{note || '이 근처에는 동반 장소가 없어요. 지도를 옮겨서 다시 찾아봐요'}</div>
        )}
        {items?.map((p) => {
          const d = p.dist != null && mode === 'near' ? km(p.dist) : km(distance(knownPos(), p));
          return (
            <div key={p.id} id={`bt-mc-${p.id}`} className={`bt-mc ${focused === p.id ? 'on' : ''}`} {...clickable(() => open(p))}>
              <ImgBox p={p} />
              <div className="t">
                <b>{p.title}</b>
                <small>{[p.area, d].filter(Boolean).join(' · ')}</small>
                <span className="bt-tg">{p.type}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
