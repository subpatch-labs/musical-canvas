import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUDIO_LOOKAHEAD_SEC,
  AudioEngine,
  MIN_ATTACK_SEC,
  VOICE_STEAL_FADE_SEC,
} from '../js/audio-engine.js';
import { INSTRUMENTS } from '../js/config.js';
import { ScaleEngine } from '../js/scale-engine.js';

class MockAudioParam {
  constructor(initial = 0) {
    this.value = initial;
    this.events = [];
  }

  setValueAtTime(value, time) {
    this.events.push({ type: 'set', value, time });
    return this;
  }

  linearRampToValueAtTime(value, time) {
    this.events.push({ type: 'linear', value, time });
    return this;
  }

  exponentialRampToValueAtTime(value, time) {
    assert.ok(value > 0, `exponentialRampToValueAtTime requires > 0, got ${value}`);
    this.events.push({ type: 'exp', value, time });
    return this;
  }

  setTargetAtTime(value, time, tc) {
    this.events.push({ type: 'target', value, time, tc });
    return this;
  }

  cancelScheduledValues(time) {
    this.events.push({ type: 'cancel', time });
    return this;
  }
}

class MockNode {
  constructor(kind) {
    this.kind = kind;
    this.connectedTo = [];
    this.disconnected = false;
  }

  connect(dest) {
    this.connectedTo.push(dest);
    return dest;
  }

  disconnect() {
    this.disconnected = true;
  }
}

class MockGainNode extends MockNode {
  constructor() {
    super('gain');
    this.gain = new MockAudioParam(1);
    this.initialGainOnConnect = null;
  }

  connect(dest) {
    if (this.initialGainOnConnect === null) {
      this.initialGainOnConnect = this.gain.value;
    }
    return super.connect(dest);
  }
}

class MockSourceNode extends MockNode {
  constructor(kind) {
    super(kind);
    this.startedAt = null;
    this.stoppedAt = null;
    this.onended = null;
    this.frequency = new MockAudioParam(440);
    this.detune = new MockAudioParam(0);
    this.type = 'sine';
    this.loop = false;
    this.buffer = null;
  }

  start(time = 0) {
    this.startedAt = time;
  }

  stop(time = 0) {
    this.stoppedAt = time;
  }

  triggerEnded() {
    if (this.onended) this.onended();
  }
}

class MockAudioContext {
  constructor(opts = {}) {
    this.opts = opts;
    this.sampleRate = 48000;
    this.currentTime = 1.0;
    this.state = 'suspended';
    this.destination = new MockNode('destination');
    this.gainNodes = [];
    this.sources = [];
    this.bufferSources = [];
  }

  async resume() {
    this.state = 'running';
  }

  createGain() {
    const g = new MockGainNode();
    this.gainNodes.push(g);
    return g;
  }

  createOscillator() {
    const o = new MockSourceNode('osc');
    this.sources.push(o);
    return o;
  }

  createBufferSource() {
    const b = new MockSourceNode('buffer');
    this.sources.push(b);
    this.bufferSources.push(b);
    return b;
  }

  createBiquadFilter() {
    const f = new MockNode('filter');
    f.type = 'lowpass';
    f.frequency = new MockAudioParam(1000);
    f.Q = new MockAudioParam(1);
    return f;
  }

  createDynamicsCompressor() {
    const c = new MockNode('compressor');
    c.threshold = new MockAudioParam(-24);
    c.knee = new MockAudioParam(30);
    c.ratio = new MockAudioParam(12);
    c.attack = new MockAudioParam(0.003);
    c.release = new MockAudioParam(0.25);
    return c;
  }

  createWaveShaper() {
    const w = new MockNode('waveshaper');
    w.curve = null;
    w.oversample = 'none';
    return w;
  }

  createConvolver() {
    const cv = new MockNode('convolver');
    cv.buffer = null;
    cv.normalize = true;
    return cv;
  }

  createStereoPanner() {
    const p = new MockNode('panner');
    p.pan = new MockAudioParam(0);
    return p;
  }

  createBuffer(channels, length, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      getChannelData: (ch) => data[ch],
    };
  }
}

