/**
 * Core configuration for Musical Canvas:
 * - 12 chromatic root notes
 * - 11 musical scales
 * - 8 color-mapped synthesized instruments (each with unique shape & dual-theme palette)
 * - 7 visual object layers (blooming / traced objects)
 * - 6 traceable guide path generators
 * - 4 built-in presets
 */

export const NOTE_NAMES = Object.freeze([
  'C',
  'C#',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
]);

export const SCALES = Object.freeze([
  {
    id: 'major-pentatonic',
    name: 'Major Pentatonic',
    mood: 'Warm & open',
    intervals: [0, 2, 4, 7, 9],
  },
  {
    id: 'minor-pentatonic',
    name: 'Minor Pentatonic',
    mood: 'Calm & soulful',
    intervals: [0, 3, 5, 7, 10],
  },
  {
    id: 'major',
    name: 'Major (Ionian)',
    mood: 'Bright & joyful',
    intervals: [0, 2, 4, 5, 7, 9, 11],
  },
  {
    id: 'natural-minor',
    name: 'Natural Minor',
    mood: 'Soft & reflective',
    intervals: [0, 2, 3, 5, 7, 8, 10],
  },
  {
    id: 'dorian',
    name: 'Dorian',
    mood: 'Warm & curious',
    intervals: [0, 2, 3, 5, 7, 9, 10],
  },
  {
    id: 'lydian',
    name: 'Lydian',
    mood: 'Dreamy & airy',
    intervals: [0, 2, 4, 6, 7, 9, 11],
  },
  {
    id: 'mixolydian',
    name: 'Mixolydian',
    mood: 'Upbeat & relaxed',
    intervals: [0, 2, 4, 5, 7, 9, 10],
  },
  {
    id: 'harmonic-minor',
    name: 'Harmonic Minor',
    mood: 'Rich & dramatic',
    intervals: [0, 2, 3, 5, 7, 8, 11],
  },
  {
    id: 'hirajoshi',
    name: 'Hirajoshi',
    mood: 'Peaceful & delicate',
    intervals: [0, 2, 3, 7, 8],
  },
  {
    id: 'blues',
    name: 'Blues',
    mood: 'Expressive & groovy',
    intervals: [0, 3, 5, 6, 7, 10],
  },
  {
    id: 'whole-tone',
    name: 'Whole Tone',
    mood: 'Floating & magical',
    intervals: [0, 2, 4, 6, 8, 10],
  },
]);

export const SCALE_MAP = Object.freeze(
  Object.fromEntries(SCALES.map((scale) => [scale.id, scale]))
);

