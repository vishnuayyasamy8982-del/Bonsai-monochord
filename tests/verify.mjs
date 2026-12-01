import assert from 'node:assert/strict';
import {
  gcd,
  simplifyRatio,
  reflectDirection,
  traceHarmonicPath,
  computeWaveFrequency,
  computeStandingWaveY,
  interpolatePathPoint,
  buildCollisionLookup,
  isPointInsidePlayfield,
  getBumperAngleRad,
  reflectAcrossAngle,
  intersectSegmentWithBumper,
  divideStringSegments,
  computeBridgeDivisions,
  compareExactRatio,
  evaluateDivisionResult,
  GRID,
  gridToWorld,
} from '../js/physics.js';
import { LEVELS, validateLevelDesign } from '../js/levels.js';
import { ACHIEVEMENTS, evaluateAchievements } from '../js/achievements.js';
import { GAME_MODES, POWER_UPS, getDailyChallengeKey, getDailyLevelIndex } from '../js/modes.js';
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
  assert.equal(player.movesLeft, LEVELS[1].moves);
  assert.equal(player.maxMoves, LEVELS[1].moves);
  assert.equal(player.shearsLeft, LEVELS[1].shears);
  assert.equal(player.maxShears, LEVELS[1].shears);
  assert.equal(player.integrity, 3);

  assert.equal(player.spendMoves(3), true);
  assert.equal(player.movesLeft, LEVELS[1].moves - 3);
  assert.equal(player.movesUsed, 3);

  // Prevent negative, zero, NaN, and unaffordable resource spends
  assert.equal(player.spendMoves(99), false);
  assert.equal(player.spendMoves(-5), false);
  assert.equal(player.spendMoves(0), false);
  assert.equal(player.spendMoves(NaN), false);
  assert.equal(player.canAffordMove(-1), false);
  assert.equal(player.movesLeft, LEVELS[1].moves - 3);

  assert.equal(player.spendShear(), true);
  assert.equal(player.shearsLeft, LEVELS[1].shears - 1);
  assert.equal(player.shearsUsed, 1);
  assert.equal(player.score, 50);

  // Deplete shears and verify non-negative clamp
  assert.equal(player.spendShear(), true);
  assert.equal(player.shearsLeft, 0);
  assert.equal(player.spendShear(), false);
  assert.equal(player.shearsLeft, 0);

  assert.equal(player.damageIntegrity(), 2);
  assert.equal(player.damageIntegrity(), 1);
  assert.equal(player.damageIntegrity(), 0);
  assert.equal(player.damageIntegrity(), 0);

  // Reset restores all resources cleanly
  player.resetForLevel(LEVELS[0]);
  assert.equal(player.movesLeft, LEVELS[0].moves);
  assert.equal(player.maxMoves, LEVELS[0].moves);
  assert.equal(player.shearsLeft, LEVELS[0].shears);
  assert.equal(player.shearsUsed, 0);
  assert.equal(player.movesUsed, 0);
  assert.equal(player.integrity, LEVELS[0].integrity);
  assert.equal(player.score, 0);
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

