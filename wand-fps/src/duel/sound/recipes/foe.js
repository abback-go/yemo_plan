// OWNER: duel/sound. The Sentinel in the duel. All mono and placed in the hall by the engine.
// A tell never sounds like the blow it announces: tells rise and grind, blows fall and push air.
// Each tell opens with a stroke of its own in the first 50 ms, so it is known before it has grown loud.
import { crack } from '../../../audio/sounds/weapons.js';
import { glue, stone, steel, grit, pebbles, swish, stroke, curve } from './kit.js';

const F = {};
const foe = { cat: 'duel', bus: 'sfx', ch: 1, ref: 5, rolloff: 0.8, send: 0.22, prio: 5, poly: 3 };

/** Chest of stone: a slow rattle of the lowest modes, shaped like a breath. */
function chest(S, dest, t, { dur, f0 = 62, f1 = 80, level = 1, env = (u) => Math.sin(Math.PI * u), open = [260, 620] }) {
  const src = S.pw('glottal', f0, t, dur), n = 64, v = S.g(0);
  curve(src.frequency, t, dur, (u) => f0 + (f1 - f0) * u, n); curve(v.gain, t, dur, (u) => env(u) * level);
  const rough = S.am(src, t, dur, 27, 0.75, 'triangle'), a = S.f('bandpass', open[0], 2.2), b = S.f('bandpass', open[1], 3), c = S.f('lowpass', 150, 0.8);
  const bg = S.g(1.3), cg = S.g(0.3), ag = S.g(1.6); rough.connect(a); rough.connect(b); rough.connect(c); S.to(a, ag, v); S.to(b, bg, v); S.to(c, cg, v); v.connect(dest);
}