export const INSTRUMENTS = Object.freeze([
  {
    id: 'marimba',
    colorName: 'Marigold',
    instrumentName: 'Marimba',
    description: 'Warm wooden mallet notes',
    shape: 'circle',
    parchmentColor: '#D47B14',
    twilightColor: '#F6B94D',
    inkContrast: '#FFFFFF',
    octaveShift: 0,
  },
  {
    id: 'harp',
    colorName: 'Coral',
    instrumentName: 'Harp',
    description: 'Gentle plucked strings',
    shape: 'diamond',
    parchmentColor: '#CC4B3C',
    twilightColor: '#F48276',
    inkContrast: '#FFFFFF',
    octaveShift: 0,
  },
  {
    id: 'bell',
    colorName: 'Sea Teal',
    instrumentName: 'Glass Bell',
    description: 'Shimmering harmonic chimes',
    shape: 'triangle',
    parchmentColor: '#157A80',
    twilightColor: '#48D1D6',
    inkContrast: '#FFFFFF',
    octaveShift: 0,
  },
  {
    id: 'flute',
    colorName: 'Sage',
    instrumentName: 'Soft Flute',
    description: 'Smooth breathy woodwind',
    shape: 'leaf',
    parchmentColor: '#2E7D52',
    twilightColor: '#5CC98C',
    inkContrast: '#FFFFFF',
    octaveShift: 0,
  },
  {
    id: 'keys',
    colorName: 'Cobalt',
    instrumentName: 'Electric Keys',
    description: 'Warm mellow keyboard',
    shape: 'square',
    parchmentColor: '#2B5EA7',
    twilightColor: '#6EA8FA',
    inkContrast: '#FFFFFF',
    octaveShift: 0,
  },
  {
    id: 'strings',
    colorName: 'Rose',
    instrumentName: 'Singing Strings',
    description: 'Lush singing chord swell',
    shape: 'starburst',
    parchmentColor: '#B53864',
    twilightColor: '#F07FA5',
    inkContrast: '#FFFFFF',
    octaveShift: 0,
  },
  {
    id: 'celesta',
    colorName: 'Pearl',
    instrumentName: 'Celesta',
    description: 'Sparkling high music box',
    shape: 'star4',
    parchmentColor: '#5B6470',
    twilightColor: '#F2ECE1',
    inkContrast: '#FFFFFF',
    octaveShift: 1,
  },
  {
    id: 'cello',
    colorName: 'Deep Slate',
    instrumentName: 'Warm Cello',
    description: 'Rich grounded low tones',
    shape: 'hexagon',
    parchmentColor: '#2C4356',
    twilightColor: '#8FB2CA',
    inkContrast: '#FFFFFF',
    octaveShift: -1,
  },
]);

export const INSTRUMENT_MAP = Object.freeze(
  Object.fromEntries(INSTRUMENTS.map((inst) => [inst.id, inst]))
);

export const OBJECT_TYPES = Object.freeze([
  { id: 'flowers', name: 'Flowers', hint: 'Blooming botanical petals' },
  { id: 'leaves', name: 'Leaves', hint: 'Drifting stroke-angled foliage' },
  { id: 'fireworks', name: 'Fireworks', hint: 'Radiant in-scale spark bursts' },
  { id: 'stars', name: 'Stars', hint: 'Twinkling constellation notes' },
  { id: 'ripples', name: 'Ripples', hint: 'Expanding acoustic rings' },
  { id: 'butterflies', name: 'Butterflies', hint: 'Fluttering melodic wings' },
  { id: 'ribbon', name: 'Brush Ribbon', hint: 'Smooth expressive ink trail' },
]);

export const AUTO_OBJECT_DESIGNS = Object.freeze([
  'flowers',
  'leaves',
  'fireworks',
  'stars',
  'ripples',
  'butterflies',
]);

export const DEFAULT_OBJECTS = Object.freeze({
  flowers: true,
  leaves: true,
  fireworks: true,
  stars: true,
  ripples: true,
  butterflies: true,
  ribbon: true,
  size: 1.6,
  density: 1.0,
});

export const THEMES = Object.freeze(['parchment', 'twilight']);

export const GUIDE_DEFS = Object.freeze([
  { id: 'none', name: 'None (Free Draw)', description: 'Open canvas with no trace guide' },
  { id: 'lotus', name: 'Lotus Flower', description: 'Six flowing petals to trace around the center' },
  { id: 'leaf', name: 'Fern Leaf', description: 'Sweeping botanical leaf contour and stem' },
  { id: 'star', name: 'Five-Point Star', description: 'Classic crisp star outline' },
  { id: 'heart', name: 'Heart', description: 'Smooth symmetrical heart loop' },
  { id: 'wave', name: 'Ocean Wave', description: 'Gentle rising and falling melody curve' },
  { id: 'spiral', name: 'Golden Spiral', description: 'Unfolding spiral from center outward' },
]);

export const GUIDE_IDS = Object.freeze(GUIDE_DEFS.map((g) => g.id));

/**
 * Generates normalized [x, y] points (0..1) for a given traceable guide ID.
 * Points stay comfortably inside [0.14, 0.86] so mobile safe areas and buttons don't obscure them.
 */