test('all 8 instruments start at 0 gain with lookahead and ramp cleanly to 0 before stop', async () => {
  const scale = new ScaleEngine();
  const engine = new AudioEngine(scale, { AudioContextClass: MockAudioContext });
  await engine.unlock();

  for (const inst of INSTRUMENTS) {
    const startGainIdx = engine.ctx.gainNodes.length;
    const startSrcIdx = engine.ctx.sources.length;
    const baseTime = engine.ctx.currentTime;

    engine.playNote({
      voiceId: inst.id,
      normalizedY: 0.5,
      panX: 0.5,
      velocity: 0.7,
      durationSec: 0.5,
      speedNorm: 0.4,
    });

    const newGains = engine.ctx.gainNodes.slice(startGainIdx);
    const newSources = engine.ctx.sources.slice(startSrcIdx);

    // Every source starts cleanly in the future (lookahead)
    assert.ok(newSources.length > 0, `${inst.id} created sources`);
    for (const src of newSources) {
      assert.ok(
        src.startedAt >= baseTime + AUDIO_LOOKAHEAD_SEC - 1e-6,
        `${inst.id} source must start with lookahead`
      );
      assert.ok(src.stoppedAt > src.startedAt, `${inst.id} source must schedule stop`);
    }

    // Voice envelope node is the gain node initialized to 0 that ramps 0 -> peak -> ... -> 0
    const envNode = newGains.find(
      (g) =>
        g.initialGainOnConnect === 0 &&
        g.gain.events.some((e) => e.type === 'set' && e.value === 0) &&
        g.gain.events.some((e) => e.type === 'linear' && e.value === 0)
    );
    assert.ok(envNode, `${inst.id} must have a zero-initialized envelope ending linearly at 0`);

    const firstSet = envNode.gain.events[0];
    const attackRamp = envNode.gain.events[1];
    const finalZeroRamp = envNode.gain.events[envNode.gain.events.length - 1];

    assert.equal(firstSet.value, 0, `${inst.id} envelope must begin at 0`);
    assert.ok(
      attackRamp.time - firstSet.time >= MIN_ATTACK_SEC - 1e-6,
      `${inst.id} attack must be >= ${MIN_ATTACK_SEC}s to avoid click`
    );
    assert.equal(finalZeroRamp.type, 'linear', `${inst.id} must end with linear ramp to 0`);
    assert.equal(finalZeroRamp.value, 0, `${inst.id} must reach exact 0 before stop`);

    const minStop = Math.min(...newSources.map((s) => s.stoppedAt));
    assert.ok(
      minStop >= finalZeroRamp.time,
      `${inst.id} sources must stop (${minStop}) AFTER envelope reaches 0 (${finalZeroRamp.time})`
    );
  }
});

test('voice stealing fades dedicated stealGain 1 -> 0 before stopping stolen sources', async () => {
  const scale = new ScaleEngine();
  const engine = new AudioEngine(scale, { AudioContextClass: MockAudioContext });
  engine._maxVoices = 4;
  await engine.unlock();

  for (let i = 0; i < 8; i++) {
    engine.playNote({
      voiceId: 'marimba',
      normalizedY: i / 8,
      panX: 0.5,
      velocity: 0.75,
      durationSec: 0.9,
      speedNorm: 0.5,
    });
  }

  assert.equal(engine._activeVoices.length, 4);

  // Verify stolen voices scheduled a smooth 1 -> 0 ramp on stealGain lasting VOICE_STEAL_FADE_SEC
  const stealGainsWithFade = engine.ctx.gainNodes.filter((g) => {
    const hasSetOne = g.gain.events.some((e) => e.type === 'set' && e.value === 1);
    const hasLinearZero = g.gain.events.some((e) => e.type === 'linear' && e.value === 0);
    return hasSetOne && hasLinearZero;
  });

  assert.equal(stealGainsWithFade.length, 4, 'Expected 4 stolen voices to smoothly fade out');
  for (const sg of stealGainsWithFade) {
    const startEv = sg.gain.events.find((e) => e.type === 'set' && e.value === 1);
    const endEv = sg.gain.events.find((e) => e.type === 'linear' && e.value === 0);
    assert.ok(
      endEv.time - startEv.time >= VOICE_STEAL_FADE_SEC - 1e-6,
      'Voice steal fade must last at least VOICE_STEAL_FADE_SEC'
    );
  }
});

test('unlock is idempotent and voices disconnect their nodes on ended', async () => {
  const scale = new ScaleEngine();
  const engine = new AudioEngine(scale, { AudioContextClass: MockAudioContext });

  await engine.unlock();
  const wakeBuffersAfterFirst = engine.ctx.bufferSources.length;
  assert.equal(wakeBuffersAfterFirst, 1);

  await engine.unlock();
  await engine.unlock();
  assert.equal(
    engine.ctx.bufferSources.length,
    1,
    'Repeated unlock() calls must not spawn extra buffer sources'
  );

  engine.playNote({ voiceId: 'celesta', normalizedY: 0.6 });
  const voice = engine._activeVoices[0];
  assert.equal(voice.disposed, false);
  voice.sources[0].triggerEnded();
  assert.equal(voice.disposed, true);
  assert.ok(voice.allNodes.every((n) => n.disconnected === true));
});
