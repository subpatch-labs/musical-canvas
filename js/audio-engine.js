/**
 * Web Audio API synthesizer engine for Musical Canvas.
 * - Zero external audio assets (100% procedural Web Audio synthesis)
 * - 8 distinct expressive color-mapped instruments
 * - Scale-locked notes and in-scale object accents via ScaleEngine
 * - Mobile iOS/Android gesture unlock, audioSession playback hint, & background resume
 * - Polyphony voice stealing, procedural stereo reverb, and sensory-safe peak limiter
 */

import { INSTRUMENT_MAP } from './config.js';
import { clamp, midiToFreq } from './scale-engine.js';

export class AudioEngine {
  constructor(scaleEngine) {
    this.scaleEngine = scaleEngine;
    this.ctx = null;
    this.unlocked = false;

    this.masterGain = null;
    this.dryGain = null;
    this.wetGain = null;
    this.reverbNode = null;
    this.toneFilter = null;
    this.compressor = null;
    this.noiseBuffer = null;

    this.volume = 0.78;
    this.muted = false;
    this.reverbMix = 0.34;
    this.gentleAudio = false;

    this._activeVoices = [];
    this._maxVoices =
      typeof window !== 'undefined' && window.innerWidth < 768 ? 16 : 24;
    this._lifecycleBound = false;
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    this.ctx = new AudioCtx({ latencyHint: 'interactive' });

    // Master bus: Input -> (Dry + Reverb Wet) -> Tone Lowpass -> Compressor -> MasterGain -> Destination
    this.dryGain = this.ctx.createGain();
    this.wetGain = this.ctx.createGain();
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this._createReverbIR(this.ctx, 2.2, 2.6);

    this.toneFilter = this.ctx.createBiquadFilter();
    this.toneFilter.type = 'lowpass';
    this.toneFilter.frequency.value = 13500;
    this.toneFilter.Q.value = 0.5;

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.16;

    this.masterGain = this.ctx.createGain();

    this.dryGain.connect(this.toneFilter);
    this.reverbNode.connect(this.wetGain);
    this.wetGain.connect(this.toneFilter);
    this.toneFilter.connect(this.compressor);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.noiseBuffer = this._createNoiseBuffer(this.ctx, 0.5);

    this._applyMasterParams(true);
    this._bindLifecycle();
    return this.ctx;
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

  _createReverbIR(ctx, durationSec = 2.2, decay = 2.6) {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const impulse = ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let prev = 0;
      for (let i = 0; i < length; i++) {
        const n = i / length;
        const env = Math.pow(1 - n, decay);
        // Gentle low-passed noise for warm natural hall reverb
        const white = Math.random() * 2 - 1;
        prev = prev * 0.65 + white * 0.35;
        data[i] = prev * env * 0.55;
      }
    }
    return impulse;
  }

  _createNoiseBuffer(ctx, durationSec = 0.5) {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * Unlocks Web Audio on iOS Safari and Android Chrome during a direct user gesture.
   */
  async unlock() {
    // Request playback audio session on iOS 17+ Safari so music plays smoothly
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
      // Play 1-sample silent buffer to wake iOS audio hardware immediately
      const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      this.unlocked = true;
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
      : this.volume * (this.gentleAudio ? 0.62 : 0.92);

    const wet = this.reverbMix;
    const dry = 1 - wet * 0.35;
    const cutoff = this.gentleAudio ? 4200 : 13500;
    const threshold = this.gentleAudio ? -22 : -14;

    if (immediate) {
      this.masterGain.gain.setValueAtTime(effectiveVol, now);
      this.dryGain.gain.setValueAtTime(dry, now);
      this.wetGain.gain.setValueAtTime(wet, now);
      this.toneFilter.frequency.setValueAtTime(cutoff, now);
      this.compressor.threshold.setValueAtTime(threshold, now);
    } else {
      this.masterGain.gain.setTargetAtTime(effectiveVol, now, 0.025);
      this.dryGain.gain.setTargetAtTime(dry, now, 0.04);
      this.wetGain.gain.setTargetAtTime(wet, now, 0.04);
      this.toneFilter.frequency.setTargetAtTime(cutoff, now, 0.06);
      this.compressor.threshold.setTargetAtTime(threshold, now, 0.05);
    }
  }

  _createPanOutput(panX = 0.5) {
    const panVal = clamp((panX - 0.5) * 1.3, -0.65, 0.65);
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(panVal, this.ctx.currentTime);
      panner.connect(this.dryGain);
      panner.connect(this.reverbNode);
      return panner;
    }
    const mono = this.ctx.createGain();
    mono.connect(this.dryGain);
    mono.connect(this.reverbNode);
    return mono;
  }

