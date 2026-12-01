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
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) {
    return { a, b, text: `${a} : ${b}` };
  }
  // Exact integer scaling for finite rational inputs (up to 4 decimal places)
  const scale = Number.isInteger(a) && Number.isInteger(b) ? 1 : 10000;
  const ia = Math.round(a * scale);
  const ib = Math.round(b * scale);
  if (ia <= 0 || ib <= 0) {
    return { a, b, text: `${a} : ${b}` };
  }
  const d = gcd(ia, ib);
  const sa = ia / d;
  const sb = ib / d;
  return { a: sa, b: sb, text: `${sa} : ${sb}` };
}

/**
 * Simplifies N >= 2 string division segments (supporting multiple division points).
 */
export function divideStringSegments(segments) {
  if (!Array.isArray(segments) || segments.length < 2) {
    return { valid: false, segments: [], simplified: [], totalLength: 0, text: '—' };
  }
  let total = 0;
  let allInts = true;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (!Number.isFinite(s) || s <= 0) {
      return { valid: false, segments: [...segments], simplified: [], totalLength: 0, text: 'INVALID' };
    }
    if (!Number.isInteger(s)) allInts = false;
    total += s;
  }

  const scale = allInts ? 1 : 10000;
  const scaled = segments.map((s) => Math.round(s * scale));
  let divisor = scaled[0];
  for (let i = 1; i < scaled.length; i++) {
    divisor = gcd(divisor, scaled[i]);
  }
  const simplified = scaled.map((v) => v / (divisor || 1));
  return {
    valid: true,
    segments: [...segments],
    simplified,
    totalLength: total,
    text: simplified.join(' : '),
  };
}

/**
 * Computes ordered segment lengths when 1 or more movable bridges divide a monochord rail.
 */
export function computeBridgeDivisions(anchorCol, bridgeCols) {
  if (!Array.isArray(bridgeCols) || bridgeCols.length === 0) return [];
  const sorted = [...bridgeCols].sort(
    (c1, c2) => Math.abs(c1 - anchorCol) - Math.abs(c2 - anchorCol)
  );
  const segments = [];
  let prevDist = 0;
  for (let i = 0; i < sorted.length; i++) {
    const dist = Math.abs(sorted[i] - anchorCol);
    segments.push(dist - prevDist);
    prevDist = dist;
  }
  return segments;
}

/**
 * Performs exact cross-multiplied comparison of (actualA : actualB) against (targetA : targetB),
 * avoiding floating-point rounding false positives.
 */
export function compareExactRatio(actualA, actualB, targetA, targetB) {
  if (
    !Number.isFinite(actualA) ||
    !Number.isFinite(actualB) ||
    !Number.isFinite(targetA) ||
    !Number.isFinite(targetB) ||
    actualA <= 0 ||
    actualB <= 0 ||
    targetA <= 0 ||
    targetB <= 0
  ) {
    return { exact: false, relation: 'INVALID', simplified: simplifyRatio(actualA, actualB) };
  }

  const simplified = simplifyRatio(actualA, actualB);
  const targetSimplified = simplifyRatio(targetA, targetB);
  const crossDiff = Math.round(actualA * 10000) * Math.round(targetB * 10000) -
    Math.round(actualB * 10000) * Math.round(targetA * 10000);

  const exact =
    crossDiff === 0 &&
    simplified.a === targetSimplified.a &&
    simplified.b === targetSimplified.b;

  const relation = exact ? 'EXACT' : crossDiff < 0 ? 'TOO_LOW' : 'TOO_HIGH';
  return { exact, relation, simplified, targetSimplified };
}

/**
 * Validates a string division outcome against a TargetBell, preventing false positives
 * on non-bell outcomes, invalid segment lengths, or mismatched ratios.
 */
