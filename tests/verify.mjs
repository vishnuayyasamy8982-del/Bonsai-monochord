import assert from 'node:assert/strict';
import {
  gcd,
  simplifyRatio,
  reflectDirection,
  traceHarmonicPath,
} from '../js/physics.js';
import { LEVELS } from '../js/levels.js';
import { BumperWall, BranchKnot, TargetBell } from '../js/obstacles.js';
import { PlayerState } from '../js/player.js';
import { Monochord } from '../js/monochord.js';
import { Bridge } from '../js/bridge.js';

function testMathAndReflection() {
  assert.equal(gcd(4, 8), 4);
  assert.equal(gcd(6, 8), 2);
  assert.deepEqual(simplifyRatio(4, 8), { a: 1, b: 2, text: '1 : 2' });
  assert.deepEqual(simplifyRatio(6, 9), { a: 2, b: 3, text: '2 : 3' });

  // '/' reflections
  assert.deepEqual(reflectDirection(0, -1, '/'), { dx: 1, dy: 0 });
  assert.deepEqual(reflectDirection(1, 0, '/'), { dx: 0, dy: -1 });
  assert.deepEqual(reflectDirection(0, 1, '/'), { dx: -1, dy: 0 });
  assert.deepEqual(reflectDirection(-1, 0, '/'), { dx: 0, dy: 1 });

  // '\' reflections
  assert.deepEqual(reflectDirection(0, -1, '\\'), { dx: -1, dy: 0 });
  assert.deepEqual(reflectDirection(-1, 0, '\\'), { dx: 0, dy: -1 });
  assert.deepEqual(reflectDirection(0, 1, '\\'), { dx: 1, dy: 0 });
  assert.deepEqual(reflectDirection(1, 0, '\\'), { dx: 0, dy: 1 });
}

function instantiateLevel(cfg) {
  return {
    bumpers: cfg.bumpers.map((b) => new BumperWall(b)),
    knots: cfg.knots.map((k) => new BranchKnot(k)),
    bells: cfg.bells.map((b) => new TargetBell(b)),
  };
}

function testLevel1Solvability() {
  const cfg = LEVELS[0];
  const { bumpers, knots, bells } = instantiateLevel(cfg);

  // Start position (col 4) must hit bark knot at (4,5)
  const startTrace = traceHarmonicPath({
    startCol: 4,
    startRow: 8,
    dirX: 0,
    dirY: -1,
    bumpers,
    knots,
    bells,
  });
  assert.equal(startTrace.outcome.type, 'KNOT');

  // Direct below bell (col 10) must be blocked by bark knot at (10,6)
  const directTrace = traceHarmonicPath({
    startCol: 10,
    startRow: 8,
    dirX: 0,
    dirY: -1,
    bumpers,
    knots,
    bells,
  });
  assert.equal(directTrace.outcome.type, 'KNOT');

  // Solution (col 6) -> rebounds off (6,4) '/' -> hits bell1 at (10,4)
  const solTrace = traceHarmonicPath({
    startCol: 6,
    startRow: 8,
    dirX: 0,
    dirY: -1,
    bumpers,
    knots,
    bells,
  });
  assert.equal(solTrace.outcome.type, 'BELL');
  assert.equal(solTrace.outcome.bell.id, 'bell1');
  const d1 = Math.abs(6 - cfg.monochords[0].anchorCol);
  assert.equal(d1, 4);
  assert.equal(solTrace.d2, 8);
  assert.deepEqual(simplifyRatio(d1, solTrace.d2), { a: 1, b: 2, text: '1 : 2' });
}

