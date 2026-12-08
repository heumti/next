import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Bot,
  Compass,
  Droplets,
  Flame,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Waves,
} from 'lucide-react';
import { ServiceBadgeIcon } from '../../components/ServiceIconCard';
import { callAquaQuest } from './api';
import { EnemyIcon, PlayerIcon, TreasureIcon } from './GameIcons';

// Clockwise direction vectors: 0=UP, 1=RIGHT, 2=DOWN, 3=LEFT
const DIRS = [
  [-1, 0],
  [0, 1],
  [1, 0],
  [0, -1],
];

const DIFFICULTY_META = {
  easy: {
    label: '쉬움',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    activeTab: 'bg-emerald-600 text-white border-emerald-600',
  },
  normal: {
    label: '보통',
    badge: 'bg-sky-100 text-sky-800 border-sky-200',
    activeTab: 'bg-sky-600 text-white border-sky-600',
  },
  hard: {
    label: '어려움',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    activeTab: 'bg-amber-600 text-white border-amber-600',
  },
  master: {
    label: '최고 난이도',
    badge: 'bg-rose-100 text-rose-800 border-rose-200',
    activeTab: 'bg-rose-600 text-white border-rose-600',
  },
};

const OUTCOME_BADGES = {
  easy_clear: {
    label: '쉽게 Clear!',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  },
  clear: {
    label: 'Stage Clear!',
    className: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  },
  hard_clear: {
    label: '어렵게 Clear!',
    className: 'bg-amber-100 text-amber-800 border-amber-300',
  },
  gameover: {
    label: 'Game Over',
    className: 'bg-rose-100 text-rose-800 border-rose-300',
  },
};

const DEATH_REASON_TEXT = {
  enemy_collision: '적에게 잡혔습니다! (적은 주인공보다 1.2배 빠르게 물길을 순찰합니다)',
  dry_steps: '원래 물 없이 빈공간을 10칸 초과 이동하여 게임오버되었습니다!',
  water_evaporated: '임시 물이 3초 뒤 사라지면서 발밑의 물이 없어져 게임오버되었습니다!',
};

function classifyOutcomeLocal({ cleared, elapsedSeconds, targetSeconds, maxDrySteps, retries }) {
  if (!cleared) return 'gameover';
  const target = Math.max(15, Number(targetSeconds) || 45);
  if (retries === 0 && elapsedSeconds <= target * 0.65 && maxDrySteps <= 6) {
    return 'easy_clear';
  }
  if (retries >= 2 || elapsedSeconds >= target * 1.25 || maxDrySteps >= 9) {
    return 'hard_clear';
  }
  return 'clear';
}

function posKey(r, c) {
  return `${r},${c}`;
}

