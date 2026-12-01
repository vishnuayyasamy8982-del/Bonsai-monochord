/**
 * game.js
 * Main Game Engine for G1475: Bonsai Monochord.
 * Coordinates state machine, level lifecycle, bonsai terrace rendering,
 * input handling (mouse + keyboard), particles, collisions, and HUD sync.
 */

import {
  CANVAS_W,
  CANVAS_H,
  clamp,
  gridToWorld,
  isPointInsidePlayfield,
  buildCollisionLookup,
  evaluateDivisionResult,
  traceHarmonicPath,
} from './physics.js';
import { Monochord } from './monochord.js';
import { Bridge } from './bridge.js';
import { BumperWall, BranchKnot, TargetBell } from './obstacles.js';
import { LEVELS, getLevelConfig } from './levels.js';
import { PlayerState, saveLevelCompletion, loadProgress, saveAchievements, saveModeProgress } from './player.js';
import { evaluateAchievements } from './achievements.js';
import { getDailyChallengeKey, getDailyLevelIndex } from './modes.js';
import { AudioEngine } from './audio.js';
import { UIController } from './ui.js';
import { TerraceRenderer } from './renderer.js';

export const GAME_STATES = {
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  LEVEL_COMPLETE: 'LEVEL_COMPLETE',
  GAME_OVER: 'GAME_OVER',
};

