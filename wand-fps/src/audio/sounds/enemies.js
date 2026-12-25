// Enemy recipes (owner: audio): 석상 파수병 (sentinel), 창백한 망령 (wraith),
// 잿빛 맹약 전투술사 (battlemage). Mono, spatialised at runtime (HRTF).
// Vocals are formant-synthesised from an invented phoneme set (inst.gibberish):
// no words of any real language or franchise.

import { gibberish } from './inst.js';

const E = {};
const mono = { bus: 'sfx', ch: 1, send: 0.35 };

// ---------------------------------------------------------------- sentinel
E.en_sentinel_step = {
  ...mono, cat: 'enemy', dur: 0.9, vars: 6, norm: { peak: -1 }, vol: -3, ref: 4, prio: 2, poly: 4,
  desc: '석상 파수병 발걸음: 묵직한 돌 쿵 + 돌끼리 갈리는 소리 + 자갈 + 둔한 갑주 덜컥',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.ws('tanh', 1.5), S.out);
    S.thump(sum, 0, { f0: S.j(72, 0.08), f1: 34, sweep: 0.06, tau: 0.085, level: 1.15, drive: 1.4, a: 0.002 });
    S.burst(sum, 0, { color: 'brown', type: 'lowpass', freq: 420, a: 0.002, tau: 0.07, level: 0.9 });
    S.burst(sum, 0, { type: 'bandpass', freq: S.j(1300, 0.15), Q: 1, a: 0.0004, tau: 0.008, level: 0.6 });
    S.grains(sum, 0.004, { kind: 'noise', count: 70, span: 0.28, tauSpan: 0.09, fmin: 260, fmax: 2400, dmin: 0.003, dmax: 0.018, level: 0.55, Q: 3.5 });
    S.grains(sum, 0.01, { kind: 'noise', count: 28, span: 0.18, tauSpan: 0.06, fmin: 2000, fmax: 5500, dmin: 0.001, dmax: 0.004, level: 0.3, Q: 2 });
    S.modal(sum, 0.025, { f0: S.j(300, 0.1), dur: 0.55, level: 0.12, strike: 0.25, partials: [[1, 1, 0.32], [2.76, 0.6, 0.22], [5.4, 0.3, 0.12], [1.47, 0.3, 0.25]] });
    S.burst(S.out, 0.03, { color: 'white', type: 'bandpass', freq: 4200, Q: 0.6, a: 0.03, tau: 0.12, level: 0.05 });
  },
};

E.en_sentinel_roar = {
  ...mono, cat: 'enemy', dur: 2.8, vars: 3, norm: { peak: -1 }, vol: 0, ref: 7, prio: 3, poly: 2,
  desc: '석상 파수병 포효: 거친 저음 그르렁 + 바위 갈림 + 서브 울림 + 용암 지글거림',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.ws('tanh', 1.4), S.g(0.8), S.out);
    const p = S.j(1, 0.06);
    S.voice(sum, 0.04, {
      plan: [{ t: 0, dur: 0.22, kind: 'v', ph: 'w', amp: 0.55 }, { t: 0.22, dur: 0.95, kind: 'v', ph: 'o', amp: 1 }, { t: 1.17, dur: 0.6, kind: 'v', ph: 'w', amp: 0.75 }, { t: 1.77, dur: 0.35, kind: 'h', ph: 'w', amp: 0.35 }, { t: 2.12, dur: 0.1, kind: 'x' }],
      pitch: [[0, 46 * p], [0.35, 64 * p], [1.1, 57 * p], [2.0, 36 * p]], scale: 0.6, rough: 0.75, roughRate: 21, level: 1, breath: 0.3, vibrato: 3.5, vibDepth: 0.04,
    });
    // second, octave-up growl for snarl
    S.voice(sum, 0.07, {
      plan: [{ t: 0, dur: 0.3, kind: 'v', ph: 'w', amp: 0.4 }, { t: 0.3, dur: 1.1, kind: 'v', ph: 'a', amp: 0.6 }, { t: 1.4, dur: 0.4, kind: 'h', ph: 'w', amp: 0.2 }, { t: 1.8, dur: 0.1, kind: 'x' }],
      pitch: [[0, 92 * p], [0.4, 125 * p], [1.3, 104 * p], [1.9, 70 * p]], scale: 0.7, rough: 0.9, roughRate: 37, level: 0.35, breath: 0.2, vibrato: 5, vibDepth: 0.03,
    });
    // rock grinding bed following the roar envelope
    const grind = S.g(0); S.lin(grind.gain, 0, [[0, 0], [0.3, 0.6], [1.3, 0.45], [2.2, 0]]);
    grind.connect(sum);
    S.grains(grind, 0, { kind: 'noise', count: 320, span: 2.2, tauSpan: 1e3, fmin: 140, fmax: 1600, dmin: 0.004, dmax: 0.03, level: 0.6, Q: 3 });
    const n = S.noise('brown', 0, 2.6); const bp = S.f('bandpass', 260, 1.2); S.wander(bp.frequency, 0, 2.4, 160, 420, 7);
    S.to(n, bp, S.g(1.2), grind);
    // sub rumble + lava sizzle
    const sub = S.osc('sine', 33, 0, 2.6); const sg = S.g(0); S.lin(sg.gain, 0, [[0, 0], [0.3, 0.5], [1.6, 0.4], [2.4, 0]]); S.to(sub, sg, sum);
    S.crackle(S.out, 0.1, { dur: 2.0, rate: 260, tau: 1.5, sustain: 0.6, hp: 2500, lp: 9000, level: 0.18 });
  },
};

