import { useCallback, useEffect, useState } from 'react';
import apiClient from '../../api/client';
import { ServiceBadgeIcon } from '../../components/ServiceIconCard';
import DigitsGame from './DigitsGame';
import HanoiGame from './HanoiGame';
import NbackGame from './NbackGame';
import { PracticeBanner, PracticeDone } from './PracticeParts';
import RotationGame, { CellShape } from './RotationGame';
import RuleGame from './RuleGame';
import ResultView from './ResultView';
import StroopGame, { STROOP_COLORS } from './StroopGame';
import { GAME_INFO, NBACK_DEFAULT_LEVEL, NBACK_LEVELS, nbackTarget } from './gameInfo';
import { ShapeMark, Tile } from './Shapes';

// 역량 게임 연습장 전용 UI. 이 폴더 밖의 다른 AI 앱, pages/, context/ 는 참조하지 않습니다.
// 화면 흐름: home(게임 고르기·기록) → intro(규칙 안내) → practice(연습, 건너뛰기 가능) → practice-done
//          → play(본 게임) → result(점수·AI 해설)

// 문항형 게임 화면. 세 게임 모두 같은 props(game, practice, onFinish)를 받습니다.
const QUESTION_GAMES = { rule: RuleGame, stroop: StroopGame, rotation: RotationGame, hanoi: HanoiGame };

// 주소에 ?speed=fast 가 있으면 도형을 빨리 넘깁니다. E2E 테스트가 한 판을 몇 초 안에 끝내려고 쓰는 장치이며,
// 점수 계산은 서버가 하므로 이 값을 바꿔도 채점 방식은 같습니다.
function readShowMs(defaultMs) {
  const fast = new URLSearchParams(window.location.search).get('speed') === 'fast';
  return fast ? 300 : defaultMs;
}

