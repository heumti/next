// =========================================================
// Pickit 취향 월드컵 (next-pickit)
// 홈(주제 고르기 · 내 기록) → 대결(32강, 되돌리기) → 결과(취향 %, 추천, 대진표, 기록 저장, 이미지 저장)
// 헤더 · 뒤로가기 · 이용 시간은 포털(AppWorkspacePage)이 맡아요.
// =========================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PICKIT_CSS } from './styles';
import {
  ROUND_SIZE,
  TOPICS,
  TOPIC_KEYS,
  applyPick,
  calcResult,
  imgUrl,
  newGame,
  roundName,
  saveResultImage,
  titlesOf,
  undoPick,
} from './logic';
import { deleteRecord, errorText, loadRecords, saveRecord } from './api';

const PICK_DELAY = 380;     // 고른 뒤 다음 대결로 넘어가기까지 (ms)
const reduceMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function Logo({ className = '' }) {
  return (
    <span className={`pk-logo ${className}`}>
      Pick<b>it</b>
    </span>
  );
}

// ---------- 고를 때 '뿅!' 효과 ----------
function Burst({ left, top, size }) {
  const colors = ['#FFE04A', '#FFFFFF', '#FF6F91', '#7FD9FF'];
  return (
    <span className="pk-fx-burst" style={{ left, top }}>
      {[1, 0.75, 0.5].map((k, i) => (
        <span
          key={`r${k}`}
          className="pk-fx-ring"
          style={{ width: size * k, height: size * k, animationDelay: `${i * 0.05}s` }}
        />
      ))}
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        const r = size * 0.6;
        return (
          <span
            key={`s${i}`}
            className="pk-fx-spark"
            style={{ color: colors[i % 4], '--dx': `${Math.cos(a) * r}px`, '--dy': `${Math.sin(a) * r}px` }}
          >
            ★
          </span>
        );
      })}
      <span className="pk-fx-pop" style={{ marginLeft: size * 0.15, marginTop: -size * 0.3 }}>
        뿅!
      </span>
    </span>
  );
}

// ---------- 우승 화면 별 꽃가루 ----------
function Confetti() {
  const stars = useMemo(() => {
    const colors = ['#F0457A', '#FFD23A', '#5DB244', '#3CA0E0', '#B98CFF', '#FF9A5A', '#FFFFFF'];
    const count = window.innerWidth < 700 ? 60 : 110;
    return Array.from({ length: count }, (_, i) => {
      const size = 10 + Math.random() * 14;
      return {
        left: `${Math.random() * 100}%`,
        width: size,
        height: size,
        background: colors[i % colors.length],
        '--t': `${2 + Math.random() * 1.4}s`,
        '--d': `${Math.random() * 0.8}s`,
        '--sway': `${(Math.random() - 0.5) * 160}px`,
        '--spin': `${(Math.random() < 0.5 ? -1 : 1) * (180 + Math.random() * 360)}deg`,
      };
    });
  }, []);
  return (
    <div className="pk-confetti" aria-hidden="true">
      {stars.map((style, i) => (
        <span key={i} className="pk-star" style={style} />
      ))}
    </div>
  );
}

// ---------- 한쪽 선택지 ----------
function Side({ side, item, topicKey, state, burst, onPick, imgRef }) {
  return (
    <button
      type="button"
      className={`pk-side pk-side-${side.toLowerCase()} ${state}`}
      onClick={() => onPick(side)}
      data-testid={`pickit-side-${side.toLowerCase()}`}
      aria-label={`${item.name} 고르기`}
    >
      <span className="pk-check">✓</span>
      <img ref={imgRef} src={imgUrl(topicKey, item.id)} alt={item.name} draggable="false" />
      <span className="pk-name" data-testid={`pickit-name-${side.toLowerCase()}`}>{item.name}</span>
      <span className="pk-tags">
        {item.tags.map((tag) => (
          <span key={tag} className="pk-tag">#{tag}</span>
        ))}
      </span>
      {burst && <Burst key={burst.id} {...burst} />}
    </button>
  );
}

