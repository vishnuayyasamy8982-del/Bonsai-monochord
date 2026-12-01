/**
 * obstacles.js
 * Angled Bumper Walls (45° reflectors), Branch Knots (static bark & overgrowing sprouts),
 * and Target Resonance Bells.
 */

import {
  gridToWorld,
  isPointNearGridCell,
  getBumperAngleRad,
  lerp,
} from './physics.js';

export class BumperWall {
  constructor(config) {
    this.id = config.id;
    this.col = config.col;
    this.row = config.row;
    this.slash = config.slash; // '/' | '\\' | '-' | '|'
    this.angleRad = config.angleRad ?? getBumperAngleRad(this.slash);
    this.renderAngle = this.angleRad;
    this.adjustable = Boolean(config.adjustable);
    this.hitTimer = 0;
    this.recoilX = 0;
    this.recoilY = 0;
    this.hovered = false;
  }

  toggle() {
    if (!this.adjustable) return false;
    this.slash = this.slash === '/' ? '\\' : '/';
    this.angleRad = getBumperAngleRad(this.slash);
    this.hitTimer = 0.28;
    return true;
  }

  triggerHit(inDirX = 0, inDirY = 0) {
    this.hitTimer = 0.48;
    this.recoilX = inDirX * 3.2;
    this.recoilY = inDirY * 3.2;
  }

  containsWorldPoint(wx, wy) {
    return isPointNearGridCell(wx, wy, this.col, this.row, 24);
  }

  update(dt) {
    if (dt <= 0) return;
    if (this.hitTimer > 0) {
      this.hitTimer = Math.max(0, this.hitTimer - dt);
    }
    if (Math.abs(this.recoilX) > 0.02 || Math.abs(this.recoilY) > 0.02) {
      const damp = Math.exp(-18 * dt);
      this.recoilX *= damp;
      this.recoilY *= damp;
    } else {
      this.recoilX = 0;
      this.recoilY = 0;
    }

    const angleDiff = this.angleRad - this.renderAngle;
    if (Math.abs(angleDiff) < 1e-3) {
      this.renderAngle = this.angleRad;
    } else {
      this.renderAngle = lerp(this.renderAngle, this.angleRad, 1 - Math.exp(-22 * dt));
    }
  }

