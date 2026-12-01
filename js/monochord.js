/**
 * monochord.js
 * Represents a vibrating monochord string lane with anchor peg, precomputed fret
 * notches, standing-wave oscillation, and zero-allocation travelling pulse animation.
 */

import { gridToWorld } from './physics.js';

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

    // Standing-wave animation state
    this.vibrationAmp = 0;
    this.vibrationPhase = 0;

    // Reusable travelling pulse state (avoids per-pluck Set allocations)
    this.activePulse = null;
    this._pulseObj = {
      points: null,
      bounces: null,
      traceResult: null,
      d1: 0,
      progress: 0,
      speed: 13.5,
      nextBounceIdx: 0,
      onComplete: null,
    };
  }

  getLengthToBridge(bridgeCol) {
    return Math.abs(bridgeCol - this.anchorCol);
  }

  triggerPluck(traceResult, d1, onComplete) {
    this.vibrationAmp = 10;
    const p = this._pulseObj;
    p.points = traceResult.points;
    p.bounces = traceResult.bounces;
    p.traceResult = traceResult;
    p.d1 = d1;
    p.progress = 0;
    p.nextBounceIdx = 0;
    p.onComplete = onComplete;
    this.activePulse = p;
  }

  update(dt, callbacks = null) {
    if (this.vibrationAmp > 0.05) {
      this.vibrationPhase += dt * 36;
      this.vibrationAmp *= Math.exp(-1.715 * dt); // Equivalent to Math.pow(0.18, dt)
    } else {
      this.vibrationAmp = 0;
    }

    if (this.activePulse) {
      const pulse = this.activePulse;
      const maxIdx = pulse.points.length - 1;
      pulse.progress += pulse.speed * dt;

      // Trigger bumper sparks sequentially as pulse crosses bounce steps
      while (pulse.nextBounceIdx < pulse.bounces.length) {
        const b = pulse.bounces[pulse.nextBounceIdx];
        if (pulse.progress < b.step) break;
        pulse.nextBounceIdx += 1;
        b.bumper.triggerHit();
        if (callbacks && callbacks.onBounce) {
          callbacks.onBounce(b.bumper, b.col, b.row);
        }
      }

      if (pulse.progress >= maxIdx) {
        const result = pulse.traceResult;
        const d1 = pulse.d1;
        const done = pulse.onComplete;
        this.activePulse = null;
        if (done) {
          done(result, d1);
        }
      }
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

    // 3. Sightline preview (subtle dotted harmonic path)
    if (showSightline && sightlineTrace && sightlineTrace.points.length > 1) {
      this._drawSightline(ctx, sightlineTrace);
    }

    // 4. Vibrating string between Anchor Peg and Bridge (active segment d1)
    const d1Pixels = pBridge.x - pAnchor.x;
    const segments = 28;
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
      const env = Math.sin(Math.PI * t);
      const sy =
        pAnchor.y + Math.sin(this.vibrationPhase + t * Math.PI * 2) * this.vibrationAmp * env;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Inactive slack tail from bridge to end of frame
    const pTail = this.anchorCol < bridge.minCol ? this.pRight : this.pLeft;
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

  _drawSightline(ctx, trace) {
    const { points, outcome } = trace;
    ctx.save();
    let stroke = 'rgba(233, 196, 106, 0.34)';
    if (outcome.type === 'BELL') stroke = 'rgba(99, 185, 124, 0.55)';
    if (outcome.type === 'KNOT') stroke = 'rgba(224, 108, 101, 0.45)';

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
    ctx.restore();
  }

  _drawActivePulse(ctx, pulse) {
    const { points, progress } = pulse;
    const idx = Math.floor(progress);
    const frac = progress - idx;
    const pA = points[Math.min(idx, points.length - 1)];
    const pB = points[Math.min(idx + 1, points.length - 1)];
    const wA = gridToWorld(pA.col, pA.row);
    const wB = gridToWorld(pB.col, pB.row);
    const curX = wA.x + (wB.x - wA.x) * frac;
    const curY = wA.y + (wB.y - wA.y) * frac;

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
    ctx.lineTo(curX, curY);
    ctx.stroke();

    ctx.fillStyle = '#fff8dc';
    ctx.beginPath();
    ctx.arc(curX, curY, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#e9c46a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(curX, curY, 12 + Math.sin(progress * 4) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
