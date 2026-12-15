// Procedural synthesis toolkit (owner: audio).
//
// Sounds are *recipes* that build a WebAudio node graph on any
// BaseAudioContext. We bake them with OfflineAudioContext (48 kHz) into
// AudioBuffers: tools/audio.mjs renders exactly the same graph the game plays.
//
// Two families of building blocks:
//   - node-based: oscillators (incl. FM/AM), seeded noise buffers, biquads,
//     waveshapers, delays, convolvers, sample-accurate AudioParam envelopes;
//   - JS-buffer generators (deterministic, sample exact): modal/inharmonic
//     resonators (bells, clangs, lance ring), granular grain clouds (shards,
//     debris, sparkles), crackle impulse trains, stick-slip friction.
// All randomness comes from the Rng handed in (rngFor keyed by sound name +
// variation), never Math.random (R2).

import { rngFor } from '../engine/rng.js';

export const TAU = Math.PI * 2;
export const dB = (d) => Math.pow(10, d / 20);
export const toDb = (x) => 20 * Math.log10(Math.max(1e-12, x));
export const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const EPS = 1e-4;

// ------------------------------------------------------------------ noise
// Context-independent tables, generated once per (color, sampleRate).
const NOISE_SECONDS = 6;
const noiseCache = new Map();

export function noiseData(color, sr) {
  const key = `${color}:${sr}`;
  let d = noiseCache.get(key);
  if (d) return d;
  const n = Math.floor(NOISE_SECONDS * sr);
  const r = rngFor(`audio:noise:${color}`);
  d = new Float32Array(n);
  if (color === 'white') {
    for (let i = 0; i < n; i++) d[i] = r.next() * 2 - 1;
  } else if (color === 'pink') {
    // Paul Kellet's refined pink filter.
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = r.next() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
    }
  } else if (color === 'brown') {
    let last = 0;
    for (let i = 0; i < n; i++) { const w = r.next() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last; }
  } else if (color === 'blue') {
    let prev = 0;
    for (let i = 0; i < n; i++) { const w = r.next() * 2 - 1; d[i] = w - prev; prev = w; }
  } else if (color === 'gauss') {
    for (let i = 0; i < n; i++) d[i] = (r.next() + r.next() + r.next() + r.next() - 2) * 1.2247;
  } else throw new Error(`unknown noise color ${color}`);
  // remove DC, normalise to RMS 0.3 (comparable levels between colours)
  let m = 0; for (let i = 0; i < n; i++) m += d[i]; m /= n;
  let s = 0; for (let i = 0; i < n; i++) { d[i] -= m; s += d[i] * d[i]; }
  const g = 0.3 / Math.sqrt(s / n);
  for (let i = 0; i < n; i++) d[i] *= g;
  noiseCache.set(key, d);
  return d;
}

const bufferCache = new Map();
/** AudioBuffer (context independent) for a cached Float32Array table. */
function tableBuffer(key, data, sr) {
  let b = bufferCache.get(key);
  if (!b) { b = makeBuffer([data], sr); bufferCache.set(key, b); }
  return b;
}

export function makeBuffer(channels, sr) {
  const b = new AudioBuffer({ length: Math.max(1, channels[0].length), numberOfChannels: channels.length, sampleRate: sr });
  channels.forEach((c, i) => b.copyToChannel(c, i));
  return b;
}

// ------------------------------------------------------------- curves
const curveCache = new Map();
/** WaveShaper transfer curves. */
export function shaperCurve(kind, amt = 1) {
  const key = `${kind}:${amt}`;
  let c = curveCache.get(key);
  if (c) return c;
  const n = 4096; c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    let y;
    switch (kind) {
      case 'tanh': y = Math.tanh(amt * x) / Math.tanh(amt); break;
      case 'soft': { const k = clamp(amt, 0.01, 0.99); y = Math.abs(x) < k ? x : Math.sign(x) * (k + (1 - k) * Math.tanh((Math.abs(x) - k) / (1 - k))); y /= k + (1 - k) * Math.tanh(1); break; }
      case 'asym': { const b = 0.35; y = (Math.tanh(amt * (x + b)) - Math.tanh(amt * b)) / (Math.tanh(amt * (1 + b)) - Math.tanh(amt * b)); break; }
      case 'fold': y = Math.sin(x * amt * Math.PI * 0.5) ; break;
      case 'hard': y = clamp(x * amt, -1, 1); break;
      case 'tube': { const k = amt; y = x < 0 ? Math.tanh(k * x) / Math.tanh(k) : (1 - Math.exp(-k * 1.6 * x)) / (1 - Math.exp(-k * 1.6)); break; }
      default: y = x;
    }
    c[i] = y;
  }
  curveCache.set(key, c);
  return c;
}

