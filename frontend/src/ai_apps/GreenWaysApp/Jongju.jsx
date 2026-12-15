// =========================================================
// 종주 탭 (C안 · 티켓형)
// 국토종주 자전거길 13구간 + 코리아둘레길 4개
// "목표 등록" → "완주했어요" 버튼으로 내 종주 상태를 바꿔요 (계정별로 저장)
// =========================================================

import { useEffect, useRef, useState } from 'react';
import { IMG, JONGJU, KR_MAP, krXY } from './data';
import { lineColor, loadLeaflet, makeMap } from './leaflet';

const LABEL = { no: '시작 전', go: '진행 중', done: '완주' };
const photoMemo = {};       // 길 id → 고정 사진
const photoAsked = new Set();

function Ring({ pct, size = 34, stroke = 5 }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#D3E6DD" strokeWidth={stroke} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#0E7A57" strokeWidth={stroke}
        strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

function MiniMap({ items, statusOf }) {
  const path = (it) => 'M' + it.path.map((p) => krXY(p).join(',')).join('L');
  const by = (st) => items.filter((it) => statusOf(it.id) === st);
  return (
    <svg viewBox={`0 0 ${KR_MAP.w} ${KR_MAP.h}`} className="gw-jj-map" role="img" aria-label="종주 진행 지도">
      <defs>
        <filter id="gwJjGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" /></filter>
      </defs>
      <path d={KR_MAP.d} fill="#0F4D3A" stroke="#1F7A5C" strokeWidth="1.6" strokeLinejoin="round" />
      {by('no').map((it) => <path key={it.id} d={path(it)} fill="none" stroke="#4A7A69" strokeWidth="3.4" strokeLinecap="round" strokeDasharray="1 7" />)}
      {[...by('go'), ...by('done')].map((it) => <path key={`g${it.id}`} d={path(it)} fill="none" stroke="#45E0B0" strokeWidth="12" opacity=".6" filter="url(#gwJjGlow)" strokeLinecap="round" />)}
      {by('go').map((it) => <path key={it.id} d={path(it)} fill="none" stroke="#45E0B0" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />)}
      {by('done').map((it) => <path key={it.id} d={path(it)} fill="none" stroke="#B8F5DF" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />)}
    </svg>
  );
}

// 지도 크게 보기 (진짜 지도 위에)
function BigMap({ group, statusOf, onClose }) {
  const box = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [msg, setMsg] = useState('지도를 불러오는 중…');

  useEffect(() => {
    let map = null;
    let alive = true;
    loadLeaflet()
      .then((L) => {
        if (!alive || !box.current) return;
        setMsg('');
        map = makeMap(L, box.current, 7);
        const style = {
          done: { color: lineColor('bike'), weight: 6, opacity: 1 },
          go: { color: '#21B989', weight: 6, opacity: 1 },
          no: { color: '#7FA696', weight: 4, opacity: 0.9, dashArray: '2 9' },
        };
        const lines = [];
        for (const st of ['no', 'go', 'done']) {
          for (const it of group.items.filter((x) => statusOf(x.id) === st)) {
            if (st === 'go') L.polyline(it.path, { color: '#45E0B0', weight: 14, opacity: 0.35 }).addTo(map);
            const line = L.polyline(it.path, style[st]).addTo(map);
            line.bindPopup(`<b>${it.name}</b><br>${it.from} → ${it.to}<br>${it.km.toLocaleString()}km · ${LABEL[st]}`);
            lines.push(line);
          }
        }
        map.fitBounds(L.featureGroup(lines).getBounds(), { padding: [24, 24] });
      })
      .catch((err) => alive && setMsg(err.message));
    const onKey = (e) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => {
      alive = false;
      window.removeEventListener('keydown', onKey);
      if (map) map.remove();
    };
    // 열려 있는 동안에는 상태가 바뀌지 않아서, 처음 한 번만 그려요
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="gw-jj-full" role="dialog" aria-label={`${group.title} 지도`}>
      <div className="gw-jj-full-top">
        <b>{group.title} 지도</b>
        <button type="button" onClick={onClose} aria-label="닫기">✕</button>
      </div>
      <div className="gw-jj-full-map">
        <div ref={box} className="gw-bigmap-box" />
        {msg && <p className="gw-dmap-msg">{msg}</p>}
      </div>
      <div className="gw-jj-full-lg">
        <span><i className="done" />완주</span>
        <span><i className="go" />진행 중</span>
        <span><i className="no" />시작 전</span>
        <em>선을 누르면 길 이름이 나와요</em>
      </div>
    </div>
  );
}

export default function Jongju({ api, jongju, onMark }) {
  const [kind, setKind] = useState('bike');
  const [filter, setFilter] = useState('all');
  const [big, setBig] = useState(false);
  const [, setTick] = useState(0);

  const statusOf = (id) => jongju[id]?.st || 'no';
  const group = JONGJU[kind];

  let totalKm = 0;
  let doneKm = 0;
  const count = { no: 0, go: 0, done: 0 };
  for (const it of group.items) {
    const st = statusOf(it.id);
    count[st] += 1;
    totalKm += it.km;
    if (st === 'done') doneKm += it.km;
  }
  const pct = totalKm ? Math.round((doneKm / totalKm) * 100) : 0;
  const list = group.items.filter((it) => filter === 'all' || statusOf(it.id) === filter);

  // 고정 사진 찾기 (정해 둔 장소 이름으로)
  useEffect(() => {
    for (const it of list) {
      if (photoMemo[it.id] || photoAsked.has(it.id)) continue;
      photoAsked.add(it.id);
      (async () => {
        for (const [keyword, sido] of it.photos || []) {
          try {
            const res = await api.placePhoto(keyword, sido);
            if (res.photo) {
              photoMemo[it.id] = res.photo;
              setTick((n) => n + 1);
              return;
            }
            if (res.retry) break;
          } catch {
            break;
          }
        }
        setTimeout(() => photoAsked.delete(it.id), 60 * 1000);   // 1분 뒤 다시 찾을 수 있게
      })();
    }
  });

  const mark = (it, st) => onMark({ kind: 'jongju', item_id: it.id, status: st, name: it.name, km: it.km, route_type: kind });

  return (
    <div className="gw-jj">
      <div className="gw-jj-head"><h1>종주</h1><Ring pct={pct} /></div>

      <div className="gw-jj-kind">
        <button type="button" className={kind === 'bike' ? 'on' : ''} onClick={() => { setKind('bike'); setFilter('all'); }}>🚲 자전거길</button>
        <button type="button" className={kind === 'walk' ? 'on' : ''} onClick={() => { setKind('walk'); setFilter('all'); }}>🥾 둘레길</button>
      </div>

      <section className="gw-jj-card">
        <div className="gw-jj-card-l">
          <p className="gw-jj-ttl">{group.title}</p>
          <p className="gw-jj-pct" data-testid="greenways-jongju-pct">{pct}<small>%</small></p>
          <p className="gw-jj-of">{totalKm.toLocaleString()}km 중 {doneKm.toLocaleString()}km</p>
          <div className="gw-jj-kv">
            <div><b>{count.done}</b><span>완주</span></div>
            <div><b className="mint">{count.go}</b><span>진행 중</span></div>
            <div><b className="dim">{count.no}</b><span>남은 길</span></div>
          </div>
        </div>
        <button type="button" className="gw-jj-card-r" onClick={() => setBig(true)} aria-label="지도 크게 보기">
          <MiniMap items={group.items} statusOf={statusOf} />
          <span className="gw-jj-zoom">⤢ 크게 보기</span>
        </button>
      </section>

      <div className="gw-jj-tabs">
        {[['all', '전체'], ['go', '진행 중'], ['done', '완주'], ['no', '시작 전']].map(([k, t]) => (
          <button key={k} type="button" className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{t}</button>
        ))}
      </div>

      <div className="gw-jj-list">
        {list.length ? list.map((it) => {
          const st = statusOf(it.id);
          const p = photoMemo[it.id];
          return (
            <article key={it.id} className={`gw-jj-tk ${st}`} data-testid={`greenways-jj-${it.id}`}>
              <div className="gw-jj-stub" />
              <div className="gw-jj-bd">
                <div className="gw-jj-ph" style={{ backgroundImage: `url('${p?.thumb || IMG(it.img)}')` }}>
                  {st === 'done' && <b>✓</b>}
                </div>
                <div className="gw-jj-txt">
                  <h3>{it.name}</h3>
                  <p>{it.from} → {it.to}</p>
                  <p className="gw-jj-km">{it.km.toLocaleString()}km · {LABEL[st]}</p>
                </div>
              </div>
              <div className="gw-jj-ac">
                {st === 'no' && <button type="button" className="gw-jj-btn add" onClick={() => mark(it, 'go')}>＋ 목표 등록</button>}
                {st === 'go' && (
                  <>
                    <button type="button" className="gw-jj-btn fin" onClick={() => mark(it, 'done')}>완주했어요</button>
                    <button type="button" className="gw-jj-undo" onClick={() => mark(it, 'none')}>목표 취소</button>
                  </>
                )}
                {st === 'done' && (
                  <>
                    <span className="gw-jj-btn ok">✓ {String(jongju[it.id]?.date || '').slice(5).replace('-', '.')}</span>
                    <button type="button" className="gw-jj-undo" onClick={() => mark(it, 'go')}>되돌리기</button>
                  </>
                )}
              </div>
            </article>
          );
        }) : <p className="gw-empty">여기에 해당하는 길이 없어요.</p>}
      </div>
      <p className="gw-credit">사진: 한국관광공사 관광정보 · 관광사진 (공공누리)</p>

      {big && <BigMap group={group} statusOf={statusOf} onClose={() => setBig(false)} />}
    </div>
  );
}
