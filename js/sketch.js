/**
 * p5.js instance-mode interactive musical drawing canvas.
 * - Multi-touch PointerEvent engine (iOS Safari, Android Chrome, stylus, mouse)
 * - Procedural Warm Parchment & Deep Twilight textures
 * - Speed-reactive ribbon strokes + blooming objects + traceable guides
 * - Normalized stroke recording for resize resilience, Undo, and in-scale Replay
 * - Accessible keyboard drawing cursor
 */

import { AutoStrokeCycler } from './auto-cycler.js';
import { getInstrumentColor } from './config.js';
import { GuideOverlay, hexToRgb, ObjectManager } from './canvas-objects.js';
import { mapSpeedToMusic } from './motion-engine.js';
import { clamp } from './scale-engine.js';

export class MusicalSketch {
  constructor({
    container,
    audioEngine,
    motionEngine,
    getState,
    onFirstInteract,
    onTempoUpdate,
    onNotePlayed,
    onGuideComplete,
    onAutoStrokePick,
  }) {
    this.container = container;
    this.audioEngine = audioEngine;
    this.motionEngine = motionEngine;
    this.getState = getState;
    this.onFirstInteract = onFirstInteract;
    this.onTempoUpdate = onTempoUpdate;
    this.onNotePlayed = onNotePlayed;
    this.onGuideComplete = onGuideComplete;
    this.onAutoStrokePick = onAutoStrokePick;

    this.objects = new ObjectManager();
    this.guide = new GuideOverlay();
    this.autoCycler = new AutoStrokeCycler();

    this.strokes = [];
    this._activeStrokes = new Map(); // pointerId -> stroke object
    this._strokeSeq = 0;

    this._bgBuffer = null;
    this._bgTheme = null;
    this._bgWidth = 0;
    this._bgHeight = 0;
    this._lastFrameMs = performance.now();

    // Replay playback state
    this._replaying = false;
    this._replayQueue = [];
    this._replayCursor = 0;
    this._replayElapsed = 0;

    // Keyboard accessible canvas cursor
    this.kbCursor = {
      visible: false,
      nx: 0.5,
      ny: 0.5,
      pulse: 0,
    };

    this._guideCompletionAnnounced = false;
    this._p5 = new window.p5((p) => this._mount(p), container);
  }

  _mount(p) {
    this.p = p;

    p.setup = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      p.pixelDensity(Math.min(window.devicePixelRatio || 1, 2));
      const renderer = p.createCanvas(w, h);
      renderer.elt.setAttribute('aria-hidden', 'true');
      this._bindPointerEvents(renderer.elt);
      this._rebuildBackground();
    };

