// Studio-grade procedural orchestral, choir & modal-metallic foley audio engine.
// Zero external audio files, zero MCP credits — synthesized live via WebAudio API.

let ctx = null;
let noiseBuf = null;
let masterGain = null;
let musicBus = null;
let sfxBus = null;
let parlorGain = null;
let battleGain = null;
let parlorVerb = null;
let hallVerb = null;
let delaySend = null;
let schedulerId = null;

let muted = false;
let musicEnabled = true;
let musicMode = 'parlor'; // 'parlor' | 'battle'
let unlocked = false;
let stepIdx = 0;

// Chord progressions in Hz (D minor / D Phrygian)
const PARLOR_CHORDS = [
  [146.83, 174.61, 220.0, 293.66], // Dm
  [116.54, 146.83, 174.61, 233.08], // Bb
  [98.0, 146.83, 196.0, 233.08],   // Gm
  [110.0, 164.81, 220.0, 277.18],  // A
];

const BATTLE_OSTINATO = [
  73.42, 73.42, 87.31, 73.42,
  77.78, 73.42, 110.0, 98.0,
]; // D2, D2, F2, D2, Eb2, D2, A2, G2

function makeImpulseResponse(audioCtx, duration, decay, dampFreq = 3200, earlyCount = 6) {
  const rate = audioCtx.sampleRate;
  const length = Math.floor(rate * duration);
  const buf = audioCtx.createBuffer(2, length, rate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    const alpha = Math.min(1, (2 * Math.PI * dampFreq) / rate);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      const raw = (Math.random() * 2 - 1) * env;
      lp += alpha * (raw - lp);
      data[i] = lp;
    }
    // Crisp early reflections for chamber realism
    for (let r = 0; r < earlyCount; r++) {
      const pos = Math.floor(((r + 1) * 0.013 + ch * 0.004 + Math.random() * 0.006) * rate);
      if (pos < length) {
        data[pos] += (0.35 - r * 0.04) * (Math.random() > 0.5 ? 1 : -1);
      }
    }
  }
  return buf;
}

function makeWarmCurve() {
  const n = 512;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * 1.18) / Math.tanh(1.18);
  }
  return curve;
}

function ensureCtx() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();

    // Shared white noise buffer
    const len = ctx.sampleRate * 2.0;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;

    // Master bus: gain -> compressor -> gentle tape warmth -> destination
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.88;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 4.5;
    comp.attack.value = 0.008;
    comp.release.value = 0.16;

    const shaper = ctx.createWaveShaper();
    shaper.curve = makeWarmCurve();
    shaper.oversample = '2x';

    masterGain.connect(comp);
    comp.connect(shaper);
    shaper.connect(ctx.destination);

    musicBus = ctx.createGain();
    musicBus.gain.value = musicEnabled ? 0.58 : 0;
    musicBus.connect(masterGain);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.92;
    sfxBus.connect(masterGain);

    parlorGain = ctx.createGain();
    parlorGain.gain.value = musicMode === 'parlor' ? 1 : 0;
    parlorGain.connect(musicBus);

    battleGain = ctx.createGain();
    battleGain.gain.value = musicMode === 'battle' ? 1 : 0;
    battleGain.connect(musicBus);

    // Two real-time convolution reverbs: warm wood Parlor IR & lush 3.6s Cathedral Hall IR
    parlorVerb = ctx.createConvolver();
    parlorVerb.buffer = makeImpulseResponse(ctx, 1.4, 2.8, 2800, 7);
    const parlorVerbGain = ctx.createGain();
    parlorVerbGain.gain.value = 0.34;
    parlorVerb.connect(parlorVerbGain).connect(masterGain);

    hallVerb = ctx.createConvolver();
    hallVerb.buffer = makeImpulseResponse(ctx, 3.6, 2.35, 2200, 10);
    const hallVerbGain = ctx.createGain();
    hallVerbGain.gain.value = 0.46;
    hallVerb.connect(hallVerbGain).connect(masterGain);

    // Stereo-feel feedback delay send for arcane beams & transform shimmers
    delaySend = ctx.createDelay(1.0);
    delaySend.delayTime.value = 0.24;
    const delayFb = ctx.createGain();
    delayFb.gain.value = 0.38;
    const delayLp = ctx.createBiquadFilter();
    delayLp.type = 'lowpass';
    delayLp.frequency.value = 2600;
    delaySend.connect(delayLp).connect(delayFb).connect(delaySend);
    delayLp.connect(hallVerb);
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

