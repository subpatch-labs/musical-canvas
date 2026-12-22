/**
 * Preset persistence and validation module.
 * Combines curated built-in presets with user-created presets in localStorage,
 * with resilient sanitization, private-browsing fallback, and JSON import/export.
 */

import {
  BUILT_IN_PRESETS,
  DEFAULT_OBJECTS,
  GUIDE_IDS,
  INSTRUMENT_MAP,
  SCALE_MAP,
  THEMES,
} from './config.js';
import { clamp } from './scale-engine.js';

export const STORAGE_KEY = 'musical-canvas.presets.v1';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function getDefaultStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const probeKey = '__mc_probe__';
      globalThis.localStorage.setItem(probeKey, '1');
      globalThis.localStorage.removeItem(probeKey);
      return globalThis.localStorage;
    }
  } catch {
    // Fallback for private browsing / sandboxed iframes
  }
  return createMemoryStorage();
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function sanitizePreset(raw, { builtIn = false } = {}) {
  const fallback = BUILT_IN_PRESETS[0];
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawObjects = src.objects && typeof src.objects === 'object' ? src.objects : {};

  const name =
    typeof src.name === 'string' && src.name.trim().length > 0
      ? src.name.trim().slice(0, 48)
      : 'My Preset';

  const description =
    typeof src.description === 'string' ? src.description.trim().slice(0, 120) : '';

  const id =
    typeof src.id === 'string' && src.id.trim().length > 0
      ? src.id.trim().slice(0, 80)
      : `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const theme = THEMES.includes(src.theme) ? src.theme : fallback.theme;
  const rootIndex =
    typeof src.rootIndex === 'number' && Number.isFinite(src.rootIndex)
      ? ((Math.round(src.rootIndex) % 12) + 12) % 12
      : fallback.rootIndex;
  const scaleId = SCALE_MAP[src.scaleId] ? src.scaleId : fallback.scaleId;
  const baseOctave =
    typeof src.baseOctave === 'number' && Number.isFinite(src.baseOctave)
      ? clamp(Math.round(src.baseOctave), 2, 5)
      : fallback.baseOctave;
  const octaves =
    typeof src.octaves === 'number' && Number.isFinite(src.octaves)
      ? clamp(Math.round(src.octaves), 1, 3)
      : fallback.octaves;
  const voiceId = INSTRUMENT_MAP[src.voiceId] ? src.voiceId : fallback.voiceId;
  const guideId = GUIDE_IDS.includes(src.guideId) ? src.guideId : 'none';

  const objects = {
    flowers: Boolean(rawObjects.flowers ?? DEFAULT_OBJECTS.flowers),
    leaves: Boolean(rawObjects.leaves ?? DEFAULT_OBJECTS.leaves),
    fireworks: Boolean(rawObjects.fireworks ?? DEFAULT_OBJECTS.fireworks),
    stars: Boolean(rawObjects.stars ?? DEFAULT_OBJECTS.stars),
    ripples: Boolean(rawObjects.ripples ?? DEFAULT_OBJECTS.ripples),
    butterflies: Boolean(rawObjects.butterflies ?? DEFAULT_OBJECTS.butterflies),
    ribbon: Boolean(rawObjects.ribbon ?? DEFAULT_OBJECTS.ribbon),
    size: clamp(
      typeof rawObjects.size === 'number' && Number.isFinite(rawObjects.size)
        ? rawObjects.size
        : DEFAULT_OBJECTS.size,
      0.6,
      1.6
    ),
    density: clamp(
      typeof rawObjects.density === 'number' && Number.isFinite(rawObjects.density)
        ? rawObjects.density
        : DEFAULT_OBJECTS.density,
      0.2,
      1.0
    ),
  };

  const autoMode = Boolean(src.autoMode);
  const volume =
    typeof src.volume === 'number' && Number.isFinite(src.volume)
      ? clamp(src.volume, 0, 1)
      : null;

  return {
    id,
    name,
    description,
    builtIn: Boolean(builtIn),
    autoMode,
    theme,
    rootIndex,
    scaleId,
    baseOctave,
    octaves,
    voiceId,
    objects: autoMode ? { ...objects, ribbon: true } : objects,
    guideId,
    speedSensitivity: clamp(
      typeof src.speedSensitivity === 'number' && Number.isFinite(src.speedSensitivity)
        ? src.speedSensitivity
        : 1.0,
      0.5,
      1.8
    ),
    reverb: clamp(
      typeof src.reverb === 'number' && Number.isFinite(src.reverb)
        ? src.reverb
        : 0,
      0,
      0.85
    ),
    volume,
    trailFade: Boolean(src.trailFade),
  };
}

export class PresetStore {
  constructor(storage = null) {
    this._storage = storage || getDefaultStorage();
    this._builtIns = BUILT_IN_PRESETS.map((p) => sanitizePreset(p, { builtIn: true }));
    this._custom = this._loadCustom();
  }

  _loadCustom() {
    try {
      const raw = this._storage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const seen = new Set(this._builtIns.map((p) => p.id));
      const clean = [];
      for (const item of parsed) {
        const sanitized = sanitizePreset(item, { builtIn: false });
        if (!seen.has(sanitized.id)) {
          seen.add(sanitized.id);
          clean.push(sanitized);
        }
      }
      return clean;
    } catch {
      return [];
    }
  }

  _persist() {
    try {
      this._storage.setItem(STORAGE_KEY, JSON.stringify(this._custom));
    } catch {
      // Ignore storage quota issues safely
    }
  }

  listPresets() {
    return [...this._builtIns, ...this._custom].map(deepClone);
  }

  listCustomPresets() {
    return this._custom.map(deepClone);
  }

  getPreset(id) {
    const found =
      this._builtIns.find((p) => p.id === id) ||
      this._custom.find((p) => p.id === id);
    return found ? deepClone(found) : null;
  }

  savePreset(input) {
    const isBuiltInId = this._builtIns.some((p) => p.id === input?.id);
    const candidate = { ...input };
    if (isBuiltInId) {
      delete candidate.id;
    }
    const sanitized = sanitizePreset(candidate, { builtIn: false });
    const existingIdx = this._custom.findIndex((p) => p.id === sanitized.id);
    if (existingIdx >= 0) {
      this._custom[existingIdx] = sanitized;
    } else {
      this._custom.unshift(sanitized);
    }
    this._persist();
    return deepClone(sanitized);
  }

  duplicatePreset(id, newName = null) {
    const source = this.getPreset(id);
    if (!source) return null;
    const copy = {
      ...source,
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: newName || `${source.name} Copy`,
      builtIn: false,
    };
    return this.savePreset(copy);
  }

  deletePreset(id) {
    if (this._builtIns.some((p) => p.id === id)) {
      return false;
    }
    const before = this._custom.length;
    this._custom = this._custom.filter((p) => p.id !== id);
    if (this._custom.length !== before) {
      this._persist();
      return true;
    }
    return false;
  }

  exportJson() {
    return JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        presets: this._custom,
      },
      null,
      2
    );
  }

  importJson(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) {
      throw new Error('Import text is empty.');
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new Error('Could not parse JSON. Please check the preset file.');
    }

    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.presets)
      ? parsed.presets
      : parsed && typeof parsed === 'object' && parsed.name
      ? [parsed]
      : null;

    if (!list || list.length === 0) {
      throw new Error('No presets found in the imported JSON.');
    }

    const imported = [];
    for (const item of list.slice(0, 50)) {
      const copy = { ...item };
      if (this._builtIns.some((p) => p.id === copy.id)) {
        delete copy.id;
      }
      imported.push(this.savePreset(copy));
    }
    return imported;
  }
}