  _registerVoice(gainNode, stopTime, cleanupFn) {
    const now = this.ctx.currentTime;
    this._activeVoices = this._activeVoices.filter((v) => v.stopTime > now);

    while (this._activeVoices.length >= this._maxVoices) {
      const oldest = this._activeVoices.shift();
      try {
        oldest.gainNode.gain.cancelScheduledValues(now);
        oldest.gainNode.gain.setValueAtTime(
          Math.max(0.0001, oldest.gainNode.gain.value),
          now
        );
        oldest.gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
        oldest.cleanup(now + 0.022);
      } catch {
        // Ignore already-stopped nodes
      }
    }

    this._activeVoices.push({
      gainNode,
      stopTime,
      cleanup: cleanupFn,
    });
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
   * Every pitch is derived via ScaleEngine.stepScaleDegree so nothing ever leaves the active scale.
   */
  playObjectAccent({
    voiceId = 'marimba',
    baseMidi = 60,
    panX = 0.5,
    objectType = 'flowers',
    velocity = 0.5,
  } = {}) {
    if (!this.ctx || this.muted) return;
    const baseVel = clamp(velocity * 0.42, 0.12, 0.38);

    if (objectType === 'fireworks') {
      const degrees = [2, 4, 7];
      degrees.forEach((deg, idx) => {
        const stepped = this.scaleEngine.stepScaleDegree(baseMidi, deg);
        this._triggerVoice({
          voiceId: 'celesta',
          freq: stepped.freq,
          panX: clamp(panX + (idx - 1) * 0.14, 0.05, 0.95),
          velocity: baseVel * (1 - idx * 0.16),
          durationSec: 0.52,
          speedNorm: 0.7,
          startDelaySec: 0.045 * (idx + 1),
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
        velocity: baseVel * 0.75,
        durationSec: 0.62,
        speedNorm: 0.25,
        startDelaySec: 0.04,
      });
      return;
    }

    if (objectType === 'stars') {
      const twinkle = this.scaleEngine.stepScaleDegree(baseMidi, 5);
      this._triggerVoice({
        voiceId: 'celesta',
        freq: twinkle.freq,
        panX,
        velocity: baseVel * 0.72,
        durationSec: 0.58,
        speedNorm: 0.45,
        startDelaySec: 0.03,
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
        velocity: baseVel * 0.65,
        durationSec: 0.34,
        speedNorm: 0.5,
        startDelaySec: 0.035,
      });
      this._triggerVoice({
        voiceId: 'harp',
        freq: n2.freq,
        panX: clamp(panX + 0.07, 0.05, 0.95),
        velocity: baseVel * 0.55,
        durationSec: 0.4,
        speedNorm: 0.5,
        startDelaySec: 0.095,
      });
      return;
    }

    if (objectType === 'leaves') {
      const drift = this.scaleEngine.stepScaleDegree(baseMidi, 1);
      this._triggerVoice({
        voiceId: 'flute',
        freq: drift.freq,
        panX,
        velocity: baseVel * 0.55,
        durationSec: 0.42,
        speedNorm: 0.2,
        startDelaySec: 0.05,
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

    const now = ctx.currentTime + Math.max(0, startDelaySec);
    const vel = clamp(velocity, 0.1, 0.95);
    const dur = clamp(durationSec, 0.16, 1.8);
    const brightness = clamp(0.45 + speedNorm * 0.55, 0.35, 1.35);

    const out = this._createPanOutput(panX);
    const env = ctx.createGain();
    env.connect(out);

    const stoppable = [];

    switch (voiceId) {
      case 'harp': {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        osc1.type = 'triangle';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(freq, now);
        osc2.frequency.setValueAtTime(freq * 2, now);

        const overtoneGain = ctx.createGain();
        overtoneGain.gain.setValueAtTime(0.22 * brightness, now);
        overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.55);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(9500, freq * 6 * brightness), now);
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(420, freq * 1.8),
          now + dur * 1.3
        );

        osc1.connect(filter);
        osc2.connect(overtoneGain);
        overtoneGain.connect(filter);
        filter.connect(env);

        const release = dur * 1.45;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(vel * 0.44, now + 0.008);
        env.gain.exponentialRampToValueAtTime(0.0001, now + release);

        osc1.start(now);
        osc2.start(now);
        const stopAt = now + release + 0.04;
        osc1.stop(stopAt);
        osc2.stop(stopAt);
        stoppable.push(osc1, osc2);
        this._registerVoice(env, stopAt, (t) => {
          stoppable.forEach((n) => n.stop(t));
        });
        break;
      }

      case 'bell': {
        // Consonance-safe glass bell (harmonic FM partials 2x & 3x)
        const carrier = ctx.createOscillator();
        const mod = ctx.createOscillator();
        const modGain = ctx.createGain();
        const shimmer = ctx.createOscillator();
        const shimmerGain = ctx.createGain();

        carrier.type = 'sine';
        mod.type = 'sine';
        shimmer.type = 'sine';

        carrier.frequency.setValueAtTime(freq, now);
        mod.frequency.setValueAtTime(freq * 2, now);
        shimmer.frequency.setValueAtTime(freq * 3, now);

        modGain.gain.setValueAtTime(freq * 0.42 * brightness, now);
        modGain.gain.exponentialRampToValueAtTime(1, now + dur * 0.75);

        shimmerGain.gain.setValueAtTime(0.16 * vel, now);
        shimmerGain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.9);

        mod.connect(modGain);
        modGain.connect(carrier.frequency);
        carrier.connect(env);
        shimmer.connect(shimmerGain);
        shimmerGain.connect(env);

        const release = dur * 1.85;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(vel * 0.36, now + 0.006);
        env.gain.exponentialRampToValueAtTime(0.0001, now + release);

        carrier.start(now);
        mod.start(now);
        shimmer.start(now);
        const stopAt = now + release + 0.04;
        carrier.stop(stopAt);
        mod.stop(stopAt);
        shimmer.stop(stopAt);
        stoppable.push(carrier, mod, shimmer);
        this._registerVoice(env, stopAt, (t) => {
          stoppable.forEach((n) => n.stop(t));
        });
        break;
      }

      case 'flute': {
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);

        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(4.8, now);
        lfoGain.gain.setValueAtTime(freq * 0.006, now);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(5200, freq * 3.4 * brightness), now);

        // Gentle breath layer
        const breath = ctx.createBufferSource();
        breath.buffer = this.noiseBuffer;
        breath.loop = true;
        const breathFilter = ctx.createBiquadFilter();
        breathFilter.type = 'bandpass';
        breathFilter.frequency.setValueAtTime(Math.min(4800, freq * 2.2), now);
        breathFilter.Q.value = 3.5;
        const breathGain = ctx.createGain();
        breathGain.gain.setValueAtTime(0.045 * vel, now);

        osc.connect(filter);
        filter.connect(env);
        breath.connect(breathFilter);
        breathFilter.connect(breathGain);
        breathGain.connect(env);

        const attack = Math.min(0.075, dur * 0.22);
        const release = dur * 1.15;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(vel * 0.34, now + attack);
        env.gain.exponentialRampToValueAtTime(0.0001, now + attack + release);

        osc.start(now);
        lfo.start(now);
        breath.start(now);
        const stopAt = now + attack + release + 0.04;
        osc.stop(stopAt);
        lfo.stop(stopAt);
        breath.stop(stopAt);
        stoppable.push(osc, lfo, breath);
        this._registerVoice(env, stopAt, (t) => {
          stoppable.forEach((n) => n.stop(t));
        });
        break;
      }

      case 'keys': {
        // Warm electric piano
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const tine = ctx.createOscillator();
        const tineGain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc1.type = 'sine';
        osc2.type = 'triangle';
        tine.type = 'sine';
        osc1.frequency.setValueAtTime(freq, now);
        osc2.frequency.setValueAtTime(freq * 1.0018, now);
        tine.frequency.setValueAtTime(freq * 3, now);

        const osc2Gain = ctx.createGain();
        osc2Gain.gain.setValueAtTime(0.24, now);

        tineGain.gain.setValueAtTime(0.18 * vel * brightness, now);
        tineGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(7200, freq * 5.2 * brightness), now);

        osc1.connect(filter);
        osc2.connect(osc2Gain);
        osc2Gain.connect(filter);
        tine.connect(tineGain);
        tineGain.connect(filter);
        filter.connect(env);

        const release = dur * 1.5;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(vel * 0.38, now + 0.01);
        env.gain.exponentialRampToValueAtTime(0.0001, now + release);

        osc1.start(now);
        osc2.start(now);
        tine.start(now);
        const stopAt = now + release + 0.04;
        osc1.stop(stopAt);
        osc2.stop(stopAt);
        tine.stop(stopAt);
        stoppable.push(osc1, osc2, tine);
        this._registerVoice(env, stopAt, (t) => {
          stoppable.forEach((n) => n.stop(t));
        });
        break;
      }

      case 'strings': {
        const detunes = [-7, 0, 7];
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.max(480, freq * 2.1), now);
        filter.frequency.linearRampToValueAtTime(
          Math.min(5400, freq * 4.4 * brightness),
          now + Math.min(0.18, dur * 0.4)
        );
        filter.Q.value = 0.9;
        filter.connect(env);

        const oscs = detunes.map((cents) => {
          const o = ctx.createOscillator();
          o.type = cents === 0 ? 'triangle' : 'sawtooth';
          o.frequency.setValueAtTime(freq, now);
          o.detune.setValueAtTime(cents, now);
          const g = ctx.createGain();
          g.gain.setValueAtTime(cents === 0 ? 0.45 : 0.22, now);
          o.connect(g);
          g.connect(filter);
          return o;
        });

        const attack = Math.min(0.13, dur * 0.32);
        const release = dur * 1.45;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(vel * 0.3, now + attack);
        env.gain.exponentialRampToValueAtTime(0.0001, now + attack + release);

        const stopAt = now + attack + release + 0.04;
        oscs.forEach((o) => {
          o.start(now);
          o.stop(stopAt);
          stoppable.push(o);
        });
        this._registerVoice(env, stopAt, (t) => {
          stoppable.forEach((n) => n.stop(t));
        });
        break;
      }