/** Smooth random curve (cubic-interpolated random walk) for setValueCurveAtTime. */
export function smoothCurve(rng, n, knots, min, max, { periodic = false } = {}) {
  const k = Math.max(2, knots);
  const pts = new Float32Array(k + 3);
  for (let i = 0; i < pts.length; i++) pts[i] = rng.float(min, max);
  if (periodic) { pts[k] = pts[0]; pts[k + 1] = pts[1]; pts[k + 2] = pts[2]; }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * (k - 1);
    const j = Math.floor(u), f = u - j;
    const p0 = pts[j], p1 = pts[j + 1], p2 = pts[j + 2], p3 = pts[j + 3];
    // Catmull-Rom through p1..p2
    const v = 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
    out[i] = clamp(v, min, max);
  }
  return out;
}

// ------------------------------------------------------------- vowels
// Male formants (Hz) + relative amplitudes. Original phoneme inventory used
// for incantation gibberish — no words of any language/franchise.
export const VOWELS = {
  a: [730, 1090, 2440, 3400], e: [530, 1840, 2480, 3500], i: [300, 2200, 2950, 3600],
  o: [570, 840, 2410, 3300], u: [320, 870, 2240, 3200], y: [500, 1500, 2500, 3450],
  w: [640, 1190, 2390, 3300], // ʌ  (grunts)
  m: [280, 950, 2200, 3300], n: [280, 1650, 2600, 3400], l: [360, 1300, 2700, 3500], r: [420, 1300, 1650, 3300],
};
export const FORMANT_GAIN = [1, 0.55, 0.28, 0.12];
export const FORMANT_BW = [80, 95, 130, 180];

// ------------------------------------------------------------- Synth
/**
 * Recipe context. `S.out` is the stereo sum node feeding the destination.
 * All `t` arguments are seconds on the context clock.
 */
export class Synth {
  constructor(ac, out, rng, info = {}) {
    this.ac = ac; this.out = out; this.rng = rng; this.sr = ac.sampleRate;
    this.info = info; this.variation = info.variation || 0;
    this._pw = new Map();
  }

  // ---------- random helpers
  j(x, pct) { return x * (1 + this.rng.float(-pct, pct)); }
  r(a, b) { return this.rng.float(a, b); }
  pick(a) { return this.rng.pick(a); }

  // ---------- nodes
  g(v = 1) { return new GainNode(this.ac, { gain: v }); }
  f(type, freq, Q = 0.7071, gain = 0) { return new BiquadFilterNode(this.ac, { type, frequency: clamp(freq, 10, this.sr * 0.49), Q, gain }); }
  ws(kind = 'tanh', amt = 1) { return new WaveShaperNode(this.ac, { curve: shaperCurve(kind, amt), oversample: '4x' }); }
  dl(time, max = 2) { return new DelayNode(this.ac, { delayTime: time, maxDelayTime: Math.max(max, time + 0.01) }); }
  sp(pan) { return new StereoPannerNode(this.ac, { pan: clamp(pan, -1, 1) }); }
  cv(buffer) { return new ConvolverNode(this.ac, { buffer, disableNormalization: true }); }
  merger() { return new ChannelMergerNode(this.ac, { numberOfInputs: 2 }); }
  /** New sum node feeding `dest` (default S.out). Never feed S.out back into itself. */
  bus(dest = this.out, v = 1) { const g = this.g(v); g.connect(dest); return g; }
  /** connect a -> b -> c ...; returns last. */
  to(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }

  // ---------- sources (start/stop handled)
  osc(type, freq, t, dur, detune = 0) {
    const o = new OscillatorNode(this.ac, { type, frequency: freq, detune });
    o.start(t); o.stop(t + dur);
    return o;
  }
  /** Oscillator with a cached PeriodicWave: 'glottal' | 'reed' | 'organ' | 'hollow' | 'bright'. */
  pw(kind, freq, t, dur) {
    let w = this._pw.get(kind);
    if (!w) {
      const N = 96, re = new Float32Array(N), im = new Float32Array(N);
      for (let n = 1; n < N; n++) {
        let a = 0;
        if (kind === 'glottal') a = Math.pow(n, -1.35) * (1 + 0.4 * Math.exp(-n / 3));
        else if (kind === 'reed') a = (n % 2 ? 1 : 0.35) * Math.pow(n, -1.1);
        else if (kind === 'organ') a = [0, 1, 0.6, 0.15, 0.4, 0.08, 0.12, 0, 0.2][n] || 0;
        else if (kind === 'hollow') a = (n % 2 ? 1 : 0) / (n * n);
        else if (kind === 'bright') a = Math.pow(n, -0.8);
        im[n] = a;
      }
      w = this.ac.createPeriodicWave(re, im);
      this._pw.set(kind, w);
    }
    const o = new OscillatorNode(this.ac, { frequency: freq });
    o.setPeriodicWave(w); o.start(t); o.stop(t + dur);
    return o;
  }
  /** Looping seeded-noise source at a random table offset. */
  noise(color, t, dur, rate = 1) {
    const data = noiseData(color, this.sr);
    const b = tableBuffer(`n:${color}:${this.sr}`, data, this.sr);
    const s = new AudioBufferSourceNode(this.ac, { buffer: b, loop: true, playbackRate: rate });
    s.start(t, this.rng.float(0, NOISE_SECONDS - 0.5));
    s.stop(t + dur);
    return s;
  }
  /** Decorrelated stereo noise (merger output). */
  noise2(color, t, dur, rate = 1) {
    const m = this.merger();
    this.noise(color, t, dur, rate).connect(m, 0, 0);
    this.noise(color, t, dur, rate).connect(m, 0, 1);
    return m;
  }
  /** Source from an AudioBuffer (or array of channel Float32Arrays). */
  src(buf, t, rate = 1) {
    const buffer = buf instanceof AudioBuffer ? buf : makeBuffer(Array.isArray(buf) ? buf : [buf], this.sr);
    const s = new AudioBufferSourceNode(this.ac, { buffer, playbackRate: rate });
    s.start(t);
    return s;
  }