function testLevel2SolvabilityAndGrowth() {
  const cfg = LEVELS[1];
  const { bumpers, knots, bells } = instantiateLevel(cfg);

  // West lane solution: col 5
  const traceWest = traceHarmonicPath({
    startCol: 5,
    startRow: 9,
    dirX: 0,
    dirY: -1,
    bumpers,
    knots,
    bells,
  });
  assert.equal(traceWest.outcome.type, 'BELL');
  assert.equal(traceWest.outcome.bell.id, 'bell1');
  const d1West = Math.abs(5 - cfg.monochords[0].anchorCol);
  assert.equal(d1West, 4);
  assert.equal(traceWest.d2, 6);
  assert.deepEqual(simplifyRatio(d1West, traceWest.d2), { a: 2, b: 3, text: '2 : 3' });

  // East lane col 12 BEFORE rotating bumper (12,6) -> hits bark knot at (14,6)
  const traceEastBefore = traceHarmonicPath({
    startCol: 12,
    startRow: 9,
    dirX: 0,
    dirY: -1,
    bumpers,
    knots,
    bells,
  });
  assert.equal(traceEastBefore.outcome.type, 'KNOT');
  assert.equal(traceEastBefore.outcome.knot.col, 14);

  // Rotate adjustable bumper at (12,6)
  const adjBumper = bumpers.find((b) => b.adjustable);
  assert.ok(adjBumper);
  assert.equal(adjBumper.toggle(), true);
  assert.equal(adjBumper.slash, '\\');

  // East lane col 12 AFTER rotating -> hits bell2 at (10,3) with 3:4
  const traceEastAfter = traceHarmonicPath({
    startCol: 12,
    startRow: 9,
    dirX: 0,
    dirY: -1,
    bumpers,
    knots,
    bells,
  });
  assert.equal(traceEastAfter.outcome.type, 'BELL');
  assert.equal(traceEastAfter.outcome.bell.id, 'bell2');
  const d1East = Math.abs(12 - cfg.monochords[1].anchorCol);
  assert.equal(d1East, 6);
  assert.equal(traceEastAfter.d2, 8);
  assert.deepEqual(simplifyRatio(d1East, traceEastAfter.d2), { a: 3, b: 4, text: '3 : 4' });

  // Test move-driven overgrowth on sprout at (6,7)
  const sprout = knots.find((k) => k.col === 6 && k.row === 7);
  assert.equal(sprout.isBlocking(), false);
  for (let i = 0; i < 7; i++) sprout.onPlayerMove();
  assert.equal(sprout.isBlocking(), true);

  // Overgrown sprout blocks West lane until pruned
  const blockedWest = traceHarmonicPath({
    startCol: 5,
    startRow: 9,
    dirX: 0,
    dirY: -1,
    bumpers,
    knots,
    bells,
  });
  assert.equal(blockedWest.outcome.type, 'KNOT');
  assert.equal(sprout.prune(), true);
  assert.equal(sprout.isBlocking(), false);

  const unblockedWest = traceHarmonicPath({
    startCol: 5,
    startRow: 9,
    dirX: 0,
    dirY: -1,
    bumpers,
    knots,
    bells,
  });
  assert.equal(unblockedWest.outcome.type, 'BELL');
}

function testResourceManagement() {
  const player = new PlayerState();
  player.resetForLevel(LEVELS[1]);
  assert.equal(player.movesLeft, 22);
  assert.equal(player.shearsLeft, 2);
  assert.equal(player.integrity, 3);

  assert.equal(player.spendMoves(3), true);
  assert.equal(player.movesLeft, 19);
  assert.equal(player.movesUsed, 3);
  assert.equal(player.spendMoves(99), false);

  assert.equal(player.spendShear(), true);
  assert.equal(player.shearsLeft, 1);
  assert.equal(player.score, 50);

  assert.equal(player.damageIntegrity(), 2);
  assert.equal(player.damageIntegrity(), 1);
  assert.equal(player.damageIntegrity(), 0);
}

function testEngineConsistency() {
  // Verify Bridge exponential smoothing converges identically at 60Hz vs 120Hz
  const b60 = new Bridge({ id: 'b60', monochordId: 'm1', startCol: 2, row: 8, minCol: 2, maxCol: 10 });
  const b120 = new Bridge({ id: 'b120', monochordId: 'm1', startCol: 2, row: 8, minCol: 2, maxCol: 10 });
  b60.col = 8;
  b120.col = 8;

  for (let i = 0; i < 15; i++) b60.update(1 / 60);
  for (let i = 0; i < 30; i++) b120.update(1 / 120);
  assert.ok(Math.abs(b60.renderCol - b120.renderCol) < 1e-6);

  // Verify Monochord pulse steps deterministically & triggers bounce callbacks in order
  const cfg = LEVELS[0];
  const mono = new Monochord(cfg.monochords[0]);
  const bumpers = cfg.bumpers.map((b) => new BumperWall(b));
  const knots = cfg.knots.map((k) => new BranchKnot(k));
  const bells = cfg.bells.map((b) => new TargetBell(b));
  const trace = traceHarmonicPath({
    startCol: 6,
    startRow: 8,
    dirX: 0,
    dirY: -1,
    bumpers,
    knots,
    bells,
  });

  let bounces = 0;
  let completed = false;
  mono.triggerPluck(trace, 4, () => {
    completed = true;
  });
  for (let i = 0; i < 60; i++) {
    mono.update(1 / 60, {
      onBounce: () => {
        bounces += 1;
      },
    });
  }
  assert.equal(bounces, 1);
  assert.equal(completed, true);
  assert.equal(mono.activePulse, null);
}

testMathAndReflection();
testLevel1Solvability();
testLevel2SolvabilityAndGrowth();
testResourceManagement();
testEngineConsistency();
console.log('ALL BONSAI MONOCHORD VERIFICATION TESTS PASSED!');
