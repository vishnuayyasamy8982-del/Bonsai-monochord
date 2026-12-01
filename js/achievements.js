/**
 * Bonsai Monochord — Phase 15 Achievement & Reward System
 */

export const ACHIEVEMENTS = [
  {
    id: 'first_steps',
    name: 'First Steps',
    description: 'Complete Level 1: Morning Terrace.',
    icon: '🌱',
  },
  {
    id: 'growing_harmony',
    name: 'Growing Harmony',
    description: 'Complete Level 2: Twin Lanterns.',
    icon: '🌿',
  },
  {
    id: 'branch_master',
    name: 'Branch Master',
    description: 'Complete Level 3: Stone Courtyard.',
    icon: '🎋',
  },
  {
    id: 'bamboo_expert',
    name: 'Bamboo Expert',
    description: 'Complete Level 4: Bamboo Maze.',
    icon: '🎍',
  },
  {
    id: 'master_gardener',
    name: 'Master Gardener',
    description: 'Complete Level 5: Master Harmony.',
    icon: '🏆',
  },
  {
    id: 'perfect_player',
    name: 'Perfect Player',
    description: 'Obtain a 3-star rating in any level.',
    icon: '⭐',
  },
  {
    id: 'five_star_journey',
    name: 'Five-Star Journey',
    description: 'Complete all five Bonsai Monochord levels.',
    icon: '🌸',
  },
  {
    id: 'speed_master',
    name: 'Speed Master',
    description: 'Complete any level within 45% of its time limit.',
    icon: '⚡',
  },
];

/**
 * Evaluates which achievements should be newly unlocked after a level completion.
 * Prevents duplicate unlocks by checking existing `progress.achievements`.
 */
export function evaluateAchievements({ levelId, stars, timeTaken, timeLimit, progress }) {
  const existing = (progress && typeof progress.achievements === 'object' && progress.achievements) || {};
  const levels = (progress && typeof progress.levels === 'object' && progress.levels) || {};
  const newlyUnlocked = [];
  const nextAchievements = { ...existing };

  const tryUnlock = (id) => {
    if (nextAchievements[id]) return;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;
    nextAchievements[id] = { unlockedAt: Date.now() };
    newlyUnlocked.push(def);
  };

  if (levelId === 1 || levels[1]?.completed) tryUnlock('first_steps');
  if (levelId === 2 || levels[2]?.completed) tryUnlock('growing_harmony');
  if (levelId === 3 || levels[3]?.completed) tryUnlock('branch_master');
  if (levelId === 4 || levels[4]?.completed) tryUnlock('bamboo_expert');
  if (levelId === 5 || levels[5]?.completed) tryUnlock('master_gardener');

  if (stars >= 3 || Object.values(levels).some((l) => (l?.stars || 0) >= 3)) {
    tryUnlock('perfect_player');
  }

  const allFiveDone = [1, 2, 3, 4, 5].every((id) => id === levelId || levels[id]?.completed);
  if (allFiveDone) {
    tryUnlock('five_star_journey');
  }

  if (typeof timeTaken === 'number' && typeof timeLimit === 'number' && timeLimit > 0) {
    if (timeTaken <= Math.ceil(timeLimit * 0.45)) {
      tryUnlock('speed_master');
    }
  }

  return { newlyUnlocked, allUnlocked: nextAchievements };
}