  // ---------- envelopes on AudioParams
  /** Points [[dt, value], ...] relative to t, linear segments. First point is set. */
  lin(p, t, pts) {
    p.setValueAtTime(pts[0][1], t + pts[0][0]);
    for (let i = 1; i < pts.length; i++) p.linearRampToValueAtTime(pts[i][1], t + pts[i][0]);
    return p;
  }
  /** Exponential segments (values clamped away from 0). */
  exp(p, t, pts) {
    const v = (x) => (Math.abs(x) < EPS ? EPS * (x < 0 ? -1 : 1) : x);
    p.setValueAtTime(v(pts[0][1]), t + pts[0][0]);
    for (let i = 1; i < pts.length; i++) p.exponentialRampToValueAtTime(v(pts[i][1]), t + pts[i][0]);
    return p;
  }
  /** Percussive: 0 -> peak in `a` (linear), then true exponential decay (time constant tau). */
  perc(p, t, peak, a, tau) {
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + Math.max(1e-4, a));
    p.setTargetAtTime(0, t + Math.max(1e-4, a), Math.max(1e-4, tau));
    return p;
  }
  /** Attack / hold / release (exponential release tail). */
  ahr(p, t, peak, a, hold, tau) {
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + Math.max(1e-4, a));
    p.setValueAtTime(peak, t + a + hold);
    p.setTargetAtTime(0, t + a + hold, Math.max(1e-4, tau));
    return p;
  }
  /** Smooth random modulation over [t, t+dur]. */
  wander(p, t, dur, min, max, knots = 8, n = 512) {
    p.setValueCurveAtTime(smoothCurve(this.rng, n, knots, min, max), t, dur);
    return p;
  }
  /** Shorthand: gain node with percussive envelope. */
  vca(t, peak, a, tau) { const g = this.g(0); this.perc(g.gain, t, peak, a, tau); return g; }
  /** LFO -> param (adds to param's value). Returns the oscillator. */
  lfo(p, t, dur, rate, depth, type = 'sine') {
    const o = this.osc(type, rate, t, dur);
    const d = this.g(depth);
    o.connect(d); d.connect(p);
    return o;
  }

  // ---------- composite voices (each connects to `dest`, returns its output gain)
  /** Pitched sine drop (kick/thump/sub). */
  thump(dest, t, { f0 = 120, f1 = 50, sweep = 0.06, tau = 0.08, level = 1, a = 0.001, drive = 0, type = 'sine', dur } = {}) {
    const d = dur || tau * 8 + sweep;
    const o = this.osc(type, f0, t, d + 0.02);
    this.exp(o.frequency, t, [[0, f0], [sweep, f1]]);
    const v = this.vca(t, level, a, tau);
    if (drive > 0) { const s = this.ws('tanh', drive); this.to(o, s, v); } else o.connect(v);
    v.connect(dest);
    return v;
  }
  /** Filtered noise burst with optional filter sweep. */
  burst(dest, t, { color = 'white', type = 'bandpass', freq = 1000, freqTo = null, sweep = 0.05, Q = 1, a = 0.001, tau = 0.03, level = 1, dur, hold = 0, rate = 1, stereo = false } = {}) {
    const d = dur || hold + tau * 8 + a + 0.01;
    const n = stereo ? this.noise2(color, t, d, rate) : this.noise(color, t, d, rate);
    const fl = this.f(type, freq, Q);
    if (freqTo) this.exp(fl.frequency, t, [[0, freq], [sweep, freqTo]]);
    const v = this.g(0);
    if (hold > 0) this.ahr(v.gain, t, level, a, hold, tau); else this.perc(v.gain, t, level, a, tau);
    this.to(n, fl, v, dest);
    return v;
  }
  /** Two-operator FM voice (sine modulator -> carrier frequency). */
  fm(dest, t, { fc = 440, fcTo = null, sweep = 0.1, ratio = 1.5, index = 2, indexTo = null, isweep = null, type = 'sine', dur = 0.3, a = 0.002, tau = 0.05, level = 1, hold = 0 } = {}) {
    const car = this.osc(type, fc, t, dur);
    const mod = this.osc('sine', fc * ratio, t, dur);
    const mg = this.g(fc * index);
    if (fcTo) {
      this.exp(car.frequency, t, [[0, fc], [sweep, fcTo]]);
      this.exp(mod.frequency, t, [[0, fc * ratio], [sweep, fcTo * ratio]]);
    }
    if (indexTo != null) this.exp(mg.gain, t, [[0, fc * index], [isweep || sweep, Math.max(1, (fcTo || fc) * indexTo)]]);
    this.to(mod, mg, car.frequency);
    const v = this.g(0);
    if (hold > 0) this.ahr(v.gain, t, level, a, hold, tau); else this.perc(v.gain, t, level, a, tau);
    this.to(car, v, dest);
    return v;
  }
  /** Ring/AM: multiplies `node` by (1-depth + depth*osc). Returns the output gain. */
  am(node, t, dur, rate, depth = 1, type = 'sine') {
    const g = this.g(1 - depth * 0.5);
    const o = this.osc(type, rate, t, dur);
    const d = this.g(depth * 0.5);
    this.to(o, d, g.gain);
    node.connect(g);
    return g;
  }
  /** Send `node` through a procedural convolution reverb into `dest`. */
  reverb(node, dest, type, wet = 0.3, { pre = 0, lp = 0, hp = 140 } = {}) {
    const c = this.cv(irBufferFor(type, this.sr));
    let head = node;
    if (hp) { const h = this.f('highpass', hp, 0.7); head.connect(h); head = h; }
    if (lp) { const l = this.f('lowpass', lp, 0.7); head.connect(l); head = l; }
    const w = this.g(wet);
    if (pre > 0) { const d = this.dl(pre, 1); this.to(head, d, c, w, dest); } else this.to(head, c, w, dest);
    return w;
  }
  /** Feedback ping-pong echo send. */
  echo(node, dest, { left = 0.25, right = 0.37, feedback = 0.4, lp = 3000, hp = 150, wet = 0.3 } = {}) {
    const m = this.merger();
    const inp = this.g(1), dL = this.dl(left), dR = this.dl(right);
    const fb = this.g(feedback), fl = this.f('lowpass', lp, 0.5), fh = this.f('highpass', hp, 0.5);
    this.to(node, inp, fh, fl);
    fl.connect(dL);
    dL.connect(dR); dR.connect(fb); fb.connect(dL);
    dL.connect(m, 0, 0); dR.connect(m, 0, 1);
    const w = this.g(wet); this.to(m, w, dest);
    return w;
  }

  // ---------- JS-buffer generators (mono Float32Array -> source)
  /** Allocate mono buffer and fill via fn(data, sr, rng). */
  gen(dur, fn) { const d = new Float32Array(Math.max(1, Math.ceil(dur * this.sr))); fn(d, this.sr, this.rng); return d; }
  /**
   * Modal resonator: sum of exponentially decaying partials.
   * partials: [[ratio, amp, decaySeconds(T60)], ...]; optional strike noise.
   */
  modal(dest, t, { f0, partials, dur = 1, level = 1, strike = 0.0, strikeTau = 0.002, jitter = 0.004, a = 0.0006, bend = 0 } = {}) {
    const rng = this.rng;
    const d = this.gen(dur, (x, sr) => {
      for (const [ratio, amp, t60] of partials) {
        const f = f0 * ratio * (1 + rng.float(-jitter, jitter));
        if (f >= sr * 0.48) continue;
        const k = 6.9078 / (t60 * sr), ph0 = rng.float(0, TAU);
        let ph = ph0;
        // run to -104 dB (1.5 x T60) with a cosine fade over the last third: no visible cut-off
        const n = Math.min(x.length, Math.ceil(t60 * 1.5 * sr)), nf = n * 0.66;
        for (let i = 0; i < n; i++) {
          let env = Math.exp(-k * i) * (i < a * sr ? i / (a * sr) : 1);
          if (i > nf) env *= 0.5 + 0.5 * Math.cos(Math.PI * (i - nf) / (n - nf));
          x[i] += amp * env * Math.sin(ph);
          ph += TAU * f * (1 + bend * Math.exp(-i / (0.05 * sr))) / sr;
        }
      }
      if (strike > 0) {
        const n = Math.min(x.length, Math.ceil(strikeTau * 10 * sr));
        for (let i = 0; i < n; i++) x[i] += strike * (rng.next() * 2 - 1) * Math.exp(-i / (strikeTau * sr));
      }
    });
    const s = this.src(d, t); const v = this.g(level); this.to(s, v, dest);
    return v;
  }
  /**
   * Granular cloud of short pings (sine grains with random freq/decay) or
   * noise grains ('noise'); onset density follows `shape` (front-loaded exp).
   */
  grains(dest, t, { count = 40, span = 0.3, fmin = 2000, fmax = 8000, dmin = 0.01, dmax = 0.06, level = 1, kind = 'sine', tauSpan = 0.3, amin = 0.2, amax = 1, dur, pitchDrop = 0, Q = 2.5 } = {}) {
    const rng = this.rng;
    const total = dur || span + dmax * 6 + 0.02;
    const d = this.gen(total, (x, sr) => {
      for (let g = 0; g < count; g++) {
        // onset: exponential distribution truncated to span
        let on = -Math.log(1 - rng.next() * (1 - Math.exp(-span / tauSpan))) * tauSpan;
        on = Math.min(on, span);
        const i0 = Math.floor(on * sr);
        const f = fmin * Math.pow(fmax / fmin, rng.next());
        const dec = dmin * Math.pow(dmax / dmin, rng.next());
        const amp = rng.float(amin, amax) * (kind === 'noise' ? 0.7 : 1);
        const n = Math.min(x.length - i0, Math.ceil(dec * 7 * sr));
        let ph = rng.float(0, TAU);
        const k = 1 / (dec * sr);
        // noise grains: 2-pole resonator (band-limited, material-like "tick")
        const r = Math.exp(-Math.PI * (f / Q) / sr), b1 = 2 * r * Math.cos(TAU * f / sr), b2 = -r * r, gn = (1 - r) * 2.2;
        let y1 = 0, y2 = 0;
        for (let i = 0; i < n; i++) {
          const env = Math.exp(-k * i) * Math.min(1, i / (0.0004 * sr + 1));
          let s;
          if (kind === 'noise') { const w = rng.next() * 2 - 1; const y = gn * w + b1 * y1 + b2 * y2; y2 = y1; y1 = y; s = y; }
          else { s = Math.sin(ph); ph += TAU * f * (1 - pitchDrop * i / n) / sr; }
          x[i0 + i] += amp * env * s;
        }
      }
    });
    const s = this.src(d, t); const v = this.g(level); this.to(s, v, dest);
    return v;
  }
  /** Crackle: random impulses (Poisson, rate per s) with decaying density. */
  crackle(dest, t, { dur = 0.2, rate = 800, tau = 0.08, hp = 2000, lp = 12000, level = 1, click = 0.0004, sustain = 0 } = {}) {
    const rng = this.rng;
    const d = this.gen(dur + 0.01, (x, sr) => {
      let tt = 0;
      while (tt < dur) {
        const dens = rate * (sustain + (1 - sustain) * Math.exp(-tt / tau));
        tt += -Math.log(1 - rng.next() * 0.999) / Math.max(1, dens);
        if (tt >= dur) break;
        const i0 = Math.floor(tt * sr), amp = Math.pow(rng.next(), 2.2) * (rng.next() < 0.5 ? -1 : 1);
        const n = Math.ceil(click * 8 * sr), k = 1 / (click * sr);
        for (let i = 0; i < n && i0 + i < x.length; i++) x[i0 + i] += amp * Math.exp(-k * i) * (i === 0 ? 1 : (rng.next() * 2 - 1));
      }
    });
    const s = this.src(d, t);
    const h = this.f('highpass', hp, 0.7), l = this.f('lowpass', lp, 0.7), v = this.g(level);
    this.to(s, h, l, v, dest);
    return v;
  }
  /** Stick-slip friction (creaks): impulse train with wandering rate -> resonators. */
  creak(dest, t, { dur = 0.8, f0 = 60, f1 = 110, modes = [300, 680, 1450, 2500], Q = 14, level = 1, jitter = 0.25 } = {}) {
    const rng = this.rng;
    const d = this.gen(dur, (x, sr) => {
      let tt = 0;
      while (tt < dur) {
        const u = tt / dur;
        const rate = f0 + (f1 - f0) * Math.sin(Math.PI * u) + rng.float(-6, 6);
        tt += (1 / rate) * (1 + rng.float(-jitter, jitter));
        const i = Math.floor(tt * sr); if (i >= x.length) break;
        const env = Math.sin(Math.PI * Math.min(1, u * 1.1)) ** 0.7;
        x[i] += env * rng.float(0.5, 1);
        if (i + 1 < x.length) x[i + 1] -= env * 0.4;
      }
    });
    const s = this.src(d, t);
    const v = this.g(level);
    for (let m = 0; m < modes.length; m++) {
      const bp = this.f('bandpass', modes[m] * this.j(1, 0.05), Q);
      const gg = this.g(1 / (m + 1) ** 0.5 * 4);
      this.to(s, bp, gg, v);
    }
    v.connect(dest);
    return v;
  }

  /**
   * Formant voice: glottal source -> parallel formant bank, with an
   * unvoiced noise channel for fricatives/stops. `plan` is a list of segments
   * { t, dur, ph, kind:'v'|'f'|'s'|'h', amp }. pitch: [[dt, hz], ...].
   */
  voice(dest, t, { plan, pitch, scale = 1, level = 1, vibrato = 5.5, vibDepth = 0.012, breath = 0.08, rough = 0, roughRate = 33, dur } = {}) {
    const total = dur || plan.reduce((m, s) => Math.max(m, s.t + s.dur), 0) + 0.3;
    const src = this.pw('glottal', pitch[0][1], t, total);
    this.exp(src.frequency, t, pitch);
    this.lfo(src.frequency, t, total, vibrato * this.j(1, 0.1), pitch[0][1] * vibDepth);
    // slow jitter
    const jit = this.osc('sine', 1.7, t, total); const jg = this.g(pitch[0][1] * 0.01); this.to(jit, jg, src.frequency);
    let voiced = src;
    if (rough > 0) voiced = this.am(src, t, total, roughRate, rough, 'triangle');
    const vAmp = this.g(0); voiced.connect(vAmp);
    const br = this.noise('pink', t, total); const bAmp = this.g(0); br.connect(bAmp);
    // formant bank (shared by voiced + breath)
    const bank = [];
    const sum = this.g(1);
    for (let k = 0; k < 4; k++) {
      const fl = this.f('bandpass', VOWELS.a[k] * scale, (VOWELS.a[k] * scale) / FORMANT_BW[k]);
      const fg = this.g(FORMANT_GAIN[k] * (k === 0 ? 1.6 : 2.4));
      vAmp.connect(fl); bAmp.connect(fl); this.to(fl, fg, sum);
      bank.push(fl);
    }
    // fricative channel
    const fn = this.noise('white', t, total); const ff = this.f('bandpass', 5000, 1.5); const fAmp = this.g(0);
    this.to(fn, ff, fAmp, sum);
    // schedule segments
    const VA = vAmp.gain, BA = bAmp.gain, FA = fAmp.gain;
    VA.setValueAtTime(0, t); BA.setValueAtTime(0, t); FA.setValueAtTime(0, t);
    for (const s of plan) {
      const t0 = t + s.t, amp = s.amp ?? 1;
      if (s.kind === 'v') {
        const fr = VOWELS[s.ph] || VOWELS.a;
        for (let k = 0; k < 4; k++) bank[k].frequency.setTargetAtTime(fr[k] * scale, t0, 0.022);
        VA.setTargetAtTime(amp, t0, 0.018); BA.setTargetAtTime(amp * breath, t0, 0.02);
        FA.setTargetAtTime(0, t0, 0.01);
      } else if (s.kind === 'h') { // breathy / whisper on current vowel
        const fr = VOWELS[s.ph] || VOWELS.y;
        for (let k = 0; k < 4; k++) bank[k].frequency.setTargetAtTime(fr[k] * scale, t0, 0.02);
        VA.setTargetAtTime(0, t0, 0.012); BA.setTargetAtTime(amp, t0, 0.015); FA.setTargetAtTime(0, t0, 0.01);
      } else if (s.kind === 'f') { // fricative: ph = centre Hz
        ff.frequency.setValueAtTime(s.ph, t0); ff.Q.setValueAtTime(s.q || 1.6, t0);
        FA.setTargetAtTime(amp, t0, 0.012); VA.setTargetAtTime(s.voiced ? 0.3 : 0, t0, 0.01); BA.setTargetAtTime(0, t0, 0.01);
      } else if (s.kind === 's') { // stop: silence then burst
        VA.setTargetAtTime(0, t0, 0.006); BA.setTargetAtTime(0, t0, 0.006); FA.setTargetAtTime(0, t0, 0.004);
        const tb = t0 + s.dur * 0.75;
        ff.frequency.setValueAtTime(s.ph, tb); ff.Q.setValueAtTime(1.2, tb);
        FA.setValueAtTime(amp * 1.4, tb); FA.setTargetAtTime(0, tb + 0.004, 0.012);
      } else if (s.kind === 'x') { // silence
        VA.setTargetAtTime(0, t0, 0.03); BA.setTargetAtTime(0, t0, 0.03); FA.setTargetAtTime(0, t0, 0.02);
      }
    }
    const v = this.g(level); this.to(sum, v, dest);
    return { out: v, src, sum };
  }
}