function testMonochordPhysicsAndMovementScenarios() {
  // 1. Standing wave boundary nodes fixed at t=0 and t=1, shorter string => higher frequency
  assert.equal(computeStandingWaveY(0, 0.7, 10), 0);
  assert.equal(computeStandingWaveY(1, 0.7, 10), 0);
  assert.notEqual(computeStandingWaveY(0.5, 0, 10), 0);
  assert.ok(computeWaveFrequency(2) > computeWaveFrequency(6));

  // 2. Zero-direction guard and 4-bumper infinite loop termination
  const zeroTrace = traceHarmonicPath({ startCol: 5, startRow: 5, dirX: 0, dirY: 0 });
  assert.equal(zeroTrace.outcome.type, 'OOB');
  assert.equal(zeroTrace.d2, 0);

  const loopBumpers = [
    new BumperWall({ id: 'l1', col: 5, row: 4, slash: '/' }),
    new BumperWall({ id: 'l2', col: 7, row: 4, slash: '\\' }),
    new BumperWall({ id: 'l3', col: 7, row: 6, slash: '/' }),
    new BumperWall({ id: 'l4', col: 5, row: 6, slash: '\\' }),
  ];
  const loopTrace = traceHarmonicPath({
    startCol: 5,
    startRow: 5,
    dirX: 0,
    dirY: -1,
    bumpers: loopBumpers,
  });
  assert.equal(loopTrace.outcome.type, 'LOOP');

  // 3. Bridge drag capped by maxAffordableStep, deadzone, grab offset, and cancelDrag
  const bridge = new Bridge({
    id: 'b_test',
    monochordId: 'm1',
    startCol: 4,
    row: 8,
    minCol: 3,
    maxCol: 14,
  });
  const startCenter = gridToWorld(4, 8).x;
  bridge.startDrag(startCenter + 12); // grabbed off-center by +12px
  bridge.updateDrag(startCenter + 15, 5); // 3px move < 6px deadzone => ignored
  assert.equal(bridge.col, 4);

  const farRightWorldX = gridToWorld(12, 8).x + 12;
  bridge.updateDrag(farRightWorldX, 3); // budget = 3 => max col is 4 + 3 = 7
  assert.equal(bridge.col, 7);
  bridge.cancelDrag();
  assert.equal(bridge.col, 4);

  // Drag within budget and commit
  bridge.startDrag(startCenter);
  bridge.updateDrag(gridToWorld(6, 8).x, 5);
  assert.equal(bridge.endDrag(), 2);
  assert.equal(bridge.col, 6);

  // Shared-rail collision bounds prevent crossing sibling bridge
  const sibling = new Bridge({
    id: 'b_sibling',
    monochordId: 'm1',
    startCol: 9,
    row: 8,
    minCol: 3,
    maxCol: 14,
  });
  const bounds = bridge.getValidBounds([bridge, sibling], 10);
  assert.equal(bounds.min, 3);
  assert.equal(bounds.max, 8);

  // Boundary bump decays smoothly and settle velocity returns to 0
  bridge.triggerBoundaryBump(1);
  assert.ok(bridge.bumpOffset > 0);
  for (let i = 0; i < 60; i++) bridge.update(1 / 60);
  assert.equal(bridge.renderCol, 6);
  assert.equal(bridge.velocity, 0);
  assert.equal(bridge.bumpOffset, 0);

  // 4. String interactions: sympathetic vibration, pulse kinematics, damping, bell resonance
  const mono = new Monochord(LEVELS[0].monochords[0]);
  mono.triggerSympatheticVibration(4, 3.0);
  assert.ok(mono.vibrationAmp >= 3.0);
  const ampBeforeDamp = mono.vibrationAmp;
  mono.dampenVibration();
  assert.ok(mono.vibrationAmp < ampBeforeDamp * 0.5);
  mono.resonateBell(4);
  assert.ok(mono.vibrationAmp >= 8.0);

  // 5. Path interpolation velocity check along cardinal direction
  const pts = [{ col: 6, row: 8 }, { col: 6, row: 7 }, { col: 7, row: 7 }];
  const midUp = interpolatePathPoint(pts, 0.5, 10);
  assert.equal(midUp.vx, 0);
  assert.equal(midUp.vy, -10 * GRID.cell);
  const midRight = interpolatePathPoint(pts, 1.5, 10);
  assert.equal(midRight.vx, 10 * GRID.cell);
  assert.equal(midRight.vy, 0);
}

