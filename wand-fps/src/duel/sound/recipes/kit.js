// OWNER: duel/sound. Building blocks shared by the duel's recipes, on top of the Synth of
// src/audio/dsp.js. Each one models what makes the noise, not a waveform:
//   swish    a body cutting air: pitch and loudness follow its speed (vortex tone, f ~ v / thickness)
//   stone    a struck block: a handful of strongly damped, inharmonic modes
//   steel    a struck blade: free bar modes, every one a slowly beating pair
//   grit     stone moving on stone: a rain of tiny resonant contacts with its own density and loudness
//   pebbles  debris: every piece lands, bounces and settles
import { TAU, clamp } from '../../../audio/dsp.js';

/**
 * Sum -> soft knee -> out. Gain 1 at level 1, ceiling 1 / tanh(drive / 2): 1.4 is gentle, 2.6 squeezes.
 * (The shaper only knows inputs of -1..1, so the sum goes in at a quarter.) Transients go straight to S.out.
 */
export function glue(S, drive = 1.4, level = 0.85) {
  const sum = S.g(1);
  S.to(sum, S.g(0.25), S.ws('tanh', 2 * drive), S.g(level * Math.tanh(2 * drive) / Math.tanh(drive / 2)), S.out);
  return sum;
}

/** Automate a parameter with any function of 0..1. */
export function curve(p, t, dur, fn, n = 128) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = fn(i / (n - 1));
  p.setValueCurveAtTime(c, t, dur);
  return p;
}

/** Speed of a stroke over 0..1: peak at `at`, separate rise and fall widths. Ends at 0. */
export const stroke = (at, rise, fall) => (u) => {
  const x = (u - at) / (u < at ? rise : fall);
  return Math.exp(-x * x) * Math.min(1, (1 - u) * 12) * Math.min(1, u * 30);
};

/**
 * A stroke through the air. speed(u) 0..1; f: [slow, fast] Hz of the vortex tone.
 * edge = narrow whistle, air = broad turbulence, pan: [from, to].
 */
export function swish(S, dest, t, { dur, speed, f, Q = 2.4, pow = 2, level = 1, edge = 0, air = 0.6, airQ = 0.7, pan = null, color = 'white' }) {
  let out = dest;
  if (pan) { out = new StereoPannerNode(S.ac); curve(out.pan, t, dur, (u) => clamp(pan[0] + (pan[1] - pan[0]) * u, -1, 1)); out.connect(dest); }
  const hz = (k) => (u) => clamp((f[0] + (f[1] - f[0]) * speed(u)) * k, 20, 19000);
  const layer = (col, q, k, gain, p) => {
    const bp = S.f('bandpass', f[0], q), g = S.g(0);
    curve(bp.frequency, t, dur, hz(k)); curve(g.gain, t, dur, (u) => gain * Math.pow(speed(u), p));
    S.to(S.noise(col, t, dur), bp, g, out);
  };
  layer(color, Q, 1, level * Math.sqrt(Q) * 1.5, pow);
  if (air > 0) layer('pink', airQ, 0.55, level * air * 1.6, pow + 0.4);
  if (edge > 0) layer('white', 16, 1.32, level * edge * 6, pow + 0.6);
  return out;
}

/** Damped inharmonic knock of a stone about as big as its f0 is low. ring: multiplies the decay. */
export function stone(S, dest, t, { f0, level = 1, ring = 1, bright = 1, a = 0.0003 }) {
  const P = [[1, 1, 0.07], [1.52, 0.8, 0.06], [2.17, 0.75, 0.045], [3.08, 0.55 * bright, 0.036], [4.31, 0.42 * bright, 0.028], [5.9, 0.28 * bright, 0.02], [7.7, 0.18 * bright, 0.015]];
  return S.modal(dest, t, { f0, partials: P.map(([r, g, d]) => [r, g, d * ring]), jitter: 0.05, dur: 0.12 * ring + 0.05, level, strike: 0.5 * bright, strikeTau: 0.0012, a });
}