// ---------------------------------------------------------- reverb IRs
// Procedural impulse responses per space type. Two-band exponential decay
// (lows ring longer in stone), time-varying damping, early reflections from
// a coarse room model, discrete slap echoes outdoors, flutter in passages.
export const IR_TYPES = {
  open:    { rt: 1.5, rtLo: 1.9, pre: 0.014, hf0: 9000, hf1: 1600, erN: 5, erSpan: 0.06, slap: [[0.085, 0.42], [0.155, 0.3], [0.27, 0.22], [0.41, 0.14], [0.62, 0.08]], density: 0.35, fade: 0.06 },
  arcade:  { rt: 2.0, rtLo: 2.4, pre: 0.006, hf0: 11000, hf1: 2200, erN: 14, erSpan: 0.045, slap: [[0.032, 0.25], [0.061, 0.18]], density: 1, fade: 0.03 },
  hall:    { rt: 3.4, rtLo: 4.0, pre: 0.026, hf0: 8000, hf1: 1700, erN: 18, erSpan: 0.09, slap: [[0.11, 0.12]], density: 1, fade: 0.08 },
  passage: { rt: 1.0, rtLo: 1.3, pre: 0.003, hf0: 7000, hf1: 1500, erN: 10, erSpan: 0.02, flutter: 0.0068, density: 1, fade: 0.012 },
  // recipe-internal spaces
  vista:   { rt: 2.4, rtLo: 2.6, pre: 0.02, hf0: 6000, hf1: 1100, erN: 4, erSpan: 0.05, slap: [[0.19, 0.5], [0.34, 0.42], [0.55, 0.34], [0.81, 0.26], [1.12, 0.18], [1.5, 0.12], [1.95, 0.07]], slapSmear: 0.018, density: 0.5, fade: 0.05 },
  small:   { rt: 0.45, rtLo: 0.5, pre: 0.002, hf0: 12000, hf1: 4000, erN: 6, erSpan: 0.012, density: 1, fade: 0.004 },
  shimmer: { rt: 2.6, rtLo: 1.6, pre: 0.01, hf0: 16000, hf1: 7000, erN: 4, erSpan: 0.02, density: 1, fade: 0.05 },
  cathedral: { rt: 5.5, rtLo: 6.5, pre: 0.035, hf0: 7000, hf1: 1400, erN: 20, erSpan: 0.12, density: 1, fade: 0.12 },
};

