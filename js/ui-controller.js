/**
 * Accessible UI controller for Musical Canvas.
 * Manages the hideable drawer, 5 ARIA tabs, focus restoration, long-press safety lock,
 * 8 color/instrument cards, scale controls & interactive preview keys, object toggles,
 * preset CRUD/import/export, and keyboard shortcuts.
 */

import {
  getInstrumentColor,
  GUIDE_DEFS,
  INSTRUMENTS,
  NOTE_NAMES,
  OBJECT_TYPES,
  SCALES,
} from './config.js';

function shapeSvg(shape) {
  switch (shape) {
    case 'diamond':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><polygon points="12,3 21,12 12,21 3,12"/></svg>';
    case 'triangle':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><polygon points="12,4 21,19 3,19"/></svg>';
    case 'leaf':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M5 19C5 10 11 5 19 5c0 8-5 14-14 14z"/></svg>';
    case 'square':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3"/></svg>';
    case 'starburst':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 2l2.6 6.4L21 11l-6.4 2.6L12 20l-2.6-6.4L3 11l6.4-2.6z"/></svg>';
    case 'star4':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><polygon points="12,2 15,9 22,12 15,15 12,22 9,15 2,12 9,9"/></svg>';
    case 'hexagon':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5"/></svg>';
    case 'circle':
    default:
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>';
  }
}

export class UIController {
  constructor(callbacks) {
    this.cb = callbacks;
    this.drawerOpen = false;
    this.activeTab = 'sound';
    this._clearConfirmTimer = null;
    this._deleteConfirmId = null;
    this._holdTimer = null;
    this._holdUnlocked = false;

    this._cacheElements();
    this._buildStaticControls();
    this._bindEvents();
  }

  _cacheElements() {
    const byId = (id) => document.getElementById(id);
    this.els = {
      themeColorMeta: byId('theme-color-meta'),
      welcomeOverlay: byId('welcome-overlay'),
      startPlayingBtn: byId('start-playing-btn'),
      startOpenMenuBtn: byId('start-open-menu-btn'),
      menuToggle: byId('menu-toggle'),
      menuToggleLabel: byId('menu-toggle-label'),
      drawer: byId('control-drawer'),
      hideMenuBtn: byId('hide-menu-btn'),
      headerAutoPill: byId('header-auto-pill'),
      headerScalePill: byId('header-scale-pill'),
      headerTempoPill: byId('header-tempo-pill'),
      tabs: Array.from(document.querySelectorAll('.tab-btn')),
      panels: Array.from(document.querySelectorAll('.tab-panel')),
      toggleAutoMode: byId('toggle-auto-mode'),
      instrumentGrid: byId('instrument-grid'),
      quickMuteBtn: byId('quick-mute-btn'),
      themeBtns: Array.from(document.querySelectorAll('[data-theme-choice]')),
      volumeSlider: byId('volume-slider'),
      volumeValue: byId('volume-value'),
      reverbSlider: byId('reverb-slider'),
      reverbValue: byId('reverb-value'),
      speedSlider: byId('speed-slider'),
      speedValue: byId('speed-value'),
      scaleBannerTitle: byId('scale-banner-title'),
      scaleBannerMood: byId('scale-banner-mood'),
      rootNoteGrid: byId('root-note-grid'),
      scaleSelect: byId('scale-select'),
      baseOctaveBtns: Array.from(document.querySelectorAll('[data-base-octave]')),
      octavesBtns: Array.from(document.querySelectorAll('[data-octaves]')),
      scalePreviewKeys: byId('scale-preview-keys'),
      objectsAutoHint: byId('objects-auto-hint'),
      objectToggleGrid: byId('object-toggle-grid'),
      objectSizeSlider: byId('object-size-slider'),
      objectSizeValue: byId('object-size-value'),
      objectDensitySlider: byId('object-density-slider'),
      objectDensityValue: byId('object-density-value'),
      guideSelect: byId('guide-select'),
      guideDesc: byId('guide-desc'),
      playGuideBtn: byId('play-guide-btn'),
      resetGuideBtn: byId('reset-guide-btn'),
      savePresetForm: byId('save-preset-form'),
      presetNameInput: byId('preset-name-input'),
      presetList: byId('preset-list'),
      exportPresetsBtn: byId('export-presets-btn'),
      importPresetsInput: byId('import-presets-input'),
      presetFeedback: byId('preset-feedback'),
      undoBtn: byId('undo-btn'),
      replayBtn: byId('replay-btn'),
      clearBtn: byId('clear-btn'),
      toggleHighContrast: byId('toggle-high-contrast'),
      toggleLargeText: byId('toggle-large-text'),
      toggleReducedMotion: byId('toggle-reduced-motion'),
      toggleMenuLock: byId('toggle-menu-lock'),
      toggleGentleAudio: byId('toggle-gentle-audio'),
      toggleTrailFade: byId('toggle-trail-fade'),
      menuSideBtns: Array.from(document.querySelectorAll('[data-menu-side-choice]')),
      srAnnouncer: byId('sr-announcer'),
    };
  }

