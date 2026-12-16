// Instrument voices built on the Synth toolkit (owner: audio): choir, string
// ensemble, brass, membrane drums, bells, metallic hits, incantation voices.
// Shared by music stems, stingers, ambience bells and enemy vocals.

import { midi, VOWELS, FORMANT_BW } from '../dsp.js';

// ------------------------------------------------------------------ choir
/**
 * Choir section: detuned glottal voices summed BEFORE a shared formant bank
 * (formant filtering is linear, so one bank serves the whole section).
 * notes: midi numbers. vowels: [[dt, 'a'|'o'|'u'|...], ...] morph timeline.
 */
export function choir(S, dest, t, { notes, dur, attack = 1.2, release = 1.8, level = 1, vowels = [[0, 'o']], voices = 3, detune = 9, scale = 1, breath = 0.05, vib = 5.2, vibDepth = 0.009, bright = 1, swell = 0 } = {}) {
  const sum = S.g(1);
  const total = dur + release * 4;
  notes.forEach((m, ni) => {
    const f0 = midi(m);
    for (let v = 0; v < voices; v++) {
      const cents = (v - (voices - 1) / 2) * detune + S.r(-3, 3);
      const f = f0 * Math.pow(2, cents / 1200);
      const o = S.pw('glottal', f, t, total);
      // delayed vibrato with per-voice rate
      const lfo = S.osc('sine', vib * S.j(1, 0.12), t, total);
      const d = S.g(0);
      S.lin(d.gain, t, [[0, 0], [attack * 0.8 + 0.3, f * vibDepth]]);
      S.to(lfo, d, o.frequency);
      // slow pitch drift (ensemble)
      S.wander(o.frequency, t, total, f * 0.997, f * 1.003, 5, 256);
      const g = S.g(0);
      const a = attack * S.j(1, 0.15);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1 / Math.sqrt(voices * notes.length), t + a);
      if (swell) g.gain.linearRampToValueAtTime((1 + swell) / Math.sqrt(voices * notes.length), t + dur * 0.6);
      g.gain.setTargetAtTime(0, t + dur, release / 3);
      S.to(o, g, sum);
      void ni;
    }
  });
  // breath noise through the same bank
  const br = S.noise('pink', t, total); const bg = S.g(0);
  S.lin(bg.gain, t, [[0, 0], [attack, breath], [dur, breath * 0.8]]); bg.gain.setTargetAtTime(0, t + dur, release / 3);
  S.to(br, bg, sum);
  // formant bank (5 formants, vowel timeline)
  const out = S.g(level);
  const bank = [];
  const amps = [1, 0.62, 0.34, 0.2, 0.12];
  for (let k = 0; k < 4; k++) {
    const fr = VOWELS[vowels[0][1]] || VOWELS.o;
    const fl = S.f('bandpass', fr[k] * scale, (fr[k] * scale) / (FORMANT_BW[k] * 1.3));
    const fg = S.g(amps[k] * (k === 0 ? 2.2 : 3.2) * (k >= 2 ? bright : 1));
    S.to(sum, fl, fg, out);
    bank.push(fl);
  }
  // "singer's formant" for presence
  const sf = S.f('bandpass', 2900 * scale, 3); const sg = S.g(0.6 * bright); S.to(sum, sf, sg, out);
  for (const [dt, vw] of vowels) {
    const fr = VOWELS[vw] || VOWELS.o;
    for (let k = 0; k < 4; k++) bank[k].frequency.setTargetAtTime(fr[k] * scale, t + dt, 0.25);
  }
  out.connect(dest);
  return out;
}

// ------------------------------------------------------------------ strings
/** Bowed string section: detuned saws -> body EQ -> lowpass with bow envelope. */
export function strings(S, dest, t, { notes, dur, attack = 0.9, release = 1.4, level = 1, voices = 4, detune = 11, cutoff = 2200, vib = 5.6, vibDepth = 0.005, tremolo = 0, swell = 0, pan = 0.5 } = {}) {
  const out = S.g(level);
  const total = dur + release * 4;
  notes.forEach((m, ni) => {
    const f0 = midi(m);
    const bus = S.g(1);
    for (let v = 0; v < voices; v++) {
      const cents = (v - (voices - 1) / 2) * detune + S.r(-2.5, 2.5);
      const f = f0 * Math.pow(2, cents / 1200);
      const o = S.osc('sawtooth', f, t, total);
      const lfo = S.osc('sine', vib * S.j(1, 0.15), t, total);
      const d = S.g(0); S.lin(d.gain, t, [[0, 0], [attack + 0.4, f * vibDepth]]);
      S.to(lfo, d, o.frequency);
      const sp = S.sp(((v / Math.max(1, voices - 1)) * 2 - 1) * pan);
      S.to(o, S.g(1 / Math.sqrt(voices)), sp, bus);
    }
    // bow: lowpass opens with the attack, body resonances
    const lp = S.f('lowpass', cutoff * 0.35, 0.6);
    S.lin(lp.frequency, t, [[0, cutoff * 0.3], [attack, cutoff], [dur, cutoff * (1 + swell * 0.4)]]);
    lp.frequency.setTargetAtTime(cutoff * 0.4, t + dur, release / 2);
    const body1 = S.f('peaking', 280, 1.2, 4), body2 = S.f('peaking', 1100, 1.4, 3), air = S.f('highshelf', 5000, 0.7, -6);
    const g = S.g(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1 / Math.sqrt(notes.length), t + attack * S.j(1, 0.1));
    if (swell) g.gain.linearRampToValueAtTime((1 + swell) / Math.sqrt(notes.length), t + dur * 0.7);
    g.gain.setTargetAtTime(0, t + dur, release / 3);
    let tail = S.to(bus, lp, body1, body2, air, g);
    if (tremolo > 0) tail = S.am(tail, t, total, tremolo, 0.7, 'triangle');
    tail.connect(out);
    void ni;
  });
  out.connect(dest);
  return out;
}