E.en_sentinel_slam = {
  ...mono, transient: { headMs: 20, ratio: 0.86 }, cat: 'enemy', dur: 2.0, vars: 3, norm: { peak: -1 }, vol: 0, ref: 6, prio: 3, poly: 2, send: 0.45,
  desc: '석상 파수병 내려찍기: 균열음 + 거대한 쿵 + 파편 비 + 먼지',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.ws('tanh', 1.9), S.out);
    S.burst(sum, 0, { color: 'white', type: 'highpass', freq: 1800, a: 0.0002, tau: 0.004, level: 1 });
    S.burst(sum, 0, { type: 'bandpass', freq: 900, Q: 0.8, a: 0.0004, tau: 0.02, level: 0.9 });
    S.thump(sum, 0, { f0: 64, f1: 27, sweep: 0.18, tau: 0.22, level: 1.4, drive: 2, a: 0.002 });
    S.burst(sum, 0, { color: 'brown', type: 'lowpass', freq: 600, freqTo: 120, sweep: 0.4, a: 0.003, tau: 0.18, level: 1.1 });
    S.grains(sum, 0.02, { kind: 'noise', count: 140, span: 1.2, tauSpan: 0.35, fmin: 600, fmax: 4500, dmin: 0.002, dmax: 0.012, level: 0.45, Q: 3 });
    for (let i = 0; i < 7; i++) S.thump(sum, 0.08 + Math.pow(S.rng.next(), 1.5) * 0.9, { f0: S.r(150, 260), f1: S.r(80, 120), sweep: 0.02, tau: S.r(0.02, 0.05), level: S.r(0.15, 0.4) });
    S.burst(S.out, 0.05, { color: 'pink', type: 'bandpass', freq: 2500, Q: 0.5, a: 0.08, tau: 0.4, level: 0.12 });
  },
};