  _buildStaticControls() {
    // 1. Root Note pills
    this.els.rootNoteGrid.innerHTML = NOTE_NAMES.map(
      (name, idx) =>
        `<button class="note-pill" type="button" role="radio" aria-checked="false" data-root-index="${idx}">${name}</button>`
    ).join('');

    // 2. Scale select options
    this.els.scaleSelect.innerHTML = SCALES.map(
      (scale) => `<option value="${scale.id}">${scale.name} — ${scale.mood}</option>`
    ).join('');

    // 3. Object toggles
    this.els.objectToggleGrid.innerHTML = OBJECT_TYPES.map(
      (obj) => `
        <button class="object-btn" type="button" aria-pressed="false" data-object-id="${obj.id}">
          <span class="object-btn-top">
            <span>${obj.name}</span>
            <span class="object-state" data-state-label>Off</span>
          </span>
          <span class="object-hint">${obj.hint}</span>
        </button>`
    ).join('');

    // 4. Traceable Guides select
    this.els.guideSelect.innerHTML = GUIDE_DEFS.map(
      (g) => `<option value="${g.id}">${g.name}</option>`
    ).join('');
  }

  _bindEvents() {
    // Welcome overlay buttons
    this.els.startPlayingBtn.addEventListener('click', () => {
      this.dismissWelcome();
      this.cb.onStartPlaying();
    });

    this.els.startOpenMenuBtn.addEventListener('click', () => {
      this.dismissWelcome();
      this.cb.onStartPlaying();
      this.setDrawerOpen(true);
    });

    // Menu Toggle button (supports optional 0.8s press-and-hold safety lock)
    const cancelHold = () => {
      if (this._holdTimer) {
        clearTimeout(this._holdTimer);
        this._holdTimer = null;
      }
      this.els.menuToggle.classList.remove('is-holding');
    };

    this.els.menuToggle.addEventListener('pointerdown', (ev) => {
      const state = this.cb.getState();
      if (!state.access.menuLock) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      this._holdUnlocked = false;
      this.els.menuToggle.classList.add('is-holding');
      this._holdTimer = setTimeout(() => {
        this._holdUnlocked = true;
        cancelHold();
        this.setDrawerOpen(true);
      }, 800);
    });

    this.els.menuToggle.addEventListener('pointerup', cancelHold);
    this.els.menuToggle.addEventListener('pointerleave', cancelHold);
    this.els.menuToggle.addEventListener('pointercancel', cancelHold);

    this.els.menuToggle.addEventListener('click', (ev) => {
      const state = this.cb.getState();
      // Keyboard clicks (detail === 0) always open immediately for switch/keyboard accessibility
      if (state.access.menuLock && ev.detail > 0) {
        if (this._holdUnlocked) {
          this._holdUnlocked = false;
          return;
        }
        this.announce('Menu Safety Lock is on. Press and hold the Menu button to open.');
        return;
      }
      this.setDrawerOpen(!this.drawerOpen);
    });

    this.els.hideMenuBtn.addEventListener('click', () => {
      this.setDrawerOpen(false);
    });

    // Tabs + keyboard roving arrows
    this.els.tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => this.selectTab(tab.dataset.tab));
      tab.addEventListener('keydown', (ev) => {
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          const next = this.els.tabs[(idx + 1) % this.els.tabs.length];
          this.selectTab(next.dataset.tab);
          next.focus();
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          const prev =
            this.els.tabs[(idx - 1 + this.els.tabs.length) % this.els.tabs.length];
          this.selectTab(prev.dataset.tab);
          prev.focus();
        }
      });
    });

    // Sound controls
    this.els.toggleAutoMode.addEventListener('change', (ev) => {
      this.cb.onToggleAutoMode(ev.target.checked);
    });

    this.els.quickMuteBtn.addEventListener('click', () => {
      const current = this.cb.getState().audio.muted;
      this.cb.onUpdateAudio({ muted: !current });
    });

    this.els.themeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onUpdateConfig({ theme: btn.dataset.themeChoice });
      });
    });

    this.els.volumeSlider.addEventListener('input', (ev) => {
      const val = Number(ev.target.value) / 100;
      this.els.volumeValue.textContent = `${Math.round(val * 100)}%`;
      this.cb.onUpdateAudio({ volume: val, muted: false });
    });

    this.els.reverbSlider.addEventListener('input', (ev) => {
      const val = Number(ev.target.value) / 100;
      this.els.reverbValue.textContent = `${Math.round(val * 100)}%`;
      this.cb.onUpdateConfig({ reverb: val });
    });

    this.els.speedSlider.addEventListener('input', (ev) => {
      const val = Number(ev.target.value) / 100;
      this.els.speedValue.textContent = `${val.toFixed(1)}×`;
      this.cb.onUpdateConfig({ speedSensitivity: val });
    });

    // Scale controls
    this.els.rootNoteGrid.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-root-index]');
      if (!btn) return;
      this.cb.onUpdateConfig({ rootIndex: Number(btn.dataset.rootIndex) });
    });

    this.els.scaleSelect.addEventListener('change', (ev) => {
      this.cb.onUpdateConfig({ scaleId: ev.target.value });
    });

    this.els.baseOctaveBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onUpdateConfig({ baseOctave: Number(btn.dataset.baseOctave) });
      });
    });

    this.els.octavesBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onUpdateConfig({ octaves: Number(btn.dataset.octaves) });
      });
    });

    this.els.scalePreviewKeys.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-preview-midi]');
      if (!btn) return;
      this.cb.onPreviewScaleMidi(Number(btn.dataset.previewMidi));
    });

    // Object toggles
    this.els.objectToggleGrid.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-object-id]');
      if (!btn) return;
      const objId = btn.dataset.objectId;
      const current = this.cb.getState().objects[objId];
      this.cb.onUpdateObjects({ [objId]: !current });
    });

    this.els.objectSizeSlider.addEventListener('input', (ev) => {
      const val = Number(ev.target.value) / 100;
      this.els.objectSizeValue.textContent = `${Math.round(val * 100)}%`;
      this.cb.onUpdateObjects({ size: val });
    });

    this.els.objectDensitySlider.addEventListener('input', (ev) => {
      const val = Number(ev.target.value) / 100;
      this.els.objectDensityValue.textContent = `${Math.round(val * 100)}%`;
      this.cb.onUpdateObjects({ density: val });
    });

    this.els.guideSelect.addEventListener('change', (ev) => {
      this.cb.onUpdateConfig({ guideId: ev.target.value });
    });

    this.els.playGuideBtn.addEventListener('click', () => {
      this.cb.onPlayGuide();
      if (window.innerWidth < 768) {
        this.setDrawerOpen(false);
      }
    });

    this.els.resetGuideBtn.addEventListener('click', () => {
      this.cb.onResetGuide();
    });

    // Presets
    this.els.savePresetForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const name = this.els.presetNameInput.value.trim();
      if (!name) return;
      this.cb.onSavePreset(name);
      this.els.presetNameInput.value = '';
    });

    this.els.exportPresetsBtn.addEventListener('click', () => {
      this.cb.onExportPresets();
    });

    this.els.importPresetsInput.addEventListener('change', async (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        this.cb.onImportPresets(text);
      } catch {
        this.setPresetFeedback('Could not read the selected file.');
      } finally {
        ev.target.value = '';
      }
    });

    // Canvas & Accessibility controls
    this.els.undoBtn.addEventListener('click', () => this.cb.onUndo());
    this.els.replayBtn.addEventListener('click', () => {
      this.cb.onReplay();
      if (window.innerWidth < 768) {
        this.setDrawerOpen(false);
      }
    });

    this.els.clearBtn.addEventListener('click', () => {
      if (!this.els.clearBtn.classList.contains('is-confirm')) {
        this.els.clearBtn.classList.add('is-confirm');
        this.els.clearBtn.textContent = 'Tap Again to Clear';
        this.announce('Press Clear Canvas again to confirm.');
        clearTimeout(this._clearConfirmTimer);
        this._clearConfirmTimer = setTimeout(() => {
          this._resetClearConfirm();
        }, 3500);
        return;
      }
      this._resetClearConfirm();
      this.cb.onClearCanvas();
    });

    this.els.toggleHighContrast.addEventListener('change', (ev) => {
      this.cb.onUpdateAccess({ highContrast: ev.target.checked });
    });

    this.els.toggleLargeText.addEventListener('change', (ev) => {
      this.cb.onUpdateAccess({ largeText: ev.target.checked });
    });

    this.els.toggleReducedMotion.addEventListener('change', (ev) => {
      this.cb.onUpdateAccess({ reducedMotion: ev.target.checked });
    });

    this.els.toggleMenuLock.addEventListener('change', (ev) => {
      this.cb.onUpdateAccess({ menuLock: ev.target.checked });
    });

    this.els.toggleGentleAudio.addEventListener('change', (ev) => {
      this.cb.onUpdateAccess({ gentleAudio: ev.target.checked });
    });

    this.els.toggleTrailFade.addEventListener('change', (ev) => {
      this.cb.onUpdateConfig({ trailFade: ev.target.checked });
    });

    this.els.menuSideBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onUpdateAccess({ menuSide: btn.dataset.menuSideChoice });
      });
    });

    // Global accessible keyboard shortcuts
    document.addEventListener('keydown', (ev) => this._handleKeydown(ev));
  }

  _resetClearConfirm() {
    clearTimeout(this._clearConfirmTimer);
    this.els.clearBtn.classList.remove('is-confirm');
    this.els.clearBtn.textContent = 'Clear Canvas';
  }

  _handleKeydown(ev) {
    const tag = ev.target?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (ev.key === 'Escape' && this.drawerOpen) {
      ev.preventDefault();
      this.setDrawerOpen(false);
      return;
    }

    if (isTyping) return;

    // Toggle menu with M
    if (ev.key === 'm' || ev.key === 'M') {
      ev.preventDefault();
      this.dismissWelcome();
      this.setDrawerOpen(!this.drawerOpen);
      return;
    }

    // Undo with U
    if (ev.key === 'u' || ev.key === 'U') {
      ev.preventDefault();
      this.cb.onUndo();
      return;
    }

    // Number keys 1..8 select color instruments
    if (/^[1-8]$/.test(ev.key)) {
      const idx = Number(ev.key) - 1;
      const inst = INSTRUMENTS[idx];
      if (inst) {
        ev.preventDefault();
        this.cb.onSelectInstrument(inst.id);
      }
      return;
    }

    // Accessible keyboard canvas drawing when drawer is hidden or focus is on canvas
    const onCanvas =
      !this.drawerOpen || ev.target === document.getElementById('canvas-container');
    if (!onCanvas || !this.els.welcomeOverlay.hidden) return;

    const step = 0.055;
    if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      this.cb.onKeyboardMove(0, -step, ev.shiftKey);
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      this.cb.onKeyboardMove(0, step, ev.shiftKey);
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      this.cb.onKeyboardMove(-step, 0, ev.shiftKey);
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      this.cb.onKeyboardMove(step, 0, ev.shiftKey);
    } else if (
      (ev.key === ' ' || ev.key === 'Enter') &&
      ev.target === document.getElementById('canvas-container')
    ) {
      ev.preventDefault();
      this.cb.onKeyboardPlay();
    }
  }

  dismissWelcome() {
    if (!this.els.welcomeOverlay.hidden) {
      this.els.welcomeOverlay.hidden = true;
    }
  }

  setDrawerOpen(open) {
    this.drawerOpen = Boolean(open);
    this.els.drawer.hidden = !this.drawerOpen;
    this.els.drawer.setAttribute('aria-hidden', String(!this.drawerOpen));
    this.els.menuToggle.setAttribute('aria-expanded', String(this.drawerOpen));
    this.els.menuToggle.setAttribute(
      'aria-label',
      this.drawerOpen ? 'Hide menu' : 'Open menu'
    );

    if (this.drawerOpen) {
      this.els.hideMenuBtn.focus();
      this.announce('Menu opened.');
    } else {
      this.els.menuToggle.focus();
      this.announce('Menu hidden. Full canvas ready.');
    }
  }

  selectTab(tabName) {
    this.activeTab = tabName;
    this.els.tabs.forEach((tab) => {
      const selected = tab.dataset.tab === tabName;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    this.els.panels.forEach((panel) => {
      panel.hidden = panel.id !== `panel-${tabName}`;
    });
  }

  updateTempoReadout(motion) {
    if (!motion) return;
    this.els.headerTempoPill.textContent = `${motion.tempoLabel} · ${motion.bpm} BPM`;
  }

  setPresetFeedback(message) {
    this.els.presetFeedback.textContent = message;
  }

  announce(message) {
    if (!this.els.srAnnouncer) return;
    this.els.srAnnouncer.textContent = '';
    requestAnimationFrame(() => {
      this.els.srAnnouncer.textContent = message;
    });
  }

  render(state, scaleInfo, previewNotes, presets, activePresetId) {
    // Document-level theme & accessibility attributes
    const root = document.documentElement;
    root.dataset.theme = state.theme;
    root.dataset.contrast = state.access.highContrast ? 'high' : 'normal';
    root.dataset.textSize = state.access.largeText ? 'large' : 'normal';
    root.dataset.menuSide = state.access.menuSide;
    root.dataset.reducedMotion = String(Boolean(state.access.reducedMotion));

    if (this.els.themeColorMeta) {
      this.els.themeColorMeta.setAttribute(
        'content',
        state.theme === 'twilight' ? '#111822' : '#F7F3EA'
      );
    }

    // Menu toggle button label when Safety Lock is enabled
    this.els.menuToggleLabel.textContent = state.access.menuLock ? 'Hold' : 'Menu';

    // Header pills & Auto Mode toggle
    if (this.els.headerAutoPill) {
      this.els.headerAutoPill.hidden = !state.autoMode;
    }
    this.els.headerScalePill.textContent = scaleInfo.label;
    if (this.els.toggleAutoMode) {
      this.els.toggleAutoMode.checked = Boolean(state.autoMode);
    }

    // 8 Color Instrument cards (re-rendered so swatch colors adapt cleanly to Parchment/Twilight)
    this.els.instrumentGrid.innerHTML = INSTRUMENTS.map((inst) => {
      const swatch = getInstrumentColor(inst.id, state.theme);
      const selected = state.voiceId === inst.id;
      const iconInk =
        state.theme === 'twilight' && inst.id === 'celesta' ? '#16202C' : '#FFFFFF';
      return `
        <button
          class="inst-card"
          type="button"
          role="radio"
          aria-checked="${selected}"
          data-voice-id="${inst.id}"
          aria-label="${inst.colorName} — ${inst.instrumentName}: ${inst.description}"
        >
          <span class="inst-swatch" style="background:${swatch}; color:${iconInk};">
            ${shapeSvg(inst.shape)}
          </span>
          <span class="inst-copy">
            <span class="inst-name">${inst.instrumentName}</span>
            <span class="inst-color-label">${inst.colorName}</span>
          </span>
        </button>`;
    }).join('');

    this.els.instrumentGrid.querySelectorAll('[data-voice-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onSelectInstrument(btn.dataset.voiceId);
      });
    });

    // Mute button & theme buttons
    this.els.quickMuteBtn.setAttribute('aria-pressed', String(state.audio.muted));
    this.els.quickMuteBtn.textContent = state.audio.muted ? 'Unmute' : 'Mute';

    this.els.themeBtns.forEach((btn) => {
      btn.setAttribute(
        'aria-checked',
        String(btn.dataset.themeChoice === state.theme)
      );
    });

    // Sliders
    this.els.volumeSlider.value = String(Math.round(state.audio.volume * 100));
    this.els.volumeValue.textContent = `${Math.round(state.audio.volume * 100)}%`;

    this.els.reverbSlider.value = String(Math.round(state.reverb * 100));
    this.els.reverbValue.textContent = `${Math.round(state.reverb * 100)}%`;

    this.els.speedSlider.value = String(Math.round(state.speedSensitivity * 100));
    this.els.speedValue.textContent = `${state.speedSensitivity.toFixed(1)}×`;

    // Scale tab
    this.els.scaleBannerTitle.textContent = scaleInfo.label;
    this.els.scaleBannerMood.textContent = `${scaleInfo.mood} — every stroke and object plays in key.`;
    this.els.scaleSelect.value = state.scaleId;

    this.els.rootNoteGrid.querySelectorAll('[data-root-index]').forEach((btn) => {
      btn.setAttribute(
        'aria-checked',
        String(Number(btn.dataset.rootIndex) === state.rootIndex)
      );
    });

    this.els.baseOctaveBtns.forEach((btn) => {
      btn.setAttribute(
        'aria-checked',
        String(Number(btn.dataset.baseOctave) === state.baseOctave)
      );
    });

    this.els.octavesBtns.forEach((btn) => {
      btn.setAttribute(
        'aria-checked',
        String(Number(btn.dataset.octaves) === state.octaves)
      );
    });

    this.els.scalePreviewKeys.innerHTML = previewNotes
      .map(
        (n) =>
          `<button class="preview-key-btn" type="button" data-preview-midi="${n.midi}" aria-label="Play note ${n.label}">${n.label}</button>`
      )
      .join('');

    // Objects tab
    if (this.els.objectsAutoHint) {
      this.els.objectsAutoHint.textContent = state.autoMode
        ? 'Auto Mode is on — every stroke picks a new design while Brush Ribbon stays on. Tap any object to customize manually.'
        : 'Turn on any combination of objects to bloom along your strokes.';
    }

    this.els.objectToggleGrid.querySelectorAll('[data-object-id]').forEach((btn) => {
      const objId = btn.dataset.objectId;
      const on =
        state.autoMode && objId === 'ribbon'
          ? true
          : Boolean(state.objects[objId]);
      btn.setAttribute('aria-pressed', String(on));
      const label = btn.querySelector('[data-state-label]');
      if (label) {
        if (state.autoMode && objId === 'ribbon') {
          label.textContent = 'Always';
        } else if (state.autoMode) {
          label.textContent = 'Auto';
        } else {
          label.textContent = on ? 'On' : 'Off';
        }
      }
    });

    this.els.objectSizeSlider.value = String(Math.round(state.objects.size * 100));
    this.els.objectSizeValue.textContent = `${Math.round(state.objects.size * 100)}%`;

    this.els.objectDensitySlider.value = String(
      Math.round(state.objects.density * 100)
    );
    this.els.objectDensityValue.textContent = `${Math.round(
      state.objects.density * 100
    )}%`;

    // Traceable Guide controls
    this.els.guideSelect.value = state.guideId;
    const guideDef = GUIDE_DEFS.find((g) => g.id === state.guideId) || GUIDE_DEFS[0];
    this.els.guideDesc.textContent = guideDef.description;
    const hasGuide = state.guideId !== 'none';
    this.els.playGuideBtn.disabled = !hasGuide;
    this.els.resetGuideBtn.disabled = !hasGuide;

    // Presets list
    this.els.presetList.innerHTML = presets
      .map((preset) => {
        const isActive = preset.id === activePresetId;
        const activeObjects = OBJECT_TYPES.filter(
          (o) => o.id !== 'ribbon' && preset.objects[o.id]
        ).map((o) => o.name);
        const scale = SCALES.find((s) => s.id === preset.scaleId);
        const summary = [
          `${NOTE_NAMES[preset.rootIndex]} ${scale ? scale.name : preset.scaleId}`,
          preset.theme === 'twilight' ? 'Twilight' : 'Parchment',
          preset.autoMode
            ? 'Auto strokes + Ribbon'
            : activeObjects.length > 0
            ? activeObjects.slice(0, 3).join(', ')
            : 'Ribbon only',
        ].join(' · ');

        const deleteBtn = preset.builtIn
          ? ''
          : `<button class="btn btn-danger ${
              this._deleteConfirmId === preset.id ? 'is-confirm' : ''
            }" type="button" data-preset-delete="${preset.id}">${
              this._deleteConfirmId === preset.id ? 'Confirm' : 'Delete'
            }</button>`;

        return `
          <article class="preset-card ${isActive ? 'is-active' : ''}">
            <div class="preset-card-head">
              <h4 class="preset-name">${this._escapeHtml(preset.name)}</h4>
              <span class="preset-badge">${preset.builtIn ? 'Starter' : 'Custom'}</span>
            </div>
            <p class="preset-summary">${this._escapeHtml(summary)}</p>
            <div class="preset-actions">
              <button class="btn ${isActive ? 'btn-primary' : 'btn-secondary'}" type="button" data-preset-load="${preset.id}">
                ${isActive ? 'Active' : 'Load'}
              </button>
              <button class="btn btn-secondary" type="button" data-preset-dup="${preset.id}">
                Duplicate
              </button>
              ${deleteBtn}
            </div>
          </article>`;
      })
      .join('');

    this.els.presetList.querySelectorAll('[data-preset-load]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._deleteConfirmId = null;
        this.cb.onLoadPreset(btn.dataset.presetLoad);
      });
    });

    this.els.presetList.querySelectorAll('[data-preset-dup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._deleteConfirmId = null;
        this.cb.onDuplicatePreset(btn.dataset.presetDup);
      });
    });

    this.els.presetList.querySelectorAll('[data-preset-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.presetDelete;
        if (this._deleteConfirmId !== id) {
          this._deleteConfirmId = id;
          this.announce('Press Confirm to permanently delete this preset.');
          this.cb.onRequestRerender();
          return;
        }
        this._deleteConfirmId = null;
        this.cb.onDeletePreset(id);
      });
    });

    // Accessibility switches
    this.els.toggleHighContrast.checked = Boolean(state.access.highContrast);
    this.els.toggleLargeText.checked = Boolean(state.access.largeText);
    this.els.toggleReducedMotion.checked = Boolean(state.access.reducedMotion);
    this.els.toggleMenuLock.checked = Boolean(state.access.menuLock);
    this.els.toggleGentleAudio.checked = Boolean(state.access.gentleAudio);
    this.els.toggleTrailFade.checked = Boolean(state.trailFade);

    this.els.menuSideBtns.forEach((btn) => {
      btn.setAttribute(
        'aria-checked',
        String(btn.dataset.menuSideChoice === state.access.menuSide)
      );
    });
  }

  _escapeHtml(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}
