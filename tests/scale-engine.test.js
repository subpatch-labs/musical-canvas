import assert from 'node:assert/strict';
import test from 'node:test';
import { NOTE_NAMES, SCALES } from '../js/config.js';
import { midiToFreq, midiToNoteLabel, ScaleEngine } from '../js/scale-engine.js';

test('all 132 root x scale combinations quantize strictly inside active scale', () => {
  const engine = new ScaleEngine();

  for (let rootIndex = 0; rootIndex < NOTE_NAMES.length; rootIndex++) {
    for (const scale of SCALES) {
      engine.configure({ rootIndex, scaleId: scale.id, baseOctave: 3, octaves: 2 });

      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        for (const shift of [-1, 0, 1]) {
          const note = engine.quantizeNormalized(t, shift);
          assert.equal(
            engine.isMidiInScale(note.midi),
            true,
            `Expected MIDI ${note.midi} (${note.label}) to be in ${NOTE_NAMES[rootIndex]} ${scale.name}`
          );
          assert.ok(note.freq > 20 && note.freq < 10000);
        }
      }
    }
  }
});

test('stepScaleDegree keeps every harmony and object accent strictly in scale', () => {
  const engine = new ScaleEngine();

  for (let rootIndex = 0; rootIndex < NOTE_NAMES.length; rootIndex++) {
    for (const scale of SCALES) {
      engine.configure({ rootIndex, scaleId: scale.id, baseOctave: 3, octaves: 2 });
      const baseNote = engine.quantizeNormalized(0.5);

      for (let offset = -7; offset <= 7; offset++) {
        const stepped = engine.stepScaleDegree(baseNote.midi, offset);
        assert.equal(
          engine.isMidiInScale(stepped.midi),
          true,
          `Stepped MIDI ${stepped.midi} (offset ${offset}) out of scale for ${NOTE_NAMES[rootIndex]} ${scale.name}`
        );
      }
    }
  }
});

test('preview notes are strictly ascending and in scale', () => {
  const engine = new ScaleEngine({ rootIndex: 5, scaleId: 'lydian', baseOctave: 3, octaves: 2 });
  const preview = engine.getPreviewNotes();

  assert.ok(preview.length >= 6);
  for (let i = 0; i < preview.length; i++) {
    assert.equal(engine.isMidiInScale(preview[i].midi), true);
    if (i > 0) {
      assert.ok(preview[i].midi > preview[i - 1].midi);
    }
  }
});

test('handles boundary values and converts standard MIDI A4 = 440Hz', () => {
  assert.equal(Math.round(midiToFreq(69)), 440);
  assert.equal(midiToNoteLabel(60), 'C4');

  const engine = new ScaleEngine({ rootIndex: 0, scaleId: 'major-pentatonic' });
  const low = engine.quantizeNormalized(-5);
  const high = engine.quantizeNormalized(5);
  const nan = engine.quantizeNormalized(Number.NaN);

  assert.ok(high.midi > low.midi);
  assert.equal(engine.isMidiInScale(low.midi), true);
  assert.equal(engine.isMidiInScale(high.midi), true);
  assert.equal(engine.isMidiInScale(nan.midi), true);
});
