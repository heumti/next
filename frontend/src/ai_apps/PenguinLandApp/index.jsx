import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Pause,
  Play,
  RotateCcw,
  Shovel,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { NATIVE_H, NATIVE_W, STATE_PLAYING, STATE_TITLE } from './constants';
import { LEVELS } from './levels';
import { PenguinLandEngine } from './engine';
import {
  loadProgress,
  reportScore,
  reportStageClear,
  requestAiStage,
} from './api';

export default function PenguinLandApp({ service }) {
  const slug = service?.slug || 'next-penguin-land';
  const canvasRef = useRef(null);
  const engineRef = useRef(null);

  const [snapshot, setSnapshot] = useState({
    state: STATE_TITLE,
    stage: 1,
    stageName: LEVELS[0].name,
    titleStage: 1,
    score: 0,
    highScore: 0,
    lives: 3,
    timeLeft: LEVELS[0].timeLimit,
    loseReason: '',
  });
  const [progress, setProgress] = useState({
    high_score: 0,
    best_stage: 1,
    cleared_stages: [],
    total_plays: 0,
  });
  const [soundOn, setSoundOn] = useState(true);
  const [statusMessage, setStatusMessage] = useState('');
  const [lastResult, setLastResult] = useState(null);
  const [aiStageInfo, setAiStageInfo] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiCount, setAiCount] = useState(0);

  useEffect(() => {
    let active = true;
    loadProgress(slug)
      .then((res) => {
        if (!active || !res) return;
        setProgress(res);
        if (engineRef.current) {
          engineRef.current.setHighScore(res.high_score || 0);
        }
      })
      .catch(() => {
        // Offline / unauthenticated fallback keeps the game fully playable
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const engine = new PenguinLandEngine(canvas, {
      onSnapshot: (snap) => setSnapshot(snap),
      onGameStart: (stage) => {
        setLastResult(null);
        setAiStageInfo(null);
        reportScore(slug, 0, stage, true)
          .then((res) => {
            if (res) setProgress(res);
          })
          .catch(() => {});
      },
      onStageResult: (result) => {
        setLastResult(result);
      },
      onStageClear: (stage, score) => {
        setStatusMessage(`스테이지 ${stage} 클리어! 기록 저장됨`);
        reportStageClear(slug, stage, score)
          .then((res) => {
            if (res) {
              setProgress(res);
              engine.setHighScore(res.high_score || 0);
            }
          })
          .catch(() => {});
      },
      onGameOver: (score, stage) => {
        reportScore(slug, score, stage, false)
          .then((res) => {
            if (res) {
              setProgress(res);
              engine.setHighScore(res.high_score || 0);
            }
          })
          .catch(() => {});
      },
      onVictory: (score, stage) => {
        setStatusMessage('모든 8스테이지 클리어! 축하합니다!');
        reportStageClear(slug, stage, score)
          .then((res) => {
            if (res) {
              setProgress(res);
              engine.setHighScore(res.high_score || 0);
            }
          })
          .catch(() => {});
      },
    });
    engineRef.current = engine;
    engine.start();

    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const handled = engine.handleKeyDown(e.code);
      if (handled) e.preventDefault();
    };
    const onKeyUp = (e) => {
      engine.handleKeyUp(e.code);
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      engine.destroy();
      engineRef.current = null;
    };
  }, [slug]);

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    engineRef.current?.setSoundEnabled(next);
  };

  const handleStart = () => {
    setStatusMessage('');
    setLastResult(null);
    setAiStageInfo(null);
    engineRef.current?.startNewGame(snapshot.titleStage - 1);
    canvasRef.current?.focus();
  };

  const handleStagePick = (idx) => {
    setStatusMessage('');
    setLastResult(null);
    setAiStageInfo(null);
    engineRef.current?.selectTitleStage(idx);
    if (snapshot.state !== STATE_TITLE) {
      engineRef.current?.startNewGame(idx);
    }
    canvasRef.current?.focus();
  };

  const handleGenerateAiStage = async () => {
    if (aiLoading) return;
    setAiLoading(true);
    setStatusMessage('');
    const nextNum = aiCount + 1;
    const payload = lastResult || {
      outcome: 'clear',
      elapsedSeconds: 45,
      timeLimit: 120,
      currentDifficulty: snapshot.stage <= 2 ? 'easy' : snapshot.stage <= 4 ? 'normal' : 'hard',
      stageNumber: nextNum,
      loseReason: null,
    };
    try {
      const res = await requestAiStage(slug, {
        outcome: payload.outcome,
        elapsed_seconds: payload.elapsedSeconds,
        time_limit: payload.timeLimit,
        current_difficulty: payload.currentDifficulty,
        stage_number: nextNum,
        lose_reason: payload.loseReason || null,
      });
      if (res?.stage) {
        setAiCount(nextNum);
        setAiStageInfo({
          ...res.stage,
          provider: res.provider,
          model: res.model,
        });
        setLastResult(null);
        engineRef.current?.loadCustomLevel(res.stage);
        canvasRef.current?.focus();
      }
    } catch {
      setStatusMessage('AI 스테이지 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setAiLoading(false);
    }
  };

  const bindTouch = (name) => ({
    onPointerDown: () => engineRef.current?.setVirtualControl(name, true),
    onPointerUp: () => engineRef.current?.setVirtualControl(name, false),
    onPointerLeave: () => engineRef.current?.setVirtualControl(name, false),
    onPointerCancel: () => engineRef.current?.setVirtualControl(name, false),
  });

  const clearedSet = new Set(progress.cleared_stages || []);
  const bestScore = Math.max(progress.high_score || 0, snapshot.highScore || 0);

  return (
    <div
      className="mx-auto max-w-5xl space-y-4"
      data-testid="penguin-land-app"
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <img
            src="/penguin-land/penguin.png"
            alt="펭귄 랜드"
            className="h-11 w-11 rounded-xl bg-sky-900/90 object-contain p-1 ring-1 ring-sky-200"
          />
          <div>
            <h2
              className="text-lg font-bold text-slate-900"
              data-testid="penguin-land-title"
            >
              펭귄 랜드 HD
            </h2>
            <p className="text-xs text-slate-500">
              얼음을 파고 황금 알을 둥지(GOAL)까지 안전하게 옮기는 8스테이지 퍼즐 액션
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span
            className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1.5 text-amber-800 ring-1 ring-amber-200"
            data-testid="penguin-land-highscore"
          >
            <Trophy className="h-3.5 w-3.5" />
            최고 점수 {bestScore.toLocaleString()}
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-3 py-1.5 text-sky-800 ring-1 ring-sky-200"
            data-testid="penguin-land-cleared"
          >
            클리어 {clearedSet.size} / {LEVELS.length}
          </span>
          <button
            type="button"
            onClick={handleToggleSound}
            data-testid="penguin-land-sound-toggle"
            aria-label={soundOn ? '소리 끄기' : '소리 켜기'}
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100"
          >
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          data-testid="penguin-land-status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800"
        >
          {statusMessage}
        </div>
      )}

      {/* Main layout: game screen + single-column vertical stage selector on the right */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_144px] items-start">
        {/* Main game screen */}
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-3 sm:p-4 shadow-lg">
          <div className="w-full max-w-[780px] overflow-hidden rounded-xl border-2 border-slate-700 bg-black shadow-inner">
            <canvas
              ref={canvasRef}
              width={NATIVE_W}
              height={NATIVE_H}
              tabIndex={0}
              data-testid="penguin-land-canvas"
              className="block h-auto w-full aspect-[10/9] outline-none focus:ring-2 focus:ring-cyan-400"
            />
          </div>

          {/* Action bar */}
          <div className="flex w-full max-w-[780px] flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {snapshot.state === STATE_TITLE ? (
                <button
                  type="button"
                  onClick={handleStart}
                  data-testid="penguin-land-start-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-400"
                >
                  <Play className="h-4 w-4" />
                  게임 시작 (STG {snapshot.titleStage})
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.togglePause()}
                    data-testid="penguin-land-pause-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-600"
                  >
                    {snapshot.state === STATE_PLAYING ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        일시정지
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        계속
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.retryStage()}
                    data-testid="penguin-land-retry-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/90 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    다시 시작
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.goToTitle()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    타이틀
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      engineRef.current?.digDiagonal(-1);
                      canvasRef.current?.focus();
                    }}
                    data-testid="penguin-land-dig-left-btn"
                    title="왼쪽 아래 얼음 깨기 (Q)"
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-2 text-xs font-bold text-white hover:bg-sky-500 active:bg-sky-700"
                  >
                    ↙ 왼쪽아래
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      engineRef.current?.digDiagonal(1);
                      canvasRef.current?.focus();
                    }}
                    data-testid="penguin-land-dig-right-btn"
                    title="오른쪽 아래 얼음 깨기 (E)"
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-2 text-xs font-bold text-white hover:bg-sky-500 active:bg-sky-700"
                  >
                    오른쪽아래 ↘
                  </button>
                </>
              )}
            </div>

            <div
              className="flex items-center gap-3 text-xs font-mono text-slate-300"
              data-testid="penguin-land-hud-summary"
            >
              <span>STG {snapshot.stage}</span>
              <span>SCORE {snapshot.score}</span>
              <span>TIME {snapshot.timeLeft}</span>
            </div>
          </div>

          {/* AI Adaptive Stage Offer Bar */}
          {lastResult && (
            <div
              data-testid="penguin-land-ai-offer"
              className={`flex w-full max-w-[780px] flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                lastResult.outcome === 'fail'
                  ? 'border-amber-400/60 bg-amber-950/70 text-amber-100'
                  : 'border-cyan-400/60 bg-cyan-950/70 text-cyan-100'
              }`}
            >
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  {lastResult.outcome === 'fail'
                    ? `실패(${lastResult.loseReason || '중단'}) · AI가 조금 더 쉬운 새 스테이지를 제안합니다.`
                    : lastResult.elapsedSeconds <= lastResult.timeLimit * 0.55
                      ? `빠른 클리어(${lastResult.elapsedSeconds}초/${lastResult.timeLimit}초) · AI가 더 복잡한 스테이지를 제안합니다.`
                      : `클리어(${lastResult.elapsedSeconds}초/${lastResult.timeLimit}초) · AI가 새로운 스테이지를 제안합니다.`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleGenerateAiStage}
                disabled={aiLoading}
                data-testid="penguin-land-ai-stage-btn"
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-400 to-indigo-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:from-cyan-300 hover:to-indigo-300 disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {aiLoading ? 'AI 생성 중...' : 'AI 맞춤 스테이지 플레이'}
              </button>
            </div>
          )}

          {aiStageInfo && (
            <div
              data-testid="penguin-land-ai-info"
              className="flex w-full max-w-[780px] flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-500/40 bg-indigo-950/60 px-3 py-1.5 text-[11px] text-indigo-100"
            >
              <span>
                <strong className="text-cyan-300">
                  {aiStageInfo.number} · {aiStageInfo.name} ({aiStageInfo.difficultyLabel})
                </strong>{' '}
                — {aiStageInfo.aiNote}
              </span>
              <span className="font-mono text-[10px] text-indigo-300">
                {aiStageInfo.provider} · {aiStageInfo.model}
              </span>
            </div>
          )}

          {/* Compact keyboard hint strip */}
          <div className="flex w-full max-w-[780px] flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-800/80 px-3 py-1.5 text-[11px] text-slate-300">
            <span>
              <kbd className="rounded bg-slate-700 px-1.5 py-0.5 font-mono text-slate-100">← →</kbd> 이동 ·{' '}
              <kbd className="rounded bg-slate-700 px-1.5 py-0.5 font-mono text-slate-100">Shift+←/→</kbd> 알 당기기 ·{' '}
              <kbd className="rounded bg-slate-700 px-1.5 py-0.5 font-mono text-slate-100">Space</kbd> 점프 ·{' '}
              <kbd className="rounded bg-slate-700 px-1.5 py-0.5 font-mono text-slate-100">X / ↓</kbd> 파기 ·{' '}
              <kbd className="rounded bg-slate-700 px-1.5 py-0.5 font-mono text-slate-100">Q / E</kbd> ↙/↘ 파기 ·{' '}
              <kbd className="rounded bg-slate-700 px-1.5 py-0.5 font-mono text-slate-100">P</kbd> 일시정지 ·{' '}
              <kbd className="rounded bg-slate-700 px-1.5 py-0.5 font-mono text-slate-100">R</kbd> 재시작
            </span>
            <span className="text-sky-300">알 3칸+ 낙하 시 깨짐 · 분홍 쿠션은 안전 바운스</span>
          </div>

          {/* On-screen controls */}
          <div className="flex w-full max-w-[780px] items-center justify-between gap-2 pt-1 sm:hidden">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="왼쪽"
                {...bindTouch('left')}
                className="rounded-lg bg-slate-700 p-3 text-white active:bg-slate-500"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="아래 파기"
                {...bindTouch('down')}
                className="rounded-lg bg-slate-700 p-3 text-white active:bg-slate-500"
              >
                <ArrowDown className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="오른쪽"
                {...bindTouch('right')}
                className="rounded-lg bg-slate-700 p-3 text-white active:bg-slate-500"
              >
                <ArrowRight className="h-5 w-5" />
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                {...bindTouch('dig')}
                className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-3 text-xs font-bold text-white active:bg-cyan-500"
              >
                <Shovel className="h-4 w-4" />
                파기
              </button>
              <button
                type="button"
                {...bindTouch('jump')}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-3 text-xs font-bold text-slate-950 active:bg-amber-400"
              >
                <ArrowUp className="h-4 w-4" />
                점프
              </button>
            </div>
          </div>
        </div>

        {/* Right single-column vertical stage selector */}
        <div className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
          <h3 className="mb-2 text-center text-xs font-bold text-slate-700">스테이지</h3>
          <div className="flex flex-col gap-1.5">
            {LEVELS.map((lv, idx) => {
              const isSelected = snapshot.titleStage === lv.number;
              const isCleared = clearedSet.has(lv.number);
              return (
                <button
                  key={lv.number}
                  type="button"
                  data-testid={`penguin-land-stage-${lv.number}`}
                  onClick={() => handleStagePick(idx)}
                  title={`STG ${lv.number}: ${lv.name}`}
                  className={`flex w-full flex-col items-start rounded-lg border px-2.5 py-1.5 text-left text-[11px] leading-tight transition ${
                    isSelected
                      ? 'border-cyan-500 bg-cyan-50 text-cyan-900 ring-1 ring-cyan-200 font-bold'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  <div className="flex w-full items-center justify-between font-bold">
                    <span>STG {lv.number}</span>
                    {isCleared && (
                      <span className="rounded-full bg-emerald-100 px-1 text-[9px] text-emerald-700">
                        ✓
                      </span>
                    )}
                  </div>
                  <span className="w-full truncate text-[10px] font-normal text-slate-500">
                    {lv.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