const irCache = new Map();
export function irData(type, sr) {
  const key = `${type}:${sr}`;
  let ir = irCache.get(key);
  if (ir) return ir;
  const P = IR_TYPES[type] || IR_TYPES.hall;
  const rng = rngFor(`audio:ir:${type}`);
  const len = Math.ceil((P.pre + Math.max(P.rt, P.rtLo) * 1.15) * sr);
  const out = [];
  for (let ch = 0; ch < 2; ch++) {
    const x = new Float32Array(len);
    const kHi = 6.9078 / (P.rt * sr), kLo = 6.9078 / (P.rtLo * sr);
    const aLo = Math.exp(-TAU * 350 / sr);
    let lo = 0, lp = 0;
    const p0 = Math.floor(P.pre * sr), fadeN = Math.max(1, P.fade * sr);
    for (let i = p0; i < len; i++) {
      const n = i - p0;
      let w = rng.next() * 2 - 1;
      if (P.density < 1 && rng.next() > P.density + (1 - P.density) * Math.min(1, n / (0.5 * sr))) w = 0;
      lo = lo * aLo + w * (1 - aLo);
      const hi = w - lo;
      let s = lo * Math.exp(-kLo * n) * 1.6 + hi * Math.exp(-kHi * n);
      // time-varying damping: one-pole LP whose cutoff falls with time
      const u = Math.min(1, n / (P.rt * sr));
      const fc = P.hf0 * Math.pow(P.hf1 / P.hf0, u);
      const c = Math.exp(-TAU * fc / sr);
      lp = lp * c + s * (1 - c);
      s = lp;
      x[i] = s * Math.min(1, n / fadeN);
    }
    // early reflections
    for (let e = 0; e < P.erN; e++) {
      const te = P.pre * 0.3 + rng.float(0.002, P.erSpan) * (0.6 + 0.8 * e / P.erN);
      const i = Math.floor(te * sr); if (i >= len) continue;
      const g = rng.float(0.25, 0.7) * Math.exp(-te * 9) * (rng.next() < 0.5 ? -1 : 1);
      for (let k = 0; k < 24 && i + k < len; k++) x[i + k] += g * Math.exp(-k / 4) * (k ? rng.float(-0.4, 0.4) : 1);
    }
    // discrete slap echoes (open spaces): dark, smeared copies of the direct sound
    for (const [ts, gs] of P.slap || []) {
      const i0 = Math.floor((ts * (ch ? 1.07 : 1)) * sr);
      const sm = (P.slapSmear || 0.003) * sr, nS = Math.ceil(sm * 7);
      // smeared, darkened copy: one-pole LP whose cutoff falls with echo delay
      const c = Math.exp(-TAU * Math.max(600, 5000 / (1 + ts * 3)) / sr);
      let z = 0;
      for (let k = 0; k < nS && i0 + k < len; k++) { z = z * c + (rng.next() * 2 - 1) * (1 - c); x[i0 + k] += gs * Math.exp(-k / sm) * z * 2.2 * Math.min(1, k / (sm * 0.3 + 1)); }
    }
    if (P.flutter) {
      const per = P.flutter * (ch ? 1.04 : 1);
      for (let tt = per; tt < P.rt * 0.6; tt += per) {
        const i = Math.floor(tt * sr); if (i >= len) break;
        x[i] += 0.55 * Math.exp(-tt * 9.5) * (rng.next() < 0.5 ? -1 : 1);
      }
    }
    out.push(x);
  }
  // normalise energy so wet levels match across spaces
  let e = 0; for (const c of out) for (let i = 0; i < c.length; i++) e += c[i] * c[i];
  const g = 1 / Math.sqrt(e / 2) * 0.5;
  for (const c of out) for (let i = 0; i < c.length; i++) c[i] *= g;
  irCache.set(key, out);
  return out;
}
const irBufCache = new Map();
export function irBufferFor(type, sr) {
  const key = `${type}:${sr}`;
  let b = irBufCache.get(key);
  if (!b) { b = makeBuffer(irData(type, sr), sr); irBufCache.set(key, b); }
  return b;
}

