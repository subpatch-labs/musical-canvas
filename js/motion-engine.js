/**
 * Pure gesture kinematics & speed-to-tempo mapping module (zero DOM dependencies).
 * Smoothly translates pointer velocity into musical trigger interval, BPM,
 * note duration, and dynamic expression across phones, tablets, and desktops.
 */

import { clamp } from './scale-engine.js';

export const MIN_INTERVAL_MS = 72;
export const MAX_INTERVAL_MS = 580;

/**
 * Pure function converting normalized drawing speed (0..1+) and sensitivity (0.5..1.8)
 * into musical timing & expressive dynamics.
 *
 * Monotonic guarantees:
 * - Faster speed -> strictly shorter or equal intervalMs (clamped to MIN_INTERVAL_MS)
 * - Faster speed -> strictly higher or equal BPM and velocity
 * - Slower speed -> longer, more lyrical durationSec
 */
export function mapSpeedToMusic(speedNorm = 0, sensitivity = 1.0) {
  const safeSpeed = Math.max(0, Number.isFinite(speedNorm) ? speedNorm : 0);
  const safeSens = clamp(Number.isFinite(sensitivity) ? sensitivity : 1.0, 0.5, 1.8);

  // Soft-saturating perceptual curve so both gentle drags and quick flicks feel expressive
  const scaled = safeSpeed * safeSens;
  const energy = 1 - Math.exp(-scaled * 1.45); // smoothly approaches 1

  const intervalMs = Math.round(
    MAX_INTERVAL_MS - energy * (MAX_INTERVAL_MS - MIN_INTERVAL_MS)
  );
  const bpm = Math.round(60000 / Math.max(intervalMs, 1));
  const velocity = Number(clamp(0.32 + energy * 0.62, 0.25, 0.96).toFixed(3));
  const durationSec = Number(clamp(0.92 - energy * 0.66, 0.2, 1.05).toFixed(3));

  let tempoLabel = 'Slow';
  if (energy >= 0.68) {
    tempoLabel = 'Fast';
  } else if (energy >= 0.3) {
    tempoLabel = 'Medium';
  }

  return {
    energy: Number(energy.toFixed(4)),
    intervalMs,
    bpm,
    velocity,
    durationSec,
    tempoLabel,
  };
}

export class MotionEngine {
  constructor({ smoothingAlpha = 0.28, minDistanceFraction = 0.008 } = {}) {
    this.smoothingAlpha = clamp(smoothingAlpha, 0.05, 0.9);
    this.minDistanceFraction = minDistanceFraction;
    this._pointers = new Map();
  }

  startPointer(pointerId, x, y, timeMs) {
    const state = {
      id: pointerId,
      lastX: x,
      lastY: y,
      lastTimeMs: timeMs,
      lastTriggerTimeMs: timeMs,
      distanceSinceTrigger: 0,
      smoothedSpeedNorm: 0.15,
    };
    this._pointers.set(pointerId, state);
    const music = mapSpeedToMusic(state.smoothedSpeedNorm, 1.0);
    return {
      dx: 0,
      dy: 0,
      angle: 0,
      distancePx: 0,
      speedPxPerSec: 0,
      speedNorm: state.smoothedSpeedNorm,
      shouldTrigger: true,
      ...music,
    };
  }

  updatePointer(pointerId, x, y, timeMs, viewportMinDim = 600, sensitivity = 1.0) {
    let state = this._pointers.get(pointerId);
    if (!state) {
      return this.startPointer(pointerId, x, y, timeMs);
    }

    const dx = x - state.lastX;
    const dy = y - state.lastY;
    const distancePx = Math.hypot(dx, dy);
    const dtMs = Math.max(4, timeMs - state.lastTimeMs);
    const dtSec = dtMs / 1000;
    const normBasis = Math.max(240, viewportMinDim);

    // Viewport-normalized speed: "screen widths per second"
    const speedPxPerSec = distancePx / dtSec;
    const instantSpeedNorm = clamp(speedPxPerSec / (normBasis * 1.35), 0, 3.0);

    // Exponential moving average filters touch jitter while staying nimble
    state.smoothedSpeedNorm =
      state.smoothedSpeedNorm * (1 - this.smoothingAlpha) +
      instantSpeedNorm * this.smoothingAlpha;

    state.lastX = x;
    state.lastY = y;
    state.lastTimeMs = timeMs;
    state.distanceSinceTrigger += distancePx;

    const music = mapSpeedToMusic(state.smoothedSpeedNorm, sensitivity);
    const elapsedSinceTrigger = timeMs - state.lastTriggerTimeMs;
    const minDistPx = normBasis * this.minDistanceFraction;

    const shouldTrigger =
      elapsedSinceTrigger >= music.intervalMs &&
      state.distanceSinceTrigger >= minDistPx;

    if (shouldTrigger) {
      state.lastTriggerTimeMs = timeMs;
      state.distanceSinceTrigger = 0;
    }

    const angle = distancePx > 0.5 ? Math.atan2(dy, dx) : 0;

    return {
      dx,
      dy,
      angle,
      distancePx,
      speedPxPerSec,
      speedNorm: Number(state.smoothedSpeedNorm.toFixed(4)),
      shouldTrigger,
      ...music,
    };
  }

  endPointer(pointerId) {
    this._pointers.delete(pointerId);
  }

  getActiveCount() {
    return this._pointers.size;
  }

  reset() {
    this._pointers.clear();
  }
}