export function isAudioUnlocked() {
  return unlocked;
}

export function unlockAudio() {
  const c = ensureCtx();
  if (!c) return;
  if (!unlocked) {
    unlocked = true;
    startScoreScheduler();
  }
}

export function setMuted(v) {
  muted = Boolean(v);
  if (masterGain && ctx) {
    masterGain.gain.setTargetAtTime(muted ? 0 : 0.88, ctx.currentTime, 0.04);
  }
}

export function isMuted() {
  return muted;
}

export function setMusicEnabled(v) {
  musicEnabled = Boolean(v);
  if (musicBus && ctx) {
    musicBus.gain.setTargetAtTime(musicEnabled ? 0.58 : 0, ctx.currentTime, 0.12);
  }
}

export function isMusicEnabled() {
  return musicEnabled;
}

export function setMusicMode(mode) {
  musicMode = mode === 'battle' ? 'battle' : 'parlor';
  if (!ctx || !parlorGain || !battleGain) return;
  const now = ctx.currentTime;
  const fade = musicMode === 'battle' ? 0.36 : 0.65;
  parlorGain.gain.setTargetAtTime(musicMode === 'parlor' ? 1.0 : 0.08, now, fade * 0.45);
  battleGain.gain.setTargetAtTime(musicMode === 'battle' ? 1.0 : 0.0, now, fade * 0.4);
}

// ---------------------------------------------------------------- Low-level synth helpers
function connectOut(node, dest, wetVerb = null, wetAmt = 0.0, useDelay = false) {
  node.connect(dest);
  if (wetVerb && wetAmt > 0) {
    const wg = ctx.createGain();
    wg.gain.value = wetAmt;
    node.connect(wg).connect(wetVerb);
  }
  if (useDelay && delaySend) {
    const dg = ctx.createGain();
    dg.gain.value = 0.28;
    node.connect(dg).connect(delaySend);
  }
}

function tone(type, freq0, freq1, dur, vol, delay = 0, dest = sfxBus, verb = hallVerb, wet = 0.22, useDelay = false) {
  const c = ctx;
  if (!c || muted) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq0), now);
  if (freq1 !== freq0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), now + dur);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(vol, now + Math.min(0.015, dur * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(gain);
  connectOut(gain, dest || sfxBus, verb, wet, useDelay);
  osc.start(now);
  osc.stop(now + dur + 0.04);
}

function noise(dur, filterType, freq0, freq1, vol, q = 1.2, delay = 0, dest = sfxBus, verb = hallVerb, wet = 0.2) {
  const c = ctx;
  if (!c || !noiseBuf || muted) return;
  const now = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const filter = c.createBiquadFilter();
  filter.type = filterType;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(Math.max(40, freq0), now);
  if (freq1 !== freq0) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freq1), now + dur);
  }
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(vol, now + Math.min(0.018, dur * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(filter).connect(gain);
  connectOut(gain, dest || sfxBus, verb, wet, false);
  src.start(now);
  src.stop(now + dur + 0.04);
}

// ---------------------------------------------------------------- Adaptive Orchestral Score & Ambience
function playHarpsichordNote(freq, dur, vol, delay = 0) {
  if (!ctx || muted || !musicEnabled) return;
  const now = ctx.currentTime + delay;
  const o1 = ctx.createOscillator();
  const o2 = ctx.createOscillator();
  o1.type = 'sawtooth';
  o2.type = 'triangle';
  o1.frequency.setValueAtTime(freq, now);
  o2.frequency.setValueAtTime(freq * 2, now);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(freq * 6, now);
  lp.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 1.4), now + dur);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(vol, now + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  o1.connect(lp);
  o2.connect(lp);
  lp.connect(g);
  connectOut(g, parlorGain, parlorVerb, 0.55);
  o1.start(now);
  o2.start(now);
  o1.stop(now + dur + 0.04);
  o2.stop(now + dur + 0.04);
}

function playCelloDrone(freq, dur, vol) {
  if (!ctx || muted || !musicEnabled) return;
  const now = ctx.currentTime;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 390;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(vol, now + 0.55);
  g.gain.setValueAtTime(vol * 0.85, now + dur - 0.55);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  lp.connect(g);
  connectOut(g, parlorGain, parlorVerb, 0.5);

  for (const det of [-6, 0, 6]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    o.detune.value = det;
    o.connect(lp);
    o.start(now);
    o.stop(now + dur + 0.05);
  }
}