E.en_sentinel_death = {
  ...mono, cat: 'enemy', dur: 3.4, vars: 2, norm: { peak: -1 }, vol: 0, ref: 6, prio: 3, poly: 2, send: 0.45,
  desc: '석상 파수병 붕괴: 꺼지는 신음 + 연쇄 낙석 + 마지막 무거운 쿵 + 용암 식는 쉿',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.ws('tanh', 1.7), S.out);
    S.voice(sum, 0, {
      plan: [{ t: 0, dur: 0.7, kind: 'v', ph: 'o', amp: 0.8 }, { t: 0.7, dur: 0.5, kind: 'v', ph: 'u', amp: 0.5 }, { t: 1.2, dur: 0.4, kind: 'h', ph: 'u', amp: 0.2 }, { t: 1.6, dur: 0.1, kind: 'x' }],
      pitch: [[0, 60], [0.3, 52], [1.3, 30]], scale: 0.6, rough: 0.8, roughRate: 17, level: 0.55, breath: 0.25,
    });
    // cracking
    for (let i = 0; i < 6; i++) S.burst(sum, 0.15 + i * S.r(0.08, 0.16), { color: 'white', type: 'bandpass', freq: S.r(1500, 4000), Q: 1.2, a: 0.0003, tau: 0.006, level: S.r(0.4, 0.8) });
    // collapsing chunks (accelerating), final heavy impact
    let t = 0.5;
    for (let i = 0; i < 11; i++) { t += S.r(0.05, 0.16); S.thump(sum, t, { f0: S.r(90, 190), f1: S.r(45, 80), sweep: 0.03, tau: S.r(0.03, 0.08), level: S.r(0.3, 0.7) }); }
    S.thump(sum, 1.55, { f0: 58, f1: 26, sweep: 0.2, tau: 0.25, level: 1.4, drive: 1.8 });
    S.burst(sum, 1.55, { color: 'brown', type: 'lowpass', freq: 500, a: 0.003, tau: 0.2, level: 1 });
    S.grains(sum, 0.4, { kind: 'noise', count: 260, span: 2.2, tauSpan: 0.9, fmin: 500, fmax: 5000, dmin: 0.002, dmax: 0.014, level: 0.45, Q: 3 });
    // lava cooling hiss
    S.burst(S.out, 1.6, { color: 'white', type: 'highpass', freq: 3000, a: 0.15, tau: 0.5, level: 0.1, hold: 0.3 });
  },
};

// ---------------------------------------------------------------- wraith
function whisperPlan(S, len) {
  const plan = [];
  let t = S.r(0, 0.3);
  const V = ['a', 'e', 'i', 'o', 'u', 'y'];
  while (t < len - 0.4) {
    const n = S.rng.int(2, 5);
    for (let k = 0; k < n; k++) {
      if (S.rng.chance(0.45)) { const d = S.r(0.04, 0.1); plan.push({ t, dur: d, kind: 'f', ph: S.pick([2600, 4200, 5800, 7000]), amp: S.r(0.3, 0.7), q: 2 }); t += d; }
      const d = S.r(0.08, 0.22); plan.push({ t, dur: d, kind: 'h', ph: S.pick(V), amp: S.r(0.5, 1) }); t += d;
    }
    plan.push({ t, dur: 0.1, kind: 'x' });
    t += S.r(0.15, 0.6);
  }
  return plan;
}

E.en_wraith_whisper = {
  ...mono, cat: 'enemy', dur: 7.2, vars: 2, loop: { len: 6, mode: 'xfade', x: 1.2 }, norm: { peak: -3 }, vol: -6, ref: 2.5, prio: 2, poly: 4, send: 0.45,
  desc: '창백한 망령 속삭임 루프: 겹치는 무성 포먼트 속삭임 + 맥놀이 유령 음',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.f('highpass', 250, 0.7), S.out);
    for (let k = 0; k < 4; k++) {
      S.voice(sum, 0, { plan: whisperPlan(S, 7.2), pitch: [[0, 140]], scale: S.r(0.95, 1.3), level: S.r(0.35, 0.55), breath: 1, dur: 7.2 });
    }
    // eerie beating tones
    for (const [f, l] of [[880, 0.025], [883.5, 0.025], [1318, 0.012], [1321, 0.012]]) {
      const o = S.osc('sine', f, 0, 7.2); const g = S.g(0); S.wander(g.gain, 0, 7.2, 0, l, 6); S.to(o, g, sum);
    }
    S.reverb(sum, S.out, 'shimmer', 0.35);
  },
};

