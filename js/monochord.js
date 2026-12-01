/**
 * monochord.js
 * Represents a vibrating monochord string lane with anchor peg, precomputed fret
 * notches, physical standing-wave harmonics (f ~ 1/d1), sympathetic/damped
 * object interactions, and consistent fixed-step travelling pulse kinematics.
 */

import {
  gridToWorld,
  computeWaveFrequency,
  computeStandingWaveY,
  interpolatePathPoint,
} from './physics.js';

export class Monochord {
  constructor(config) {
    this.id = config.id;
    this.label = config.label;
    this.anchorCol = config.anchorCol;
    this.row = config.row;
    this.trackMinCol = config.trackMinCol;
    this.trackMaxCol = config.trackMaxCol;
    this.launchDir = config.launchDir || { dx: 0, dy: -1 };
    this.accentColor = config.accentColor || '#e9c46a';

    // Precompute static rail & fret coordinates to avoid per-frame allocations
    this.startCol = Math.min(this.anchorCol, this.trackMinCol);
    this.endCol = Math.max(this.anchorCol, this.trackMaxCol);
    this.pLeft = gridToWorld(this.startCol, this.row);
    this.pRight = gridToWorld(this.endCol, this.row);
    this.pAnchor = gridToWorld(this.anchorCol, this.row);

    this.railX = this.pLeft.x - 22;
    this.railW = this.pRight.x - this.pLeft.x + 44;
    this.railY = this.pLeft.y - 16;
    this.railH = 32;
    this._railGradient = null;

    this.frets = [];
    for (let c = this.startCol; c <= this.endCol; c++) {
      const pt = gridToWorld(c, this.row);
      const dist = Math.abs(c - this.anchorCol);
      this.frets.push({
        col: c,
        x: pt.x,
        y: pt.y,
        dist,
        distLabel: dist > 0 ? String(dist) : '',
      });
    }

    // Physical standing-wave animation state
    this.vibrationAmp = 0;
    this.vibrationPhase = 0;
    this.vibrationFreq = computeWaveFrequency(4);

    // Reusable travelling pulse state (zero per-pluck allocations)
    this.activePulse = null;
    this._pulseKinematics = { col: 0, row: 0, worldX: 0, worldY: 0, vx: 0, vy: 0 };
    this._pulseObj = {
      points: null,
      bounces: null,
      traceResult: null,
      d1: 0,
      progress: 0,
      speed: 13.5,
      nextBounceIdx: 0,
      worldX: 0,
      worldY: 0,
      vx: 0,
      vy: 0,
      onComplete: null,
    };
  }

  getLengthToBridge(bridgeCol) {
    return Math.abs(bridgeCol - this.anchorCol);
  }

  triggerSympatheticVibration(d1, intensity = 2.8) {
    this.vibrationFreq = computeWaveFrequency(d1);
    this.vibrationAmp = Math.max(this.vibrationAmp, intensity);
  }

  dampenVibration() {
    this.vibrationAmp *= 0.22;
    this.vibrationFreq *= 0.72;
  }

  resonateBell(d1) {
    this.vibrationFreq = computeWaveFrequency(d1);
    this.vibrationAmp = Math.max(this.vibrationAmp, 8.5);
  }

  triggerPluck(traceResult, d1, onComplete) {
    this.vibrationFreq = computeWaveFrequency(d1);
    this.vibrationAmp = 10.5;
    const p = this._pulseObj;
    p.points = traceResult.points;
    p.bounces = traceResult.bounces;
    p.traceResult = traceResult;
    p.d1 = d1;
    p.progress = 0;
    p.nextBounceIdx = 0;
    p.onComplete = onComplete;
    interpolatePathPoint(p.points, 0, p.speed, this._pulseKinematics);
    p.worldX = this._pulseKinematics.worldX;
    p.worldY = this._pulseKinematics.worldY;
    p.vx = this._pulseKinematics.vx;
    p.vy = this._pulseKinematics.vy;
    this.activePulse = p;
  }