const VALID_TRANSITIONS = {
  [GAME_STATES.MENU]: new Set([GAME_STATES.PLAYING, GAME_STATES.MENU]),
  [GAME_STATES.PLAYING]: new Set([
    GAME_STATES.PLAYING,
    GAME_STATES.PAUSED,
    GAME_STATES.LEVEL_COMPLETE,
    GAME_STATES.GAME_OVER,
    GAME_STATES.MENU,
  ]),
  [GAME_STATES.PAUSED]: new Set([
    GAME_STATES.PLAYING,
    GAME_STATES.MENU,
  ]),
  [GAME_STATES.LEVEL_COMPLETE]: new Set([
    GAME_STATES.PLAYING,
    GAME_STATES.MENU,
  ]),
  [GAME_STATES.GAME_OVER]: new Set([
    GAME_STATES.PLAYING,
    GAME_STATES.MENU,
  ]),
};

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.1;
const MAX_SUBSTEPS = 6;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new TerraceRenderer(canvas);
    this.state = GAME_STATES.MENU;

    this.audio = new AudioEngine();
    this.player = new PlayerState();

    this.currentLevelId = 1;
    this.levelConfig = LEVELS[0];
    this.timeRemaining = 120;

    this.monochords = [];
    this.bridges = [];
    this.bumpers = [];
    this.knots = [];
    this.bells = [];

    this.dragBridge = null;
    this.elapsed = 0;
    this.lastFrameTime = 0;
    this._lastKeyMoveTime = 0;
    this._accumulator = 0;
    this._rafId = null;
    this._running = false;

    // Reusable caches and pre-bound objects to avoid per-frame GC allocations
    this._sightlineCache = new Map();
    this._collisionLookup = null;
    this._monochordCallbacks = {
      onBounce: (_bumper, col, row) => {
        this.audio.playBounce();
        this._spawnGridParticles(col, row, '#e9c46a', 10);
        this._spawnGridParticles(col, row, '#95d5b2', 6);
      },
    };
    this._hudSnapshot = {
      levelConfig: null,
      targetRatioText: '',
      currentRatioText: '—',
      ratioMatches: false,
      harmonizedCount: 0,
      totalBells: 0,
      score: 0,
      timeRemaining: 0,
      movesLeft: 0,
      maxMoves: 0,
      shearsLeft: 0,
      maxShears: 0,
      integrity: 3,
      maxIntegrity: 3,
      bridgeCount: 1,
      hasAdjustableBumper: false,
      pruneMode: false,
    };

    this.ui = new UIController({
      onStartLevel: (id) => this.startLevel(id),
      onStartMode: (modeId) => this.startMode(modeId),
      onUsePowerUp: (type) => this.usePowerUp(type),
      onRestart: () => this.restartLevel(),
      onNextLevel: () => this.startLevel(this.currentLevelId + 1),
      onQuitToMenu: () => this.quitToMenu(),
      onTogglePause: () => this.togglePause(),
      onPluck: () => this.pluckActiveString(),
      onSwitchBridge: () => this.switchActiveBridge(),
      onFlipBumper: () => this.flipNearestAdjustableBumper(),
      onTogglePruneMode: () => this.togglePruneMode(),
      onToggleMute: () => this.audio.toggleMute(),
      onAudioChange: (partial) => this.audio.updateSettings(partial),
      onUiClick: () => this.audio.playUiClick(),
      getAudioSettings: () => this.audio.settings,
    });

    this._bindCanvasEvents();
    this._bindKeyboardEvents();
    this._bindVisibilityEvents();
    this._loadPreviewScene(1);
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._scheduleNextFrame();
  }

  stop() {
    this._running = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _scheduleNextFrame() {
    if (!this._running || this._rafId !== null) return;
    this.lastFrameTime = performance.now();
    this._accumulator = 0;

    const loop = (now) => {
      if (!this._running) {
        this._rafId = null;
        return;
      }
      const rawDt = clamp((now - this.lastFrameTime) / 1000, 0, MAX_FRAME_DT);
      this.lastFrameTime = now;

      this._accumulator += rawDt;
      let steps = 0;
      while (this._accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
        this._stepSimulation(FIXED_DT);
        this._accumulator -= FIXED_DT;
        steps += 1;
      }
      // Prevent spiral of death if tab lagged
      if (steps >= MAX_SUBSTEPS) {
        this._accumulator = 0;
      }

      // Visual ambience & interpolation update with smooth frame delta
      this.update(rawDt);
      this.render();
      this._rafId = requestAnimationFrame(loop);
    };

    this._rafId = requestAnimationFrame(loop);
  }

  _transitionState(nextState) {
    const allowed = VALID_TRANSITIONS[this.state];
    if (allowed && !allowed.has(nextState)) {
      return false;
    }

    if (nextState !== GAME_STATES.PLAYING) {
      this._cancelActiveDrag();
    }

    this.state = nextState;
    return true;
  }

  _loadPreviewScene(levelId) {
    this.levelConfig = getLevelConfig(levelId);
    this._buildEntities(this.levelConfig);
  }

  startMode(modeId) {
    this.endlessStage = 1;
    if (modeId === 'time_attack') {
      this.startLevel(1, { mode: 'time_attack', timeLimit: 45 });
    } else if (modeId === 'endless') {
      this.startLevel(1, { mode: 'endless', endlessStage: 1 });
    } else if (modeId === 'challenge') {
      this.startLevel(4, { mode: 'challenge', moves: 14, timeLimit: 60 });
    } else if (modeId === 'daily') {
      const idx = getDailyLevelIndex(new Date(), LEVELS.length);
      this.startLevel(LEVELS[idx].id, { mode: 'daily' });
    } else {
      this.startLevel(1);
    }
  }

  usePowerUp(type) {
    if (this.state !== GAME_STATES.PLAYING) return;
    if (this.powerUpsUsed?.[type]) return;
    this.powerUpsUsed = { ...(this.powerUpsUsed || {}), [type]: true };
    this.ui.updatePowerUpButtons(this.powerUpsUsed);
    if (type === 'time_freeze') {
      this.timeFreezeRemaining = 10;
      this.ui.showToast('Time Frozen for 10s!', 'success', 2000);
    } else if (type === 'extra_move') {
      this.player.movesLeft += 3;
      this._syncHud();
      this.ui.showToast('+3 Extra Moves granted!', 'success', 2000);
    } else if (type === 'hint') {
      const ratios = this.levelConfig.bells.map((b) => `${b.targetA}:${b.targetB}`).join(' & ');
      this.ui.showToast(`Hint: Align bridge & bumpers for ratio ${ratios}.`, 'info', 3500);
    }
  }

  startLevel(levelId, modeOptions = null) {
    this.currentLevelId = levelId;
    this.activeMode = modeOptions?.mode || 'classic';
    this.powerUpsUsed = {};
    this.timeFreezeRemaining = 0;
    const baseCfg = getLevelConfig(levelId);
    this.levelConfig = modeOptions
      ? {
          ...baseCfg,
          timeLimit: modeOptions.timeLimit ?? baseCfg.timeLimit,
          moves: modeOptions.moves ?? baseCfg.moves,
        }
      : baseCfg;
    this.player.resetForLevel(this.levelConfig);
    this.timeRemaining = this.levelConfig.timeLimit;
    this.renderer.resetParticles();
    this.dragBridge = null;
    this._accumulator = 0;

    this._buildEntities(this.levelConfig);

    this._transitionState(GAME_STATES.PLAYING);
    this.ui.showScreen('none');
    this.ui.setHudVisible(true);
    this.ui.updatePowerUpButtons(this.powerUpsUsed);
    this.audio.setMusicTrack(`level${levelId}`);
    this.audio.startBgm(`level${levelId}`);
    this._syncHud();

    if (this.levelConfig.guided) {
      this.ui.showToast('Welcome to Morning Terrace! Follow the guide below.', 'info', 3000);
    } else {
      this.ui.showToast(`Level ${this.levelConfig.id}: ${this.levelConfig.name}`, 'info', 2200);
    }
  }

  restartLevel() {
    this.startLevel(this.currentLevelId);
  }

  quitToMenu() {
    this._transitionState(GAME_STATES.MENU);
    this.audio.setMusicTrack('menu');
    this.ui.setHudVisible(false);
    this.ui.refreshMenuInfo();
    this.ui.showScreen('menu');
    this._loadPreviewScene(1);
  }

  togglePause() {
    if (this.state === GAME_STATES.PLAYING) {
      this._transitionState(GAME_STATES.PAUSED);
      this.ui.showScreen('pause');
    } else if (this.state === GAME_STATES.PAUSED) {
      this._transitionState(GAME_STATES.PLAYING);
      this.ui.showScreen('none');
      this.lastFrameTime = performance.now();
      this._accumulator = 0;
    }
  }

  _cancelActiveDrag() {
    if (this.dragBridge) {
      this.dragBridge.cancelDrag();
      this.dragBridge = null;
      this.canvas.style.cursor = 'default';
      this._invalidateSightlines();
    }
  }

  _invalidateSightlines() {
    this._sightlineCache.clear();
    this._collisionLookup = null;
  }

  _getCollisionLookup() {
    if (!this._collisionLookup) {
      this._collisionLookup = buildCollisionLookup({
        bumpers: this.bumpers,
        knots: this.knots,
        bells: this.bells,
      });
    }
    return this._collisionLookup;
  }

  _hasActivePulse() {
    for (let i = 0; i < this.monochords.length; i++) {
      if (this.monochords[i].activePulse) return true;
    }
    return false;
  }

  _buildEntities(cfg) {
    this.monochords = cfg.monochords.map((m) => new Monochord(m));
    this.bridges = cfg.bridges.map((b) => new Bridge(b));
    this.bumpers = cfg.bumpers.map((bmp) => new BumperWall(bmp));
    this.knots = cfg.knots.map((k) => new BranchKnot(k));
    this.bells = cfg.bells.map((bell) => new TargetBell(bell));

    for (let i = 0; i < this.bridges.length; i++) {
      const bridge = this.bridges[i];
      bridge.constrainToPlatform(this.getMonochordForBridge(bridge));
    }
    this._invalidateSightlines();
  }

  getActiveBridge() {
    return this.bridges[this.player.activeBridgeIndex] || this.bridges[0];
  }

  getMonochordForBridge(bridge) {
    for (let i = 0; i < this.monochords.length; i++) {
      if (this.monochords[i].id === bridge.monochordId) return this.monochords[i];
    }
    return this.monochords[0];
  }

  computeSightline(bridge, { ignoreSprouts = false } = {}) {
    if (!ignoreSprouts) {
      const cached = this._sightlineCache.get(bridge.id);
      if (cached && cached.col === bridge.col) {
        return cached.result;
      }
    }

    const mono = this.getMonochordForBridge(bridge);
    const d1 = mono.getLengthToBridge(bridge.col);
    const activeKnots = ignoreSprouts
      ? this.knots.filter((k) => k.kind !== 'sprout')
      : this.knots;
    const trace = traceHarmonicPath({
      startCol: bridge.col,
      startRow: bridge.row,
      dirX: mono.launchDir.dx,
      dirY: mono.launchDir.dy,
      bumpers: this.bumpers,
      knots: activeKnots,
      bells: this.bells,
      lookup: ignoreSprouts ? null : this._getCollisionLookup(),
    });
    const evaluation = evaluateDivisionResult({
      d1,
      trace,
      monochordId: mono.id,
    });
    const result = { mono, d1, trace, ratio: evaluation.ratio, evaluation };

    if (!ignoreSprouts) {
      this._sightlineCache.set(bridge.id, { col: bridge.col, result });
    }
    return result;
  }

  _spawnGridParticles(col, row, color, count) {
    const pos = gridToWorld(col, row);
    this.renderer.spawnParticles(pos.x, pos.y, color, count);
  }

  switchActiveBridge(explicitIndex = null) {
    if (this.state !== GAME_STATES.PLAYING || this.bridges.length <= 1) return;
    if (explicitIndex !== null && explicitIndex >= 0 && explicitIndex < this.bridges.length) {
      this.player.activeBridgeIndex = explicitIndex;
    } else {
      this.player.activeBridgeIndex = (this.player.activeBridgeIndex + 1) % this.bridges.length;
    }
    const b = this.getActiveBridge();
    const m = this.getMonochordForBridge(b);
    this.audio.playBridgeMove(m.getLengthToBridge(b.col));
    this._syncHud();
  }

  moveActiveBridgeBy(deltaCol) {
    if (this.state !== GAME_STATES.PLAYING || this.dragBridge) return;
    const bridge = this.getActiveBridge();
    const mono = this.getMonochordForBridge(bridge);
    if (mono.activePulse) return;

    const bounds = bridge.getValidBounds(this.bridges, Infinity, bridge.col, this.knots);
    const targetCol = clamp(bridge.col + deltaCol, bounds.min, bounds.max);
    const cost = Math.abs(targetCol - bridge.col);
    if (cost === 0) {
      bridge.triggerBoundaryBump(deltaCol);
      return;
    }

    if (!this.player.canAffordMove(cost)) {
      bridge.triggerBoundaryBump(deltaCol);
      this.ui.showToast('No Pruning Moves left! Pluck or Restart (R).', 'error');
      return;
    }

    bridge.col = targetCol;
    this._invalidateSightlines();
    this._commitPlayerMoves(cost, bridge);
  }

  _commitPlayerMoves(cost, bridge) {
    if (!this.player.spendMoves(cost)) return;
    const mono = this.getMonochordForBridge(bridge);
    const d1 = mono.getLengthToBridge(bridge.col);
    this.audio.playBridgeMove(d1);
    mono.triggerSympatheticVibration(d1, 2.8);

    this._spawnGridParticles(bridge.col, bridge.row, '#d4a373', 6);

    // Advance move-driven overgrowing branch knots
    for (let i = 0; i < cost; i++) {
      this._advanceCanopyGrowth();
    }

    this._checkResourceWarnings();
    this._syncHud();
  }

  _checkResourceWarnings() {
    if (this.player.movesLeft === 3) {
      this.ui.showToast('Only 3 Pruning Moves remaining!', 'info', 2000);
    } else if (this.player.movesLeft === 0) {
      if (this._canAnyUnalignedBellWinWithoutMoves()) {
        this.ui.showToast('Final move used — Pluck now to harmonize!', 'info', 2400);
      } else {
        this.ui.showToast('0 Moves left! Press R to Restart if misaligned.', 'error', 2600);
      }
    }
  }

  _advanceCanopyGrowth() {
    let anyOvergrew = false;
    this.knots.forEach((knot) => {
      if (knot.onPlayerMove()) {
        anyOvergrew = true;
        this._spawnGridParticles(knot.col, knot.row, '#a7c957', 10);
      }
    });
    if (anyOvergrew) {
      this._invalidateSightlines();
      this.ui.showToast('A branch sprout overgrew! Use Prune Shears or route around it.', 'info');
    }
  }

  flipNearestAdjustableBumper(targetBumper = null) {
    if (this.state !== GAME_STATES.PLAYING || this._hasActivePulse()) return;
    const adjustables = this.bumpers.filter((b) => b.adjustable);
    if (adjustables.length === 0) return;

    const bumper = targetBumper || adjustables[0];
    if (!this.player.canAffordMove(1)) {
      this.ui.showToast('No Moves left to rotate Bamboo Bumper!', 'error');
      return;
    }

    if (bumper.toggle()) {
      if (!this.player.spendMoves(1)) return;
      this._invalidateSightlines();
      this.audio.playBounce();
      this._spawnGridParticles(bumper.col, bumper.row, '#e9c46a', 8);
      this._advanceCanopyGrowth();
      this._checkResourceWarnings();
      this._syncHud();
    }
  }

  togglePruneMode() {
    if (this.state !== GAME_STATES.PLAYING) return;
    if (!this.player.canPrune()) {
      this.ui.showToast('No Prune Shears remaining!', 'error');
      return;
    }

    const prunableSprouts = this.knots.filter((k) => k.canPrune());
    if (prunableSprouts.length === 0) {
      this.ui.showToast('All canopy sprouts are already trimmed!', 'info', 1800);
      return;
    }

    // If only one blocking sprout exists and player pressed E, prune directly
    const blockingSprouts = prunableSprouts.filter((k) => k.isBlocking());
    if (!this.player.pruneMode && blockingSprouts.length === 1) {
      this.pruneKnot(blockingSprouts[0]);
      return;
    }

    this.player.pruneMode = !this.player.pruneMode;
    this.ui.showToast(
      this.player.pruneMode ? 'Click a green Sprout Knot to prune it.' : 'Prune mode off.',
      'info',
      1800
    );
    this._syncHud();
  }

  pruneKnot(knot) {
    if (this._hasActivePulse()) return;
    if (!knot.canPrune()) {
      this.ui.showToast('Ancient bark knots cannot be pruned — rebound around them!', 'error');
      return;
    }
    if (!this.player.spendShear()) {
      this.ui.showToast('No Prune Shears remaining!', 'error');
      return;
    }

    knot.prune();
    this._invalidateSightlines();
    this.player.pruneMode = false;
    this.audio.playPrune();
    this._spawnGridParticles(knot.col, knot.row, '#95d5b2', 14);
    const shearNoun = this.player.shearsLeft === 1 ? 'Shear' : 'Shears';
    this.ui.showToast(
      `Sprout trimmed! ${this.player.shearsLeft} Prune ${shearNoun} left (+50).`,
      'success'
    );
    this._syncHud();
  }

  pluckActiveString() {
    if (this.state !== GAME_STATES.PLAYING) return;
    const bridge = this.getActiveBridge();
    const { mono, d1, trace } = this.computeSightline(bridge);
    if (mono.activePulse) return;

    this.audio.playPluck(d1);
    mono.triggerPluck(trace, d1, (result, seg1) => {
      this._resolvePluckImpact(result, seg1, mono);
    });
    this._syncHud();
  }

  _resolvePluckImpact(traceResult, d1, mono = null) {
    if (this.state !== GAME_STATES.PLAYING) return;
    const { outcome } = traceResult;
    const evaluation = evaluateDivisionResult({
      d1,
      trace: traceResult,
      monochordId: mono ? mono.id : null,
    });
    const ratio = evaluation.ratio;

    if (outcome.type === 'BELL') {
      const bell = outcome.bell;
      if (evaluation.matched) {
        if (mono) mono.resonateBell(d1);
        if (!bell.harmonized) {
          bell.markHarmonized();
          this.player.addScore(500);
          this.audio.playBellHarmonize();
          this._spawnGridParticles(bell.col, bell.row, '#95d5b2', 26);
          this._spawnGridParticles(bell.col, bell.row, '#e9c46a', 18);
          this.ui.showToast(`${bell.label} harmonized at ${ratio.text}! (+500)`, 'success');
        } else {
          this.audio.playBellHarmonize();
          this.ui.showToast(`${bell.label} already harmonized at ${ratio.text}.`, 'info');
        }

        // Check level win!
        if (this.bells.every((b) => b.harmonized)) {
          this._handleLevelComplete();
          return;
        }
      } else {
        bell.triggerMismatchFlash();
        if (mono) mono.dampenVibration();
        this.audio.playKnotHit();
        const hint =
          evaluation.relation === 'TOO_LOW'
            ? 'd₁/d₂ too low'
            : evaluation.relation === 'TOO_HIGH'
            ? 'd₁/d₂ too high'
            : 'wrong lane';
        this.ui.showToast(
          `Ratio ${ratio.text} (${hint}) reached ${bell.label} — need ${bell.ratioText}!`,
          'error',
          3000
        );
      }
    } else if (outcome.type === 'KNOT') {
      const knot = outcome.knot;
      knot.triggerHit();
      if (mono) mono.dampenVibration();
      this.audio.playKnotHit();
      this._spawnGridParticles(knot.col, knot.row, '#e06c65', 18);

      const remaining = this.player.damageIntegrity();
      const knotAdvice =
        knot.kind === 'sprout'
          ? `Overgrown Sprout choked the string! Integrity: ${remaining}/${this.player.maxIntegrity} (Press E or click to prune)`
          : `Ancient Bark Knot tangled the string! Integrity: ${remaining}/${this.player.maxIntegrity}`;
      this.ui.showToast(knotAdvice, 'error', 2800);

      if (remaining <= 0) {
        this._handleGameOver('Your vibrating string snapped after striking too many branch knots.');
        return;
      }
    } else if (outcome.type === 'LOOP') {
      if (mono) mono.dampenVibration();
      this.audio.playKnotHit();
      const lastPt = traceResult.points[traceResult.points.length - 1];
      if (lastPt) this._spawnGridParticles(lastPt.col, lastPt.row, '#e9c46a', 12);
      this.ui.showToast('Infinite rebound loop — rotate a bumper or shift the bridge.', 'error');
    } else {
      if (mono) mono.dampenVibration();
      this.audio.playKnotHit();
      const lastPt = traceResult.points[traceResult.points.length - 1];
      if (lastPt) this._spawnGridParticles(lastPt.col, lastPt.row, '#b7c7b8', 10);
      this.ui.showToast('Wave dispersed at terrace wall — adjust your bridge or bumper.', 'error');
    }

    // Check out-of-moves lock condition after resolving pluck
    if (this.player.movesLeft <= 0 && !this._canAnyUnalignedBellWinWithoutMoves()) {
      this._handleGameOver('You ran out of pruning moves before harmonizing all terrace bells.');
      return;
    }

    this._syncHud();
  }

  _canAnyUnalignedBellWinWithoutMoves() {
    // Check if every unharmonized bell can match using current bridge/bumper positions
    // (accounting for up to shearsLeft blocking sprouts that can be pruned for 0 moves).
    const unharmonized = this.bells.filter((b) => !b.harmonized);
    const blockingSproutsNeeded = new Set();

    const allReachable = unharmonized.every((bell) =>
      this.bridges.some((bridge) => {
        const { trace, evaluation } = this.computeSightline(bridge, { ignoreSprouts: true });
        const matches =
          evaluation.matched &&
          trace.outcome.type === 'BELL' &&
          trace.outcome.bell.id === bell.id;
        if (!matches) return false;

        for (const pt of trace.points) {
          const sprout = this.knots.find(
            (k) => k.col === pt.col && k.row === pt.row && k.kind === 'sprout' && k.isBlocking()
          );
          if (sprout) blockingSproutsNeeded.add(sprout.id);
        }
        return true;
      })
    );

    return allReachable && blockingSproutsNeeded.size <= this.player.shearsLeft;
  }

  _handleLevelComplete() {
    this._transitionState(GAME_STATES.LEVEL_COMPLETE);
    const movesBonus = this.player.movesLeft * 35;
    const shearsBonus = this.player.shearsLeft * 75;
    const wholeSecondsLeft = Math.floor(Math.max(0, this.timeRemaining));
    const timeBonus = wholeSecondsLeft * 5;
    const base = this.player.score;
    const total = base + movesBonus + shearsBonus + timeBonus;
    this.player.score = total;

    const stars =
      this.player.integrity === this.player.maxIntegrity &&
      this.player.movesUsed <= this.levelConfig.optimalMoves + 4
        ? 3
        : this.player.integrity >= 2
        ? 2
        : 1;

    saveLevelCompletion(this.levelConfig.id, total, stars);
    if (this.activeMode === 'time_attack') {
      saveModeProgress((m) => ({ ...m, timeAttackBest: Math.max(m.timeAttackBest || 0, total) }));
    } else if (this.activeMode === 'endless') {
      const stage = this.endlessStage || 1;
      saveModeProgress((m) => ({
        ...m,
        endlessBestScore: Math.max(m.endlessBestScore || 0, total),
        endlessBestStage: Math.max(m.endlessBestStage || 0, stage),
      }));
    } else if (this.activeMode === 'challenge') {
      saveModeProgress((m) => ({
        ...m,
        challengeCompleted: { ...(m.challengeCompleted || {}), [this.levelConfig.id]: true },
      }));
    } else if (this.activeMode === 'daily') {
      const todayKey = getDailyChallengeKey();
      saveModeProgress((m) => ({ ...m, dailyCompletedDate: todayKey }));
    }
    const timeTaken = Math.max(0, this.levelConfig.timeLimit - wholeSecondsLeft);
    const { newlyUnlocked, allUnlocked } = evaluateAchievements({
      levelId: this.levelConfig.id,
      stars,
      timeTaken,
      timeLimit: this.levelConfig.timeLimit,
      progress: loadProgress(),
    });
    if (newlyUnlocked.length > 0) {
      saveAchievements(allUnlocked);
    }
    this._syncHud();

    const hasNextLevel = this.levelConfig.id < LEVELS.length;
    this.ui.showLevelComplete({
      levelConfig: this.levelConfig,
      breakdown: {
        base,
        movesLeft: this.player.movesLeft,
        movesBonus,
        shearsLeft: this.player.shearsLeft,
        shearsBonus,
        timeLeft: wholeSecondsLeft,
        timeBonus,
        total,
      },
      stars,
      hasNextLevel,
      newlyUnlocked,
    });
    this.audio.setMusicTrack('victory');
    if (newlyUnlocked.length > 0) {
      this.audio.playAchievementUnlock();
      this.ui.showAchievementPopup(newlyUnlocked);
    }
  }

  _handleGameOver(reason) {
    this._transitionState(GAME_STATES.GAME_OVER);
    this.audio.playGameOver();
    this._syncHud();
    this.ui.showGameOver(reason);
  }

  /**
   * Fixed-timestep simulation tick (60 Hz) for deterministic pulse flight,
   * countdown timer, and knot/bell state timers across all display refresh rates.
   */
  _stepSimulation(fixedDt) {
    for (let i = 0; i < this.monochords.length; i++) {
      this.monochords[i].update(fixedDt, this._monochordCallbacks);
    }

    if (this.state === GAME_STATES.PLAYING) {
      if (this.timeFreezeRemaining > 0) {
        this.timeFreezeRemaining = Math.max(0, this.timeFreezeRemaining - fixedDt);
      } else {
        const prevSec = Math.ceil(this.timeRemaining);
        this.timeRemaining = Math.max(0, this.timeRemaining - fixedDt);
        const nextSec = Math.ceil(this.timeRemaining);
        if (nextSec !== prevSec) {
          this._syncHud();
        }
        if (this.timeRemaining <= 0) {
          this._handleGameOver('Dusk settled over the bonsai terrace before all strings harmonized.');
        }
      }
    }
  }

  /**
   * Frame-delta visual update for smooth animations across 60Hz/120Hz/144Hz displays.
   */
  update(dt) {
    this.elapsed += dt;
    this.renderer.updateAmbience(dt, this.ui.prefs.reducedMotion);

    for (let i = 0; i < this.bridges.length; i++) {
      this.bridges[i].update(dt);
    }
    for (let i = 0; i < this.bumpers.length; i++) {
      this.bumpers[i].update(dt);
    }
    for (let i = 0; i < this.knots.length; i++) {
      this.knots[i].update(dt);
    }
    for (let i = 0; i < this.bells.length; i++) {
      this.bells[i].update(dt);
    }
  }

  _syncHud() {
    if (!this.levelConfig || this.bridges.length === 0) return;

    const activeBridge = this.getActiveBridge();
    const { ratio, trace, evaluation } = this.computeSightline(activeBridge);
    let targetText = '';
    let harmonizedCount = 0;
    for (let i = 0; i < this.bells.length; i++) {
      const b = this.bells[i];
      if (b.harmonized) harmonizedCount += 1;
      if (i > 0) targetText += ' | ';
      targetText += b.harmonized ? `✓${b.ratioText}` : b.ratioText;
    }

    let currentText = '—';
    let ratioMatches = false;
    if (trace.outcome.type === 'BELL') {
      ratioMatches = evaluation.matched;
      currentText = ratioMatches
        ? ratio.text
        : `${ratio.text} (need ${trace.outcome.bell.ratioText})`;
    } else if (trace.outcome.type === 'KNOT') {
      currentText = 'KNOT';
    } else {
      currentText = `${ratio.text} (miss)`;
    }

    let hasAdjustableBumper = false;
    for (let i = 0; i < this.bumpers.length; i++) {
      if (this.bumpers[i].adjustable) {
        hasAdjustableBumper = true;
        break;
      }
    }

    const snap = this._hudSnapshot;
    snap.levelConfig = this.levelConfig;
    snap.targetRatioText = targetText;
    snap.currentRatioText = currentText;
    snap.ratioMatches = ratioMatches;
    snap.harmonizedCount = harmonizedCount;
    snap.totalBells = this.bells.length;
    snap.score = this.player.score;
    snap.timeRemaining = this.timeRemaining;
    snap.movesLeft = this.player.movesLeft;
    snap.maxMoves = this.player.maxMoves;
    snap.shearsLeft = this.player.shearsLeft;
    snap.maxShears = this.player.maxShears;
    snap.integrity = this.player.integrity;
    snap.maxIntegrity = this.player.maxIntegrity;
    snap.bridgeCount = this.bridges.length;
    snap.hasAdjustableBumper = hasAdjustableBumper;
    snap.pruneMode = this.player.pruneMode;

    this.ui.updateHud(snap);

    // Update guided tutorial banner
    if (this.levelConfig.guided && this.state === GAME_STATES.PLAYING) {
      const mono = this.getMonochordForBridge(activeBridge);
      if (mono.activePulse) {
        this.ui.updateTutorialBanner(
          'GUIDE 3/3',
          'Harmonic pulse rebounding off the 45° stone wall toward the Jade Chime!'
        );
      } else if (activeBridge.col !== 6) {
        this.ui.updateTutorialBanner(
          'GUIDE 1/3',
          'Drag the wooden bridge (or press → / D) to column 6 (d₁ = 4) to bypass the bark knots.'
        );
      } else {
        this.ui.updateTutorialBanner(
          'GUIDE 2/3',
          'Ratio is d₁(4) : d₂(8) = 1:2! Press SPACE or click Pluck String to chime the bell.'
        );
      }
    } else if (!this.levelConfig.guided && this.state === GAME_STATES.PLAYING) {
      const activeMono = this.getMonochordForBridge(activeBridge);
      this.ui.updateTutorialBanner(
        `ACTIVE: ${activeMono.label.toUpperCase()}`,
        'Switch lanes with Tab (or click a bridge). Click the gold bamboo bumper or press F to rotate it.'
      );
    } else {
      this.ui.updateTutorialBanner('', '');
    }
  }

  /* ================= CANVAS RENDERING ================= */

  render() {
    const ctx = this.renderer.beginFrame();

    this.renderer.drawBackdrop(ctx, this.levelConfig);

    // Draw monochord rails & vibrating strings
    const activeBridge = this.getActiveBridge();
    const showSightline = this.ui.prefs.showSightline && this.state === GAME_STATES.PLAYING;
    for (let i = 0; i < this.monochords.length; i++) {
      const mono = this.monochords[i];
      let bridge = activeBridge;
      for (let j = 0; j < this.bridges.length; j++) {
        if (this.bridges[j].monochordId === mono.id) {
          bridge = this.bridges[j];
          break;
        }
      }
      const sight = this.computeSightline(bridge);
      mono.draw(ctx, bridge, sight.trace, showSightline, bridge === activeBridge);
    }

    // Draw angled bumper walls, branch knots, target bells, and bridges
    for (let i = 0; i < this.bumpers.length; i++) this.bumpers[i].draw(ctx);
    for (let i = 0; i < this.knots.length; i++) this.knots[i].draw(ctx, this.player.pruneMode);
    for (let i = 0; i < this.bells.length; i++) this.bells[i].draw(ctx);
    for (let i = 0; i < this.bridges.length; i++) {
      const bridge = this.bridges[i];
      const mono = this.getMonochordForBridge(bridge);
      bridge.draw(ctx, bridge === activeBridge, mono.getLengthToBridge(bridge.col));
    }

    this.renderer.drawParticlesAndPetals(ctx, this.levelConfig);

    if (this.levelConfig.guided && this.state === GAME_STATES.PLAYING) {
      const sight = this.computeSightline(activeBridge);
      this.renderer.drawLevel1Guide(ctx, activeBridge, sight);
    }
  }

  /* ================= INPUT HANDLING ================= */

  _canvasCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  _bindCanvasEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.state !== GAME_STATES.PLAYING) return;
      if (e.button !== undefined && e.button !== 0) return;
      this.audio.unlock();
      const { x, y } = this._canvasCoords(e);
      if (!isPointInsidePlayfield(x, y, 28)) return;

      // 1. Prune mode or clicking a sprout knot directly
      const hitKnot = this.knots.find((k) => k.containsWorldPoint(x, y));
      if (hitKnot) {
        if (this.player.pruneMode || hitKnot.canPrune()) {
          this.pruneKnot(hitKnot);
          return;
        }
        this.ui.showToast('Ancient Bark Knot — cannot be pruned! Rebound around it.', 'info');
        return;
      }

      // 2. Clicking a movable bridge (select + start drag)
      const bridgeIdx = this.bridges.findIndex((b) => b.containsWorldPoint(x, y));
      if (bridgeIdx !== -1) {
        const bridge = this.bridges[bridgeIdx];
        const mono = this.getMonochordForBridge(bridge);
        if (mono.activePulse) return;

        this.player.activeBridgeIndex = bridgeIdx;
        this.dragBridge = bridge;
        bridge.startDrag(x);
        this.canvas.setPointerCapture(e.pointerId);
        this._syncHud();
        return;
      }

      // 3. Clicking an adjustable bamboo bumper
      const hitBumper = this.bumpers.find((bmp) => bmp.containsWorldPoint(x, y));
      if (hitBumper) {
        if (hitBumper.adjustable) {
          this.flipNearestAdjustableBumper(hitBumper);
        } else {
          this.ui.showToast('Fixed 45° stone bumper — rebounds incoming harmonic waves.', 'info');
        }
        return;
      }

      // 4. Clicking a Target Bell triggers Pluck!
      const hitBell = this.bells.find((bell) => bell.containsWorldPoint(x, y));
      if (hitBell) {
        this.pluckActiveString();
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.state !== GAME_STATES.PLAYING) return;
      const { x, y } = this._canvasCoords(e);

      if (this.dragBridge) {
        const prevCol = this.dragBridge.col;
        this.dragBridge.updateDrag(x, this.player.movesLeft, this.bridges, this.knots);
        if (this.dragBridge.col !== prevCol) {
          const mono = this.getMonochordForBridge(this.dragBridge);
          mono.triggerSympatheticVibration(mono.getLengthToBridge(this.dragBridge.col), 1.8);
          this._invalidateSightlines();
          this._syncHud();
        }
        this.canvas.style.cursor = 'grabbing';
        return;
      }

      if (!isPointInsidePlayfield(x, y, 28)) {
        for (let i = 0; i < this.bridges.length; i++) this.bridges[i].hovered = false;
        for (let i = 0; i < this.bumpers.length; i++) this.bumpers[i].hovered = false;
        for (let i = 0; i < this.knots.length; i++) this.knots[i].hovered = false;
        this.canvas.style.cursor = 'default';
        return;
      }

      let cursor = 'default';
      for (let i = 0; i < this.bridges.length; i++) {
        const b = this.bridges[i];
        b.hovered = b.containsWorldPoint(x, y);
        if (b.hovered) cursor = 'grab';
      }
      for (let i = 0; i < this.bumpers.length; i++) {
        const bmp = this.bumpers[i];
        bmp.hovered = bmp.containsWorldPoint(x, y);
        if (bmp.hovered && bmp.adjustable) cursor = 'pointer';
      }
      for (let i = 0; i < this.knots.length; i++) {
        const k = this.knots[i];
        k.hovered = k.containsWorldPoint(x, y);
        if (k.hovered && k.canPrune()) cursor = 'pointer';
      }
      this.canvas.style.cursor = cursor;
    });

    const finishDrag = (e) => {
      if (!this.dragBridge) return;
      const bridge = this.dragBridge;
      this.dragBridge = null;
      const movedSteps = bridge.endDrag();
      if (movedSteps > 0) {
        this._commitPlayerMoves(movedSteps, bridge);
      } else {
        this._syncHud();
      }
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
      this.canvas.style.cursor = 'default';
    };

    this.canvas.addEventListener('pointerup', finishDrag);
    this.canvas.addEventListener('pointercancel', finishDrag);
  }

  _bindKeyboardEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'm' || e.key === 'M') {
        if (e.repeat) return;
        const muted = this.audio.toggleMute();
        this.ui.updateMuteButton(muted);
        return;
      }

      if (e.key === 'Escape') {
        if (this.ui.activeScreen === 'settings') {
          e.preventDefault();
          this.ui.showScreen(this.ui.returnScreenFromSettings);
          return;
        }
        if (this.ui.activeScreen === 'instructions' || this.ui.activeScreen === 'levels') {
          e.preventDefault();
          this.ui.showScreen('menu');
          return;
        }
      }

      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        if (e.repeat) return;
        if (this.state === GAME_STATES.PLAYING || this.state === GAME_STATES.PAUSED) {
          e.preventDefault();
          this.togglePause();
        }
        return;
      }

      if (e.key === 'r' || e.key === 'R') {
        if (e.repeat) return;
        if (
          this.state === GAME_STATES.PLAYING ||
          this.state === GAME_STATES.PAUSED ||
          this.state === GAME_STATES.GAME_OVER ||
          this.state === GAME_STATES.LEVEL_COMPLETE
        ) {
          e.preventDefault();
          this.restartLevel();
        }
        return;
      }

      if (this.state !== GAME_STATES.PLAYING) return;

      const now = performance.now();
      const canStepRepeat = !e.repeat || now - this._lastKeyMoveTime >= 150;

      switch (e.key) {
        case 'ArrowLeft':
        case 'a':
        case 'A':
          e.preventDefault();
          if (canStepRepeat) {
            this._lastKeyMoveTime = now;
            this.moveActiveBridgeBy(-1);
          }
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          e.preventDefault();
          if (canStepRepeat) {
            this._lastKeyMoveTime = now;
            this.moveActiveBridgeBy(1);
          }
          break;
        case 'ArrowUp':
        case 'ArrowDown':
        case 'w':
        case 'W':
        case 's':
        case 'S':
        case 'Tab':
          e.preventDefault();
          if (!e.repeat) this.switchActiveBridge();
          break;
        case '1':
          if (!e.repeat) this.switchActiveBridge(0);
          break;
        case '2':
          if (!e.repeat) this.switchActiveBridge(1);
          break;
        case ' ':
        case 'Enter':
          e.preventDefault();
          if (!e.repeat) this.pluckActiveString();
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          if (!e.repeat) this.flipNearestAdjustableBumper();
          break;
        case 'e':
        case 'E':
          e.preventDefault();
          if (!e.repeat) this.togglePruneMode();
          break;
      }
    });
  }

  _bindVisibilityEvents() {
    const handleHidden = () => {
      if (this._rafId !== null) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
      this._accumulator = 0;
      this.audio.setTabHidden(true);
      if (this.state === GAME_STATES.PLAYING) {
        this._transitionState(GAME_STATES.PAUSED);
        this.ui.showScreen('pause');
      }
    };

    const handleVisible = () => {
      this.audio.setTabHidden(false);
      this.lastFrameTime = performance.now();
      this._accumulator = 0;
      if (this._running && this._rafId === null) {
        this._scheduleNextFrame();
      }
    };

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) handleHidden();
      else handleVisible();
    });

    window.addEventListener('blur', () => {
      this._cancelActiveDrag();
    });
  }
}