export function evaluateDivisionResult({ d1, trace, bell = null, monochordId = null }) {
  if (!trace || !trace.outcome) {
    return { valid: false, matched: false, relation: 'INVALID', ratio: simplifyRatio(d1, 0) };
  }
  const d2 = trace.d2;
  const division = divideStringSegments([d1, d2]);
  const ratio = simplifyRatio(d1, d2);

  if (!division.valid || trace.outcome.type !== 'BELL' || !trace.outcome.bell) {
    return {
      valid: division.valid,
      matched: false,
      relation: trace.outcome.type,
      ratio,
      division,
    };
  }

  const targetBell = bell || trace.outcome.bell;
  if (targetBell.monochordId && monochordId && targetBell.monochordId !== monochordId) {
    return {
      valid: false,
      matched: false,
      relation: 'WRONG_LANE',
      ratio,
      division,
    };
  }

  const cmp = compareExactRatio(d1, d2, targetBell.targetA, targetBell.targetB);
  return {
    valid: true,
    matched: cmp.exact,
    relation: cmp.relation,
    ratio: cmp.simplified,
    division,
    bell: targetBell,
  };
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
 * Maps a bumper wall orientation token ('/', '\', '-', '|') to its surface angle in radians
 * (in screen space: +x right, +y down).
 */
export function getBumperAngleRad(slashType) {
  switch (slashType) {
    case '/':
      return -Math.PI / 4;
    case '\\':
      return Math.PI / 4;
    case '-':
      return 0;
    case '|':
      return Math.PI / 2;
    default:
      return 0;
  }
}

/**
 * Computes the unit normal vector for a surface oriented at angleRad.
 */
export function getSurfaceNormal(angleRad) {
  return {
    nx: -Math.sin(angleRad),
    ny: Math.cos(angleRad),
  };
}

/**
 * Exact continuous reflection across an angled surface: r = d - 2 * (d · n) * n.
 * Snaps near-zero components (<1e-9) to 0 to eliminate floating-point noise and -0.
 */
export function reflectAcrossAngle(dx, dy, angleRad) {
  const { nx, ny } = getSurfaceNormal(angleRad);
  const dot = dx * nx + dy * ny;
  let rx = dx - 2 * dot * nx;
  let ry = dy - 2 * dot * ny;
  if (Math.abs(rx) < 1e-9) rx = 0;
  if (Math.abs(ry) < 1e-9) ry = 0;
  // Snap near-integers (for exact 45°/90° cardinal rebounds) to clean integers
  if (Math.abs(rx - Math.round(rx)) < 1e-9) rx = Math.round(rx) || 0;
  if (Math.abs(ry - Math.round(ry)) < 1e-9) ry = Math.round(ry) || 0;
  return { dx: rx, dy: ry };
}

/**
 * Reflects a direction vector across a bumper wall ('/', '\', '-', '|') or numeric angle (rad).
 */
export function reflectDirection(dx, dy, slashOrAngle) {
  const angleRad =
    typeof slashOrAngle === 'number' ? slashOrAngle : getBumperAngleRad(slashOrAngle);
  if (typeof slashOrAngle === 'string' && !['/', '\\', '-', '|'].includes(slashOrAngle)) {
    return { dx, dy };
  }
  return reflectAcrossAngle(dx, dy, angleRad);
}

/**
 * Continuous 2D ray/segment intersection check against an angled bumper wall segment.
 * Prevents rays from passing through angled wall geometry.
 */
export function intersectSegmentWithBumper(x1, y1, x2, y2, cx, cy, angleRad, halfLength = 22) {
  const tx = Math.cos(angleRad) * halfLength;
  const ty = Math.sin(angleRad) * halfLength;
  const bx1 = cx - tx;
  const by1 = cy - ty;
  const bx2 = cx + tx;
  const by2 = cy + ty;

  const rdx = x2 - x1;
  const rdy = y2 - y1;
  const bdx = bx2 - bx1;
  const bdy = by2 - by1;

  const denom = rdx * bdy - rdy * bdx;
  if (Math.abs(denom) < 1e-9) return null;

  const qpx = bx1 - x1;
  const qpy = by1 - y1;
  const t = (qpx * bdy - qpy * bdx) / denom;
  const u = (qpx * rdy - qpy * rdx) / denom;

  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return {
      t,
      u,
      x: x1 + t * rdx,
      y: y1 + t * rdy,
    };
  }
  return null;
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

    // Priority 3: Angled bumper wall redirects the wave
    if (cell.bumper) {
      const inDirX = dx;
      const inDirY = dy;
      const nextDir = reflectDirection(dx, dy, cell.bumper.angleRad ?? cell.bumper.slash);
      dx = Math.sign(nextDir.dx);
      dy = Math.sign(nextDir.dy);
      bounces.push({
        col,
        row,
        bumper: cell.bumper,
        step: steps,
        inDirX,
        inDirY,
        outDirX: dx,
        outDirY: dy,
      });
    }
  }

  return { points, bounces, d2: steps, outcome: { type: 'OOB' } };
}
