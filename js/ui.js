/**
 * ui.js
 * Manages HTML overlays (Main Menu, Level Select, Instructions, Settings,
 * Pause, Level Complete, Game Over), HUD bindings, and toast/tutorial banners.
 */

import { LEVELS } from './levels.js';
import { loadProgress } from './player.js';

const PREFS_KEY = 'bonsai_monochord_prefs_v1';

const AUDIO_SLIDERS = [
  { key: 'master', inputId: 'setting-master', labelId: 'val-master' },
  { key: 'bgm', inputId: 'setting-bgm', labelId: 'val-bgm' },
  { key: 'sfx', inputId: 'setting-sfx', labelId: 'val-sfx' },
];

export class UIController {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.prefs = this._loadPrefs();
    this.toastTimer = null;
    this.returnScreenFromSettings = 'menu';
    this.activeScreen = 'menu';

    this.screens = {
      menu: document.getElementById('screen-menu'),
      levels: document.getElementById('screen-levels'),
      instructions: document.getElementById('screen-instructions'),
      settings: document.getElementById('screen-settings'),
      pause: document.getElementById('screen-pause'),
      complete: document.getElementById('screen-complete'),
      gameover: document.getElementById('screen-gameover'),
    };

    this.hudTop = document.getElementById('hud-top');
    this.hudBottom = document.getElementById('hud-bottom');
    this.toastEl = document.getElementById('feedback-toast');
    this.tutorialBanner = document.getElementById('tutorial-banner');
    this.tutorialBadge = document.getElementById('tutorial-step-badge');
    this.tutorialText = document.getElementById('tutorial-text');

