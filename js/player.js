/**
 * player.js
 * Manages player resources (moves, shears, string integrity, score),
 * active bridge selection, prune mode toggle, and progress persistence.
 */

const PROGRESS_KEY = 'bonsai_monochord_progress_v1';

export class PlayerState {
  constructor() {
    this.movesLeft = 0;
    this.shearsLeft = 0;
    this.integrity = 3;
    this.maxIntegrity = 3;
    this.score = 0;
    this.movesUsed = 0;
    this.activeBridgeIndex = 0;
    this.pruneMode = false;
  }

  resetForLevel(levelConfig) {
    this.movesLeft = levelConfig.moves;
    this.shearsLeft = levelConfig.shears;
    this.integrity = levelConfig.integrity;
    this.maxIntegrity = levelConfig.integrity;
    this.score = 0;
    this.movesUsed = 0;
    this.activeBridgeIndex = 0;
    this.pruneMode = false;
  }

  canAffordMove(cost = 1) {
    return this.movesLeft >= cost;
  }

  spendMoves(cost = 1) {
    if (cost <= 0) return true;
    if (this.movesLeft < cost) return false;
    this.movesLeft -= cost;
    this.movesUsed += cost;
    return true;
  }

  canPrune() {
    return this.shearsLeft > 0;
  }

  spendShear() {
    if (this.shearsLeft <= 0) return false;
    this.shearsLeft -= 1;
    this.score += 50;
    return true;
  }

  damageIntegrity() {
    this.integrity = Math.max(0, this.integrity - 1);
    return this.integrity;
  }

  addScore(points) {
    this.score += Math.max(0, Math.round(points));
  }
}

export function loadProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    return raw ? JSON.parse(raw) : { levels: {} };
  } catch {
    return { levels: {} };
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