function testCollisionDetectionPhase07() {
  // 1. Anti-tunneling: oversized direction vector (-5) must still hit intermediate knot
  const wallKnot = [new BranchKnot({ id: 'wk1', col: 5, row: 6, kind: 'bark' })];
  const sweptTrace = traceHarmonicPath({
    startCol: 5,
    startRow: 9,
    dirX: 0,
    dirY: -5,
    knots: wallKnot,
  });
  assert.equal(sweptTrace.outcome.type, 'KNOT');
  assert.equal(sweptTrace.d2, 3);

  // 2. Spatial collision lookup prioritizes KNOT > BELL > BUMPER at shared coordinates
  const lookup = buildCollisionLookup({
    bumpers: [new BumperWall({ id: 'bmp', col: 4, row: 4, slash: '/' })],
    bells: [new TargetBell({ id: 'b', col: 4, row: 4, targetA: 1, targetB: 2 })],
    knots: [new BranchKnot({ id: 'k', col: 4, row: 4, kind: 'bark' })],
  });
  const sharedTrace = traceHarmonicPath({
    startCol: 4,
    startRow: 6,
    dirX: 0,
    dirY: -1,
    lookup,
  });
  assert.equal(sharedTrace.outcome.type, 'KNOT');

  // 3. Monochord.update large dt sub-steps multiple bounces without tunneling
  const multiBumpers = [
    new BumperWall({ id: 'mb1', col: 5, row: 7, slash: '/' }),
    new BumperWall({ id: 'mb2', col: 7, row: 7, slash: '/' }),
  ];
  const multiBell = [new TargetBell({ id: 'mbell', col: 7, row: 5, targetA: 2, targetB: 3 })];
  const multiTrace = traceHarmonicPath({
    startCol: 5,
    startRow: 9,
    dirX: 0,
    dirY: -1,
    bumpers: multiBumpers,
    bells: multiBell,
  });
  const mono = new Monochord(LEVELS[1].monochords[0]);
  let bounceCount = 0;
  let reached = false;
  mono.triggerPluck(multiTrace, 4, () => {
    reached = true;
  });
  // Single huge 1.0s frame step (13.5 cells) must still trigger BOTH bounces sequentially
  mono.update(1.0, {
    onBounce: () => {
      bounceCount += 1;
    },
  });
  assert.equal(bounceCount, 2);
  assert.equal(reached, true);

  // 4. Bridge-to-platform & Bridge-to-rail-knot collision constraints
  const hostMono = new Monochord({
    id: 'm_host',
    label: 'Host',
    anchorCol: 2,
    row: 8,
    trackMinCol: 3,
    trackMaxCol: 10,
  });
  const wildBridge = new Bridge({
    id: 'b_wild',
    monochordId: 'm_host',
    startCol: 5,
    row: 2, // wrong row intentionally
    minCol: 0, // outside platform intentionally
    maxCol: 18,
  });
  wildBridge.constrainToPlatform(hostMono);
  assert.equal(wildBridge.row, 8);
  assert.equal(wildBridge.minCol, 3);
  assert.equal(wildBridge.maxCol, 10);

  const railKnot = [new BranchKnot({ id: 'rk', col: 8, row: 8, kind: 'bark' })];
  const railBounds = wildBridge.getValidBounds([], Infinity, wildBridge.col, railKnot);
  assert.equal(railBounds.max, 7);

  // 5. Playfield bounds helper skips out-of-playfield pointer checks
  assert.equal(isPointInsidePlayfield(10, 10), false);
  assert.equal(isPointInsidePlayfield(GRID.x + 100, GRID.y + 100), true);
}