// ---------------------------------------------------------------- tells
F.duel_tell_dash = {
  ...foe, dur: 0.75, vars: 2, norm: { peak: -2 }, vol: -6, prio: 6,
  desc: '예고 — 돌진: 뒷발이 바닥을 파고들고 몸이 가라앉는 갈림, 차오르는 숨',
  recipe(S) {
    const sum = glue(S, 1.8, 0.9), T = 0.55;
    grit(S, sum, 0, { dur: T, rate: (u) => 250 + 1500 * u * u, env: (u) => 0.25 + 0.6 * u * u, f: [180, 1100], d: [0.003, 0.014], level: 0.85, drift: 0.5 });
    chest(S, sum, 0, { dur: T + 0.05, f0: 52, f1: 138, level: 1.7, open: [380, 1050], env: (u) => Math.pow(u, 1.3) * Math.min(1, (1 - u) * 12) });
    S.thump(sum, 0.01, { f0: 110, f1: 58, sweep: 0.04, tau: 0.05, level: 0.8 }); stone(S, sum, 0.01, { f0: 230, level: 0.3 });
  },
};
F.duel_tell_combo = {
  ...foe, dur: 0.6, vars: 2, norm: { peak: -2 }, vol: -3, prio: 6,
  desc: '예고 — 연격: 돌칼을 끌어 올리는 쇳돌 마찰, 짧게 걸리는 소리',
  recipe(S) {
    const sum = glue(S, 1.6, 0.9), T = 0.4, n = S.noise('white', 0, T), v = S.g(0);
    curve(v.gain, 0, T, (u) => (0.3 * Math.exp(-u * 9) + Math.pow(u, 0.8)) * Math.min(1, u * 60, (1 - u) * 14));      // the stone blade comes off the floor with a jerk
    for (const [f, q, g] of [[620, 24, 1.8], [1010, 26, 1.6], [1640, 30, 1.2], [2710, 30, 0.6]]) { const bp = S.f('bandpass', f, q), gg = S.g(g * 2.2); S.exp(bp.frequency, 0, [[0, f], [T, f * 1.6]]); S.to(n, bp, gg, v); }
    S.to(S.am(v, 0, T, 46, 0.6, 'triangle'), sum);
    grit(S, sum, 0, { dur: T, rate: 900, env: (u) => u, f: [500, 2600], d: [0.002, 0.006], level: 0.4, drift: 0.7 });
    chest(S, sum, 0.04, { dur: 0.34, f0: 74, f1: 88, level: 0.28 });
    steel(S, sum, 0, { f0: 345, level: 0.1, t60: 0.12, strike: 0.5 }); S.thump(sum, 0, { f0: 210, f1: 120, sweep: 0.015, tau: 0.02, level: 0.45 });
    steel(S, sum, T, { f0: 290, level: 0.12, t60: 0.2, beat: 11, strike: 0.5 }); S.thump(sum, T, { f0: 170, f1: 90, sweep: 0.02, tau: 0.03, level: 0.5 });
  },
};
F.duel_tell_shards = {
  ...foe, dur: 0.8, vars: 2, norm: { peak: -2 }, vol: -4, prio: 6,
  desc: '예고 — 파편: 바닥이 우르르 울며 돌판에 금이 간다',
  recipe(S) {
    // paving stones chattering in their bed, faster and faster, over a low roll
    const sum = glue(S, 2, 0.9), T = 0.6, n = S.noise('brown', 0, T + 0.05), lp = S.f('lowpass', 150, 1.4), v = S.g(0);
    curve(v.gain, 0, T, (u) => 1.1 * Math.pow(u, 0.9) * Math.min(1, (1 - u) * 10)); S.to(S.am(n, 0, T, 17, 0.6), lp, v, sum);
    // the first slab jumps: two knocks, short-long
    for (const [t, k] of [[0, 1], [0.052, 0.7]]) { stone(S, sum, t, { f0: 560 * S.r(0.95, 1.05), level: 0.75 * k }); S.thump(sum, t, { f0: 190, f1: 95, sweep: 0.02, tau: 0.03, level: 0.7 * k }); }
    for (let t = 0.11, i = 0; t < T; i++) { const u = t / T, k = (i & 1 ? 0.6 : 1) * (0.25 + 0.75 * u); stone(S, sum, t, { f0: (i % 3 === 0 ? 610 : i % 3 === 1 ? 830 : 470) * S.r(0.93, 1.07), level: 0.5 * k, ring: 0.8 }); S.burst(sum, t, { type: 'highpass', freq: 2100, tau: 0.002, a: 0.0002, level: 0.4 * k }); t += (0.085 - 0.05 * u) * S.r(0.85, 1.15); }
    grit(S, sum, 0.2, { dur: T - 0.2, rate: (u) => 120 + 700 * u, env: (u) => 0.1 + 0.9 * u * u, f: [500, 2600], d: [0.002, 0.008], level: 0.6 });
  },
};
F.duel_tell_beam = {
  ...foe, dur: 1.15, vars: 1, norm: { peak: -3 }, vol: -6, prio: 7, fadeOut: 0.08,
  desc: '예고 — 광선: 가슴의 등불이 차오르는 빈 관 소리, 반음씩 조여 오른다',
  recipe(S) {
    const T = 0.9, D = 1.12, v = S.g(0), lp = S.f('lowpass', 500, 3); S.exp(lp.frequency, 0, [[0, 300], [T, 3000]]);
    curve(v.gain, 0, D, (u) => { const x = u * D; return 0.75 * Math.pow(Math.min(1, x / T), 1.4) * (x > T ? Math.max(0, 1 - (x - T) / 0.2) : 1); });
    for (const [f, g] of [[110, 0.4], [116.5, 0.4], [165, 0.26], [233, 0.16]]) { const o = S.pw('hollow', f, 0, D); curve(o.frequency, 0, D, (u) => f * Math.pow(2, 1.25 * Math.pow(Math.min(1, u * D / T), 1.7))); S.to(o, S.g(g), lp); }
    const m = S.g(0.6), o = S.osc('sine', 6, 0, D), d = S.g(0.4); S.exp(o.frequency, 0, [[0, 6], [T, 31]]); S.to(o, d, m.gain); S.to(lp, m, v, S.out);   // faster and faster flutter
    grit(S, S.out, 0, { dur: T, rate: (u) => 40 + 420 * u, env: (u) => 0.15 + 0.5 * u, f: [400, 2600], level: 0.45 });
    // the lantern catches: one hollow note a semitone under the chord, then the chord climbs out of it
    for (const [f, a, tau] of [[220, 0.3, 0.16], [311, 0.2, 0.12], [663, 0.09, 0.06]]) { const o = S.pw('hollow', f, 0, 0.8), e = S.g(0); S.perc(e.gain, 0, a, 0.006, tau); S.to(o, e, S.out); }
    S.to(S.noise('white', 0, D), S.f('bandpass', 2400, 3), S.g(0.14), v);
  },
};

