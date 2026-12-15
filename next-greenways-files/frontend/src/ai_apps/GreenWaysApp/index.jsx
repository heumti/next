// =========================================================
// GreenWays 둘레길 · 자전거길 (next-greenways)
// 홈(목록 · 테마 · 검색 · 내 주변 길) / 지도 / 종주 / 나의 기록 + 길 상세(지도 · 날씨)
// 헤더 · 뒤로가기 · 이용 시간은 포털(AppWorkspacePage)이 맡아요.
// =========================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GW_CSS } from './styles';
import { errorText, gwApi } from './api';
import { Icon } from './shared';
import Home from './Home';
import Detail from './Detail';
import MapTab from './MapTab';
import Jongju from './Jongju';
import Record from './Record';

const TABS = [
  ['home', '홈', 'home'],
  ['map', '지도', 'map'],
  ['jongju', '종주', 'flag'],
  ['record', '나의 기록', 'chart'],
];

export default function GreenWaysApp({ service }) {
  const slug = service?.slug || 'next-greenways';
  const api = useMemo(() => gwApi(slug), [slug]);

  const [tab, setTab] = useState('home');
  const [detailId, setDetailId] = useState(null);
  const [type, setType] = useState('walk');
  const [walks, setWalks] = useState(null);
  const [bikes, setBikes] = useState(null);
  const [notes, setNotes] = useState({ walk: '', bike: '' });
  const [marks, setMarks] = useState({ done: {}, jongju: {} });
  const [minis, setMinis] = useState({});
  const [photos, setPhotos] = useState({});
  const [toast, setToast] = useState('');
  const rootRef = useRef(null);

  // ---------- 안내 글 ----------
  const toastTimer = useRef(null);
  const showToast = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2200);
  }, []);

  // ---------- 처음: 내 기록 + 둘레길 ----------
  useEffect(() => {
    api.init().then((res) => setMarks({ done: res.done || {}, jongju: res.jongju || {} })).catch(() => {});
    api
      .walks()
      .then((res) => {
        setWalks(res.routes || []);
        setNotes((n) => ({ ...n, walk: res.note || '' }));
      })
      .catch((err) => {
        setWalks([]);
        setNotes((n) => ({ ...n, walk: errorText(err, '둘레길을 불러오지 못했어요.') }));
      });
  }, [api]);

  // ---------- 자전거길 (필요할 때 한 번만) ----------
  const bikesAsked = useRef(false);
  const needBikes = useCallback(() => {
    if (bikesAsked.current) return;
    bikesAsked.current = true;
    api
      .bikes()
      .then((res) => {
        setBikes(res.routes || []);
        setNotes((n) => ({ ...n, bike: res.note || '' }));
      })
      .catch((err) => {
        bikesAsked.current = false;
        setBikes([]);
        setNotes((n) => ({ ...n, bike: errorText(err, '자전거길을 불러오지 못했어요.') }));
      });
  }, [api]);

  // ---------- 둘레길 모양 (지도 · 내 주변 길) ----------
  const shapesTimer = useRef(null);
  const shapesTries = useRef(0);
  const needShapes = useCallback(() => {
    if (shapesTimer.current) return;
    const load = () => {
      api
        .shapes()
        .then((res) => {
          setMinis(res.shapes || {});
          shapesTries.current += 1;
          // 아직 다 못 받았으면 10초 뒤에 다시 물어봐요 (최대 12번)
          if (res.done < res.total && shapesTries.current < 12) shapesTimer.current = setTimeout(load, 10000);
        })
        .catch(() => {});
    };
    shapesTimer.current = setTimeout(load, 0);
  }, [api]);
  useEffect(() => () => clearTimeout(shapesTimer.current), []);

  const routes = useMemo(() => [...(walks || []), ...(bikes || [])], [walks, bikes]);
  const starts = useMemo(() => {
    const out = {};
    for (const [id, s] of Object.entries(minis)) out[id] = s.start;
    return out;
  }, [minis]);

  // ---------- 사진 (한 번에 3개씩 찾아요) ----------
  const photoState = useRef({ waiting: [], working: 0, asked: new Set(), tries: {} });
  const runPhotos = useCallback(() => {
    const st = photoState.current;
    while (st.working < 3 && st.waiting.length) {
      const id = st.waiting.shift();
      st.working += 1;
      api
        .photo(id)
        .then((res) => {
          if (res.photo) {
            const img = new Image();
            img.onload = () => setPhotos((p) => ({ ...p, [id]: res.photo }));
            img.onerror = () => setPhotos((p) => ({ ...p, [id]: null }));
            img.src = res.photo.thumb;
          } else if (res.retry) {
            // 사용 횟수 초과 같은 잠깐의 오류 → 1분, 2분, 4분 … 뒤에 다시 (최대 5번)
            const n = (st.tries[id] || 0) + 1;
            st.tries[id] = n;
            setPhotos((p) => ({ ...p, [id]: null }));
            if (n <= 5) {
              setTimeout(() => {
                setPhotos((p) => {
                  const next = { ...p };
                  delete next[id];
                  return next;
                });
                st.waiting.push(id);
                runPhotos();
              }, 60000 * 2 ** (n - 1));
            }
          } else {
            setPhotos((p) => ({ ...p, [id]: null }));
          }
        })
        .catch(() => setPhotos((p) => ({ ...p, [id]: null })))
        .finally(() => {
          st.working -= 1;
          runPhotos();
        });
    }
  }, [api]);
  const wantPhoto = useCallback(
    (r) => {
      const st = photoState.current;
      if (!r || r.sample || st.asked.has(r.id)) return;
      st.asked.add(r.id);
      st.waiting.push(r.id);
      runPhotos();
    },
    [runPhotos]
  );

  // ---------- 내 기록 ----------
  const mark = useCallback(
    (body) =>
      api
        .mark(body)
        .then((res) => {
          setMarks({ done: res.done || {}, jongju: res.jongju || {} });
          return res;
        })
        .catch((err) => {
          showToast(`⚠️ ${errorText(err, '기록을 저장하지 못했어요.')}`);
          throw err;
        }),
    [api, showToast]
  );

  const onMarkJongju = (body) => {
    mark(body)
      .then(() => {
        const msg = { go: `🎯 ${body.name}을(를) 목표로 등록했어요`, done: `🎉 ${body.name} 완주! 축하해요`, none: '목표를 취소했어요' };
        showToast(body.status === 'go' && marks.jongju[body.item_id]?.st === 'done' ? '진행 중으로 되돌렸어요' : msg[body.status]);
      })
      .catch(() => {});
  };

  const toggleDone = (r) => {
    const on = !!marks.done[r.id];
    mark({ kind: 'done', item_id: r.id, status: on ? 'none' : 'done', name: r.name, route_type: r.type, region: r.region || '', km: Number(r.km) || 0 })
      .then(() => showToast(on ? '완주 기록을 지웠어요' : '🎉 완주! 나의 기록에 저장했어요'))
      .catch(() => {});
  };

  const removeDone = (x) => {
    mark({ kind: 'done', item_id: x.id, status: 'none' })
      .then(() => showToast('완주 기록을 지웠어요'))
      .catch(() => {});
  };

  // ---------- 화면 바꾸기 ----------
  const openRoute = useCallback((id) => {
    setDetailId(id);
    rootRef.current?.scrollIntoView({ block: 'start' });
  }, []);
  const goTab = (key) => {
    setDetailId(null);
    setTab(key);
    rootRef.current?.scrollIntoView({ block: 'start' });
  };

  const loading = type === 'walk' ? walks === null : bikes === null;
  const jongjuDone = Object.values(marks.jongju).filter((v) => v.st === 'done').length;

  return (
    <div className="gw" ref={rootRef}>
      <style>{GW_CSS}</style>

      <nav className="gw-tabs" aria-label="GreenWays 메뉴">
        <span className="gw-logo" data-testid="greenways-title"><span className="gw-leaf">🌿</span>GreenWays</span>
        <div className="gw-tab-row">
          {TABS.map(([key, label, ic]) => (
            <button key={key} type="button" data-testid={`greenways-tab-${key}`} className={tab === key && !detailId ? 'on' : ''} onClick={() => goTab(key)}>
              <Icon name={ic} size={17} />
              {label}
            </button>
          ))}
        </div>
      </nav>

      <main className="gw-main">
        {detailId ? (
          <Detail
            api={api}
            id={detailId}
            base={routes.find((r) => r.id === detailId)}
            photo={photos[detailId]}
            wantPhoto={wantPhoto}
            doneInfo={marks.done[detailId]}
            onToggleDone={toggleDone}
            onBack={() => setDetailId(null)}
          />
        ) : tab === 'home' ? (
          <Home
            routes={routes}
            loading={loading}
            notes={type === 'walk' ? notes.walk : notes.bike}
            type={type}
            setType={setType}
            photos={photos}
            wantPhoto={wantPhoto}
            done={marks.done}
            starts={starts}
            onOpen={openRoute}
            needBikes={needBikes}
            needShapes={needShapes}
          />
        ) : tab === 'map' ? (
          <MapTab routes={routes} minis={minis} needBikes={needBikes} needShapes={needShapes} onOpen={openRoute} />
        ) : tab === 'jongju' ? (
          <Jongju api={api} jongju={marks.jongju} onMark={onMarkJongju} />
        ) : (
          <Record done={marks.done} jongjuDone={jongjuDone} onOpen={openRoute} onRemove={removeDone} />
        )}
      </main>

      <div className={`gw-toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">{toast}</div>
    </div>
  );
}
