/**
 * Web Audio API synthesizer engine for Musical Canvas (Click- & Pop-Free Edition).
 * - Zero external audio assets (100% procedural Web Audio synthesis)
 * - 8 distinct expressive color-mapped instruments
 * - Scale-locked notes and in-scale object accents via ScaleEngine
 * - Mobile iOS/Android gesture unlock (idempotent), audioSession playback hint, & background resume
 * - Anti-pop architecture:
 *   1. Fixed 15ms audio-thread lookahead so envelopes always start cleanly at 0 before sound begins
 *   2. Dedicated per-voice stealGain fade-out (never reads stale automated AudioParam.value)
 *   3. Every voice & transient envelope starts at 0.0 and finishes with a linear ramp to 0.0 BEFORE .stop()
 *   4. Automatic node disconnection on voice end to prevent GC/audio-graph underruns on mobile
 *   5. Balanced latencyHint, DC-blocking highpass, dynamic polyphony headroom, compressor + soft-clipper
 *   6. Smoothly faded stereo reverb IR and crossfaded seamless noise buffer
 */

import { INSTRUMENT_MAP } from './config.js';
import { clamp, midiToFreq } from './scale-engine.js';

export const AUDIO_LOOKAHEAD_SEC = 0.015;
export const VOICE_STEAL_FADE_SEC = 0.03;
export const ZERO_TAIL_FADE_SEC = 0.024;
export const MIN_ATTACK_SEC = 0.012;
export const ACCENT_COOLDOWN_SEC = 0.11;

export class AudioEngine {
  constructor(scaleEngine, { AudioContextClass = null } = {}) {
    this.scaleEngine = scaleEngine;
    this._AudioContextClass = AudioContextClass;
    this.ctx = null;
    this.unlocked = false;

    this.dcBlocker = null;
    this.masterGain = null;
    this.dryGain = null;
    this.wetGain = null;
    this.reverbNode = null;
    this.toneFilter = null;
    this.compressor = null;
    this.softClipper = null;
    this.noiseBuffer = null;

    this.volume = 0.78;
    this.muted = false;
    this.reverbMix = 0.34;
    this.gentleAudio = false;

    this._activeVoices = [];
    this._maxVoices =
      typeof window !== 'undefined' && window.innerWidth < 768 ? 14 : 20;
    this._lastAccentTime = -1;
    this._lifecycleBound = false;
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx =
      this._AudioContextClass ||
      (typeof window !== 'undefined' &&
        (window.AudioContext || window.webkitAudioContext));
    if (!AudioCtx) return null;

    // 'balanced' avoids mobile audio-buffer underrun crackles while staying responsive (~20ms)
    try {
      this.ctx = new AudioCtx({ latencyHint: 'balanced' });
    } catch {
      this.ctx = new AudioCtx();
    }

    // Master bus:
    // Voices -> Dry/Reverb -> DC Blocker (28Hz HPF) -> Tone Lowpass -> Compressor -> Soft Clipper -> MasterGain -> Destination
    this.dryGain = this.ctx.createGain();
    this.wetGain = this.ctx.createGain();
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.normalize = false;
    this.reverbNode.buffer = this._createReverbIR(this.ctx, 1.5, 2.8);

    this.dcBlocker = this.ctx.createBiquadFilter();
    this.dcBlocker.type = 'highpass';
    this.dcBlocker.frequency.value = 28;
    this.dcBlocker.Q.value = 0.707;

    this.toneFilter = this.ctx.createBiquadFilter();
    this.toneFilter.type = 'lowpass';
    this.toneFilter.frequency.value = 12500;
    this.toneFilter.Q.value = 0.5;

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -18;
    this.compressor.knee.value = 22;
    this.compressor.ratio.value = 5;
    this.compressor.attack.value = 0.002;
    this.compressor.release.value = 0.18;

    this.softClipper = this._createSoftClipper(this.ctx);
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0;

    this.dryGain.connect(this.dcBlocker);
    this.reverbNode.connect(this.wetGain);
    this.wetGain.connect(this.dcBlocker);
    this.dcBlocker.connect(this.toneFilter);
    this.toneFilter.connect(this.compressor);
    if (this.softClipper) {
      this.compressor.connect(this.softClipper);
      this.softClipper.connect(this.masterGain);
    } else {
      this.compressor.connect(this.masterGain);
    }
    this.masterGain.connect(this.ctx.destination);

    this.noiseBuffer = this._createSeamlessNoiseBuffer(this.ctx, 2.0);

    this._applyMasterParams(true);
    this._bindLifecycle();
    return this.ctx;
  }