  draw(ctx) {
    const pos = gridToWorld(this.col, this.row);
    const x = pos.x + this.recoilX;
    const y = pos.y + this.recoilY;

    ctx.save();
    ctx.translate(x, y);

    // Pedestal shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.arc(0, 2, 19, 0, Math.PI * 2);
    ctx.fill();

    if (this.adjustable) {
      ctx.strokeStyle = this.hovered
        ? 'rgba(233, 196, 106, 0.95)'
        : 'rgba(233, 196, 106, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Dual rebound acoustic shockwave rings on hit
    if (this.hitTimer > 0) {
      const p = 1 - this.hitTimer / 0.48;
      ctx.strokeStyle = `rgba(149, 213, 178, ${(1 - p) * 0.95})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 14 + p * 22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 243, 176, ${(1 - p) * 0.75})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 10 + p * 12, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Smoothly interpolated bumper surface angle
    const angle = this.renderAngle;
    ctx.rotate(angle);

    // Bumper plank (polished stone for fixed, golden bamboo for adjustable)
    const plankGrad = ctx.createLinearGradient(-20, -5, 20, 5);
    if (this.adjustable) {
      plankGrad.addColorStop(0, '#e9c46a');
      plankGrad.addColorStop(0.5, '#d4a373');
      plankGrad.addColorStop(1, '#9c6644');
    } else {
      plankGrad.addColorStop(0, '#8fa399');
      plankGrad.addColorStop(0.5, '#62786e');
      plankGrad.addColorStop(1, '#3c4d45');
    }

    ctx.fillStyle = plankGrad;
    ctx.strokeStyle = this.hitTimer > 0 ? '#fff3b0' : '#1b2620';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-21, -5, 42, 10, 4);
    ctx.fill();
    ctx.stroke();

    // Specular edge glint along the angled reflective wall face
    ctx.strokeStyle =
      this.hitTimer > 0 ? 'rgba(255, 250, 220, 0.95)' : 'rgba(244, 239, 226, 0.32)';
    ctx.lineWidth = this.hitTimer > 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(-17, -2.5);
    ctx.lineTo(17, -2.5);
    ctx.stroke();

    // Center pivot pin & interactive rotation emblem on adjustable bamboo bumpers
    if (this.adjustable) {
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(-angle);
      ctx.fillStyle = 'rgba(255, 243, 176, 0.9)';
      ctx.font = 'bold 10px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('↻', 16, -13);
    }

    ctx.restore();
  }
}

export class BranchKnot {
  constructor(config) {
    this.id = config.id;
    this.col = config.col;
    this.row = config.row;
    this.kind = config.kind || 'bark'; // 'bark' (permanent) | 'sprout' (prunable & move-driven growth)
    this.stage = config.kind === 'bark' ? 2 : (config.initialStage ?? 1);
    this.growEveryMoves = config.growEveryMoves || 0;
    this.movesCounter = 0;
    this.hitTimer = 0;
    this.pruneTimer = 0;
    this.hovered = false;
    this.swayPhase = Math.random() * Math.PI * 2;
  }

  isBlocking() {
    if (this.kind === 'bark') return true;
    return this.stage >= 2;
  }

  canPrune() {
    return this.kind === 'sprout' && this.stage > 0;
  }

  getCollisionRadius() {
    if (this.kind === 'bark') return 19;
    return this.stage === 0 ? 9 : this.stage === 1 ? 14 : 19;
  }

  movesUntilOvergrow() {
    if (this.kind !== 'sprout' || this.growEveryMoves <= 0 || this.stage >= 2) return Infinity;
    return this.growEveryMoves - this.movesCounter;
  }

  onPlayerMove() {
    if (this.kind !== 'sprout' || this.growEveryMoves <= 0 || this.stage >= 2) {
      return false;
    }
    this.movesCounter += 1;
    if (this.movesCounter >= this.growEveryMoves) {
      this.movesCounter = 0;
      this.stage = Math.min(2, this.stage + 1);
      return this.stage === 2; // true if just became overgrown
    }
    return false;
  }

  prune() {
    if (!this.canPrune()) return false;
    this.stage = 0;
    this.movesCounter = 0;
    this.pruneTimer = 0.45;
    return true;
  }

  triggerHit() {
    this.hitTimer = 0.55;
  }

  containsWorldPoint(wx, wy) {
    const hitRadius = Math.max(18, this.getCollisionRadius() + 3);
    return isPointNearGridCell(wx, wy, this.col, this.row, hitRadius);
  }

  update(dt) {
    this.swayPhase += dt * 1.8;
    if (this.hitTimer > 0) this.hitTimer = Math.max(0, this.hitTimer - dt);
    if (this.pruneTimer > 0) this.pruneTimer = Math.max(0, this.pruneTimer - dt);
  }

  draw(ctx, pruneMode) {
    const pos = gridToWorld(this.col, this.row);
    const sway = Math.sin(this.swayPhase) * 1.2;
    const hitShake =
      this.hitTimer > 0 ? Math.sin(this.hitTimer * 58) * 3.2 * (this.hitTimer / 0.55) : 0;
    const x = pos.x + sway + hitShake;
    const y = pos.y;

    ctx.save();
    ctx.translate(x, y);

    // Expanding crimson impact shockwave on collision
    if (this.hitTimer > 0) {
      const p = 1 - this.hitTimer / 0.55;
      ctx.strokeStyle = `rgba(224, 108, 101, ${1 - p})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 16 + p * 18, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Expanding jade trim ring when pruned
    if (this.pruneTimer > 0) {
      const p = 1 - this.pruneTimer / 0.45;
      ctx.strokeStyle = `rgba(149, 213, 178, ${1 - p})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 10 + p * 18, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (this.kind === 'bark') {
      // Ancient gnarled ironwood bark knot (unprunable)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.arc(0, 3, 20, 0, Math.PI * 2);
      ctx.fill();

      // Radiating woody root spurs
      ctx.strokeStyle = '#3b2619';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      for (let s = 0; s < 4; s++) {
        const ang = (s / 4) * Math.PI * 2 + 0.4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 10, Math.sin(ang) * 10);
        ctx.lineTo(Math.cos(ang) * 20, Math.sin(ang) * 20);
        ctx.stroke();
      }

      ctx.fillStyle = this.hitTimer > 0 ? '#a8423f' : '#4a3222';
      ctx.strokeStyle = this.hitTimer > 0 ? '#ff9994' : '#24170e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const r = i % 2 === 0 ? 18.5 : 13.5;
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Concentric burl grain rings
      ctx.strokeStyle = '#704e36';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.stroke();

      // Moss tuft
      ctx.fillStyle = '#4c7a49';
      ctx.beginPath();
      ctx.arc(-6, -8, 5, 0, Math.PI * 2);
      ctx.arc(5, -9, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Overgrowing sprout knot (prunable)
      const blocking = this.isBlocking();
      const radius = this.getCollisionRadius();
      const movesLeft = this.movesUntilOvergrow();
      const urgent = !blocking && movesLeft <= 2;

      // Imminent overgrowth warning pulse or prune target highlight
      if (urgent) {
        const warnAlpha = 0.45 + Math.sin(this.swayPhase * 3.5) * 0.35;
        ctx.strokeStyle = `rgba(242, 166, 179, ${warnAlpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.stroke();
      } else if (this.canPrune() && (pruneMode || this.hovered)) {
        ctx.strokeStyle = '#f2a6b3';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, 23, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (blocking) {
        // Subtle hazard aura when sprout is overgrown & blocking
        ctx.strokeStyle = this.hitTimer > 0 ? '#ff9994' : 'rgba(233, 196, 106, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, radius + 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = blocking
        ? this.hitTimer > 0
          ? '#e06c65'
          : '#386641'
        : this.stage === 1
        ? 'rgba(106, 153, 78, 0.78)'
        : 'rgba(149, 213, 178, 0.35)';
      ctx.strokeStyle = blocking ? '#e9c46a' : urgent ? '#f2a6b3' : '#74c69d';
      ctx.lineWidth = blocking ? 2.2 : 1.5;

      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Leaf petals around sprout
      const leafCount = this.stage === 0 ? 2 : this.stage === 1 ? 4 : 6;
      ctx.fillStyle = blocking ? '#a7c957' : '#74c69d';
      for (let i = 0; i < leafCount; i++) {
        const ang = (i / leafCount) * Math.PI * 2 + this.swayPhase * 0.2;
        ctx.save();
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(radius + 3, 0, 5, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Growth countdown pill when growing
      if (this.growEveryMoves > 0 && this.stage < 2) {
        ctx.fillStyle = 'rgba(15, 25, 19, 0.9)';
        ctx.strokeStyle = urgent ? '#f2a6b3' : 'rgba(217, 197, 154, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-13, 13, 26, 14, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = urgent ? '#f2a6b3' : '#e9c46a';
        ctx.font = 'bold 9px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${movesLeft}m`, 0, 20);
      }
    }

    ctx.restore();
  }
}

export class TargetBell {
  constructor(config) {
    this.id = config.id;
    this.label = config.label;
    this.col = config.col;
    this.row = config.row;
    this.targetA = config.targetA;
    this.targetB = config.targetB;
    this.monochordId = config.monochordId || null;
    this.harmonized = false;
    this.pulsePhase = Math.random() * Math.PI * 2;
    this.flashTimer = 0;
    this.lastFeedbackType = null;
  }

  get ratioText() {
    return `${this.targetA} : ${this.targetB}`;
  }

  markHarmonized() {
    this.harmonized = true;
    this.lastFeedbackType = 'match';
    this.flashTimer = 1.0;
  }

  triggerMismatchFlash() {
    this.lastFeedbackType = 'mismatch';
    this.flashTimer = 0.75;
  }

  containsWorldPoint(wx, wy) {
    return isPointNearGridCell(wx, wy, this.col, this.row, 26);
  }

  update(dt) {
    this.pulsePhase += dt * (this.harmonized ? 3.5 : 2.0);
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
    }
  }

  draw(ctx) {
    const pos = gridToWorld(this.col, this.row);
    const x = pos.x;
    const y = pos.y;

    ctx.save();
    ctx.translate(x, y);

    // Resonance aura rings
    const ringR = 22 + Math.sin(this.pulsePhase) * 3;
    ctx.strokeStyle = this.harmonized
      ? 'rgba(99, 185, 124, 0.78)'
      : 'rgba(233, 196, 106, 0.45)';
    ctx.lineWidth = this.harmonized ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // Bell body (Japanese bronze/jade furin) + subtle top hanging hook
    ctx.strokeStyle = 'rgba(233, 196, 106, 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(0, -19);
    ctx.stroke();

    const grad = ctx.createRadialGradient(-4, -5, 3, 0, 0, 18);
    if (this.harmonized) {
      grad.addColorStop(0, '#d8f3dc');
      grad.addColorStop(0.55, '#63b97c');
      grad.addColorStop(1, '#2d6a4f');
    } else {
      grad.addColorStop(0, '#fff3b0');
      grad.addColorStop(0.55, '#e9c46a');
      grad.addColorStop(1, '#9c6644');
    }

    ctx.fillStyle = grad;
    ctx.strokeStyle = '#1b2620';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-13, 10);
    ctx.quadraticCurveTo(-13, -12, 0, -14);
    ctx.quadraticCurveTo(13, -12, 13, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hanging clapper
    ctx.fillStyle = this.harmonized ? '#b7f5c8' : '#f4efe2';
    ctx.beginPath();
    ctx.arc(0, 12, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Target ratio badge above bell (flashes crimson on mismatch, jade on harmonized)
    const isMismatchFlash = this.flashTimer > 0 && this.lastFeedbackType === 'mismatch';
    ctx.fillStyle = this.harmonized
      ? 'rgba(45, 106, 79, 0.95)'
      : isMismatchFlash
      ? 'rgba(130, 38, 38, 0.95)'
      : 'rgba(15, 25, 19, 0.9)';
    ctx.strokeStyle = this.harmonized
      ? '#95d5b2'
      : isMismatchFlash
      ? '#ff9994'
      : '#e9c46a';
    ctx.lineWidth = isMismatchFlash ? 2 : 1.4;
    ctx.beginPath();
    ctx.roundRect(-24, -36, 48, 18, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f4efe2';
    ctx.font = 'bold 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.harmonized ? `✓ ${this.ratioText}` : this.ratioText, 0, -27);

    ctx.restore();
  }
}