export function generateGuidePoints(guideId) {
  const pts = [];
  if (guideId === 'lotus') {
    const steps = 160;
    const petals = 6;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const r = 0.14 + 0.21 * Math.abs(Math.sin((petals / 2) * t));
      pts.push({
        x: 0.5 + r * Math.cos(t - Math.PI / 2),
        y: 0.5 + r * Math.sin(t - Math.PI / 2),
      });
    }
    return pts;
  }

  if (guideId === 'leaf') {
    const half = 65;
    // Upper edge from stem left to tip right
    for (let i = 0; i <= half; i++) {
      const u = i / half;
      const x = 0.17 + u * 0.66;
      const arch = Math.sin(u * Math.PI) * 0.26 * (1 - 0.18 * u);
      const y = 0.54 - arch - u * 0.08;
      pts.push({ x, y });
    }
    // Lower edge back from tip right to stem left
    for (let i = 1; i <= half; i++) {
      const u = 1 - i / half;
      const x = 0.17 + u * 0.66;
      const belly = Math.sin(u * Math.PI) * 0.24 * (0.85 + 0.15 * u);
      const y = 0.54 + belly - u * 0.08;
      pts.push({ x, y });
    }
    // Center vein along leaf
    for (let i = 1; i <= 32; i++) {
      const u = i / 32;
      pts.push({
        x: 0.17 + u * 0.62,
        y: 0.54 - Math.sin(u * Math.PI) * 0.03 - u * 0.08,
      });
    }
    return pts;
  }

  if (guideId === 'star') {
    const spikes = 5;
    const outerR = 0.34;
    const innerR = 0.145;
    const vertices = [];
    for (let i = 0; i <= spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (i * Math.PI) / spikes - Math.PI / 2;
      vertices.push({
        x: 0.5 + r * Math.cos(angle),
        y: 0.52 + r * Math.sin(angle),
      });
    }
    const segSteps = 14;
    for (let v = 0; v < vertices.length - 1; v++) {
      const a = vertices[v];
      const b = vertices[v + 1];
      for (let s = 0; s < segSteps; s++) {
        const f = s / segSteps;
        pts.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
      }
    }
    pts.push(vertices[vertices.length - 1]);
    return pts;
  }

  if (guideId === 'heart') {
    const steps = 140;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const rawX = 16 * Math.pow(Math.sin(t), 3);
      const rawY = -(
        13 * Math.cos(t) -
        5 * Math.cos(2 * t) -
        2 * Math.cos(3 * t) -
        Math.cos(4 * t)
      );
      pts.push({
        x: 0.5 + rawX * 0.0195,
        y: 0.49 + rawY * 0.0195,
      });
    }
    return pts;
  }

  if (guideId === 'wave') {
    const steps = 120;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = 0.14 + u * 0.72;
      const y = 0.5 - Math.sin(u * Math.PI * 3) * 0.21 - Math.sin(u * Math.PI) * 0.05;
      pts.push({ x, y });
    }
    return pts;
  }

  if (guideId === 'spiral') {
    const steps = 150;
    const turns = 2.6;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const angle = u * Math.PI * 2 * turns - Math.PI / 2;
      const r = 0.03 + u * 0.32;
      pts.push({
        x: 0.5 + r * Math.cos(angle),
        y: 0.5 + r * Math.sin(angle),
      });
    }
    return pts;
  }

  return pts;
}

