// =========================================================
// CareerMate 나와 닮은 직업 캐릭터 찾기 (next-careermate)
// 홈(캐릭터 6개 · 내 기록) → 검사(36문항, 이전/다음, 키보드 1~5)
// → 결과(내 유형, 점수 막대, 육각형 그래프, 추천 직업, 직업 상세 창, 이미지 저장, 복사)
// 헤더 · 뒤로가기 · 이용 시간은 포털(AppWorkspacePage)이 맡아요.
// =========================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import { CM_CSS } from './styles';
import { OPTIONS, QUESTIONS, TYPES, TYPE_ORDER, jobImg, typeImg } from './data';
import { buildResult, radarShape, saveResultImage, scoreAnswers, shareText, whyText } from './logic';
import { deleteRecord, errorText, loadRecords, saveRecord } from './api';

// 직업 그림이 없으면 유형 캐릭터로 바꿔요
const onJobImgError = (code) => (e) => {
  e.currentTarget.onerror = null;
  e.currentTarget.src = typeImg(code[0]);
};

function Logo() {
  return <span className="cm-logo">Career<b>Mate</b></span>;
}

// ---------- 육각형 그래프 ----------
function Radar({ pct, top1, top2 }) {
  const { size, cx, cy, R, maxV, point } = radarShape(pct);
  const mine = TYPE_ORDER.map((t, i) => point(i, (R * pct[t]) / maxV).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="cm-radar" role="img" aria-label="6가지 유형 비율 그래프">
      {[1, 0.75, 0.5, 0.25].map((f, k) => (
        <polygon
          key={f}
          points={TYPE_ORDER.map((_, i) => point(i, R * f).join(',')).join(' ')}
          fill={k === 0 ? '#FBF8FF' : 'none'}
          stroke="#D9CCF2"
          strokeWidth="1.3"
        />
      ))}
      {TYPE_ORDER.map((t, i) => {
        const [x, y] = point(i, R);
        return <line key={t} x1={cx} y1={cy} x2={x} y2={y} stroke="#D9CCF2" />;
      })}
      <polygon points={mine} fill="rgba(106,68,212,0.22)" stroke="#6A44D4" strokeWidth="2.5" strokeLinejoin="round" />
      {TYPE_ORDER.map((t, i) => {
        const [x, y] = point(i, (R * pct[t]) / maxV);
        const [lx, ly] = point(i, R + 30);
        const bold = t === top1 || t === top2 ? 900 : 700;
        return (
          <g key={t}>
            <circle cx={x} cy={y} r="5" fill={TYPES[t].color} stroke="#fff" strokeWidth="1.5" />
            <text x={lx} y={ly - 2} textAnchor="middle" fontSize="14" fontWeight={bold} fill={TYPES[t].color}>{TYPES[t].name}</text>
            <text x={lx} y={ly + 14} textAnchor="middle" fontSize="12.5" fill="#6F6680">{pct[t]}%</text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------- 직업 상세 창 ----------
function JobModal({ result, job, onClose }) {
  const okRef = useRef(null);
  useEffect(() => {
    okRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const { pct, ranking } = result;
  const a = job.code[0];
  const b = job.code[1];
  const maxPct = pct[ranking[0]] || 1;
  return (
    <div className="cm-modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cm-modal-box" role="dialog" aria-modal="true" aria-labelledby="cmJobName">
        <button type="button" className="cm-modal-close" onClick={onClose} aria-label="닫기">✕</button>
        <div className="cm-jm-img"><img src={jobImg(job.id)} alt="" onError={onJobImgError(job.code)} /></div>
        <p className="cm-jm-code">
          <span style={{ background: TYPES[a].color }}>{TYPES[a].name}</span>
          <span style={{ background: TYPES[b].color }}>{TYPES[b].name}</span>
        </p>
        <p className="cm-jm-name" id="cmJobName">{job.name}</p>
        <p className="cm-jm-match">나와 {job.match}% 잘 맞아요</p>

        <div className="cm-jm-section">
          <p className="cm-jm-title">하는 일</p>
          <p className="cm-jm-text">{job.desc}</p>
        </div>
        <div className="cm-jm-section">
          <p className="cm-jm-title">필요한 성향과 나의 점수</p>
          <div className="cm-jm-bars">
            {[[a, '중심 성향'], [b, '함께 필요한 성향']].map(([t, label]) => (
              <div key={label} className="cm-jm-bar">
                <span className="cm-jm-bar-name" style={{ color: TYPES[t].color }}>{TYPES[t].name}<small>{label}</small></span>
                <span className="cm-track"><i style={{ width: `${(pct[t] / maxPct) * 100}%`, background: TYPES[t].color }} /></span>
                <span className="cm-val">{pct[t]}%</span>
              </div>
            ))}
          </div>
        </div>
        <div className="cm-jm-section">
          <p className="cm-jm-title">이런 점이 나와 잘 맞아요</p>
          <p className="cm-jm-text">{whyText(result, job)}</p>
        </div>

        <button type="button" ref={okRef} className="cm-btn cm-btn-main cm-jm-ok" onClick={onClose}>확인</button>
      </div>
    </div>
  );
}

export default function CareerMateApp({ service }) {
  const slug = service?.slug || 'next-careermate';
  const rootRef = useRef(null);

  const [screen, setScreen] = useState('home');          // home / test / result
  const [answers, setAnswers] = useState([]);
  const [current, setCurrent] = useState(0);
  const [result, setResult] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [openJob, setOpenJob] = useState(null);
  const [records, setRecords] = useState([]);
  const [stats, setStats] = useState(null);
  const [saveMsg, setSaveMsg] = useState('');
  const [copyMsg, setCopyMsg] = useState('');
  const [imgBusy, setImgBusy] = useState(false);
  const [imgMsg, setImgMsg] = useState('');
  const [loadError, setLoadError] = useState('');

  const top = () => rootRef.current?.scrollIntoView({ block: 'start' });
  const closeJob = useCallback(() => setOpenJob(null), []);

  // 내 기록 불러오기
  useEffect(() => {
    loadRecords(slug)
      .then((res) => {
        setRecords(res.records || []);
        setStats(res.stats || null);
      })
      .catch((err) => setLoadError(errorText(err, '내 기록을 불러오지 못했어요.')));
  }, [slug]);

  const startTest = () => {
    setAnswers(new Array(QUESTIONS.length).fill(null));
    setCurrent(0);
    setScreen('test');
    top();
  };

  const showResult = useCallback(
    (finalAnswers) => {
      const res = scoreAnswers(finalAnswers);
      setResult(res);
      setShowAll(false);
      setScreen('result');
      top();
      // 결과를 내 기록에 저장해요
      setSaveMsg('내 기록에 저장하는 중…');
      saveRecord(slug, {
        ranking: res.ranking.join(''),
        pct: res.pct,
        jobs: res.jobs.slice(0, 5).map((j) => ({ id: j.id, name: j.name, match: j.match })),
      })
        .then((r) => {
          setRecords(r.records || []);
          setStats(r.stats || null);
          setSaveMsg('✓ 내 기록에 저장했어요');
        })
        .catch((err) => setSaveMsg(`⚠️ ${errorText(err, '기록을 저장하지 못했어요.')}`));
    },
    [slug]
  );

  const select = useCallback(
    (score) => {
      setAnswers((prev) => {
        const next = [...prev];
        next[current] = score;
        return next;
      });
    },
    [current]
  );

  const goNext = useCallback(() => {
    if (answers[current] == null) return;   // 답을 안 골랐으면 못 넘어가요
    if (current < QUESTIONS.length - 1) setCurrent((c) => c + 1);
    else showResult(answers);
  }, [answers, current, showResult]);

  const goPrev = useCallback(() => {
    setCurrent((c) => Math.max(0, c - 1));
  }, []);

  // 키보드: 숫자 1~5 로 고르기, Enter 다음, Backspace 이전
  useEffect(() => {
    if (screen !== 'test') return undefined;
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      if (['1', '2', '3', '4', '5'].includes(e.key)) select(Number(e.key));
      else if (e.key === 'Enter') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, select, goNext, goPrev]);

  const viewRecord = (rec) => {
    setResult(buildResult(rec.pct, rec.ranking));
    setShowAll(false);
    setSaveMsg(`${String(rec.created_at || '').slice(0, 10).replaceAll('-', '.')} 검사 기록이에요`);
    setScreen('result');
    top();
  };

  const removeRecord = (id) => {
    deleteRecord(slug, id)
      .then((r) => {
        setRecords(r.records || []);
        setStats(r.stats || null);
      })
      .catch((err) => setLoadError(errorText(err, '기록을 지우지 못했어요.')));
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText(result));
      setCopyMsg('복사했어요 ✓');
    } catch {
      setCopyMsg('복사할 수 없어요');
    }
    setTimeout(() => setCopyMsg(''), 2000);
  };

  const saveImage = async () => {
    setImgBusy(true);
    try {
      const family = rootRef.current ? getComputedStyle(rootRef.current).fontFamily : '';
      await saveResultImage(result, family);
      setImgMsg('저장했어요 ✓ (다운로드 폴더)');
    } catch {
      setImgMsg('이미지를 만들지 못했어요');
    }
    setImgBusy(false);
    setTimeout(() => setImgMsg(''), 2500);
  };

  // ---------- 홈 ----------
  if (screen === 'home') {
    return (
      <div className="cm" ref={rootRef}>
        <style>{CM_CSS}</style>
        <main className="cm-home">
          <h1 className="cm-home-title" data-testid="careermate-title">Career<span>Mate</span></h1>
          <p className="cm-home-sub">36개 질문에 답하면 나와 닮은 직업 캐릭터를 찾아드려요</p>
          <div className="cm-char-grid">
            {TYPE_ORDER.map((t) => (
              <div key={t} className="cm-char-card">
                <img src={typeImg(t)} alt={TYPES[t].name} />
                <p>{TYPES[t].name}</p>
              </div>
            ))}
          </div>
          <button type="button" className="cm-btn cm-btn-main cm-btn-start" data-testid="careermate-start" onClick={startTest}>
            검사 시작하기
          </button>
          <p className="cm-note">재미와 자기 탐색을 위한 참고용 검사예요</p>

          <section className="cm-card cm-history" data-testid="careermate-history">
            <p className="cm-card-title">
              내 검사 기록
              {stats?.total ? <small> · 모두 {stats.total}번</small> : null}
            </p>
            {loadError && <p className="cm-error">{loadError}</p>}
            {records.length ? (
              <div className="cm-rec-list">
                {records.map((rec) => (
                  <div key={rec.id} className="cm-rec">
                    <button type="button" className="cm-rec-open" onClick={() => viewRecord(rec)}>
                      <img src={typeImg(rec.top1)} alt="" />
                      <span className="cm-rec-txt">
                        <b style={{ color: TYPES[rec.top1]?.color }}>{rec.top1_name}</b>
                        <small>2순위 {rec.top2_name} · {String(rec.created_at || '').slice(0, 10).replaceAll('-', '.')}</small>
                      </span>
                      <span className="cm-rec-job">{rec.jobs?.[0]?.name}</span>
                    </button>
                    <button type="button" className="cm-rec-del" onClick={() => removeRecord(rec.id)} aria-label="기록 지우기">✕</button>
                  </div>
                ))}
              </div>
            ) : (
              !loadError && <p className="cm-empty">아직 기록이 없어요. 검사를 끝내면 여기에 자동으로 저장돼요.</p>
            )}
          </section>
        </main>
      </div>
    );
  }

  // ---------- 검사 ----------
  if (screen === 'test') {
    const q = QUESTIONS[current];
    const total = QUESTIONS.length;
    const n = current + 1;
    const leftMin = Math.max(1, Math.round(((total - n) * 8) / 60));
    return (
      <div className="cm" ref={rootRef}>
        <style>{CM_CSS}</style>
        <header className="cm-topbar">
          <Logo />
          <span className="cm-topbar-info">검사 진행 중 · 약 {leftMin}분 남음</span>
        </header>
        <main className="cm-test">
          <div className="cm-test-box">
            <div className="cm-progress-head">
              <span className="cm-progress-label">문항 {n}</span>
              <span className="cm-progress-count" data-testid="careermate-count">{n} / {total}</span>
            </div>
            <div className="cm-progress-bar"><i style={{ width: `${(n / total) * 100}%` }} /></div>

            <div className="cm-card cm-question">
              <p className="cm-q-num">Q{n}.</p>
              <p className="cm-q-text">{q.text}</p>
              <div className="cm-options">
                {OPTIONS.map((label, i) => {
                  const score = i + 1;
                  return (
                    <button
                      key={label}
                      type="button"
                      className={`cm-option ${answers[current] === score ? 'selected' : ''}`}
                      data-testid={`careermate-option-${score}`}
                      onClick={() => select(score)}
                    >
                      <span className="cm-radio" />
                      <span className="cm-num">{score}</span>
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="cm-test-nav">
              <button type="button" className="cm-btn cm-btn-sub" onClick={goPrev} style={{ visibility: current === 0 ? 'hidden' : 'visible' }}>
                ← 이전
              </button>
              <span className="cm-hint">키보드 숫자 1~5로도 고를 수 있어요</span>
              <button
                type="button"
                className="cm-btn cm-btn-main"
                data-testid="careermate-next"
                onClick={goNext}
                disabled={answers[current] == null}
              >
                {n === total ? '결과 보기 →' : '다음 →'}
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ---------- 결과 ----------
  const { pct, ranking, top1, top2, jobs } = result;
  const t1 = TYPES[top1];
  const maxPct = pct[ranking[0]] || 1;
  const list = showAll ? jobs : jobs.slice(0, 5);

  return (
    <div className="cm" ref={rootRef}>
      <style>{CM_CSS}</style>
      <header className="cm-topbar">
        <Logo />
        <span className="cm-topbar-info">{saveMsg || '검사 결과'}</span>
      </header>
      <main className="cm-result">
        <div className="cm-result-grid">
          <section className="cm-col">
            <div className="cm-card cm-type-card">
              <p className="cm-small-title">나의 직업 흥미 유형은</p>
              <img src={typeImg(top1)} alt={`${t1.name} 캐릭터`} />
              <p className="cm-type-name"><b style={{ color: t1.color }} data-testid="careermate-type">{t1.name}</b> 이에요</p>
              <p className="cm-type-sub">2순위 {TYPES[top2].name} · 3순위 {TYPES[ranking[2]].name}</p>
              <p className="cm-type-desc">{t1.desc}</p>
            </div>
            <div className="cm-card">
              <p className="cm-card-title">유형별 점수</p>
              <div className="cm-score-bars">
                {ranking.map((t, i) => (
                  <div key={t} className={`cm-score-row ${i < 2 ? 'top' : ''}`}>
                    <span className="cm-score-name" style={{ color: i < 2 ? TYPES[t].color : 'inherit' }}>{TYPES[t].name}</span>
                    <span className="cm-track">
                      <i style={{ width: `${(pct[t] / maxPct) * 100}%`, background: TYPES[t].color, opacity: i < 2 ? 1 : 0.55 }} />
                    </span>
                    <span className="cm-val">{pct[t]}%</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="cm-col">
            <div className="cm-card cm-radar-card">
              <p className="cm-card-title">6가지 유형 비율</p>
              <div className="cm-radar-box"><Radar pct={pct} top1={top1} top2={top2} /></div>
            </div>
          </section>

          <section className="cm-col">
            <div className="cm-card">
              <p className="cm-card-title">{showAll ? `${t1.name} 직업 전체 (${jobs.length}개)` : `${t1.name} 추천 직업 TOP 5`}</p>
              <p className="cm-job-hint">직업을 누르면 자세히 볼 수 있어요</p>
              <div className="cm-job-list" data-testid="careermate-jobs">
                {list.map((j, i) => (
                  <button key={j.id} type="button" className="cm-job" onClick={() => setOpenJob(j)}>
                    <span className="cm-job-rank">{i + 1}</span>
                    <span className="cm-job-img"><img src={jobImg(j.id)} alt="" onError={onJobImgError(j.code)} /></span>
                    <span className="cm-job-info">
                      <span className="cm-job-name">{j.name}</span>
                      <span className="cm-job-code">{j.code} · {j.desc}</span>
                    </span>
                    <span className="cm-job-match">{j.match}%</span>
                    <span className="cm-job-arrow">›</span>
                  </button>
                ))}
              </div>
              <button type="button" className="cm-btn cm-btn-sub cm-btn-small" onClick={() => setShowAll((v) => !v)}>
                {showAll ? '접기' : '직업 더보기'}
              </button>
            </div>
            <button type="button" className="cm-btn cm-btn-main cm-full" onClick={saveImage} disabled={imgBusy}>
              {imgBusy ? '이미지 만드는 중…' : imgMsg || '📷 결과 이미지로 저장'}
            </button>
            <div className="cm-result-btns">
              <button type="button" className="cm-btn cm-btn-sub" onClick={() => { setScreen('home'); top(); }}>처음으로</button>
              <button type="button" className="cm-btn cm-btn-sub" onClick={copy}>{copyMsg || '결과 복사하기'}</button>
            </div>
          </section>
        </div>
      </main>

      {openJob && <JobModal result={result} job={openJob} onClose={closeJob} />}
    </div>
  );
}