const BAR = [[1, 0.8, 1], [2.756, 1, 0.8], [5.404, 0.7, 0.55], [8.933, 0.4, 0.36], [13.34, 0.2, 0.22]];
/** Struck steel. t60 of the lowest mode; beat: Hz between the two polarisations; tone: extra partials [[ratio, gain, share of t60]]. */
export function steel(S, dest, t, { f0, level = 1, t60 = 0.6, beat = 2.5, bright = 1, strike = 0.35, partials = BAR, jitter = 0.006, a = 0.0004, bend = 0 }) {
  const P = [];
  partials.forEach(([r, g, d], i) => { const k = g * Math.pow(bright, i), b = beat / (f0 * r); P.push([r * (1 - b / 2), k * 0.6, d * t60], [r * (1 + b / 2), k * 0.5, d * t60 * 0.93]); });
  return S.modal(dest, t, { f0, partials: P, jitter, dur: t60 * 1.5, level, strike, strikeTau: 0.0012, a, bend });
}

/** Two blades meeting: both ring at once, so the ear gets a dense, short clash instead of one note. */
export function clash(S, dest, t, { f0, level = 1, t60 = 0.4, bright = 1 }) {
  const P = [[1, 0.5, 1], [1.59, 0.6, 0.85], [2.14, 0.7, 0.8], [2.756, 0.9, 0.75], [3.46, 0.6, 0.6], [4.21, 0.62, 0.5], [5.404, 0.6, 0.42], [6.83, 0.42, 0.34], [8.93, 0.3, 0.26], [11.3, 0.18, 0.2]];
  steel(S, dest, t, { f0, level: level * 0.62, t60, beat: 7, bright, strike: 0.25, jitter: 0.02, partials: P });
  return steel(S, dest, t + 0.0007, { f0: f0 * 1.283, level: level * 0.45, t60: t60 * 0.8, beat: 11, bright, strike: 0, jitter: 0.02, partials: P });
}

/** Tiny contacts: rate(u) per second, env(u), centre frequencies f, decays d (s). Loudest grain = level: a few big cracks, many small ones. */
export function grit(S, dest, t, { dur, rate = 400, env = (u) => 1 - u, f = [300, 3000], d = [0.002, 0.01], Q = 3, level = 1, drift = 0 }) {
  const R = S.rng, dens = typeof rate === 'function' ? rate : () => rate;
  const data = S.gen(dur + d[1] * 6, (x, sr) => {
    let tt = 0;
    while (tt < dur) {
      const u = tt / dur, r = Math.max(4, dens(u));
      tt += -Math.log(1 - R.next() * 0.9995) / r;
      if (tt >= dur) break;
      const hz = Math.min(sr * 0.45, f[0] * Math.pow(f[1] / f[0], R.next()) * Math.pow(2, drift * u)), dec = d[0] * Math.pow(d[1] / d[0], R.next());
      const amp = env(u) * (0.12 + 0.88 * Math.pow(R.next(), 3.2)) * Math.pow(900 / hz, 0.15), n = Math.min(Math.ceil(dec * 6 * sr), x.length - Math.floor(tt * sr)), i0 = Math.floor(tt * sr);
      const rr = Math.exp(-Math.PI * (hz / Q) / sr), b1 = 2 * rr * Math.cos(TAU * hz / sr), b2 = -rr * rr, gn = (1 - rr) * 2.4, k = 1 / (dec * sr);
      let y1 = 0, y2 = 0;
      for (let i = 0; i < n; i++) { const y = gn * (R.next() * 2 - 1) + b1 * y1 + b2 * y2; y2 = y1; y1 = y; x[i0 + i] += amp * y * Math.exp(-k * i) * Math.min(1, i / 12); }
    }
    let top = 0; for (let i = 0; i < x.length; i++) top = Math.max(top, Math.abs(x[i]));
    if (top > 0) for (let i = 0; i < x.length; i++) x[i] /= top;
  });
  const v = S.g(level);
  S.to(S.src(data, t), v, dest);
  return v;
}

