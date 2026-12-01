/**
 * monochord.js
 * Represents a vibrating monochord string lane with anchor peg, fret notches,
 * standing-wave oscillation, and travelling harmonic pulse animation.
 */

import { GRID, gridToWorld } from './physics.js';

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

    // Standing-wave animation state
    this.vibrationAmp = 0;
    this.vibrationPhase = 0;

    // Travelling pulse state (when plucked)
    this.activePulse = null;
  }

  getLengthToBridge(bridgeCol) {
    return Math.abs(bridgeCol - this.anchorCol);
  }

  triggerPluck(traceResult, d1, onComplete) {
    this.vibrationAmp = 10;
    this.activePulse = {
      points: traceResult.points,
      bounces: traceResult.bounces,
      traceResult,
      d1,
      progress: 0, // segment index float
      speed: 13.5, // cells per second
      triggeredBounces: new Set(),
      onComplete,
    };
  }

  update(dt, callbacks = {}) {
    if (this.vibrationAmp > 0.05) {
      this.vibrationPhase += dt * 36;
      this.vibrationAmp *= Math.pow(0.18, dt);
    } else {
      this.vibrationAmp = 0;
    }

    if (this.activePulse) {
      const pulse = this.activePulse;
      const maxIdx = pulse.points.length - 1;
      pulse.progress += pulse.speed * dt;

      // Trigger bumper sparks as pulse crosses bounce points
      for (const b of pulse.bounces) {
        if (pulse.progress >= b.step && !pulse.triggeredBounces.has(b.step)) {
          pulse.triggeredBounces.add(b.step);
          b.bumper.triggerHit();
          if (callbacks.onBounce) {
            callbacks.onBounce(b.bumper, b.col, b.row);
          }
        }
      }

      if (pulse.progress >= maxIdx) {
        this.activePulse = null;
        if (pulse.onComplete) {
          pulse.onComplete(pulse.traceResult, pulse.d1);
        }
      }
    }
  }

  draw(ctx, bridge, sightlineTrace, showSightline, isActive) {
    const startCol = Math.min(this.anchorCol, this.trackMinCol);
    const endCol = Math.max(this.anchorCol, this.trackMaxCol);

    const pLeft = gridToWorld(startCol, this.row);
    const pRight = gridToWorld(endCol, this.row);
    const pAnchor = gridToWorld(this.anchorCol, this.row);
    const pBridge = gridToWorld(bridge.renderCol, this.row);

    // 1. Cedar wooden monochord soundboard rail
    const railX = pLeft.x - 22;
    const railW = pRight.x - pLeft.x + 44;
    const railY = pLeft.y - 16;
    const railH = 32;

    ctx.save();
    const grad = ctx.createLinearGradient(railX, railY, railX, railY + railH);
    grad.addColorStop(0, '#4f3524');
    grad.addColorStop(0.5, '#684730');
    grad.addColorStop(1, '#3b2619');
    ctx.fillStyle = grad;
    ctx.strokeStyle = isActive ? 'rgba(233, 196, 106, 0.7)' : 'rgba(217, 197, 154, 0.25)';
    ctx.lineWidth = isActive ? 2 : 1;
    ctx.beginPath();
    ctx.roundRect(railX, railY, railW, railH, 8);
    ctx.fill();
    ctx.stroke();

    // 2. Calibrated fret notches & unit ruler markers
    for (let c = startCol; c <= endCol; c++) {
      const pt = gridToWorld(c, this.row);
      const dist = Math.abs(c - this.anchorCol);
      const inBridgeRange = c >= bridge.minCol && c <= bridge.maxCol;

      ctx.strokeStyle = inBridgeRange
        ? 'rgba(244, 239, 226, 0.35)'
        : 'rgba(244, 239, 226, 0.14)';
      ctx.lineWidth = dist % 2 === 0 ? 1.6 : 1;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - 9);
      ctx.lineTo(pt.x, pt.y + 9);
      ctx.stroke();

      // Unit distance label under rail
      if (dist > 0) {
        ctx.fillStyle = c === bridge.col ? '#e9c46a' : 'rgba(217, 197, 154, 0.55)';
        ctx.font = c === bridge.col ? 'bold 11px Consolas, monospace' : '10px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(dist), pt.x, pt.y + 27);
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
    ctx.shadowColor = this.accentColor;
    ctx.shadowBlur = this.vibrationAmp > 0.5 ? 12 : 4;
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const sx = pAnchor.x + d1Pixels * t;
      const env = Math.sin(Math.PI * t);
      const sy = pAnchor.y + Math.sin(this.vibrationPhase + t * Math.PI * 2) * this.vibrationAmp * env;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Inactive slack tail from bridge to end of frame
    const pTail = this.anchorCol < bridge.minCol ? pRight : pLeft;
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
    points.forEach((pt, idx) => {
      const w = gridToWorld(pt.col, pt.row);
      if (idx === 0) ctx.moveTo(w.x, w.y);
      else ctx.lineTo(w.x, w.y);
    });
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
    // Glowing harmonic ribbon behind head
    ctx.strokeStyle = '#95d5b2';
    ctx.lineWidth = 4;
    ctx.shadowColor = '#63b97c';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    for (let i = 0; i <= Math.min(idx, points.length - 1); i++) {
      const w = gridToWorld(points[i].col, points[i].row);
      if (i === 0) ctx.moveTo(w.x, w.y);
      else ctx.lineTo(w.x, w.y);
    }
    ctx.lineTo(curX, curY);
    ctx.stroke();

    // Bright pulse head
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