function testAngledBumperMechanicsPhase08() {
  // 1. Multiple bumper angles: '/', '\', '-' (0°), '|' (90°)
  assert.deepEqual(reflectDirection(0, -1, '-'), { dx: 0, dy: 1 });
  assert.deepEqual(reflectDirection(1, 0, '|'), { dx: -1, dy: 0 });
  assert.deepEqual(reflectDirection(1, -1, '-'), { dx: 1, dy: 1 });
  assert.deepEqual(reflectDirection(1, -1, '|'), { dx: -1, dy: -1 });

  // 2. Arbitrary oblique angle reflection preserves vector norm & satisfies law of reflection
  const oblique = reflectAcrossAngle(1, 0, Math.PI / 6); // 30° surface
  const lenSq = oblique.dx * oblique.dx + oblique.dy * oblique.dy;
  assert.ok(Math.abs(lenSq - 1) < 1e-9);
  assert.ok(Math.abs(oblique.dx - 0.5) < 1e-9);
  assert.ok(Math.abs(oblique.dy - Math.sqrt(3) / 2) < 1e-9);

  // 3. Continuous segment intersection prevents passing through angled walls
  const center = gridToWorld(6, 4);
  const hit45 = intersectSegmentWithBumper(
    center.x,
    center.y + 24,
    center.x,
    center.y - 24,
    center.x,
    center.y,
    getBumperAngleRad('/'),
    22
  );
  assert.ok(hit45 !== null);
  assert.ok(Math.abs(hit45.x - center.x) < 1e-6);
  assert.ok(Math.abs(hit45.y - center.y) < 1e-6);

  // Ray passing outside bumper halfLength must return null
  const missRay = intersectSegmentWithBumper(
    center.x + 30,
    center.y + 24,
    center.x + 30,
    center.y - 24,
    center.x,
    center.y,
    getBumperAngleRad('/'),
    22
  );
  assert.equal(missRay, null);

  // 4. BumperWall smooth rotation, recoil physics, and bounce vector recording
  const adj = new BumperWall({ id: 'adj', col: 12, row: 6, slash: '/', adjustable: true });
  assert.equal(adj.toggle(), true);
  assert.equal(adj.slash, '\\');
  assert.notEqual(adj.renderAngle, adj.angleRad);
  for (let i = 0; i < 30; i++) adj.update(1 / 60);
  assert.ok(Math.abs(adj.renderAngle - adj.angleRad) < 1e-2);

  adj.triggerHit(0, -1);
  assert.ok(adj.recoilY < 0);
  for (let i = 0; i < 40; i++) adj.update(1 / 60);
  assert.equal(adj.recoilY, 0);

  // 5. Verify trace.bounces records exact incoming/outgoing vectors
  const cfg = LEVELS[1];
  const bumpers = cfg.bumpers.map((b) => new BumperWall(b));
  const knots = cfg.knots.map((k) => new BranchKnot(k));
  const bells = cfg.bells.map((b) => new TargetBell(b));
  const westTrace = traceHarmonicPath({
    startCol: 5,
    startRow: 9,
    dirX: 0,
    dirY: -1,
    bumpers,
    knots,
    bells,
  });
  assert.equal(westTrace.bounces.length, 2);
  assert.deepEqual(
    { inX: westTrace.bounces[0].inDirX, inY: westTrace.bounces[0].inDirY, outX: westTrace.bounces[0].outDirX, outY: westTrace.bounces[0].outDirY },
    { inX: 0, inY: -1, outX: 1, outY: 0 }
  );
  assert.deepEqual(
    { inX: westTrace.bounces[1].inDirX, inY: westTrace.bounces[1].inDirY, outX: westTrace.bounces[1].outDirX, outY: westTrace.bounces[1].outDirY },
    { inX: 1, inY: 0, outX: 0, outY: -1 }
  );
}

