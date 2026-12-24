// Lightweight Node unit tests for PenguinLandEngine physics & levels
// Run: node --experimental-vm-modules src/ai_apps/PenguinLandApp/engine.test.mjs
//   (or simply: node src/ai_apps/PenguinLandApp/engine.test.mjs)
import assert from 'node:assert/strict';
import * as C from './constants.js';
import { LEVELS } from './levels.js';

// Minimal stubs so engine.js can be imported outside a browser
globalThis.window = {
  devicePixelRatio: 1,
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: () => {},
  AudioContext: undefined,
  webkitAudioContext: undefined,
};
globalThis.Image = class {
  set src(_) {}
  get complete() {
    return false;
  }
  get naturalWidth() {
    return 0;
  }
};

const { PenguinLandEngine } = await import('./engine.js');

function createMockCanvas() {
  const ctx = {
    setTransform() {},
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    arc() {},
    ellipse() {},
    roundRect() {},
    fillText() {},
    drawImage() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  return {
    width: 640,
    height: 576,
    getContext: () => ctx,
  };
}

function makeEngine(rows, overrides = {}) {
  const engine = new PenguinLandEngine(createMockCanvas());
  engine.loadCustomLevel({
    number: 'T-1',
    name: 'TEST',
    timeLimit: 120,
    bgTheme: 0,
    rows,
    ...overrides,
  });
  engine.state = C.STATE_PLAYING;
  return engine;
}

// 1) Spring first bounce returns to drop height and decays on second bounce (penguin)
{
  const e = makeEngine([
    '..........',
    '..P..E....',
    'X........X',
    'X........X',
    'X.=====..X',
    'XXOOOOOOXX',
  ]);
  const startY = e.py;
  let bounced = false;
  let firstBounceVy = 0;
  for (let i = 0; i < 120; i += 1) {
    e.update(1 / 60);
    if (!bounced && e.pSpringBounced) {
      bounced = true;
      firstBounceVy = Math.abs(e.pLastBounceVel);
      break;
    }
  }
  assert.ok(bounced, 'Penguin should bounce on spring');
  const expectedMin = Math.sqrt(2 * C.GRAVITY * (4 * C.TILE_SIZE - 15 - startY)) * 0.9;
  assert.ok(firstBounceVy >= expectedMin, `Expected strong first bounce, got ${firstBounceVy}`);
  const storedBeforeSecond = e.pLastBounceVel;
  // Wait for second contact with spring
  for (let i = 0; i < 180; i += 1) {
    e.update(1 / 60);
    if (e.pLastBounceVel < storedBeforeSecond * 0.9) break;
  }
  assert.ok(
    e.pLastBounceVel < storedBeforeSecond,
    `Second bounce should decay (${e.pLastBounceVel} < ${storedBeforeSecond})`
  );
  console.log('PASS 1: penguin spring first bounce & decay');
}

// 2) Egg spring bounce saves egg from >2 tile drop and bounces back up
{
  const e = makeEngine([
    '..........',
    '..P..E....',
    'X........X',
    'X........X',
    'X........X',
    'X...===..X',
    'XXOOOOOOXX',
  ]);
  let bounced = false;
  for (let i = 0; i < 180; i += 1) {
    e.update(1 / 60);
    if (e.eSpringBounced) {
      bounced = true;
      break;
    }
  }
  assert.ok(bounced, 'Egg should bounce safely on spring');
  assert.equal(e.eCracked, false, 'Egg must not crack on spring');
  assert.ok(e.eLastBounceVel > 80, `Egg first bounce should reflect drop height, got ${e.eLastBounceVel}`);
  console.log('PASS 2: egg spring safe bounce & elastic velocity');
}

// 3) Penguin and egg never overlap (pushed left/right based on center)
{
  const e = makeEngine([
    '..........',
    '..P..E....',
    'X########X',
    'XXOOOOOOXX',
  ]);
  // Overlap from the right side -> penguin moves right
  e.ex = 64;
  e.ey = 18;
  e.px = 70;
  e.py = 17;
  e._separatePenguinFromEgg();
  assert.equal(e.px, e.ex + 13, 'Penguin right of egg must separate to right edge');

  // Overlap from the left side -> penguin moves left
  e.px = 58;
  e.py = 17;
  e._separatePenguinFromEgg();
  assert.equal(e.px, e.ex - 14, 'Penguin left of egg must separate to left edge');
  console.log('PASS 3: penguin/egg non-overlap separation');
}

// 4) Shift + moving away pulls the egg on both sides; normal push still works
{
  const e = makeEngine([
    '..........',
    '..P..E....',
    'X########X',
    'XXOOOOOOXX',
  ]);
  // Place penguin flush on RIGHT side of egg, hold Shift + Right -> egg pulled right
  e.ex = 64;
  e.ey = 18;
  e.px = e.ex + 13;
  e.py = 17;
  e.pOnGround = true;
  const eggStartRight = e.ex;
  e.keys.add('ShiftLeft');
  e.keys.add('ArrowRight');
  for (let i = 0; i < 15; i += 1) e.update(1 / 60);
  assert.ok(e.ex > eggStartRight + 4, `Egg should be pulled right (${e.ex} > ${eggStartRight})`);

  // Place penguin flush on LEFT side of egg, hold Shift + Left -> egg pulled left
  e.keys.clear();
  e.ex = 80;
  e.ey = 18;
  e.px = e.ex - 14;
  e.py = 17;
  const eggStartLeft = e.ex;
  e.keys.add('ShiftRight');
  e.keys.add('ArrowLeft');
  for (let i = 0; i < 15; i += 1) e.update(1 / 60);
  assert.ok(e.ex < eggStartLeft - 4, `Egg should be pulled left (${e.ex} < ${eggStartLeft})`);

  // Without Shift, pushing from left to right still pushes the egg
  e.keys.clear();
  e.ex = 64;
  e.ey = 18;
  e.px = e.ex - 14;
  e.py = 17;
  const eggStartPush = e.ex;
  e.keys.add('ArrowRight');
  for (let i = 0; i < 15; i += 1) e.update(1 / 60);
  assert.ok(e.ex > eggStartPush + 4, `Egg should still be pushed right without Shift`);
  console.log('PASS 4: Shift pull (left & right) + normal push');
}

// 5) digDiagonal(-1) and digDiagonal(1) break bottom-left / bottom-right ice only
{
  const e = makeEngine([
    '..........',
    '...P.E....',
    'X####X###X',
    'XXOOOOOOXX',
  ]);
  e.px = 3 * C.TILE_SIZE; // col 3
  e.py = 1 * C.TILE_SIZE; // row 1
  // Break bottom-left (col 2, row 2)
  assert.equal(e.digDiagonal(-1), true);
  assert.equal(e.grid[2][2], C.TILE_EMPTY);
  // Cooldown reset & break bottom-right (col 4, row 2)
  e.pDigTimer = 0;
  assert.equal(e.digDiagonal(1), true);
  assert.equal(e.grid[2][4], C.TILE_EMPTY);
  // Cannot break solid rock wall (col 5, row 2 is 'X')
  e.px = 4 * C.TILE_SIZE;
  e.pDigTimer = 0;
  assert.equal(e.digDiagonal(1), false);
  assert.equal(e.grid[2][5], C.TILE_SOLID);
  console.log('PASS 5: digDiagonal bottom-left / bottom-right & solid wall guard');
}

// 6) All 8 redesigned stages satisfy strict layout & no-spawn-hazard rules
{
  assert.equal(LEVELS.length, 8);
  for (const lv of LEVELS) {
    assert.ok(lv.rows.every((r) => r.length === 10), `STG ${lv.number} rows must be 10 wide`);
    assert.equal(/[BUV]/.test(lv.rows[1]), false, `STG ${lv.number} row 1 must have no hazards`);
    const flat = lv.rows.join('');
    assert.equal((flat.match(/P/g) || []).length, 1, `STG ${lv.number} must have 1 P`);
    assert.equal((flat.match(/E/g) || []).length, 1, `STG ${lv.number} must have 1 E`);
    assert.equal(lv.rows[lv.rows.length - 1], 'XXOOOOOOXX', `STG ${lv.number} goal row`);
  }
  console.log('PASS 6: all 8 redesigned stages valid');
}

console.log('ALL 6 PENGUIN LAND ENGINE UNIT TESTS PASSED');
