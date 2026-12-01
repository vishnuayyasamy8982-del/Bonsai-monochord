/**
 * renderer.js
 * High-performance Canvas 2D renderer for Bonsai Monochord (Phase 04 Environment):
 * - HiDPI backing-store scaling (dpr capped at 2)
 * - Offscreen static backdrop cache (multi-layer misty mountains, sunbeams, detailed bonsai trees,
 *   zen stone terrace, wooden platforms, decorative arched footbridge, stone lanterns, grid guides)
 * - Lightweight live environmental animations (lantern glow, pollen motes, petals, pooled particles)
 */

import { CANVAS_W, CANVAS_H, GRID, gridToWorld } from './physics.js';

const MAX_PARTICLES = 180;

export class TerraceRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.animTime = 0;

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
    this.motes = this._createMotes(12);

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
      this._cachedLevelId = null;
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
    this.animTime += dt * motionScale;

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

    const motes = this.motes;
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      m.phase += dt * m.speed * motionScale;
      m.x += Math.sin(m.phase * 0.7) * 8 * dt * motionScale;
      m.y += Math.cos(m.phase) * 6 * dt * motionScale;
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

    // Subtle live stone-lantern glow pulse (lightweight radial overlay)
    this._drawLiveLanternGlow(ctx, levelConfig);
  }

  _renderStaticTerrace(ctx, levelConfig) {
    const theme = levelConfig.theme;

    // 1. Atmospheric Sky Gradient
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(0.65, theme.skyBottom);
    sky.addColorStop(1, '#0d1711');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // 2. Soft Sun / Moon Halo & Diagonal Natural Light Shafts
    const sunX = levelConfig.id === 1 ? 975 : 600;
    const sunY = levelConfig.id === 1 ? 112 : 96;
    const sunHalo = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 165);
    sunHalo.addColorStop(0, 'rgba(255, 245, 214, 0.22)');
    sunHalo.addColorStop(0.45, 'rgba(233, 196, 106, 0.08)');
    sunHalo.addColorStop(1, 'rgba(233, 196, 106, 0)');
    ctx.fillStyle = sunHalo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 165, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(248, 242, 224, 0.14)';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 44, 0, Math.PI * 2);
    ctx.fill();

    // 3. Multi-layered Distant Mountains (Background Depth)
    ctx.fillStyle = 'rgba(18, 32, 24, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, 290);
    ctx.quadraticCurveTo(180, 150, 390, 235);
    ctx.quadraticCurveTo(640, 115, 890, 225);
    ctx.quadraticCurveTo(1060, 165, CANVAS_W, 210);
    ctx.lineTo(CANVAS_W, CANVAS_H);
    ctx.lineTo(0, CANVAS_H);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(12, 23, 17, 0.72)';
    ctx.beginPath();
    ctx.moveTo(0, 360);
    ctx.quadraticCurveTo(230, 245, 490, 315);
    ctx.quadraticCurveTo(750, 215, 1010, 305);
    ctx.quadraticCurveTo(1120, 330, CANVAS_W, 285);
    ctx.lineTo(CANVAS_W, CANVAS_H);
    ctx.lineTo(0, CANVAS_H);
    ctx.closePath();
    ctx.fill();

    // Horizon mist band
    const mist = ctx.createLinearGradient(0, 260, 0, 440);
    mist.addColorStop(0, 'rgba(183, 199, 184, 0.05)');
    mist.addColorStop(1, 'rgba(183, 199, 184, 0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, 260, CANVAS_W, 180);

    // Distant decorative bamboo stalks on outer margins
    this._drawBambooSilhouettes(ctx);

    // 4. Flanking Miniature Bonsai / Bamboo Decor
    if (theme.bonsaiStyle === 'bamboo-maze') {
      this._drawBambooSilhouettes(ctx);
      this._drawBonsaiTreeDecor(ctx, 70, 598, 1);
      this._drawStoneLanternDecor(ctx, 1134, 575);
    } else if (theme.bonsaiStyle === 'twin-canopy') {
      this._drawBonsaiTreeDecor(ctx, 70, 598, 1);
      this._drawBonsaiTreeDecor(ctx, 1130, 598, -1);
    } else {
      this._drawBonsaiTreeDecor(ctx, 70, 598, 1);
      this._drawStoneLanternDecor(ctx, 1134, 575);
    }

    // 5. Main Miniature Bonsai Terrace Deck (Stepped Stone & Zen Sand Frame)
    const padX = GRID.x - 26;
    const padY = GRID.y - 26;
    const padW = GRID.cols * GRID.cell + 52;
    const padH = GRID.rows * GRID.cell + 52;

    // Outer terrace shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.roundRect(padX + 8, padY + 12, padW, padH, 20);
    ctx.fill();

    // Stone retaining border
    ctx.fillStyle = '#25332b';
    ctx.strokeStyle = 'rgba(217, 197, 154, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(padX, padY, padW, padH, 20);
    ctx.fill();
    ctx.stroke();

    // Inner recessed mossy courtyard surface (kept calm & low-contrast for puzzle clarity)
    const deckGrad = ctx.createLinearGradient(padX + 10, padY + 10, padX + 10, padY + padH - 10);
    deckGrad.addColorStop(0, 'rgba(32, 49, 38, 0.96)');
    deckGrad.addColorStop(1, 'rgba(20, 32, 25, 0.98)');
    ctx.fillStyle = deckGrad;
    ctx.strokeStyle = 'rgba(127, 148, 131, 0.18)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(padX + 10, padY + 10, padW - 20, padH - 20, 14);
    ctx.fill();
    ctx.stroke();

    // Subtle raked zen sand ripples in calm corners (decorative only)
    this._drawZenCornerDetails(ctx, padX, padY, padW, padH);

    // Decorative Tranquil Stream & Arched Japanese Footbridge (Level 1 upper-left & Level 2 divider)
    if (levelConfig.id === 1) {
      this._drawDecorativeStreamAndBridge(ctx, padX + padW - 178, padY + 58);
    } else {
      // Split-lane cedar deck divider + stone lanterns
      const mid = gridToWorld(9, 5);
      this._drawWoodenDeck(ctx, mid.x - 18, GRID.y + 8, 36, GRID.rows * GRID.cell - 16, true);
      this._drawStoneLanternDecor(ctx, 56, 224);
      this._drawStoneLanternDecor(ctx, 1144, 224);
    }

    // Wooden Cedar Platforms beneath monochord arrays (grounds the strings visually)
    for (let i = 0; i < levelConfig.monochords.length; i++) {
      const m = levelConfig.monochords[i];
      const startCol = Math.min(m.anchorCol, m.trackMinCol);
      const endCol = Math.max(m.anchorCol, m.trackMaxCol);
      const pL = gridToWorld(startCol, m.row);
      const pR = gridToWorld(endCol, m.row);
      this._drawWoodenDeck(ctx, pL.x - 32, pL.y - 22, pR.x - pL.x + 64, 56, false);
    }

    // 6. Soft Diagonal Natural Sunlight Overlay across terrace
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let s = 0; s < 3; s++) {
      const bx = 260 + s * 280;
      const beam = ctx.createLinearGradient(bx, 0, bx - 140, CANVAS_H);
      beam.addColorStop(0, 'rgba(255, 242, 204, 0.045)');
      beam.addColorStop(0.6, 'rgba(255, 242, 204, 0.018)');
      beam.addColorStop(1, 'rgba(255, 242, 204, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + 110, 0);
      ctx.lineTo(bx - 120, CANVAS_H);
      ctx.lineTo(bx - 230, CANVAS_H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawBambooSilhouettes(ctx) {
    const stalks = [26, 44, 1158, 1176];
    ctx.save();
    ctx.strokeStyle = 'rgba(42, 66, 50, 0.28)';
    ctx.lineWidth = 4;
    for (let i = 0; i < stalks.length; i++) {
      const x = stalks[i];
      ctx.beginPath();
      ctx.moveTo(x, CANVAS_H);
      ctx.lineTo(x + (i % 2 === 0 ? 6 : -6), 110);
      ctx.stroke();

      // Bamboo node joints
      ctx.strokeStyle = 'rgba(183, 199, 184, 0.12)';
      ctx.lineWidth = 1.5;
      for (let y = 170; y < 600; y += 72) {
        ctx.beginPath();
        ctx.moveTo(x - 4, y);
        ctx.lineTo(x + 5, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(42, 66, 50, 0.28)';
      ctx.lineWidth = 4;
    }
    ctx.restore();
  }

  _drawZenCornerDetails(ctx, padX, padY, padW, padH) {
    ctx.save();
    // Soft muted moss cushions in non-interactive outer rim
    ctx.fillStyle = 'rgba(66, 108, 70, 0.24)';
    ctx.beginPath();
    ctx.ellipse(padX + 58, padY + 32, 42, 13, -0.18, 0, Math.PI * 2);
    ctx.ellipse(padX + padW - 60, padY + padH - 32, 46, 14, 0.16, 0, Math.PI * 2);
    ctx.fill();

    // Subtle raked sand arcs near bottom-left terrace corner
    ctx.strokeStyle = 'rgba(217, 197, 154, 0.06)';
    ctx.lineWidth = 1.2;
    for (let r = 18; r <= 42; r += 8) {
      ctx.beginPath();
      ctx.arc(padX + 46, padY + padH - 42, r, -Math.PI * 0.45, 0.15);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawWoodenDeck(ctx, x, y, w, h, vertical) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 4, w, h, 10);
    ctx.fill();

    ctx.fillStyle = 'rgba(62, 43, 30, 0.58)';
    ctx.strokeStyle = 'rgba(156, 114, 80, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();

    // Plank grooves
    ctx.strokeStyle = 'rgba(24, 15, 10, 0.35)';
    ctx.lineWidth = 1;
    if (vertical) {
      for (let py = y + 28; py < y + h - 10; py += 36) {
        ctx.beginPath();
        ctx.moveTo(x + 4, py);
        ctx.lineTo(x + w - 4, py);
        ctx.stroke();
      }
    } else {
      for (let px = x + 36; px < x + w - 16; px += 48) {
        ctx.beginPath();
        ctx.moveTo(px, y + 4);
        ctx.lineTo(px, y + h - 4);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawDecorativeStreamAndBridge(ctx, cx, cy) {
    ctx.save();
    // Small decorative water basin in upper-right corner (non-interactive)
    ctx.fillStyle = 'rgba(42, 82, 86, 0.32)';
    ctx.strokeStyle = 'rgba(149, 213, 178, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 78, 22, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Decorative miniature arched cedar footbridge (softly shaded so it stays background)
    ctx.strokeStyle = 'rgba(130, 92, 62, 0.52)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 42, cy + 4);
    ctx.quadraticCurveTo(cx, cy - 18, cx + 42, cy + 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(198, 156, 109, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 38, cy - 4);
    ctx.quadraticCurveTo(cx, cy - 25, cx + 38, cy - 6);
    ctx.stroke();
    ctx.restore();
  }

  _drawStoneLanternDecor(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);

    // Base & post
    ctx.fillStyle = '#47564e';
    ctx.beginPath();
    ctx.roundRect(-14, 14, 28, 10, 3);
    ctx.roundRect(-6, -12, 12, 28, 2);
    ctx.fill();

    // Lantern firebox
    ctx.fillStyle = '#334039';
    ctx.fillRect(-11, -30, 22, 18);
    ctx.fillStyle = 'rgba(255, 214, 130, 0.72)';
    ctx.fillRect(-5, -26, 10, 10);

    // Curved stone roof (kasa)
    ctx.fillStyle = '#586960';
    ctx.beginPath();
    ctx.moveTo(-20, -29);
    ctx.quadraticCurveTo(0, -48, 20, -29);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#6c7f75';
    ctx.beginPath();
    ctx.arc(0, -41, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawLiveLanternGlow(ctx, levelConfig) {
    const pulse = 0.85 + Math.sin(this.animTime * 2.2) * 0.15;
    const positions =
      levelConfig.id === 2
        ? [
            { x: 56, y: 203 },
            { x: 1144, y: 203 },
          ]
        : [{ x: 1134, y: 554 }];

    ctx.save();
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 46 * pulse);
      glow.addColorStop(0, 'rgba(255, 220, 140, 0.24)');
      glow.addColorStop(1, 'rgba(255, 220, 140, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 46 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawBonsaiTreeDecor(ctx, baseX, baseY, dir) {
    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.scale(dir, 1);

    // Glazed suiban ceramic bonsai pot
    const potGrad = ctx.createLinearGradient(-44, 0, 44, 24);
    potGrad.addColorStop(0, '#4f3a2d');
    potGrad.addColorStop(1, '#2b1e17');
    ctx.fillStyle = potGrad;
    ctx.strokeStyle = 'rgba(217, 197, 154, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-44, 0, 88, 24, 6);
    ctx.fill();
    ctx.stroke();

    // Pot rim & moss bed
    ctx.fillStyle = '#624838';
    ctx.beginPath();
    ctx.roundRect(-48, -4, 96, 7, 3);
    ctx.fill();

    ctx.fillStyle = '#3f6a45';
    ctx.beginPath();
    ctx.ellipse(0, -4, 34, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gnarled S-curve main trunk + nebari roots
    ctx.strokeStyle = '#5c402c';
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.quadraticCurveTo(-20, -82, 16, -168);
    ctx.quadraticCurveTo(34, -222, -10, -282);
    ctx.stroke();

    // Subtle sunlit bark highlight along trunk
    ctx.strokeStyle = 'rgba(176, 132, 94, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(4, -8);
    ctx.quadraticCurveTo(-14, -82, 20, -166);
    ctx.stroke();

    // Twisting secondary branches
    ctx.strokeStyle = '#5c402c';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(-4, -118);
    ctx.quadraticCurveTo(-45, -142, -62, -168);
    ctx.stroke();

    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(14, -195);
    ctx.quadraticCurveTo(42, -210, 52, -225);
    ctx.stroke();

    // Multi-layered pine foliage pads (shadow -> mid -> sunlit crown)
    const pads = [
      { x: -60, y: -174, rx: 38, ry: 18 },
      { x: 50, y: -230, rx: 32, ry: 15 },
      { x: 18, y: -192, rx: 40, ry: 19 },
      { x: -12, y: -286, rx: 50, ry: 23 },
    ];
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      ctx.fillStyle = '#284a2f';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 4, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#3d6d45';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx * 0.92, p.ry * 0.88, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(127, 176, 105, 0.45)';
      ctx.beginPath();
      ctx.ellipse(p.x - 4, p.y - 5, p.rx * 0.58, p.ry * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _renderStaticGridGuides(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(217, 197, 154, 0.05)';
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

    ctx.fillStyle = 'rgba(217, 197, 154, 0.24)';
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

  _createMotes(count) {
    return Array.from({ length: count }, () => ({
      x: 90 + Math.random() * (CANVAS_W - 180),
      y: 70 + Math.random() * (CANVAS_H - 140),
      phase: Math.random() * Math.PI * 2,
      speed: 0.9 + Math.random() * 1.1,
      size: 1.5 + Math.random() * 1.8,
    }));
  }

  drawLevel1Guide(ctx, bridge, sight) {
    if (!bridge || !sight) return;
    const pulse = 0.65 + Math.sin(this.animTime * 4) * 0.35;
    const isAtTargetCol = bridge.col === 6;

    ctx.save();
    if (!isAtTargetCol) {
      // Highlight target fret col 6 on the monochord rail
      const targetPos = gridToWorld(6, bridge.row);
      ctx.strokeStyle = `rgba(233, 196, 106, ${0.45 + pulse * 0.4})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(targetPos.x, targetPos.y, 20 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Label above target slot
      ctx.fillStyle = 'rgba(15, 25, 19, 0.88)';
      ctx.beginPath();
      ctx.roundRect(targetPos.x - 24, targetPos.y - 42, 48, 16, 5);
      ctx.fill();
      ctx.fillStyle = '#e9c46a';
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('col 6', targetPos.x, targetPos.y - 34);
    } else if (sight.evaluation && sight.evaluation.matched) {
      // Show d2 = 8 rebound callout near the (6,4) stone bumper
      const bmpPos = gridToWorld(6, 4);
      ctx.fillStyle = 'rgba(15, 25, 19, 0.88)';
      ctx.strokeStyle = 'rgba(99, 185, 124, 0.75)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bmpPos.x - 32, bmpPos.y - 40, 64, 17, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#95d5b2';
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('d₂ = 8', bmpPos.x, bmpPos.y - 31.5);
    }
    ctx.restore();
  }

  drawParticlesAndPetals(ctx, levelConfig) {
    // Drifting golden light motes (subtle environmental depth)
    ctx.save();
    const motes = this.motes;
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      const alpha = 0.14 + Math.sin(m.phase * 1.5) * 0.1;
      ctx.fillStyle = `rgba(255, 240, 185, ${Math.max(0.03, alpha)})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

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
    ctx.globalAlpha = 0.45;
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