function testStringDivisionAlgorithmPhase09() {
  // 1. Numerical accuracy with rational/floating-point values (0.1 + 0.2 vs 0.6 => 1 : 2)
  assert.deepEqual(simplifyRatio(0.1 + 0.2, 0.6), { a: 1, b: 2, text: '1 : 2' });
  assert.deepEqual(simplifyRatio(12, 18), { a: 2, b: 3, text: '2 : 3' });

  // 2. Exact ratio comparisons prevent floating-point false positives (333/1000 != 1/3)
  const nearMiss = compareExactRatio(333, 1000, 1, 3);
  assert.equal(nearMiss.exact, false);
  assert.equal(nearMiss.relation, 'TOO_LOW');

  const tooHigh = compareExactRatio(5, 8, 1, 2);
  assert.equal(tooHigh.exact, false);
  assert.equal(tooHigh.relation, 'TOO_HIGH');

  const exactScaled = compareExactRatio(6, 9, 2, 3);
  assert.equal(exactScaled.exact, true);
  assert.equal(exactScaled.relation, 'EXACT');

  assert.equal(compareExactRatio(0, 4, 1, 2).relation, 'INVALID');

  // 3. Multiple division points along a monochord rail
  const segs = computeBridgeDivisions(2, [16, 6, 12]); // sorted dists: 4, 10, 14 -> diffs: [4, 6, 4]
  assert.deepEqual(segs, [4, 6, 4]);
  const multiDiv = divideStringSegments(segs);
  assert.equal(multiDiv.valid, true);
  assert.deepEqual(multiDiv.simplified, [2, 3, 2]);
  assert.equal(multiDiv.text, '2 : 3 : 2');
  assert.equal(multiDiv.totalLength, 14);

  // Invalid segment length rejected
  assert.equal(divideStringSegments([4, 0, 2]).valid, false);

  // 4. evaluateDivisionResult prevents false success on OOB, KNOT, wrong lane, or mismatch
  const bell1 = new TargetBell({ id: 'bell1', monochordId: 'm1', col: 7, row: 5, targetA: 2, targetB: 3 });
  const fakeOob = { d2: 6, outcome: { type: 'OOB' } };
  assert.equal(evaluateDivisionResult({ d1: 4, trace: fakeOob, bell: bell1 }).matched, false);

  const wrongLane = { d2: 6, outcome: { type: 'BELL', bell: bell1 } };
  const wrongLaneEval = evaluateDivisionResult({ d1: 4, trace: wrongLane, monochordId: 'm2' });
  assert.equal(wrongLaneEval.matched, false);
  assert.equal(wrongLaneEval.relation, 'WRONG_LANE');

  const validEval = evaluateDivisionResult({ d1: 4, trace: wrongLane, monochordId: 'm1' });
  assert.equal(validEval.matched, true);
  assert.equal(validEval.relation, 'EXACT');
  assert.equal(validEval.ratio.text, '2 : 3');
}

function testBranchKnotObstaclesPhase10() {
  // 1. Validate every level design: no overlaps & sufficient shears for all growing sprouts
  for (const lvl of LEVELS) {
    const res = validateLevelDesign(lvl);
    assert.equal(res.valid, true, res.reason || 'Level invalid');
  }

  // 2. Stage-based collision radius and countdown helper
  const bark = new BranchKnot({ id: 'b', col: 4, row: 5, kind: 'bark' });
  assert.equal(bark.getCollisionRadius(), 19);
  assert.equal(bark.canPrune(), false);
  assert.equal(bark.movesUntilOvergrow(), Infinity);

  const sprout = new BranchKnot({
    id: 's',
    col: 6,
    row: 7,
    kind: 'sprout',
    initialStage: 1,
    growEveryMoves: 4,
  });
  assert.equal(sprout.getCollisionRadius(), 14);
  assert.equal(sprout.movesUntilOvergrow(), 4);
  sprout.onPlayerMove();
  sprout.onPlayerMove();
  assert.equal(sprout.movesUntilOvergrow(), 2); // Urgent warning threshold
  assert.equal(sprout.onPlayerMove(), false);
  assert.equal(sprout.onPlayerMove(), true); // Overgrew to stage 2
  assert.equal(sprout.getCollisionRadius(), 19);
  assert.equal(sprout.isBlocking(), true);

  // 3. Hit timer & prune timer decay cleanly
  sprout.triggerHit();
  assert.ok(sprout.hitTimer > 0);
  assert.equal(sprout.prune(), true);
  assert.equal(sprout.getCollisionRadius(), 9);
  assert.equal(sprout.isBlocking(), false);
  assert.ok(sprout.pruneTimer > 0);
  for (let i = 0; i < 40; i++) sprout.update(1 / 60);
  assert.equal(sprout.hitTimer, 0);
  assert.equal(sprout.pruneTimer, 0);
}

