// OWNER: duel/sound. The binding: a string of light with links of silver. Cast = lash, latch = coils
// tightening, taut = low bow tremble, release = the string goes slack.
import { crack } from '../../../audio/sounds/weapons.js';
import { swish, stroke, string, grit, glue, stone, steel, pad } from './kit.js';

const T = {};
const def = { cat: 'duel', bus: 'sfx', ch: 2, prio: 4, poly: 2, send: 0.14 };

const links = (S, dest, t, { n, gap, f = 2600, level = 0.1, close = 0 }) => { let x = t; for (let i = 0; i < n; i++) { steel(S, dest, x, { f0: f * S.r(0.82, 1.2), level: level * S.r(0.6, 1), t60: 0.09, beat: 15, strike: 0.4 }); x += gap * (1 - close * i / n) * S.r(0.8, 1.2); } return x; };

T.duel_tether_cast = {
  ...def, dur: 0.6, vars: 2, norm: { peak: -3 }, vol: -5,
  desc: '속박 사슬 던지기: 튕긴 현이 휘파람을 달고 앞으로 풀려 나간다',
  recipe(S) {
    const j = S.j(1, 0.04);
    string(S, S.out, 0, { f0: 293.7 * j, f1: 440, dur: 0.5, t60: 0.4, bright: 0.7, level: 0.75, bendTime: 0.12 });
    swish(S, S.out, 0, { dur: 0.34, speed: stroke(0.3, 0.2, 0.4), f: [700, 3000 * j], Q: 5, level: 0.4, air: 0.25, pan: [-0.5, 0.05] });
    const q = S.sp(-0.2); q.connect(S.out); links(S, q, 0.02, { n: 13, gap: 0.021, level: 0.07 });
    S.thump(S.out, 0, { f0: 180, f1: 90, sweep: 0.03, tau: 0.03, level: 0.4 });
  },
};
T.duel_tether_latch = {
  ...def, ch: 1, dur: 0.8, vars: 2, norm: { peak: -2 }, vol: -2.3, ref: 6, send: 0.2, prio: 5,
  desc: '감김: 고리들이 점점 촘촘히 감기다 꽉 — 현이 낮은 라로 당겨진다',
  recipe(S) {
    const sum = glue(S, 1.7, 0.9);
    const end = links(S, S.out, 0, { n: 9, gap: 0.03, f: 1900, level: 0.12, close: 0.75 });
    swish(S, S.out, 0, { dur: end + 0.02, speed: (u) => Math.pow(u, 1.5) * Math.min(1, (1 - u) * 20) * (0.6 + 0.4 * Math.cos(u * u * 40)), f: [500, 2400], Q: 3, level: 0.5, air: 0.3 });
    S.burst(S.out, end, { type: 'highpass', freq: 2200, tau: 0.003, a: 0.0002, level: 0.8 });
    S.thump(sum, end, { f0: 210, f1: 73, sweep: 0.035, tau: 0.06, level: 1.1, drive: 1.6 }); stone(S, sum, end, { f0: 260, level: 0.3 });
    grit(S, sum, end, { dur: 0.12, rate: 580, f: [300, 2200], level: 0.7 });
    string(S, S.out, end, { f0: 98, f1: 146.8, dur: 0.5, t60: 0.4, bright: 0.45, level: 0.7, bendTime: 0.04 });
  },
};
T.duel_tether_taut = {
  ...def, ch: 1, dur: 2, vars: 1, loop: { len: 2, mode: 'xfade', x: 0.35 }, norm: { peak: -6 }, vol: -8, ref: 5, poly: 1, prio: 5,
  desc: '팽팽함(반복): 낮게 떨리는 현과 간간이 삐걱이는 돌',
  recipe(S) {
    const D = 2.4, sum = S.g(1), v = S.g(0); S.wander(v.gain, 0, D, 0.6, 1, 14);
    const lp = S.f('lowpass', 1200, 1.2); S.wander(lp.frequency, 0, D, 900, 1900, 16);
    for (const [f, g] of [[73.5, 0.22], [146.5, 0.34], [147.5, 0.34], [220.5, 0.2], [293.5, 0.16]]) S.to(S.osc('sawtooth', f, 0, D), S.g(g), lp);
    S.to(S.am(lp, 0, D, 9.5, 0.5), v, sum);                    // the bow does not let go
    S.to(S.noise('pink', 0, D), S.f('bandpass', 1100, 2), S.g(0.1), v);
    S.to(sum, S.ws('tanh', 1.5), S.g(0.9), S.out);
    grit(S, S.out, 0, { dur: 2.3, rate: 26, env: () => 1, f: [300, 1800], d: [0.004, 0.016], level: 0.45 });
  },
};
T.duel_tether_strain = {
  ...def, ch: 1, dur: 0.6, vars: 3, norm: { peak: -3 }, vol: -5, ref: 5,
  desc: '버팀: 묶인 돌이 몸을 틀 때 현이 끼익 오른다',
  recipe(S) {
    const j = S.j(1, 0.08);
    S.creak(S.out, 0, { dur: 0.42, f0: 90 * j, f1: 170 * j, modes: [240, 520, 1100, 1900], Q: 9, level: 0.8 });
    grit(S, S.out, 0.02, { dur: 0.38, rate: 420, env: (u) => Math.sin(Math.PI * u), f: [260, 1700], level: 0.6 });
    string(S, S.out, 0, { f0: 146.8, f1: 174.6 * j, dur: 0.5, t60: 0.5, bright: 0.4, level: 0.4, bendTime: 0.2 });
  },
};
T.duel_tether_release = {
  ...def, dur: 0.9, vars: 2, norm: { peak: -3 }, vol: -7.5, send: 0.22,
  desc: '풀림: 현이 늘어지며 내려앉고 고리가 흩어진다',
  recipe(S) {
    const j = S.j(1, 0.04);
    string(S, S.out, 0, { f0: 220 * j, f1: 82, dur: 0.8, t60: 0.7, bright: 0.5, level: 0.9, bendTime: 0.13 });
    swish(S, S.out, 0, { dur: 0.35, speed: stroke(0.12, 0.1, 0.35), f: [500, 1900], Q: 3, level: 0.3, air: 0.3, pan: [0, -0.4] });
    links(S, S.out, 0.03, { n: 9, gap: 0.032, f: 2900, level: 0.055, close: -0.8 });
    pad(S, S.out, 0, { dur: 0.7, notes: [[587.3, 0.05], [880, 0.03]], env: (u) => Math.pow(1 - u, 2.5) * Math.min(1, u * 60), glide: 0.84 });
  },
};
T.duel_tether_break = {
  ...def, transient: true, ch: 1, dur: 0.9, vars: 2, norm: { peak: -1.5 }, vol: -1.5, ref: 6, send: 0.25, prio: 5,
  desc: '끊어짐: 팽팽하던 현이 터지는 딱, 채찍처럼 되돌아오는 바람',
  recipe(S) {
    const j = S.j(1, 0.05);
    crack(S, 0, { level: 1, hp: 2000, bright: 3500 * j, tau: 0.0025 });
    S.thump(S.out, 0, { f0: 240, f1: 80, sweep: 0.03, tau: 0.04, level: 0.8 });
    string(S, S.out, 0, { f0: 330 * j, f1: 70, dur: 0.7, t60: 0.35, bright: 0.8, level: 0.8, bendTime: 0.07 });
    swish(S, S.out, 0.01, { dur: 0.3, speed: stroke(0.2, 0.14, 0.35), f: [600, 3200], Q: 3, level: 0.5, air: 0.2 });
    links(S, S.out, 0.04, { n: 11, gap: 0.03, f: 2700, level: 0.08, close: -1 });
  },
};

export default T;