// ---------------------------------------------------------------- blows
F.duel_foe_swing = {
  ...foe, dur: 0.62, vars: 4, norm: { peak: -2 }, vol: -5, send: 0.16, prio: 6,
  desc: '돌칼 휘두름: 문짝만 한 날이 미는 무거운 바람',
  recipe(S) {
    const j = S.j(1, 0.07), sum = glue(S, 1.8, 0.9);
    swish(S, sum, 0, { dur: 0.58, speed: stroke(0.2, 0.13, 0.26), f: [48, 230 * j], Q: 1.3, level: 1.2, air: 0.8, color: 'pink' });
    const beat = S.g(1); S.to(S.am(beat, 0, 0.6, 22 * j, 0.85), sum);
    swish(S, beat, 0, { dur: 0.58, speed: stroke(0.24, 0.15, 0.32), f: [150, 760 * j], Q: 2.8, level: 2.1, air: 0.7 });
    S.thump(sum, 0.07, { f0: 96, f1: 46, sweep: 0.1, tau: 0.08, level: 0.45, a: 0.025 });
    grit(S, sum, 0.02, { dur: 0.3, rate: 300, env: (u) => Math.sin(Math.PI * u), f: [300, 1500], level: 0.4 });
  },
};
F.duel_foe_rush = {
  ...foe, dur: 0.9, vars: 2, norm: { peak: -1.5 }, vol: -4, send: 0.2, prio: 6,
  desc: '돌진: 바닥을 박차는 쿵, 벨 때까지 커지는 덩어리의 바람과 긁힘 (타격에서 끊긴다)',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 2, 0.9);
    S.thump(sum, 0, { f0: 125 * j, f1: 40, sweep: 0.07, tau: 0.1, level: 0.94, drive: 1.6 }); stone(S, sum, 0, { f0: 190 * j, level: 0.58 });
    swish(S, sum, 0, { dur: 0.8, speed: stroke(0.5, 0.36, 0.3), f: [60, 520 * j], Q: 1, level: 1.7, air: 0.9, color: 'pink' });
    grit(S, sum, 0.01, { dur: 0.55, rate: (u) => 600 * (1 - u) + 200, env: (u) => 0.45 + 0.55 * Math.pow(1 - u, 2), f: [220, 1900], d: [0.003, 0.012], level: 0.8 });
  },
};
F.duel_foe_slam = {
  ...foe, transient: true, dur: 1.5, vars: 3, norm: { peak: -1 }, vol: -3, ref: 6, send: 0.3, prio: 6,
  desc: '돌칼이 바닥을 침: 깊은 쿵, 깨진 판석이 튄다',
  recipe(S) {
    const j = S.j(1, 0.06), sum = glue(S, 2.2, 0.88);
    S.burst(S.out, 0, { type: 'highpass', freq: 1300, tau: 0.004, a: 0.0002, level: 0.8 });
    S.thump(sum, 0, { f0: 130 * j, f1: 37, sweep: 0.09, tau: 0.16, level: 0.86, drive: 2 }); stone(S, sum, 0, { f0: 150 * j, level: 0.8, ring: 1.5 }); stone(S, sum, 0.004, { f0: 410 * j, level: 0.85, ring: 1.2 });
    grit(S, sum, 0.003, { dur: 0.32, rate: (u) => 960 * (1 - u) + 150, env: (u) => Math.pow(1 - u, 1.4), f: [300, 3200], d: [0.003, 0.012], level: 1.7 });
    pebbles(S, S.out, 0.08, { count: 14, span: [0.08, 0.6], size: [0.3, 0.9], level: 0.24 });
  },
};
F.duel_foe_step = {
  ...foe, dur: 0.6, vars: 5, norm: { peak: -1.5 }, vol: -4.5, ref: 4, send: 0.18, prio: 3, poly: 4,
  desc: '돌 발걸음: 판석을 누르는 둔한 쿵과 발목의 갈림',
  recipe(S) {
    const j = S.j(1, 0.09), sum = glue(S, 1.7, 0.9);
    S.thump(sum, 0.004, { f0: 105 * j, f1: 48, sweep: 0.05, tau: 0.06, level: 0.62, a: 0.002, drive: 1.3 }); stone(S, sum, 0.004, { f0: 185 * j, level: 0.55, bright: 0.8 }); stone(S, sum, 0.006, { f0: 520 * j, level: 0.5, ring: 0.8 });
    S.burst(sum, 0.004, { color: 'pink', freq: 820 * j, Q: 0.8, a: 0.001, tau: 0.02, level: 1 });
    grit(S, sum, 0.03, { dur: 0.19, rate: 520, env: (u) => Math.sin(Math.PI * u) ** 0.7, f: [350, 2300], d: [0.002, 0.008], level: 0.85 });
  },
};
F.duel_foe_flinch = {
  ...foe, dur: 0.6, vars: 4, norm: { peak: -2 }, vol: -7, prio: 5,
  desc: '움찔: 돌가슴이 갈리며 짧게 내뱉는 신음',
  recipe(S) {
    const j = S.j(1, 0.08), sum = glue(S, 1.7, 0.9);
    chest(S, sum, 0.045, { dur: 0.32, f0: 108 * j, f1: 64 * j, level: 1.9, env: (u) => Math.min(1, u * 9) * Math.pow(1 - u, 0.9), open: [390 * j, 880 * j] });
    grit(S, sum, 0.04, { dur: 0.28, rate: 900, env: (u) => Math.min(1, u * 6) * (1 - u), f: [400, 2400], d: [0.002, 0.008], level: 0.7, drift: -0.7 });
  },
};
F.duel_foe_stagger = {
  ...foe, dur: 1.7, vars: 2, norm: { peak: -1.5 }, vol: -3.5, send: 0.28, prio: 6,
  desc: '무너진 자세: 길게 꺾이는 돌 신음, 비틀대는 두 발, 쏟아지는 가루',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 2, 0.9);
    chest(S, sum, 0, { dur: 0.95, f0: 112 * j, f1: 47, level: 1.9, env: (u) => Math.min(1, u * 14) * Math.pow(1 - u, 0.8), open: [420, 1050] });
    S.creak(sum, 0.03, { dur: 0.7, f0: 38, f1: 72, modes: [240, 520, 1080, 1900], Q: 8, level: 1.2 });
    for (const [t, g] of [[0.2, 0.9], [0.52, 1]]) { S.thump(sum, t, { f0: 112, f1: 45, sweep: 0.05, tau: 0.07, level: 0.75 * g }); stone(S, sum, t, { f0: 185 * S.j(1, 0.1), level: 0.4 * g }); stone(S, sum, t + 0.002, { f0: 480 * S.j(1, 0.1), level: 0.5 * g }); }
    grit(S, sum, 0, { dur: 1, rate: (u) => 700 * (1 - u) + 90, env: (u) => 1 - 0.8 * u, f: [300, 2600], level: 1.2 });
    pebbles(S, S.out, 0.1, { count: 14, span: [0.05, 0.9], size: [0.2, 0.6], level: 0.2 });
  },
};
F.duel_foe_rise = {
  ...foe, dur: 0.8, vars: 2, norm: { peak: -2.5 }, vol: -8, prio: 4,
  desc: '다시 일어섬: 관절이 차례로 맞물리는 돌 갈림',
  recipe(S) {
    const j = S.j(1, 0.06), sum = glue(S, 1.7, 0.9);
    grit(S, sum, 0, { dur: 0.6, rate: 800, env: (u) => Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(u * 26)), f: [200, 1500], d: [0.003, 0.014], level: 0.9, drift: 0.7 });
    chest(S, sum, 0.05, { dur: 0.5, f0: 56 * j, f1: 74 * j, level: 0.5 });
    [0.12, 0.3, 0.5].forEach((t, i) => stone(S, sum, t, { f0: (210 + i * 40) * j, level: 0.24 + i * 0.05 }));
  },
};
// ---------------------------------------------------------------- shards
F.duel_foe_rip = {
  ...foe, transient: true, dur: 1, vars: 2, norm: { peak: -1.5 }, vol: -4, ref: 6, send: 0.26,
  desc: '돌판 뜯기: 손이 바닥을 움켜쥐고 뿌리째 뽑는다',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 2, 0.9);
    S.thump(sum, 0, { f0: 140 * j, f1: 60, sweep: 0.04, tau: 0.045, level: 0.6 }); stone(S, sum, 0, { f0: 330 * j, level: 0.35, ring: 0.7 });
    S.creak(sum, 0.01, { dur: 0.1, f0: 60, f1: 190, modes: [310, 690, 1450, 2300], Q: 7, level: 0.9 });                 // the bed holds
    [0.085, 0.12, 0.16].forEach((t, i) => { S.burst(S.out, t, { type: 'highpass', freq: 1700, tau: 0.004, a: 0.0002, level: 0.85 - i * 0.15 }); stone(S, sum, t, { f0: (260 + i * 130) * j, level: 0.72 - i * 0.12, ring: 1.3 }); });
    S.thump(sum, 0.085, { f0: 150 * j, f1: 52, sweep: 0.05, tau: 0.06, level: 0.7, drive: 1.5 });
    grit(S, sum, 0.085, { dur: 0.42, rate: (u) => 1200 * (1 - u) + 200, env: (u) => Math.pow(1 - u, 0.9), f: [420, 3000], d: [0.002, 0.009], level: 1.4, drift: 0.8 });
    pebbles(S, S.out, 0.14, { count: 18, span: [0.04, 0.6], size: [0.2, 0.55], level: 0.26 });
  },
};
F.duel_foe_throw = {
  ...foe, dur: 0.55, vars: 3, norm: { peak: -2.5 }, vol: -4, ref: 6, send: 0.18, poly: 5,
  desc: '파편 던지기: 짧게 채는 바람, 돌면서 날아오는 윙윙',
  recipe(S) {
    const j = S.j(1, 0.08);
    swish(S, S.out, 0, { dur: 0.4, speed: stroke(0.15, 0.1, 0.3), f: [180, 900 * j], Q: 1.8, level: 1.1, air: 0.8 });
    S.thump(S.out, 0, { f0: 150, f1: 70, sweep: 0.03, tau: 0.035, level: 0.6 });
    stone(S, S.out, 0.002, { f0: 460 * j, level: 0.18 });
  },
};
F.duel_shard_fly = {
  ...foe, dur: 0.6, vars: 2, loop: { len: 0.6, mode: 'xfade', x: 0.12 }, norm: { peak: -5 }, vol: -8, ref: 3.2, rolloff: 1.1, send: 0.1, prio: 4, poly: 6,
  desc: '파편 비행(반복): 모난 돌이 돌며 공기를 씹는 소리',
  recipe(S, v) {
    const L = 0.75, r = v ? 21.6667 : 26.6667, m = S.g(0.5), d = S.g(0.5); S.to(S.osc('triangle', r, 0, L), d, m.gain); m.connect(S.out);
    S.to(S.noise('white', 0, L), S.f('bandpass', 760, 2.4), S.g(1.2), m); S.to(S.noise('pink', 0, L), S.f('bandpass', 230, 1.2), S.g(1), m);
  },
};
F.duel_shard_break = {
  ...foe, transient: true, dur: 1, vars: 3, norm: { peak: -1.5 }, vol: -2.7, ref: 6, send: 0.28, prio: 4, poly: 4,
  desc: '파편이 벽·바닥에 깨짐',
  recipe(S) {
    const j = S.j(1, 0.08), sum = glue(S, 1.8, 0.88);
    S.burst(S.out, 0, { type: 'highpass', freq: 1700, tau: 0.003, a: 0.0002, level: 0.8 }); S.thump(sum, 0, { f0: 190 * j, f1: 90, sweep: 0.03, tau: 0.028, level: 0.45 }); stone(S, sum, 0, { f0: 460 * j, level: 0.8 }); stone(S, sum, 0.011, { f0: 730 * j, level: 0.45 });
    grit(S, sum, 0.002, { dur: 0.09, rate: 900, env: (u) => Math.pow(1 - u, 1.6), f: [700, 4200], d: [0.001, 0.005], level: 0.9 }); pebbles(S, S.out, 0.015, { count: 30, span: [0.01, 0.4], size: [0.16, 0.5], level: 0.5 });
  },
};
// ---------------------------------------------------------------- beam
F.duel_foe_beam = {
  ...foe, dur: 1.6, vars: 1, loop: { len: 1.6, mode: 'xfade', x: 0.3 }, norm: { peak: -3 }, vol: -4.5, ref: 7, rolloff: 0.6, send: 0.2, prio: 7, poly: 1,
  desc: '광선(반복): 갈라진 저음과 마른 불꽃의 쇄도',
  recipe(S) {
    const D = 1.95, sum = S.g(1), lp = S.f('lowpass', 1500, 0.8);
    for (const [f, g] of [[55, 0.5], [110.625, 0.34], [116.875, 0.3], [165, 0.2]]) S.to(S.osc('sawtooth', f, 0, D), S.g(g), lp);
    S.to(S.am(lp, 0, D, 30, 0.7), sum);
    const v = S.g(0); S.wander(v.gain, 0, D, 0.16, 0.34, 24); S.to(S.noise('white', 0, D), S.f('bandpass', 1900, 0.9), v, sum);
    S.to(S.noise('pink', 0, D), S.f('lowpass', 300, 1), S.g(0.35), sum);
    S.to(sum, S.ws('tanh', 2.2), S.g(0.8), S.out);
    S.crackle(S.out, 0, { dur: 1.9, rate: 130, sustain: 1, hp: 1800, lp: 8000, level: 0.35 });
  },
};
F.duel_foe_beam_fire = {
  ...foe, transient: true, dur: 0.8, vars: 1, norm: { peak: -1.5 }, vol: -3, ref: 7, send: 0.3, prio: 7,
  desc: '광선 발사: 빈 관이 터지는 첫 파열',
  recipe(S) {
    const sum = glue(S, 2, 0.88); crack(S, 0, { level: 0.8, hp: 1500, bright: 2600, tau: 0.004 });
    S.thump(sum, 0, { f0: 170, f1: 50, sweep: 0.08, tau: 0.08, level: 0.75, drive: 2 }); S.burst(sum, 0, { freq: 3200, freqTo: 700, sweep: 0.25, Q: 0.8, tau: 0.13, level: 2.6 });
    const o = S.osc('sawtooth', 466, 0, 0.5), v = S.g(0); S.exp(o.frequency, 0, [[0, 466], [0.12, 233], [0.45, 116]]); S.perc(v.gain, 0, 0.9, 0.002, 0.12); S.to(S.am(o, 0, 0.5, 57, 0.8), S.f('bandpass', 1100, 0.8), v, sum);     // the held note breaks
  },
};
F.duel_foe_beam_end = {
  ...foe, dur: 1, vars: 1, norm: { peak: -3 }, vol: -9, ref: 6, send: 0.3, prio: 4,
  desc: '광선 꺼짐: 관에서 빠지는 바람과 식는 돌',
  recipe(S) {
    swish(S, S.out, 0, { dur: 0.7, speed: (u) => Math.pow(1 - u, 1.6) * Math.min(1, u * 40), f: [120, 900], Q: 1.4, level: 1, air: 0.8 });
    S.crackle(S.out, 0.1, { dur: 0.8, rate: 60, tau: 0.4, hp: 900, lp: 5000, level: 0.5, click: 0.0012 });
  },
};
// ---------------------------------------------------------------- the end
F.duel_foe_break = {
  ...foe, transient: true, dur: 1.1, vars: 1, norm: { peak: -1.5 }, vol: -3, ref: 8, send: 0.3, prio: 9, poly: 1, steady: true,
  desc: '마지막 타격: 금이 온몸으로 달리고 돌 신음이 꺼져 내려간다 (산산조각 나는 순간 끊긴다)',
  recipe(S) {
    const sum = glue(S, 2.2, 0.9);
    crack(S, 0, { level: 0.9, hp: 1500, bright: 2800, tau: 0.004 }); S.thump(sum, 0, { f0: 170, f1: 60, sweep: 0.05, tau: 0.06, level: 0.7 }); stone(S, sum, 0, { f0: 260, level: 0.7 });
    chest(S, sum, 0.05, { dur: 1, f0: 104, f1: 36, level: 1.7, env: (u) => Math.min(1, u * 10) * Math.pow(1 - u, 0.5), open: [420, 980] });
    for (let t = 0.09, i = 0; t < 0.8; i++) { stone(S, sum, t, { f0: S.r(420, 900), level: 0.22 + 0.4 * t, ring: 0.8 }); S.burst(sum, t, { type: 'highpass', freq: 1900, tau: 0.003, a: 0.0002, level: 0.3 + 0.5 * t }); t += (0.1 - 0.07 * t / 0.8) * S.r(0.7, 1.3); }     // cracks, faster and faster
    grit(S, sum, 0.05, { dur: 0.95, rate: (u) => 250 + 1500 * u, env: (u) => 0.25 + 0.75 * u, f: [300, 2600], d: [0.002, 0.01], level: 0.9 });
    const lamp = S.osc('sine', 330, 0.1, 0.95), lv = S.g(0); S.exp(lamp.frequency, 0.1, [[0, 330], [0.9, 98]]); S.lin(lv.gain, 0.1, [[0, 0], [0.1, 0.16], [0.9, 0]]); S.to(S.am(lamp, 0.1, 0.95, 13, 0.6), lv, S.out);   // the lantern goes out
  },
};
F.duel_foe_collapse = {
  ...foe, transient: true, dur: 3.6, vars: 1, norm: { peak: -1 }, vol: -1.5, ref: 8, send: 0.35, prio: 9, poly: 1, fadeOut: 0.5, steady: true,
  desc: '산산조각: 몸통이 통째로 터지고, 돌덩이가 쓸려 내린 뒤 가루가 흐른다 (떨어지는 덩어리는 duel_foe_chunk가 실제로 닿을 때 낸다)',
  recipe(S) {
    const sum = glue(S, 2.4, 0.88);
    crack(S, 0, { level: 1, hp: 1200, bright: 2400, tau: 0.005 });
    S.thump(sum, 0, { f0: 140, f1: 38, sweep: 0.12, tau: 0.2, level: 1.05, drive: 2 }); stone(S, sum, 0, { f0: 150, level: 0.6, ring: 1.8 }); stone(S, sum, 0.012, { f0: 330, level: 0.7, ring: 1.5 }); stone(S, sum, 0.05, { f0: 240, level: 0.5, ring: 1.5 });
    S.burst(sum, 0, { color: 'pink', type: 'lowpass', freq: 3400, freqTo: 700, sweep: 0.25, tau: 0.11, level: 1.6 });
    grit(S, sum, 0.004, { dur: 0.75, rate: (u) => 1500 * (1 - u) + 160, env: (u) => Math.pow(1 - u, 1.2), f: [220, 3000], d: [0.003, 0.014], level: 1.5 });
    pebbles(S, S.out, 0.1, { count: 60, span: [0, 1.7], size: [0.25, 0.9], level: 0.34 });
    const n = S.noise('pink', 0.3, 3.2), v = S.g(0); S.lin(v.gain, 0.3, [[0, 0], [0.3, 0.32], [1.3, 0.15], [3.1, 0]]); S.to(n, S.f('bandpass', 1500, 0.5), v, S.out);     // dust settles
  },
};
F.duel_foe_chunk = {
  ...foe, transient: true, dur: 0.55, vars: 5, norm: { peak: -1.5 }, vol: -2.5, ref: 6, send: 0.24, prio: 4, poly: 6,
  desc: '몸에서 떨어진 돌덩이가 바닥에 닿음',
  recipe(S) {
    const j = S.j(1, 0.16), sum = glue(S, 1.8, 0.9);
    S.thump(sum, 0, { f0: 120 * j, f1: 55, sweep: 0.05, tau: 0.055, level: 0.7 }); stone(S, sum, 0, { f0: 210 * j, level: 0.7, ring: 1.2 }); stone(S, sum, 0.003, { f0: 560 * j, level: 0.45 });
    S.burst(sum, 0, { color: 'pink', freq: 900, Q: 0.7, a: 0.0005, tau: 0.014, level: 0.9 });
    grit(S, sum, 0.01, { dur: 0.16, rate: 600, env: (u) => Math.pow(1 - u, 1.4), f: [350, 2600], d: [0.002, 0.009], level: 0.8 });
    pebbles(S, S.out, 0.03, { count: 5, span: [0.02, 0.2], size: [0.2, 0.45], level: 0.2 });
  },
};

export default F;
