import * as C from './constants.js';
import { LEVELS } from './levels.js';

const ASSET_PATHS = {
  penguin: '/penguin-land/penguin.png',
  egg: '/penguin-land/egg.png',
  bear: '/penguin-land/bear.png',
  bird: '/penguin-land/bird.png',
  fish: '/penguin-land/fish.png',
  star: '/penguin-land/star.png',
  spring: '/penguin-land/spring.png',
  ice: '/penguin-land/ice_block.png',
  stone: '/penguin-land/stone_block.png',
  igloo: '/penguin-land/igloo.png',
  pengko: '/penguin-land/pengko.png',
};

function rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function randRange(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

class SoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  _ensure() {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, endFreq, dur, type = 'square', vol = 0.05) {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    }
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  play(name) {
    switch (name) {
      case 'jump':
        this.tone(240, 480, 0.11, 'square', 0.04);
        break;
      case 'dig':
        this.tone(180, 90, 0.08, 'sawtooth', 0.04);
        break;
      case 'bounce':
        this.tone(200, 620, 0.16, 'triangle', 0.06);
        break;
      case 'gem':
        this.tone(660, 1020, 0.12, 'triangle', 0.05);
        break;
      case 'fish':
        this.tone(520, 880, 0.18, 'triangle', 0.06);
        break;
      case 'squash':
        this.tone(340, 110, 0.18, 'square', 0.06);
        break;
      case 'crack':
        this.tone(160, 60, 0.35, 'sawtooth', 0.07);
        break;
      case 'clear':
        this.tone(440, 880, 0.32, 'triangle', 0.07);
        break;
      case 'start':
        this.tone(360, 540, 0.14, 'square', 0.04);
        break;
      default:
        break;
    }
  }
}

export class PenguinLandEngine {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;
    this.sfx = new SoundFX();
    this.dprScale = 2;
    this.configureResolution();

    this.images = {};
    this._loadAssets();

    this.state = C.STATE_TITLE;
    this.stateTimer = 0;
    this.globalTime = 0;
    this.titleStageSelect = 0;
    this.stageIdx = 0;
    this.levelDef = LEVELS[0];
    this.rows = 12;
    this.grid = [];
    this.fragileTimers = new Map();

    this.score = 0;
    this.lives = 3;
    this.timeLeft = 120;
    this.levelElapsed = 0;
    this.currentDifficulty = 'easy';
    this.loseReason = '';
    this.highScore = 0;

    // Camera & feel
    this.camY = 0;
    this.shake = 0;
    this.snow = [];
    for (let i = 0; i < 24; i += 1) {
      this.snow.push([
        randRange(0, C.LOGIC_W),
        randRange(C.HUD_H, C.LOGIC_H),
        randRange(6, 16),
        randRange(0.7, 1.5),
      ]);
    }
    this.particles = [];
    this.popups = [];

    // Entities
    this.px = 32;
    this.py = 16;
    this.pvx = 0;
    this.pvy = 0;
    this.pFacing = 1;
    this.pOnGround = false;
    this.pFallStartY = 16;
    this.pSpringBounced = false;
    this.pLastBounceVel = 0;
    this.pDigTimer = 0;
    this.pPushing = false;
    this.pHurt = false;
    this.pAnim = 0;

    this.ex = 64;
    this.ey = 16;
    this.evx = 0;
    this.evy = 0;
    this.eFalling = false;
    this.eFallStartY = 0;
    this.eSpringBounced = false;
    this.eLastBounceVel = 0;
    this.eCracked = false;
    this.eHatched = false;
    this.eRollPhase = 0;
    this.eBounceTimer = 0;

    this.boulders = [];
    this.enemies = [];
    this.collectibles = [];

    // Inputs
    this.keys = new Set();
    this.virtualInput = {
      left: false,
      right: false,
      down: false,
      jump: false,
      dig: false,
    };
    this.jumpQueued = false;
    this.digQueued = false;

    this.rafId = null;
    this.lastTs = 0;
    this._lastSnapshotTs = 0;