function playClockTick(isTock) {
  if (!ctx || muted || musicMode !== 'parlor') return;
  noise(0.028, 'bandpass', isTock ? 1680 : 2120, isTock ? 1300 : 1600, 0.026, 3.2, 0, parlorGain, parlorVerb, 0.25);
  tone('triangle', isTock ? 680 : 860, isTock ? 380 : 480, 0.025, 0.014, 0, parlorGain, parlorVerb, 0.12);
}

function playTaiko(freq, vol, delay = 0) {
  if (!ctx || muted || !musicEnabled) return;
  tone('sine', freq * 1.9, freq * 0.62, 0.34, vol, delay, battleGain, hallVerb, 0.42);
  noise(0.11, 'bandpass', freq * 3.8, freq * 1.4, vol * 0.5, 1.4, delay, battleGain, hallVerb, 0.3);
}

function playBrassStab(freq, dur, vol, delay = 0) {
  if (!ctx || muted || !musicEnabled) return;
  const now = ctx.currentTime + delay;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(freq * 1.6, now);
  lp.frequency.linearRampToValueAtTime(Math.min(2400, freq * 6.5), now + 0.06);
  lp.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.8), now + dur);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(vol, now + 0.035);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  lp.connect(g);
  connectOut(g, battleGain, hallVerb, 0.6);

  for (const det of [-8, 0, 8]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    o.detune.value = det;
    o.connect(lp);
    o.start(now);
    o.stop(now + dur + 0.04);
  }
}

function playChoirPad(freq, dur, vol) {
  if (!ctx || muted || !musicEnabled) return;
  const now = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(vol, now + 0.45);
  g.gain.setValueAtTime(vol * 0.9, now + dur - 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  connectOut(g, battleGain, hallVerb, 0.85);

  // Vowel formant filters ("Ah"/"Oh" dark cathedral choir)
  const formants = [
    { f: 680, q: 4.5, g: 0.7 },
    { f: 1120, q: 5.2, g: 0.45 },
    { f: 2450, q: 6.0, g: 0.22 },
  ];
  for (const fmt of formants) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = fmt.f;
    bp.Q.value = fmt.q;
    const fg = ctx.createGain();
    fg.gain.value = fmt.g;
    bp.connect(fg).connect(g);

    for (const det of [-10, 0, 10]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = det;
      o.connect(bp);
      o.start(now);
      o.stop(now + dur + 0.06);
    }
  }
}

function startScoreScheduler() {
  if (schedulerId) return;
  stepIdx = 0;
  // Quarter-beat pulse every 250ms (120 BPM)
  schedulerId = setInterval(() => {
    if (!ctx || ctx.state !== 'running' || muted) return;

    const bar = Math.floor(stepIdx / 8);
    const beat = stepIdx % 8;

    // Parlor chamber soundtrack + subtle mechanical chess clock escapement
    if (musicMode === 'parlor') {
      if (beat % 4 === 0) playClockTick((stepIdx / 4) % 2 === 1);
      if (beat === 0) {
        const chord = PARLOR_CHORDS[bar % PARLOR_CHORDS.length];
        playCelloDrone(chord[0] * 0.5, 2.05, 0.055);
      }
      if (beat % 2 === 0 && musicEnabled) {
        const chord = PARLOR_CHORDS[bar % PARLOR_CHORDS.length];
        const note = chord[(beat / 2) % chord.length];
        playHarpsichordNote(note * (bar % 2 === 1 && beat === 6 ? 2 : 1), 0.72, 0.042);
      }
      // Occasional cozy hearth ember crackle
      if (Math.random() < 0.14) {
        noise(0.04, 'highpass', 3400, 1800, 0.015, 2.0, Math.random() * 0.15, parlorGain, parlorVerb, 0.18);
      }
    }

    // Epic Cathedral Battle Score (Taiko drums, brass ostinato, formant choir)
    if (musicMode === 'battle' && musicEnabled) {
      if (beat === 0) playTaiko(68, 0.24);
      if (beat === 3) playTaiko(92, 0.14);
      if (beat === 4) playTaiko(64, 0.2);
      if (beat === 6) playTaiko(88, 0.16);
      if (beat === 7) playTaiko(108, 0.11);

      const ost = BATTLE_OSTINATO[beat];
      playBrassStab(ost, 0.24, 0.078);

      if (beat === 0) {
        const choirFreq = bar % 2 === 0 ? 293.66 : 233.08; // D4 / Bb3
        playChoirPad(choirFreq, 2.1, 0.085);
      }
    }

    stepIdx += 1;
  }, 250);
}