// ---------- 내 기록 ----------
function Records({ records, stats, status, message, onDelete, deletingId }) {
  const dateText = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getMonth() + 1}월 ${d.getDate()}일`;
  };
  return (
    <section className="pk-records" data-testid="pickit-history">
      <div className="pk-records-head">
        <p className="pk-records-title">📒 내 Pickit 기록</p>
        {stats && (
          <div className="pk-stats" data-testid="pickit-stats">
            <span className="pk-stat">전체 {stats.total}번</span>
            {TOPIC_KEYS.filter((k) => stats.by_topic?.[k]).map((k) => (
              <span key={k} className="pk-stat">
                {TOPICS[k].emoji} {TOPICS[k].name} {stats.by_topic[k]}
              </span>
            ))}
          </div>
        )}
      </div>
      {status === 'loading' && <p className="pk-records-empty">기록을 불러오는 중이에요…</p>}
      {status === 'error' && <p className="pk-records-empty">{message}</p>}
      {status === 'ready' && records.length === 0 && (
        <p className="pk-records-empty">아직 기록이 없어요. 월드컵을 끝까지 하면 결과가 여기에 쌓여요 🏆</p>
      )}
      {status === 'ready' && records.length > 0 && (
        <div className="pk-rec-list">
          {records.map((r) => (
            <div key={r.id} className="pk-rec-item" data-testid="pickit-history-item">
              <img src={imgUrl(TOPICS[r.topic] ? r.topic : 'food', r.champion_id)} alt="" />
              <div className="pk-rec-body">
                <b>{TOPICS[r.topic]?.emoji} {r.champion_name}</b>
                <span>{r.type_name || r.topic_name} · {dateText(r.created_at)}</span>
              </div>
              <button
                type="button"
                className="pk-rec-del"
                onClick={() => onDelete(r.id)}
                disabled={deletingId === r.id}
                aria-label={`${r.champion_name} 기록 지우기`}
                data-testid="pickit-history-delete"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function PickitApp({ service }) {
  const slug = service?.slug || 'next-pickit';
  const rootRef = useRef(null);
  const [topicKey, setTopicKey] = useState('food');
  const [screen, setScreen] = useState('home');          // home | match | result
  const [game, setGame] = useState(null);
  const [picked, setPicked] = useState(null);            // 방금 고른 쪽 'A' | 'B'
  const [burst, setBurst] = useState(null);
  const [toast, setToast] = useState('');
  const [result, setResult] = useState(null);
  const [confettiKey, setConfettiKey] = useState(0);
  const [saveState, setSaveState] = useState({ status: 'idle', message: '' });   // idle | saving | saved | error
  const [imageState, setImageState] = useState('idle');                             // idle | making | done

  const [records, setRecords] = useState([]);
  const [stats, setStats] = useState(null);
  const [recordsState, setRecordsState] = useState({ status: 'loading', message: '' });
  const [deletingId, setDeletingId] = useState(null);

  const busyRef = useRef(false);
  const gameRef = useRef(null);
  const imgARef = useRef(null);
  const imgBRef = useRef(null);
  const sideRefs = { A: imgARef, B: imgBRef };
  const timers = useRef([]);

  const topic = TOPICS[topicKey];

  const later = (fn, ms) => {
    const id = setTimeout(fn, ms);
    timers.current.push(id);
    return id;
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const applySummary = (data) => {
    setRecords(data?.records || []);
    setStats(data?.stats || null);
    setRecordsState({ status: 'ready', message: '' });
  };

  // 처음 들어오면 내 기록을 불러와요 (실패해도 월드컵은 할 수 있어요)
  useEffect(() => {
    let alive = true;
    loadRecords(slug)
      .then((data) => { if (alive) applySummary(data); })
      .catch((err) => {
        if (alive) setRecordsState({ status: 'error', message: errorText(err, '기록을 불러오지 못했어요. 월드컵은 그대로 할 수 있어요.') });
      });
    return () => { alive = false; };
  }, [slug]);

  const scrollTop = () => rootRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });

  const toastTimer = useRef(null);
  const showToast = useCallback((text) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = later(() => setToast(''), 900);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- 월드컵 시작 ----------
  const startCup = () => {
    const g = newGame(topicKey);
    gameRef.current = g;
    setGame(g);
    setPicked(null);
    setBurst(null);
    setResult(null);
    busyRef.current = false;
    setScreen('match');
    showToast(`🎉 ${roundName(ROUND_SIZE)} 시작!`);
    scrollTop();
  };

  // ---------- 결과 저장 (내 기록) ----------
  const storeResult = useCallback(
    (res, key) => {
      const t = TOPICS[key];
      setSaveState({ status: 'saving', message: '' });
      saveRecord(slug, {
        topic: key,
        champion_id: res.champion.id,
        champion_name: res.champion.name,
        runner_up_name: res.runnerUp.name,
        type_name: t.tags[res.topTag].type,
        taste: res.taste.slice(0, 6).map((tag) => ({ tag, pct: res.pct[tag] })),
        picks_count: res.total,
      })
        .then((data) => {
          applySummary(data);
          setSaveState({ status: 'saved', message: '' });
        })
        .catch((err) => {
          setSaveState({ status: 'error', message: errorText(err, '기록을 저장하지 못했어요.') });
        });
    },
    [slug]
  );

  // ---------- 고르기 ----------
  const pick = useCallback(
    (side) => {
      const g = gameRef.current;
      if (busyRef.current || !g) return;
      busyRef.current = true;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();

      setPicked(side);
      // '뿅!' 효과: 누른 쪽 그림 가운데에
      const im = sideRefs[side].current;
      if (im && !reduceMotion()) {
        const s = im.parentElement.getBoundingClientRect();
        const p = im.getBoundingClientRect();
        setBurst({
          id: Date.now(),
          side,
          left: p.left - s.left + p.width / 2,
          top: p.top - s.top + p.height / 2,
          size: Math.min(p.width, p.height) * 1.25,
        });
        im.classList.remove('pk-fx-bounce');
        void im.offsetWidth;            // 애니메이션을 처음부터 다시
        im.classList.add('pk-fx-bounce');
      }

      later(() => {
        const { game: next, finished, roundStarted } = applyPick(gameRef.current, side);
        gameRef.current = next;
        setGame(next);
        setPicked(null);
        setBurst(null);
        sideRefs.A.current?.classList.remove('pk-fx-bounce');
        sideRefs.B.current?.classList.remove('pk-fx-bounce');
        busyRef.current = false;
        if (finished) {
          const res = calcResult(topicKey, next);
          setResult(res);
          setScreen('result');
          setImageState('idle');
          setConfettiKey((k) => k + 1);
          later(() => setConfettiKey(0), 4500);
          storeResult(res, topicKey);
          scrollTop();
        } else if (roundStarted) {
          showToast(roundStarted === 2 ? '🏆 결승전!' : `🎉 ${roundName(roundStarted)} 시작!`);
        }
      }, PICK_DELAY);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [topicKey, storeResult, showToast]
  );

  // ---------- 되돌리기 ----------
  const undo = useCallback(() => {
    const g = gameRef.current;
    if (busyRef.current || !g || !g.history.length) return;
    const prev = undoPick(g);
    gameRef.current = prev;
    setGame(prev);
    setToast('');
  }, []);

  // 키보드: ← ↑ 1 = 왼쪽(위) · → ↓ 2 = 오른쪽(아래) · Backspace = 되돌리기
  useEffect(() => {
    if (screen !== 'match') return undefined;
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
      if (['ArrowLeft', 'ArrowUp', '1'].includes(e.key)) { e.preventDefault(); pick('A'); }
      if (['ArrowRight', 'ArrowDown', '2'].includes(e.key)) { e.preventDefault(); pick('B'); }
      if (e.key === 'Backspace') { e.preventDefault(); undo(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [screen, pick, undo]);

  // ---------- 기록 지우기 ----------
  const removeRecord = (id) => {
    setDeletingId(id);
    deleteRecord(slug, id)
      .then(applySummary)
      .catch((err) => setRecordsState((s) => ({ ...s, message: errorText(err, '기록을 지우지 못했어요.') })))
      .finally(() => setDeletingId(null));
  };

  // ---------- 이미지 저장 ----------
  const saveImage = async () => {
    if (!result) return;
    setImageState('making');
    try {
      const family = rootRef.current ? getComputedStyle(rootRef.current).fontFamily : 'sans-serif';
      await saveResultImage(topicKey, result, family || 'sans-serif');
      setImageState('done');
      later(() => setImageState('idle'), 2000);
    } catch {
      setImageState('idle');
    }
  };

  // ================= 화면 =================
  let body = null;

  if (screen === 'home') {
    body = (
      <>
        <main className="pk-home" data-testid="pickit-home">
          <section className="pk-home-left">
            <h1 className="pk-logo pk-home-logo" data-testid="pickit-title">
              Pick<b>it</b>
            </h1>
            <p className="pk-home-sub">둘 중 하나만 고르면, 내 취향이 보여요</p>

            <p className="pk-label">어떤 월드컵을 할까요?</p>
            <div className="pk-cats">
              {TOPIC_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`pk-cat ${key === topicKey ? 'on' : ''}`}
                  onClick={() => setTopicKey(key)}
                  data-testid={`pickit-topic-${key}`}
                  aria-pressed={key === topicKey}
                >
                  <span className="pk-cat-e">{TOPICS[key].emoji}</span>
                  {TOPICS[key].name}
                </button>
              ))}
            </div>

            <button type="button" className="pk-btn pk-btn-main pk-btn-start" onClick={startCup} data-testid="pickit-start-btn">
              {topic.name} 월드컵 시작하기
            </button>
            <p className="pk-start-note">32강 · 31번 고르면 끝나요 (약 2분)</p>
          </section>

          <section className="pk-hero" aria-hidden="true">
            <span className="pk-hero-badge">🏆 오늘의 {topic.name} 월드컵</span>
            {topic.hero.map((id, i) => (
              <img key={`${topicKey}-${id}`} className={`h${i + 1}`} src={imgUrl(topicKey, id)} alt="" />
            ))}
          </section>
        </main>

        <Records
          records={records}
          stats={stats}
          status={recordsState.status}
          message={recordsState.message}
          onDelete={removeRecord}
          deletingId={deletingId}
        />
      </>
    );
  }

  if (screen === 'match' && game) {
    const a = game.current[game.matchIndex * 2];
    const b = game.current[game.matchIndex * 2 + 1];
    const matches = game.current.length / 2;
    const n = game.matchIndex + 1;
    const name = roundName(game.current.length);
    const left = ROUND_SIZE - 1 - game.picks.length;
    const sec = left * 4;
    const time = sec < 30 ? '곧 끝나요' : `약 ${Math.max(1, Math.round(sec / 60))}분 남음`;

    body = (
      <>
        <div className="pk-bar in-match">
          <Logo />
          <p className="pk-bar-info">
            {topic.emoji} {topic.name} 월드컵 · <b>{name}</b> {n} / {matches} 경기 · {time}
          </p>
        </div>
        <main className="pk-match" data-testid="pickit-match">
          <div className="pk-hud">
            <span className="pk-pill pk-logo">Pick<b>it</b></span>
            <span className="pk-pill" data-testid="pickit-round">
              {topic.emoji} <b style={{ color: 'var(--pk-main)' }}>{name}</b> · {n}/{matches}
            </span>
          </div>

          <Side
            side="A"
            item={a}
            topicKey={topicKey}
            state={picked === 'A' ? 'picked' : picked === 'B' ? 'lost' : ''}
            burst={burst?.side === 'A' ? burst : null}
            onPick={pick}
            imgRef={imgARef}
          />
          <Side
            side="B"
            item={b}
            topicKey={topicKey}
            state={picked === 'B' ? 'picked' : picked === 'A' ? 'lost' : ''}
            burst={burst?.side === 'B' ? burst : null}
            onPick={pick}
            imgRef={imgBRef}
          />

          <span className="pk-vs">VS</span>
          <p className="pk-question">더 끌리는 쪽은?</p>
          <p className="pk-hint">누르거나 ← → 키로 골라요 · Backspace 되돌리기</p>
          <div className={`pk-dots ${matches > 8 ? 'many' : ''}`}>
            {Array.from({ length: matches }, (_, i) => (
              <i key={i} className={i < game.matchIndex ? 'done' : i === game.matchIndex ? 'now' : ''} />
            ))}
          </div>
          <button type="button" className="pk-undo" onClick={undo} disabled={!game.history.length} data-testid="pickit-undo-btn">
            ↶ 되돌리기
          </button>
          {toast && <div className="pk-toast" data-testid="pickit-round-toast">{toast}</div>}
        </main>
      </>
    );
  }

  if (screen === 'result' && result) {
    const { champion, runnerUp, semi, total, pct, taste, topTag, recs, picks } = result;
    const type = topic.tags[topTag];
    const typeIcon = type.type.split(' ')[0];
    const typeWord = type.type.split(' ').slice(1).join(' ');
    const titles = titlesOf(champion);
    const cell = (f, lose) => (
      <span className={`pk-b-item ${lose ? 'lose' : ''}`} title={f.name}>
        <img src={imgUrl(topicKey, f.id)} alt={f.name} />
      </span>
    );
    const rounds = [];
    for (let size = ROUND_SIZE; size >= 2; size /= 2) rounds.push(size);

    body = (
      <>
        <div className="pk-bar">
          <Logo />
          <p className="pk-bar-info">
            {topic.emoji} {topic.name} 월드컵 · <b>{roundName(ROUND_SIZE)}</b> 결과
          </p>
        </div>
        <main className="pk-result" data-testid="pickit-result">
          <section className="pk-win">
            <p className="pk-win-label">{topic.winLabel}</p>
            <div className="pk-win-img">
              <img src={imgUrl(topicKey, champion.id)} alt={champion.name} />
            </div>
            <p className="pk-win-name" data-testid="pickit-winner-name">{champion.name}</p>
            <p className="pk-win-sub">
              🥈 {runnerUp.name}
              {semi.length ? ` · 🥉 ${semi.map((f) => f.name).join(', ')}` : ''}
            </p>
            {titles && (
              <p className="pk-win-films">
                {topic.pickLabel}: {titles.join(' · ')}
              </p>
            )}
            <div className="pk-win-spacer" />
            <div className="pk-win-type">
              <p data-testid="pickit-type-name">
                {typeIcon} 나는 <b>{typeWord}</b>
              </p>
              <p className="pk-win-type-desc">{type.desc}</p>
            </div>
          </section>

          <section className="pk-detail">
            <div className="pk-box">
              <p className="pk-box-title">
                📊 내 취향 분석 <small>{total}번 고른 것 중 그 {topic.tasteWord}을 고른 비율</small>
              </p>
              <div className="pk-taste">
                {taste.slice(0, 6).map((tag, i) => (
                  <div key={tag} className="pk-taste-row">
                    <span className="t-name">{tag}</span>
                    <span className="t-track">
                      <i style={{ width: `${pct[tag]}%`, opacity: 1 - i * 0.1 }} />
                    </span>
                    <span className="t-val">{pct[tag]}%</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pk-box">
              <p className="pk-box-title">
                {topic.recTitle} <small>이번 대진에 안 나온 {topic.unit} 중에서</small>
              </p>
              <div className="pk-recs">
                {recs.map((f) => (
                  <div key={f.id} className="pk-rec">
                    <img src={imgUrl(topicKey, f.id)} alt="" />
                    <p className="pk-rec-name">{f.name}</p>
                    <p className="pk-rec-tags">
                      {f.where ? `${f.where} · ` : ''}
                      {f.tags.map((tag) => `#${tag}`).join(' ')}
                    </p>
                    {titlesOf(f) && (
                      <p className="pk-rec-titles">
                        {topic.emoji} {titlesOf(f).slice(0, 2).join(' · ')}
                      </p>
                    )}
                    <p className="pk-rec-pct">{f.match}%</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="pk-box">
              <p className="pk-box-title">
                🗂️ 내가 고른 대진표 <small>흐린 그림은 떨어진 {topic.unit}{topic.unit === '음식' ? '이에요' : '예요'}</small>
              </p>
              <div className="pk-bracket">
                {rounds.map((size) => (
                  <div key={size} className="pk-b-row">
                    <span className="pk-b-label">{roundName(size)}</span>
                    <div className="pk-b-pairs" style={{ '--cm': Math.min(size / 2, 4) }}>
                      {picks
                        .filter((p) => p.round === size)
                        .map((p) => (
                          <span key={`${p.a.id}-${p.b.id}`} className="pk-b-pair">
                            {cell(p.a, p.winner !== p.a)}
                            {cell(p.b, p.winner !== p.b)}
                          </span>
                        ))}
                    </div>
                  </div>
                ))}
                <div className="pk-b-row champ">
                  <span className="pk-b-label">우승</span>
                  <div className="pk-b-pairs" style={{ '--cm': 1 }}>
                    <span className="pk-b-pair">{cell(champion, false)}</span>
                  </div>
                </div>
              </div>
            </div>

            <p
              className={`pk-save-note ${saveState.status === 'saved' ? 'ok' : saveState.status === 'error' ? 'err' : ''}`}
              data-testid="pickit-save-status"
            >
              {saveState.status === 'saving' && '내 기록에 저장하는 중…'}
              {saveState.status === 'saved' && '✓ 내 기록에 저장했어요'}
              {saveState.status === 'error' && (
                <>
                  {saveState.message}
                  <button type="button" onClick={() => storeResult(result, topicKey)}>다시 저장</button>
                </>
              )}
            </p>

            <div className="pk-result-btns">
              <button
                type="button"
                className="pk-btn pk-btn-main"
                onClick={saveImage}
                disabled={imageState === 'making'}
                data-testid="pickit-save-image-btn"
              >
                {imageState === 'making' ? '만드는 중…' : imageState === 'done' ? '저장했어요 ✓' : '📷 이미지 저장'}
              </button>
              <button
                type="button"
                className="pk-btn pk-btn-sub"
                onClick={() => { setScreen('home'); scrollTop(); }}
                data-testid="pickit-retry-btn"
              >
                🔄 다시 하기
              </button>
            </div>
          </section>
        </main>
      </>
    );
  }

  return (
    <div className="pk" ref={rootRef} data-testid="pickit-root">
      <style>{PICKIT_CSS}</style>
      {body}
      {confettiKey > 0 && !reduceMotion() && <Confetti key={confettiKey} />}
    </div>
  );
}