/** Falling pieces: first contact between span[0] and span[1], then two to five bounces. size 1 = a fist, 0.3 = gravel. */
export function pebbles(S, dest, t, { count = 10, span = [0.1, 0.6], size = [0.3, 0.8], level = 1, ring = 1, bounce = 0.5 }) {
  const R = S.rng, end = span[1] + 0.75;
  const data = S.gen(end, (x, sr) => {
    for (let c = 0; c < count; c++) {
      const s = size[0] + (size[1] - size[0]) * Math.pow(R.next(), 2), f = 900 / Math.pow(s, 0.85) * R.float(0.8, 1.25);
      let at = span[0] + (span[1] - span[0]) * Math.pow(R.next(), 1.4), gap = R.float(0.05, 0.13) * (0.6 + s * 0.7), v = (0.35 + 0.65 * R.next()) * Math.sqrt(s);
      const M = [[1, 1], [R.float(1.5, 1.8), 0.7], [R.float(2.5, 3.1), 0.45], [R.float(4, 5), 0.2]], hops = 1 + R.int(1, 4);
      for (let h = 0; h < hops && at < end - 0.06; h++) {
        const i0 = Math.floor(at * sr), dec = (0.0035 + 0.007 * s) * ring, n = Math.min(x.length - i0, Math.ceil(dec * 7 * sr));
        for (const [m, g] of M) { const w = TAU * f * m * (1 + R.float(-0.02, 0.02)) / sr, k = m / (dec * sr); if (f * m > sr * 0.45) continue; for (let i = 0; i < n; i++) x[i0 + i] += v * g * 0.5 * Math.exp(-k * i) * Math.sin(w * i); }
        for (let i = 0; i < 40 && i < n; i++) x[i0 + i] += v * 0.35 * (R.next() * 2 - 1) * Math.exp(-i / 14);
        at += gap; gap *= bounce + R.float(-0.1, 0.1); v *= bounce + R.float(-0.12, 0.1);
      }
    }
  });
  const g = S.g(level);
  S.to(S.src(data, t), g, dest);
  return g;
}

/** Plucked / released string (Karplus-Strong). Pitch bends from f0 to f1; t60 (s) = how long the lowest tone rings. */
export function string(S, dest, t, { f0, f1 = f0, dur = 0.8, t60 = 0.6, bright = 0.5, level = 1, bendTime = 0.25 }) {
  const R = S.rng;
  const data = S.gen(dur, (x, sr) => {
    const N = Math.ceil(sr / Math.min(f0, f1)) + 4, line = new Float32Array(N), p0 = Math.floor(sr / f0), tail = Math.min(x.length, Math.round(0.12 * sr));
    let w = 0, lp = 0, z = 0, m = 0;
    for (let i = 0; i < p0; i++) { z += bright * ((R.next() * 2 - 1) - z); line[i] = z; m += z / p0; }
    for (let i = 0; i < p0; i++) line[i] -= m;
    w = p0 % N;
    for (let i = 0; i < x.length; i++) {
      const hz = f1 + (f0 - f1) * Math.exp(-i / (bendTime * sr)), d = sr / hz, r = (w - d + N * 4) % N, k = Math.floor(r), fr = r - k;
      const y = line[k] * (1 - fr) + line[(k + 1) % N] * fr;
      lp += (0.35 + 0.6 * bright) * (y - lp);
      line[w] = lp * Math.pow(10, -3 / (t60 * hz)); w = (w + 1) % N;
      x[i] = y * Math.min(1, i / 30) * (x.length - i < tail ? 0.5 - 0.5 * Math.cos(Math.PI * (x.length - i) / tail) : 1);
    }
    let top = 0; for (let i = 0; i < x.length; i++) top = Math.max(top, Math.abs(x[i]));
    if (top > 0) for (let i = 0; i < x.length; i++) x[i] /= top;
  });
  const v = S.g(level);
  S.to(S.src(data, t), S.f('highpass', 40, 0.7), v, dest);
  return v;
}

/** Sine partials held under one envelope(u): soft pads, hums, glass. notes: [[hz, gain, pan?]]; glide: ratio reached at the end. */
export function pad(S, dest, t, { dur, notes, env, glide = 1, trem = null, beat = 0.8, type = 'sine' }) {
  const v = S.g(0); curve(v.gain, t, dur, env);
  let head = v;
  if (trem) { head = S.g(1); const o = S.osc('sine', trem[0], t, dur); if (trem[1] !== trem[0]) S.exp(o.frequency, t, [[0, trem[0]], [dur, trem[1]]]); const d = S.g(0); curve(d.gain, t, dur, (u) => trem[2] * 0.5 * (trem[3] ? u : 1)); S.to(o, d, head.gain); head.connect(v); }
  for (const [hz, g, p = 0] of notes) {
    const pn = p ? S.sp(p) : null;
    for (const s of [-1, 1]) {
      const o = S.osc(type, hz, t, dur, 0), k = 1 + s * beat / hz / 2;
      o.frequency.setValueAtTime(hz * k, t); if (glide !== 1) o.frequency.exponentialRampToValueAtTime(hz * k * glide, t + dur);
      const og = S.g(g * 0.5);
      if (pn) S.to(o, og, pn, head); else S.to(o, og, head);
    }
  }
  v.connect(dest);
  return v;
}
