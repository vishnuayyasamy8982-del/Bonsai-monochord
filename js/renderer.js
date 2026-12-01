/**
 * renderer.js
 * High-performance Canvas 2D renderer for Bonsai Monochord:
 * - HiDPI backing-store scaling (dpr capped at 2)
 * - Offscreen static backdrop cache (sky, mountains, bonsai trees, mossy deck, grid guides)
 * - Pre-allocated particle object pool (zero GC allocation during gameplay bursts)
 */

import { CANVAS_W, CANVAS_H, GRID, gridToWorld } from './physics.js';

const MAX_PARTICLES = 180;

export class TerraceRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;

    // Pre-allocated particle pool
    this.particlePool = Array.from({ length: MAX_PARTICLES }, () => ({
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      color: '#ffffff',
      life: 0,
      maxLife: 0.8,
      size: 3,
    }));
    this.activeParticles = 0;

    this.petals = this._createPetals(22);

    // Offscreen static backdrop cache
    this._backdropCanvas =
      typeof document !== 'undefined' ? document.createElement('canvas') : null;
    this._backdropCtx = this._backdropCanvas ? this._backdropCanvas.getContext('2d') : null;
    this._cachedLevelId = null;
    this._cachedDpr = 0;

    this.syncResolution();
  }

  syncResolution() {
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(CANVAS_W * nextDpr);
    const targetH = Math.round(CANVAS_H * nextDpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH || this.dpr !== nextDpr) {
      this.dpr = nextDpr;
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this._cachedLevelId = null; // Invalidate backdrop cache on DPR change
    }
  }

  resetParticles() {
    this.activeParticles = 0;
  }

  spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      if (this.activeParticles >= MAX_PARTICLES) break;
      const pt = this.particlePool[this.activeParticles++];
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 130;
      pt.x = x;
      pt.y = y;
      pt.vx = Math.cos(ang) * spd;
      pt.vy = Math.sin(ang) * spd - 35;
      pt.color = color;
      pt.life = 0.45 + Math.random() * 0.35;
      pt.maxLife = 0.8;
      pt.size = 2.5 + Math.random() * 3;
    }
  }

  updateAmbience(dt, reducedMotion) {
    const motionScale = reducedMotion ? 0.25 : 1;
    const petals = this.petals;
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      p.x += p.vx * dt * motionScale;
      p.y += p.vy * dt * motionScale;
      p.rot += p.vRot * dt * motionScale;
      if (p.y > CANVAS_H + 20) {
        p.y = -15;
        p.x = Math.random() * CANVAS_W;
      }
      if (p.x > CANVAS_W + 20) p.x = -15;
    }

    // Swap-remove expired particles in O(1) without array splice allocations
    let i = 0;
    while (i < this.activeParticles) {
      const pt = this.particlePool[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 120 * dt;
      pt.life -= dt;
      if (pt.life <= 0) {
        const lastIdx = --this.activeParticles;
        if (i < lastIdx) {
          const swap = this.particlePool[lastIdx];
          this.particlePool[lastIdx] = pt;
          this.particlePool[i] = swap;
        }
      } else {
        i++;
      }
    }
  }

  beginFrame() {
    this.syncResolution();
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    return ctx;
  }

  _ensureBackdropCache(levelConfig) {
    if (!this._backdropCanvas || !this._backdropCtx) return false;
    if (this._cachedLevelId === levelConfig.id && this._cachedDpr === this.dpr) {
      return true;
    }

    this._cachedLevelId = levelConfig.id;
    this._cachedDpr = this.dpr;
    this._backdropCanvas.width = Math.round(CANVAS_W * this.dpr);
    this._backdropCanvas.height = Math.round(CANVAS_H * this.dpr);

    const bctx = this._backdropCtx;
    bctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    bctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    this._renderStaticTerrace(bctx, levelConfig);
    this._renderStaticGridGuides(bctx);
    return true;
  }

  drawBackdrop(ctx, levelConfig) {
    if (this._ensureBackdropCache(levelConfig)) {
      ctx.drawImage(this._backdropCanvas, 0, 0, CANVAS_W, CANVAS_H);
    } else {
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      this._renderStaticTerrace(ctx, levelConfig);
      this._renderStaticGridGuides(ctx);
    }
  }

  _renderStaticTerrace(ctx, levelConfig) {
    const theme = levelConfig.theme;

    // 1. Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // 2. Distant misty mountain ridge
    ctx.fillStyle = 'rgba(13, 24, 18, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, 320);
    ctx.quadraticCurveTo(220, 170, 460, 260);
    ctx.quadraticCurveTo(740, 140, 990, 240);
    ctx.quadraticCurveTo(1110, 280, CANVAS_W, 220);
    ctx.lineTo(CANVAS_W, CANVAS_H);
    ctx.lineTo(0, CANVAS_H);
    ctx.closePath();
    ctx.fill();

    // Soft moon / sun disc
    ctx.fillStyle = 'rgba(244, 239, 226, 0.1)';
    ctx.beginPath();
    ctx.arc(980, 118, 54, 0, Math.PI * 2);
    ctx.fill();

    // 3. Background Bonsai Silhouette Trees framing the terrace
    this._drawBonsaiTreeDecor(ctx, 74, 595, 1);
    if (theme.bonsaiStyle === 'twin-canopy') {
      this._drawBonsaiTreeDecor(ctx, 1126, 595, -1);
    }

    // 4. Main Miniature Bonsai Terrace Deck (mossy stone slab)
    const padX = GRID.x - 24;
    const padY = GRID.y - 24;
    const padW = GRID.cols * GRID.cell + 48;
    const padH = GRID.rows * GRID.cell + 48;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.roundRect(padX + 6, padY + 10, padW, padH, 18);
    ctx.fill();

    const deckGrad = ctx.createLinearGradient(padX, padY, padX, padY + padH);
    deckGrad.addColorStop(0, 'rgba(38, 56, 44, 0.92)');
    deckGrad.addColorStop(1, 'rgba(24, 37, 29, 0.96)');
    ctx.fillStyle = deckGrad;
    ctx.strokeStyle = 'rgba(217, 197, 154, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(padX, padY, padW, padH, 18);
    ctx.fill();
    ctx.stroke();

    // Moss patches on terrace corners
    ctx.fillStyle = 'rgba(72, 118, 76, 0.28)';
    ctx.beginPath();
    ctx.ellipse(padX + 60, padY + 34, 48, 16, -0.2, 0, Math.PI * 2);
    ctx.ellipse(padX + padW - 65, padY + 38, 52, 16, 0.18, 0, Math.PI * 2);
    ctx.fill();

    // Split-lane wooden border accent for Level 2
    if (levelConfig.id === 2) {
      const mid = gridToWorld(9, 5);
      ctx.fillStyle = 'rgba(92, 61, 40, 0.35)';
      ctx.beginPath();
      ctx.roundRect(mid.x - 16, GRID.y + 8, 32, GRID.rows * GRID.cell - 16, 10);
      ctx.fill();
    }
  }

  _drawBonsaiTreeDecor(ctx, baseX, baseY, dir) {
    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.scale(dir, 1);

    ctx.fillStyle = '#3b2c23';
    ctx.beginPath();
    ctx.roundRect(-42, 0, 84, 24, 6);
    ctx.fill();

    ctx.strokeStyle = '#5c402c';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.quadraticCurveTo(-18, -80, 14, -165);
    ctx.quadraticCurveTo(32, -220, -10, -280);
    ctx.stroke();

    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-4, -120);
    ctx.quadraticCurveTo(-45, -145, -62, -168);
    ctx.stroke();

    const pads = [
      { x: -58, y: -175, rx: 36, ry: 18, c: '#355e3b' },
      { x: 24, y: -195, rx: 42, ry: 20, c: '#3f6e46' },
      { x: -12, y: -285, rx: 48, ry: 22, c: '#4c8054' },
    ];
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _renderStaticGridGuides(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(217, 197, 154, 0.055)';
    ctx.lineWidth = 1;

    for (let c = 0; c <= GRID.cols; c++) {
      const x = GRID.x + c * GRID.cell;
      ctx.beginPath();
      ctx.moveTo(x, GRID.y);
      ctx.lineTo(x, GRID.y + GRID.rows * GRID.cell);
      ctx.stroke();
    }
    for (let r = 0; r <= GRID.rows; r++) {
      const y = GRID.y + r * GRID.cell;
      ctx.beginPath();
      ctx.moveTo(GRID.x, y);
      ctx.lineTo(GRID.x + GRID.cols * GRID.cell, y);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(217, 197, 154, 0.25)';
    ctx.font = '10px Consolas, monospace';
    ctx.textAlign = 'center';
    for (let c = 0; c < GRID.cols; c++) {
      const x = GRID.x + c * GRID.cell + GRID.cell * 0.5;
      ctx.fillText(String(c), x, GRID.y - 8);
    }
    ctx.restore();
  }

  _createPetals(count) {
    return Array.from({ length: count }, () => ({
      x: Math.random() * CANVAS_W,
      y: Math.random() * CANVAS_H,
      vx: 14 + Math.random() * 18,
      vy: 16 + Math.random() * 20,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 2.2,
      size: 3 + Math.random() * 3.5,
    }));
  }

  drawParticlesAndPetals(ctx, levelConfig) {
    if (this.activeParticles > 0) {
      ctx.save();
      for (let i = 0; i < this.activeParticles; i++) {
        const pt = this.particlePool[i];
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    const color = levelConfig.theme.petalColor || '#f2a6b3';
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.48;
    const petals = this.petals;
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}