    this._loadLevel(0, false);
    this.state = C.STATE_TITLE;
    this._emitSnapshot(true);
  }

  configureResolution() {
    const rawDpr =
      typeof window !== 'undefined' && window.devicePixelRatio
        ? window.devicePixelRatio
        : 1;
    // Render at least 2x (1280x1152) so CSS scaling and HiDPI displays stay razor sharp
    this.dprScale = Math.min(3, Math.max(2, Math.ceil(rawDpr)));
    this.canvas.width = C.NATIVE_W * this.dprScale;
    this.canvas.height = C.NATIVE_H * this.dprScale;
    this.ctx.setTransform(this.dprScale, 0, 0, this.dprScale, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
  }

  _loadAssets() {
    Object.entries(ASSET_PATHS).forEach(([key, src]) => {
      const img = new Image();
      img.src = src;
      img.onload = () => {
        this.images[key] = img;
      };
    });
  }

  setSoundEnabled(enabled) {
    this.sfx.enabled = Boolean(enabled);
  }

  setHighScore(score) {
    this.highScore = Math.max(this.highScore, Number(score) || 0);
  }

  start() {
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    const tick = (ts) => {
      const rawDt = (ts - this.lastTs) / 1000;
      this.lastTs = ts;
      const dt = Math.min(rawDt, 0.05);
      this.update(dt);
      this.render();
      if (ts - this._lastSnapshotTs > 200) {
        this._emitSnapshot(false);
        this._lastSnapshotTs = ts;
      }
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  destroy() {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  selectTitleStage(idx) {
    const wrapped = ((idx % LEVELS.length) + LEVELS.length) % LEVELS.length;
    this.titleStageSelect = wrapped;
    this._emitSnapshot(true);
  }

  startNewGame(stageIndex = null) {
    const target = stageIndex === null ? this.titleStageSelect : stageIndex;
    this.score = 0;
    this.lives = 3;
    this.titleStageSelect = clamp(target, 0, LEVELS.length - 1);
    this._loadLevel(this.titleStageSelect, true);
    this.sfx.play('start');
    if (this.callbacks.onGameStart) {
      this.callbacks.onGameStart(this.titleStageSelect + 1);
    }
    this._emitSnapshot(true);
  }

  loadCustomLevel(stageDef) {
    if (!stageDef || !Array.isArray(stageDef.rows)) return;
    this.levelDef = {
      number: stageDef.number || 'AI',
      name: stageDef.name || 'AI STAGE',
      timeLimit: Number(stageDef.timeLimit) || 140,
      bgTheme: Number(stageDef.bgTheme) || 0,
      rows: stageDef.rows,
      isAi: true,
      difficulty: stageDef.difficulty || 'normal',
      difficultyLabel: stageDef.difficultyLabel || '',
      aiNote: stageDef.aiNote || '',
    };
    this.lives = Math.max(this.lives, 3);
    this._initGridFromLevelDef(this.levelDef, true);
    this.sfx.play('start');
    this._emitSnapshot(true);
  }

  retryStage() {
    if (this.state === C.STATE_TITLE) {
      this.startNewGame();
      return;
    }
    if (this.levelDef?.isAi) {
      this._initGridFromLevelDef(this.levelDef, true);
    } else {
      this._loadLevel(this.stageIdx, true);
    }
    this.sfx.play('start');
    this._emitSnapshot(true);
  }

  togglePause() {
    if (this.state === C.STATE_PLAYING) {
      this.state = C.STATE_PAUSED;
      this._emitSnapshot(true);
    } else if (this.state === C.STATE_PAUSED) {
      this.state = C.STATE_PLAYING;
      this._emitSnapshot(true);
    }
  }

  goToTitle() {
    this.state = C.STATE_TITLE;
    this._emitSnapshot(true);
  }

  setVirtualControl(name, active) {
    if (name in this.virtualInput) {
      this.virtualInput[name] = active;
      if (active && name === 'jump') {
        this.jumpQueued = true;
      }
      if (active && name === 'dig') {
        this.digQueued = true;
      }
    }
  }

  handleKeyDown(code) {
    const prevHeld = this.keys.has(code);
    this.keys.add(code);

    if (this.state === C.STATE_TITLE) {
      if ((code === 'ArrowLeft' || code === 'KeyA') && !prevHeld) {
        this.selectTitleStage(this.titleStageSelect - 1);
        return true;
      }
      if ((code === 'ArrowRight' || code === 'KeyD') && !prevHeld) {
        this.selectTitleStage(this.titleStageSelect + 1);
        return true;
      }
      if ((code === 'Enter' || code === 'Space' || code === 'KeyZ') && !prevHeld) {
        this.startNewGame(this.titleStageSelect);
        return true;
      }
      return false;
    }

    if (this.state === C.STATE_GAME_OVER || this.state === C.STATE_VICTORY) {
      if ((code === 'Enter' || code === 'Space' || code === 'KeyZ') && !prevHeld) {
        this.goToTitle();
        return true;
      }
      return false;
    }

    if ((code === 'KeyP' || code === 'Escape') && !prevHeld) {
      this.togglePause();
      return true;
    }

    if (code === 'KeyR' && !prevHeld && this.state === C.STATE_PLAYING) {
      this.retryStage();
      return true;
    }

    if (this.state === C.STATE_PLAYING) {
      if ((code === 'Space' || code === 'ArrowUp' || code === 'KeyW' || code === 'KeyZ') && !prevHeld) {
        this.jumpQueued = true;
        return true;
      }
      if ((code === 'KeyX' || code === 'KeyC') && !prevHeld) {
        this.digQueued = true;
        return true;
      }
      if (code === 'KeyQ' && !prevHeld) {
        this.digDiagonal(-1);
        return true;
      }
      if (code === 'KeyE' && !prevHeld) {
        this.digDiagonal(1);
        return true;
      }
      if (code === 'ArrowDown' || code === 'KeyS') {
        return true;
      }
    }

    return ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code);
  }

  handleKeyUp(code) {
    this.keys.delete(code);
  }

  _inferDifficulty(def) {
    if (def?.difficulty) return def.difficulty;
    const num = Number(def?.number) || 1;
    if (num <= 2) return 'easy';
    if (num <= 4) return 'normal';
    if (num <= 6) return 'hard';
    return 'expert';
  }

  _loadLevel(idx, enterIntro = true) {
    this.stageIdx = clamp(idx, 0, LEVELS.length - 1);
    this.levelDef = LEVELS[this.stageIdx];
    this._initGridFromLevelDef(this.levelDef, enterIntro);
  }

  _initGridFromLevelDef(levelDef, enterIntro = true) {
    this.levelDef = levelDef;
    this.currentDifficulty = this._inferDifficulty(levelDef);
    this.rows = this.levelDef.rows.length;
    this.grid = [];
    this.fragileTimers.clear();
    this.boulders = [];
    this.enemies = [];
    this.collectibles = [];
    this.particles = [];
    this.popups = [];

    let pSpawn = [32, 16];
    let eSpawn = [64, 16];

    for (let r = 0; r < this.rows; r += 1) {
      const row = [];
      const line = this.levelDef.rows[r];
      for (let c = 0; c < C.COLS; c += 1) {
        const ch = line[c] || '.';
        if (ch === '#') row.push(C.TILE_DIG);
        else if (ch === 'X') row.push(C.TILE_SOLID);
        else if (ch === '~') row.push(C.TILE_FRAGILE);
        else if (ch === '=') row.push(C.TILE_CUSHION);
        else if (ch === 'O') row.push(C.TILE_GOAL);
        else {
          row.push(C.TILE_EMPTY);
          const x = c * C.TILE_SIZE;
          const y = r * C.TILE_SIZE;
          if (ch === 'P') pSpawn = [x, y];
          else if (ch === 'E') eSpawn = [x, y];
          else if (ch === 'B') {
            this.boulders.push({ x, y, vy: 0, falling: false, shakeTimer: 0 });
          } else if (ch === 'U') {
            this.enemies.push({ kind: 'bear', x, y, vx: 22, alive: true, baseY: y });
          } else if (ch === 'V') {
            this.enemies.push({ kind: 'bird', x, y, vx: 34, alive: true, baseY: y });
          } else if (ch === 'G') {
            this.collectibles.push({ kind: 'gem', x, y, collected: false });
          } else if (ch === 'F') {
            this.collectibles.push({ kind: 'fish', x, y, collected: false });
          }
        }
      }
      this.grid.push(row);
    }

    this.px = pSpawn[0];
    this.py = pSpawn[1];
    this.pvx = 0;
    this.pvy = 0;
    this.pFacing = 1;
    this.pOnGround = false;
    this.pFallStartY = this.py;
    this.pSpringBounced = false;
    this.pLastBounceVel = 0;
    this.pDigTimer = 0;
    this.pPushing = false;
    this.pHurt = false;
    this.pAnim = 0;

    this.ex = eSpawn[0];
    this.ey = eSpawn[1];
    this.evx = 0;
    this.evy = 0;
    this.eFalling = false;
    this.eFallStartY = this.ey;
    this.eSpringBounced = false;
    this.eLastBounceVel = 0;
    this.eCracked = false;
    this.eHatched = false;
    this.eRollPhase = 0;
    this.eBounceTimer = 0;

    this.timeLeft = this.levelDef.timeLimit;
    this.levelElapsed = 0;
    this.camY = 0;
    this.shake = 0;
    this.loseReason = '';
    this.jumpQueued = false;
    this.digQueued = false;

    if (enterIntro) {
      this.state = C.STATE_STAGE_INTRO;
      this.stateTimer = 1.25;
    }
  }

  _tileAt(c, r) {
    if (c < 0 || c >= C.COLS) return C.TILE_SOLID;
    if (r < 0) return C.TILE_EMPTY;
    if (r >= this.rows) return C.TILE_SOLID;
    return this.grid[r][c];
  }

  _isSolid(t) {
    return t !== C.TILE_EMPTY;
  }

  _spawnParticles(x, y, color, count = 8, speed = 55) {
    for (let i = 0; i < count; i += 1) {
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(speed * 0.35, speed);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        life: randRange(0.28, 0.58),
        color,
        size: randRange(1.2, 2.6),
      });
    }
  }

  _spawnPopup(text, x, y, color = C.COL_GOLD) {
    this.popups.push({ text, x, y, vy: -24, life: 0.9, color });
  }

  _addScore(pts, x = null, y = null) {
    this.score += pts;
    if (this.score > this.highScore) {
      this.highScore = this.score;
    }
    if (x !== null && y !== null) {
      this._spawnPopup(`+${pts}`, x, y, C.COL_GOLD);
    }
  }

  _triggerLose(reason) {
    if (this.state !== C.STATE_PLAYING) return;
    this.loseReason = reason;
    this.pHurt = true;
    this.shake = 3.5;
    this.state = C.STATE_LOSE_LIFE;
    this.stateTimer = C.LOSE_LIFE_DELAY;
    this.sfx.play('crack');
    if (this.callbacks.onStageResult) {
      this.callbacks.onStageResult({
        outcome: 'fail',
        elapsedSeconds: Number(this.levelElapsed.toFixed(1)),
        timeLimit: Number(this.levelDef.timeLimit) || 120,
        currentDifficulty: this.currentDifficulty,
        stageNumber: Number(this.levelDef.number) || this.stageIdx + 1,
        loseReason: reason,
        isAi: Boolean(this.levelDef.isAi),
      });
    }
    this._emitSnapshot(true);
  }

  _triggerStageClear() {
    if (this.state !== C.STATE_PLAYING) return;
    this.eHatched = true;
    const timeBonus = Math.floor(Math.max(0, this.timeLeft)) * 10;
    this._addScore(500 + timeBonus, this.ex + 8, this.ey - 4);
    this._spawnParticles(this.ex + 8, this.ey + 6, C.COL_GOLD, 18, 72);
    this.state = C.STATE_STAGE_CLEAR;
    this.stateTimer = C.STAGE_CLEAR_DELAY;
    this.sfx.play('clear');
    if (this.callbacks.onStageResult) {
      this.callbacks.onStageResult({
        outcome: 'clear',
        elapsedSeconds: Number(this.levelElapsed.toFixed(1)),
        timeLimit: Number(this.levelDef.timeLimit) || 120,
        currentDifficulty: this.currentDifficulty,
        stageNumber: Number(this.levelDef.number) || this.stageIdx + 1,
        loseReason: null,
        isAi: Boolean(this.levelDef.isAi),
      });
    }
    if (!this.levelDef.isAi && this.callbacks.onStageClear) {
      this.callbacks.onStageClear(this.levelDef.number, this.score);
    }
    this._emitSnapshot(true);
  }

  _getDigCandidate(downOnly = false) {
    const pc = Math.floor((this.px + 8) / C.TILE_SIZE);
    const pr = Math.floor((this.py + 8) / C.TILE_SIZE);
    const targets = downOnly
      ? [[pc, pr + 1]]
      : [
          [pc + this.pFacing, pr + 1],
          [pc + this.pFacing, pr],
          [pc, pr + 1],
        ];
    for (const [tc, tr] of targets) {
      if (tc >= 0 && tc < C.COLS && tr >= 0 && tr < this.rows) {
        const t = this.grid[tr][tc];
        if (t === C.TILE_DIG || t === C.TILE_FRAGILE) {
          return [tc, tr];
        }
      }
    }
    return null;
  }

  digDiagonal(dir) {
    if (this.state !== C.STATE_PLAYING || this.pDigTimer > 0) return false;
    const d = dir < 0 ? -1 : 1;
    this.pFacing = d;
    const pc = Math.floor((this.px + 8) / C.TILE_SIZE);
    const pr = Math.floor((this.py + 8) / C.TILE_SIZE);
    const tc = pc + d;
    const tr = pr + 1;
    if (tc < 0 || tc >= C.COLS || tr < 0 || tr >= this.rows) return false;
    const t = this.grid[tr][tc];
    if (t !== C.TILE_DIG && t !== C.TILE_FRAGILE) return false;
    this.grid[tr][tc] = C.TILE_EMPTY;
    this.fragileTimers.delete(`${tc},${tr}`);
    this.pDigTimer = C.DIG_DURATION;
    this._spawnParticles(
      tc * C.TILE_SIZE + 8,
      tr * C.TILE_SIZE + 8,
      C.COL_ICE_LIGHT,
      9,
      58
    );
    this.sfx.play('dig');
    return true;
  }

  _tryDig(downOnly = false) {
    if (this.pDigTimer > 0) return false;
    const cand = this._getDigCandidate(downOnly);
    if (!cand) return false;
    const [tc, tr] = cand;
    this.grid[tr][tc] = C.TILE_EMPTY;
    this.fragileTimers.delete(`${tc},${tr}`);
    this.pDigTimer = C.DIG_DURATION;
    this._spawnParticles(
      tc * C.TILE_SIZE + 8,
      tr * C.TILE_SIZE + 8,
      C.COL_ICE_LIGHT,
      9,
      58
    );
    this.sfx.play('dig');
    return true;
  }

  _moveRectX(x, y, w, h, dx) {
    let nx = x + dx;
    let hit = false;
    const topR = Math.floor((y + 1) / C.TILE_SIZE);
    const botR = Math.floor((y + h - 1) / C.TILE_SIZE);
    if (dx > 0) {
      const rightC = Math.floor((nx + w - 1) / C.TILE_SIZE);
      for (let r = topR; r <= botR; r += 1) {
        if (this._isSolid(this._tileAt(rightC, r))) {
          nx = rightC * C.TILE_SIZE - w;
          hit = true;
          break;
        }
      }
    } else if (dx < 0) {
      const leftC = Math.floor(nx / C.TILE_SIZE);
      for (let r = topR; r <= botR; r += 1) {
        if (this._isSolid(this._tileAt(leftC, r))) {
          nx = (leftC + 1) * C.TILE_SIZE;
          hit = true;
          break;
        }
      }
    }
    nx = clamp(nx, 0, C.LOGIC_W - w);
    return [nx, hit];
  }

  _moveRectY(x, y, w, h, dy) {
    let ny = y + dy;
    let hitFloor = false;
    let hitCeil = false;
    let floorTile = C.TILE_EMPTY;
    let floorCell = null;
    const leftC = Math.floor((x + 2) / C.TILE_SIZE);
    const rightC = Math.floor((x + w - 3) / C.TILE_SIZE);

    if (dy > 0) {
      const botR = Math.floor((ny + h) / C.TILE_SIZE);
      for (let c = leftC; c <= rightC; c += 1) {
        const t = this._tileAt(c, botR);
        if (this._isSolid(t)) {
          ny = botR * C.TILE_SIZE - h;
          hitFloor = true;
          floorTile = t;
          floorCell = [c, botR];
          break;
        }
      }
    } else if (dy < 0) {
      const topR = Math.floor(ny / C.TILE_SIZE);
      for (let c = leftC; c <= rightC; c += 1) {
        if (this._isSolid(this._tileAt(c, topR))) {
          ny = (topR + 1) * C.TILE_SIZE;
          hitCeil = true;
          break;
        }
      }
    }
    return { y: ny, hitFloor, hitCeil, floorTile, floorCell };
  }

  update(dt) {
    this.globalTime += dt;

    // Snow always drifts
    for (const s of this.snow) {
      s[1] += s[2] * dt;
      s[0] += Math.sin(this.globalTime + s[1] * 0.08) * 6 * dt;
      if (s[1] > C.LOGIC_H) {
        s[1] = C.HUD_H;
        s[0] = randRange(0, C.LOGIC_W);
      }
    }

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 12);
    }

    // Update particles & popups
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      p.vy += 180 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i];
      pop.life -= dt;
      pop.y += pop.vy * dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }

    if (this.state === C.STATE_TITLE || this.state === C.STATE_PAUSED) {
      return;
    }

    if (this.state === C.STATE_STAGE_INTRO) {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = C.STATE_PLAYING;
        this._emitSnapshot(true);
      }
      return;
    }

    if (this.state === C.STATE_LOSE_LIFE) {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.lives -= 1;
        if (this.lives <= 0) {
          this.state = C.STATE_GAME_OVER;
          if (this.callbacks.onGameOver) {
            this.callbacks.onGameOver(this.score, this.levelDef.number);
          }
        } else {
          this._loadLevel(this.stageIdx, true);
        }
        this._emitSnapshot(true);
      }
      return;
    }

    if (this.state === C.STATE_STAGE_CLEAR) {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        if (this.levelDef.isAi) {
          this.state = C.STATE_VICTORY;
        } else if (this.stageIdx + 1 >= LEVELS.length) {
          this.state = C.STATE_VICTORY;
          if (this.callbacks.onVictory) {
            this.callbacks.onVictory(this.score, LEVELS.length);
          }
        } else {
          this._loadLevel(this.stageIdx + 1, true);
        }
        this._emitSnapshot(true);
      }
      return;
    }

    if (this.state !== C.STATE_PLAYING) {
      return;
    }

    // Active play update
    this.levelElapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this._triggerLose('TIME UP!');
      return;
    }

    this._updatePenguin(dt);
    this._updateFragile(dt);
    this._updateEgg(dt);
    this._updateBoulders(dt);
    this._updateEnemies(dt);
    this._updateCollectibles();

    // Smooth camera tracking with dead-zone to avoid micro-jitter
    const focusY = (this.py + this.ey) * 0.5;
    const maxCam = Math.max(0, this.rows * C.TILE_SIZE - C.VIEW_H);
    const targetCam = clamp(focusY - C.VIEW_H * 0.45, 0, maxCam);
    if (Math.abs(targetCam - this.camY) < 0.25) {
      this.camY = targetCam;
    } else {
      this.camY += (targetCam - this.camY) * Math.min(1, dt * 6);
    }
  }

  _separatePenguinFromEgg() {
    const pw = 14;
    const ph = 15;
    const ew = 13;
    const eh = 14;
    if (!rectOverlap(this.px, this.py, pw, ph, this.ex, this.ey, ew, eh)) {
      return;
    }
    const pCenter = this.px + pw * 0.5;
    const eCenter = this.ex + ew * 0.5;
    const targetRight = this.ex + ew;
    const targetLeft = this.ex - pw;

    if (pCenter >= eCenter) {
      // Penguin is on the right side of the egg -> push penguin to the right
      const [rx] = this._moveRectX(this.px, this.py, pw, ph, targetRight - this.px);
      if (Math.abs(rx - targetRight) < 0.5) {
        this.px = rx;
      } else {
        const [lx] = this._moveRectX(this.px, this.py, pw, ph, targetLeft - this.px);
        this.px = lx;
      }
    } else {
      // Penguin is on the left side of the egg -> push penguin to the left
      const [lx] = this._moveRectX(this.px, this.py, pw, ph, targetLeft - this.px);
      if (Math.abs(lx - targetLeft) < 0.5) {
        this.px = lx;
      } else {
        const [rx] = this._moveRectX(this.px, this.py, pw, ph, targetRight - this.px);
        this.px = rx;
      }
    }
  }

  _updatePenguin(dt) {
    if (this.pDigTimer > 0) this.pDigTimer = Math.max(0, this.pDigTimer - dt);

    const moveLeft =
      this.keys.has('ArrowLeft') || this.keys.has('KeyA') || this.virtualInput.left;
    const moveRight =
      this.keys.has('ArrowRight') || this.keys.has('KeyD') || this.virtualInput.right;
    const holdDown =
      this.keys.has('ArrowDown') || this.keys.has('KeyS') || this.virtualInput.down;
    const holdShift =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    let moveDir = 0;
    if (moveLeft) moveDir -= 1;
    if (moveRight) moveDir += 1;
    if (moveDir !== 0) {
      this.pFacing = moveDir;
      this.pAnim += dt * 10;
    }

    if (this.digQueued) {
      this.digQueued = false;
      this._tryDig(holdDown);
    } else if (holdDown && this.pOnGround && moveDir === 0) {
      this._tryDig(true);
    }

    const speed = this.pPushing ? C.PUSH_SPEED : C.PLAYER_SPEED;
    this.pvx = moveDir * speed;
    this.pPushing = false;

    const prevPx = this.px;
    const pCenterBefore = this.px + 7;
    const eCenterBefore = this.ex + 6.5;
    const verticalClose = this.py < this.ey + 14 && this.py + 15 > this.ey;
    const adjacentDist =
      pCenterBefore >= eCenterBefore
        ? this.px - (this.ex + 13)
        : this.ex - (this.px + 14);
    const penguinRightOfEgg = pCenterBefore >= eCenterBefore;
    const isPulling =
      holdShift &&
      moveDir !== 0 &&
      verticalClose &&
      adjacentDist >= -2 &&
      adjacentDist <= 4 &&
      ((penguinRightOfEgg && moveDir > 0) || (!penguinRightOfEgg && moveDir < 0));

    const [nx] = this._moveRectX(this.px, this.py, 14, 15, this.pvx * dt);
    this.px = nx;

    if (isPulling) {
      // Shift + moving away from the egg while adjacent pulls the egg along
      const actualDx = this.px - prevPx;
      if (Math.abs(actualDx) > 0.01) {
        const pullDx = clamp(actualDx, -C.PUSH_SPEED * dt, C.PUSH_SPEED * dt);
        const [nex] = this._moveRectX(this.ex, this.ey, 13, 14, pullDx);
        const eggMoved = nex - this.ex;
        this.ex = nex;
        this.px = prevPx + eggMoved;
        if (Math.abs(eggMoved) > 0.01) {
          this.eRollPhase += Math.abs(eggMoved) * 0.45;
          this.pPushing = true;
        }
      }
    } else if (
      moveDir !== 0 &&
      rectOverlap(this.px, this.py, 14, 15, this.ex, this.ey, 13, 14)
    ) {
      // Existing push: moving into the egg pushes it in moveDir
      const pushDx = moveDir * C.PUSH_SPEED * dt;
      const [nex] = this._moveRectX(this.ex, this.ey, 13, 14, pushDx);
      if (Math.abs(nex - this.ex) > 0.01) {
        this.ex = nex;
        this.eRollPhase += Math.abs(pushDx) * 0.45;
        this.pPushing = true;
      }
    }

    // Never allow penguin and egg to overlap horizontally
    this._separatePenguinFromEgg();

    // Push resting boulder horizontally if clear
    for (const b of this.boulders) {
      if (!b.falling && moveDir !== 0 && rectOverlap(this.px, this.py, 14, 15, b.x, b.y, 14, 14)) {
        const [nbx] = this._moveRectX(b.x, b.y, 14, 14, moveDir * 24 * dt);
        b.x = nbx;
        this.pPushing = true;
      }
    }

    // Jump
    if (this.jumpQueued && this.pOnGround) {
      this.pvy = C.PLAYER_JUMP_VEL;
      this.pOnGround = false;
      this.pSpringBounced = false;
      this.pFallStartY = this.py;
      this.sfx.play('jump');
    }
    this.jumpQueued = false;

    // Gravity (track highest Y during fall so first spring bounce returns to drop height)
    if (!this.pOnGround && this.pvy >= 0 && this.py < this.pFallStartY) {
      this.pFallStartY = this.py;
    }
    this.pvy = Math.min(C.MAX_FALL_SPEED, this.pvy + C.GRAVITY * dt);
    const mv = this._moveRectY(this.px, this.py, 14, 15, this.pvy * dt);
    this.py = mv.y;
    if (mv.hitCeil && this.pvy < 0) this.pvy = 0;

    if (mv.hitFloor) {
      if (mv.floorTile === C.TILE_CUSHION && this.pvy > 40) {
        const dropPx = Math.max(0, this.py - this.pFallStartY);
        let bounceSpeed;
        if (!this.pSpringBounced && dropPx > 4) {
          bounceSpeed = Math.min(340, Math.sqrt(2 * C.GRAVITY * dropPx));
          this.pSpringBounced = true;
          this.pLastBounceVel = bounceSpeed;
        } else {
          bounceSpeed = this.pLastBounceVel * 0.65;
          this.pLastBounceVel = bounceSpeed;
        }
        if (bounceSpeed >= 55) {
          this.pvy = -bounceSpeed;
          this.pOnGround = false;
          this.sfx.play('bounce');
        } else {
          this.pvy = 0;
          this.pOnGround = true;
          this.pSpringBounced = false;
          this.pLastBounceVel = 0;
          this.pFallStartY = this.py;
        }
      } else {
        this.pvy = 0;
        this.pOnGround = true;
        this.pSpringBounced = false;
        this.pLastBounceVel = 0;
        this.pFallStartY = this.py;
        if (mv.floorTile === C.TILE_FRAGILE && mv.floorCell) {
          const key = `${mv.floorCell[0]},${mv.floorCell[1]}`;
          if (!this.fragileTimers.has(key)) {
            this.fragileTimers.set(key, C.CRUMBLE_DELAY);
          }
        }
      }
    } else {
      if (this.pOnGround) {
        this.pFallStartY = this.py;
      }
      this.pOnGround = false;
    }
  }

  _updateFragile(dt) {
    for (const [key, timer] of Array.from(this.fragileTimers.entries())) {
      const next = timer - dt;
      if (next <= 0) {
        const [c, r] = key.split(',').map(Number);
        if (this.grid[r] && this.grid[r][c] === C.TILE_FRAGILE) {
          this.grid[r][c] = C.TILE_EMPTY;
          this._spawnParticles(c * C.TILE_SIZE + 8, r * C.TILE_SIZE + 8, C.COL_FRAG_LIGHT, 8, 45);
        }
        this.fragileTimers.delete(key);
      } else {
        this.fragileTimers.set(key, next);
      }
    }
  }

  _updateEgg(dt) {
    if (this.eBounceTimer > 0) this.eBounceTimer = Math.max(0, this.eBounceTimer - dt);

    this.evy = Math.min(C.EGG_FALL_SPEED, this.evy + C.GRAVITY * dt);
    const mv = this._moveRectY(this.ex, this.ey, 13, 14, this.evy * dt);

    if (!mv.hitFloor) {
      if (!this.eFalling) {
        this.eFalling = true;
        this.eFallStartY = this.ey;
      }
      this.ey = mv.y;
    } else {
      this.ey = mv.y;
      const dropTiles = (this.ey - this.eFallStartY) / C.TILE_SIZE;
      if (this.eFalling) {
        if (mv.floorTile === C.TILE_CUSHION) {
          const dropPx = Math.max(0, this.ey - this.eFallStartY);
          let bounceSpeed;
          if (!this.eSpringBounced && dropPx > 4) {
            bounceSpeed = Math.min(320, Math.sqrt(2 * C.GRAVITY * dropPx));
            this.eSpringBounced = true;
            this.eLastBounceVel = bounceSpeed;
          } else {
            bounceSpeed = this.eLastBounceVel * 0.65;
            this.eLastBounceVel = bounceSpeed;
          }
          if (bounceSpeed >= 50) {
            this.eBounceTimer = 0.28;
            this.evy = -bounceSpeed;
            this.eFalling = false;
            this.eFallStartY = this.ey;
            this._spawnParticles(this.ex + 6, this.ey + 13, C.COL_CUSH_MID, 6, 40);
            this.sfx.play('bounce');
            return;
          }
          this.eSpringBounced = false;
          this.eLastBounceVel = 0;
        }
        if (mv.floorTile !== C.TILE_CUSHION && dropTiles > C.MAX_SAFE_EGG_DROP_TILES) {
          this.eCracked = true;
          this._spawnParticles(this.ex + 6, this.ey + 8, C.COL_EGG_YOLK, 14, 65);
          this._triggerLose('EGG CRACKED!');
          return;
        }
        if (mv.floorTile === C.TILE_FRAGILE && mv.floorCell) {
          const key = `${mv.floorCell[0]},${mv.floorCell[1]}`;
          if (!this.fragileTimers.has(key)) {
            this.fragileTimers.set(key, C.CRUMBLE_DELAY);
          }
        }
      }
      if (mv.floorTile !== C.TILE_CUSHION) {
        this.eSpringBounced = false;
        this.eLastBounceVel = 0;
      }
      this.eFalling = false;
      this.eFallStartY = this.ey;
      this.evy = 0;

      if (mv.floorTile === C.TILE_GOAL) {
        this._triggerStageClear();
      }
    }

    // Ensure egg and penguin never end a frame overlapping
    this._separatePenguinFromEgg();
  }

  _updateBoulders(dt) {
    for (const b of this.boulders) {
      const belowC1 = Math.floor((b.x + 3) / C.TILE_SIZE);
      const belowC2 = Math.floor((b.x + 11) / C.TILE_SIZE);
      const belowR = Math.floor((b.y + 15) / C.TILE_SIZE);
      const supported =
        this._isSolid(this._tileAt(belowC1, belowR)) ||
        this._isSolid(this._tileAt(belowC2, belowR));

      if (!supported) {
        if (!b.falling) {
          if (b.shakeTimer <= 0) {
            b.shakeTimer = 0.22;
          } else {
            b.shakeTimer -= dt;
            if (b.shakeTimer <= 0) {
              b.falling = true;
              b.vy = 20;
            }
          }
        }
      } else {
        b.shakeTimer = 0;
        b.falling = false;
        b.vy = 0;
      }

      if (b.falling) {
        b.vy = Math.min(C.BOULDER_FALL_SPEED, b.vy + C.GRAVITY * dt);
        const mv = this._moveRectY(b.x, b.y, 14, 14, b.vy * dt);
        b.y = mv.y;

        // Squash enemies
        for (const e of this.enemies) {
          if (e.alive && rectOverlap(b.x, b.y, 14, 14, e.x, e.y, 14, 14)) {
            e.alive = false;
            this._addScore(300, e.x + 7, e.y);
            this._spawnParticles(e.x + 7, e.y + 7, C.COL_GOLD, 12, 65);
            this.sfx.play('squash');
          }
        }

        // Crush egg
        if (rectOverlap(b.x, b.y, 14, 14, this.ex, this.ey, 13, 14)) {
          this.eCracked = true;
          this._triggerLose('CRUSHED EGG!');
          return;
        }
        // Crush penguin
        if (rectOverlap(b.x, b.y, 14, 14, this.px, this.py, 14, 15)) {
          this._triggerLose('SQUASHED!');
          return;
        }

        if (mv.hitFloor) {
          b.falling = false;
          b.vy = 0;
          this.shake = Math.max(this.shake, 1.5);
        }
      }
    }
  }

  _updateEnemies(dt) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const nx = e.x + e.vx * dt;
      if (e.kind === 'bear') {
        const frontC = Math.floor((e.vx > 0 ? nx + 13 : nx + 1) / C.TILE_SIZE);
        const row = Math.floor((e.y + 8) / C.TILE_SIZE);
        const wall = this._isSolid(this._tileAt(frontC, row));
        const floorBelow = this._isSolid(this._tileAt(frontC, row + 1));
        if (wall || !floorBelow || nx < 0 || nx > C.LOGIC_W - 14) {
          e.vx = -e.vx;
        } else {
          e.x = nx;
        }
      } else {
        // Flying ice bird
        const frontC = Math.floor((e.vx > 0 ? nx + 13 : nx + 1) / C.TILE_SIZE);
        const row = Math.floor((e.y + 7) / C.TILE_SIZE);
        if (this._isSolid(this._tileAt(frontC, row)) || nx < 0 || nx > C.LOGIC_W - 14) {
          e.vx = -e.vx;
        } else {
          e.x = nx;
        }
        e.y = e.baseY + Math.sin(this.globalTime * 4 + e.x * 0.1) * 3.5;
      }

      if (rectOverlap(e.x + 2, e.y + 2, 10, 10, this.px + 2, this.py + 2, 10, 11)) {
        this._triggerLose(e.kind === 'bear' ? 'BEAR ATTACK!' : 'BIRD STRIKE!');
        return;
      }
      if (rectOverlap(e.x + 2, e.y + 2, 10, 10, this.ex + 2, this.ey + 2, 9, 10)) {
        this.eCracked = true;
        this._triggerLose('EGG ATTACKED!');
        return;
      }
    }
  }

  _updateCollectibles() {
    for (const item of this.collectibles) {
      if (item.collected) continue;
      if (rectOverlap(item.x + 2, item.y + 2, 12, 12, this.px, this.py, 14, 15)) {
        item.collected = true;
        if (item.kind === 'gem') {
          this._addScore(100, item.x + 8, item.y);
          this._spawnParticles(item.x + 8, item.y + 8, C.COL_CYAN, 8, 50);
          this.sfx.play('gem');
        } else {
          this._addScore(200, item.x + 8, item.y);
          this.timeLeft = Math.min(999, this.timeLeft + 10);
          this._spawnPopup('+10S', item.x + 8, item.y - 10, C.COL_CYAN);
          this._spawnParticles(item.x + 8, item.y + 8, C.COL_GOLD, 10, 55);
          this.sfx.play('fish');
        }
      }
    }
  }

  _emitSnapshot(force = false) {
    if (!this.callbacks.onSnapshot && !force) return;
    if (this.callbacks.onSnapshot) {
      this.callbacks.onSnapshot({
        state: this.state,
        stage: this.levelDef.number,
        stageName: this.levelDef.name,
        titleStage: this.titleStageSelect + 1,
        score: this.score,
        highScore: this.highScore,
        lives: this.lives,
        timeLeft: Math.ceil(this.timeLeft),
        loseReason: this.loseReason,
      });
    }
  }

  _bgColors() {
    const themes = [
      ['rgb(12,28,72)', 'rgb(24,62,132)', 'rgb(44,104,184)'],
      ['rgb(24,14,58)', 'rgb(52,32,108)', 'rgb(94,58,156)'],
      ['rgb(10,42,54)', 'rgb(20,76,94)', 'rgb(38,124,138)'],
      ['rgb(48,20,58)', 'rgb(92,42,78)', 'rgb(152,72,88)'],
    ];
    return themes[this.levelDef.bgTheme % themes.length];
  }

  _drawText(text, x, y, color, size = 18, align = 'left', shadow = 'rgba(0,0,0,0.85)') {
    const ctx = this.ctx;
    ctx.font = `900 ${size}px "Courier New", ui-monospace, monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    if (shadow) {
      ctx.fillStyle = shadow;
      ctx.fillText(text, x + 2, y + 2);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  _drawSprite(key, x, y, w, h, flipX = false, fallbackFn = null) {
    const img = this.images[key];
    const ctx = this.ctx;
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.save();
      if (flipX) {
        ctx.translate(x + w, y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0, w, h);
      } else {
        ctx.drawImage(img, x, y, w, h);
      }
      ctx.restore();
    } else if (fallbackFn) {
      fallbackFn(ctx, x, y, w, h);
    }
  }

  _drawTile(t, wx, wy, cracked = false) {
    const ctx = this.ctx;
    const S = C.RENDER_TILE;
    if (t === C.TILE_DIG) {
      this._drawSprite('ice', wx, wy, S, S, false, () => {
        ctx.fillStyle = C.COL_ICE_MID;
        ctx.fillRect(wx, wy, S, S);
        ctx.fillStyle = C.COL_ICE_LIGHT;
        ctx.fillRect(wx, wy, S, 10);
        ctx.strokeStyle = C.COL_ICE_DARK;
        ctx.lineWidth = 3;
        ctx.strokeRect(wx + 2, wy + 2, S - 4, S - 4);
      });
    } else if (t === C.TILE_SOLID) {
      this._drawSprite('stone', wx, wy, S, S, false, () => {
        ctx.fillStyle = C.COL_ROCK_MID;
        ctx.fillRect(wx, wy, S, S);
        ctx.strokeStyle = C.COL_ROCK_EDGE;
        ctx.lineWidth = 3;
        ctx.strokeRect(wx + 2, wy + 2, S - 4, S - 4);
      });
    } else if (t === C.TILE_FRAGILE) {
      ctx.fillStyle = cracked ? C.COL_FRAG_MID : C.COL_FRAG_LIGHT;
      ctx.fillRect(wx + 2, wy + 2, S - 4, S - 4);
      ctx.strokeStyle = C.COL_FRAG_CRACK;
      ctx.lineWidth = 3;
      ctx.strokeRect(wx + 2, wy + 2, S - 4, S - 4);
      if (cracked) {
        ctx.beginPath();
        ctx.moveTo(wx + 12, wy + 4);
        ctx.lineTo(wx + 34, wy + 30);
        ctx.lineTo(wx + 22, wy + 58);
        ctx.moveTo(wx + 34, wy + 30);
        ctx.lineTo(wx + 56, wy + 48);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.moveTo(wx + 10, wy + 16);
        ctx.lineTo(wx + 32, wy + 10);
        ctx.stroke();
      }
    } else if (t === C.TILE_CUSHION) {
      this._drawSprite('spring', wx, wy, S, S, false, () => {
        ctx.fillStyle = C.COL_CUSH_DARK;
        ctx.fillRect(wx + 4, wy + 28, S - 8, S - 28);
        ctx.fillStyle = C.COL_CUSH_MID;
        ctx.fillRect(wx + 2, wy + 10, S - 4, 24);
        ctx.fillStyle = C.COL_CUSH_TOP;
        ctx.fillRect(wx + 6, wy + 4, S - 12, 10);
      });
    } else if (t === C.TILE_GOAL) {
      ctx.fillStyle = C.COL_GOLD;
      ctx.fillRect(wx, wy, S, 14);
      ctx.fillStyle = '#9c6212';
      ctx.fillRect(wx, wy + 14, S, S - 14);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(wx + 6, wy + 4, S - 12, 4);
    }
  }

  _drawBanner(title, subtitle, color) {
    const ctx = this.ctx;
    const S = C.HD_SCALE;
    const bx = 14 * S;
    const by = 52 * S;
    const bw = (C.LOGIC_W - 28) * S;
    const bh = 38 * S;
    ctx.fillStyle = 'rgba(12,20,48,0.92)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.stroke();
    this._drawText(title, C.NATIVE_W / 2, 60 * S, color, 28, 'center');
    this._drawText(subtitle, C.NATIVE_W / 2, 75 * S, C.COL_PURE_WHITE, 18, 'center');
  }

  _renderTitle() {
    const ctx = this.ctx;
    const S = C.HD_SCALE;

    const sky = ctx.createLinearGradient(0, 0, 0, 114 * S);
    sky.addColorStop(0, '#0a163e');
    sky.addColorStop(0.65, '#183e88');
    sky.addColorStop(1, '#3880d0');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, C.NATIVE_W, C.NATIVE_H);

    // Glacier peaks
    const peak = (pts, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * S, y * S) : ctx.lineTo(x * S, y * S)));
      ctx.closePath();
      ctx.fill();
    };
    peak([[0, 108], [28, 64], [56, 108]], '#3476c6');
    peak([[28, 64], [38, 78], [28, 82], [18, 78]], '#74c0f2');
    peak([[42, 108], [82, 50], [124, 108]], '#4a98e0');
    peak([[82, 50], [96, 70], [82, 75], [68, 70]], '#b0e4ff');
    peak([[106, 108], [138, 66], [160, 108]], '#3a7ece');
    peak([[138, 66], [148, 80], [138, 83], [128, 80]], '#84caf6');

    for (let c = 0; c < C.COLS; c += 1) {
      this._drawTile(C.TILE_DIG, c * C.RENDER_TILE, 112 * S);
      this._drawTile(C.TILE_SOLID, c * C.RENDER_TILE, 128 * S);
    }

    // Snow
    ctx.fillStyle = C.COL_PURE_WHITE;
    for (const s of this.snow) {
      ctx.beginPath();
      ctx.arc(s[0] * S, s[1] * S, Math.max(2, s[3] * 1.8), 0, Math.PI * 2);
      ctx.fill();
    }

    // Penguin pushing golden egg across the ledge
    const px = ((this.globalTime * 22) % (C.LOGIC_W + 48)) - 24;
    const bob = Math.sin(this.globalTime * 8) * 3;
    this._drawSprite('penguin', px * S, 96 * S + bob, 64, 64, false);
    this._drawSprite('egg', (px + 15) * S, 96 * S, 58, 60, false);

    // Logo box
    ctx.fillStyle = 'rgba(16,32,72,0.92)';
    ctx.beginPath();
    ctx.roundRect(10 * S, 12 * S, 140 * S, 40 * S, 14);
    ctx.fill();
    ctx.strokeStyle = C.COL_ICE_LIGHT;
    ctx.lineWidth = 4;
    ctx.stroke();
    this._drawText('PENGUIN', C.NATIVE_W / 2, 16 * S, C.COL_CYAN, 42, 'center');
    this._drawText('LAND HD', C.NATIVE_W / 2, 33 * S, C.COL_GOLD, 38, 'center');

    const lv = LEVELS[this.titleStageSelect];
    this._drawText(
      `< STAGE ${lv.number}: ${lv.name} >`,
      C.NATIVE_W / 2,
      62 * S,
      C.COL_PURE_WHITE,
      20,
      'center'
    );

    if (Math.floor(this.globalTime * 2.5) % 2 === 0) {
      this._drawText('PRESS ENTER TO START', C.NATIVE_W / 2, 78 * S, C.COL_GOLD, 22, 'center');
    }

    ctx.fillStyle = C.COL_HUD_BG;
    ctx.fillRect(0, 119 * S, C.NATIVE_W, 25 * S);
    ctx.strokeStyle = C.COL_HUD_BORDER;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 119 * S);
    ctx.lineTo(C.NATIVE_W, 119 * S);
    ctx.stroke();
    this._drawText('ARROWS:MOVE   SPACE:JUMP', C.NATIVE_W / 2, 123 * S, C.COL_ICE_WHITE, 16, 'center');
    this._drawText('X / C : DIG   DOWN : DIG DOWN   R : RETRY', C.NATIVE_W / 2, 133 * S, C.COL_CYAN, 15, 'center');
  }

  render() {
    const ctx = this.ctx;
    const S = C.HD_SCALE;
    ctx.setTransform(this.dprScale, 0, 0, this.dprScale, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (this.state === C.STATE_TITLE) {
      this._renderTitle();
      return;
    }

    const [topC, midC, accC] = this._bgColors();
    const sx = this.shake > 0.2 ? Math.round(randRange(-this.shake, this.shake) * S) : 0;
    const sy = this.shake > 0.2 ? Math.round(randRange(-this.shake, this.shake) * S) : 0;
    const oy = Math.round((C.HUD_H - this.camY) * S) + sy;

    const grad = ctx.createLinearGradient(0, C.RENDER_HUD_H, 0, C.NATIVE_H);
    grad.addColorStop(0, topC);
    grad.addColorStop(0.5, midC);
    grad.addColorStop(1, accC);
    ctx.fillStyle = grad;
    ctx.fillRect(0, C.RENDER_HUD_H, C.NATIVE_W, C.NATIVE_H - C.RENDER_HUD_H);

    // Parallax ice pillars
    for (let i = 0; i < 6; i += 1) {
      const px = (i * 32 - 8) * S;
      const h = (34 + (i % 3) * 16) * S;
      const py = (C.HUD_H + 92) * S - h - this.camY * 0.25 * S;
      ctx.fillStyle = 'rgba(180,220,255,0.10)';
      ctx.fillRect(px, py, 14 * S, 160 * S);
      ctx.fillStyle = 'rgba(220,245,255,0.16)';
      ctx.fillRect(px, py, 2 * S, 160 * S);
    }

    // Drifting snow
    ctx.fillStyle = 'rgba(232,248,255,0.75)';
    for (const s of this.snow) {
      const iy = s[1] * S;
      if (iy >= C.RENDER_HUD_H) {
        ctx.beginPath();
        ctx.arc(s[0] * S, iy, Math.max(2, s[3] * 1.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Tiles
    for (let r = 0; r < this.rows; r += 1) {
      const wy = oy + r * C.RENDER_TILE;
      if (wy > C.NATIVE_H || wy + C.RENDER_TILE < C.RENDER_HUD_H) continue;
      for (let c = 0; c < C.COLS; c += 1) {
        const t = this.grid[r][c];
        if (t === C.TILE_EMPTY) continue;
        const wx = sx + c * C.RENDER_TILE;
        this._drawTile(t, wx, wy, this.fragileTimers.has(`${c},${r}`));
      }
    }

    // Igloo decoration above goal
    const goalTopY = oy + (this.rows - 1) * C.RENDER_TILE;
    if (this.images.igloo) {
      const iw = 128;
      const ih = 88;
      const ix = (C.NATIVE_W - iw) / 2 + sx;
      const iy = goalTopY - ih + 10;
      if (iy < C.NATIVE_H && iy + ih > C.RENDER_HUD_H) {
        ctx.globalAlpha = 0.9;
        ctx.drawImage(this.images.igloo, ix, iy, iw, ih);
        ctx.globalAlpha = 1;
      }
    }

    const goalYLogic = C.HUD_H - this.camY + (this.rows - 1) * C.TILE_SIZE - 10;
    if (goalYLogic > C.HUD_H - 12 && goalYLogic < C.LOGIC_H && Math.floor(this.globalTime * 3) % 2 === 0) {
      this._drawText('GOAL', C.NATIVE_W / 2 + sx, goalYLogic * S, C.COL_GOLD, 20, 'center');
    }

    // Dig reticle
    if (this.state === C.STATE_PLAYING && this.pDigTimer <= 0) {
      const cand = this._getDigCandidate(false);
      if (cand) {
        const [tc, tr] = cand;
        const rx = sx + tc * C.RENDER_TILE;
        const ry = oy + tr * C.RENDER_TILE;
        ctx.strokeStyle = Math.floor(this.globalTime * 8) % 2 === 0 ? C.COL_GOLD : C.COL_ICE_WHITE;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(rx + 3, ry + 3, C.RENDER_TILE - 6, C.RENDER_TILE - 6, 6);
        ctx.stroke();
      }
    }

    // Collectibles
    for (const item of this.collectibles) {
      if (item.collected) continue;
      const iy = oy + (item.y + Math.sin(this.globalTime * 4 + item.x) * 1.6) * S;
      const ix = sx + item.x * S;
      if (item.kind === 'gem') {
        this._drawSprite('star', ix + 6, iy + 6, 52, 52, false, () => {
          ctx.fillStyle = C.COL_CYAN;
          ctx.beginPath();
          ctx.arc(ix + 32, iy + 32, 16, 0, Math.PI * 2);
          ctx.fill();
        });
      } else {
        this._drawSprite('fish', ix + 2, iy + 4, 58, 54, false, () => {
          ctx.fillStyle = '#56ccf2';
          ctx.fillRect(ix + 10, iy + 18, 42, 24);
        });
      }
    }

    // Boulders
    for (const b of this.boulders) {
      const bsx = b.shakeTimer > 0 ? Math.round(randRange(-1.5, 1.5) * S) : 0;
      const bx = sx + Math.round(b.x * S) + bsx;
      const by = oy + Math.round(b.y * S);
      this._drawSprite('stone', bx + 2, by + 2, 58, 58, false);
      ctx.strokeStyle = '#d8c8b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx + 4, by + 4, 54, 54, 18);
      ctx.stroke();
    }

    // Enemies
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const ex = sx + e.x * S;
      const ey = oy + e.y * S;
      const bob = Math.sin(this.globalTime * 8) * 2;
      if (e.kind === 'bear') {
        this._drawSprite('bear', ex, ey + bob, 60, 60, e.vx < 0);
      } else {
        this._drawSprite('bird', ex, ey + bob, 60, 56, e.vx < 0);
      }
    }

    // Egg / hatched chick
    const eggX = sx + Math.round(this.ex * S);
    const eggY = oy + Math.round(this.ey * S);
    if (this.eHatched) {
      const hop = Math.abs(Math.sin(this.globalTime * 9)) * 18;
      this._drawSprite('pengko', eggX, eggY - hop, 58, 58, false);
    } else if (this.eCracked) {
      ctx.save();
      ctx.translate(eggX + 30, eggY + 30);
      ctx.rotate(0.28);
      this._drawSprite('egg', -26, -26, 52, 52, false);
      ctx.strokeStyle = C.COL_RED;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-14, -12);
      ctx.lineTo(2, 2);
      ctx.lineTo(-4, 16);
      ctx.moveTo(2, 2);
      ctx.lineTo(16, 10);
      ctx.stroke();
      ctx.restore();
    } else {
      const bounce = this.eBounceTimer > 0 ? Math.sin(this.eBounceTimer * 20) * 6 : 0;
      this._drawSprite('egg', eggX + 2, eggY - bounce, 54, 58, false, () => {
        ctx.fillStyle = C.COL_EGG_SHELL;
        ctx.beginPath();
        ctx.ellipse(eggX + 28, eggY + 29, 20, 25, 0, 0, Math.PI * 2);
        ctx.fill();
      });
      if (this.eFalling && (this.ey - this.eFallStartY) / C.TILE_SIZE >= 1.8) {
        this._drawText('!', eggX + 26, eggY - 26, C.COL_RED, 28, 'center');
      }
    }

    // Penguin
    const pengX = sx + Math.round(this.px * S);
    const pengY = oy + Math.round(this.py * S);
    const walkBob =
      this.pOnGround && Math.abs(this.pvx) > 1
        ? Math.round(Math.abs(Math.sin(this.pAnim * 1.4)) * -4)
        : 0;
    this._drawSprite('penguin', pengX, pengY + walkBob, 60, 62, this.pFacing < 0);

    // Particles
    for (const p of this.particles) {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(sx + p.x * S, oy + p.y * S, Math.max(2, p.size * 2), 0, Math.PI * 2);
      ctx.fill();
    }

    // Popups
    for (const pop of this.popups) {
      this._drawText(pop.text, sx + pop.x * S, oy + pop.y * S, pop.color, 18, 'center');
    }

    // HUD
    ctx.fillStyle = C.COL_HUD_BG;
    ctx.fillRect(0, 0, C.NATIVE_W, C.RENDER_HUD_H);
    ctx.strokeStyle = C.COL_HUD_BORDER;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, C.RENDER_HUD_H - 1);
    ctx.lineTo(C.NATIVE_W, C.RENDER_HUD_H - 1);
    ctx.stroke();

    this._drawText(`STG ${this.levelDef.number}`, 14, 10, C.COL_CYAN, 20, 'left');
    this._drawText(`SCORE ${String(this.score).padStart(5, '0')}`, 132, 10, C.COL_PURE_WHITE, 20, 'left');
    const tInt = Math.max(0, Math.floor(this.timeLeft));
    const tCol = tInt <= 20 && Math.floor(this.globalTime * 4) % 2 === 0 ? C.COL_RED : C.COL_GOLD;
    this._drawText(`TIME ${String(tInt).padStart(3, '0')}`, 332, 10, tCol, 20, 'left');
    for (let i = 0; i < Math.min(3, this.lives); i += 1) {
      this._drawSprite('penguin', 524 + i * 36, 8, 28, 28, false);
    }
    this._drawText('X / C : DIG   DOWN : DIG DOWN   R : RETRY', 14, 40, C.COL_ICE_LIGHT, 13, 'left', null);

    // State banners
    if (this.state === C.STATE_STAGE_INTRO) {
      this._drawBanner(`STAGE ${this.levelDef.number}`, this.levelDef.name, C.COL_CYAN);
    } else if (this.state === C.STATE_PAUSED) {
      this._drawBanner('PAUSED', 'PRESS P TO RESUME', C.COL_GOLD);
    } else if (this.state === C.STATE_LOSE_LIFE) {
      this._drawBanner(this.loseReason, 'TRY AGAIN', C.COL_RED);
    } else if (this.state === C.STATE_STAGE_CLEAR) {
      this._drawBanner('STAGE CLEAR!', 'HATCHED!', C.COL_GOLD);
    } else if (this.state === C.STATE_GAME_OVER) {
      this._drawBanner('GAME OVER', `SCORE ${String(this.score).padStart(5, '0')}`, C.COL_RED);
      if (Math.floor(this.globalTime * 3) % 2 === 0) {
        this._drawText('PRESS ENTER', C.NATIVE_W / 2, 114 * S, C.COL_PURE_WHITE, 22, 'center');
      }
    } else if (this.state === C.STATE_VICTORY) {
      this._drawBanner('YOU WIN!', `SCORE ${String(this.score).padStart(5, '0')}`, C.COL_GOLD);
      this._drawText('ALL STAGES CLEAR', C.NATIVE_W / 2, 101 * S, C.COL_CYAN, 20, 'center');
      if (Math.floor(this.globalTime * 3) % 2 === 0) {
        this._drawText('PRESS ENTER', C.NATIVE_W / 2, 116 * S, C.COL_PURE_WHITE, 22, 'center');
      }
    }
  }
}
