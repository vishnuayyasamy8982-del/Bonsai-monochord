/**
 * bridge.js
 * Movable wooden koma bridge along a monochord rail.
 * Supports smooth mouse dragging (with snap-to-fret on release) and keyboard steps.
 */

import { clamp, gridToWorld, lerp, GRID } from './physics.js';

export class Bridge {
  constructor(config) {
    this.id = config.id;
    this.monochordId = config.monochordId;
    this.col = config.startCol;
    this.renderCol = config.startCol;
    this.row = config.row;
    this.minCol = config.minCol;
    this.maxCol = config.maxCol;

    this.dragging = false;
    this.dragStartCol = config.startCol;
    this.previewCol = config.startCol;
    this.hovered = false;
    this.velocity = 0;
  }

  containsWorldPoint(wx, wy) {
    const pos = gridToWorld(this.renderCol, this.row);
    return Math.abs(wx - pos.x) <= 24 && Math.abs(wy - pos.y) <= 26;
  }

  startDrag() {
    this.dragging = true;
    this.dragStartCol = this.col;
    this.previewCol = this.col;
  }

  updateDrag(wx, maxAffordableStep) {
    if (!this.dragging) return;
    const rawCol = (wx - GRID.x) / GRID.cell - 0.5;
    let targetCol = Math.round(clamp(rawCol, this.minCol, this.maxCol));
    // Restrict drag preview to within affordable move budget from dragStartCol
    const delta = targetCol - this.dragStartCol;
    if (Math.abs(delta) > maxAffordableStep) {
      targetCol = this.dragStartCol + Math.sign(delta) * maxAffordableStep;
    }
    this.previewCol = targetCol;
    this.col = targetCol;
  }

  endDrag() {
    if (!this.dragging) return 0;
    this.dragging = false;
    const movedSteps = Math.abs(this.col - this.dragStartCol);
    return movedSteps;
  }

  cancelDrag() {
    if (!this.dragging) return;
    this.dragging = false;
    this.col = this.dragStartCol;
  }

  update(dt) {
    if (dt <= 0) return;
    const target = this.dragging ? this.previewCol : this.col;
    const prev = this.renderCol;
    const diff = target - prev;
    if (Math.abs(diff) < 1e-4) {
      this.renderCol = target;
      this.velocity = 0;
      return;
    }
    // Frame-rate independent exponential smoothing
    const alpha = 1 - Math.exp(-18 * dt);
    this.renderCol = lerp(prev, target, alpha);
    this.velocity = (this.renderCol - prev) / dt;
  }

  draw(ctx, isActive, d1) {
    const pos = gridToWorld(this.renderCol, this.row);
    const x = pos.x;
    const y = pos.y;

    ctx.save();

    // Active / hover selection aura
    if (isActive || this.hovered || this.dragging) {
      ctx.strokeStyle = this.dragging
        ? 'rgba(149, 213, 178, 0.9)'
        : isActive
        ? 'rgba(233, 196, 106, 0.85)'
        : 'rgba(244, 239, 226, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 22, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.beginPath();
    ctx.ellipse(x, y + 17, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Arched traditional wooden koma bridge body
    const bodyGrad = ctx.createLinearGradient(x - 14, y - 16, x + 14, y + 14);
    bodyGrad.addColorStop(0, '#e3b886');
    bodyGrad.addColorStop(0.6, '#b57c4a');
    bodyGrad.addColorStop(1, '#7c4f2b');

    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = isActive ? '#ffe8a3' : '#2d1c10';
    ctx.lineWidth = 1.8;

    ctx.beginPath();
    ctx.moveTo(x - 15, y + 14);
    ctx.lineTo(x - 7, y - 15);
    ctx.lineTo(x + 7, y - 15);
    ctx.lineTo(x + 15, y + 14);
    ctx.quadraticCurveTo(x, y + 6, x - 15, y + 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ivory string saddle on top
    ctx.fillStyle = '#f8f2e4';
    ctx.beginPath();
    ctx.roundRect(x - 6, y - 17, 12, 5, 2);
    ctx.fill();

    // Subtle d1 badge above bridge
    ctx.fillStyle = 'rgba(15, 25, 19, 0.85)';
    ctx.strokeStyle = isActive ? '#e9c46a' : 'rgba(217, 197, 154, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x - 18, y - 38, 36, 17, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f4efe2';
    ctx.font = 'bold 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`d₁=${d1}`, x, y - 29);

    ctx.restore();
  }
}