/** Short spiccato note (ostinato): saw pair through a plucky filter envelope. */
export function spiccato(S, dest, t, { note, level = 1, len = 0.11, cutoff = 1800, pan = 0 } = {}) {
  const f = midi(note);
  const g = S.g(0); S.perc(g.gain, t, level, 0.006, len * 0.45);
  const lp = S.f('lowpass', cutoff, 1.1); S.exp(lp.frequency, t, [[0, cutoff * 1.6], [len, cutoff * 0.45]]);
  const a = S.osc('sawtooth', f * 0.997, t, len * 4), b = S.osc('sawtooth', f * 1.004, t, len * 4);
  const sum = S.g(0.6); a.connect(sum); b.connect(sum);
  // bow scrape
  S.burst(lp, t, { color: 'white', type: 'bandpass', freq: 2600, Q: 0.8, a: 0.001, tau: 0.008, level: 0.3 });
  S.to(sum, lp, g, S.sp(pan), dest);
  return g;
}

/** Low brass swell / stab: saws -> resonant lowpass "blat". */
export function brass(S, dest, t, { notes, dur = 1, attack = 0.08, release = 0.4, level = 1, cutoff = 1400, blat = 2.2 } = {}) {
  const out = S.g(level);
  const total = dur + release * 4;
  for (const m of notes) {
    const f = midi(m);
    const sum = S.g(1 / Math.sqrt(notes.length));
    for (const c of [-6, 0, 7]) S.to(S.osc('sawtooth', f * Math.pow(2, c / 1200), t, total), S.g(0.5), sum);
    const lp = S.f('lowpass', cutoff * 0.3, 2.2);
    S.exp(lp.frequency, t, [[0, cutoff * 0.25], [attack, cutoff * blat], [attack + 0.25, cutoff], [dur, cutoff * 0.8]]);
    lp.frequency.setTargetAtTime(cutoff * 0.25, t + dur, release / 3);
    const g = S.g(0);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + attack); g.gain.setTargetAtTime(0.8, t + attack, 0.2);
    g.gain.setTargetAtTime(0, t + dur, release / 3);
    S.to(sum, lp, S.ws('tanh', 1.6), g, out);
  }
  out.connect(dest);
  return out;
}

// ------------------------------------------------------------------ percussion
/** Large membrane drum (taiko / war drum): pitched body + membrane modes + skin slap. */
export function drum(S, dest, t, { f0 = 62, level = 1, decay = 0.5, slap = 0.5, size = 1, pitchBend = 1.6 } = {}) {
  const sum = S.g(1);
  S.thump(sum, t, { f0: f0 * pitchBend, f1: f0, sweep: 0.03 * size, tau: decay * 0.35, level: 1.1, a: 0.0015, drive: 1.3 });
  S.modal(sum, t, { f0: f0 * 1.02, dur: decay * 2.2, level: 0.45, a: 0.001, partials: [[1.59, 1, decay * 0.9], [2.14, 0.7, decay * 0.6], [2.3, 0.6, decay * 0.55], [2.65, 0.45, decay * 0.4], [2.92, 0.4, decay * 0.35], [3.6, 0.25, decay * 0.25]] });
  S.burst(sum, t, { color: 'pink', type: 'lowpass', freq: 900 * size, a: 0.001, tau: 0.03, level: slap });
  S.burst(sum, t, { color: 'white', type: 'bandpass', freq: 2200, Q: 0.9, a: 0.0005, tau: 0.006, level: slap * 0.6 });
  const out = S.g(level); S.to(sum, S.ws('tanh', 1.3), out, dest);
  return out;
}
/** Frame drum / rim: short and woody. */
export function rim(S, dest, t, { level = 1, f = 520 } = {}) {
  S.modal(dest, t, { f0: f * S.j(1, 0.03), dur: 0.25, level: level * 0.6, strike: 0.7, strikeTau: 0.001, partials: [[1, 1, 0.08], [1.71, 0.6, 0.05], [2.6, 0.4, 0.04], [3.9, 0.2, 0.03]] });
  S.burst(dest, t, { type: 'bandpass', freq: 3200, Q: 1.2, a: 0.0003, tau: 0.004, level: level * 0.6 });
}
/** Metallic hit (anvil / chain): inharmonic modal ring. */
export function anvil(S, dest, t, { f0 = 900, level = 1, decay = 0.6 } = {}) {
  S.modal(dest, t, { f0, dur: decay * 1.4, level, strike: 0.6, strikeTau: 0.0008, partials: [[1, 1, decay], [2.76, 0.7, decay * 0.7], [5.4, 0.5, decay * 0.5], [8.93, 0.3, decay * 0.35], [1.47, 0.35, decay * 0.8], [3.92, 0.25, decay * 0.4]] });
}
/** Shaker / hat: band-passed noise tick. */
export function shaker(S, dest, t, { level = 1, len = 0.04, freq = 7500 } = {}) {
  S.burst(dest, t, { color: 'white', type: 'bandpass', freq, Q: 0.9, a: len * 0.3, tau: len * 0.4, level });
}

