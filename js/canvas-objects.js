/**
 * Procedural p5.js renderers for blooming musical objects and traceable canvas guides.
 * Supports Warm Parchment (watercolor ink aesthetic) and Deep Twilight (luminous glow aesthetic),
 * plus Reduced Motion accessibility adaptations.
 */

import { generateGuidePoints } from './config.js';
import { clamp } from './scale-engine.js';

export function hexToRgb(hex) {
  const clean = (hex || '#246A63').replace('#', '');
  const num = parseInt(clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export class ObjectManager {
  constructor() {
    this.items = [];
    this.maxItems = 260;
    this._recentStars = [];
  }

  clear() {
    this.items = [];
    this._recentStars = [];
  }

  removeByStrokeId(strokeId) {
    if (!strokeId) return;
    this.items = this.items.filter((item) => item.strokeId !== strokeId);
    this._recentStars = this._recentStars.filter((s) => s.strokeId !== strokeId);
  }

  spawn({
    type,
    nx,
    ny,
    colorHex,
    angle = 0,
    sizeScale = 1.0,
    energy = 0.4,
    strokeId = null,
    reducedMotion = false,
  }) {
    const rgb = hexToRgb(colorHex);
    const baseItem = {
      type,
      nx,
      ny,
      rgb,
      colorHex,
      angle,
      sizeScale: clamp(sizeScale, 0.55, 1.8),
      energy: clamp(energy, 0.1, 1.0),
      age: 0,
      strokeId,
      seed: Math.random() * 1000,
      ephemeral: false,
      life: 1.0,
    };

    if (type === 'flowers') {
      this.items.push({
        ...baseItem,
        petals: 5 + Math.floor(Math.random() * 3), // 5..7 petals
        rotation: Math.random() * Math.PI * 2,
        spinSpeed: reducedMotion ? 0 : (Math.random() - 0.5) * 0.25,
        maxLife: 18,
      });
    } else if (type === 'leaves') {
      this.items.push({
        ...baseItem,
        driftVx: reducedMotion ? 0 : (Math.random() - 0.5) * 0.012,
        driftVy: reducedMotion ? 0 : 0.008 + Math.random() * 0.012,
        swayPhase: Math.random() * Math.PI * 2,
        maxLife: 16,
      });
    } else if (type === 'fireworks') {
      const sparkCount = reducedMotion ? 10 : Math.round(14 + energy * 10);
      const sparks = [];
      for (let i = 0; i < sparkCount; i++) {
        const theta =
          (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.24;
        const speed = (0.045 + Math.random() * 0.085) * (0.75 + energy * 0.55);
        sparks.push({
          vx: Math.cos(theta) * speed,
          vy: Math.sin(theta) * speed,
          size: 2.2 + Math.random() * 2.4,
          warm: i % 3 === 0,
        });
      }
      this.items.push({
        ...baseItem,
        ephemeral: true,
        sparks,
        maxLife: reducedMotion ? 1.15 : 1.45,
      });
    } else if (type === 'stars') {
      const star = {
        ...baseItem,
        points: Math.random() > 0.45 ? 4 : 5,
        rotation: Math.random() * Math.PI,
        twinklePhase: Math.random() * Math.PI * 2,
        maxLife: 20,
      };
      this.items.push(star);
      this._recentStars.push(star);
      if (this._recentStars.length > 18) {
        this._recentStars.shift();
      }
    } else if (type === 'ripples') {
      this.items.push({
        ...baseItem,
        ephemeral: true,
        rings: reducedMotion ? 1 : 2,
        maxLife: reducedMotion ? 1.0 : 1.35,
      });
    } else if (type === 'butterflies') {
      const dir = Math.random() > 0.5 ? 1 : -1;
      this.items.push({
        ...baseItem,
        ephemeral: true,
        vx: reducedMotion ? 0 : dir * (0.018 + Math.random() * 0.024),
        vy: reducedMotion ? 0 : -(0.015 + Math.random() * 0.025),
        flapPhase: Math.random() * Math.PI * 2,
        maxLife: 3.6,
      });
    }

    if (this.items.length > this.maxItems) {
      this.items.splice(0, this.items.length - this.maxItems);
    }
  }

  updateAndDraw(p, width, height, dtSec, { theme, trailFade, reducedMotion }) {
    const minDim = Math.min(width, height);
    const isDark = theme === 'twilight';

    // Draw subtle constellation lines between nearby stars
    if (this._recentStars.length > 1) {
      p.push();
      p.noFill();
      p.strokeWeight(1);
      for (let i = 1; i < this._recentStars.length; i++) {
        const a = this._recentStars[i - 1];
        const b = this._recentStars[i];
        if (!a || !b || a.life <= 0.05 || b.life <= 0.05) continue;
        const dist = Math.hypot(a.nx - b.nx, a.ny - b.ny);
        if (dist > 0.02 && dist < 0.24) {
          const alpha = Math.min(a.life, b.life) * (isDark ? 75 : 55);
          p.stroke(a.rgb.r, a.rgb.g, a.rgb.b, alpha);
          p.line(a.nx * width, a.ny * height, b.nx * width, b.ny * height);
        }
      }
      p.pop();
    }

    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      item.age += dtSec;

      if (item.ephemeral) {
        item.life = 1 - item.age / item.maxLife;
      } else if (trailFade) {
        item.life = 1 - item.age / Math.min(9.5, item.maxLife * 0.65);
      } else {
        item.life = 1.0;
      }

      if (item.life <= 0.005) {
        this.items.splice(i, 1);
        continue;
      }

      const x = item.nx * width;
      const y = item.ny * height;
      const unit = clamp(minDim * 0.036, 14, 34) * item.sizeScale;

      if (item.type === 'flowers') {
        this._drawFlower(p, item, x, y, unit, isDark, reducedMotion);
      } else if (item.type === 'leaves') {
        this._drawLeaf(p, item, x, y, unit, dtSec, isDark, reducedMotion);
      } else if (item.type === 'fireworks') {
        this._drawFirework(p, item, x, y, minDim, isDark, reducedMotion);
      } else if (item.type === 'stars') {
        this._drawStar(p, item, x, y, unit, isDark, reducedMotion);
      } else if (item.type === 'ripples') {
        this._drawRipple(p, item, x, y, unit, isDark);
      } else if (item.type === 'butterflies') {
        this._drawButterfly(p, item, width, height, unit, dtSec, isDark, reducedMotion);
      }
    }

    this._recentStars = this._recentStars.filter((s) => s.life > 0.02);
  }

  _drawFlower(p, item, x, y, unit, isDark, reducedMotion) {
    // Gentle spring bloom opening
    const t = clamp(item.age / (reducedMotion ? 0.15 : 0.42), 0, 1);
    const scale = t < 1 ? 1 - Math.pow(1 - t, 3) : 1;
    const radius = unit * (0.72 + item.energy * 0.35) * scale;
    const alpha = item.life * (isDark ? 210 : 185);
    const rot = item.rotation + item.age * item.spinSpeed;

    p.push();
    p.translate(x, y);
    p.rotate(rot);
    p.noStroke();

    if (isDark) {
      p.fill(item.rgb.r, item.rgb.g, item.rgb.b, alpha * 0.22);
      p.circle(0, 0, radius * 2.5);
    }

    // Outer petals
    for (let k = 0; k < item.petals; k++) {
      const a = (k / item.petals) * Math.PI * 2;
      p.push();
      p.rotate(a);
      p.fill(item.rgb.r, item.rgb.g, item.rgb.b, alpha * 0.72);
      p.ellipse(radius * 0.56, 0, radius * 1.05, radius * 0.62);
      // Soft inner petal highlight
      p.fill(255, 250, 240, alpha * (isDark ? 0.32 : 0.45));
      p.ellipse(radius * 0.44, 0, radius * 0.52, radius * 0.28);
      p.pop();
    }

    // Golden botanical center
    p.fill(245, 194, 72, item.life * 235);
    p.circle(0, 0, radius * 0.52);
    p.fill(168, 108, 22, item.life * 175);
    p.circle(0, 0, radius * 0.22);
    p.pop();
  }

  _drawLeaf(p, item, x, y, unit, dtSec, isDark, reducedMotion) {
    if (!reducedMotion && item.age < 1.1) {
      const settle = 1 - item.age / 1.1;
      item.nx = clamp(item.nx + item.driftVx * dtSec * settle, 0.02, 0.98);
      item.ny = clamp(item.ny + item.driftVy * dtSec * settle, 0.02, 0.98);
    }

    const t = clamp(item.age / (reducedMotion ? 0.12 : 0.3), 0, 1);
    const scale = 1 - Math.pow(1 - t, 3);
    const len = unit * 1.18 * scale;
    const wid = len * 0.48;
    const sway = reducedMotion ? 0 : Math.sin(item.age * 2.2 + item.swayPhase) * 0.09;
    const alpha = item.life * (isDark ? 205 : 185);

    p.push();
    p.translate(x, y);
    p.rotate(item.angle + sway);

    // Leaf body using smooth quadratic curves
    p.noStroke();
    p.fill(item.rgb.r, item.rgb.g, item.rgb.b, alpha * 0.8);
    p.beginShape();
    p.vertex(-len * 0.5, 0);
    p.bezierVertex(-len * 0.18, -wid, len * 0.22, -wid * 0.82, len * 0.56, 0);
    p.bezierVertex(len * 0.22, wid * 0.82, -len * 0.18, wid, -len * 0.5, 0);
    p.endShape(p.CLOSE);

    // Central vein
    p.stroke(
      isDark ? 245 : 255,
      isDark ? 245 : 252,
      isDark ? 240 : 244,
      alpha * 0.55
    );
    p.strokeWeight(1.2);
    p.line(-len * 0.46, 0, len * 0.44, 0);
    p.pop();
  }

  _drawFirework(p, item, x, y, minDim, isDark, reducedMotion) {
    const progress = clamp(item.age / item.maxLife, 0, 1);
    const eased = 1 - Math.pow(1 - progress, 2.2);
    const alpha = Math.pow(1 - progress, 1.35) * 245;

    p.push();
    p.translate(x, y);

    if (reducedMotion) {
      // Calm non-flashing radial starburst ring
      const r = minDim * 0.085 * eased * item.sizeScale;
      p.noFill();
      p.stroke(item.rgb.r, item.rgb.g, item.rgb.b, alpha * 0.85);
      p.strokeWeight(2);
      p.circle(0, 0, r * 2);
      p.noStroke();
      for (let i = 0; i < item.sparks.length; i++) {
        const a = (i / item.sparks.length) * Math.PI * 2;
        p.fill(item.rgb.r, item.rgb.g, item.rgb.b, alpha);
        p.circle(Math.cos(a) * r, Math.sin(a) * r, 5 * item.sizeScale);
      }
      p.pop();
      return;
    }

    // Soft central flash on ignition
    if (progress < 0.28) {
      const flashAlpha = (1 - progress / 0.28) * (isDark ? 160 : 120);
      p.noStroke();
      p.fill(255, 242, 198, flashAlpha);
      p.circle(0, 0, minDim * 0.045 * (1 - progress));
    }

    const gravity = minDim * 0.055 * progress * progress;

    for (const s of item.sparks) {
      const sx = s.vx * minDim * eased * item.sizeScale * 1.35;
      const sy = s.vy * minDim * eased * item.sizeScale * 1.35 + gravity;
      const prevT = Math.max(0, eased - 0.14);
      const px = s.vx * minDim * prevT * item.sizeScale * 1.35;
      const py =
        s.vy * minDim * prevT * item.sizeScale * 1.35 +
        minDim * 0.055 * prevT * prevT;

      const r = s.warm ? 255 : item.rgb.r;
      const g = s.warm ? 228 : item.rgb.g;
      const b = s.warm ? 150 : item.rgb.b;

      p.stroke(r, g, b, alpha * 0.65);
      p.strokeWeight(Math.max(1.2, s.size * 0.6 * (1 - progress * 0.5)));
      p.line(px, py, sx, sy);

      p.noStroke();
      p.fill(r, g, b, alpha);
      p.circle(sx, sy, s.size * item.sizeScale * (1 - progress * 0.45));
    }
    p.pop();
  }

  _drawStar(p, item, x, y, unit, isDark, reducedMotion) {
    const twinkle = reducedMotion
      ? 1
      : 0.84 + 0.16 * Math.sin(item.age * 3.8 + item.twinklePhase);
    const outerR = unit * 0.65 * twinkle;
    const innerR = outerR * (item.points === 4 ? 0.3 : 0.42);
    const alpha = item.life * (isDark ? 235 : 205);

    p.push();
    p.translate(x, y);
    p.rotate(item.rotation);
    p.noStroke();

    if (isDark) {
      p.fill(item.rgb.r, item.rgb.g, item.rgb.b, alpha * 0.22);
      p.circle(0, 0, outerR * 2.5);
    }

    p.fill(item.rgb.r, item.rgb.g, item.rgb.b, alpha);
    p.beginShape();
    const total = item.points * 2;
    for (let k = 0; k < total; k++) {
      const rad = k % 2 === 0 ? outerR : innerR;
      const a = (k / total) * Math.PI * 2;
      p.vertex(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    p.endShape(p.CLOSE);

    // Bright center sparkle
    p.fill(255, 253, 245, alpha * 0.85);
    p.circle(0, 0, innerR * 0.85);
    p.pop();
  }

  _drawRipple(p, item, x, y, unit, isDark) {
    const progress = clamp(item.age / item.maxLife, 0, 1);
    const eased = 1 - Math.pow(1 - progress, 2);
    const alpha = (1 - progress) * (isDark ? 190 : 155);

    p.push();
    p.noFill();
    for (let rIdx = 0; rIdx < item.rings; rIdx++) {
      const lag = clamp(eased - rIdx * 0.16, 0, 1);
      if (lag <= 0) continue;
      const radius = unit * (0.55 + lag * (2.4 + item.energy * 1.4));
      p.stroke(item.rgb.r, item.rgb.g, item.rgb.b, alpha * (1 - rIdx * 0.32));
      p.strokeWeight(Math.max(1.2, 2.8 * (1 - lag)));
      p.circle(x, y, radius * 2);
    }
    p.pop();
  }

  _drawButterfly(p, item, width, height, unit, dtSec, isDark, reducedMotion) {
    if (!reducedMotion) {
      item.nx = clamp(
        item.nx + item.vx * dtSec + Math.sin(item.age * 2.4 + item.seed) * 0.008 * dtSec,
        0.02,
        0.98
      );
      item.ny = clamp(
        item.ny + item.vy * dtSec + Math.cos(item.age * 3.1 + item.seed) * 0.006 * dtSec,
        0.02,
        0.98
      );
    }

    const x = item.nx * width;
    const y = item.ny * height;
    const flap = reducedMotion
      ? 0.85
      : 0.35 + 0.65 * Math.abs(Math.sin(item.age * 11 + item.flapPhase));
    const wingW = unit * 0.68 * flap;
    const wingH = unit * 0.56;
    const alpha = clamp(item.life * 1.4, 0, 1) * (isDark ? 225 : 200);
    const heading = Math.atan2(item.vy, item.vx) + Math.PI / 2;

    p.push();
    p.translate(x, y);
    if (!reducedMotion) p.rotate(heading * 0.35);
    p.noStroke();

    // Left & right wings
    p.fill(item.rgb.r, item.rgb.g, item.rgb.b, alpha * 0.82);
    p.ellipse(-wingW * 0.58, -wingH * 0.22, wingW, wingH * 0.95);
    p.ellipse(wingW * 0.58, -wingH * 0.22, wingW, wingH * 0.95);
    p.fill(item.rgb.r, item.rgb.g, item.rgb.b, alpha * 0.62);
    p.ellipse(-wingW * 0.44, wingH * 0.34, wingW * 0.72, wingH * 0.72);
    p.ellipse(wingW * 0.44, wingH * 0.34, wingW * 0.72, wingH * 0.72);

    // Body
    p.fill(isDark ? 245 : 42, isDark ? 240 : 45, isDark ? 230 : 52, alpha);
    p.ellipse(0, 0, 3.2, wingH * 1.15);
    p.pop();
  }
}

export class GuideOverlay {
  constructor() {
    this.guideId = 'none';
    this.points = [];
    this.traced = [];
    this.autoPlaying = false;
    this.autoIndex = 0;
    this.autoTimer = 0;
  }

  setGuide(guideId) {
    this.guideId = guideId || 'none';
    this.points = generateGuidePoints(this.guideId);
    this.traced = new Array(this.points.length).fill(false);
    this.autoPlaying = false;
    this.autoIndex = 0;
    this.autoTimer = 0;
  }

  resetProgress() {
    this.traced = new Array(this.points.length).fill(false);
  }

  hasGuide() {
    return this.guideId !== 'none' && this.points.length > 1;
  }

  startAutoPlay() {
    if (!this.hasGuide()) return false;
    this.resetProgress();
    this.autoPlaying = true;
    this.autoIndex = 0;
    this.autoTimer = 0;
    return true;
  }

  stopAutoPlay() {
    this.autoPlaying = false;
  }

  /**
   * Projects a guide point into viewport-normalized coordinates [0..1], preserving
   * true 1:1 aspect ratio for symmetrical shapes (star, lotus, heart, spiral, leaf).
   */
  _projectPoint(pt, width, height) {
    if (this.guideId === 'wave' || !width || !height) {
      return { nx: pt.x, ny: pt.y, x: pt.x * width, y: pt.y * height };
    }
    const minDim = Math.min(width, height);
    const scale = minDim * 0.96;
    const x = width * 0.5 + (pt.x - 0.5) * scale;
    const y = height * 0.5 + (pt.y - 0.5) * scale;
    return {
      nx: clamp(x / width, 0.04, 0.96),
      ny: clamp(y / height, 0.04, 0.96),
      x,
      y,
    };
  }

  /**
   * Marks nearby guide points as traced when user finger passes within generous forgiving tolerance.
   * Returns true if new guide progress was made.
   */
  markNear(nx, ny, width = 800, height = 800, radiusFrac = 0.072) {
    if (!this.hasGuide()) return false;
    const px = nx * width;
    const py = ny * height;
    const tolPx = Math.min(width, height) * radiusFrac;
    let newlyTraced = false;
    for (let i = 0; i < this.points.length; i++) {
      if (this.traced[i]) continue;
      const proj = this._projectPoint(this.points[i], width, height);
      if (Math.hypot(proj.x - px, proj.y - py) <= tolPx) {
        this.traced[i] = true;
        newlyTraced = true;
      }
    }
    return newlyTraced;
  }

  getCompletionRatio() {
    if (!this.hasGuide()) return 0;
    let count = 0;
    for (let i = 0; i < this.traced.length; i++) {
      if (this.traced[i]) count++;
    }
    return count / this.traced.length;
  }

  /**
   * Advances auto-play along the guide outline, invoking onPoint({ nx, ny, angle, isStart, isEnd })
   */
  updateAutoPlay(dtSec, width, height, onPoint) {
    if (!this.autoPlaying || !this.hasGuide()) return;
    const stepInterval = 0.048; // smooth melodic cruise
    this.autoTimer += dtSec;

    while (this.autoTimer >= stepInterval && this.autoPlaying) {
      this.autoTimer -= stepInterval;
      const idx = this.autoIndex;
      const proj = this._projectPoint(this.points[idx], width, height);
      const nextProj = this._projectPoint(
        this.points[Math.min(idx + 1, this.points.length - 1)],
        width,
        height
      );
      const angle = Math.atan2(nextProj.y - proj.y, nextProj.x - proj.x);
      this.traced[idx] = true;

      if (onPoint) {
        onPoint({
          nx: proj.nx,
          ny: proj.ny,
          angle,
          index: idx,
          isStart: idx === 0,
          isEnd: idx >= this.points.length - 1,
        });
      }

      this.autoIndex += 1;
      if (this.autoIndex >= this.points.length) {
        this.autoPlaying = false;
      }
    }
  }

  draw(p, width, height, { theme, activeColorHex, highContrast }) {
    if (!this.hasGuide()) return;
    const isDark = theme === 'twilight';
    const activeRgb = hexToRgb(activeColorHex);
    const projected = this.points.map((pt) => this._projectPoint(pt, width, height));

    p.push();
    p.noFill();

    // Base dashed outline (calm, high-readability)
    const ctx = p.drawingContext;
    ctx.save();
    ctx.setLineDash([8, 10]);
    p.strokeWeight(highContrast ? 3 : 2.2);
    if (isDark) {
      p.stroke(240, 236, 224, highContrast ? 160 : 88);
    } else {
      p.stroke(30, 38, 46, highContrast ? 165 : 80);
    }
    p.beginShape();
    for (const pt of projected) {
      p.vertex(pt.x, pt.y);
    }
    p.endShape();
    ctx.restore();

    // Traced glowing progress segments
    p.strokeWeight(highContrast ? 5 : 4.2);
    p.stroke(activeRgb.r, activeRgb.g, activeRgb.b, isDark ? 205 : 175);
    let inRun = false;
    for (let i = 0; i < projected.length; i++) {
      const pt = projected[i];
      if (this.traced[i]) {
        if (!inRun) {
          p.beginShape();
          inRun = true;
        }
        p.vertex(pt.x, pt.y);
      } else if (inRun) {
        p.endShape();
        inRun = false;
      }
    }
    if (inRun) p.endShape();

    // Gentle starting beacon dot so users know where they can begin tracing
    const start = projected[0];
    p.noStroke();
    p.fill(activeRgb.r, activeRgb.g, activeRgb.b, isDark ? 190 : 165);
    p.circle(start.x, start.y, 11);
    p.fill(isDark ? 255 : 252, isDark ? 255 : 249, isDark ? 255 : 242, 230);
    p.circle(start.x, start.y, 5);

    // Auto-play traveler dot
    if (this.autoPlaying && this.autoIndex < projected.length) {
      const cur = projected[this.autoIndex];
      p.fill(activeRgb.r, activeRgb.g, activeRgb.b, 90);
      p.circle(cur.x, cur.y, 28);
      p.fill(activeRgb.r, activeRgb.g, activeRgb.b, 240);
      p.circle(cur.x, cur.y, 12);
    }

    p.pop();
  }
}