export const BUILT_IN_PRESETS = Object.freeze([
  {
    id: 'builtin-auto',
    name: 'Auto',
    description:
      'Every stroke switches sound, color & design with ribbon always on, 0% reverb, 25% volume, 1.8× speed, max size & frequency',
    builtIn: true,
    autoMode: true,
    theme: 'parchment',
    rootIndex: 0, // C
    scaleId: 'major-pentatonic',
    baseOctave: 3,
    octaves: 2,
    voiceId: 'marimba',
    objects: {
      flowers: true,
      leaves: true,
      fireworks: true,
      stars: true,
      ripples: true,
      butterflies: true,
      ribbon: true,
      size: 1.6,
      density: 1.0,
    },
    guideId: 'none',
    speedSensitivity: 1.8,
    reverb: 0,
    volume: 0.25,
    trailFade: false,
  },
  {
    id: 'builtin-morning-garden',
    name: 'Morning Garden',
    description: 'Warm parchment, marimba blooms, flowers & drifting leaves',
    builtIn: true,
    autoMode: false,
    theme: 'parchment',
    rootIndex: 0, // C
    scaleId: 'major-pentatonic',
    baseOctave: 3,
    octaves: 2,
    voiceId: 'marimba',
    objects: {
      flowers: true,
      leaves: true,
      fireworks: false,
      stars: false,
      ripples: true,
      butterflies: false,
      ribbon: true,
      size: 1.05,
      density: 0.75,
    },
    guideId: 'none',
    speedSensitivity: 1.0,
    reverb: 0.34,
    trailFade: false,
  },
  {
    id: 'builtin-starlight-fireworks',
    name: 'Starlight Fireworks',
    description: 'Deep twilight sky, glass bells, radiant fireworks & stars',
    builtIn: true,
    autoMode: false,
    theme: 'twilight',
    rootIndex: 2, // D
    scaleId: 'minor-pentatonic',
    baseOctave: 4,
    octaves: 2,
    voiceId: 'bell',
    objects: {
      flowers: false,
      leaves: false,
      fireworks: true,
      stars: true,
      ripples: false,
      butterflies: false,
      ribbon: true,
      size: 1.1,
      density: 0.8,
    },
    guideId: 'star',
    speedSensitivity: 1.15,
    reverb: 0.48,
    trailFade: true,
  },
  {
    id: 'builtin-still-waters',
    name: 'Still Waters',
    description: 'Dreamy F Lydian harp with ripples & gentle butterflies',
    builtIn: true,
    autoMode: false,
    theme: 'parchment',
    rootIndex: 5, // F
    scaleId: 'lydian',
    baseOctave: 3,
    octaves: 2,
    voiceId: 'harp',
    objects: {
      flowers: false,
      leaves: false,
      fireworks: false,
      stars: false,
      ripples: true,
      butterflies: true,
      ribbon: true,
      size: 1.0,
      density: 0.65,
    },
    guideId: 'wave',
    speedSensitivity: 0.9,
    reverb: 0.45,
    trailFade: false,
  },
  {
    id: 'builtin-lotus-sanctuary',
    name: 'Lotus Sanctuary',
    description: 'Peaceful Hirajoshi flute with lotus guide & blooming flowers',
    builtIn: true,
    autoMode: false,
    theme: 'twilight',
    rootIndex: 7, // G
    scaleId: 'hirajoshi',
    baseOctave: 3,
    octaves: 2,
    voiceId: 'flute',
    objects: {
      flowers: true,
      leaves: true,
      fireworks: false,
      stars: true,
      ripples: true,
      butterflies: false,
      ribbon: true,
      size: 1.1,
      density: 0.7,
    },
    guideId: 'lotus',
    speedSensitivity: 0.85,
    reverb: 0.5,
    trailFade: false,
  },
]);

export const DEFAULT_ACCESS_PREFS = Object.freeze({
  highContrast: false,
  largeText: false,
  reducedMotion: false,
  menuSide: 'right',
  menuLock: false,
  gentleAudio: false,
});

export const DEFAULT_AUDIO_PREFS = Object.freeze({
  volume: 0.25,
  muted: false,
});

export function getInstrumentColor(instrumentId, theme = 'parchment') {
  const inst = INSTRUMENT_MAP[instrumentId] || INSTRUMENTS[0];
  return theme === 'twilight' ? inst.twilightColor : inst.parchmentColor;
}