    p.windowResized = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      if (w > 0 && h > 0) {
        p.resizeCanvas(w, h);
        this._rebuildBackground();
      }
    };

    p.draw = () => {
      const now = performance.now();
      const dtSec = clamp((now - this._lastFrameMs) / 1000, 0.004, 0.08);
      this._lastFrameMs = now;

      const state = this.getState();

      if (
        !this._bgBuffer ||
        this._bgTheme !== state.theme ||
        this._bgWidth !== p.width ||
        this._bgHeight !== p.height
      ) {
        this._rebuildBackground();
      }

      // 1. Background texture
      p.image(this._bgBuffer, 0, 0, p.width, p.height);

      // 2. Guide auto-play tick
      if (this.guide.autoPlaying) {
        this._tickGuideAutoPlay(dtSec, state);
      }

      // 3. Recorded canvas replay tick
      if (this._replaying) {
        this._tickReplay(dtSec, state);
      }

      // 4. Traceable guide overlay
      const activeColor = getInstrumentColor(state.voiceId, state.theme);
      this.guide.draw(p, p.width, p.height, {
        theme: state.theme,
        activeColorHex: activeColor,
        highContrast: state.access.highContrast,
      });

      // 5. Ribbons / drawn strokes
      this._drawStrokes(p, dtSec, state);

      // 6. Blooming & living objects
      this.objects.updateAndDraw(p, p.width, p.height, dtSec, {
        theme: state.theme,
        trailFade: state.trailFade,
        reducedMotion: state.access.reducedMotion,
      });

      // 7. Accessible keyboard focus cursor (only visible when keyboard drawing is used)
      if (this.kbCursor.visible) {
        this._drawKeyboardCursor(p, dtSec, state, activeColor);
      }
    };
  }

  _rebuildBackground() {
    const p = this.p;
    if (!p || p.width <= 0 || p.height <= 0) return;

    const state = this.getState();
    const theme = state.theme;
    const g = p.createGraphics(p.width, p.height);
    g.pixelDensity(1);

    if (theme === 'twilight') {
      // Deep Twilight serene night sky gradient
      const ctx = g.drawingContext;
      const grad = ctx.createLinearGradient(0, 0, 0, p.height);
      grad.addColorStop(0, '#0E1520');
      grad.addColorStop(0.55, '#131C2A');
      grad.addColorStop(1, '#1A2636');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, p.width, p.height);

      // Quiet distant static stars
      g.noStroke();
      const starCount = Math.min(90, Math.floor((p.width * p.height) / 14000));
      for (let i = 0; i < starCount; i++) {
        const sx = Math.random() * p.width;
        const sy = Math.random() * p.height;
        const sr = 0.8 + Math.random() * 1.4;
        g.fill(238, 236, 224, 24 + Math.random() * 48);
        g.circle(sx, sy, sr * 2);
      }
    } else {
      // Warm Parchment cotton-paper gradient
      const ctx = g.drawingContext;
      const grad = ctx.createRadialGradient(
        p.width * 0.5,
        p.height * 0.45,
        Math.min(p.width, p.height) * 0.12,
        p.width * 0.5,
        p.height * 0.5,
        Math.max(p.width, p.height) * 0.78
      );
      grad.addColorStop(0, '#FBF8F1');
      grad.addColorStop(1, '#F0E9DA');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, p.width, p.height);

      // Subtle tactile cotton paper grain
      g.noStroke();
      const speckCount = Math.min(1800, Math.floor((p.width * p.height) / 600));
      for (let i = 0; i < speckCount; i++) {
        const px = Math.random() * p.width;
        const py = Math.random() * p.height;
        const dark = Math.random() > 0.45;
        g.fill(dark ? 148 : 255, dark ? 132 : 252, dark ? 108 : 246, dark ? 11 : 16);
        g.rect(px, py, 1.5, 1.5);
      }
    }

    if (this._bgBuffer) {
      this._bgBuffer.remove();
    }
    this._bgBuffer = g;
    this._bgTheme = theme;
    this._bgWidth = p.width;
    this._bgHeight = p.height;
  }

  _bindPointerEvents(canvasEl) {
    const getPos = (ev) => {
      const rect = canvasEl.getBoundingClientRect();
      const x = clamp(ev.clientX - rect.left, 0, rect.width);
      const y = clamp(ev.clientY - rect.top, 0, rect.height);
      return {
        x,
        y,
        nx: rect.width > 0 ? x / rect.width : 0.5,
        ny: rect.height > 0 ? y / rect.height : 0.5,
        minDim: Math.min(rect.width, rect.height),
      };
    };

    const handleDown = (ev) => {
      if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === 'mouse') {
        return;
      }
      ev.preventDefault();
      this.kbCursor.visible = false;
      this.stopReplay();
      this.guide.stopAutoPlay();

      if (this.onFirstInteract) {
        this.onFirstInteract();
      }
      this.audioEngine.unlock();

      try {
        canvasEl.setPointerCapture(ev.pointerId);
      } catch {
        // Safe fallback if pointer capture unavailable
      }

      const pos = getPos(ev);
      const now = performance.now();
      const state = this.getState();
      const motion = this.motionEngine.startPointer(ev.pointerId, pos.x, pos.y, now);
      const strokeStyle = this._resolveStrokeStyle(state);
      const strokeId = `s-${++this._strokeSeq}`;

      const stroke = {
        id: strokeId,
        voiceId: strokeStyle.voiceId,
        colorHex: strokeStyle.colorHex,
        designType: strokeStyle.designType,
        forceRibbon: strokeStyle.forceRibbon,
        createdAt: now,
        age: 0,
        alpha: 1,
        points: [
          {
            nx: pos.nx,
            ny: pos.ny,
            widthFactor: 1.0,
            dtMs: 0,
            energy: motion.energy,
            triggered: true,
          },
        ],
      };

      this._activeStrokes.set(ev.pointerId, {
        stroke,
        lastNoteTime: now,
        lastSpawnTime: 0,
      });
      this.strokes.push(stroke);
      if (this.strokes.length > 90) {
        this.strokes.shift();
      }

      this._emitMusicalStep({
        nx: pos.nx,
        ny: pos.ny,
        angle: 0,
        motion,
        state,
        voiceId: stroke.voiceId,
        colorHex: stroke.colorHex,
        designType: stroke.designType,
        strokeId,
        forceObject: true,
      });
    };

    const handleMove = (ev) => {
      const active = this._activeStrokes.get(ev.pointerId);
      if (!active) return;
      ev.preventDefault();

      const pos = getPos(ev);
      const now = performance.now();
      const state = this.getState();
      const motion = this.motionEngine.updatePointer(
        ev.pointerId,
        pos.x,
        pos.y,
        now,
        pos.minDim,
        state.speedSensitivity
      );

      // Pressure support for Apple Pencil / stylus when available
      const pressure =
        typeof ev.pressure === 'number' && ev.pressure > 0 && ev.pointerType === 'pen'
          ? clamp(ev.pressure * 1.35, 0.55, 1.5)
          : 1.0;

      // Slower strokes produce lusher thicker ink; faster strokes taper gracefully
      const widthFactor = clamp((1.3 - motion.energy * 0.65) * pressure, 0.45, 1.6);

      const lastPt = active.stroke.points[active.stroke.points.length - 1];
      const distNorm = lastPt
        ? Math.hypot(pos.nx - lastPt.nx, pos.ny - lastPt.ny)
        : 1;

      if (distNorm >= 0.004 || motion.shouldTrigger) {
        active.stroke.points.push({
          nx: pos.nx,
          ny: pos.ny,
          widthFactor,
          dtMs: clamp(now - active.lastNoteTime, 12, 600),
          energy: motion.energy,
          triggered: motion.shouldTrigger,
        });
        if (motion.shouldTrigger) {
          active.lastNoteTime = now;
        }
      }

      this._checkGuideTrace(pos.nx, pos.ny);

      if (this.onTempoUpdate) {
        this.onTempoUpdate(motion);
      }

      if (motion.shouldTrigger) {
        this._emitMusicalStep({
          nx: pos.nx,
          ny: pos.ny,
          angle: motion.angle,
          motion,
          state,
          voiceId: active.stroke.voiceId,
          colorHex: active.stroke.colorHex,
          designType: active.stroke.designType,
          strokeId: active.stroke.id,
          forceObject: false,
        });
      }
    };

    const handleUp = (ev) => {
      if (!this._activeStrokes.has(ev.pointerId)) return;
      this._activeStrokes.delete(ev.pointerId);
      this.motionEngine.endPointer(ev.pointerId);
    };

    canvasEl.addEventListener('pointerdown', handleDown, { passive: false });
    canvasEl.addEventListener('pointermove', handleMove, { passive: false });
    canvasEl.addEventListener('pointerup', handleUp);
    canvasEl.addEventListener('pointercancel', handleUp);
  }

  _resolveStrokeStyle(state) {
    if (state.autoMode) {
      const pick = this.autoCycler.nextStroke();
      if (this.onAutoStrokePick) {
        this.onAutoStrokePick(pick);
      }
      return {
        voiceId: pick.voiceId,
        colorHex: getInstrumentColor(pick.voiceId, state.theme),
        designType: pick.designType,
        forceRibbon: true,
      };
    }

    return {
      voiceId: state.voiceId,
      colorHex: getInstrumentColor(state.voiceId, state.theme),
      designType: null,
      forceRibbon: false,
    };
  }

  _checkGuideTrace(nx, ny) {
    if (!this.guide.hasGuide() || !this.p) return;
    const progressMade = this.guide.markNear(nx, ny, this.p.width, this.p.height);
    if (progressMade && !this._guideCompletionAnnounced) {
      if (this.guide.getCompletionRatio() >= 0.86) {
        this._guideCompletionAnnounced = true;
        if (this.onGuideComplete) {
          this.onGuideComplete(this.guide.guideId);
        }
      }
    }
  }

  _pickEnabledObjects(objectsCfg) {
    const enabled = [];
    if (objectsCfg.flowers) enabled.push('flowers');
    if (objectsCfg.leaves) enabled.push('leaves');
    if (objectsCfg.fireworks) enabled.push('fireworks');
    if (objectsCfg.stars) enabled.push('stars');
    if (objectsCfg.ripples) enabled.push('ripples');
    if (objectsCfg.butterflies) enabled.push('butterflies');
    return enabled;
  }

  _emitMusicalStep({
    nx,
    ny,
    angle,
    motion,
    state,
    voiceId = null,
    colorHex,
    designType = null,
    strokeId,
    forceObject = false,
  }) {
    const activeVoiceId = voiceId || state.voiceId;
    // Invert Y: bottom of screen (ny=1) -> 0 (low pitch), top of screen (ny=0) -> 1 (high pitch)
    const pitchNorm = clamp(1 - ny, 0, 1);

    const playedNote = this.audioEngine.playNote({
      voiceId: activeVoiceId,
      normalizedY: pitchNorm,
      panX: nx,
      velocity: motion.velocity,
      durationSec: motion.durationSec,
      speedNorm: motion.speedNorm,
    });

    if (this.onNotePlayed && playedNote) {
      this.onNotePlayed(playedNote, motion);
    }

    let chosen = designType;
    if (!chosen) {
      const enabled = this._pickEnabledObjects(state.objects);
      if (enabled.length === 0) return;
      const shouldSpawn = forceObject || Math.random() <= state.objects.density;
      if (!shouldSpawn) return;
      const decorative = enabled.filter((t) => t !== 'ripples');
      chosen =
        decorative.length > 0
          ? decorative[Math.floor(Math.random() * decorative.length)]
          : 'ripples';
    } else {
      const shouldSpawn = forceObject || Math.random() <= state.objects.density;
      if (!shouldSpawn) return;
    }

    this.objects.spawn({
      type: chosen,
      nx,
      ny,
      colorHex,
      angle,
      sizeScale: state.objects.size,
      energy: motion.energy,
      strokeId,
      reducedMotion: state.access.reducedMotion,
    });

    if (!designType && state.objects.ripples && chosen !== 'ripples' && Math.random() < 0.42) {
      this.objects.spawn({
        type: 'ripples',
        nx,
        ny,
        colorHex,
        angle,
        sizeScale: state.objects.size * 0.9,
        energy: motion.energy,
        strokeId,
        reducedMotion: state.access.reducedMotion,
      });
    }

    // Play gentle in-scale musical accent for expressive objects
    if (
      playedNote &&
      chosen !== 'ripples' &&
      (chosen === 'fireworks' || Math.random() < 0.42)
    ) {
      this.audioEngine.playObjectAccent({
        voiceId: activeVoiceId,
        baseMidi: playedNote.midi,
        panX: nx,
        objectType: chosen,
        velocity: motion.velocity,
      });
    }
  }

  _drawStrokes(p, dtSec, state) {
    const showRibbonDefault = state.objects.ribbon || state.autoMode;
    const isDark = state.theme === 'twilight';
    const minDim = Math.min(p.width, p.height);
    const baseWeight = clamp(minDim * 0.012, 4.5, 11) * state.objects.size;

    for (let i = this.strokes.length - 1; i >= 0; i--) {
      const stroke = this.strokes[i];
      const isActive = Array.from(this._activeStrokes.values()).some(
        (entry) => entry.stroke.id === stroke.id
      );

      if (!isActive && state.trailFade) {
        stroke.age += dtSec;
        stroke.alpha = clamp(1 - stroke.age / 9.5, 0, 1);
        if (stroke.alpha <= 0.01) {
          this.strokes.splice(i, 1);
          continue;
        }
      } else if (!state.trailFade) {
        stroke.alpha = 1;
      }

      if (!(showRibbonDefault || stroke.forceRibbon) || stroke.points.length === 0) continue;

      const rgb = hexToRgb(stroke.colorHex);
      const pts = stroke.points;

      p.push();
      p.strokeCap(p.ROUND);
      p.strokeJoin(p.ROUND);
      p.noFill();

      if (pts.length === 1) {
        const pt = pts[0];
        p.noStroke();
        p.fill(rgb.r, rgb.g, rgb.b, stroke.alpha * (isDark ? 215 : 195));
        p.circle(pt.nx * p.width, pt.ny * p.height, baseWeight * 1.35);
        p.pop();
        continue;
      }

      // Soft luminous outer aura on Deep Twilight
      if (isDark) {
        p.stroke(rgb.r, rgb.g, rgb.b, stroke.alpha * 44);
        p.strokeWeight(baseWeight * 2.15);
        p.beginShape();
        for (let k = 0; k < pts.length; k++) {
          p.vertex(pts[k].nx * p.width, pts[k].ny * p.height);
        }
        p.endShape();
      }

      // Smooth variable-width tapered brush ribbon
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1];
        const b = pts[k];
        const w = baseWeight * ((a.widthFactor + b.widthFactor) * 0.5);
        p.strokeWeight(w);
        p.stroke(rgb.r, rgb.g, rgb.b, stroke.alpha * (isDark ? 225 : 205));
        p.line(a.nx * p.width, a.ny * p.height, b.nx * p.width, b.ny * p.height);
      }

      p.pop();
    }
  }

  _drawKeyboardCursor(p, dtSec, state, activeColorHex) {
    this.kbCursor.pulse += dtSec * 3.5;
    const x = this.kbCursor.nx * p.width;
    const y = this.kbCursor.ny * p.height;
    const rgb = hexToRgb(activeColorHex);
    const ringSize =
      28 + (state.access.reducedMotion ? 0 : Math.sin(this.kbCursor.pulse) * 4);

    p.push();
    p.noFill();
    p.stroke(state.theme === 'twilight' ? 255 : 18, state.theme === 'twilight' ? 255 : 22, state.theme === 'twilight' ? 255 : 28, 220);
    p.strokeWeight(4);
    p.circle(x, y, ringSize + 4);
    p.stroke(rgb.r, rgb.g, rgb.b, 255);
    p.strokeWeight(2.5);
    p.circle(x, y, ringSize);
    p.noStroke();
    p.fill(rgb.r, rgb.g, rgb.b, 230);
    p.circle(x, y, 7);
    p.pop();
  }

  /**
   * Accessible keyboard / switch control for moving and playing on the canvas.
   */
  handleKeyboardMove(dnx, dny, triggerNote = false) {
    this.kbCursor.visible = true;
    this.kbCursor.nx = clamp(this.kbCursor.nx + dnx, 0.04, 0.96);
    this.kbCursor.ny = clamp(this.kbCursor.ny + dny, 0.06, 0.94);

    if (triggerNote) {
      this.playAtKeyboardCursor();
    }
  }

  playAtKeyboardCursor() {
    this.kbCursor.visible = true;
    this.audioEngine.unlock();
    if (this.onFirstInteract) this.onFirstInteract();

    const state = this.getState();
    const strokeStyle = this._resolveStrokeStyle(state);
    const motion = {
      ...mapSpeedToMusic(0.35, state.speedSensitivity),
      speedNorm: 0.35,
    };

    const strokeId = `kb-${++this._strokeSeq}`;
    this.strokes.push({
      id: strokeId,
      voiceId: strokeStyle.voiceId,
      colorHex: strokeStyle.colorHex,
      designType: strokeStyle.designType,
      forceRibbon: strokeStyle.forceRibbon,
      createdAt: performance.now(),
      age: 0,
      alpha: 1,
      points: [
        {
          nx: this.kbCursor.nx,
          ny: this.kbCursor.ny,
          widthFactor: 1.15,
          dtMs: 240,
          energy: motion.energy,
          triggered: true,
        },
      ],
    });

    this._checkGuideTrace(this.kbCursor.nx, this.kbCursor.ny);
    this._emitMusicalStep({
      nx: this.kbCursor.nx,
      ny: this.kbCursor.ny,
      angle: 0,
      motion,
      state,
      voiceId: strokeStyle.voiceId,
      colorHex: strokeStyle.colorHex,
      designType: strokeStyle.designType,
      strokeId,
      forceObject: true,
    });
  }

  setGuide(guideId) {
    this._guideCompletionAnnounced = false;
    this.guide.setGuide(guideId);
  }

  playGuide() {
    if (!this.guide.hasGuide()) return false;
    this.stopReplay();
    this.audioEngine.unlock();
    if (this.onFirstInteract) this.onFirstInteract();
    this._guideCompletionAnnounced = false;
    this._guideStrokeStyle = this._resolveStrokeStyle(this.getState());
    return this.guide.startAutoPlay();
  }

  _tickGuideAutoPlay(dtSec, state) {
    if (!this.p) return;
    const style = this._guideStrokeStyle || {
      voiceId: state.voiceId,
      colorHex: getInstrumentColor(state.voiceId, state.theme),
      designType: null,
    };
    this.guide.updateAutoPlay(
      dtSec,
      this.p.width,
      this.p.height,
      ({ nx, ny, angle, index, isStart }) => {
        // Trigger musical note every 4th polyline sample so tempo is serene & lyrical
        if (isStart || index % 4 === 0) {
          const motion = {
            ...mapSpeedToMusic(0.38, state.speedSensitivity),
            speedNorm: 0.38,
          };
          this._emitMusicalStep({
            nx,
            ny,
            angle,
            motion,
            state,
            voiceId: style.voiceId,
            colorHex: style.colorHex,
            designType: style.designType,
            strokeId: 'guide-auto',
            forceObject: true,
          });
          if (this.onTempoUpdate) {
            this.onTempoUpdate(motion);
          }
        }
      }
    );
  }

  /**
   * Replays all recorded strokes on canvas, strictly quantized to the CURRENT active scale!
   */
  replayCanvas() {
    if (this.strokes.length === 0) return false;
    this.guide.stopAutoPlay();
    this.audioEngine.unlock();
    if (this.onFirstInteract) this.onFirstInteract();

    const events = [];
    for (const stroke of this.strokes) {
      let first = true;
      for (const pt of stroke.points) {
        if (!pt.triggered && !first) continue;
        events.push({
          nx: pt.nx,
          ny: pt.ny,
          voiceId: stroke.voiceId,
          colorHex: stroke.colorHex,
          designType: stroke.designType || null,
          energy: pt.energy || 0.4,
          delaySec: first ? 0.22 : clamp((pt.dtMs || 180) / 1000, 0.08, 0.55),
        });
        first = false;
      }
    }

    if (events.length === 0) return false;
    this._replayQueue = events;
    this._replayCursor = 0;
    this._replayElapsed = 0;
    this._replaying = true;
    return true;
  }

  stopReplay() {
    this._replaying = false;
    this._replayQueue = [];
    this._replayCursor = 0;
  }

  _tickReplay(dtSec, state) {
    this._replayElapsed += dtSec;
    while (this._replaying && this._replayCursor < this._replayQueue.length) {
      const ev = this._replayQueue[this._replayCursor];
      if (this._replayElapsed < ev.delaySec) break;
      this._replayElapsed -= ev.delaySec;
      this._replayCursor += 1;

      const motion = {
        ...mapSpeedToMusic(ev.energy, state.speedSensitivity),
        speedNorm: ev.energy,
      };
      this._emitMusicalStep({
        nx: ev.nx,
        ny: ev.ny,
        angle: 0,
        motion,
        state,
        voiceId: ev.voiceId,
        colorHex: getInstrumentColor(ev.voiceId, state.theme),
        designType: ev.designType,
        strokeId: null,
        forceObject: true,
      });
      if (this.onTempoUpdate) {
        this.onTempoUpdate(motion);
      }
    }

    if (this._replayCursor >= this._replayQueue.length) {
      this._replaying = false;
    }
  }

  undoLastStroke() {
    if (this.strokes.length === 0) return false;
    const removed = this.strokes.pop();
    if (removed) {
      this.objects.removeByStrokeId(removed.id);
    }
    return true;
  }

  clearCanvas() {
    this.stopReplay();
    this.guide.stopAutoPlay();
    this._activeStrokes.clear();
    this.motionEngine.reset();
    this.strokes = [];
    this.objects.clear();
    this.guide.resetProgress();
    this._guideCompletionAnnounced = false;
  }

  invalidateBackground() {
    this._bgTheme = null;
  }
}
