import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mapSpeedToMusic,
  MAX_INTERVAL_MS,
  MIN_INTERVAL_MS,
  MotionEngine,
} from '../js/motion-engine.js';

test('mapSpeedToMusic is strictly monotonic and safely clamped', () => {
  const speeds = [0, 0.08, 0.2, 0.4, 0.7, 1.0, 1.8, 3.0];
  let prev = mapSpeedToMusic(speeds[0], 1.0);

  assert.ok(prev.intervalMs <= MAX_INTERVAL_MS && prev.intervalMs >= MIN_INTERVAL_MS);

  for (let i = 1; i < speeds.length; i++) {
    const cur = mapSpeedToMusic(speeds[i], 1.0);
    assert.ok(cur.intervalMs <= prev.intervalMs, 'Faster speed must not lengthen interval');
    assert.ok(cur.bpm >= prev.bpm, 'Faster speed must not lower BPM');
    assert.ok(cur.velocity >= prev.velocity, 'Faster speed must not lower velocity');
    assert.ok(cur.durationSec <= prev.durationSec, 'Faster speed must not lengthen note duration');
    assert.ok(cur.intervalMs >= MIN_INTERVAL_MS);
    prev = cur;
  }
});

test('higher speedSensitivity speeds up tempo for the same gesture speed', () => {
  const gentle = mapSpeedToMusic(0.35, 0.6);
  const responsive = mapSpeedToMusic(0.35, 1.6);

  assert.ok(responsive.intervalMs < gentle.intervalMs);
  assert.ok(responsive.bpm > gentle.bpm);
});

test('MotionEngine triggers more notes during fast strokes than slow strokes', () => {
  const simulateStroke = (pxPerStep, steps, viewportMinDim) => {
    const engine = new MotionEngine();
    let triggers = 0;
    let t = 0;
    let x = 20;
    const start = engine.startPointer(1, x, 100, t);
    if (start.shouldTrigger) triggers++;

    for (let i = 0; i < steps; i++) {
      t += 20; // 50 Hz touch updates
      x += pxPerStep;
      const res = engine.updatePointer(1, x, 100, t, viewportMinDim, 1.0);
      if (res.shouldTrigger) triggers++;
    }
    engine.endPointer(1);
    return triggers;
  };

  const slowTriggers = simulateStroke(2.5, 60, 400); // 1.2s slow glide
  const fastTriggers = simulateStroke(22, 60, 400);  // 1.2s brisk glide

  assert.ok(
    fastTriggers > slowTriggers,
    `Expected fast stroke (${fastTriggers}) to trigger more notes than slow stroke (${slowTriggers})`
  );
});

test('MotionEngine normalizes speed across phone and tablet viewports', () => {
  const phone = new MotionEngine();
  const tablet = new MotionEngine();

  phone.startPointer(1, 0, 100, 0);
  tablet.startPointer(1, 0, 200, 0);

  // Move 10% of each screen's minimum dimension in 100ms
  const phoneRes = phone.updatePointer(1, 39, 100, 100, 390, 1.0);
  const tabletRes = tablet.updatePointer(1, 76.8, 200, 100, 768, 1.0);

  assert.ok(Math.abs(phoneRes.speedNorm - tabletRes.speedNorm) < 0.01);
  assert.equal(phoneRes.intervalMs, tabletRes.intervalMs);
});