  update(dt, callbacks = null) {
    if (this.vibrationAmp > 0.04) {
      this.vibrationPhase += dt * this.vibrationFreq;
      this.vibrationAmp *= Math.exp(-1.85 * dt);
    } else {
      this.vibrationAmp = 0;
    }

    if (this.activePulse) {
      const pulse = this.activePulse;
      const maxIdx = pulse.points.length - 1;
      // Sub-step large deltas so pulse progress never skips more than 0.45 cells per check
      const totalAdvance = pulse.speed * dt;
      const subSteps = Math.max(1, Math.ceil(totalAdvance / 0.45));
      const subAdvance = totalAdvance / subSteps;

      for (let s = 0; s < subSteps; s++) {
        pulse.progress += subAdvance;

        while (pulse.nextBounceIdx < pulse.bounces.length) {
          const b = pulse.bounces[pulse.nextBounceIdx];
          if (pulse.progress < b.step) break;
          pulse.nextBounceIdx += 1;
          b.bumper.triggerHit(b.inDirX || 0, b.inDirY || 0);
          if (callbacks && callbacks.onBounce) {
            callbacks.onBounce(b.bumper, b.col, b.row, b);
          }
        }

        if (pulse.progress >= maxIdx) {
          pulse.progress = maxIdx;
          interpolatePathPoint(pulse.points, pulse.progress, pulse.speed, this._pulseKinematics);
          pulse.worldX = this._pulseKinematics.worldX;
          pulse.worldY = this._pulseKinematics.worldY;
          pulse.vx = this._pulseKinematics.vx;
          pulse.vy = this._pulseKinematics.vy;

          const result = pulse.traceResult;
          const d1 = pulse.d1;
          const done = pulse.onComplete;
          this.activePulse = null;
          if (done) {
            done(result, d1);
          }
          return;
        }
      }

      interpolatePathPoint(pulse.points, pulse.progress, pulse.speed, this._pulseKinematics);
      pulse.worldX = this._pulseKinematics.worldX;
      pulse.worldY = this._pulseKinematics.worldY;
      pulse.vx = this._pulseKinematics.vx;
      pulse.vy = this._pulseKinematics.vy;
    }
  }

  _getRailGradient(ctx) {
    if (!this._railGradient) {
      const grad = ctx.createLinearGradient(
        this.railX,
        this.railY,
        this.railX,
        this.railY + this.railH
      );
      grad.addColorStop(0, '#4f3524');
      grad.addColorStop(0.5, '#684730');
      grad.addColorStop(1, '#3b2619');
      this._railGradient = grad;
    }
    return this._railGradient;
  }

  draw(ctx, bridge, sightlineTrace, showSightline, isActive) {
    const pAnchor = this.pAnchor;
    const pBridge = gridToWorld(bridge.renderCol, this.row);

    ctx.save();

    // 1. Cedar wooden monochord soundboard rail
    ctx.fillStyle = this._getRailGradient(ctx);
    ctx.strokeStyle = isActive ? 'rgba(233, 196, 106, 0.7)' : 'rgba(217, 197, 154, 0.25)';
    ctx.lineWidth = isActive ? 2 : 1;
    ctx.beginPath();
    ctx.roundRect(this.railX, this.railY, this.railW, this.railH, 8);
    ctx.fill();
    ctx.stroke();

    // 2. Calibrated fret notches & unit ruler markers
    for (let i = 0; i < this.frets.length; i++) {
      const fret = this.frets[i];
      const inBridgeRange = fret.col >= bridge.minCol && fret.col <= bridge.maxCol;

      ctx.strokeStyle = inBridgeRange
        ? 'rgba(244, 239, 226, 0.35)'
        : 'rgba(244, 239, 226, 0.14)';
      ctx.lineWidth = fret.dist % 2 === 0 ? 1.6 : 1;
      ctx.beginPath();
      ctx.moveTo(fret.x, fret.y - 9);
      ctx.lineTo(fret.x, fret.y + 9);
      ctx.stroke();

      if (fret.dist > 0) {
        ctx.fillStyle = fret.col === bridge.col ? '#e9c46a' : 'rgba(217, 197, 154, 0.55)';
        ctx.font =
          fret.col === bridge.col ? 'bold 11px Consolas, monospace' : '10px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(fret.distLabel, fret.x, fret.y + 27);
      }
    }

    // 3. Sightline preview (color-coded by exact ratio validation outcome)
    if (showSightline && sightlineTrace && sightlineTrace.points.length > 1) {
      this._drawSightline(ctx, sightlineTrace, bridge);
    }

    // 4. Physical standing-wave string between Anchor Peg and Bridge (active segment d1)
    const d1Pixels = pBridge.x - pAnchor.x;
    const segments = 32;

    // Subtle counter-phase overtone shimmer when plucked strongly
    if (this.vibrationAmp > 1.2) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.32, this.vibrationAmp * 0.03);
      ctx.strokeStyle = '#fff8dc';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const sx = pAnchor.x + d1Pixels * t;
        const sy =
          pAnchor.y + computeStandingWaveY(t, this.vibrationPhase + Math.PI, this.vibrationAmp * 0.85);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = this.accentColor;
    ctx.lineWidth = isActive ? 3 : 2.2;
    if (this.vibrationAmp > 0.5) {
      ctx.shadowColor = this.accentColor;
      ctx.shadowBlur = 12;
    }
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const sx = pAnchor.x + d1Pixels * t;
      const sy = pAnchor.y + computeStandingWaveY(t, this.vibrationPhase, this.vibrationAmp);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Inactive slack tail from bridge to end of frame
    const pTail = bridge.renderCol >= this.anchorCol ? this.pRight : this.pLeft;
    ctx.strokeStyle = 'rgba(217, 197, 154, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pBridge.x, pBridge.y);
    ctx.lineTo(pTail.x, pTail.y);
    ctx.stroke();