export default function AquaQuestApp({ service }) {
  const slug = service.slug;

  const [loadingInit, setLoadingInit] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [providerInfo, setProviderInfo] = useState({ provider: 'openai', model: '' });
  const [presets, setPresets] = useState([]);
  const [presetCounts, setPresetCounts] = useState({ easy: 3, normal: 3, hard: 2, master: 3 });
  const [recentRuns, setRecentRuns] = useState([]);

  // Mode: 'ai' (AI auto-generates next stage on clear/gameover) | 'preset' (11 built-in stages without AI API)
  const [mode, setMode] = useState('ai');
  const [selectedDiffFilter, setSelectedDiffFilter] = useState('all');

  // Active stage definition
  const [stage, setStage] = useState(null);
  const [generatingAiStage, setGeneratingAiStage] = useState(false);
  const [pendingAiStage, setPendingAiStage] = useState(null);

  // Real-time game state (mirrored in ref for zero-lag animation loop)
  const [gameStatus, setGameStatus] = useState('ready'); // 'ready' | 'playing' | 'cleared' | 'gameover'
  const [player, setPlayer] = useState({ r: 2, c: 2, dir: 1 });
  const [enemies, setEnemies] = useState([]);
  const [treasuresSet, setTreasuresSet] = useState(() => new Set());
  const [tempWaterMap, setTempWaterMap] = useState(() => new Map());
  const [drySteps, setDrySteps] = useState(0);
  const [maxDrySteps, setMaxDrySteps] = useState(0);
  const [stepsTaken, setStepsTaken] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [retriesOnStage, setRetriesOnStage] = useState(0);
  const [deathReason, setDeathReason] = useState(null);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [aiFeedbackBanner, setAiFeedbackBanner] = useState('');

  const simRef = useRef({
    status: 'ready',
    stage: null,
    player: { r: 2, c: 2, dir: 1 },
    enemies: [],
    treasures: new Set(),
    tempWater: new Map(), // key -> expiresAtMs
    drySteps: 0,
    maxDrySteps: 0,
    stepsTaken: 0,
    startedAt: 0,
    lastPlayerMoveAt: 0,
    lastEnemyMoveAt: 0,
    heldDir: null,
    retries: 0,
  });

  const syncUiFromSim = useCallback((now = Date.now()) => {
    const s = simRef.current;
    setGameStatus(s.status);
    setPlayer({ ...s.player });
    setEnemies(s.enemies.map((e) => ({ ...e })));
    setTreasuresSet(new Set(s.treasures));
    setTempWaterMap(new Map(s.tempWater));
    setDrySteps(s.drySteps);
    setMaxDrySteps(s.maxDrySteps);
    setStepsTaken(s.stepsTaken);
    if (s.startedAt > 0 && s.status === 'playing') {
      setElapsedSec((now - s.startedAt) / 1000);
    }
    setNowTick(now);
  }, []);

  const loadStageIntoSim = useCallback(
    (nextStage, { resetRetries = true, autoPlay = true } = {}) => {
      if (!nextStage) return;
      const now = Date.now();
      const nextRetries = resetRetries ? 0 : simRef.current.retries + 1;
      const tSet = new Set((nextStage.treasures || []).map((t) => posKey(t.r, t.c)));
      const eList = (nextStage.enemies || []).map((e, idx) => ({
        id: e.id || `e${idx + 1}`,
        r: e.r,
        c: e.c,
        dir: Number(e.dir ?? idx) % 4,
      }));
      simRef.current = {
        status: autoPlay ? 'playing' : 'ready',
        stage: nextStage,
        player: {
          r: nextStage.player_start?.r ?? 2,
          c: nextStage.player_start?.c ?? 2,
          dir: 1,
        },
        enemies: eList,
        treasures: tSet,
        tempWater: new Map(),
        drySteps: 0,
        maxDrySteps: 0,
        stepsTaken: 0,
        startedAt: autoPlay ? now : 0,
        lastPlayerMoveAt: 0,
        lastEnemyMoveAt: now,
        heldDir: null,
        retries: nextRetries,
      };
      setStage(nextStage);
      setRetriesOnStage(nextRetries);
      setDeathReason(null);
      setLastOutcome(null);
      setPendingAiStage(null);
      setElapsedSec(0);
      if (nextStage.ai_note) {
        setAiFeedbackBanner(nextStage.ai_note);
      } else if (resetRetries) {
        setAiFeedbackBanner('');
      }
      syncUiFromSim(now);
    },
    [syncUiFromSim]
  );

  // Initial catalog + Stage 1 fetch
  const fetchInit = useCallback(async () => {
    setLoadingInit(true);
    setErrorMsg('');
    try {
      const res = await callAquaQuest(slug, 'init', { stage_number: 1 });
      setProviderInfo({
        provider: res?.provider || 'openai',
        model: res?.model || '',
      });
      setPresets(res?.presets || []);
      if (res?.preset_counts) setPresetCounts(res.preset_counts);
      setRecentRuns(res?.recent_runs || []);
      if (res?.initial_stage) {
        loadStageIntoSim(res.initial_stage, { resetRetries: true, autoPlay: true });
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '게임 데이터를 불러오지 못했습니다.');
    } finally {
      setLoadingInit(false);
    }
  }, [slug, loadStageIntoSim]);

  useEffect(() => {
    fetchInit();
  }, [fetchInit]);

  // Refresh active AI model badge when Header Model 설정 changes
  useEffect(() => {
    const onSettingsUpdated = () => {
      callAquaQuest(slug, 'init', { stage_number: simRef.current.stage?.stage_number || 1 })
        .then((res) => {
          setProviderInfo({
            provider: res?.provider || 'openai',
            model: res?.model || '',
          });
        })
        .catch(() => {});
    };
    window.addEventListener('ai-settings-updated', onSettingsUpdated);
    return () => window.removeEventListener('ai-settings-updated', onSettingsUpdated);
  }, [slug]);

  const handleGenerateAiStage = useCallback(
    async ({
      outcome,
      deathReasonOverride = null,
      stageOverride = null,
      loadImmediately = true,
    } = {}) => {
      const st = stageOverride || simRef.current.stage;
      if (!st) return;
      setGeneratingAiStage(true);
      setErrorMsg('');
      try {
        const s = simRef.current;
        const elapsed = s.startedAt > 0 ? Math.max(0.5, (Date.now() - s.startedAt) / 1000) : elapsedSec;
        const res = await callAquaQuest(slug, 'generate_next_stage', {
          current_stage_number: st.stage_number,
          stage_title: st.title,
          current_difficulty: st.difficulty,
          source: st.source || 'preset',
          cleared: outcome !== 'gameover',
          outcome,
          death_reason: deathReasonOverride,
          elapsed_seconds: elapsed,
          target_clear_seconds: st.target_clear_seconds || 45,
          steps_taken: s.stepsTaken,
          max_dry_steps: s.maxDrySteps,
          retries: s.retries,
          treasures_collected: (st.treasures?.length || 0) - s.treasures.size,
          treasures_total: st.treasures?.length || 0,
        });
        if (res?.provider || res?.model) {
          setProviderInfo({
            provider: res.provider || providerInfo.provider,
            model: res.model || providerInfo.model,
          });
        }
        if (Array.isArray(res?.recent_runs)) {
          setRecentRuns(res.recent_runs);
        }
        if (res?.stage) {
          if (loadImmediately) {
            loadStageIntoSim(res.stage, { resetRetries: true, autoPlay: true });
          } else {
            setPendingAiStage(res.stage);
            if (res.stage.ai_note) {
              setAiFeedbackBanner(res.stage.ai_note);
            }
          }
        }
      } catch (err) {
        setErrorMsg(err.response?.data?.detail || 'AI 다음 스테이지 생성에 실패했습니다.');
      } finally {
        setGeneratingAiStage(false);
      }
    },
    [slug, elapsedSec, providerInfo, loadStageIntoSim]
  );

  const finalizeRun = useCallback(
    (cleared, reason = null) => {
      const s = simRef.current;
      if (s.status !== 'playing' || !s.stage) return;
      const now = Date.now();
      const elapsed = s.startedAt > 0 ? (now - s.startedAt) / 1000 : 0;
      const outcome = classifyOutcomeLocal({
        cleared,
        elapsedSeconds: elapsed,
        targetSeconds: s.stage.target_clear_seconds || 45,
        maxDrySteps: s.maxDrySteps,
        retries: s.retries,
      });

      s.status = cleared ? 'cleared' : 'gameover';
      s.heldDir = null;
      setElapsedSec(elapsed);
      setDeathReason(reason);
      setLastOutcome(outcome);
      syncUiFromSim(now);

      if (mode === 'ai') {
        // Automatically generate the adapted next stage via AI immediately upon clear or gameover
        handleGenerateAiStage({
          outcome,
          deathReasonOverride: reason,
          stageOverride: s.stage,
          loadImmediately: false,
        });
      } else {
        callAquaQuest(slug, 'record_result', {
          stage_number: s.stage.stage_number,
          stage_title: s.stage.title,
          difficulty: s.stage.difficulty,
          source: s.stage.source || 'preset',
          cleared,
          outcome,
          death_reason: reason,
          elapsed_seconds: elapsed,
          target_clear_seconds: s.stage.target_clear_seconds || 45,
          steps_taken: s.stepsTaken,
          max_dry_steps: s.maxDrySteps,
          retries: s.retries,
          treasures_collected: (s.stage.treasures?.length || 0) - s.treasures.size,
          treasures_total: s.stage.treasures?.length || 0,
        })
          .then((res) => {
            if (Array.isArray(res?.recent_runs)) {
              setRecentRuns(res.recent_runs);
            }
          })
          .catch(() => {});
      }
    },
    [mode, slug, syncUiFromSim, handleGenerateAiStage]
  );

  // Move player 1 tile in direction dir (0=UP, 1=RIGHT, 2=DOWN, 3=LEFT)
  const attemptPlayerMove = useCallback(
    (dir, { bypassCooldown = false } = {}) => {
      const s = simRef.current;
      if (!s.stage) return;
      if (s.status === 'ready') {
        s.status = 'playing';
        s.startedAt = Date.now();
      }
      if (s.status !== 'playing') return;

      const now = Date.now();
      const stepMs = s.stage.player_step_ms || 216;
      if (!bypassCooldown && now - s.lastPlayerMoveAt < stepMs) {
        return;
      }

      const [dr, dc] = DIRS[dir];
      const nr = s.player.r + dr;
      const nc = s.player.c + dc;
      s.player.dir = dir;

      if (nr < 0 || nr >= s.stage.rows || nc < 0 || nc >= s.stage.cols) {
        syncUiFromSim(now);
        return;
      }

      const targetTile = s.stage.grid[nr][nc];
      if (targetTile === '#') {
        syncUiFromSim(now);
        return;
      }

      s.lastPlayerMoveAt = now;
      s.player = { r: nr, c: nc, dir };
      s.stepsTaken += 1;

      // 1) Enemy collision check
      if (s.enemies.some((e) => e.r === nr && e.c === nc)) {
        finalizeRun(false, 'enemy_collision');
        return;
      }

      // 2) Treasure collection check (treasure disappears -> leaves empty space)
      const k = posKey(nr, nc);
      if (s.treasures.has(k)) {
        s.treasures.delete(k);
        if (s.treasures.size === 0) {
          finalizeRun(true, null);
          return;
        }
      }

      // 3) Water vs Empty Space rules
      if (targetTile === 'W') {
        // Reached original permanent water -> reset dry step count!
        s.drySteps = 0;
      } else {
        // Empty space (or tile where treasure just vanished): leaves temporary trail water for 3s
        s.drySteps += 1;
        if (s.drySteps > s.maxDrySteps) {
          s.maxDrySteps = s.drySteps;
        }
        const trailMs = s.stage.trail_duration_ms || 3000;
        s.tempWater.set(k, now + trailMs);

        if (s.drySteps > (s.stage.max_dry_steps || 10)) {
          finalizeRun(false, 'dry_steps');
          return;
        }
      }

      syncUiFromSim(now);
    },
    [finalizeRun, syncUiFromSim]
  );

  // Main real-time loop: 3s temporary water evaporation + 1.2x enemy clockwise movement + held-key repeat
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const s = simRef.current;
      if (s.status !== 'playing' || !s.stage) return;
      const now = Date.now();

      // 1) Expire temporary trail water older than 3 seconds
      let evaporatedUnderPlayer = false;
      const playerKey = posKey(s.player.r, s.player.c);
      for (const [k, exp] of s.tempWater.entries()) {
        if (now >= exp) {
          s.tempWater.delete(k);
          if (k === playerKey && s.stage.grid[s.player.r][s.player.c] !== 'W') {
            evaporatedUnderPlayer = true;
          }
        }
      }

      if (evaporatedUnderPlayer) {
        finalizeRun(false, 'water_evaporated');
        return;
      }

      // 2) Continuous player movement when arrow/WASD key is held
      if (s.heldDir !== null && now - s.lastPlayerMoveAt >= (s.stage.player_step_ms || 216)) {
        attemptPlayerMove(s.heldDir);
        if (simRef.current.status !== 'playing') return;
      }

      // 3) Enemy movement at 1.2x player speed (180ms vs 216ms) across original + temporary water, turning clockwise
      const enemyStepMs = s.stage.enemy_step_ms || 180;
      if (now - s.lastEnemyMoveAt >= enemyStepMs) {
        s.lastEnemyMoveAt = now;
        const grid = s.stage.grid;
        const rows = s.stage.rows;
        const cols = s.stage.cols;

        const isPassableWater = (r, c) => {
          if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
          if (grid[r][c] === '#') return false;
          if (grid[r][c] === 'W') return true;
          const exp = s.tempWater.get(posKey(r, c));
          return Boolean(exp && exp > now);
        };

        let collided = false;
        const nextEnemies = s.enemies.map((enemy) => {
          for (let offset = 0; offset < 4; offset += 1) {
            const tryDir = (enemy.dir + offset) % 4;
            const [dr, dc] = DIRS[tryDir];
            const nr = enemy.r + dr;
            const nc = enemy.c + dc;
            if (isPassableWater(nr, nc)) {
              if (nr === s.player.r && nc === s.player.c) {
                collided = true;
              }
              return { ...enemy, r: nr, c: nc, dir: tryDir };
            }
          }
          // Completely surrounded -> rotate clockwise in place
          return { ...enemy, dir: (enemy.dir + 1) % 4 };
        });

        s.enemies = nextEnemies;
        if (collided) {
          finalizeRun(false, 'enemy_collision');
          return;
        }
      }

      syncUiFromSim(now);
    }, 50);

    return () => window.clearInterval(intervalId);
  }, [attemptPlayerMove, finalizeRun, syncUiFromSim]);

  // Keyboard controls (Arrow keys & WASD)
  useEffect(() => {
    const keyToDir = (key) => {
      if (key === 'ArrowUp' || key === 'w' || key === 'W') return 0;
      if (key === 'ArrowRight' || key === 'd' || key === 'D') return 1;
      if (key === 'ArrowDown' || key === 's' || key === 'S') return 2;
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') return 3;
      return null;
    };

    const onKeyDown = (e) => {
      // Ignore keyboard shortcuts if typing in an input/modal
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const dir = keyToDir(e.key);
      if (dir === null) return;
      e.preventDefault();
      simRef.current.heldDir = dir;
      attemptPlayerMove(dir, { bypassCooldown: !e.repeat });
    };

    const onKeyUp = (e) => {
      const dir = keyToDir(e.key);
      if (dir !== null && simRef.current.heldDir === dir) {
        simRef.current.heldDir = null;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [attemptPlayerMove]);

  const handleSelectPresetStage = async (stageNumber) => {
    setErrorMsg('');
    try {
      const res = await callAquaQuest(slug, 'get_preset_stage', { stage_number: stageNumber });
      if (res?.stage) {
        loadStageIntoSim(res.stage, { resetRetries: true, autoPlay: true });
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '스테이지를 불러오지 못했습니다.');
    }
  };

  const handleRestartCurrentStage = () => {
    if (!stage) return;
    loadStageIntoSim(stage, { resetRetries: false, autoPlay: true });
  };

  const handleNextPresetStage = () => {
    if (!stage) return;
    const total = presets.length || 11;
    const nextNum = stage.stage_number >= total ? 1 : stage.stage_number + 1;
    handleSelectPresetStage(nextNum);
  };

  const filteredPresets = useMemo(() => {
    if (selectedDiffFilter === 'all') return presets;
    return presets.filter((p) => p.difficulty === selectedDiffFilter);
  }, [presets, selectedDiffFilter]);

  const enemyMap = useMemo(() => {
    const m = new Map();
    enemies.forEach((e) => m.set(posKey(e.r, e.c), e));
    return m;
  }, [enemies]);

  const currentPlayerTile = stage?.grid?.[player.r]?.[player.c] || 'W';
  const currentTrailRemainSec = useMemo(() => {
    if (currentPlayerTile === 'W') return null;
    const exp = tempWaterMap.get(posKey(player.r, player.c));
    if (!exp) return null;
    return Math.max(0, (exp - nowTick) / 1000);
  }, [currentPlayerTile, tempWaterMap, player.r, player.c, nowTick]);

  const treasuresTotal = stage?.treasures?.length || 0;
  const treasuresCollected = Math.max(0, treasuresTotal - treasuresSet.size);
  const diffMeta = DIFFICULTY_META[stage?.difficulty || 'easy'] || DIFFICULTY_META.easy;
  const outcomeMeta = lastOutcome ? OUTCOME_BADGES[lastOutcome] : null;

  return (
    <div className="space-y-5" data-testid="aqua-quest-app">
      {/* 1. 상단 헤더 & 모드 선택 */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <ServiceBadgeIcon
              iconKey={service.icon_key || 'Sparkles'}
              badgeColor={service.badge_color || 'cyan'}
            />
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-cyan-50 px-2.5 py-0.5 text-xs font-semibold text-cyan-800 mb-1">
                <Waves className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Aqua Treasure Hunter · 20×20+ 수로 보물탐색 액션 퍼즐</span>
              </div>
              <h1
                data-testid="aqua-quest-title"
                className="text-xl font-bold text-slate-900"
              >
                아쿠아 보물 헌터
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 모드 전환: AI 자동 스테이지 vs 기본 스테이지 11종 (AI 미사용) */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setMode('ai')}
                data-testid="aqua-mode-ai"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'ai'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                <span>AI 적응형 스테이지</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('preset')}
                data-testid="aqua-mode-preset"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'preset'
                    ? 'bg-cyan-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                <span>기본 11스테이지 (AI 미사용)</span>
              </button>
            </div>

            {providerInfo.model && (
              <span
                data-testid="aqua-active-ai-badge"
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-3 py-1.5 text-xs font-mono text-slate-700"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                <span>
                  {(providerInfo.provider || 'openai').toUpperCase()} · {providerInfo.model}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* AI 적응형 생성 안내 배너 */}
        {aiFeedbackBanner && (
          <div
            data-testid="aqua-ai-note-banner"
            className="rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-2.5 text-xs text-indigo-900 flex items-start gap-2"
          >
            <Bot className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong>AI 스테이지 설계 메모:</strong> {aiFeedbackBanner}
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700"
          >
            {errorMsg}
          </div>
        )}
      </div>

      {loadingInit || !stage ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span>아쿠아 보물 헌터 스테이지를 불러오는 중...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* 2. 왼쪽(8칸): 실시간 20x20+ 게임 보드 + HUD */}
          <div className="lg:col-span-8 space-y-4">
            {/* 실시간 상태 HUD */}
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    data-testid="aqua-stage-badge"
                    className="rounded-full bg-slate-900 text-white px-3 py-1 text-xs font-bold"
                  >
                    Stage {stage.stage_number}
                  </span>
                  <span
                    data-testid="aqua-difficulty-badge"
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${diffMeta.badge}`}
                  >
                    {diffMeta.label}
                  </span>
                  <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-mono text-slate-700">
                    {stage.rows}×{stage.cols}
                  </span>
                  {stage.source === 'ai' && (
                    <span
                      data-testid="aqua-ai-generated-tag"
                      className="rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 px-2.5 py-0.5 text-xs font-bold"
                    >
                      AI 생성
                    </span>
                  )}
                  <h2
                    data-testid="aqua-stage-title"
                    className="text-sm sm:text-base font-bold text-slate-900"
                  >
                    {stage.title}
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRestartCurrentStage}
                    data-testid="aqua-restart-btn"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>다시 시작</span>
                  </button>
                </div>
              </div>

              {/* 4가지 핵심 게이지 */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">
                  <div className="text-[11px] font-semibold text-amber-800 flex items-center gap-1">
                    <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>보물 획득</span>
                  </div>
                  <div
                    data-testid="aqua-hud-treasures"
                    className="text-base font-bold text-amber-900 font-mono"
                  >
                    {treasuresCollected} / {treasuresTotal}
                  </div>
                </div>

                <div
                  className={`rounded-xl border px-3 py-2 ${
                    drySteps >= 8
                      ? 'bg-rose-50 border-rose-300'
                      : drySteps >= 5
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-cyan-50 border-cyan-200'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                    <Droplets className="w-3.5 h-3.5 text-cyan-600" aria-hidden="true" />
                    <span>물 밖 이동 (최대 10)</span>
                  </div>
                  <div
                    data-testid="aqua-hud-dry-steps"
                    className={`text-base font-bold font-mono ${
                      drySteps >= 8 ? 'text-rose-700' : 'text-cyan-900'
                    }`}
                  >
                    {drySteps} / {stage.max_dry_steps || 10}칸
                  </div>
                </div>

                <div
                  className={`rounded-xl border px-3 py-2 ${
                    currentTrailRemainSec !== null && currentTrailRemainSec <= 1.1
                      ? 'bg-rose-50 border-rose-300'
                      : 'bg-sky-50 border-sky-200'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-sky-900 flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                    <span>현재 발밑 물 상태</span>
                  </div>
                  <div
                    data-testid="aqua-hud-water-timer"
                    className="text-base font-bold font-mono text-sky-950"
                  >
                    {currentTrailRemainSec === null
                      ? '원래 물 (안전)'
                      : `${currentTrailRemainSec.toFixed(1)}초 남음`}
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                  <div className="text-[11px] font-semibold text-slate-600">
                    경과 시간 · 적(1.2×)
                  </div>
                  <div className="text-base font-bold font-mono text-slate-900">
                    {elapsedSec.toFixed(1)}s · {enemies.length}기
                  </div>
                </div>
              </div>
            </div>

            {/* 게임 보드 컨테이너 */}
            <div className="relative rounded-2xl bg-slate-900 p-3 shadow-lg border border-slate-800">
              <div
                data-testid="aqua-game-board"
                data-rows={stage.rows}
                data-cols={stage.cols}
                className="mx-auto w-full max-w-[640px] aspect-square grid gap-[1px] bg-slate-800/70 rounded-xl overflow-hidden select-none"
                style={{
                  gridTemplateColumns: `repeat(${stage.cols}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${stage.rows}, minmax(0, 1fr))`,
                }}
              >
                {stage.grid.map((rowStr, r) =>
                  rowStr.split('').map((ch, c) => {
                    const k = posKey(r, c);
                    const isPlayer = player.r === r && player.c === c;
                    const enemy = enemyMap.get(k);
                    const hasTreasure = treasuresSet.has(k);
                    const trailExp = tempWaterMap.get(k);
                    const trailRemain = trailExp ? Math.max(0, trailExp - nowTick) : 0;
                    const isTempWater = ch !== 'W' && ch !== '#' && trailRemain > 0;
                    const trailDanger = isTempWater && trailRemain <= 1050;

                    let tileStyle = {};
                    let tileCls = 'relative flex items-center justify-center overflow-hidden';

                    if (ch === '#') {
                      tileCls += ' bg-slate-700 shadow-inner border border-slate-600/40';
                    } else if (ch === 'W') {
                      // Original permanent water: deep rich ocean blue
                      tileCls += ' bg-sky-700';
                      tileStyle = {
                        background:
                          'linear-gradient(135deg, #0369a1 0%, #0284c7 55%, #075985 100%)',
                      };
                    } else if (isTempWater) {
                      // Player-created temporary water: distinct bright luminous mint-cyan (fades to amber/rose in last 1s)
                      tileCls += trailDanger
                        ? ' bg-amber-300 ring-1 ring-inset ring-rose-500/80'
                        : ' bg-cyan-300 ring-1 ring-inset ring-cyan-100/80';
                      const ratio = Math.max(0.35, Math.min(1, trailRemain / 3000));
                      tileStyle = {
                        background: trailDanger
                          ? 'linear-gradient(135deg, #fde047 0%, #fb7185 100%)'
                          : 'linear-gradient(135deg, #67e8f9 0%, #2dd4bf 100%)',
                        opacity: 0.45 + ratio * 0.55,
                      };
                    } else {
                      // Empty dry tile
                      tileCls += ' bg-slate-100';
                    }

                    return (
                      <div
                        key={k}
                        data-tile-type={
                          ch === '#'
                            ? 'wall'
                            : ch === 'W'
                            ? 'permanent-water'
                            : isTempWater
                            ? 'temp-water'
                            : 'empty'
                        }
                        className={tileCls}
                        style={tileStyle}
                      >
                        {/* Subtle ripple highlight on original water */}
                        {ch === 'W' && !isPlayer && !enemy && (
                          <span
                            aria-hidden="true"
                            className="w-2/3 h-[2px] rounded-full bg-sky-300/35"
                          />
                        )}
                        {/* Subtle evaporating droplet shimmer on temp water */}
                        {isTempWater && !isPlayer && !enemy && (
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full bg-white/75"
                          />
                        )}
                        {hasTreasure && !isPlayer && <TreasureIcon />}
                        {enemy && <EnemyIcon dir={enemy.dir} />}
                        {isPlayer && (
                          <PlayerIcon
                            dir={player.dir}
                            danger={
                              drySteps >= 8 ||
                              (currentTrailRemainSec !== null && currentTrailRemainSec <= 1.0)
                            }
                          />
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* 스테이지 클리어 / 게임오버 오버레이 */}
              {(gameStatus === 'cleared' || gameStatus === 'gameover') && (
                <div
                  data-testid="aqua-result-overlay"
                  className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-slate-950/75 backdrop-blur-xs p-4"
                >
                  <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 text-center space-y-4">
                    <div className="flex justify-center">
                      {gameStatus === 'cleared' ? (
                        <span className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700">
                          <Award className="w-8 h-8" aria-hidden="true" />
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-rose-100 text-rose-700">
                          <ShieldAlert className="w-8 h-8" aria-hidden="true" />
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      {outcomeMeta && (
                        <span
                          data-testid="aqua-result-outcome"
                          className={`inline-block rounded-full border px-3 py-1 text-xs font-bold ${outcomeMeta.className}`}
                        >
                          {outcomeMeta.label}
                        </span>
                      )}
                      <h3 className="text-lg font-bold text-slate-900">
                        Stage {stage.stage_number} · {stage.title}
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {gameStatus === 'cleared'
                          ? `${elapsedSec.toFixed(1)}초 만에 모든 보물(${treasuresTotal}개)을 획득했습니다! (최대 물 밖 이동 ${maxDrySteps}/10칸)`
                          : DEATH_REASON_TEXT[deathReason] || '스테이지 도전에 실패했습니다.'}
                      </p>
                    </div>

                    {pendingAiStage?.ai_note && (
                      <div
                        data-testid="aqua-overlay-ai-ready-note"
                        className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-left text-xs text-indigo-900"
                      >
                        <div className="font-bold text-indigo-800 mb-0.5">
                          AI 자동 생성 완료 · {pendingAiStage.title} ({pendingAiStage.rows}×{pendingAiStage.cols})
                        </div>
                        <div>{pendingAiStage.ai_note}</div>
                      </div>
                    )}

                    <div className="flex flex-col gap-2 pt-1">
                      <button
                        type="button"
                        disabled={generatingAiStage}
                        onClick={() => {
                          if (pendingAiStage) {
                            loadStageIntoSim(pendingAiStage, { resetRetries: true, autoPlay: true });
                          } else {
                            handleGenerateAiStage({
                              outcome: lastOutcome || (gameStatus === 'cleared' ? 'clear' : 'gameover'),
                              deathReasonOverride: deathReason,
                              loadImmediately: true,
                            });
                          }
                        }}
                        data-testid="aqua-ai-next-stage-btn"
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors shadow-sm"
                      >
                        {generatingAiStage ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Bot className="w-4 h-4" aria-hidden="true" />
                        )}
                        <span>
                          {generatingAiStage
                            ? 'AI가 결과에 맞춰 다음 스테이지를 자동 생성 중...'
                            : pendingAiStage
                            ? `AI 생성 스테이지 시작 (Stage ${pendingAiStage.stage_number})`
                            : gameStatus === 'cleared'
                            ? 'AI로 맞춤 다음 스테이지 생성'
                            : 'AI로 보정된 재도전 스테이지 생성'}
                        </span>
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleRestartCurrentStage}
                          data-testid="aqua-overlay-retry-btn"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>현재 스테이지 재도전</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleNextPresetStage}
                          data-testid="aqua-next-preset-btn"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-300 bg-cyan-50 px-3 py-2 text-xs font-semibold text-cyan-800 hover:bg-cyan-100"
                        >
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>다음 기본 스테이지</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 타일 범례 + 방향키 D-Pad */}
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-2 flex-1 min-w-[240px]">
                <div className="text-xs font-bold text-slate-800">타일 · 규칙 안내</div>
                <div className="flex flex-wrap gap-2 text-[11px] text-slate-700">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200 px-2 py-1">
                    <span className="w-3.5 h-3.5 rounded-xs bg-sky-700 inline-block" />
                    원래 물 (안전·적 이동)
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200 px-2 py-1">
                    <span className="w-3.5 h-3.5 rounded-xs bg-cyan-300 ring-1 ring-cyan-500 inline-block" />
                    임시 물 (3초 소멸·적 진입 가능)
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200 px-2 py-1">
                    <span className="w-3.5 h-3.5 rounded-xs bg-slate-700 inline-block" />
                    벽 (이동 불가)
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200 px-2 py-1">
                    <span className="w-3.5 h-3.5 rounded-xs bg-slate-100 border border-slate-300 inline-block" />
                    빈공간 (물 사이 최대 10칸)
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  조작: 방향키(↑↓←→) 또는 WASD · 적은 주인공보다 1.2배 빠르게 물길을 이동하며 막히면 시계방향으로 회전합니다.
                </p>
              </div>

              {/* 화면 조작 D-Pad */}
              <div className="grid grid-cols-3 gap-1.5 w-32 shrink-0">
                <div />
                <button
                  type="button"
                  onClick={() => attemptPlayerMove(0, { bypassCooldown: true })}
                  data-testid="aqua-dpad-up"
                  aria-label="위로 이동"
                  className="h-9 rounded-lg border border-slate-300 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 flex items-center justify-center text-slate-700"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <div />
                <button
                  type="button"
                  onClick={() => attemptPlayerMove(3, { bypassCooldown: true })}
                  data-testid="aqua-dpad-left"
                  aria-label="왼쪽으로 이동"
                  className="h-9 rounded-lg border border-slate-300 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 flex items-center justify-center text-slate-700"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => attemptPlayerMove(2, { bypassCooldown: true })}
                  data-testid="aqua-dpad-down"
                  aria-label="아래로 이동"
                  className="h-9 rounded-lg border border-slate-300 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 flex items-center justify-center text-slate-700"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => attemptPlayerMove(1, { bypassCooldown: true })}
                  data-testid="aqua-dpad-right"
                  aria-label="오른쪽으로 이동"
                  className="h-9 rounded-lg border border-slate-300 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 flex items-center justify-center text-slate-700"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* 3. 오른쪽(4칸): AI 미사용 기본 11스테이지 선택기 + AI 즉시 생성 + 기록 */}
          <div className="lg:col-span-4 space-y-4">
            {/* 기본 스테이지 11종 (쉬움 3 · 보통 3 · 어려움 2 · 최고 3) */}
            <div
              data-testid="aqua-preset-panel"
              className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  기본 스테이지 (AI 미사용 · {presets.length}종)
                </h3>
                <span className="text-[11px] text-slate-500">
                  쉬움 {presetCounts.easy} · 보통 {presetCounts.normal} · 어려움 {presetCounts.hard} · 최고 {presetCounts.master}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: `전체 (${presets.length})` },
                  { id: 'easy', label: `쉬움 (${presetCounts.easy})` },
                  { id: 'normal', label: `보통 (${presetCounts.normal})` },
                  { id: 'hard', label: `어려움 (${presetCounts.hard})` },
                  { id: 'master', label: `최고 (${presetCounts.master})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedDiffFilter(tab.id)}
                    data-testid={`aqua-diff-filter-${tab.id}`}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      selectedDiffFilter === tab.id
                        ? tab.id === 'all'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : DIFFICULTY_META[tab.id].activeTab
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
                {filteredPresets.map((item) => {
                  const isActive =
                    stage?.source === 'preset' && stage?.stage_number === item.stage_number;
                  const meta = DIFFICULTY_META[item.difficulty] || DIFFICULTY_META.easy;
                  return (
                    <button
                      key={item.preset_id}
                      type="button"
                      onClick={() => handleSelectPresetStage(item.stage_number)}
                      data-testid={`aqua-preset-btn-${item.stage_number}`}
                      className={`w-full text-left rounded-xl border px-3 py-2 transition-colors ${
                        isActive
                          ? 'border-cyan-500 bg-cyan-50/70 ring-1 ring-cyan-300'
                          : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          Stage {item.stage_number} · {item.title}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0 ${meta.badge}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {item.rows}×{item.cols} · 보물 {item.treasure_count} · 적 {item.enemy_count}기
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* AI 적응형 스테이지 바로 생성 패널 */}
            <div className="rounded-2xl bg-gradient-to-br from-indigo-50 via-white to-cyan-50 border border-indigo-200 shadow-sm p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-indigo-950">
                <Bot className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                <span>AI 적응형 스테이지 즉시 생성</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                현재 플레이 결과(쉬운 클리어 / 보통 / 어려운 클리어 / 게임오버)에 맞춰 AI가 20×20 이상 새 미로를 자동 설계합니다.
              </p>
              <button
                type="button"
                disabled={generatingAiStage}
                onClick={() =>
                  handleGenerateAiStage({
                    outcome: lastOutcome || 'clear',
                    deathReasonOverride: deathReason,
                  })
                }
                data-testid="aqua-sidebar-ai-gen-btn"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                {generatingAiStage ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {generatingAiStage ? 'AI 스테이지 생성 중...' : 'AI로 새 스테이지 생성'}
                </span>
              </button>
            </div>

            {/* 최근 플레이 기록 */}
            {recentRuns.length > 0 && (
              <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 space-y-2">
                <h3 className="text-xs font-bold text-slate-800">최근 플레이 기록</h3>
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {recentRuns.slice(0, 6).map((run) => {
                    const ob = OUTCOME_BADGES[run.outcome] || OUTCOME_BADGES.clear;
                    return (
                      <div
                        key={run.id}
                        className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 truncate">
                            S{run.stage_number} · {run.stage_title || run.difficulty_label}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {run.elapsed_seconds}s · 보물 {run.treasures_collected}/{run.treasures_total}
                          </div>
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0 ${ob.className}`}
                        >
                          {ob.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
