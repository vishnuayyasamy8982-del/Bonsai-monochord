/**
 * bridge.js
 * Movable wooden koma bridge along a monochord rail.
 * Enforces rail boundaries, non-overlapping bridge constraints, deadzone-guarded
 * mouse dragging, tactile boundary bump animation, and clear selection feedback.
 */

import { clamp, gridToWorld, lerp, GRID } from './physics.js';

const DRAG_DEADZONE_PX = 6;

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
    this.dragMovedPastDeadzone = false;
    this.dragStartCol = config.startCol;
    this.dragStartWorldX = 0;
    this.dragGrabOffsetX = 0;
    this.previewCol = config.startCol;

    this.hovered = false;
    this.velocity = 0;
    this.selectionPulse = 0;
    this.lift = 0;
    this.bumpOffset = 0;
  }

  containsWorldPoint(wx, wy) {
    const pos = gridToWorld(this.renderCol, this.row);
    return Math.abs(wx - pos.x) <= 24 && Math.abs(wy - pos.y) <= 26;
  }

  /**
   * Aligns bridge limits strictly inside its host monochord platform bounds
   * and ensures the bridge cannot overlap the anchor peg.
   */
  constrainToPlatform(monochord) {
    if (!monochord) return;
    this.row = monochord.row;
    this.minCol = Math.max(this.minCol, monochord.trackMinCol);
    this.maxCol = Math.min(this.maxCol, monochord.trackMaxCol);

    if (this.col > monochord.anchorCol) {
      this.minCol = Math.max(this.minCol, monochord.anchorCol + 1);
    } else if (this.col < monochord.anchorCol) {
      this.maxCol = Math.min(this.maxCol, monochord.anchorCol - 1);
    }

    this.col = clamp(this.col, this.minCol, this.maxCol);
    this.renderCol = this.col;
    this.previewCol = this.col;
  }

  /**
   * Computes valid [minAllowed, maxAllowed] column bounds respecting rail limits,
   * other bridges sharing the same monochord rail, blocking rail knots, and move budget.
   */
  getValidBounds(
    otherBridges = [],
    maxAffordableStep = Infinity,
    originCol = this.col,
    knots = []
  ) {
    let minAllowed = this.minCol;
    let maxAllowed = this.maxCol;

    for (let i = 0; i < otherBridges.length; i++) {
      const other = otherBridges[i];
      if (other.id === this.id || other.monochordId !== this.monochordId) continue;
      if (other.col < originCol) {
        minAllowed = Math.max(minAllowed, other.col + 1);
      } else if (other.col > originCol) {
        maxAllowed = Math.min(maxAllowed, other.col - 1);
      }
    }

    // Prevent sliding onto or through any blocking knot located on the bridge rail
    for (let i = 0; i < knots.length; i++) {
      const k = knots[i];
      if (k.row !== this.row || !k.isBlocking()) continue;
      if (k.col < originCol) {
        minAllowed = Math.max(minAllowed, k.col + 1);
      } else if (k.col > originCol) {
        maxAllowed = Math.min(maxAllowed, k.col - 1);
      }
    }

    if (Number.isFinite(maxAffordableStep)) {
      minAllowed = Math.max(minAllowed, originCol - maxAffordableStep);
      maxAllowed = Math.min(maxAllowed, originCol + maxAffordableStep);
    }

    return {
      min: Math.min(minAllowed, originCol),
      max: Math.max(maxAllowed, originCol),
    };
  }

  triggerBoundaryBump(dir) {
    this.bumpOffset = Math.sign(dir) * 0.14;
  }

  startDrag(wx = null) {
    const pos = gridToWorld(this.renderCol, this.row);
    this.dragging = true;
    this.dragMovedPastDeadzone = false;
    this.dragStartCol = this.col;
    this.dragStartWorldX = wx !== null ? wx : pos.x;
    this.dragGrabOffsetX = wx !== null ? wx - pos.x : 0;
    this.previewCol = this.col;
  }

  updateDrag(wx, maxAffordableStep, otherBridges = [], knots = []) {
    if (!this.dragging) return;
    if (!this.dragMovedPastDeadzone) {
      if (Math.abs(wx - this.dragStartWorldX) < DRAG_DEADZONE_PX) {
        return;
      }
      this.dragMovedPastDeadzone = true;
    }

    const adjustedX = wx - this.dragGrabOffsetX;
    const rawCol = (adjustedX - GRID.x) / GRID.cell - 0.5;
    const bounds = this.getValidBounds(otherBridges, maxAffordableStep, this.dragStartCol, knots);
    const targetCol = Math.round(clamp(rawCol, bounds.min, bounds.max));

    this.previewCol = targetCol;
    this.col = targetCol;
  }

  endDrag() {
    if (!this.dragging) return 0;
    this.dragging = false;
    this.dragMovedPastDeadzone = false;
    return Math.abs(this.col - this.dragStartCol);
  }

  cancelDrag() {
    if (!this.dragging) return;
    this.dragging = false;
    this.dragMovedPastDeadzone = false;
    this.col = this.dragStartCol;
    this.previewCol = this.dragStartCol;
  }

  update(dt) {
    if (dt <= 0) return;
    this.selectionPulse += dt * 3.4;

    const targetLift = this.dragging ? 3 : 0;
    this.lift = lerp(this.lift, targetLift, 1 - Math.exp(-20 * dt));

    if (Math.abs(this.bumpOffset) > 1e-4) {
      this.bumpOffset *= Math.exp(-16 * dt);
    } else {
      this.bumpOffset = 0;
    }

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
    const pos = gridToWorld(this.renderCol + this.bumpOffset, this.row);
    const x = pos.x;
    const y = pos.y - this.lift;

    ctx.save();

    // Drag start ghost marker + net move cost badge
    if (this.dragging && this.col !== this.dragStartCol) {
      const startPos = gridToWorld(this.dragStartCol, this.row);
      ctx.save();
      ctx.strokeStyle = 'rgba(233, 196, 106, 0.55)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(startPos.x, startPos.y, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Active / hover selection aura
    if (isActive || this.hovered || this.dragging) {
      const pulseRadius = isActive ? 22 + Math.sin(this.selectionPulse) * 2 : 22;
      ctx.strokeStyle = this.dragging
        ? 'rgba(149, 213, 178, 0.95)'
        : isActive
        ? 'rgba(233, 196, 106, 0.88)'
        : 'rgba(244, 239, 226, 0.45)';
      ctx.lineWidth = isActive ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.arc(x, y, pulseRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle directional chevrons flanking the selected bridge
      if (isActive) {
        ctx.font = 'bold 12px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle =
          this.col > this.minCol ? 'rgba(233, 196, 106, 0.9)' : 'rgba(217, 197, 154, 0.22)';
        ctx.fillText('‹', x - 26, y);
        ctx.fillStyle =
          this.col < this.maxCol ? 'rgba(233, 196, 106, 0.9)' : 'rgba(217, 197, 154, 0.22)';
        ctx.fillText('›', x + 26, y);
      }
    }

    // Drop shadow (stays on rail plane while bridge lifts)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.beginPath();
    ctx.ellipse(x, pos.y + 17, 16 - this.lift * 0.6, 5, 0, 0, Math.PI * 2);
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

    // Subtle d1 badge (plus net drag cost when dragging)
    const dragCost = this.dragging ? Math.abs(this.col - this.dragStartCol) : 0;
    const badgeText = dragCost > 0 ? `d₁=${d1} (-${dragCost})` : `d₁=${d1}`;
    const badgeW = dragCost > 0 ? 64 : 36;

    ctx.fillStyle = 'rgba(15, 25, 19, 0.88)';
    ctx.strokeStyle = dragCost > 0 ? '#95d5b2' : isActive ? '#e9c46a' : 'rgba(217, 197, 154, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x - badgeW * 0.5, y - 38, badgeW, 17, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f4efe2';
    ctx.font = 'bold 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, x, y - 29);

    ctx.restore();
  }
}
