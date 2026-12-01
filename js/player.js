/**
 * player.js
 * Manages player resources (moves, shears, string integrity, score),
 * active bridge selection, prune mode toggle, and progress persistence.
 * All resource counters are clamped >= 0 and validated against finite numbers.
 */

const PROGRESS_KEY = 'bonsai_monochord_progress_v1';

export class PlayerState {
  constructor() {
    this.movesLeft = 0;
    this.maxMoves = 0;
    this.shearsLeft = 0;
    this.maxShears = 0;
    this.integrity = 3;
    this.maxIntegrity = 3;
    this.score = 0;
    this.movesUsed = 0;
    this.shearsUsed = 0;
    this.activeBridgeIndex = 0;
    this.pruneMode = false;
  }

  resetForLevel(levelConfig) {
    const safeMoves = Math.max(0, Math.round(levelConfig.moves || 0));
    const safeShears = Math.max(0, Math.round(levelConfig.shears || 0));
    const safeIntegrity = Math.max(1, Math.round(levelConfig.integrity || 3));

    this.movesLeft = safeMoves;
    this.maxMoves = safeMoves;
    this.shearsLeft = safeShears;
    this.maxShears = safeShears;
    this.integrity = safeIntegrity;
    this.maxIntegrity = safeIntegrity;
    this.score = 0;
    this.movesUsed = 0;
    this.shearsUsed = 0;
    this.activeBridgeIndex = 0;
    this.pruneMode = false;
  }

  canAffordMove(cost = 1) {
    const n = Math.floor(cost);
    return Number.isFinite(cost) && n > 0 && this.movesLeft >= n;
  }

  spendMoves(cost = 1) {
    const n = Math.floor(cost);
    if (!Number.isFinite(cost) || n <= 0 || this.movesLeft < n) {
      return false;
    }
    this.movesLeft = Math.max(0, this.movesLeft - n);
    this.movesUsed += n;
    return true;
  }

  canPrune() {
    return this.shearsLeft > 0;
  }

  spendShear() {
    if (this.shearsLeft <= 0) return false;
    this.shearsLeft = Math.max(0, this.shearsLeft - 1);
    this.shearsUsed += 1;
    this.score += 50;
    return true;
  }

  damageIntegrity() {
    this.integrity = Math.max(0, this.integrity - 1);
    return this.integrity;
  }

  addScore(points) {
    if (!Number.isFinite(points)) return;
    this.score = Math.max(0, this.score + Math.round(points));
  }
}

export function loadProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object') {
      return {
        levels: {},
        achievements: {},
        modes: {
          timeAttackBest: 0,
          endlessBestScore: 0,
          endlessBestStage: 0,
          challengeCompleted: {},
          dailyCompletedDate: null,
        },
      };
    }
    const rawModes = parsed.modes && typeof parsed.modes === 'object' ? parsed.modes : {};
    return {
      levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
      achievements:
        parsed.achievements && typeof parsed.achievements === 'object'
          ? parsed.achievements
          : {},
      modes: {
        timeAttackBest: Number(rawModes.timeAttackBest) || 0,
        endlessBestScore: Number(rawModes.endlessBestScore) || 0,
        endlessBestStage: Number(rawModes.endlessBestStage) || 0,
        challengeCompleted:
          rawModes.challengeCompleted && typeof rawModes.challengeCompleted === 'object'
            ? rawModes.challengeCompleted
            : {},
        dailyCompletedDate: rawModes.dailyCompletedDate || null,
      },
    };
  } catch {
    return {
      levels: {},
      achievements: {},
      modes: {
        timeAttackBest: 0,
        endlessBestScore: 0,
        endlessBestStage: 0,
        challengeCompleted: {},
        dailyCompletedDate: null,
      },
    };
  }
}

export function saveModeProgress(updater) {
  const data = loadProgress();
  if (typeof updater === 'function') {
    data.modes = updater(data.modes) || data.modes;
  }
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage issues
  }
}

export function saveAchievements(achievementsMap) {
  const data = loadProgress();
  data.achievements = { ...data.achievements, ...(achievementsMap || {}) };
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage issues
  }
}

export function saveLevelCompletion(levelId, score, stars) {
  const data = loadProgress();
  const prev = data.levels[levelId] || { bestScore: 0, stars: 0, completed: false };
  data.levels[levelId] = {
    completed: true,
    bestScore: Math.max(prev.bestScore, score),
    stars: Math.max(prev.stars, stars),
  };
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage issues
  }
}
