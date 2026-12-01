/**
 * physics.js
 * Grid coordinate transforms, exact ratio math, 45° angled bumper reflections,
 * harmonic wave path tracing, and collision helpers.
 */

export const CANVAS_W = 1200;
export const CANVAS_H = 680;

export const GRID = {
  x: 120,
  y: 78,
  cell: 48,
  cols: 20,
  rows: 11,
};

export function gridToWorld(col, row) {
  return {
    x: GRID.x + col * GRID.cell + GRID.cell * 0.5,
    y: GRID.y + row * GRID.cell + GRID.cell * 0.5,
  };
}

export function worldToGrid(x, y) {
  return {
    col: Math.floor((x - GRID.x) / GRID.cell),
    row: Math.floor((y - GRID.y) / GRID.cell),
  };
}

export function isPointNearGridCell(wx, wy, col, row, radius) {
  const pos = gridToWorld(col, row);
  return Math.hypot(wx - pos.x, wy - pos.y) <= radius;
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const tmp = y;
    y = x % y;
    x = tmp;
  }
  return x || 1;
}

export function simplifyRatio(a, b) {
  if (a <= 0 || b <= 0) {
    return { a, b, text: `${a} : ${b}` };
  }
  const d = gcd(a, b);
  const sa = a / d;
  const sb = b / d;
  return { a: sa, b: sb, text: `${sa} : ${sb}` };
}

/**
 * Reflects a cardinal unit direction vector across a 45° angled bumper wall.
 * '/' reflects (0,-1)->(1,0), (0,1)->(-1,0), (1,0)->(0,-1), (-1,0)->(0,1)
 * '\' reflects (0,-1)->(-1,0), (0,1)->(1,0), (1,0)->(0,1), (-1,0)->(0,-1)
 */
export function reflectDirection(dx, dy, slashType) {
  if (slashType === '/') {
    return { dx: -dy || 0, dy: -dx || 0 };
  }
  if (slashType === '\\') {
    return { dx: dy || 0, dy: dx || 0 };
  }
  return { dx, dy };
}

/**
 * Traces the vibrating string / harmonic wave path from a bridge through
 * angled bumper walls until it hits a TargetBell, BranchKnot, or terrace boundary.
 */
export function traceHarmonicPath({
  startCol,
  startRow,
  dirX = 0,
  dirY = -1,
  bumpers = [],
  knots = [],
  bells = [],
  cols = GRID.cols,
  rows = GRID.rows,
  maxSteps = 80,
}) {
  let col = startCol;
  let row = startRow;
  let dx = dirX;
  let dy = dirY;

  const points = [{ col, row }];
  const bounces = [];
  const visitedStates = new Set();
  let steps = 0;

  while (steps < maxSteps) {
    const stateKey = `${col},${row},${dx},${dy}`;
    if (visitedStates.has(stateKey)) {
      return { points, bounces, d2: steps, outcome: { type: 'LOOP' } };
    }
    visitedStates.add(stateKey);

    col += dx;
    row += dy;
    steps += 1;

    if (col < 0 || col >= cols || row < 0 || row >= rows) {
      points.push({ col, row });
      return { points, bounces, d2: steps, outcome: { type: 'OOB' } };
    }

    points.push({ col, row });

    // Check blocking branch knot collision
    const hitKnot = knots.find(
      (k) => k.col === col && k.row === row && k.isBlocking()
    );
    if (hitKnot) {
      return { points, bounces, d2: steps, outcome: { type: 'KNOT', knot: hitKnot } };
    }

    // Check target bell arrival
    const hitBell = bells.find((b) => b.col === col && b.row === row);
    if (hitBell) {
      return { points, bounces, d2: steps, outcome: { type: 'BELL', bell: hitBell } };
    }

    // Check 45° angled bumper wall rebound
    const hitBumper = bumpers.find((b) => b.col === col && b.row === row);
    if (hitBumper) {
      const nextDir = reflectDirection(dx, dy, hitBumper.slash);
      dx = nextDir.dx;
      dy = nextDir.dy;
      bounces.push({ col, row, bumper: hitBumper, step: steps });
    }
  }

  return { points, bounces, d2: steps, outcome: { type: 'OOB' } };
}