// ------------------------------------------------------- post-processing
/**
 * In-place post: loop seam handling, DC block, edge fades, normalisation.
 * channels: Float32Array[] (rendered length = def.dur [+ loop extra]).
 */
export function finish(channels, sr, def) {
  let ch = channels;
  const loop = def.loop;
  if (loop) {
    const L = Math.round(loop.len * sr);
    ch = ch.map((c) => {
      const o = c.slice(0, L);
      if (loop.mode === 'xfade') {
        const X = Math.min(Math.round((loop.x || 1) * sr), c.length - L, L);
        // the tail beyond L crossfades into the head (equal power)
        for (let i = 0; i < X; i++) {
          const u = (i + 0.5) / X;
          o[i] = o[i] * Math.sin(u * Math.PI / 2) + c[L + i] * Math.cos(u * Math.PI / 2);
        }
      } else {
        for (let i = L; i < c.length; i++) o[(i - L) % L] += c[i];
      }
      return o;
    });
  }
  // DC blocker (one-pole HP ~ 8 Hz), forward then backward pass (zero phase)
  const R = Math.exp(-TAU * 8 / sr);
  for (const c of ch) {
    let x1 = 0, y1 = 0;
    for (let i = 0; i < c.length; i++) { const x = c[i]; const y = x - x1 + R * y1; x1 = x; y1 = y; c[i] = y; }
    if (!loop) {
      x1 = 0; y1 = 0;
      for (let i = c.length - 1; i >= 0; i--) { const x = c[i]; const y = x - x1 + R * y1; x1 = x; y1 = y; c[i] = y; }
    }
    let m = 0; for (let i = 0; i < c.length; i++) m += c[i]; m /= c.length;
    for (let i = 0; i < c.length; i++) c[i] -= m;
  }
  if (!loop) {
    // edge fades: 0.25 ms in (keeps transients), 6 ms (or def.fadeOut s, cosine) out
    const fi = Math.max(1, Math.round(0.00025 * sr)), fo = Math.round((def.fadeOut || 0.006) * sr);
    for (const c of ch) {
      for (let i = 0; i < fi && i < c.length; i++) c[i] *= i / fi;
      for (let i = 0; i < fo && i < c.length; i++) c[c.length - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / fo);
    }
  }
  if (def.transient) transientGuard(ch, sr, def.transient === true ? {} : def.transient);
  if (def.ch === 1) {
    const m = new Float32Array(ch[0].length);
    for (const c of ch) for (let i = 0; i < m.length; i++) m[i] += c[i] / ch.length;
    ch = [m];
  }
  // normalise
  let peak = 0, ss = 0, n = 0;
  for (const c of ch) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > peak) peak = a; ss += c[i] * c[i]; n++; }
  const rms = Math.sqrt(ss / Math.max(1, n));
  const N = def.norm || { peak: -1.5 };
  let gain = 1;
  if (N.fixedDb != null) {
    // fixed gain (stems/variations that must stay level-matched), clip guard at N.ceil
    gain = dB(N.fixedDb);
    const ceil = dB(N.ceil ?? -1);
    if (peak * gain > ceil) gain = ceil / Math.max(1e-9, peak);
  } else {
    if (N.rms != null) gain = dB(N.rms) / Math.max(1e-9, rms);
    if (N.peak != null) gain = N.rms != null ? Math.min(gain, dB(N.peak) / Math.max(1e-9, peak)) : dB(N.peak) / Math.max(1e-9, peak);
  }
  if (!isFinite(gain)) gain = 0;
  for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= gain;
  return ch;
}