export default function BrainCheckApp({ service }) {
  const [view, setView] = useState('home');
  const [gameKey, setGameKey] = useState(null);
  const [level, setLevel] = useState(NBACK_DEFAULT_LEVEL); // 기억 짝 찾기 단계(N)
  const [game, setGame] = useState(null); // start 응답
  const [result, setResult] = useState(null);
  const [practiceSummary, setPracticeSummary] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [fatalError, setFatalError] = useState(null);

  if (fatalError) {
    throw fatalError; // ServiceErrorBoundary가 이 앱 안에서만 격리 처리
  }

  // 모든 기능이 같은 주소(/run)를 mode만 바꿔 부르므로 호출과 오류 처리를 한곳에 모았습니다.
  // 4xx(입력 문제)는 { error }로 돌려 화면 안에 안내하고, 5xx·연결 실패는 던져서 오류 화면으로 넘깁니다.
  const run = useCallback(
    async (payload) => {
      try {
        const res = await apiClient.post(`/api/ai-apps/${service.slug}/run`, payload);
        return { result: res.data?.result ?? null };
      } catch (err) {
        const status = err.response?.status;
        if (!status || status >= 500) {
          setFatalError(new Error('서비스 오류'));
          return { result: null };
        }
        const detail = err.response?.data?.detail;
        return { error: typeof detail === 'string' ? detail : '요청을 처리하지 못했어요. 다시 시도해 주세요.' };
      }
    },
    [service.slug]
  );

  const loadHistory = useCallback(async () => {
    const { result: r } = await run({ mode: 'history', limit: 20 });
    if (r) setHistory(r.items);
  }, [run]);

  useEffect(() => {
    if (view === 'home') loadHistory();
  }, [view, loadHistory]);

  // presetLevel: 결과 화면의 「한 판 더」가 추천 단계를 넘겨줄 때 씁니다.
  // 없으면 가장 최근에 한 기억 짝 찾기 단계로 시작해, 매번 다시 고르지 않아도 되게 합니다.
  const openIntro = (key, presetLevel) => {
    if (key === 'nback') {
      const last = history.find((h) => h.game === 'nback' && h.level);
      setLevel(presetLevel ?? last?.level ?? NBACK_DEFAULT_LEVEL);
    }
    setGameKey(key);
    setError('');
    setView('intro');
  };

  const start = async () => {
    setBusy(true);
    setError('');
    const payload = gameKey === 'nback' ? { mode: 'start', game: gameKey, level } : { mode: 'start', game: gameKey };
    const { result: r, error: err } = await run(payload);
    setBusy(false);
    if (r) {
      setGame(r);
      setPracticeSummary(null);
      // 연습 문항이 있으면 연습부터 합니다. 연습 결과는 서버에 보내지 않습니다.
      setView(r.practice?.length ? 'practice' : 'play');
    } else if (err) setError(err);
  };

  const finishPractice = useCallback((_answers, summary) => {
    setPracticeSummary(summary ?? null);
    setView('practice-done');
  }, []);

  // 연습과 본 게임은 같은 화면 부품을 쓰고 문항만 바꿉니다. key를 다르게 줘서
  // 「연습 건너뛰기」로 바로 넘어갈 때도 연습 중이던 진행 상태(몇 번째 문항 등)가 본 게임으로 이어지지 않게 합니다.
  const renderGame = (practice) => {
    const key = practice ? 'practice' : 'main';
    const props = {
      game: practice ? { ...game, items: game.practice } : game,
      practice,
      onFinish: practice ? finishPractice : finish,
    };
    if (game.game === 'nback') return <NbackGame key={key} {...props} showMs={readShowMs(game.config.show_ms)} />;
    if (game.game === 'digits') return <DigitsGame key={key} {...props} showMs={readShowMs(game.config.show_ms)} />;
    const Comp = QUESTION_GAMES[game.game];
    return <Comp key={key} {...props} />;
  };

  const finish = useCallback(
    async (answers) => {
      setView('submitting');
      const { result: r, error: err } = await run({ mode: 'submit', session_id: game.session_id, answers });
      if (r) {
        setResult(r);
        setView('result');
      } else if (err) {
        setError(err);
        setView('intro');
      }
    },
    [game, run]
  );

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8">
      <div className="flex items-start gap-4 mb-6">
        <ServiceBadgeIcon iconKey={service.icon_key} badgeColor={service.badge_color} />
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-slate-900">{service.name}</h1>
          <p className="text-sm text-slate-500 mt-1">{service.description}</p>
        </div>
      </div>

      {error && (
        <p data-testid="brain-check-error" className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
          {error}
        </p>
      )}

      {view === 'home' && <Home history={history} onPick={openIntro} />}

      {view === 'intro' && (
        <Intro
          gameKey={gameKey}
          level={level}
          onLevel={setLevel}
          busy={busy}
          onStart={start}
          onBack={() => setView('home')}
        />
      )}

      {view === 'practice' && game && (
        <>
          <PracticeBanner onSkip={() => setView('play')} />
          {renderGame(true)}
        </>
      )}
      {view === 'practice-done' && <PracticeDone summary={practiceSummary} onStart={() => setView('play')} />}
      {view === 'play' && game && renderGame(false)}

      {view === 'submitting' && (
        <p data-testid="brain-check-submitting" className="py-16 text-center text-slate-500">
          채점하는 중…
        </p>
      )}

      {view === 'result' && result && (
        <ResultView
          result={result}
          run={run}
          onRetry={() => openIntro(result.game, result.next_level ?? undefined)}
          onHome={() => setView('home')}
        />
      )}
    </div>
  );
}