// ---------------------------------------------------------------- AAA Multi-Layered Foley & Modal SFX
export function playSelect() {
  const c = ensureCtx();
  if (!c) return;
  // Weighted boxwood click + delicate brass ring
  noise(0.045, 'bandpass', 1400, 750, 0.09, 2.2, 0, sfxBus, parlorVerb, 0.25);
  tone('triangle', 540, 720, 0.09, 0.065, 0, sfxBus, parlorVerb, 0.28);
  tone('sine', 1080, 1320, 0.08, 0.032, 0.02, sfxBus, parlorVerb, 0.35);
}

export function playSlide() {
  const c = ensureCtx();
  if (!c) return;
  // Smooth marble scrape + satisfying weighted wood-on-marble THOCK
  noise(0.16, 'bandpass', 520, 260, 0.085, 1.8, 0, sfxBus, parlorVerb, 0.3);
  tone('sine', 175, 78, 0.11, 0.18, 0.12, sfxBus, parlorVerb, 0.32);
  noise(0.055, 'lowpass', 980, 320, 0.13, 1.1, 0.12, sfxBus, parlorVerb, 0.24);
  tone('triangle', 420, 260, 0.06, 0.05, 0.12, sfxBus, parlorVerb, 0.22);
}

export function playTransformIn() {
  const c = ensureCtx();
  if (!c) return;
  // Cinema sub-bass BRAAM + grinding stone + rising crystalline shimmer
  tone('sawtooth', 73.42, 42, 0.88, 0.14, 0, sfxBus, hallVerb, 0.65);
  tone('sawtooth', 110.0, 58, 0.85, 0.1, 0.02, sfxBus, hallVerb, 0.65);
  tone('sine', 62, 34, 0.92, 0.26, 0, sfxBus, hallVerb, 0.5);
  noise(0.75, 'lowpass', 180, 1850, 0.16, 1.1, 0.06, sfxBus, hallVerb, 0.55);
  tone('triangle', 293.66, 880, 0.58, 0.085, 0.22, sfxBus, hallVerb, 0.6, true);
  tone('sine', 587.33, 1174.66, 0.48, 0.065, 0.32, sfxBus, hallVerb, 0.7, true);
}

export function playTransformOut() {
  const c = ensureCtx();
  if (!c) return;
  tone('triangle', 680, 160, 0.56, 0.09, 0, sfxBus, hallVerb, 0.55, true);
  noise(0.52, 'bandpass', 1650, 220, 0.12, 1.3, 0, sfxBus, hallVerb, 0.48);
  tone('sine', 120, 52, 0.38, 0.18, 0.22, sfxBus, parlorVerb, 0.42);
}

export function playSwing() {
  const c = ensureCtx();
  if (!c) return;
  // Fast air-slice swoosh + razor steel draw shimmer
  noise(0.24, 'bandpass', 1550, 240, 0.16, 2.3, 0, sfxBus, hallVerb, 0.32);
  tone('triangle', 1480, 640, 0.16, 0.045, 0.01, sfxBus, hallVerb, 0.38);
}

export function playClash() {
  const c = ensureCtx();
  if (!c) return;
  // Modal metallic steel synthesis (6 inharmonic bell partials + spark hiss)
  const base = 690 + Math.random() * 140;
  const partials = [1.0, 2.76, 5.4, 8.93, 11.2, 14.5];
  partials.forEach((ratio, idx) => {
    const f = Math.min(9500, base * ratio);
    const dur = 0.52 / (1 + idx * 0.42);
    const vol = 0.1 / (1 + idx * 0.55);
    tone('sine', f, f * 0.985, dur, vol, idx * 0.004, sfxBus, hallVerb, 0.62);
  });
  noise(0.16, 'highpass', 2400, 1100, 0.22, 0.9, 0, sfxBus, hallVerb, 0.45);
  tone('sine', 120, 48, 0.18, 0.16, 0, sfxBus, hallVerb, 0.25);
}

