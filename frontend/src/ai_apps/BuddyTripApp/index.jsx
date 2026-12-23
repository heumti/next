// =========================================================
// BuddyTrip 반려동물 동반 여행 (next-buddytrip)
// 홈(날씨 추천 · 지역별 · 내 주변) / 지도 / 코스(준비물) / 기록(달력 · 사진 · 메모 · 찜) / 프로필
// + 지역 화면, 장소 상세(동반 조건 · 날씨)
// 헤더 · 뒤로가기 · 이용 시간은 포털(AppWorkspacePage)이 맡아요.
// 내 기록은 로그인한 계정마다 서버(서비스 전용 DB)에 저장돼요.
// =========================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BT_CSS } from './styles';
import { btApi, errorText } from './api';
import { mini, newId, PAW } from './shared';
import { PACKS } from './data';
import Home from './Home';
import Region from './Region';
import MapTab from './MapTab';
import Place from './Place';
import Course from './Course';
import Record from './Record';
import Onboard from './Onboard';

const TABS = [
  ['home', '홈', <path key="i" d="M12 3 3 10v11h6v-6h6v6h6V10z" fill="currentColor" />],
  ['map', '지도', <path key="i" d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z" fill="none" stroke="currentColor" strokeWidth="2.2" />],
  ['course', '코스', (
    <g key="i" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" />
    </g>
  )],
  ['record', '기록', (
    <g key="i" fill="currentColor">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 4-6 8-6s8 2 8 6z" />
    </g>
  )],
];

export default function BuddyTripApp({ service }) {
  const slug = service?.slug || 'next-buddytrip';
  const api = useMemo(() => btApi(slug), [slug]);

  // 화면: { name: home|map|course|record|region|place, id, tab }
  const [view, setView] = useState({ name: 'home', tab: 'home' });
  const stack = useRef([]);
  const [enterKey, setEnterKey] = useState(0);

  // 내 기록
  const [loaded, setLoaded] = useState(false);
  const [hasKey, setHasKey] = useState(true);
  const [profile, setProfile] = useState(null);
  const [visited, setVisited] = useState({});
  const [liked, setLiked] = useState({});
  const [courses, setCourses] = useState([]);
  const [editProfile, setEditProfile] = useState(false);

  const [toastMsg, setToastMsg] = useState('');
  const [sheet, setSheet] = useState(null);   // 코스 고르기 창
  const [viewer, setViewer] = useState(null); // 사진 크게 보기
  const rootRef = useRef(null);
  const homeState = useRef({ type: '', query: '' });

  // ---------- 안내 글 ----------
  const toastTimer = useRef(null);
  const toast = useCallback((msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 2000);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const fail = useCallback((err, fallback) => toast(`⚠️ ${errorText(err, fallback)}`), [toast]);

  // ---------- 처음: 내 기록 ----------
  useEffect(() => {
    api
      .init()
      .then((res) => {
        setHasKey(!!res.has_key);
        setProfile(res.profile || null);
        setVisited(res.visited || {});
        setLiked(res.liked || {});
        setCourses(res.courses || []);
      })
      .catch((err) => fail(err, '내 기록을 불러오지 못했어요.'))
      .finally(() => setLoaded(true));
  }, [api, fail]);

  // ---------- 화면 바꾸기 ----------
  const show = useCallback((next) => {
    setView(next);
    setEnterKey((k) => k + 1);
    setSheet(null);
    setViewer(null);
    rootRef.current?.scrollIntoView({ block: 'start' });
  }, []);
  const go = useCallback(
    (name, id) => {
      stack.current.push(view);
      const tab = ['home', 'map', 'course', 'record'].includes(name) ? name : view.tab;
      show({ name, id, tab });
    },
    [view, show]
  );
  const goTab = (name) => {
    stack.current = [];
    show({ name, tab: name });
  };
  const back = useCallback(() => {
    const prev = stack.current.pop();
    show(prev || { name: 'home', tab: 'home' });
  }, [show]);
  const openPlace = useCallback((p) => go('place', String(p.id)), [go]);

  // ---------- 찜 ----------
  const onLike = useCallback(
    (p, btn) => {
      const id = String(p.id);
      const on = !liked[id];
      const before = liked[id];
      setLiked((l) => {
        const n = { ...l };
        if (on) n[id] = { ...mini(p), t: Date.now() };
        else delete n[id];
        return n;
      });
      if (btn) {
        btn.classList.remove('bt-pop');
        void btn.offsetWidth; // 하트가 콩!
        btn.classList.add('bt-pop');
      }
      toast(on ? '♥ 찜했어요!' : '찜을 취소했어요');
      api
        .like(mini(p), on)
        .then((res) => {
          if (on && res.item) setLiked((l) => ({ ...l, [id]: res.item }));
        })
        .catch((err) => {
          setLiked((l) => {
            const n = { ...l };
            if (before) n[id] = before;
            else delete n[id];
            return n;
          });
          fail(err, '찜을 저장하지 못했어요.');
        });
    },
    [api, liked, toast, fail]
  );

  // ---------- 다녀왔어요 ----------
  const onVisit = useCallback(
    (p) => {
      const id = String(p.id);
      const on = !visited[id];
      if (!on && !window.confirm('다녀온 기록을 지울까요? (사진·메모도 함께 지워져요)')) return;
      api
        .visit(mini(p), on)
        .then((res) => {
          setVisited((v) => {
            const n = { ...v };
            if (on) n[id] = res.item;
            else delete n[id];
            return n;
          });
          toast(on ? '🎉 기록했어요! 기록 탭에서 사진·메모를 남겨요' : '기록을 지웠어요');
        })
        .catch((err) => fail(err, '기록을 저장하지 못했어요.'));
    },
    [api, visited, toast, fail]
  );

  const updateVisit = useCallback((item) => setVisited((v) => ({ ...v, [item.id]: item })), []);

  // ---------- 코스 ----------
  const saveCourse = useCallback(
    (course, msg) => {
      const prev = courses;
      setCourses((cs) => (cs.some((c) => c.id === course.id) ? cs.map((c) => (c.id === course.id ? course : c)) : [...cs, course]));
      if (msg) toast(msg);
      return api.courseSave(course).catch((err) => {
        setCourses(prev);
        fail(err, '코스를 저장하지 못했어요.');
        throw err;
      });
    },
    [api, courses, toast, fail]
  );
  const deleteCourse = useCallback(
    (id) => {
      const prev = courses;
      setCourses((cs) => cs.filter((c) => c.id !== id));
      toast('코스를 지웠어요');
      api.courseDelete(id).catch((err) => {
        setCourses(prev);
        fail(err, '코스를 지우지 못했어요.');
      });
    },
    [api, courses, toast, fail]
  );

  // "코스에 담기" 누르면 나오는 창
  const pickCourse = useCallback((p) => setSheet({ place: p }), []);
  const putInCourse = (cid) => {
    const p = sheet.place;
    setSheet(null);
    let c;
    if (cid === 'new') {
      const area = (p.area || '').split(' ')[0];
      c = {
        id: newId(),
        name: `${area ? `${area} ` : ''}여행 코스 ${courses.length + 1}`.slice(0, 20),
        items: [],
        check: PACKS['기본'].map(([t, e]) => ({ t, e, done: false })),
      };
    } else {
      c = courses.find((x) => x.id === cid);
    }
    if (c.items.some((x) => x.id === String(p.id))) {
      toast('이미 담겨 있어요');
      return;
    }
    const next = { ...c, items: [...c.items, mini(p)] };
    saveCourse(next, `‘${next.name}’에 담았어요 (${next.items.length}번째)`).catch(() => {});
  };

  // ---------- 프로필 ----------
  const saveProfile = (name, size) =>
    api
      .profile(name, size)
      .then((res) => {
        setProfile(res.profile);
        if (editProfile) toast('저장했어요!');
        setEditProfile(false);
      })
      .catch((err) => fail(err, '프로필을 저장하지 못했어요.'));

  const name = profile?.name || '우리 아이';
  const common = { api, liked, onLike, open: openPlace, go, toast, fail, name };

  let body;
  if (view.name === 'map') body = <MapTab {...common} />;
  else if (view.name === 'course') body = <Course {...common} courses={courses} cid={view.id} saveCourse={saveCourse} deleteCourse={deleteCourse} />;
  else if (view.name === 'record') body = <Record {...common} profile={profile} visited={visited} courses={courses} tab={view.id || 'visit'} updateVisit={updateVisit} setViewer={setViewer} setVisited={setVisited} />;
  else if (view.name === 'region') body = <Region {...common} code={view.id} back={back} />;
  else if (view.name === 'place') body = <Place {...common} id={view.id} back={back} visited={visited} onVisit={onVisit} pickCourse={pickCourse} />;
  else body = <Home {...common} courses={courses} hasKey={hasKey} state={homeState.current} />;

  const showOnboard = loaded && (profile === null || editProfile);

  return (
    <div className="bt" ref={rootRef} data-testid="buddytrip-root">
      <style>{BT_CSS}</style>

      {showOnboard ? (
        <Onboard profile={profile} edit={profile !== null} onSave={saveProfile} onCancel={() => setEditProfile(false)} />
      ) : (
        <>
          <nav className="bt-tabs" aria-label="BuddyTrip 메뉴">
            <span className="bt-logo" data-testid="buddytrip-title">BuddyTrip {PAW}</span>
            <div className="bt-tab-row">
              {TABS.map(([key, label, icon]) => (
                <button key={key} type="button" data-testid={`buddytrip-tab-${key}`} className={view.tab === key ? 'on' : ''} onClick={() => goTab(key)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">{icon}</svg>
                  {label}
                </button>
              ))}
              <button type="button" data-testid="buddytrip-tab-profile" onClick={() => setEditProfile(true)}>
                {PAW}
                프로필
              </button>
            </div>
          </nav>

          <main key={enterKey} className={`bt-main enter ${view.name === 'map' ? 'full' : ''}`}>
            {loaded ? body : <div className="bt-empty" style={{ marginTop: 20 }}><b>불러오는 중…</b></div>}
          </main>
        </>
      )}

      {createPortal(
        <div className="bt bt-layer">
          {sheet && (
            <div className="bt-dim" onClick={(e) => e.target === e.currentTarget && setSheet(null)}>
              <div className="bt-psheet" data-testid="buddytrip-course-sheet">
                <h3>어느 코스에 담을까요?</h3>
                {courses.map((c) => {
                  const inIt = c.items.some((x) => x.id === String(sheet.place.id));
                  return (
                    <button key={c.id} type="button" className={`opt ${inIt ? 'in' : ''}`} onClick={() => putInCourse(c.id)}>
                      {c.name} <small>{inIt ? '✓ 담겨 있어요' : `${c.items.length}곳`}</small>
                    </button>
                  );
                })}
                <button type="button" className="opt" data-testid="buddytrip-course-new" onClick={() => putInCourse('new')}>
                  ＋ 새 코스 만들고 담기
                </button>
                <button type="button" className="close" onClick={() => setSheet(null)}>
                  닫기
                </button>
              </div>
            </div>
          )}
          {viewer && (
            <div className="bt-viewer" onClick={(e) => e.target === e.currentTarget && setViewer(null)}>
              <img src={viewer.src} alt="" />
              <button type="button" className="x" aria-label="닫기" onClick={() => setViewer(null)}>
                ✕
              </button>
              <button type="button" className="delp" onClick={viewer.onDelete}>
                🗑 사진 지우기
              </button>
            </div>
          )}
          {toastMsg && (
            <div className="bt-toast" role="status" data-testid="buddytrip-toast">
              {toastMsg}
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}
