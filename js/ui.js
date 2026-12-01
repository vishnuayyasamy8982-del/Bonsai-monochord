/**
 * ui.js
 * Manages HTML overlays (Main Menu, Level Select, Instructions, Settings,
 * Pause, Level Complete, Game Over), HUD bindings, and toast/tutorial banners.
 */

import { LEVELS } from './levels.js';
import { loadProgress } from './player.js';

const PREFS_KEY = 'bonsai_monochord_prefs_v1';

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
    document.getElementById('btn-play').addEventListener('click', () => {
      this.callbacks.onStartLevel(1);
    });
    document.getElementById('btn-levels').addEventListener('click', () => {
      this.renderLevelCards();
      this.showScreen('levels');
    });
    document.getElementById('btn-instructions').addEventListener('click', () => {
      this.showScreen('instructions');
    });
    document.getElementById('btn-settings').addEventListener('click', () => {
      this.returnScreenFromSettings = 'menu';
      this.showScreen('settings');
    });

    // Level Selection
    document.getElementById('btn-levels-back').addEventListener('click', () => {
      this.showScreen('menu');
    });

    // Instructions
    document.getElementById('btn-instructions-back').addEventListener('click', () => {
      this.showScreen('menu');
    });
    document.getElementById('btn-instructions-play').addEventListener('click', () => {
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
    document.getElementById('setting-master').addEventListener('input', (e) => {
      const val = Number(e.target.value) / 100;
      document.getElementById('val-master').textContent = `${e.target.value}%`;
      this.callbacks.onAudioChange({ master: val });
    });
    document.getElementById('setting-bgm').addEventListener('input', (e) => {
      const val = Number(e.target.value) / 100;
      document.getElementById('val-bgm').textContent = `${e.target.value}%`;
      this.callbacks.onAudioChange({ bgm: val });
    });
    document.getElementById('setting-sfx').addEventListener('input', (e) => {
      const val = Number(e.target.value) / 100;
      document.getElementById('val-sfx').textContent = `${e.target.value}%`;
      this.callbacks.onAudioChange({ sfx: val });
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
    document.getElementById('setting-master').value = Math.round(audio.master * 100);
    document.getElementById('val-master').textContent = `${Math.round(audio.master * 100)}%`;
    document.getElementById('setting-bgm').value = Math.round(audio.bgm * 100);
    document.getElementById('val-bgm').textContent = `${Math.round(audio.bgm * 100)}%`;
    document.getElementById('setting-sfx').value = Math.round(audio.sfx * 100);
    document.getElementById('val-sfx').textContent = `${Math.round(audio.sfx * 100)}%`;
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

  renderLevelCards() {
    const container = document.getElementById('level-cards-grid');
    const progress = loadProgress();
    container.innerHTML = '';

    LEVELS.forEach((lvl) => {
      const saved = progress.levels[lvl.id];
      const starsCount = saved ? saved.stars : 0;
      const starStr = '★'.repeat(starsCount) + '☆'.repeat(3 - starsCount);
      const targetsText = lvl.bells.map((b) => `${b.targetA}:${b.targetB}`).join(' & ');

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
            ${saved ? `<span class="meta-chip">Best: ${saved.bestScore}</span>` : ''}
          </div>
          <button class="menu-btn primary" data-level-id="${lvl.id}">
            <span>Play Level ${lvl.id}</span>
            <span class="btn-arrow">→</span>
          </button>
        </div>
      `;

      card.querySelector('button').addEventListener('click', () => {
        this.callbacks.onStartLevel(lvl.id);
      });
      container.appendChild(card);
    });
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
    shearsLeft,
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

    document.getElementById('hud-moves').textContent = String(movesLeft);
    document.getElementById('hud-shears').textContent = String(shearsLeft);

    const dots = '●'.repeat(integrity) + '○'.repeat(Math.max(0, maxIntegrity - integrity));
    const integEl = document.getElementById('hud-integrity');
    integEl.textContent = dots;
    integEl.style.color = integrity <= 1 ? 'var(--accent-danger)' : 'var(--accent-jade)';

    document.getElementById('btn-switch-bridge').disabled = bridgeCount <= 1;
    document.getElementById('btn-flip-bumper').disabled = !hasAdjustableBumper || movesLeft <= 0;

    const pruneBtn = document.getElementById('btn-prune-mode');
    pruneBtn.disabled = shearsLeft <= 0;
    pruneBtn.classList.toggle('active-mode', pruneMode);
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
    document.getElementById('complete-title').textContent = `${levelConfig.name} Harmonized!`;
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
