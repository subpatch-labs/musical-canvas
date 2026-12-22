/**
 * Musical Canvas bootstrap & unified state coordinator.
 * Connects ScaleEngine, MotionEngine, AudioEngine, PresetStore, MusicalSketch, and UIController.
 */

import { AudioEngine } from './audio-engine.js';
import {
  BUILT_IN_PRESETS,
  DEFAULT_ACCESS_PREFS,
  DEFAULT_AUDIO_PREFS,
  GUIDE_DEFS,
  INSTRUMENT_MAP,
} from './config.js';
import { MotionEngine } from './motion-engine.js';
import { PresetStore } from './preset-store.js';
import { ScaleEngine } from './scale-engine.js';
import { MusicalSketch } from './sketch.js';
import { UIController } from './ui-controller.js';

const PREFS_KEY = 'musical-canvas.prefs.v1';

function loadSavedPrefs() {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function savePrefs(access, audio, activePresetId) {
  try {
    window.localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ access, audio, activePresetId })
    );
  } catch {
    // Ignore storage failures in restricted browsing modes
  }
}

function initApp() {
  const presetStore = new PresetStore();
  const savedPrefs = loadSavedPrefs();

  // Respect OS prefers-reduced-motion automatically on first visit
  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const initialPreset =
    (savedPrefs?.activePresetId && presetStore.getPreset(savedPrefs.activePresetId)) ||
    presetStore.getPreset(BUILT_IN_PRESETS[0].id) ||
    BUILT_IN_PRESETS[0];

  const state = {
    theme: initialPreset.theme,
    rootIndex: initialPreset.rootIndex,
    scaleId: initialPreset.scaleId,
    baseOctave: initialPreset.baseOctave,
    octaves: initialPreset.octaves,
    voiceId: initialPreset.voiceId,
    objects: { ...initialPreset.objects },
    guideId: initialPreset.guideId,
    speedSensitivity: initialPreset.speedSensitivity,
    reverb: initialPreset.reverb,
    trailFade: initialPreset.trailFade,
    audio: {
      ...DEFAULT_AUDIO_PREFS,
      ...(savedPrefs?.audio || {}),
    },
    access: {
      ...DEFAULT_ACCESS_PREFS,
      reducedMotion: prefersReduced,
      ...(savedPrefs?.access || {}),
    },
  };

  let activePresetId = initialPreset.id;

  const scaleEngine = new ScaleEngine({
    rootIndex: state.rootIndex,
    scaleId: state.scaleId,
    baseOctave: state.baseOctave,
    octaves: state.octaves,
  });
  const motionEngine = new MotionEngine();
  const audioEngine = new AudioEngine(scaleEngine);

  audioEngine.setVolume(state.audio.volume);
  audioEngine.setMuted(state.audio.muted);
  audioEngine.setReverb(state.reverb);
  audioEngine.setGentleAudio(state.access.gentleAudio);

  let ui = null;
  let sketch = null;

  const syncAll = () => {
    scaleEngine.configure({
      rootIndex: state.rootIndex,
      scaleId: state.scaleId,
      baseOctave: state.baseOctave,
      octaves: state.octaves,
    });
    audioEngine.setVolume(state.audio.volume);
    audioEngine.setMuted(state.audio.muted);
    audioEngine.setReverb(state.reverb);
    audioEngine.setGentleAudio(state.access.gentleAudio);

    if (sketch) {
      if (sketch.guide.guideId !== state.guideId) {
        sketch.setGuide(state.guideId);
      }
      sketch.invalidateBackground();
    }

    savePrefs(state.access, state.audio, activePresetId);

    if (ui) {
      ui.render(
        state,
        scaleEngine.getScaleInfo(),
        scaleEngine.getPreviewNotes(),
        presetStore.listPresets(),
        activePresetId
      );
    }
  };

  const applyPreset = (preset, announce = true) => {
    state.theme = preset.theme;
    state.rootIndex = preset.rootIndex;
    state.scaleId = preset.scaleId;
    state.baseOctave = preset.baseOctave;
    state.octaves = preset.octaves;
    state.voiceId = preset.voiceId;
    state.objects = { ...preset.objects };
    state.guideId = preset.guideId;
    state.speedSensitivity = preset.speedSensitivity;
    state.reverb = preset.reverb;
    state.trailFade = preset.trailFade;
    activePresetId = preset.id;

    syncAll();
    if (announce && ui) {
      ui.announce(
        `Loaded preset ${preset.name}. Scale is ${scaleEngine.getScaleInfo().label}.`
      );
    }
  };

  const canvasContainer = document.getElementById('canvas-container');

  sketch = new MusicalSketch({
    container: canvasContainer,
    audioEngine,
    motionEngine,
    getState: () => state,
    onFirstInteract: () => {
      if (ui) ui.dismissWelcome();
    },
    onTempoUpdate: (motion) => {
      if (ui) ui.updateTempoReadout(motion);
    },
    onGuideComplete: (guideId) => {
      const def = GUIDE_DEFS.find((g) => g.id === guideId);
      if (ui) {
        ui.announce(`Completed tracing ${def ? def.name : 'shape guide'}.`);
      }
    },
  });

  sketch.setGuide(state.guideId);

  ui = new UIController({
    getState: () => state,
    onStartPlaying: () => {
      audioEngine.unlock();
      // Gentle welcoming tonic chime in the current scale
      const preview = scaleEngine.getPreviewNotes();
      if (preview.length > 0) {
        audioEngine.playMidiPreview(state.voiceId, preview[0].midi, 0.5);
      }
      ui.announce(
        `Ready to draw. Active sound is ${
          INSTRUMENT_MAP[state.voiceId]?.instrumentName || 'Marimba'
        } in ${scaleEngine.getScaleInfo().label}.`
      );
    },
    onSelectInstrument: (voiceId) => {
      if (!INSTRUMENT_MAP[voiceId]) return;
      state.voiceId = voiceId;
      activePresetId = null;
      syncAll();
      audioEngine.unlock();
      const preview = scaleEngine.getPreviewNotes();
      if (preview.length > 0) {
        audioEngine.playMidiPreview(voiceId, preview[0].midi, 0.5);
      }
      const inst = INSTRUMENT_MAP[voiceId];
      ui.announce(`Selected ${inst.colorName} ${inst.instrumentName}.`);
    },
    onUpdateConfig: (patch) => {
      Object.assign(state, patch);
      activePresetId = null;
      syncAll();
      if (patch.scaleId !== undefined || patch.rootIndex !== undefined) {
        const info = scaleEngine.getScaleInfo();
        ui.announce(`Scale changed to ${info.label}.`);
      } else if (patch.theme !== undefined) {
        ui.announce(
          `Theme set to ${
            patch.theme === 'twilight' ? 'Deep Twilight' : 'Warm Parchment'
          }.`
        );
      } else if (patch.guideId !== undefined) {
        const def = GUIDE_DEFS.find((g) => g.id === patch.guideId);
        ui.announce(`Trace guide set to ${def ? def.name : 'None'}.`);
      }
    },
    onUpdateObjects: (patch) => {
      state.objects = { ...state.objects, ...patch };
      activePresetId = null;
      syncAll();
    },
    onUpdateAudio: (patch) => {
      state.audio = { ...state.audio, ...patch };
      syncAll();
      if (patch.muted !== undefined) {
        ui.announce(patch.muted ? 'Audio muted.' : 'Audio unmuted.');
      }
    },
    onUpdateAccess: (patch) => {
      state.access = { ...state.access, ...patch };
      syncAll();
    },
    onPreviewScaleMidi: (midi) => {
      audioEngine.unlock();
      audioEngine.playMidiPreview(state.voiceId, midi, 0.5);
    },
    onPlayGuide: () => {
      const started = sketch.playGuide();
      if (started) {
        ui.announce('Playing traced shape guide in the current scale.');
      }
    },
    onResetGuide: () => {
      sketch.guide.resetProgress();
      ui.announce('Guide trace progress reset.');
    },
    onSavePreset: (name) => {
      const saved = presetStore.savePreset({
        name,
        theme: state.theme,
        rootIndex: state.rootIndex,
        scaleId: state.scaleId,
        baseOctave: state.baseOctave,
        octaves: state.octaves,
        voiceId: state.voiceId,
        objects: { ...state.objects },
        guideId: state.guideId,
        speedSensitivity: state.speedSensitivity,
        reverb: state.reverb,
        trailFade: state.trailFade,
      });
      activePresetId = saved.id;
      syncAll();
      ui.setPresetFeedback(`Saved preset "${saved.name}".`);
      ui.announce(`Saved preset ${saved.name}.`);
    },
    onLoadPreset: (id) => {
      const preset = presetStore.getPreset(id);
      if (!preset) return;
      applyPreset(preset, true);
      audioEngine.unlock();
      const preview = scaleEngine.getPreviewNotes();
      if (preview.length > 0) {
        audioEngine.playMidiPreview(state.voiceId, preview[0].midi, 0.5);
      }
      ui.setPresetFeedback(`Loaded "${preset.name}".`);
    },
    onDuplicatePreset: (id) => {
      const copy = presetStore.duplicatePreset(id);
      if (!copy) return;
      activePresetId = copy.id;
      syncAll();
      ui.setPresetFeedback(`Created copy "${copy.name}".`);
      ui.announce(`Duplicated preset as ${copy.name}.`);
    },
    onDeletePreset: (id) => {
      const deleted = presetStore.deletePreset(id);
      if (!deleted) return;
      if (activePresetId === id) {
        activePresetId = null;
      }
      syncAll();
      ui.setPresetFeedback('Preset deleted.');
      ui.announce('Preset deleted.');
    },
    onExportPresets: () => {
      const json = presetStore.exportJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'musical-canvas-presets.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      ui.setPresetFeedback('Exported custom presets as JSON.');
      ui.announce('Exported custom presets.');
    },
    onImportPresets: (rawText) => {
      try {
        const imported = presetStore.importJson(rawText);
        if (imported.length > 0) {
          applyPreset(imported[0], false);
        } else {
          syncAll();
        }
        ui.setPresetFeedback(`Imported ${imported.length} preset(s).`);
        ui.announce(`Imported ${imported.length} presets.`);
      } catch (err) {
        ui.setPresetFeedback(err.message || 'Could not import presets.');
      }
    },
    onUndo: () => {
      const removed = sketch.undoLastStroke();
      ui.announce(removed ? 'Undid last stroke.' : 'Nothing to undo.');
    },
    onReplay: () => {
      const started = sketch.replayCanvas();
      ui.announce(
        started
          ? `Replaying drawing in ${scaleEngine.getScaleInfo().label}.`
          : 'Draw something on the canvas first to replay it.'
      );
    },
    onClearCanvas: () => {
      sketch.clearCanvas();
      ui.announce('Canvas cleared.');
    },
    onKeyboardMove: (dnx, dny, trigger) => {
      sketch.handleKeyboardMove(dnx, dny, trigger);
    },
    onKeyboardPlay: () => {
      sketch.playAtKeyboardCursor();
    },
    onRequestRerender: () => {
      syncAll();
    },
  });

  syncAll();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
