import assert from 'node:assert/strict';
import test from 'node:test';
import { PresetStore, STORAGE_KEY } from '../js/preset-store.js';

function createMockStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

test('loads built-in presets and prevents deleting them', () => {
  const store = new PresetStore(createMockStorage());
  const presets = store.listPresets();

  assert.ok(presets.length >= 4);
  assert.equal(presets[0].builtIn, true);
  assert.equal(store.deletePreset(presets[0].id), false);
});

test('saves, duplicates, persists, and deletes custom presets', () => {
  const storage = createMockStorage();
  const store1 = new PresetStore(storage);

  const saved = store1.savePreset({
    name: 'Firework Garden',
    theme: 'twilight',
    rootIndex: 7,
    scaleId: 'lydian',
    voiceId: 'bell',
    objects: { flowers: true, fireworks: true, leaves: true },
    guideId: 'lotus',
  });

  assert.equal(saved.builtIn, false);
  assert.equal(saved.theme, 'twilight');
  assert.equal(saved.guideId, 'lotus');

  const dup = store1.duplicatePreset(saved.id);
  assert.ok(dup && dup.id !== saved.id);
  assert.equal(dup.name, 'Firework Garden Copy');

  // Rehydrate in a fresh store instance to confirm persistence
  const store2 = new PresetStore(storage);
  assert.equal(store2.listCustomPresets().length, 2);
  assert.equal(store2.getPreset(saved.id)?.name, 'Firework Garden');

  assert.equal(store2.deletePreset(saved.id), true);
  assert.equal(store2.getPreset(saved.id), null);
});

test('recovers gracefully from corrupted storage JSON', () => {
  const storage = createMockStorage({ [STORAGE_KEY]: '{not valid json!!!' });
  const store = new PresetStore(storage);

  assert.ok(store.listPresets().length >= 4);
  assert.equal(store.listCustomPresets().length, 0);
});

test('exports and imports JSON with schema sanitization', () => {
  const storeA = new PresetStore(createMockStorage());
  storeA.savePreset({
    name: 'Dreamy Leaves',
    theme: 'parchment',
    rootIndex: 2,
    scaleId: 'hirajoshi',
    voiceId: 'flute',
    objects: { leaves: true, butterflies: true, size: 1.25 },
    guideId: 'leaf',
  });

  const exported = storeA.exportJson();
  const storeB = new PresetStore(createMockStorage());
  const imported = storeB.importJson(exported);

  assert.equal(imported.length, 1);
  assert.equal(imported[0].name, 'Dreamy Leaves');
  assert.equal(imported[0].scaleId, 'hirajoshi');
  assert.equal(imported[0].guideId, 'leaf');

  // Sanitization check for malformed/out-of-range fields
  const sanitized = storeB.importJson(
    JSON.stringify([
      {
        name: 'Edge Case',
        theme: 'invalid-theme',
        scaleId: 'nonexistent',
        voiceId: 'unknown',
        guideId: 'unknown',
        speedSensitivity: 99,
        objects: { size: -10, density: 42 },
      },
    ])
  );
  assert.equal(sanitized[0].theme, 'parchment');
  assert.equal(sanitized[0].scaleId, 'major-pentatonic');
  assert.equal(sanitized[0].voiceId, 'marimba');
  assert.equal(sanitized[0].guideId, 'none');
  assert.equal(sanitized[0].speedSensitivity, 1.8);
  assert.equal(sanitized[0].objects.size, 0.6);
  assert.equal(sanitized[0].objects.density, 1.0);
});
