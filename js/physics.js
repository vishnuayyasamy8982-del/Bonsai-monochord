/**
 * physics.js
 * Grid coordinate transforms, exact ratio math, 45° angled bumper reflections,
 * O(1) spatial collision grid, swept ray tracing (anti-tunneling), and wave helpers.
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

export function isPointInsidePlayfield(wx, wy, margin = 24) {
  const minX = GRID.x - margin;
  const minY = GRID.y - margin;
  const maxX = GRID.x + GRID.cols * GRID.cell + margin;
  const maxY = GRID.y + GRID.rows * GRID.cell + margin;
  return wx >= minX && wx <= maxX && wy >= minY && wy <= maxY;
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
 * Physical fundamental angular frequency (rad/s) inversely proportional to string length d1.
 */
export function computeWaveFrequency(d1) {
  return clamp(160 / Math.max(1.5, d1), 18, 72);
}

/**
 * Superposition of 3 physical standing-wave modes fixed at endpoints t=0 and t=1.
 */
export function computeStandingWaveY(t, phase, amplitude) {
  if (amplitude <= 0 || t <= 0 || t >= 1) return 0;
  const m1 = Math.sin(Math.PI * t) * Math.cos(phase);
  const m2 = 0.36 * Math.sin(2 * Math.PI * t) * Math.cos(phase * 2);
  const m3 = 0.14 * Math.sin(3 * Math.PI * t) * Math.cos(phase * 3);
  return (m1 + m2 + m3) * amplitude;
}

/**
 * Computes interpolated grid/world position and cardinal velocity along a traced path.
 */
export function interpolatePathPoint(points, progress, speed, out = null) {
  const target = out || { col: 0, row: 0, worldX: 0, worldY: 0, vx: 0, vy: 0 };
  if (!points || points.length === 0) return target;

  const maxIdx = points.length - 1;
  const clamped = clamp(progress, 0, maxIdx);
  const idx = Math.min(Math.floor(clamped), maxIdx);
  const nextIdx = Math.min(idx + 1, maxIdx);
  const frac = clamped - idx;

  const pA = points[idx];
  const pB = points[nextIdx];
  const col = lerp(pA.col, pB.col, frac);
  const row = lerp(pA.row, pB.row, frac);

  target.col = col;
  target.row = row;
  target.worldX = GRID.x + col * GRID.cell + GRID.cell * 0.5;
  target.worldY = GRID.y + row * GRID.cell + GRID.cell * 0.5;
  target.vx = (pB.col - pA.col) * speed * GRID.cell;
  target.vy = (pB.row - pA.row) * speed * GRID.cell;
  return target;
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

function encodeDir(dx, dy) {
  if (dx === 0 && dy === -1) return 0;
  if (dx === 1 && dy === 0) return 1;
  if (dx === 0 && dy === 1) return 2;
  if (dx === -1 && dy === 0) return 3;
  return 4;
}

/**
 * Builds an O(1) spatial lookup map for grid cells containing knots, bells, or bumpers.
 */
export function buildCollisionLookup({ bumpers = [], knots = [], bells = [], cols = GRID.cols }) {
  const map = new Map();
  const getOrCreate = (col, row) => {
    const key = row * cols + col;
    let entry = map.get(key);
    if (!entry) {
      entry = { knot: null, bell: null, bumper: null };
      map.set(key, entry);
    }
    return entry;
  };

  for (let i = 0; i < knots.length; i++) {
    const k = knots[i];
    if (k.isBlocking()) getOrCreate(k.col, k.row).knot = k;
  }
  for (let i = 0; i < bells.length; i++) {
    const b = bells[i];
    getOrCreate(b.col, b.row).bell = b;
  }
  for (let i = 0; i < bumpers.length; i++) {
    const bmp = bumpers[i];
    getOrCreate(bmp.col, bmp.row).bumper = bmp;
  }
  return map;
}

/**
 * Traces the vibrating string / harmonic wave path from a bridge through
 * angled bumper walls with unit-step anti-tunneling and O(1) spatial cell lookup.
 */
export function traceHarmonicPath({
  startCol,
  startRow,
  dirX = 0,
  dirY = -1,
  bumpers = [],
  knots = [],
  bells = [],
  lookup = null,
  cols = GRID.cols,
  rows = GRID.rows,
  maxSteps = 80,
}) {
  let col = startCol;
  let row = startRow;
  // Normalize direction into unit steps to prevent multi-cell tunneling
  let dx = Math.sign(dirX);
  let dy = Math.sign(dirY);

  const points = [{ col, row }];
  const bounces = [];
  if (dx === 0 && dy === 0) {
    return { points, bounces, d2: 0, outcome: { type: 'OOB' } };
  }

  const spatial = lookup || buildCollisionLookup({ bumpers, knots, bells, cols });
  const visitedStates = new Set();
  let steps = 0;

  while (steps < maxSteps) {
    const stateKey = (row * cols + col) * 8 + encodeDir(dx, dy);
    if (visitedStates.has(stateKey)) {
      return { points, bounces, d2: steps, outcome: { type: 'LOOP' } };
    }
    visitedStates.add(stateKey);

    col += dx;
    row += dy;
    steps += 1;

    if (col < 0 || col >= cols || row < 0 || row >= rows) {
      // Clamp visual wall-impact endpoint cleanly to the terrace border
      points.push({
        col: clamp(col, -0.45, cols - 0.55),
        row: clamp(row, -0.45, rows - 0.55),
      });
      return { points, bounces, d2: steps, outcome: { type: 'OOB' } };
    }

    points.push({ col, row });

    const cell = spatial.get(row * cols + col);
    if (!cell) continue;

    // Priority 1: Blocking branch knot stops the wave
    if (cell.knot && cell.knot.isBlocking()) {
      return { points, bounces, d2: steps, outcome: { type: 'KNOT', knot: cell.knot } };
    }

    // Priority 2: Target bell captures the harmonic wave
    if (cell.bell) {
      return { points, bounces, d2: steps, outcome: { type: 'BELL', bell: cell.bell } };
    }

    // Priority 3: 45° angled bumper wall redirects the wave
    if (cell.bumper) {
      const nextDir = reflectDirection(dx, dy, cell.bumper.slash);
      dx = nextDir.dx;
      dy = nextDir.dy;
      bounces.push({ col, row, bumper: cell.bumper, step: steps });
    }
  }

  return { points, bounces, d2: steps, outcome: { type: 'OOB' } };
}