E.en_wraith_wail = {
  ...mono, cat: 'enemy', dur: 3.2, vars: 3, norm: { peak: -1 }, vol: -1, ref: 6, prio: 3, poly: 2, send: 0.5,
  desc: '창백한 망령 울부짖음: 높은 떨림 곡조 + 5도 겹음 + 바람 같은 숨결 + 반짝 잔향',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.out);
    const p = S.j(1, 0.06);
    const plan = [{ t: 0, dur: 0.15, kind: 'h', ph: 'u', amp: 0.5 }, { t: 0.15, dur: 0.6, kind: 'v', ph: 'u', amp: 0.9 }, { t: 0.75, dur: 0.8, kind: 'v', ph: 'o', amp: 1 }, { t: 1.55, dur: 0.6, kind: 'v', ph: 'a', amp: 0.8 }, { t: 2.15, dur: 0.4, kind: 'h', ph: 'u', amp: 0.4 }, { t: 2.55, dur: 0.1, kind: 'x' }];
    const pitch = [[0, 480 * p], [0.35, 760 * p], [1.0, 840 * p], [1.7, 640 * p], [2.4, 360 * p]];
    S.voice(sum, 0.02, { plan, pitch, scale: 1.35, level: 0.85, breath: 0.45, vibrato: 6.5, vibDepth: 0.035, rough: 0.08 });
    S.voice(sum, 0.05, { plan, pitch: pitch.map(([t, f]) => [t, f * 1.497]), scale: 1.5, level: 0.3, breath: 0.3, vibrato: 7.1, vibDepth: 0.03 });
    // howl: noise band tracking the melody
    const n = S.noise('pink', 0, 3); const bp = S.f('bandpass', 900, 6);
    S.exp(bp.frequency, 0, pitch.map(([t, f]) => [t, f * 2]));
    const g = S.g(0); S.lin(g.gain, 0, [[0, 0], [0.4, 0.5], [2.0, 0.4], [2.7, 0]]);
    S.to(n, bp, g, sum);
    S.reverb(sum, S.out, 'shimmer', 0.5);
  },
};

E.en_wraith_phase = {
  ...mono, cat: 'enemy', dur: 1.2, vars: 3, norm: { peak: -1.5 }, vol: -3, ref: 4, prio: 2, poly: 3, send: 0.45,
  desc: '망령 위상 이동: 역재생 같은 흡입 + 유리질 하강 처프 + 유령 반짝',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.out);
    const tc = S.r(0.3, 0.38);
    const n = S.noise('pink', 0, tc + 0.1); const bp = S.f('bandpass', 400, 1.4); S.exp(bp.frequency, 0, [[0, 350], [tc, 3200]]);
    const v = S.g(0); S.exp(v.gain, 0, [[0, 0.001], [tc, 0.9]]); v.gain.setTargetAtTime(0, tc, 0.015);
    S.to(n, bp, v, sum);
    S.fm(sum, tc - 0.01, { fc: 3400, fcTo: 520, sweep: 0.35, ratio: 1.414, index: 2.4, indexTo: 0.3, dur: 0.7, a: 0.003, tau: 0.1, level: 0.35 });
    const o = S.osc('sine', 1100, tc, 0.7); S.exp(o.frequency, tc, [[0, 1600], [0.5, 700]]); S.to(o, S.vca(tc, 0.2, 0.01, 0.15), sum);
    S.grains(sum, tc, { count: 24, span: 0.5, tauSpan: 0.2, fmin: 3000, fmax: 9000, dmin: 0.02, dmax: 0.1, level: 0.16 });
    S.reverb(sum, S.out, 'shimmer', 0.35);
  },
};

E.en_wraith_cast = {
  ...mono, cat: 'enemy', dur: 1.0, vars: 3, norm: { peak: -1.5 }, vol: -3, ref: 4, prio: 2, poly: 3,
  desc: '망령 시전: 쉿 하는 숨 + 하강하는 유령 휘파람 + 서늘한 반짝',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.out);
    S.burst(sum, 0, { color: 'white', type: 'bandpass', freq: 5200, Q: 0.8, a: 0.02, tau: 0.09, level: 0.6 });
    const o = S.osc('sine', 2400, 0, 0.8); S.exp(o.frequency, 0, [[0, 2600], [0.45, 820]]);
    S.lfo(o.frequency, 0, 0.8, 9, 60);
    S.to(o, S.vca(0.01, 0.4, 0.02, 0.14), sum);
    S.thump(sum, 0, { f0: 210, f1: 120, sweep: 0.05, tau: 0.04, level: 0.4 });
    S.grains(sum, 0.02, { count: 16, span: 0.35, tauSpan: 0.15, fmin: 4000, fmax: 10000, dmin: 0.02, dmax: 0.07, level: 0.14 });
    S.reverb(sum, S.out, 'shimmer', 0.3);
  },
};