export function playHeavyImpact() {
  const c = ensureCtx();
  if (!c) return;
  // Seismic hammer/meteor drop + crunching stone + low brass punch
  tone('sine', 130, 26, 0.48, 0.36, 0, sfxBus, hallVerb, 0.52);
  tone('triangle', 92, 34, 0.34, 0.22, 0, sfxBus, hallVerb, 0.48);
  tone('sawtooth', 73.42, 55, 0.28, 0.11, 0, sfxBus, hallVerb, 0.58);
  noise(0.38, 'lowpass', 1250, 95, 0.3, 0.85, 0, sfxBus, hallVerb, 0.52);
}

export function playLanceCharge() {
  const c = ensureCtx();
  if (!c) return;
  // Galloping rhythmic hoof-steel beats + Doppler wind rush
  for (let i = 0; i < 4; i++) {
    const t = i * 0.11;
    tone('sine', 150, 62, 0.09, 0.13, t, sfxBus, hallVerb, 0.32);
    noise(0.06, 'bandpass', 950, 450, 0.12, 1.8, t, sfxBus, hallVerb, 0.28);
  }
  noise(0.45, 'bandpass', 420, 2400, 0.16, 1.5, 0.08, sfxBus, hallVerb, 0.42);
}

export function playMagicBeam() {
  const c = ensureCtx();
  if (!c) return;
  // Harmonic choir shimmer + resonant plasma hum + crystalline arpeggio
  tone('sawtooth', 220, 587.33, 0.62, 0.09, 0, sfxBus, hallVerb, 0.68, true);
  tone('sine', 440, 1174.66, 0.65, 0.11, 0, sfxBus, hallVerb, 0.72, true);
  noise(0.58, 'bandpass', 720, 3200, 0.14, 3.0, 0, sfxBus, hallVerb, 0.55);
  [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
    tone('triangle', f, f * 1.04, 0.36, 0.055, i * 0.065, sfxBus, hallVerb, 0.7, true);
  });
}

export function playShatter() {
  const c = ensureCtx();
  if (!c) return;
  playHeavyImpact();
  noise(0.52, 'highpass', 1800, 650, 0.24, 0.85, 0, sfxBus, hallVerb, 0.55);
  // 16 staggered crystalline/marble shard impacts
  for (let i = 0; i < 16; i++) {
    const f = 820 + Math.random() * 2400;
    tone('triangle', f, f * 0.52, 0.1 + Math.random() * 0.16, 0.048, i * 0.022 + Math.random() * 0.015, sfxBus, hallVerb, 0.6);
  }
}

export function playCrowdCheer() {
  const c = ensureCtx();
  if (!c) return;
  noise(1.35, 'bandpass', 480, 960, 0.18, 0.65, 0, sfxBus, hallVerb, 0.7);
  noise(1.15, 'bandpass', 1050, 1580, 0.1, 1.05, 0.1, sfxBus, hallVerb, 0.7);
  // Brass horn salute
  tone('sawtooth', 293.66, 293.66, 0.55, 0.06, 0.08, sfxBus, hallVerb, 0.68);
  tone('sawtooth', 440.0, 440.0, 0.62, 0.05, 0.12, sfxBus, hallVerb, 0.68);
}

export function playCheck() {
  const c = ensureCtx();
  if (!c) return;
  // Double heartbeat thump + tense dissonant brass sting
  tone('sine', 95, 38, 0.22, 0.26, 0, sfxBus, hallVerb, 0.45);
  tone('sine', 98, 36, 0.26, 0.28, 0.24, sfxBus, hallVerb, 0.45);
  playBrassStab(233.08, 0.42, 0.1, 0.08);
  playBrassStab(220.0, 0.52, 0.09, 0.18);
}

export function playVictory() {
  const c = ensureCtx();
  if (!c) return;
  // Grand cathedral organ + brass + choir resolution fanfare
  const chord = [146.83, 220.0, 293.66, 369.99, 440.0, 587.33]; // D Major triumphant resolution!
  chord.forEach((f, i) => {
    tone('sawtooth', f, f, 1.45, 0.055, i * 0.06, sfxBus, hallVerb, 0.78);
    tone('triangle', f * 2, f * 2, 1.15, 0.03, i * 0.06, sfxBus, hallVerb, 0.78);
  });
  playChoirPad(293.66, 1.8, 0.1);
  playCrowdCheer();
}