    // 5. Anchor tuning peg
    ctx.fillStyle = '#d4a373';
    ctx.strokeStyle = '#24170f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pAnchor.x, pAnchor.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1a281f';
    ctx.beginPath();
    ctx.arc(pAnchor.x, pAnchor.y, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // 6. Active travelling harmonic pulse wave
    if (this.activePulse) {
      this._drawActivePulse(ctx, this.activePulse);
    }

    ctx.restore();
  }

  _drawSightline(ctx, trace, bridge = null) {
    const { points, outcome, d2 } = trace;
    ctx.save();
    let stroke = 'rgba(217, 197, 154, 0.34)';
    if (outcome.type === 'BELL' && outcome.bell && bridge) {
      const d1 = this.getLengthToBridge(bridge.col);
      const exact =
        d1 * outcome.bell.targetB === d2 * outcome.bell.targetA && d1 > 0 && d2 > 0;
      stroke = exact ? 'rgba(99, 185, 124, 0.72)' : 'rgba(233, 196, 106, 0.72)';
    } else if (outcome.type === 'BELL') {
      stroke = 'rgba(233, 196, 106, 0.65)';
    } else if (outcome.type === 'KNOT') {
      stroke = 'rgba(224, 108, 101, 0.48)';
    }

    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const w = gridToWorld(points[i].col, points[i].row);
      if (i === 0) ctx.moveTo(w.x, w.y);
      else ctx.lineTo(w.x, w.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw hazard warning crosshair directly on the threatened knot
    if (outcome.type === 'KNOT' && outcome.knot) {
      const kw = gridToWorld(outcome.knot.col, outcome.knot.row);
      ctx.strokeStyle = 'rgba(255, 130, 125, 0.88)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(kw.x, kw.y, 22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(kw.x - 6, kw.y - 6);
      ctx.lineTo(kw.x + 6, kw.y + 6);
      ctx.moveTo(kw.x + 6, kw.y - 6);
      ctx.lineTo(kw.x - 6, kw.y + 6);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawActivePulse(ctx, pulse) {
    const { points, progress, worldX, worldY } = pulse;
    const idx = Math.floor(progress);

    ctx.save();
    ctx.strokeStyle = '#95d5b2';
    ctx.lineWidth = 4;
    ctx.shadowColor = '#63b97c';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    const limit = Math.min(idx, points.length - 1);
    for (let i = 0; i <= limit; i++) {
      const w = gridToWorld(points[i].col, points[i].row);
      if (i === 0) ctx.moveTo(w.x, w.y);
      else ctx.lineTo(w.x, w.y);
    }
    ctx.lineTo(worldX, worldY);
    ctx.stroke();

    ctx.fillStyle = '#fff8dc';
    ctx.beginPath();
    ctx.arc(worldX, worldY, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#e9c46a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(worldX, worldY, 12 + Math.sin(progress * 4) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