/**
 * Transient guard (mastering limiter for one-shots): everything after the
 * first `headMs` is gain-limited (linked, look-ahead, smoothed) to `ratio` x
 * the head peak, so the initial strike stays the loudest instant — crisp
 * attack and crest even when tails/debris layers stack up.
 */
export function transientGuard(ch, sr, { headMs = 12, ratio = 0.84 } = {}) {
  const n = ch[0].length, head = Math.min(n, Math.round(headMs * 0.001 * sr));
  let hp = 0;
  for (const c of ch) for (let i = 0; i < head; i++) { const a = Math.abs(c[i]); if (a > hp) hp = a; }
  if (hp <= 0) return;
  const ceil = hp * ratio;
  // block peak envelope (1 ms blocks), look-ahead by spreading to neighbours
  const B = Math.max(16, Math.round(0.001 * sr)), nb = Math.ceil(n / B);
  const pk = new Float32Array(nb);
  for (const c of ch) for (let i = 0; i < n; i++) { const a = Math.abs(c[i]); const b = (i / B) | 0; if (a > pk[b]) pk[b] = a; }
  const g = new Float32Array(nb);
  for (let b = 0; b < nb; b++) {
    const e = Math.max(pk[b], b > 0 ? pk[b - 1] : 0, b + 1 < nb ? pk[b + 1] : 0);
    g[b] = b * B < head ? 1 : Math.min(1, ceil / Math.max(1e-9, e));
  }
  // smooth: instant-ish attack (min filter already looks ahead), ~25 ms release
  const rel = Math.exp(-1 / 25);
  let cur = 1;
  for (let b = 0; b < nb; b++) { cur = g[b] < cur ? g[b] : g[b] + (cur - g[b]) * rel; g[b] = Math.min(cur, g[b + 1] ?? 1, cur); }
  for (const c of ch) for (let i = head; i < n; i++) {
    const u = i / B, b = u | 0, f = u - b;
    const gg = b + 1 < nb ? g[b] * (1 - f) + g[b + 1] * f : g[b];
    c[i] *= Math.min(gg, 1);
  }
}
