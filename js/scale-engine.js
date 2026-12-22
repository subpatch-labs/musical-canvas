/**
 * Pure music theory & scale quantization engine (zero DOM dependencies).
 * Single source of truth ensuring every note, harmony, firework shimmer,
 * bloom chime, guide trace, and canvas replay plays strictly in the active scale.
 */

import { NOTE_NAMES, SCALE_MAP, SCALES } from './config.js';

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteLabel(midi) {
  const rounded = Math.round(midi);
  const pitchClass = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES[pitchClass]}${octave}`;
}

export function buildScaleMidiNotes({
  rootIndex = 0,
  scaleId = 'major-pentatonic',
  baseOctave = 3,
  octaves = 2,
} = {}) {
  const safeRoot = ((Math.round(rootIndex) % 12) + 12) % 12;
  const scale = SCALE_MAP[scaleId] || SCALES[0];
  const safeBaseOctave = clamp(Math.round(baseOctave), 1, 6);
  const safeOctaves = clamp(Math.round(octaves), 1, 3);

  const rootMidiBase = (safeBaseOctave + 1) * 12 + safeRoot;
  const notes = [];

  for (let oct = 0; oct < safeOctaves; oct++) {
    for (const interval of scale.intervals) {
      const midi = rootMidiBase + oct * 12 + interval;
      if (midi >= 24 && midi <= 108) {
        notes.push(midi);
      }
    }
  }

  // Include top tonic to complete the highest octave cleanly
  const topRoot = rootMidiBase + safeOctaves * 12;
  if (topRoot >= 24 && topRoot <= 108) {
    notes.push(topRoot);
  }

  return notes;
}

export class ScaleEngine {
  constructor(options = {}) {
    this.rootIndex = 0;
    this.scaleId = 'major-pentatonic';
    this.baseOctave = 3;
    this.octaves = 2;
    this._notes = [];
    this._pitchClassSet = new Set();
    this.configure(options);
  }

  configure(options = {}) {
    if (typeof options.rootIndex === 'number' && Number.isFinite(options.rootIndex)) {
      this.rootIndex = ((Math.round(options.rootIndex) % 12) + 12) % 12;
    }
    if (typeof options.scaleId === 'string' && SCALE_MAP[options.scaleId]) {
      this.scaleId = options.scaleId;
    }
    if (typeof options.baseOctave === 'number' && Number.isFinite(options.baseOctave)) {
      this.baseOctave = clamp(Math.round(options.baseOctave), 1, 6);
    }
    if (typeof options.octaves === 'number' && Number.isFinite(options.octaves)) {
      this.octaves = clamp(Math.round(options.octaves), 1, 3);
    }

    const scale = SCALE_MAP[this.scaleId] || SCALES[0];
    this._pitchClassSet = new Set(
      scale.intervals.map((iv) => (this.rootIndex + iv) % 12)
    );
    this._notes = buildScaleMidiNotes({
      rootIndex: this.rootIndex,
      scaleId: this.scaleId,
      baseOctave: this.baseOctave,
      octaves: this.octaves,
    });
  }

  getScaleInfo() {
    const scale = SCALE_MAP[this.scaleId] || SCALES[0];
    return {
      rootIndex: this.rootIndex,
      rootName: NOTE_NAMES[this.rootIndex],
      scaleId: scale.id,
      scaleName: scale.name,
      mood: scale.mood,
      baseOctave: this.baseOctave,
      octaves: this.octaves,
      label: `${NOTE_NAMES[this.rootIndex]} ${scale.name}`,
    };
  }

  getScaleNotes() {
    return this._notes.slice();
  }

  /**
   * Returns 1 octave + top tonic for interactive preview keys in the Scale menu.
   */
  getPreviewNotes() {
    const scale = SCALE_MAP[this.scaleId] || SCALES[0];
    const startOctave = clamp(this.baseOctave + (this.octaves > 1 ? 1 : 0), 2, 5);
    const rootMidi = (startOctave + 1) * 12 + this.rootIndex;
    const notes = scale.intervals.map((iv) => rootMidi + iv);
    notes.push(rootMidi + 12);
    return notes
      .filter((m) => m >= 24 && m <= 108)
      .map((midi, idx) => ({
        midi,
        freq: midiToFreq(midi),
        label: midiToNoteLabel(midi),
        degree: idx + 1,
      }));
  }

  isMidiInScale(midi) {
    const pitchClass = ((Math.round(midi) % 12) + 12) % 12;
    return this._pitchClassSet.has(pitchClass);
  }

  /**
   * Maps normalized vertical position t in [0, 1] (0 = bottom/low, 1 = top/high)
   * to a strictly in-scale MIDI note, optional octave shift (clamped inside playable range).
   */
  quantizeNormalized(t, octaveShift = 0) {
    const safeT = clamp(Number.isFinite(t) ? t : 0.5, 0, 1);
    const notes = this._notes;
    const index = Math.round(safeT * (notes.length - 1));
    let midi = notes[index];

    if (octaveShift !== 0) {
      const shifted = midi + Math.round(octaveShift) * 12;
      if (shifted >= 24 && shifted <= 108) {
        midi = shifted;
      }
    }

    return {
      midi,
      freq: midiToFreq(midi),
      label: midiToNoteLabel(midi),
      index,
      normalized: notes.length > 1 ? index / (notes.length - 1) : 0,
    };
  }

  /**
   * Steps by a diatonic scale degree offset from any reference MIDI note,
   * guaranteeing the resulting note always belongs strictly to the active scale.
   */
  stepScaleDegree(referenceMidi, degreeOffset = 0) {
    const scale = SCALE_MAP[this.scaleId] || SCALES[0];
    const intervals = scale.intervals;
    const stepCount = intervals.length;

    // Build full playable MIDI ladder for the active scale across MIDI 24..108
    const ladder = [];
    for (let midi = 24; midi <= 108; midi++) {
      const pc = ((midi % 12) + 12) % 12;
      if (this._pitchClassSet.has(pc)) {
        ladder.push(midi);
      }
    }

    // Find nearest index in ladder to referenceMidi
    let nearestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < ladder.length; i++) {
      const d = Math.abs(ladder[i] - referenceMidi);
      if (d < bestDist) {
        bestDist = d;
        nearestIdx = i;
      }
    }

    const targetIdx = clamp(
      nearestIdx + Math.round(degreeOffset),
      0,
      ladder.length - 1
    );
    const midi = ladder[targetIdx];

    return {
      midi,
      freq: midiToFreq(midi),
      label: midiToNoteLabel(midi),
      degreeInOctave: (targetIdx % stepCount) + 1,
    };
  }
}