function Home({ history, onPick }) {
  return (
    <div data-testid="brain-check-home-view" className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(GAME_INFO).map(([key, info]) => (
          <button
            key={key}
            type="button"
            data-testid={`brain-check-game-${key}`}
            onClick={() => onPick(key)}
            className="group flex flex-col gap-3 rounded-2xl border-2 border-slate-200 p-5 text-left transition hover:border-indigo-400 hover:shadow-md"
          >
            <div className="flex h-16 items-center gap-2">
              <GamePreview gameKey={key} />
            </div>
            <div>
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-600">
                {info.skill}
              </span>
              <h2 className="mt-2 text-lg font-bold text-slate-900">{info.title}</h2>
              <p className="mt-1 text-sm text-slate-500">{info.summary}</p>
            </div>
          </button>
        ))}
      </div>

      <section data-testid="brain-check-history">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">최근 기록</h2>
        {history.length === 0 ? (
          <p className="text-sm text-slate-400">아직 기록이 없어요. 첫 판을 시작해 보세요.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {history.map((h) => (
              <li
                key={h.session_id}
                data-testid="brain-check-history-item"
                className="flex items-center justify-between px-4 py-2.5 text-sm"
              >
                <span className="text-slate-600">
                  {GAME_INFO[h.game]?.title ?? h.game}
                  {h.level ? <span className="ml-1.5 text-xs text-indigo-500">{h.level}단계</span> : null}
                </span>
                <span className="text-xs text-slate-400">{new Date(h.created_at).toLocaleString('ko-KR')}</span>
                <span className="w-14 text-right font-bold tabular-nums text-slate-900">{h.score}점</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function GamePreview({ gameKey }) {
  if (gameKey === 'nback') return <NbackPreview />;
  if (gameKey === 'rule') return <RulePreview />;
  if (gameKey === 'stroop') {
    return (
      <span className="rounded-xl bg-slate-900 px-4 py-2 text-2xl font-black" style={{ color: STROOP_COLORS[0].hex }}>
        파랑
      </span>
    );
  }
  if (gameKey === 'hanoi') {
    return (
      <div className="flex items-end gap-1">
        {[3, 2, 1].map((s) => (
          <span key={s} className="block rounded bg-indigo-400" style={{ width: 14 + s * 12, height: 10}} />
        ))}
        <span className="ml-2 text-2xl text-slate-300">→</span>
        <span className="block h-10 w-1.5 rounded bg-slate-300" />
      </div>
    );
  }
  if (gameKey === 'digits') {
    return <span className="rounded-xl bg-slate-900 px-4 py-2 font-mono text-2xl font-black tracking-widest text-white">3 8 1</span>;
  }
  const L = [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [1, 1]];
  return (
    <>
      <CellShape cells={L} size={56} />
      <CellShape cells={L.map(([x, y]) => [2 - x, y])} size={56} color="#4f46e5" />
    </>
  );
}

function NbackPreview() {
  return ['star', 'heart', 'star'].map((s, i) => (
    <svg key={i} viewBox="-1.1 -1.1 2.2 2.2" width="40" height="40" aria-hidden="true">
      <ShapeMark shape={s} color={i === 2 ? 'indigo' : 'slate'} />
    </svg>
  ));
}

function RulePreview() {
  return [1, 2, 3].map((n) => (
    <Tile key={n} tile={{ shape: 'circle', count: n, color: 'indigo', rotation: 0 }} size={44} label="" />
  ));
}

function Intro({ gameKey, level, onLevel, busy, onStart, onBack }) {
  const info = GAME_INFO[gameKey];
  const isNback = gameKey === 'nback';
  return (
    <div data-testid="brain-check-intro" className="space-y-5">
      <h2 className="text-xl font-bold text-slate-900">
        {info.title}
        {isNback && <span className="ml-2 text-base font-semibold text-indigo-500">{level}단계</span>}
      </h2>
      {isNback && (
        <div>
          <p className="mb-2 text-sm font-medium text-slate-600">단계 고르기 · 몇 칸 전과 비교할까요?</p>
          <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="단계">
            {NBACK_LEVELS.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={level === n}
                data-testid={`brain-check-level-${n}`}
                onClick={() => onLevel(n)}
                className={`rounded-xl border-2 py-2 text-center transition ${
                  level === n
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 text-slate-600 hover:border-indigo-300'
                }`}
              >
                <span className="block text-lg font-bold">{n}</span>
                <span className="block text-[11px]">{nbackTarget(n)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <ul className="space-y-2 rounded-2xl bg-slate-50 p-5 text-sm text-slate-700">
        {info.rules(level).map((r) => (
          <li key={r} className="flex gap-2">
            <span className="text-indigo-500">•</span>
            <span>{r}</span>
          </li>
        ))}
      </ul>
      <div className="flex gap-3">
        <button
          type="button"
          data-testid="brain-check-start"
          onClick={onStart}
          disabled={busy}
          className="flex-1 rounded-xl bg-indigo-600 py-3 font-semibold text-white disabled:opacity-50"
        >
          {busy ? '준비 중…' : '시작하기'}
        </button>
        <button
          type="button"
          onClick={onBack}
          className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-600"
        >
          뒤로
        </button>
      </div>
    </div>
  );
}