function testLevels3To5SolvabilityPhase13() {
    assert(LEVELS.length === 5, `Expected 5 levels, got ${LEVELS.length}`);
    for (const cfg of LEVELS) {
        const validation = validateLevelDesign(cfg);
        assert(validation.valid, `Level ${cfg.id} (${cfg.name}) failed validateLevelDesign: ${JSON.stringify(validation)}`);
    }

    // Level 3: Stone Courtyard (target 3:5)
    const l3 = LEVELS.find(l => l.id === 3);
    assert(l3 && l3.name === 'Stone Courtyard', 'Level 3 Stone Courtyard missing');
    const l3Inst = instantiateLevel(l3);
    l3Inst.bumpers.find(b => b.col === 11 && b.row === 5).toggle();
    l3Inst.knots = l3Inst.knots.filter(k => !(k.col === 9 && k.row === 5));
    const l3Trace = traceHarmonicPath({
        startCol: 8,
        startRow: l3.monochords[0].row,
        dirX: 0,
        dirY: -1,
        bumpers: l3Inst.bumpers,
        knots: l3Inst.knots,
        bells: l3Inst.bells,
    });
    assert.equal(l3Trace.outcome.type, 'BELL', `Level 3 expected BELL, got ${l3Trace.outcome.type}`);
    const l3d1 = Math.abs(8 - l3.monochords[0].anchorCol);
    assert.equal(l3d1, 6);
    assert.equal(l3Trace.d2, 10);
    assert.equal(simplifyRatio(l3d1, l3Trace.d2).text, '3 : 5');

    // Level 4: Bamboo Maze (targets 1:2 & 1:3)
    const l4 = LEVELS.find(l => l.id === 4);
    assert(l4 && l4.name === 'Bamboo Maze', 'Level 4 Bamboo Maze missing');
    const l4Inst = instantiateLevel(l4);
    l4Inst.bumpers.find(b => b.col === 6 && b.row === 6).toggle();
    l4Inst.bumpers.find(b => b.col === 14 && b.row === 5).toggle();
    const l4Trace1 = traceHarmonicPath({
        startCol: 6,
        startRow: l4.monochords[0].row,
        dirX: 0,
        dirY: -1,
        bumpers: l4Inst.bumpers,
        knots: l4Inst.knots,
        bells: l4Inst.bells,
    });
    assert.equal(l4Trace1.outcome.type, 'BELL');
    assert.equal(simplifyRatio(Math.abs(6 - l4.monochords[0].anchorCol), l4Trace1.d2).text, '1 : 2');
    const l4Trace2 = traceHarmonicPath({
        startCol: 14,
        startRow: l4.monochords[1].row,
        dirX: 0,
        dirY: -1,
        bumpers: l4Inst.bumpers,
        knots: l4Inst.knots,
        bells: l4Inst.bells,
    });
    assert.equal(l4Trace2.outcome.type, 'BELL');
    assert.equal(simplifyRatio(Math.abs(14 - l4.monochords[1].anchorCol), l4Trace2.d2).text, '1 : 3');

    // Level 5: Master Harmony (targets 3:5 & 2:5)
    const l5 = LEVELS.find(l => l.id === 5);
    assert(l5 && l5.name === 'Master Harmony', 'Level 5 Master Harmony missing');
    const l5Inst = instantiateLevel(l5);
    l5Inst.bumpers.find(b => b.col === 7 && b.row === 6).toggle();
    l5Inst.bumpers.find(b => b.col === 14 && b.row === 4).toggle();
    const l5Trace1 = traceHarmonicPath({
        startCol: 7,
        startRow: l5.monochords[0].row,
        dirX: 0,
        dirY: -1,
        bumpers: l5Inst.bumpers,
        knots: l5Inst.knots,
        bells: l5Inst.bells,
    });
    assert.equal(l5Trace1.outcome.type, 'BELL');
    assert.equal(simplifyRatio(Math.abs(7 - l5.monochords[0].anchorCol), l5Trace1.d2).text, '3 : 5');
    const l5Trace2 = traceHarmonicPath({
        startCol: 14,
        startRow: l5.monochords[1].row,
        dirX: 0,
        dirY: -1,
        bumpers: l5Inst.bumpers,
        knots: l5Inst.knots,
        bells: l5Inst.bells,
    });
    assert.equal(l5Trace2.outcome.type, 'BELL');
    assert.equal(simplifyRatio(Math.abs(14 - l5.monochords[1].anchorCol), l5Trace2.d2).text, '2 : 5');
}

