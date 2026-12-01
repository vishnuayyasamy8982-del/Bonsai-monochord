/**
 * levels.js
 * Declarative level configurations for Bonsai Monochord (G1475).
 *
 * Design Assumptions (documented & easy to tweak):
 * - Grid is 20x11 cells (48px each) inside a 1200x680 canvas.
 * - d1 = |bridge.col - monochord.anchorCol| (in grid units).
 * - d2 = number of grid steps along the rebound path from bridge to target bell.
 * - Exact target ratio = simplifyRatio(d1, d2).
 * - Moving a bridge costs 1 Move per net grid unit shifted; rotating an adjustable
 *   bamboo bumper costs 1 Move; pruning a sprouting knot costs 1 Prune Shear.
 */

export const LEVELS = [
  {
    id: 1,
    name: 'Morning Terrace',
    subtitle: 'Guided Starter Stage',
    description:
      'Learn bridge movement, indirect 45° stone rebounds, and exact string division around branch knots.',
    difficulty: 'Easy',
    timeLimit: 120,
    moves: 24,
    shears: 2,
    integrity: 3,
    optimalMoves: 2,
    theme: {
      skyTop: '#16281e',
      skyBottom: '#243d2d',
      terraceStone: '#324238',
      bonsaiStyle: 'pine-left',
      petalColor: '#f6bdca',
    },
    monochords: [
      {
        id: 'm1',
        label: 'Terrace String',
        anchorCol: 2,
        row: 8,
        trackMinCol: 3,
        trackMaxCol: 14,
        launchDir: { dx: 0, dy: -1 },
        accentColor: '#e9c46a',
      },
    ],
    bridges: [
      {
        id: 'b1',
        monochordId: 'm1',
        startCol: 4,
        row: 8,
        minCol: 3,
        maxCol: 14,
      },
    ],
    bells: [
      {
        id: 'bell1',
        label: 'Jade Chime',
        col: 10,
        row: 4,
        targetA: 1,
        targetB: 2,
      },
    ],
    bumpers: [
      {
        id: 'bmp1',
        col: 6,
        row: 4,
        slash: '/',
        adjustable: false,
      },
    ],
    knots: [
      { id: 'k1', col: 4, row: 5, kind: 'bark' },
      { id: 'k2', col: 10, row: 6, kind: 'bark' },
      { id: 'k3', col: 8, row: 5, kind: 'sprout', initialStage: 2, growEveryMoves: 0 },
    ],
    guided: true,
  },
  {
    id: 2,
    name: 'Twin Lanterns',
    subtitle: 'Dual-Target Split Lanes',
    description:
      'Harmonize two split-lane monochords under tighter timing, rotatable bamboo bumpers, and overgrowing canopy knots.',
    difficulty: 'Moderate',
    timeLimit: 75,
    moves: 22,
    shears: 2,
    integrity: 3,
    optimalMoves: 8,
    theme: {
      skyTop: '#141e26',
      skyBottom: '#233329',
      terraceStone: '#2e3c36',
      bonsaiStyle: 'twin-canopy',
      petalColor: '#ffd6a5',
    },
    monochords: [
      {
        id: 'm1',
        label: 'West Lane',
        anchorCol: 1,
        row: 9,
        trackMinCol: 2,
        trackMaxCol: 8,
        launchDir: { dx: 0, dy: -1 },
        accentColor: '#e9c46a',
      },
      {
        id: 'm2',
        label: 'East Lane',
        anchorCol: 18,
        row: 9,
        trackMinCol: 11,
        trackMaxCol: 17,
        launchDir: { dx: 0, dy: -1 },
        accentColor: '#95d5b2',
      },
    ],
    bridges: [
      {
        id: 'b1',
        monochordId: 'm1',
        startCol: 2,
        row: 9,
        minCol: 2,
        maxCol: 8,
      },
      {
        id: 'b2',
        monochordId: 'm2',
        startCol: 16,
        row: 9,
        minCol: 11,
        maxCol: 17,
      },
    ],
    bells: [
      {
        id: 'bell1',
        monochordId: 'm1',
        label: 'West Bell',
        col: 7,
        row: 5,
        targetA: 2,
        targetB: 3,
      },
      {
        id: 'bell2',
        monochordId: 'm2',
        label: 'East Bell',
        col: 10,
        row: 3,
        targetA: 3,
        targetB: 4,
      },
    ],
    bumpers: [
      { id: 'bmp1', col: 5, row: 7, slash: '/', adjustable: false },
      { id: 'bmp2', col: 7, row: 7, slash: '/', adjustable: false },
      { id: 'bmp3', col: 12, row: 6, slash: '/', adjustable: true },
      { id: 'bmp4', col: 10, row: 6, slash: '\\', adjustable: false },
    ],
    knots: [
      // Left lane bark obstacles
      { id: 'k1', col: 3, row: 7, kind: 'bark' },
      { id: 'k2', col: 4, row: 6, kind: 'bark' },
      { id: 'k3', col: 7, row: 8, kind: 'bark' },
      // Central split-lane bonsai divider knots
      { id: 'k4', col: 9, row: 8, kind: 'bark' },
      { id: 'k5', col: 9, row: 5, kind: 'bark' },
      { id: 'k6', col: 9, row: 4, kind: 'bark' },
      // Right lane bark obstacles
      { id: 'k7', col: 10, row: 8, kind: 'bark' },
      { id: 'k8', col: 14, row: 6, kind: 'bark' },
      { id: 'k9', col: 16, row: 7, kind: 'bark' },
      // Move-driven overgrowing sprout knots
      { id: 'k10', col: 6, row: 7, kind: 'sprout', initialStage: 1, growEveryMoves: 7 },
      { id: 'k11', col: 11, row: 6, kind: 'sprout', initialStage: 1, growEveryMoves: 9 },
    ],
    guided: false,
  },
];

export function getLevelConfig(levelId) {
  return LEVELS.find((lvl) => lvl.id === Number(levelId)) || LEVELS[0];
}

/**
 * Validates that a level's obstacles do not overlap key puzzle objects and that
 * prunable sprouts never exceed available Prune Shears.
 */
export function validateLevelDesign(cfg) {
  const occupied = new Set();
  for (const m of cfg.monochords) occupied.add(`${m.anchorCol},${m.row}`);
  for (const b of cfg.bridges) occupied.add(`${b.startCol},${b.row}`);
  for (const bell of cfg.bells) occupied.add(`${bell.col},${bell.row}`);
  for (const bmp of cfg.bumpers) occupied.add(`${bmp.col},${bmp.row}`);

  let growingSprouts = 0;
  for (const k of cfg.knots) {
    if (occupied.has(`${k.col},${k.row}`)) {
      return { valid: false, reason: `Knot ${k.id} overlaps key object at (${k.col},${k.row})` };
    }
    if (k.kind === 'sprout' && k.growEveryMoves > 0) {
      growingSprouts += 1;
    }
  }

  if (cfg.shears < growingSprouts) {
    return {
      valid: false,
      reason: `Level ${cfg.id} has ${growingSprouts} growing sprouts but only ${cfg.shears} shears`,
    };
  }
  return { valid: true };
}