      case 'celesta': {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const osc2Gain = ctx.createGain();

        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(freq, now);
        osc2.frequency.setValueAtTime(freq * 2, now);

        osc2Gain.gain.setValueAtTime(0.28 * brightness, now);
        osc2Gain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.6);

        osc1.connect(env);
        osc2.connect(osc2Gain);
        osc2Gain.connect(env);

        const release = dur * 1.4;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(vel * 0.32, now + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, now + release);

        osc1.start(now);
        osc2.start(now);
        const stopAt = now + release + 0.04;
        osc1.stop(stopAt);
        osc2.stop(stopAt);
        stoppable.push(osc1, osc2);
        this._registerVoice(env, stopAt, (t) => {
          stoppable.forEach((n) => n.stop(t));
        });
        break;
      }

      case 'cello': {
        const saw = ctx.createOscillator();
        const sub = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const subGain = ctx.createGain();

        saw.type = 'sawtooth';
        sub.type = 'triangle';
        saw.frequency.setValueAtTime(freq, now);
        sub.frequency.setValueAtTime(freq, now);

        subGain.gain.setValueAtTime(0.45, now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(2600, freq * 4.5 * brightness), now);
        filter.Q.value = 1.4;

        saw.connect(filter);
        sub.connect(subGain);
        subGain.connect(filter);
        filter.connect(env);

        const attack = Math.min(0.07, dur * 0.2);
        const release = dur * 1.35;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(vel * 0.38, now + attack);
        env.gain.exponentialRampToValueAtTime(0.0001, now + attack + release);

        saw.start(now);
        sub.start(now);
        const stopAt = now + attack + release + 0.04;
        saw.stop(stopAt);
        sub.stop(stopAt);
        stoppable.push(saw, sub);
        this._registerVoice(env, stopAt, (t) => {
          stoppable.forEach((n) => n.stop(t));
        });
        break;
      }

      case 'marimba':
      default: {
        // Warm wooden marimba: fundamental sine + fast 4x harmonic + short woody click
        const fund = ctx.createOscillator();
        const harm = ctx.createOscillator();
        const harmGain = ctx.createGain();

        fund.type = 'sine';
        harm.type = 'sine';
        fund.frequency.setValueAtTime(freq, now);
        harm.frequency.setValueAtTime(freq * 4, now);

        harmGain.gain.setValueAtTime(0.24 * brightness, now);
        harmGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

        // Short mallet strike transient
        const strike = ctx.createBufferSource();
        strike.buffer = this.noiseBuffer;
        const strikeFilter = ctx.createBiquadFilter();
        strikeFilter.type = 'bandpass';
        strikeFilter.frequency.setValueAtTime(Math.min(4000, freq * 3), now);
        strikeFilter.Q.value = 2.0;
        const strikeGain = ctx.createGain();
        strikeGain.gain.setValueAtTime(0.14 * vel, now);
        strikeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);

        fund.connect(env);
        harm.connect(harmGain);
        harmGain.connect(env);
        strike.connect(strikeFilter);
        strikeFilter.connect(strikeGain);
        strikeGain.connect(env);

        const release = dur * 1.05;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(vel * 0.48, now + 0.005);
        env.gain.exponentialRampToValueAtTime(0.0001, now + release);

        fund.start(now);
        harm.start(now);
        strike.start(now);
        const stopAt = now + release + 0.04;
        fund.stop(stopAt);
        harm.stop(stopAt);
        strike.stop(now + 0.04);
        stoppable.push(fund, harm, strike);
        this._registerVoice(env, stopAt, (t) => {
          stoppable.forEach((n) => {
            try {
              n.stop(t);
            } catch {
              // Strike may already be stopped
            }
          });
        });
        break;
      }
    }
  }
}
