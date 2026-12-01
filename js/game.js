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
  simplifyRatio,
  traceHarmonicPath,
} from './physics.js';
import { Monochord } from './monochord.js';
import { Bridge } from './bridge.js';
import { BumperWall, BranchKnot, TargetBell } from './obstacles.js';
import { LEVELS, getLevelConfig } from './levels.js';
import { PlayerState, saveLevelCompletion } from './player.js';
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

    this.ui = new UIController({
      onStartLevel: (id) => this.startLevel(id),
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
      getAudioSettings: () => this.audio.settings,
    });

    this._bindCanvasEvents();
    this._bindKeyboardEvents();
    this._loadPreviewScene(1);
  }

  start() {
    this.lastFrameTime = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;
      this.update(dt);
      this.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  _loadPreviewScene(levelId) {
    this.levelConfig = getLevelConfig(levelId);
    this._buildEntities(this.levelConfig);
  }

  startLevel(levelId) {
    this.currentLevelId = levelId;
    this.levelConfig = getLevelConfig(levelId);
    this.player.resetForLevel(this.levelConfig);
    this.timeRemaining = this.levelConfig.timeLimit;
    this.renderer.resetParticles();
    this.dragBridge = null;

    this._buildEntities(this.levelConfig);

    this.state = GAME_STATES.PLAYING;
    this.ui.showScreen('none');
    this.ui.setHudVisible(true);
    this.audio.startBgm();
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
    this._cancelActiveDrag();
    this.state = GAME_STATES.MENU;
    this.ui.setHudVisible(false);
    this.ui.showScreen('menu');
    this._loadPreviewScene(1);
  }

  togglePause() {
    if (this.state === GAME_STATES.PLAYING) {
      this._cancelActiveDrag();
      this.state = GAME_STATES.PAUSED;
      this.ui.showScreen('pause');
    } else if (this.state === GAME_STATES.PAUSED) {
      this.state = GAME_STATES.PLAYING;
      this.ui.showScreen('none');
    }
  }

  _cancelActiveDrag() {
    if (this.dragBridge) {
      this.dragBridge.cancelDrag();
      this.dragBridge = null;
      this.canvas.style.cursor = 'default';
    }
  }

  _hasActivePulse() {
    return this.monochords.some((m) => Boolean(m.activePulse));
  }

  _buildEntities(cfg) {
    this.monochords = cfg.monochords.map((m) => new Monochord(m));
    this.bridges = cfg.bridges.map((b) => new Bridge(b));
    this.bumpers = cfg.bumpers.map((bmp) => new BumperWall(bmp));
    this.knots = cfg.knots.map((k) => new BranchKnot(k));
    this.bells = cfg.bells.map((bell) => new TargetBell(bell));
  }

  getActiveBridge() {
    return this.bridges[this.player.activeBridgeIndex] || this.bridges[0];
  }

  getMonochordForBridge(bridge) {
    return this.monochords.find((m) => m.id === bridge.monochordId) || this.monochords[0];
  }

  computeSightline(bridge, { ignoreSprouts = false } = {}) {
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
    });
    const ratio = simplifyRatio(d1, trace.d2);
    return { mono, d1, trace, ratio };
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

    const targetCol = clamp(bridge.col + deltaCol, bridge.minCol, bridge.maxCol);
    const cost = Math.abs(targetCol - bridge.col);
    if (cost === 0) return;

    if (!this.player.canAffordMove(cost)) {
      this.ui.showToast('No Pruning Moves left! Pluck or Restart (R).', 'error');
      return;
    }

    bridge.col = targetCol;
    this._commitPlayerMoves(cost, bridge);
  }

  _commitPlayerMoves(cost, bridge) {
    this.player.spendMoves(cost);
    const mono = this.getMonochordForBridge(bridge);
    this.audio.playBridgeMove(mono.getLengthToBridge(bridge.col));

    this._spawnGridParticles(bridge.col, bridge.row, '#d4a373', 6);

    // Advance move-driven overgrowing branch knots
    for (let i = 0; i < cost; i++) {
      this._advanceCanopyGrowth();
    }

    this._syncHud();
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
      this.player.spendMoves(1);
      this.audio.playBounce();
      this._spawnGridParticles(bumper.col, bumper.row, '#e9c46a', 8);
      this._advanceCanopyGrowth();
      this._syncHud();
    }
  }

  togglePruneMode() {
    if (this.state !== GAME_STATES.PLAYING) return;
    if (!this.player.canPrune()) {
      this.ui.showToast('No Prune Shears remaining!', 'error');
      return;
    }

    // If only one prunable sprout exists and player pressed E, hint or prune directly if blocking
    const blockingSprouts = this.knots.filter((k) => k.kind === 'sprout' && k.isBlocking());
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
    this.player.pruneMode = false;
    this.audio.playPrune();
    this._spawnGridParticles(knot.col, knot.row, '#95d5b2', 14);
    this.ui.showToast('Sprout trimmed! Path cleared (+50).', 'success');
    this._syncHud();
  }

  pluckActiveString() {
    if (this.state !== GAME_STATES.PLAYING) return;
    const bridge = this.getActiveBridge();
    const { mono, d1, trace } = this.computeSightline(bridge);
    if (mono.activePulse) return;

    this.audio.playPluck(d1);
    mono.triggerPluck(trace, d1, (result, seg1) => {
      this._resolvePluckImpact(result, seg1);
    });
    this._syncHud();
  }

  _resolvePluckImpact(traceResult, d1) {
    if (this.state !== GAME_STATES.PLAYING) return;
    const { outcome, d2 } = traceResult;
    const ratio = simplifyRatio(d1, d2);

    if (outcome.type === 'BELL') {
      const bell = outcome.bell;
      if (ratio.a === bell.targetA && ratio.b === bell.targetB) {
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
        this.audio.playKnotHit();
        this.ui.showToast(
          `Ratio ${ratio.text} reached ${bell.label}, but need ${bell.ratioText}!`,
          'error',
          2800
        );
      }
    } else if (outcome.type === 'KNOT') {
      const knot = outcome.knot;
      knot.triggerHit();
      this.audio.playKnotHit();
      this._spawnGridParticles(knot.col, knot.row, '#e06c65', 18);

      const remaining = this.player.damageIntegrity();
      this.ui.showToast(
        `String struck a Branch Knot! Integrity: ${remaining}/${this.player.maxIntegrity}`,
        'error'
      );

      if (remaining <= 0) {
        this._handleGameOver('Your vibrating string snapped after striking too many branch knots.');
        return;
      }
    } else {
      this.audio.playKnotHit();
      this.ui.showToast('Wave dispersed into the garden mist — adjust your bridge or bumper.', 'error');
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
        const { trace, ratio } = this.computeSightline(bridge, { ignoreSprouts: true });
        const matches =
          trace.outcome.type === 'BELL' &&
          trace.outcome.bell.id === bell.id &&
          ratio.a === bell.targetA &&
          ratio.b === bell.targetB;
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
    this.state = GAME_STATES.LEVEL_COMPLETE;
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
    });
  }

  _handleGameOver(reason) {
    this.state = GAME_STATES.GAME_OVER;
    this.audio.playGameOver();
    this._syncHud();
    this.ui.showGameOver(reason);
  }

  update(dt) {
    this.elapsed += dt;
    this.renderer.updateAmbience(dt, this.ui.prefs.reducedMotion);

    // Update entities
    this.bridges.forEach((b) => b.update(dt));
    this.bumpers.forEach((bmp) => bmp.update(dt));
    this.knots.forEach((k) => k.update(dt));
    this.bells.forEach((bell) => bell.update(dt));
    this.monochords.forEach((m) =>
      m.update(dt, {
        onBounce: (_bumper, col, row) => {
          this.audio.playBounce();
          this._spawnGridParticles(col, row, '#e9c46a', 10);
        },
      })
    );

    if (this.state === GAME_STATES.PLAYING) {
      const prevSec = Math.ceil(this.timeRemaining);
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      const nextSec = Math.ceil(this.timeRemaining);
      if (nextSec !== prevSec) {
        this._syncHud();
      }
      if (this.timeRemaining <= 0) {
        this._handleGameOver('Dusk settled over the bonsai terrace before all strings harmonized.');
      }
    }
  }

  _syncHud() {
    if (!this.levelConfig || this.bridges.length === 0) return;

    const activeBridge = this.getActiveBridge();
    const { ratio, trace } = this.computeSightline(activeBridge);
    const targetText = this.bells
      .map((b) => (b.harmonized ? `✓${b.ratioText}` : b.ratioText))
      .join(' | ');

    let currentText = '—';
    let ratioMatches = false;
    if (trace.outcome.type === 'BELL') {
      currentText = ratio.text;
      ratioMatches =
        ratio.a === trace.outcome.bell.targetA && ratio.b === trace.outcome.bell.targetB;
    } else if (trace.outcome.type === 'KNOT') {
      currentText = 'KNOT';
    } else {
      currentText = `${ratio.text} (miss)`;
    }

    const harmonizedCount = this.bells.filter((b) => b.harmonized).length;

    this.ui.updateHud({
      levelConfig: this.levelConfig,
      targetRatioText: targetText,
      currentRatioText: currentText,
      ratioMatches,
      harmonizedCount,
      totalBells: this.bells.length,
      score: this.player.score,
      timeRemaining: this.timeRemaining,
      movesLeft: this.player.movesLeft,
      shearsLeft: this.player.shearsLeft,
      integrity: this.player.integrity,
      maxIntegrity: this.player.maxIntegrity,
      bridgeCount: this.bridges.length,
      hasAdjustableBumper: this.bumpers.some((b) => b.adjustable),
      pruneMode: this.player.pruneMode,
    });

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

    this.renderer.drawTerraceEnvironment(ctx, this.levelConfig);
    this.renderer.drawGridGuides(ctx);

    // Draw monochord rails & vibrating strings
    const activeBridge = this.getActiveBridge();
    this.monochords.forEach((mono) => {
      const bridge = this.bridges.find((b) => b.monochordId === mono.id) || activeBridge;
      const sight = this.computeSightline(bridge);
      mono.draw(
        ctx,
        bridge,
        sight.trace,
        this.ui.prefs.showSightline && this.state === GAME_STATES.PLAYING,
        bridge === activeBridge
      );
    });

    // Draw angled bumper walls, branch knots, target bells, and bridges
    this.bumpers.forEach((bmp) => bmp.draw(ctx));
    this.knots.forEach((k) => k.draw(ctx, this.player.pruneMode));
    this.bells.forEach((b) => b.draw(ctx));
    this.bridges.forEach((bridge) => {
      const mono = this.getMonochordForBridge(bridge);
      bridge.draw(ctx, bridge === activeBridge, mono.getLengthToBridge(bridge.col));
    });

    this.renderer.drawParticlesAndPetals(ctx, this.levelConfig);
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
      this.audio.unlock();
      const { x, y } = this._canvasCoords(e);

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
        bridge.startDrag();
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
        this.dragBridge.updateDrag(x, this.player.movesLeft);
        this._syncHud();
        this.canvas.style.cursor = 'grabbing';
        return;
      }

      let cursor = 'default';
      this.bridges.forEach((b) => {
        b.hovered = b.containsWorldPoint(x, y);
        if (b.hovered) cursor = 'grab';
      });
      this.bumpers.forEach((bmp) => {
        bmp.hovered = bmp.containsWorldPoint(x, y);
        if (bmp.hovered && bmp.adjustable) cursor = 'pointer';
      });
      this.knots.forEach((k) => {
        k.hovered = k.containsWorldPoint(x, y);
        if (k.hovered && k.canPrune()) cursor = 'pointer';
      });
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
      if (e.key === 'm' || e.key === 'M') {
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
        if (this.state === GAME_STATES.PLAYING || this.state === GAME_STATES.PAUSED) {
          e.preventDefault();
          this.togglePause();
        }
        return;
      }

      if (e.key === 'r' || e.key === 'R') {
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

      switch (e.key) {
        case 'ArrowLeft':
        case 'a':
        case 'A':
          e.preventDefault();
          this.moveActiveBridgeBy(-1);
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          e.preventDefault();
          this.moveActiveBridgeBy(1);
          break;
        case 'Tab':
          e.preventDefault();
          this.switchActiveBridge();
          break;
        case '1':
          this.switchActiveBridge(0);
          break;
        case '2':
          this.switchActiveBridge(1);
          break;
        case ' ':
        case 'Enter':
          e.preventDefault();
          this.pluckActiveString();
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          this.flipNearestAdjustableBumper();
          break;
        case 'e':
        case 'E':
          e.preventDefault();
          this.togglePruneMode();
          break;
      }
    });
  }
}