    this._bindEvents();
    this._syncSettingsUI();
    this.refreshMenuInfo();
  }

  _loadPrefs() {
    const defaults = { showSightline: true, reducedMotion: false };
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
    } catch {
      return defaults;
    }
  }

  _savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      // Ignore storage errors
    }
  }

  _bindEvents() {
    // Main Menu
    const clickSfx = () => {
      if (this.callbacks.onUiClick) this.callbacks.onUiClick();
    };

    document.getElementById('btn-play').addEventListener('click', () => {
      clickSfx();
      const targetId = this._getRecommendedLevelId();
      this.callbacks.onStartLevel(targetId);
    });
    document.getElementById('btn-levels').addEventListener('click', () => {
      clickSfx();
      this.renderLevelCards();
      this.showScreen('levels');
    });
    document.getElementById('btn-instructions').addEventListener('click', () => {
      clickSfx();
      this.showScreen('instructions');
    });
    document.getElementById('btn-settings').addEventListener('click', () => {
      clickSfx();
      this.returnScreenFromSettings = 'menu';
      this.showScreen('settings');
    });

    // Level Selection
    document.getElementById('btn-levels-back').addEventListener('click', () => {
      clickSfx();
      this.showScreen('menu');
    });
    document.getElementById('btn-levels-return').addEventListener('click', () => {
      clickSfx();
      this.showScreen('menu');
    });

    // Instructions
    document.getElementById('btn-instructions-back').addEventListener('click', () => {
      clickSfx();
      this.showScreen('menu');
    });
    document.getElementById('btn-instructions-return').addEventListener('click', () => {
      clickSfx();
      this.showScreen('menu');
    });
    document.getElementById('btn-instructions-play').addEventListener('click', () => {
      clickSfx();
      this.callbacks.onStartLevel(1);
    });

    // Settings
    const closeSettings = () => {
      this.showScreen(this.returnScreenFromSettings);
    };
    document.getElementById('btn-settings-back').addEventListener('click', closeSettings);
    document.getElementById('btn-settings-done').addEventListener('click', closeSettings);

    document.getElementById('setting-mute').addEventListener('change', (e) => {
      this.callbacks.onAudioChange({ muted: e.target.checked });
      this.updateMuteButton(e.target.checked);
    });
    AUDIO_SLIDERS.forEach(({ key, inputId, labelId }) => {
      document.getElementById(inputId).addEventListener('input', (e) => {
        const val = Number(e.target.value) / 100;
        document.getElementById(labelId).textContent = `${e.target.value}%`;
        this.callbacks.onAudioChange({ [key]: val });
      });
    });
    document.getElementById('setting-guide-line').addEventListener('change', (e) => {
      this.prefs.showSightline = e.target.checked;
      this._savePrefs();
    });
    document.getElementById('setting-reduced-motion').addEventListener('change', (e) => {
      this.prefs.reducedMotion = e.target.checked;
      this._savePrefs();
    });

    // HUD buttons
    document.getElementById('btn-hud-mute').addEventListener('click', () => {
      const muted = this.callbacks.onToggleMute();
      this.updateMuteButton(muted);
      document.getElementById('setting-mute').checked = muted;
    });
    document.getElementById('btn-hud-restart').addEventListener('click', () => {
      this.callbacks.onRestart();
    });
    document.getElementById('btn-hud-pause').addEventListener('click', () => {
      this.callbacks.onTogglePause();
    });

    // Bottom action bar
    document.getElementById('btn-pluck').addEventListener('click', () => {
      this.callbacks.onPluck();
    });
    document.getElementById('btn-switch-bridge').addEventListener('click', () => {
      this.callbacks.onSwitchBridge();
    });
    document.getElementById('btn-flip-bumper').addEventListener('click', () => {
      this.callbacks.onFlipBumper();
    });
    document.getElementById('btn-prune-mode').addEventListener('click', () => {
      this.callbacks.onTogglePruneMode();
    });

    // Pause overlay
    document.getElementById('btn-resume').addEventListener('click', () => {
      this.callbacks.onTogglePause();
    });
    document.getElementById('btn-pause-restart').addEventListener('click', () => {
      this.callbacks.onRestart();
    });
    document.getElementById('btn-pause-settings').addEventListener('click', () => {
      this.returnScreenFromSettings = 'pause';
      this.showScreen('settings');
    });
    document.getElementById('btn-pause-menu').addEventListener('click', () => {
      this.callbacks.onQuitToMenu();
    });

    // Complete overlay
    document.getElementById('btn-next-level').addEventListener('click', () => {
      this.callbacks.onNextLevel();
    });
    document.getElementById('btn-complete-replay').addEventListener('click', () => {
      this.callbacks.onRestart();
    });
    document.getElementById('btn-complete-menu').addEventListener('click', () => {
      this.callbacks.onQuitToMenu();
    });

    // Game Over overlay
    document.getElementById('btn-gameover-restart').addEventListener('click', () => {
      this.callbacks.onRestart();
    });
    document.getElementById('btn-gameover-levels').addEventListener('click', () => {
      this.callbacks.onQuitToMenu();
      this.renderLevelCards();
      this.showScreen('levels');
    });
    document.getElementById('btn-gameover-menu').addEventListener('click', () => {
      this.callbacks.onQuitToMenu();
    });
  }

  _syncSettingsUI() {
    const audio = this.callbacks.getAudioSettings();
    document.getElementById('setting-mute').checked = audio.muted;
    AUDIO_SLIDERS.forEach(({ key, inputId, labelId }) => {
      const pct = Math.round(audio[key] * 100);
      document.getElementById(inputId).value = pct;
      document.getElementById(labelId).textContent = `${pct}%`;
    });
    document.getElementById('setting-guide-line').checked = this.prefs.showSightline;
    document.getElementById('setting-reduced-motion').checked = this.prefs.reducedMotion;
    this.updateMuteButton(audio.muted);
  }

  updateMuteButton(muted) {
    document.getElementById('btn-hud-mute').textContent = muted ? '🔇' : '🔊';
  }

  showScreen(name) {
    this.activeScreen = name;
    Object.entries(this.screens).forEach(([key, el]) => {
      if (key === name) el.classList.add('active');
      else el.classList.remove('active');
    });
  }

  setHudVisible(visible) {
    if (visible) {
      this.hudTop.classList.remove('hidden');
      this.hudBottom.classList.remove('hidden');
    } else {
      this.hudTop.classList.add('hidden');
      this.hudBottom.classList.add('hidden');
      this.tutorialBanner.classList.add('hidden');
    }
  }

  _getRecommendedLevelId() {
    const progress = loadProgress();
    for (let i = 0; i < LEVELS.length; i++) {
      if (!progress.levels[LEVELS[i].id]?.completed) {
        return LEVELS[i].id;
      }
    }
    return 1;
  }

  refreshMenuInfo() {
    const progress = loadProgress();
    let completedCount = 0;
    let totalStars = 0;
    LEVELS.forEach((lvl) => {
      const saved = progress.levels[lvl.id];
      if (saved?.completed) completedCount += 1;
      totalStars += saved?.stars || 0;
    });

    const pill = document.getElementById('menu-progress-pill');
    if (pill) {
      pill.textContent = `${completedCount} / ${LEVELS.length} Terraces • ${totalStars} ★`;
    }

    const sub = document.getElementById('btn-play-sub');
    if (sub) {
      const recId = this._getRecommendedLevelId();
      const recLevel = LEVELS.find((l) => l.id === recId) || LEVELS[0];
      sub.textContent =
        recId > 1
          ? `Continue Level ${recLevel.id} — ${recLevel.name}`
          : `Begin Level ${recLevel.id} — ${recLevel.name}`;
    }
  }

  renderLevelCards() {
    const container = document.getElementById('level-cards-grid');
    const summaryBar = document.getElementById('levels-summary-bar');
    const progress = loadProgress();
    container.innerHTML = '';

    let completedCount = 0;
    let totalStars = 0;
    let totalBestScore = 0;

    LEVELS.forEach((lvl) => {
      const saved = progress.levels[lvl.id];
      const starsCount = saved ? saved.stars : 0;
      if (saved?.completed) completedCount += 1;
      totalStars += starsCount;
      totalBestScore += saved?.bestScore || 0;

      const starStr = '★'.repeat(starsCount) + '☆'.repeat(3 - starsCount);
      const targetsText = lvl.bells.map((b) => `${b.targetA}:${b.targetB}`).join(' & ');
      const statusLabel = saved?.completed ? 'Harmonized' : 'Unexplored';

      const card = document.createElement('div');
      card.className = 'level-card';
      card.innerHTML = `
        <div>
          <div class="level-card-top">
            <span class="level-badge">Level ${lvl.id} • ${lvl.difficulty}</span>
            <span class="level-stars" title="Best Rating">${starStr}</span>
          </div>
          <h3>${lvl.name}</h3>
          <p>${lvl.description}</p>
        </div>
        <div>
          <div class="level-meta" style="margin-bottom: 12px;">
            <span class="meta-chip">Ratios: ${targetsText}</span>
            <span class="meta-chip">Time: ${lvl.timeLimit}s</span>
            <span class="meta-chip">Moves: ${lvl.moves}</span>
            <span class="meta-chip">${statusLabel}</span>
            ${saved ? `<span class="meta-chip">Best: ${saved.bestScore}</span>` : ''}
          </div>
          <button class="menu-btn primary" data-level-id="${lvl.id}">
            <span>Play Level ${lvl.id}</span>
            <span class="btn-arrow">→</span>
          </button>
        </div>
      `;

      card.querySelector('button').addEventListener('click', () => {
        if (this.callbacks.onUiClick) this.callbacks.onUiClick();
        this.callbacks.onStartLevel(lvl.id);
      });
      container.appendChild(card);
    });

    if (summaryBar) {
      summaryBar.innerHTML = `
        <span>Terraces Completed: <strong>${completedCount} / ${LEVELS.length}</strong></span>
        <span>•</span>
        <span>Stars Earned: <strong>${totalStars} / ${LEVELS.length * 3} ★</strong></span>
        <span>•</span>
        <span>Combined Best Score: <strong>${totalBestScore}</strong></span>
      `;
    }
  }

  updateHud({
    levelConfig,
    targetRatioText,
    currentRatioText,
    ratioMatches,
    harmonizedCount,
    totalBells,
    score,
    timeRemaining,
    movesLeft,
    maxMoves,
    shearsLeft,
    maxShears,
    integrity,
    maxIntegrity,
    bridgeCount,
    hasAdjustableBumper,
    pruneMode,
  }) {
    document.getElementById('hud-level-name').textContent = `L${levelConfig.id}: ${levelConfig.name}`;
    document.getElementById('hud-target-ratio').textContent = targetRatioText;

    const curEl = document.getElementById('hud-current-ratio');
    curEl.textContent = currentRatioText;
    curEl.classList.toggle('mismatch', !ratioMatches && currentRatioText !== '—');

    document.getElementById('hud-progress-text').textContent = `${harmonizedCount} / ${totalBells}`;
    const pct = totalBells > 0 ? Math.round((harmonizedCount / totalBells) * 100) : 0;
    document.getElementById('hud-progress-bar').style.width = `${pct}%`;

    document.getElementById('hud-score').textContent = String(score);

    const mins = Math.floor(Math.max(0, timeRemaining) / 60);
    const secs = Math.floor(Math.max(0, timeRemaining) % 60);
    document.getElementById('hud-timer').textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    document.getElementById('hud-timer-pill').classList.toggle('warning', timeRemaining <= 15);

    const safeMoves = Math.max(0, movesLeft);
    const safeShears = Math.max(0, shearsLeft);
    const safeIntegrity = Math.max(0, integrity);

    const movesEl = document.getElementById('hud-moves');
    const nextMovesText = `${safeMoves} / ${maxMoves}`;
    const movesChanged = movesEl.textContent !== '' && movesEl.textContent !== nextMovesText;
    movesEl.textContent = nextMovesText;
    const movesPill = document.getElementById('hud-moves-pill');
    movesPill.classList.toggle('warning', safeMoves > 0 && safeMoves <= 3);
    movesPill.classList.toggle('depleted', safeMoves === 0);
    if (movesChanged && safeMoves < maxMoves) {
      this._flashResourcePill(movesPill);
    }

    const shearsEl = document.getElementById('hud-shears');
    const nextShearsText = `${safeShears} / ${maxShears}`;
    const shearsChanged = shearsEl.textContent !== '' && shearsEl.textContent !== nextShearsText;
    shearsEl.textContent = nextShearsText;
    const shearsPill = document.getElementById('hud-shears-pill');
    shearsPill.classList.toggle('depleted', safeShears === 0);
    if (shearsChanged && safeShears < maxShears) {
      this._flashResourcePill(shearsPill);
    }

    const dots = '●'.repeat(safeIntegrity) + '○'.repeat(Math.max(0, maxIntegrity - safeIntegrity));
    const integEl = document.getElementById('hud-integrity');
    integEl.textContent = dots;
    integEl.style.color = safeIntegrity <= 1 ? 'var(--accent-danger)' : 'var(--accent-jade)';
    document.getElementById('hud-integrity-pill').classList.toggle('warning', safeIntegrity <= 1);

    document.getElementById('btn-switch-bridge').disabled = bridgeCount <= 1;
    document.getElementById('btn-flip-bumper').disabled = !hasAdjustableBumper || safeMoves <= 0;

    const pruneBtn = document.getElementById('btn-prune-mode');
    pruneBtn.disabled = safeShears <= 0;
    pruneBtn.classList.toggle('active-mode', pruneMode);
  }

  _flashResourcePill(el) {
    el.classList.remove('resource-spent');
    void el.offsetWidth;
    el.classList.add('resource-spent');
  }

  updateTutorialBanner(badge, text) {
    if (!text) {
      this.tutorialBanner.classList.add('hidden');
      return;
    }
    this.tutorialBanner.classList.remove('hidden');
    this.tutorialBadge.textContent = badge;
    this.tutorialText.textContent = text;
  }

  showToast(message, type = 'info', durationMs = 2400) {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastEl.textContent = message;
    this.toastEl.className = `feedback-toast ${type}`;
    this.toastEl.classList.remove('hidden');
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, durationMs);
  }

  showLevelComplete({ levelConfig, breakdown, stars, hasNextLevel }) {
    const titleEl = document.getElementById('complete-title');
    titleEl.textContent = hasNextLevel
      ? `${levelConfig.name} Harmonized!`
      : `Grand Master Harmony Achieved!`;
    document.getElementById('complete-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);

    const box = document.getElementById('complete-breakdown');
    box.innerHTML = `
      <div class="breakdown-row"><span>Harmony Clear Bonus</span><span class="mono">+${breakdown.base}</span></div>
      <div class="breakdown-row"><span>Remaining Moves (${breakdown.movesLeft} × 35)</span><span class="mono">+${breakdown.movesBonus}</span></div>
      <div class="breakdown-row"><span>Unused Prune Shears (${breakdown.shearsLeft} × 75)</span><span class="mono">+${breakdown.shearsBonus}</span></div>
      <div class="breakdown-row"><span>Time Bonus (${breakdown.timeLeft}s × 5)</span><span class="mono">+${breakdown.timeBonus}</span></div>
      <div class="breakdown-row total"><span>Total Terrace Score</span><span class="mono">${breakdown.total}</span></div>
    `;

    const nextBtn = document.getElementById('btn-next-level');
    nextBtn.classList.toggle('hidden', !hasNextLevel);

    this.showScreen('complete');
  }

  showGameOver(reason) {
    document.getElementById('gameover-reason').textContent = reason;
    this.showScreen('gameover');
  }
}