E.en_wraith_death = {
  ...mono, cat: 'enemy', dur: 3.0, vars: 2, norm: { peak: -1 }, vol: -1, ref: 6, prio: 3, poly: 2, send: 0.5,
  desc: '망령 소멸: 치솟는 비명이 거칠어지며 수정 가루처럼 흩어짐',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.out);
    const plan = [{ t: 0, dur: 0.9, kind: 'v', ph: 'a', amp: 1 }, { t: 0.9, dur: 0.5, kind: 'v', ph: 'i', amp: 0.7 }, { t: 1.4, dur: 0.4, kind: 'h', ph: 'i', amp: 0.4 }, { t: 1.8, dur: 0.1, kind: 'x' }];
    S.voice(sum, 0, { plan, pitch: [[0, 620], [0.6, 1100], [1.3, 1500]], scale: 1.4, level: 0.75, breath: 0.4, vibrato: 9, vibDepth: 0.05, rough: 0.35, roughRate: 47 });
    S.voice(sum, 0.03, { plan, pitch: [[0, 930], [0.6, 1600], [1.3, 2100]], scale: 1.6, level: 0.25, breath: 0.3, vibrato: 11, vibDepth: 0.04 });
    S.grains(sum, 0.6, { count: 120, span: 2.0, tauSpan: 0.6, fmin: 2500, fmax: 11000, dmin: 0.02, dmax: 0.16, level: 0.22 });
    S.burst(sum, 0.5, { color: 'pink', type: 'bandpass', freq: 1800, freqTo: 6000, sweep: 1.2, Q: 0.8, a: 0.3, tau: 0.4, level: 0.3 });
    S.reverb(sum, S.out, 'shimmer', 0.6);
  },
};

// ---------------------------------------------------------------- battlemage
function mageVoice(S, dest, t, { syll, style, f0, contour = 'chant', level = 1, rough = 0.1 }) {
  const { plan, end } = gibberish(S, { syll, style, rate: style === 'shout' ? 0.12 : 0.16 });
  const pitch = contour === 'shout'
    ? [[0, f0 * 1.05], [end * 0.25, f0 * 1.25], [end * 0.8, f0 * 1.1], [end, f0 * 0.85]]
    : [[0, f0], [end * 0.3, f0 * 1.18], [end * 0.6, f0 * 1.05], [end * 0.85, f0 * 1.12], [end, f0 * 0.8]];
  S.voice(dest, t, { plan, pitch, scale: S.r(0.94, 1.04), level, breath: 0.1, rough, roughRate: 31, vibrato: 5, vibDepth: 0.01 });
  return end;
}

E.en_mage_incant = {
  ...mono, cat: 'enemy', dur: 2.0, vars: 6, norm: { peak: -1.5 }, vol: -3, ref: 3.5, prio: 2, poly: 2, send: 0.4,
  desc: '전투술사 주문 영창: 창작 음소의 포먼트 음성 + 아래에 깔리는 마력 웅웅 + 잿불 지직',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.ws('tanh', 1.2), S.out);
    const end = mageVoice(S, sum, 0.02, { syll: S.rng.int(4, 6), style: 'chant', f0: S.r(118, 138), level: 0.9, rough: 0.12 });
    // arcane undertone swells under the chant
    for (const [f, l] of [[73.4, 0.16], [110, 0.1], [146.8, 0.06]]) {
      const o = S.pw('reed', f * S.j(1, 0.01), 0, end + 0.6); const g = S.g(0);
      S.lin(g.gain, 0, [[0, 0], [end * 0.8, l], [end + 0.1, l * 0.6]]); g.gain.setTargetAtTime(0, end + 0.1, 0.12);
      S.to(o, S.f('lowpass', 700, 0.7), g, sum);
    }
    S.crackle(sum, end * 0.6, { dur: end * 0.5 + 0.2, rate: 500, tau: 0.3, sustain: 0.3, hp: 1800, lp: 8000, level: 0.25 });
    S.reverb(sum, S.out, 'small', 0.35);
  },
};