// ------------------------------------------------------------------ bells
// Minor-third church bell partials: hum, prime, tierce, quint, nominal, ... (ratios, amps, T60 scale)
export const BELL = [[0.5, 0.75, 1], [1, 0.9, 0.7], [1.183, 0.65, 0.55], [1.506, 0.4, 0.45], [2.0, 0.6, 0.4], [2.514, 0.32, 0.3], [2.662, 0.28, 0.28], [3.011, 0.22, 0.22], [4.166, 0.16, 0.16], [5.433, 0.1, 0.12], [6.796, 0.06, 0.09]];
export function bell(S, dest, t, { f0 = 220, level = 1, t60 = 6, strike = 0.35, dur } = {}) {
  return S.modal(dest, t, { f0, dur: dur || t60 * 1.05, level, strike, strikeTau: 0.0012, jitter: 0.002, partials: BELL.map(([r, a, k]) => [r, a, t60 * k]) });
}

// ------------------------------------------------------------------ invented speech
// Original phoneme inventory for the 잿빛 맹약 incantations (no real words).
const ONSETS = [['f', 4200], ['f', 6200], ['s', 2600], ['k', 1800], ['t', 3600], ['d', 2400], ['v', 3800], ['z', 5200], ['h', 0], ['m', 0], ['n', 0], ['r', 0], ['l', 0]];
const NUCLEI = ['a', 'o', 'u', 'e', 'i', 'a', 'o', 'w'];
/**
 * Build a voice() plan of `syll` invented syllables. Returns { plan, end }.
 * style: 'chant' (sustained vowels), 'shout' (short, accented), 'grunt'.
 */
export function gibberish(S, { syll = 5, rate = 0.17, style = 'chant', start = 0 } = {}) {
  const plan = [];
  let t = start;
  for (let i = 0; i < syll; i++) {
    const [c, hz] = S.pick(ONSETS);
    if (c === 'f' || c === 's' || c === 'z') { plan.push({ t, dur: 0.06, kind: 'f', ph: hz, amp: 0.55, voiced: c === 'z' }); t += 0.06; }
    else if (c === 'k' || c === 't' || c === 'd') { plan.push({ t, dur: 0.05, kind: 's', ph: hz, amp: 0.7 }); t += 0.05; }
    else if (c === 'v') { plan.push({ t, dur: 0.05, kind: 'f', ph: hz, amp: 0.35, voiced: true }); t += 0.05; }
    else if (c === 'h') { plan.push({ t, dur: 0.05, kind: 'h', ph: 'a', amp: 0.5 }); t += 0.05; }
    else { plan.push({ t, dur: 0.05, kind: 'v', ph: c, amp: 0.55 }); t += 0.05; }
    const vd = (style === 'chant' ? rate * S.r(0.9, 1.6) : rate * S.r(0.6, 1)) * (i === syll - 1 ? 1.8 : 1);
    plan.push({ t, dur: vd, kind: 'v', ph: S.pick(NUCLEI), amp: style === 'shout' && i === 0 ? 1 : S.r(0.75, 1) });
    t += vd;
    if (S.rng.chance(0.3) && i < syll - 1) { const [c2, h2] = S.pick(ONSETS.slice(0, 7)); plan.push({ t, dur: 0.045, kind: c2 === 'k' || c2 === 't' || c2 === 'd' ? 's' : 'f', ph: h2 || 3000, amp: 0.45 }); t += 0.045; }
  }
  plan.push({ t, dur: 0.1, kind: 'h', ph: 'a', amp: 0.25 });
  plan.push({ t: t + 0.1, dur: 0.1, kind: 'x' });
  return { plan, end: t + 0.2 };
}