testMathAndReflection();
testLevel1Solvability();
testLevel2SolvabilityAndGrowth();
testResourceManagement();
testEngineConsistency();
testMonochordPhysicsAndMovementScenarios();
testCollisionDetectionPhase07();
testAngledBumperMechanicsPhase08();
testStringDivisionAlgorithmPhase09();
testBranchKnotObstaclesPhase10();
function testAchievementsPhase15() {
    assert.equal(ACHIEVEMENTS.length, 8, 'Expected 8 achievements');
    let progress = { levels: {}, achievements: {} };

    // Complete Level 1 quickly with 3 stars -> first_steps, perfect_player, speed_master
    const res1 = evaluateAchievements({ levelId: 1, stars: 3, timeTaken: 20, timeLimit: 120, progress });
    const ids1 = res1.newlyUnlocked.map(a => a.id);
    assert(ids1.includes('first_steps'), 'Expected first_steps');
    assert(ids1.includes('perfect_player'), 'Expected perfect_player');
    assert(ids1.includes('speed_master'), 'Expected speed_master');

    // Re-evaluating same Level 1 should not duplicate rewards
    progress = { levels: { 1: { completed: true, stars: 3, bestScore: 1500 } }, achievements: res1.allUnlocked };
    const res1Dup = evaluateAchievements({ levelId: 1, stars: 3, timeTaken: 20, timeLimit: 120, progress });
    assert.equal(res1Dup.newlyUnlocked.length, 0, 'Duplicate achievement reward should not be granted');

    // Complete Levels 2..5 -> growing_harmony, branch_master, bamboo_expert, master_gardener, five_star_journey
    progress.levels[2] = { completed: true, stars: 2, bestScore: 1200 };
    progress.levels[3] = { completed: true, stars: 2, bestScore: 1200 };
    progress.levels[4] = { completed: true, stars: 2, bestScore: 1200 };
    const res5 = evaluateAchievements({ levelId: 5, stars: 2, timeTaken: 60, timeLimit: 90, progress });
    const ids5 = res5.newlyUnlocked.map(a => a.id);
    assert(ids5.includes('growing_harmony'), 'Expected growing_harmony');
    assert(ids5.includes('branch_master'), 'Expected branch_master');
    assert(ids5.includes('bamboo_expert'), 'Expected bamboo_expert');
    assert(ids5.includes('master_gardener'), 'Expected master_gardener');
    assert(ids5.includes('five_star_journey'), 'Expected five_star_journey');
}

testLevels3To5SolvabilityPhase13();
function testModesAndDailyPhase19() {
    assert.equal(GAME_MODES.length, 5, 'Expected 5 game modes');
    assert(POWER_UPS.time_freeze && POWER_UPS.extra_move && POWER_UPS.hint, 'Expected 3 power-ups');
    const d = new Date('2026-12-01T12:00:00Z');
    const k1 = getDailyChallengeKey(d);
    const k2 = getDailyChallengeKey(d);
    assert.equal(k1, k2, 'Daily challenge key must be deterministic');
    const idx1 = getDailyLevelIndex(d, LEVELS.length);
    const idx2 = getDailyLevelIndex(d, LEVELS.length);
    assert.equal(idx1, idx2, 'Daily level index must be deterministic');
    assert(idx1 >= 0 && idx1 < LEVELS.length, 'Daily level index out of bounds');
}

testAchievementsPhase15();
testModesAndDailyPhase19();
console.log('ALL BONSAI MONOCHORD VERIFICATION TESTS PASSED!');
