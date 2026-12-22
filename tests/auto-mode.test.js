import assert from 'node:assert/strict';
import test from 'node:test';
import { AutoStrokeCycler } from '../js/auto-cycler.js';
import {
  AUTO_OBJECT_DESIGNS,
  BUILT_IN_PRESETS,
  DEFAULT_AUDIO_PREFS,
  DEFAULT_OBJECTS,
  INSTRUMENTS,
} from '../js/config.js';
import { PresetStore } from '../js/preset-store.js';

function createMockStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

test('Auto preset is the default first preset with exact requested settings', () => {
  const autoPreset = BUILT_IN_PRESETS[0];

  assert.equal(autoPreset.id, 'builtin-auto');
  assert.equal(autoPreset.name, 'Auto');
  assert.equal(autoPreset.autoMode, true);
  assert.equal(autoPreset.reverb, 0);
  assert.equal(autoPreset.volume, 0.25);
  assert.equal(autoPreset.speedSensitivity, 1.8);
  assert.equal(autoPreset.objects.size, 1.6);
  assert.equal(autoPreset.objects.density, 1.0);
  assert.equal(autoPreset.objects.ribbon, true);

  assert.equal(DEFAULT_AUDIO_PREFS.volume, 0.25);
  assert.equal(DEFAULT_OBJECTS.size, 1.6);
  assert.equal(DEFAULT_OBJECTS.density, 1.0);
  assert.equal(DEFAULT_OBJECTS.ribbon, true);
});

test('AutoStrokeCycler gives every consecutive brush stroke a different sound/color and design with ribbon always on', () => {
  const cycler = new AutoStrokeCycler();
  const seenVoices = new Set();
  const seenDesigns = new Set();

  let prev = null;
  for (let i = 0; i < 60; i++) {
    const pick = cycler.nextStroke();
    assert.equal(pick.ribbon, true, 'Brush ribbon must always be true in Auto mode');
    assert.ok(
      INSTRUMENTS.some((inst) => inst.id === pick.voiceId),
      `Valid instrument id expected, got ${pick.voiceId}`
    );
    assert.ok(
      AUTO_OBJECT_DESIGNS.includes(pick.designType),
      `Valid design expected, got ${pick.designType}`
    );

    if (prev) {
      assert.notEqual(
        pick.voiceId,
        prev.voiceId,
        `Stroke ${i} repeated previous sound/color (${pick.voiceId})`
      );
      assert.notEqual(
        pick.designType,
        prev.designType,
        `Stroke ${i} repeated previous design (${pick.designType})`
      );
    }

    seenVoices.add(pick.voiceId);
    seenDesigns.add(pick.designType);
    prev = pick;
  }

  assert.equal(seenVoices.size, INSTRUMENTS.length, 'Should visit all 8 instruments');
  assert.equal(seenDesigns.size, AUTO_OBJECT_DESIGNS.length, 'Should visit all 6 designs');
});

test('PresetStore preserves autoMode, volume, and always-on ribbon for Auto presets', () => {
  const store = new PresetStore(createMockStorage());
  const defaultPreset = store.listPresets()[0];
  assert.equal(defaultPreset.id, 'builtin-auto');
  assert.equal(defaultPreset.autoMode, true);
  assert.equal(defaultPreset.reverb, 0);
  assert.equal(defaultPreset.volume, 0.25);
  assert.equal(defaultPreset.speedSensitivity, 1.8);
  assert.equal(defaultPreset.objects.size, 1.6);
  assert.equal(defaultPreset.objects.density, 1.0);
  assert.equal(defaultPreset.objects.ribbon, true);

  const customAuto = store.savePreset({
    name: 'My Twilight Auto',
    autoMode: true,
    theme: 'twilight',
    reverb: 0,
    volume: 0.25,
    speedSensitivity: 1.8,
    objects: { ribbon: false, size: 1.6, density: 1.0 },
  });

  assert.equal(customAuto.autoMode, true);
  assert.equal(customAuto.objects.ribbon, true, 'Auto presets force ribbon to stay true');
  assert.equal(customAuto.volume, 0.25);
});
