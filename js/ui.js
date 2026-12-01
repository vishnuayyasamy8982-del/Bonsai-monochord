/**
 * ui.js
 * Manages HTML overlays (Main Menu, Level Select, Instructions, Settings,
 * Pause, Level Complete, Game Over), HUD bindings, and toast/tutorial banners.
 */

import { LEVELS } from './levels.js';
import { loadProgress } from './player.js';
import { ACHIEVEMENTS } from './achievements.js';
import { GAME_MODES, getDailyChallengeKey } from './modes.js';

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
      modes: document.getElementById('screen-modes'),
      achievements: document.getElementById('screen-achievements'),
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
    document.getElementById('btn-modes').addEventListener('click', () => {
      clickSfx();
      this.renderGameModes();
      this.showScreen('modes');
    });
    document.getElementById('btn-modes-back').addEventListener('click', () => {
      clickSfx();
      this.showScreen('menu');
    });
    document.getElementById('btn-modes-return').addEventListener('click', () => {
      clickSfx();
      this.showScreen('menu');
    });
    document.getElementById('btn-achievements').addEventListener('click', () => {
      clickSfx();
      this.renderAchievements();
      this.showScreen('achievements');
    });
    document.getElementById('btn-achievements-back').addEventListener('click', () => {
      clickSfx();
      this.showScreen('menu');
    });
    document.getElementById('btn-achievements-return').addEventListener('click', () => {
      clickSfx();
      this.showScreen('menu');
    });
    document.getElementById('btn-achievement-close').addEventListener('click', () => {
      document.getElementById('achievement-popup').classList.add('hidden');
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
    document.getElementById('setting-bgm-enabled').addEventListener('change', (e) => {
      this.callbacks.onAudioChange({ bgmEnabled: e.target.checked });
    });
    document.getElementById('setting-sfx-enabled').addEventListener('change', (e) => {
      this.callbacks.onAudioChange({ sfxEnabled: e.target.checked });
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
    document.getElementById('btn-pu-freeze').addEventListener('click', () => {
      this.callbacks.onUsePowerUp?.('time_freeze');
    });
    document.getElementById('btn-pu-move').addEventListener('click', () => {
      this.callbacks.onUsePowerUp?.('extra_move');
    });
    document.getElementById('btn-pu-hint').addEventListener('click', () => {
      this.callbacks.onUsePowerUp?.('hint');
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
    document.getElementById('setting-bgm-enabled').checked = audio.bgmEnabled !== false;
    document.getElementById('setting-sfx-enabled').checked = audio.sfxEnabled !== false;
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
      const achCount = Object.keys(progress.achievements || {}).length;
      pill.textContent = `${completedCount} / ${LEVELS.length} Terraces • ${totalStars} ★ • ${achCount} / ${ACHIEVEMENTS.length} 🏆`;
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

  _isLevelUnlocked(levelId, progress) {
    if (levelId <= 1) return true;
    return Boolean(progress.levels[levelId - 1]?.completed || progress.levels[levelId]?.completed);
  }

  _buildLevelPreviewSvg(lvl, unlocked) {
    const skyTop = lvl.theme?.skyTop || '#16221c';
    const skyBottom = lvl.theme?.skyBottom || '#243a2e';
    const stone = lvl.theme?.terraceStone || '#2f4238';
    const accent = lvl.monochords?.[0]?.accentColor || '#e9c46a';
    const petal = lvl.theme?.petalColor || '#ffd6a5';
    const isDual = lvl.monochords.length > 1;
    const isBamboo = lvl.theme?.bonsaiStyle === 'bamboo-maze';

    return `
      <svg class="level-preview-svg ${unlocked ? '' : 'is-locked'}" viewBox="0 0 240 84" aria-hidden="true">
        <defs>
          <linearGradient id="lvl-bg-${lvl.id}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${skyTop}" />
            <stop offset="100%" stop-color="${skyBottom}" />
          </linearGradient>
        </defs>
        <rect width="240" height="84" rx="8" fill="url(#lvl-bg-${lvl.id})" />
        <rect x="0" y="64" width="240" height="20" fill="${stone}" opacity="0.9" />
        ${
          isBamboo
            ? `<rect x="26" y="14" width="4" height="50" fill="#4f772d" opacity="0.55" />
               <rect x="36" y="20" width="3" height="44" fill="#6a994e" opacity="0.45" />
               <rect x="204" y="12" width="4" height="52" fill="#4f772d" opacity="0.55" />`
            : `<circle cx="38" cy="36" r="14" fill="#2d6a4f" opacity="0.55" />
               <circle cx="50" cy="40" r="10" fill="#40916c" opacity="0.55" />
               <path d="M40 64 Q42 48 38 38" stroke="#6f4e37" stroke-width="3" fill="none" />`
        }
        <line x1="24" y1="64" x2="216" y2="64" stroke="${accent}" stroke-width="2" opacity="0.85" />
        ${
          isDual
            ? `<line x1="76" y1="64" x2="76" y2="28" stroke="${accent}" stroke-width="1.5" stroke-dasharray="3 2" />
               <line x1="76" y1="28" x2="104" y2="28" stroke="${accent}" stroke-width="1.5" stroke-dasharray="3 2" />
               <line x1="168" y1="64" x2="168" y2="26" stroke="#95d5b2" stroke-width="1.5" stroke-dasharray="3 2" />
               <line x1="168" y1="26" x2="136" y2="26" stroke="#95d5b2" stroke-width="1.5" stroke-dasharray="3 2" />
               <circle cx="104" cy="28" r="4" fill="${petal}" />
               <circle cx="136" cy="26" r="4" fill="#95d5b2" />`
            : `<line x1="92" y1="64" x2="92" y2="28" stroke="${accent}" stroke-width="1.5" stroke-dasharray="3 2" />
               <line x1="92" y1="28" x2="164" y2="28" stroke="${accent}" stroke-width="1.5" stroke-dasharray="3 2" />
               <circle cx="164" cy="28" r="4.5" fill="${petal}" />`
        }
        ${!unlocked ? `<rect width="240" height="84" rx="8" fill="rgba(10, 16, 13, 0.55)" />` : ''}
      </svg>
    `;
  }

  renderLevelCards() {
    const container = document.getElementById('level-cards-grid');
    const summaryBar = document.getElementById('levels-summary-bar');
    const progress = loadProgress();
    container.innerHTML = '';

    let completedCount = 0;
    let totalStars = 0;
    let totalBestScore = 0;
    const maxStars = LEVELS.length * 3;

    LEVELS.forEach((lvl, idx) => {
      const saved = progress.levels[lvl.id];
      const unlocked = this._isLevelUnlocked(lvl.id, progress);
      const starsCount = saved ? saved.stars : 0;
      if (saved?.completed) completedCount += 1;
      totalStars += starsCount;
      totalBestScore += saved?.bestScore || 0;

      const starHtml =
        `<span class="star-filled">${'★'.repeat(starsCount)}</span>` +
        `<span class="star-empty">${'☆'.repeat(3 - starsCount)}</span>`;
      const targetsText = lvl.bells.map((b) => `${b.targetA}:${b.targetB}`).join(' & ');
      const statusLabel = !unlocked
        ? '🔒 Locked'
        : saved?.completed
        ? '✓ Harmonized'
        : '● Ready';
      const diffKey = lvl.difficulty.toLowerCase();

      const card = document.createElement('div');
      card.className = `level-card ${unlocked ? 'is-unlocked' : 'is-locked'} ${saved?.completed ? 'is-completed' : ''}`;
      card.style.animationDelay = `${idx * 55}ms`;
      card.innerHTML = `
        <div class="level-card-head">
          <div class="level-card-top">
            <span class="level-badge">Level ${lvl.id}</span>
            <span class="diff-badge diff-${diffKey}">${lvl.difficulty}</span>
          </div>
          <span class="level-stars" title="Best Rating: ${starsCount}/3">${starHtml}</span>
        </div>
        <div class="level-preview-wrap">
          ${this._buildLevelPreviewSvg(lvl, unlocked)}
        </div>
        <div class="level-card-body">
          <h3>${lvl.name}</h3>
          <p>${unlocked ? lvl.description : `Complete Level ${lvl.id - 1} to unlock this bonsai terrace.`}</p>
        </div>
        <div class="level-card-foot">
          <div class="level-meta">
            <span class="meta-chip">Ratios: ${targetsText}</span>
            <span class="meta-chip">Time: ${lvl.timeLimit}s</span>
            <span class="meta-chip">Moves: ${lvl.moves}</span>
            <span class="meta-chip ${saved?.completed ? 'chip-done' : !unlocked ? 'chip-locked' : ''}">${statusLabel}</span>
            ${saved ? `<span class="meta-chip chip-score">Best: ${saved.bestScore}</span>` : ''}
          </div>
          <button class="menu-btn ${unlocked ? 'primary' : 'locked-btn'}" data-level-id="${lvl.id}" ${unlocked ? '' : 'disabled'}>
            <span>${!unlocked ? `Locked` : saved?.completed ? `Replay Level ${lvl.id}` : `Play Level ${lvl.id}`}</span>
            <span class="btn-arrow">${unlocked ? '→' : '🔒'}</span>
          </button>
        </div>
      `;

      const btn = card.querySelector('button');
      if (unlocked) {
        btn.addEventListener('click', () => {
          if (this.callbacks.onUiClick) this.callbacks.onUiClick();
          this.callbacks.onStartLevel(lvl.id);
        });
      }
      container.appendChild(card);
    });

    const progressPct = Math.round((completedCount / LEVELS.length) * 100);
    if (summaryBar) {
      summaryBar.innerHTML = `
        <div class="summary-metrics">
          <span>Terraces Completed: <strong>${completedCount} / ${LEVELS.length}</strong></span>
          <span>Stars Earned: <strong>${totalStars} / ${maxStars} ★</strong></span>
          <span>Progress: <strong>${progressPct}%</strong></span>
          <span>Combined Best: <strong>${totalBestScore}</strong></span>
        </div>
        <div class="levels-progress-track" aria-label="Overall Progress ${progressPct}%">
          <div class="levels-progress-fill" style="width: ${progressPct}%"></div>
        </div>
      `;
    }
  }

  renderAchievements() {
    const grid = document.getElementById('achievements-grid');
    const summaryBar = document.getElementById('achievements-summary-bar');
    const progress = loadProgress();
    const unlockedMap = progress.achievements || {};
    grid.innerHTML = '';

    let unlockedCount = 0;
    let totalStars = 0;
    LEVELS.forEach((lvl) => {
      totalStars += progress.levels[lvl.id]?.stars || 0;
    });

    ACHIEVEMENTS.forEach((ach, idx) => {
      const isUnlocked = Boolean(unlockedMap[ach.id]);
      if (isUnlocked) unlockedCount += 1;

      const card = document.createElement('div');
      card.className = `achievement-card ${isUnlocked ? 'is-unlocked' : 'is-locked'}`;
      card.style.animationDelay = `${idx * 45}ms`;
      card.innerHTML = `
        <div class="achievement-icon-wrap">${isUnlocked ? ach.icon : '🔒'}</div>
        <div class="achievement-card-body">
          <div class="achievement-card-head">
            <h3>${ach.name}</h3>
            <span class="meta-chip ${isUnlocked ? 'chip-done' : 'chip-locked'}">${isUnlocked ? '✓ Unlocked' : 'Locked'}</span>
          </div>
          <p>${ach.description}</p>
        </div>
      `;
      grid.appendChild(card);
    });

    const pct = Math.round((unlockedCount / ACHIEVEMENTS.length) * 100);
    if (summaryBar) {
      summaryBar.innerHTML = `
        <div class="summary-metrics">
          <span>Achievements: <strong>${unlockedCount} / ${ACHIEVEMENTS.length} 🏆</strong></span>
          <span>Total Stars: <strong>${totalStars} / ${LEVELS.length * 3} ★</strong></span>
          <span>Completion: <strong>${pct}%</strong></span>
        </div>
        <div class="levels-progress-track" aria-label="Achievement Progress ${pct}%">
          <div class="levels-progress-fill" style="width: ${pct}%"></div>
        </div>
      `;
    }
  }

  showAchievementPopup(newlyUnlocked) {
    if (!newlyUnlocked || newlyUnlocked.length === 0) return;
    const popup = document.getElementById('achievement-popup');
    const iconEl = document.getElementById('achievement-popup-icon');
    const nameEl = document.getElementById('achievement-popup-name');
    const descEl = document.getElementById('achievement-popup-desc');
    const particlesEl = document.getElementById('achievement-popup-particles');

    const first = newlyUnlocked[0];
    const extraCount = newlyUnlocked.length - 1;
    iconEl.textContent = first.icon;
    nameEl.textContent = extraCount > 0 ? `${first.name} (+${extraCount} more)` : first.name;
    descEl.textContent = first.description;

    if (particlesEl) {
      particlesEl.innerHTML = '';
      for (let i = 0; i < 10; i++) {
        const dot = document.createElement('span');
        dot.className = 'ach-particle';
        dot.style.left = `${10 + i * 8}%`;
        dot.style.animationDelay = `${i * 40}ms`;
        particlesEl.appendChild(dot);
      }
    }

    popup.classList.remove('hidden');
    clearTimeout(this._achPopupTimer);
    this._achPopupTimer = setTimeout(() => {
      popup.classList.add('hidden');
    }, 5500);
  }

  renderGameModes() {
    const grid = document.getElementById('modes-grid');
    if (!grid) return;
    const progress = loadProgress();
    const modes = progress.modes || {};
    const todayKey = getDailyChallengeKey();
    grid.innerHTML = '';

    GAME_MODES.forEach((mode, idx) => {
      let statusText = 'Ready';
      if (mode.id === 'classic') {
        const done = Object.values(progress.levels || {}).filter((l) => l?.completed).length;
        statusText = `${done} / ${LEVELS.length} Terraces`;
      } else if (mode.id === 'time_attack') {
        statusText = modes.timeAttackBest > 0 ? `Best: ${modes.timeAttackBest}` : 'Unplayed';
      } else if (mode.id === 'endless') {
        statusText = modes.endlessBestStage > 0 ? `Best Stage ${modes.endlessBestStage} (${modes.endlessBestScore})` : 'Unplayed';
      } else if (mode.id === 'challenge') {
        const count = Object.keys(modes.challengeCompleted || {}).length;
        statusText = `${count} Completed`;
      } else if (mode.id === 'daily') {
        statusText = modes.dailyCompletedDate === todayKey ? '✓ Today Completed' : `Today: ${todayKey}`;
      }

      const card = document.createElement('div');
      card.className = 'level-card is-unlocked';
      card.style.animationDelay = `${idx * 45}ms`;
      card.innerHTML = `
        <div class="level-card-head">
          <span class="level-badge">${mode.difficulty}</span>
          <span class="meta-chip">${statusText}</span>
        </div>
        <div class="level-card-body">
          <h3>${mode.name}</h3>
          <p>${mode.description}</p>
        </div>
        <div class="level-card-foot">
          <button class="menu-btn primary" data-mode-id="${mode.id}">
            <span>Play ${mode.name}</span>
            <span class="btn-arrow">→</span>
          </button>
        </div>
      `;
      card.querySelector('button').addEventListener('click', () => {
        if (this.callbacks.onUiClick) this.callbacks.onUiClick();
        if (mode.id === 'classic') {
          this.renderLevelCards();
          this.showScreen('levels');
        } else {
          this.callbacks.onStartMode?.(mode.id);
        }
      });
      grid.appendChild(card);
    });
  }

  updatePowerUpButtons(usedMap = {}) {
    const f = document.getElementById('btn-pu-freeze');
    const m = document.getElementById('btn-pu-move');
    const h = document.getElementById('btn-pu-hint');
    if (f) f.disabled = Boolean(usedMap.time_freeze);
    if (m) m.disabled = Boolean(usedMap.extra_move);
    if (h) h.disabled = Boolean(usedMap.hint);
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