  _createSoftClipper(ctx) {
    if (typeof ctx.createWaveShaper !== 'function') return null;
    const shaper = ctx.createWaveShaper();
    const samples = 1024;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      // Smooth tanh saturation: transparent below 0.6, softly rounds peaks before +/-0.97
      curve[i] = Math.tanh(x * 1.25) / Math.tanh(1.25) * 0.96;
    }
    shaper.curve = curve;
    shaper.oversample = 'none';
    return shaper;
  }

  _bindLifecycle() {
    if (this._lifecycleBound || typeof document === 'undefined') return;
    this._lifecycleBound = true;

    const tryResume = () => {
      if (this.ctx && this.ctx.state === 'suspended' && this.unlocked) {
        this.ctx.resume().catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        tryResume();
      }
    });
    window.addEventListener('pageshow', tryResume);
  }

  _createReverbIR(ctx, durationSec = 1.5, decay = 2.8) {
    const sampleRate = ctx.sampleRate;
    const length = Math.max(128, Math.floor(sampleRate * durationSec));
    const fadeInSamples = Math.min(Math.floor(sampleRate * 0.015), Math.floor(length * 0.1));
    const fadeOutSamples = Math.min(Math.floor(sampleRate * 0.08), Math.floor(length * 0.25));
    const impulse = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp1 = 0;
      let lp2 = 0;
      let energySum = 0;

      for (let i = 0; i < length; i++) {
        const n = i / length;
        const env = Math.pow(1 - n, decay);
        const white = Math.random() * 2 - 1;
        // Two-pole gentle low-pass for silky, non-harsh hall tail
        lp1 = lp1 * 0.72 + white * 0.28;
        lp2 = lp2 * 0.65 + lp1 * 0.35;

        let windowGain = 1.0;
        if (i < fadeInSamples) {
          windowGain = 0.5 * (1 - Math.cos((Math.PI * i) / fadeInSamples));
        } else if (i > length - fadeOutSamples) {
          const remain = length - 1 - i;
          windowGain = 0.5 * (1 - Math.cos((Math.PI * remain) / fadeOutSamples));
        }

        const sample = lp2 * env * windowGain;
        data[i] = sample;
        energySum += sample * sample;
      }

      // Normalize RMS energy safely so reverb wet level is predictable across sample rates
      const rms = Math.sqrt(energySum / length) || 1;
      const targetScale = 0.065 / Math.max(rms, 0.005);
      for (let i = 0; i < length; i++) {
        data[i] = clamp(data[i] * targetScale, -0.5, 0.5);
      }
    }
    return impulse;
  }

  /**
   * Generates a 2-second loopable noise buffer with crossfaded endpoints
   * so looping breath noise never clicks at the loop boundary.
   */
  _createSeamlessNoiseBuffer(ctx, durationSec = 2.0) {
    const sampleRate = ctx.sampleRate;
    const length = Math.max(256, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    let prev = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      prev = prev * 0.55 + white * 0.45;
      data[i] = prev;
    }

    // Smooth crossfade at loop seam (50ms)
    const xfade = Math.min(Math.floor(sampleRate * 0.05), Math.floor(length * 0.15));
    for (let i = 0; i < xfade; i++) {
      const t = i / xfade;
      const head = data[i];
      const tail = data[length - xfade + i];
      data[length - xfade + i] = tail * (1 - t) + head * t;
    }

    return buffer;
  }

  /**
   * Unlocks Web Audio on iOS Safari and Android Chrome during a direct user gesture.
   * Idempotent: once unlocked & running, returns immediately without touching audio nodes.
   */
  async unlock() {
    if (this.unlocked && this.ctx && this.ctx.state === 'running') {
      return true;
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch {
      // Ignore unsupported audioSession API
    }

    const ctx = this._ensureContext();
    if (!ctx) return false;

    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (!this.unlocked) {
        // Play 1 silent sample once to wake iOS Safari hardware audio path
        const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.onended = () => {
          try {
            source.disconnect();
          } catch {
            // Ignore
          }
        };
        source.start(0);
        this.unlocked = true;
      }
      return true;
    } catch {
      return false;
    }
  }

  setVolume(value) {
    this.volume = clamp(Number.isFinite(value) ? value : 0.78, 0, 1);
    this._applyMasterParams();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._applyMasterParams();
  }

  setReverb(mix) {
    this.reverbMix = clamp(Number.isFinite(mix) ? mix : 0.34, 0, 0.85);
    this._applyMasterParams();
  }

  setGentleAudio(enabled) {
    this.gentleAudio = Boolean(enabled);
    this._applyMasterParams();
  }

  _applyMasterParams(immediate = false) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const effectiveVol = this.muted
      ? 0
      : this.volume * (this.gentleAudio ? 0.56 : 0.84);

    const wet = this.reverbMix * 0.85;
    const dry = 1 - wet * 0.3;
    const cutoff = this.gentleAudio ? 4000 : 12500;
    const threshold = this.gentleAudio ? -24 : -18;

    if (immediate) {
      this.masterGain.gain.setValueAtTime(effectiveVol, now);
      this.dryGain.gain.setValueAtTime(dry, now);
      this.wetGain.gain.setValueAtTime(wet, now);
      this.toneFilter.frequency.setValueAtTime(cutoff, now);
      this.compressor.threshold.setValueAtTime(threshold, now);
    } else {
      // Smooth exponential approach prevents zipper noise when dragging sliders
      this.masterGain.gain.setTargetAtTime(effectiveVol, now, 0.03);
      this.dryGain.gain.setTargetAtTime(dry, now, 0.045);
      this.wetGain.gain.setTargetAtTime(wet, now, 0.045);
      this.toneFilter.frequency.setTargetAtTime(cutoff, now, 0.06);
      this.compressor.threshold.setTargetAtTime(threshold, now, 0.05);
    }
  }

  _createVoiceOutput(panX = 0.5) {
    const panVal = clamp((panX - 0.5) * 1.25, -0.62, 0.62);
    const nodes = [];

    // Dedicated stealGain starts at 1.0 and is ONLY automated during voice stealing.
    // Because its value is deterministically 1.0, fading it 1 -> 0 never clicks on any browser!
    const stealGain = this.ctx.createGain();
    stealGain.gain.value = 1.0;
    nodes.push(stealGain);

    const env = this.ctx.createGain();
    env.gain.value = 0; // Explicitly 0 BEFORE connecting so no 1-quantum 1.0 DC spike ever escapes
    nodes.push(env);

    let outputNode = stealGain;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = panVal;
      stealGain.connect(panner);
      panner.connect(this.dryGain);
      panner.connect(this.reverbNode);
      nodes.push(panner);
      outputNode = panner;
    } else {
      stealGain.connect(this.dryGain);
      stealGain.connect(this.reverbNode);
    }

    env.connect(stealGain);

    return { env, stealGain, outputNode, nodes };
  }

  /**
   * Schedules a guaranteed click-free envelope:
   * 0.0 -> linear attack -> peak -> exponential decay -> linear zero-tail to 0.0
   * Returns exact stopTime strictly AFTER gain reaches 0.0.
   */
  _scheduleZeroSafeEnvelope(envGain, startTime, attackSec, peakGain, decaySec) {
    const safeAttack = Math.max(MIN_ATTACK_SEC, attackSec);
    const safeDecay = Math.max(0.08, decaySec);
    const peakTime = startTime + safeAttack;
    const decayEnd = peakTime + safeDecay;
    const zeroTime = decayEnd + ZERO_TAIL_FADE_SEC;
    const floorVal = Math.max(0.0005, peakGain * 0.004);

    envGain.setValueAtTime(0, startTime);
    envGain.linearRampToValueAtTime(peakGain, peakTime);
    envGain.exponentialRampToValueAtTime(floorVal, decayEnd);
    envGain.linearRampToValueAtTime(0, zeroTime);

    return {
      peakTime,
      zeroTime,
      stopTime: zeroTime + 0.015,
    };
  }

  _pruneActiveVoices(now) {
    this._activeVoices = this._activeVoices.filter(
      (v) => !v.disposed && v.stopTime > now
    );
  }

  _getPolyphonyHeadroomScale() {
    const count = this._activeVoices.length;
    return 1 / Math.sqrt(1 + count * 0.2);
  }

  _registerVoice({ stealGain, stopTime, sources, allNodes }) {
    const now = this.ctx.currentTime;
    this._pruneActiveVoices(now);

    while (this._activeVoices.length >= this._maxVoices) {
      const oldest = this._activeVoices.shift();
      this._stealVoiceCleanly(oldest, now);
    }

    const voiceRecord = {
      stealGain,
      stopTime,
      sources,
      allNodes,
      stolen: false,
      disposed: false,
      dispose() {
        if (this.disposed) return;
        this.disposed = true;
        for (const node of this.allNodes) {
          try {
            node.disconnect();
          } catch {
            // Already disconnected
          }
        }
      },
    };

    // Disconnect nodes automatically once the primary source naturally finishes
    const primary = sources[0];
    if (primary) {
      primary.onended = () => {
        voiceRecord.dispose();
      };
    }

    this._activeVoices.push(voiceRecord);
    return voiceRecord;
  }

  _stealVoiceCleanly(voice, now) {
    if (!voice || voice.disposed || voice.stolen) return;
    voice.stolen = true;

    const fadeStart = now + 0.004;
    const fadeEnd = fadeStart + VOICE_STEAL_FADE_SEC;
    const stopAt = fadeEnd + 0.012;

    try {
      voice.stealGain.gain.cancelScheduledValues(now);
      voice.stealGain.gain.setValueAtTime(1.0, fadeStart);
      voice.stealGain.gain.linearRampToValueAtTime(0.0, fadeEnd);
    } catch {
      // Fallback if gain automation unavailable
    }

    for (const src of voice.sources) {
      try {
        src.stop(stopAt);
      } catch {
        // Source may already be stopped
      }
    }
    voice.stopTime = stopAt;
  }

  /**
   * Plays a quantized in-scale musical note for the given instrument & canvas position.
   */
  playNote({
    voiceId = 'marimba',
    normalizedY = 0.5,
    panX = 0.5,
    velocity = 0.65,
    durationSec = 0.5,
    speedNorm = 0.3,
    startDelaySec = 0,
  } = {}) {
    const inst = INSTRUMENT_MAP[voiceId] || INSTRUMENT_MAP.marimba;
    const note = this.scaleEngine.quantizeNormalized(normalizedY, inst.octaveShift);
    this._triggerVoice({
      voiceId: inst.id,
      freq: note.freq,
      panX,
      velocity,
      durationSec,
      speedNorm,
      startDelaySec,
    });
    return note;
  }

  /**
   * Plays an exact MIDI note (used for interactive scale preview keys & preset previews).
   */
  playMidiPreview(voiceId = 'marimba', midi = 60, panX = 0.5) {
    const inst = INSTRUMENT_MAP[voiceId] || INSTRUMENT_MAP.marimba;
    this._triggerVoice({
      voiceId: inst.id,
      freq: midiToFreq(midi),
      panX,
      velocity: 0.68,
      durationSec: 0.62,
      speedNorm: 0.35,
      startDelaySec: 0,
    });
  }

  /**
   * Plays delicate in-scale secondary chimes/harmonies tied to blooming visual objects.
   * Rate-limited and polyphony-aware so bursts stay musical and never trigger voice-stealing pops.
   */
  playObjectAccent({
    voiceId = 'marimba',
    baseMidi = 60,
    panX = 0.5,
    objectType = 'flowers',
    velocity = 0.5,
  } = {}) {
    if (!this.ctx || this.muted) return;

    const now = this.ctx.currentTime;
    this._pruneActiveVoices(now);
    if (
      now - this._lastAccentTime < ACCENT_COOLDOWN_SEC ||
      this._activeVoices.length >= this._maxVoices - 3
    ) {
      return;
    }
    this._lastAccentTime = now;

    const baseVel = clamp(velocity * 0.36, 0.1, 0.32);

    if (objectType === 'fireworks') {
      const degrees = [2, 4, 7];
      degrees.forEach((deg, idx) => {
        const stepped = this.scaleEngine.stepScaleDegree(baseMidi, deg);
        this._triggerVoice({
          voiceId: 'celesta',
          freq: stepped.freq,
          panX: clamp(panX + (idx - 1) * 0.14, 0.05, 0.95),
          velocity: baseVel * (1 - idx * 0.16),
          durationSec: 0.45,
          speedNorm: 0.65,
          startDelaySec: 0.055 * (idx + 1),
        });
      });
      return;
    }

    if (objectType === 'flowers') {
      const harmony = this.scaleEngine.stepScaleDegree(baseMidi, 2);
      this._triggerVoice({
        voiceId,
        freq: harmony.freq,
        panX: clamp(panX + 0.08, 0.05, 0.95),
        velocity: baseVel * 0.72,
        durationSec: 0.56,
        speedNorm: 0.25,
        startDelaySec: 0.045,
      });
      return;
    }

    if (objectType === 'stars') {
      const twinkle = this.scaleEngine.stepScaleDegree(baseMidi, 5);
      this._triggerVoice({
        voiceId: 'celesta',
        freq: twinkle.freq,
        panX,
        velocity: baseVel * 0.7,
        durationSec: 0.52,
        speedNorm: 0.45,
        startDelaySec: 0.035,
      });
      return;
    }

    if (objectType === 'butterflies') {
      const n1 = this.scaleEngine.stepScaleDegree(baseMidi, 1);
      const n2 = this.scaleEngine.stepScaleDegree(baseMidi, 3);
      this._triggerVoice({
        voiceId: 'harp',
        freq: n1.freq,
        panX: clamp(panX - 0.07, 0.05, 0.95),
        velocity: baseVel * 0.62,
        durationSec: 0.32,
        speedNorm: 0.5,
        startDelaySec: 0.04,
      });
      this._triggerVoice({
        voiceId: 'harp',
        freq: n2.freq,
        panX: clamp(panX + 0.07, 0.05, 0.95),
        velocity: baseVel * 0.52,
        durationSec: 0.36,
        speedNorm: 0.5,
        startDelaySec: 0.105,
      });
      return;
    }

    if (objectType === 'leaves') {
      const drift = this.scaleEngine.stepScaleDegree(baseMidi, 1);
      this._triggerVoice({
        voiceId: 'flute',
        freq: drift.freq,
        panX,
        velocity: baseVel * 0.52,
        durationSec: 0.4,
        speedNorm: 0.2,
        startDelaySec: 0.055,
      });
    }
  }

  _triggerVoice({
    voiceId,
    freq,
    panX,
    velocity,
    durationSec,
    speedNorm,
    startDelaySec,
  }) {
    const ctx = this._ensureContext();
    if (!ctx || this.muted) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    this._pruneActiveVoices(ctx.currentTime);

    // Fixed lookahead ensures every initial setValueAtTime(0, start) lands before audio rendering
    const start = ctx.currentTime + AUDIO_LOOKAHEAD_SEC + Math.max(0, startDelaySec);
    const headroom = this._getPolyphonyHeadroomScale();
    const vel = clamp(velocity, 0.1, 0.92) * headroom;
    const dur = clamp(durationSec, 0.18, 1.65);
    const brightness = clamp(0.45 + speedNorm * 0.55, 0.35, 1.3);

    const { env, stealGain, nodes: voiceNodes } = this._createVoiceOutput(panX);
    const sources = [];
    const extraNodes = [...voiceNodes];

    switch (voiceId) {
      case 'harp': {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const overtoneGain = ctx.createGain();
        overtoneGain.gain.value = 0;

        osc1.type = 'triangle';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(freq, start);
        osc2.frequency.setValueAtTime(freq * 2, start);

        const release = dur * 1.35;
        const { stopTime } = this._scheduleZeroSafeEnvelope(
          env.gain,
          start,
          0.014,
          vel * 0.38,
          release
        );

        overtoneGain.gain.setValueAtTime(0, start);
        overtoneGain.gain.linearRampToValueAtTime(0.2 * brightness, start + 0.012);
        overtoneGain.gain.exponentialRampToValueAtTime(0.0005, start + dur * 0.55);
        overtoneGain.gain.linearRampToValueAtTime(0, start + dur * 0.58);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(8200, freq * 5.5 * brightness), start);
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(420, freq * 1.7),
          start + release
        );

        osc1.connect(filter);
        osc2.connect(overtoneGain);
        overtoneGain.connect(filter);
        filter.connect(env);

        osc1.start(start);
        osc2.start(start);
        osc1.stop(stopTime);
        osc2.stop(stopTime);

        sources.push(osc1, osc2);
        extraNodes.push(osc1, osc2, filter, overtoneGain);
        this._registerVoice({ stealGain, stopTime, sources, allNodes: extraNodes });
        break;
      }

      case 'bell': {
        // Consonance-safe glass bell (harmonic FM partials 2x & 3x)
        const carrier = ctx.createOscillator();
        const mod = ctx.createOscillator();
        const modGain = ctx.createGain();
        const shimmer = ctx.createOscillator();
        const shimmerGain = ctx.createGain();
        modGain.gain.value = 0;
        shimmerGain.gain.value = 0;

        carrier.type = 'sine';
        mod.type = 'sine';
        shimmer.type = 'sine';

        carrier.frequency.setValueAtTime(freq, start);
        mod.frequency.setValueAtTime(freq * 2, start);
        shimmer.frequency.setValueAtTime(freq * 3, start);

        const release = dur * 1.65;
        const { stopTime } = this._scheduleZeroSafeEnvelope(
          env.gain,
          start,
          0.014,
          vel * 0.32,
          release
        );

        modGain.gain.setValueAtTime(0, start);
        modGain.gain.linearRampToValueAtTime(freq * 0.36 * brightness, start + 0.014);
        modGain.gain.exponentialRampToValueAtTime(1, start + dur * 0.72);
        modGain.gain.linearRampToValueAtTime(0, start + dur * 0.78);

        shimmerGain.gain.setValueAtTime(0, start);
        shimmerGain.gain.linearRampToValueAtTime(0.14 * vel, start + 0.016);
        shimmerGain.gain.exponentialRampToValueAtTime(0.0005, start + dur * 0.85);
        shimmerGain.gain.linearRampToValueAtTime(0, start + dur * 0.9);

        mod.connect(modGain);
        modGain.connect(carrier.frequency);
        carrier.connect(env);
        shimmer.connect(shimmerGain);
        shimmerGain.connect(env);

        carrier.start(start);
        mod.start(start);
        shimmer.start(start);
        carrier.stop(stopTime);
        mod.stop(stopTime);
        shimmer.stop(stopTime);

        sources.push(carrier, mod, shimmer);
        extraNodes.push(carrier, mod, modGain, shimmer, shimmerGain);
        this._registerVoice({ stealGain, stopTime, sources, allNodes: extraNodes });
        break;
      }

      case 'flute': {
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        lfoGain.gain.value = 0;

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(4.6, start);
        lfoGain.gain.setValueAtTime(0, start);
        lfoGain.gain.linearRampToValueAtTime(freq * 0.0055, start + 0.14);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(4800, freq * 3.2 * brightness), start);

        // Seamless gentle breath layer
        const breath = ctx.createBufferSource();
        breath.buffer = this.noiseBuffer;
        breath.loop = true;
        const breathFilter = ctx.createBiquadFilter();
        breathFilter.type = 'bandpass';
        breathFilter.frequency.setValueAtTime(Math.min(4400, freq * 2.1), start);
        breathFilter.Q.value = 3.2;
        const breathGain = ctx.createGain();
        breathGain.gain.value = 0;

        const attack = Math.max(0.055, Math.min(0.085, dur * 0.24));
        const release = dur * 1.1;
        const { zeroTime, stopTime } = this._scheduleZeroSafeEnvelope(
          env.gain,
          start,
          attack,
          vel * 0.31,
          release
        );

        breathGain.gain.setValueAtTime(0, start);
        breathGain.gain.linearRampToValueAtTime(0.035 * vel, start + attack);
        breathGain.gain.linearRampToValueAtTime(0, zeroTime);

        osc.connect(filter);
        filter.connect(env);
        breath.connect(breathFilter);
        breathFilter.connect(breathGain);
        breathGain.connect(env);

        osc.start(start);
        lfo.start(start);
        breath.start(start);
        osc.stop(stopTime);
        lfo.stop(stopTime);
        breath.stop(stopTime);

        sources.push(osc, lfo, breath);
        extraNodes.push(osc, lfo, lfoGain, filter, breath, breathFilter, breathGain);
        this._registerVoice({ stealGain, stopTime, sources, allNodes: extraNodes });
        break;
      }

      case 'keys': {
        // Warm electric piano
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const osc2Gain = ctx.createGain();
        const tine = ctx.createOscillator();
        const tineGain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        tineGain.gain.value = 0;

        osc1.type = 'sine';
        osc2.type = 'triangle';
        tine.type = 'sine';
        osc1.frequency.setValueAtTime(freq, start);
        osc2.frequency.setValueAtTime(freq * 1.0018, start);
        tine.frequency.setValueAtTime(freq * 3, start);

        osc2Gain.gain.setValueAtTime(0.22, start);

        tineGain.gain.setValueAtTime(0, start);
        tineGain.gain.linearRampToValueAtTime(0.15 * vel * brightness, start + 0.012);
        tineGain.gain.exponentialRampToValueAtTime(0.0005, start + 0.14);
        tineGain.gain.linearRampToValueAtTime(0, start + 0.165);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(6800, freq * 4.8 * brightness), start);

        const release = dur * 1.4;
        const { stopTime } = this._scheduleZeroSafeEnvelope(
          env.gain,
          start,
          0.015,
          vel * 0.34,
          release
        );

        osc1.connect(filter);
        osc2.connect(osc2Gain);
        osc2Gain.connect(filter);
        tine.connect(tineGain);
        tineGain.connect(filter);
        filter.connect(env);

        osc1.start(start);
        osc2.start(start);
        tine.start(start);
        osc1.stop(stopTime);
        osc2.stop(stopTime);
        tine.stop(stopTime);

        sources.push(osc1, osc2, tine);
        extraNodes.push(osc1, osc2, osc2Gain, tine, tineGain, filter);
        this._registerVoice({ stealGain, stopTime, sources, allNodes: extraNodes });
        break;
      }

      case 'strings': {
        const detunes = [-7, 0, 7];
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.max(460, freq * 2.0), start);
        filter.frequency.linearRampToValueAtTime(
          Math.min(4800, freq * 4.0 * brightness),
          start + Math.min(0.2, dur * 0.42)
        );
        filter.Q.value = 0.85;
        filter.connect(env);
        extraNodes.push(filter);

        const attack = Math.max(0.085, Math.min(0.14, dur * 0.34));
        const release = dur * 1.35;
        const { stopTime } = this._scheduleZeroSafeEnvelope(
          env.gain,
          start,
          attack,
          vel * 0.27,
          release
        );

        detunes.forEach((cents) => {
          const o = ctx.createOscillator();
          o.type = cents === 0 ? 'triangle' : 'sawtooth';
          o.frequency.setValueAtTime(freq, start);
          o.detune.setValueAtTime(cents, start);
          const g = ctx.createGain();
          g.gain.setValueAtTime(cents === 0 ? 0.44 : 0.2, start);
          o.connect(g);
          g.connect(filter);
          o.start(start);
          o.stop(stopTime);
          sources.push(o);
          extraNodes.push(o, g);
        });

        this._registerVoice({ stealGain, stopTime, sources, allNodes: extraNodes });
        break;
      }

      case 'celesta': {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const osc2Gain = ctx.createGain();
        osc2Gain.gain.value = 0;

        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(freq, start);
        osc2.frequency.setValueAtTime(freq * 2, start);

        const release = dur * 1.32;
        const { stopTime } = this._scheduleZeroSafeEnvelope(
          env.gain,
          start,
          0.012,
          vel * 0.29,
          release
        );

        osc2Gain.gain.setValueAtTime(0, start);
        osc2Gain.gain.linearRampToValueAtTime(0.24 * brightness, start + 0.012);
        osc2Gain.gain.exponentialRampToValueAtTime(0.0005, start + dur * 0.58);
        osc2Gain.gain.linearRampToValueAtTime(0, start + dur * 0.62);

        osc1.connect(env);
        osc2.connect(osc2Gain);
        osc2Gain.connect(env);

        osc1.start(start);
        osc2.start(start);
        osc1.stop(stopTime);
        osc2.stop(stopTime);

        sources.push(osc1, osc2);
        extraNodes.push(osc1, osc2, osc2Gain);
        this._registerVoice({ stealGain, stopTime, sources, allNodes: extraNodes });
        break;
      }

      case 'cello': {
        const saw = ctx.createOscillator();
        const sub = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const subGain = ctx.createGain();

        saw.type = 'sawtooth';
        sub.type = 'triangle';
        saw.frequency.setValueAtTime(freq, start);
        sub.frequency.setValueAtTime(freq, start);
        subGain.gain.setValueAtTime(0.45, start);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(2400, freq * 4.2 * brightness), start);
        filter.Q.value = 1.25;

        const attack = Math.max(0.055, Math.min(0.085, dur * 0.24));
        const release = dur * 1.3;
        const { stopTime } = this._scheduleZeroSafeEnvelope(
          env.gain,
          start,
          attack,
          vel * 0.34,
          release
        );

        saw.connect(filter);
        sub.connect(subGain);
        subGain.connect(filter);
        filter.connect(env);

        saw.start(start);
        sub.start(start);
        saw.stop(stopTime);
        sub.stop(stopTime);

        sources.push(saw, sub);
        extraNodes.push(saw, sub, subGain, filter);
        this._registerVoice({ stealGain, stopTime, sources, allNodes: extraNodes });
        break;
      }

      case 'marimba':
      default: {
        // Warm wooden marimba: fundamental sine + soft 4x wooden overtone + smooth warm mallet body
        // (No harsh white-noise click transient — purely smooth pitched wooden resonance)
        const fund = ctx.createOscillator();
        const harm = ctx.createOscillator();
        const body = ctx.createOscillator();
        const harmGain = ctx.createGain();
        const bodyGain = ctx.createGain();
        harmGain.gain.value = 0;
        bodyGain.gain.value = 0;

        fund.type = 'sine';
        harm.type = 'sine';
        body.type = 'triangle';
        fund.frequency.setValueAtTime(freq, start);
        harm.frequency.setValueAtTime(freq * 4, start);
        body.frequency.setValueAtTime(freq * 2, start);

        const release = dur * 1.05;
        const { stopTime } = this._scheduleZeroSafeEnvelope(
          env.gain,
          start,
          0.013,
          vel * 0.42,
          release
        );

        harmGain.gain.setValueAtTime(0, start);
        harmGain.gain.linearRampToValueAtTime(0.22 * brightness, start + 0.01);
        harmGain.gain.exponentialRampToValueAtTime(0.0005, start + 0.095);
        harmGain.gain.linearRampToValueAtTime(0, start + 0.115);

        bodyGain.gain.setValueAtTime(0, start);
        bodyGain.gain.linearRampToValueAtTime(0.11 * brightness, start + 0.012);
        bodyGain.gain.exponentialRampToValueAtTime(0.0005, start + 0.16);
        bodyGain.gain.linearRampToValueAtTime(0, start + 0.185);

        fund.connect(env);
        harm.connect(harmGain);
        harmGain.connect(env);
        body.connect(bodyGain);
        bodyGain.connect(env);

        fund.start(start);
        harm.start(start);
        body.start(start);
        fund.stop(stopTime);
        harm.stop(stopTime);
        body.stop(stopTime);

        sources.push(fund, harm, body);
        extraNodes.push(fund, harm, body, harmGain, bodyGain);
        this._registerVoice({ stealGain, stopTime, sources, allNodes: extraNodes });
        break;
      }
    }
  }
}
