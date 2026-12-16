import { useEffect, useRef, useState } from 'react';
import { PACKS } from './data';
import { addTiles, loadLeaflet } from './leaflet';
import { distance, Empty, ImgBox, km, mini, newId, clickable } from './shared';

// =========================================================
// 여행 코스: 코스 고르기 · 지도(순서 점선) · 장소 순서 바꾸기 · 여행 준비물 체크리스트
// 바꿀 때마다 서버에 코스 전체를 저장해요.
// =========================================================

const basicCheck = () => PACKS['기본'].map(([t, e]) => ({ t, e, done: false }));

function CourseMap({ course }) {
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const key = course.items.map((s) => s.id).join(',');

  useEffect(() => {
    let alive = true;
    loadLeaflet()
      .then((L) => {
        if (!alive || !boxRef.current) return;
        if (mapRef.current) mapRef.current.remove();
        const map = L.map(boxRef.current, { zoomControl: false, attributionControl: false, scrollWheelZoom: false });
        mapRef.current = map;
        addTiles(L, map);
        const pts = course.items.filter((s) => s.lat && s.lng);
        if (!pts.length) {
          map.setView([36.4, 127.9], 6);
          return;
        }
        course.items.forEach((s, i) => {
          if (!s.lat) return;
          L.marker([s.lat, s.lng], {
            icon: L.divIcon({ className: '', html: `<div class="bt-npin">${i + 1}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }),
          }).addTo(map);
        });
        if (pts.length > 1) L.polyline(pts.map((s) => [s.lat, s.lng]), { color: '#FF8A00', weight: 4, dashArray: '8 8' }).addTo(map);
        if (pts.length === 1) map.setView([pts[0].lat, pts[0].lng], 13);
        else map.fitBounds(L.latLngBounds(pts.map((s) => [s.lat, s.lng])), { padding: [36, 36] });
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (mapRef.current) mapRef.current.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div className="bt-cmap">
      <div className="bt-cmap-in" ref={boxRef} />
    </div>
  );
}

function Checklist({ course, save, toast }) {
  const [text, setText] = useState('');
  const check = course.check;
  const n = check.length;
  const m = check.filter((x) => x.done).length;
  const put = (next) => save({ ...course, check: next }).catch(() => {});

  return (
    <div className="bt-ckwrap" data-testid="buddytrip-checklist">
      <div className="bt-ckhead">
        <div className="ic">🎒</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>여행 준비물</b>
          <small data-testid="buddytrip-check-count">
            {n}개 중 {m}개 챙겼어요{m === n && n ? ' · 준비 끝!' : m ? ' · 조금만 더!' : ''}
          </small>
          <div className="bt-bar">
            <i style={{ width: `${n ? (m / n) * 100 : 0}%` }} />
          </div>
        </div>
      </div>
      <div className="bt-packs">
        {Object.keys(PACKS).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              const add = PACKS[k].filter(([t]) => !check.some((x) => x.t === t)).map(([t, e]) => ({ t, e, done: false }));
              toast(add.length ? `${k} 준비물 ${add.length}개를 더했어요` : '이미 다 들어 있어요');
              if (add.length) put([...check, ...add].slice(0, 60));
            }}
          >
            ＋ {k}
          </button>
        ))}
      </div>
      {check.map((x, i) => (
        <div
          key={`${x.t}-${i}`}
          className={`bt-it ${x.done ? 'done' : ''}`}
          data-testid="buddytrip-check-item"
          {...clickable(() => put(check.map((y, j) => (j === i ? { ...y, done: !y.done } : y))))}
        >
          <span className="cb">{x.done ? '✓' : ''}</span>
          <span className="tx">{x.t}</span>
          <span className="em">{x.e || '📝'}</span>
          <button
            type="button"
            className="x"
            aria-label="준비물 지우기"
            onClick={(e) => {
              e.stopPropagation();
              put(check.filter((_, j) => j !== i));
            }}
          >
            ✕
          </button>
        </div>
      ))}
      <form
        className="bt-ckadd"
        onSubmit={(e) => {
          e.preventDefault();
          const t = text.trim();
          if (!t) return;
          if (n >= 60) {
            toast('준비물은 60개까지 넣을 수 있어요');
            return;
          }
          put([...check, { t, e: '📝', done: false }]);
          setText('');
        }}
      >
        <input maxLength={20} placeholder="＋ 준비물 직접 추가하기" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit">추가</button>
      </form>
      {m === n && n > 0 && <div className="bt-ckdone">🎉 준비물을 다 챙겼어요! 즐거운 여행 되세요</div>}
    </div>
  );
}

export default function Course({ api, courses, cid, liked, open, go, toast, saveCourse, deleteCourse, name }) {
  const [form, setForm] = useState(null); // 'new' | 'rename' | null
  const [text, setText] = useState('');
  const [wx, setWx] = useState(null);
  const c = courses.find((x) => x.id === cid) || courses[0];
  const likedList = Object.values(liked);

  // 예전에 만든 코스에 준비물이 없으면 기본 준비물을 넣어요
  const course = c && !Array.isArray(c.check) ? { ...c, check: basicCheck() } : c;

  const first = course?.items.find((s) => s.lat);
  useEffect(() => {
    setWx(null);
    if (!first) return undefined;
    let alive = true;
    api
      .weather(first.lat, first.lng)
      .then((w) => alive && w.ok && setWx(w.weather))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [api, first?.lat, first?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = (nm, items = []) => {
    const nc = { id: newId(), name: nm.slice(0, 20), items, check: basicCheck() };
    saveCourse(nc, '새 코스를 만들었어요')
      .then(() => go('course', nc.id))
      .catch(() => {});
  };

  const submit = (e) => {
    e.preventDefault();
    const nm = text.trim();
    if (!nm) {
      toast('이름을 써 주세요');
      return;
    }
    if (form === 'rename' && course) saveCourse({ ...course, name: nm }, '이름을 바꿨어요').catch(() => {});
    else create(nm);
    setForm(null);
    setText('');
  };

  if (!course) {
    return (
      <>
        <div className="bt-ctop">
          <b>여행 코스</b>
        </div>
        <Empty title="아직 만든 코스가 없어요">
          장소 화면에서 "＋ 코스에 담기"를 누르거나
          <br />
          아래에서 새 코스를 만들어요
        </Empty>
        {likedList.length > 0 && (
          <button type="button" className="bt-more" onClick={() => create('찜한 곳 코스', likedList.slice(0, 50).map(mini))}>
            ♥ 찜한 곳 {likedList.length}개로 코스 만들기
          </button>
        )}
        <form className="bt-newc" onSubmit={submit}>
          <input data-testid="buddytrip-course-name" maxLength={20} placeholder={`코스 이름 (예: ${name}와 강릉 하루)`} value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit">만들기</button>
        </form>
      </>
    );
  }

  // 거리 계산 (직선거리)
  const legs = [];
  let total = 0;
  for (let i = 1; i < course.items.length; i += 1) {
    const m = distance(course.items[i - 1], course.items[i]);
    legs.push(m);
    if (m) total += m;
  }
  const move = (i, j) => {
    const items = [...course.items];
    [items[i], items[j]] = [items[j], items[i]];
    saveCourse({ ...course, items }).catch(() => {});
  };
  const missing = likedList.filter((l) => !course.items.some((x) => x.id === l.id));

  return (
    <>
      <div className="bt-ctop">
        <b data-testid="buddytrip-course-title">{course.name}</b>
        <div className="acts">
          <button
            type="button"
            onClick={() => {
              setForm(form === 'rename' ? null : 'rename');
              setText(course.name);
            }}
          >
            ✏️ 이름
          </button>
          <button
            type="button"
            aria-label="코스 지우기"
            onClick={() => {
              if (window.confirm(`‘${course.name}’ 코스를 지울까요?`)) {
                deleteCourse(course.id);
                go('course');
              }
            }}
          >
            🗑
          </button>
        </div>
      </div>
      <div className="bt-chips bt-ctabs">
        {courses.map((x) => (
          <button key={x.id} type="button" className={`bt-chip ${x.id === course.id ? 'on' : ''}`} onClick={() => go('course', x.id)}>
            {x.name}
          </button>
        ))}
        <button
          type="button"
          className="bt-chip add"
          onClick={() => {
            setForm(form === 'new' ? null : 'new');
            setText('');
          }}
        >
          ＋ 새 코스
        </button>
      </div>
      {form && (
        <form className="bt-newc" onSubmit={submit}>
          <input data-testid="buddytrip-course-name" maxLength={20} placeholder={form === 'rename' ? '바꿀 이름' : '새 코스 이름'} value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit">{form === 'rename' ? '바꾸기' : '만들기'}</button>
        </form>
      )}
      <div className="bt-course-grid">
        <div className="bt-course-mapcol">
          <CourseMap course={course} />
          <div className="bt-csum">
            <div>
              <b>{course.items.length}곳</b>
              <small>장소</small>
            </div>
            <div>
              <b>{total ? km(total) : '-'}</b>
              <small>총 직선거리</small>
            </div>
            <div>
              <b>{wx ? `${wx.icon} ${wx.temp}°` : '-'}</b>
              <small>첫 장소 날씨</small>
            </div>
          </div>
        </div>
        <div className="bt-stops">
          {course.items.length ? (
            course.items.map((s, i) => (
              <div key={s.id}>
                {i > 0 && <div className="bt-leg">↓ 직선 {legs[i - 1] ? km(legs[i - 1]) : '?'}</div>}
                <div className="bt-stop" data-testid="buddytrip-stop">
                  <span className="n">{i + 1}</span>
                  <ImgBox p={s} />
                  <div className="txt" {...clickable(() => open(s))}>
                    <b>{s.title}</b>
                    <small>{[s.type, s.area].filter(Boolean).join(' · ')}</small>
                  </div>
                  <div className="ord">
                    <button type="button" aria-label="위로" disabled={i === 0} onClick={() => move(i, i - 1)}>
                      ▲
                    </button>
                    <button type="button" aria-label="아래로" disabled={i === course.items.length - 1} onClick={() => move(i, i + 1)}>
                      ▼
                    </button>
                  </div>
                  <button
                    type="button"
                    className="rm"
                    aria-label="코스에서 빼기"
                    onClick={() => saveCourse({ ...course, items: course.items.filter((_, j) => j !== i) }).catch(() => {})}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))
          ) : (
            <Empty title="아직 담은 곳이 없어요">장소 화면에서 "＋ 코스에 담기"를 눌러요</Empty>
          )}
          {missing.length > 0 && (
            <button
              type="button"
              className="bt-more"
              style={{ margin: '12px 0 0', width: '100%' }}
              onClick={() => saveCourse({ ...course, items: [...course.items, ...missing.map(mini)].slice(0, 50) }, '찜한 곳을 모두 담았어요').catch(() => {})}
            >
              ♥ 찜한 곳 모두 담기
            </button>
          )}
          <Checklist course={course} save={saveCourse} toast={toast} />
        </div>
      </div>
    </>
  );
}
