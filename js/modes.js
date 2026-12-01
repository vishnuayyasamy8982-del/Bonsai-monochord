/**
 * modes.js — Phase 19: Game Modes, Daily Challenge & Power-Ups
 */

export const GAME_MODES = [
  {
    id: 'classic',
    name: 'Classic Mode',
    description: 'Play through the 5 handcrafted Bonsai Monochord terraces.',
    difficulty: 'Varied',
  },
  {
    id: 'time_attack',
    name: 'Time Attack',
    description: 'Race against a tighter countdown for 3x time bonus points.',
    difficulty: 'Fast',
  },
  {
    id: 'endless',
    name: 'Endless Harmony',
    description: 'Progressively harder terraces until integrity or time runs out.',
    difficulty: 'Escalating',
  },
  {
    id: 'challenge',
    name: 'Challenge Mode',
    description: 'High-precision trials with strict move and time budgets.',
    difficulty: 'Hard',
  },
  {
    id: 'daily',
    name: 'Daily Challenge',
    description: 'One deterministic terrace puzzle shared for today’s date.',
    difficulty: 'Daily',
  },
];

export const POWER_UPS = {
  time_freeze: {
    id: 'time_freeze',
    label: 'Freeze 10s',
    icon: '❄️',
    description: 'Pauses the countdown timer for 10 seconds.',
  },
  extra_move: {
    id: 'extra_move',
    label: '+3 Moves',
    icon: '➕',
    description: 'Grants 3 additional bridge/bumper moves.',
  },
  hint: {
    id: 'hint',
    label: 'Hint',
    icon: '💡',
    description: 'Reveals a helpful harmonic alignment hint.',
  },
};

export function getDailyChallengeKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyLevelIndex(date = new Date(), totalLevels = 5) {
  const key = getDailyChallengeKey(date);
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return hash % Math.max(1, totalLevels);
}