E.en_mage_cast = {
  ...mono, transient: { headMs: 15, ratio: 0.86 }, cat: 'enemy', dur: 1.0, vars: 4, norm: { peak: -1 }, vol: -1, ref: 4, prio: 3, poly: 4, send: 0.35,
  desc: '전투술사 주문 발사: 잿불 휘익 + 병든 FM 지직 + 낮은 쿵 + 불티 튐',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.ws('tanh', 1.6), S.out);
    const p = S.j(1, 0.06);
    const n = S.noise('pink', 0, 0.6); const bp = S.f('bandpass', 400, 1.2); S.exp(bp.frequency, 0, [[0, 350], [0.06, 1900 * p], [0.4, 500]]);
    S.to(n, bp, S.vca(0, 1.1, 0.012, 0.09), sum);
    S.fm(sum, 0, { fc: 300 * p, fcTo: 140 * p, sweep: 0.2, ratio: 0.51, index: 5, indexTo: 0.8, type: 'sawtooth', dur: 0.4, a: 0.002, tau: 0.06, level: 0.35 });
    S.thump(sum, 0, { f0: 130, f1: 60, sweep: 0.05, tau: 0.05, level: 0.9 });
    S.burst(sum, 0, { color: 'white', type: 'highpass', freq: 3000, a: 0.0003, tau: 0.005, level: 0.7 });
    S.crackle(sum, 0.005, { dur: 0.35, rate: 1800, tau: 0.1, hp: 2200, level: 0.55 });
  },
};

E.en_mage_alert = {
  ...mono, cat: 'enemy', dur: 1.1, vars: 4, norm: { peak: -1 }, vol: -1, ref: 5, prio: 3, poly: 2, send: 0.4,
  desc: '전투술사 경보 외침: 짧고 날카로운 창작어 외침',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.ws('tanh', 1.6), S.out);
    mageVoice(S, sum, 0, { syll: S.rng.int(2, 3), style: 'shout', contour: 'shout', f0: S.r(175, 200), level: 1, rough: 0.28 });
    S.reverb(sum, S.out, 'small', 0.25);
  },
};

E.en_mage_pain = {
  ...mono, cat: 'enemy', dur: 0.55, vars: 6, norm: { peak: -1.5 }, vol: -3, ref: 3, prio: 2, poly: 2,
  desc: '전투술사 피격 신음: 짧은 "윽" 계열 발성',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.ws('tanh', 1.5), S.out);
    const p = S.j(1, 0.1);
    S.voice(sum, 0, {
      plan: [{ t: 0, dur: 0.03, kind: 's', ph: 1800, amp: 0.4 }, { t: 0.03, dur: S.r(0.14, 0.22), kind: 'v', ph: S.pick(['w', 'a', 'u']), amp: 1 }, { t: 0.25, dur: 0.1, kind: 'h', ph: 'w', amp: 0.3 }, { t: 0.35, dur: 0.05, kind: 'x' }],
      pitch: [[0, 175 * p], [0.08, 190 * p], [0.3, 130 * p]], level: 0.9, rough: 0.35, roughRate: 29, breath: 0.15,
    });
  },
};

E.en_mage_death = {
  ...mono, cat: 'enemy', dur: 1.8, vars: 3, norm: { peak: -1 }, vol: -1, ref: 4, prio: 3, poly: 2, send: 0.4,
  desc: '전투술사 사망: 꺾이는 비명 + 마지막 날숨 + 쓰러지는 몸·로브',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.ws('tanh', 1.4), S.out);
    const p = S.j(1, 0.08);
    S.voice(sum, 0, {
      plan: [{ t: 0, dur: 0.04, kind: 'h', ph: 'a', amp: 0.4 }, { t: 0.04, dur: 0.45, kind: 'v', ph: 'a', amp: 1 }, { t: 0.49, dur: 0.2, kind: 'v', ph: 'w', amp: 0.6 }, { t: 0.69, dur: 0.3, kind: 'h', ph: 'u', amp: 0.3 }, { t: 0.99, dur: 0.1, kind: 'x' }],
      pitch: [[0, 210 * p], [0.15, 235 * p], [0.6, 140 * p], [0.9, 95 * p]], level: 0.85, rough: 0.45, roughRate: 27, breath: 0.2,
    });
    // body + robe hitting stone
    S.thump(sum, 0.82, { f0: 120, f1: 55, sweep: 0.04, tau: 0.06, level: 0.8 });
    S.burst(sum, 0.82, { color: 'pink', type: 'lowpass', freq: 700, a: 0.002, tau: 0.05, level: 0.6 });
    S.burst(sum, 0.78, { color: 'pink', type: 'bandpass', freq: 1300, Q: 0.7, a: 0.04, tau: 0.08, level: 0.3 });
    S.modal(sum, 0.86, { f0: 480, dur: 0.4, level: 0.12, strike: 0.3, partials: [[1, 1, 0.12], [2.3, 0.5, 0.08], [4.1, 0.2, 0.05]] });
  },
};

export default E;
