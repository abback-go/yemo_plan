// OWNER: duel/sound. The binding: a string of light with links of silver. Cast = lash, latch = the first
// link bites, wind = coils tightening, lock = taut, then a low bow tremble; release = the string goes slack.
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
// Three beats: 착 (latch) … 자르르르 (wind, rising for as long as the coils run) … 꽉 (lock, on the tick the string is taut).
T.duel_tether_latch = {
  ...def, ch: 1, transient: true, dur: 0.2, vars: 3, norm: { peak: -1 }, vol: -1.5, ref: 6, send: 0.12, prio: 5, fadeOut: 0.04,
  desc: '걸림: 첫 고리가 돌을 무는 짧고 단단한 착',
  recipe(S) {
    const j = S.j(1, 0.05);
    crack(S, 0, { level: 1, hp: 2100, bright: 3800 * j, tau: 0.0022 });
    S.thump(S.out, 0, { f0: 330 * j, f1: 125, sweep: 0.018, tau: 0.02, level: 0.9, drive: 1.5 });
    stone(S, S.out, 0, { f0: 520 * j, level: 0.6, ring: 0.6 });
    steel(S, S.out, 0.0004, { f0: 1480 * j, level: 0.34, t60: 0.09, beat: 17, strike: 0.5 });
    links(S, S.out, 0.018, { n: 2, gap: 0.016, f: 2300, level: 0.16 });
  },
};
/** Played ever faster and louder while the coils run (index.js): closer rings and a higher note come from the same turn of the loop. */
T.duel_tether_wind = {
  ...def, ch: 1, dur: 1, vars: 2, loop: { len: 1, mode: 'xfade', x: 0.08 }, norm: { peak: -3 }, vol: 5, ref: 6, send: 0.1, prio: 5, poly: 1,
  desc: '감기는 줄기(반복): 고리가 하나씩 겹쳐 조이는 자르르. 감길수록 촘촘하고 높게',
  recipe(S) {
    const L = 1.12, N = 18, per = 1 / N;                     // 18 rings a turn, the loop begins and ends between two of them
    for (let i = 0; i < N + 2; i++) {
      const t = (i + 0.35) * per * S.r(0.985, 1.015); if (t > L - 0.03) break;
      steel(S, S.out, t, { f0: 1750 * S.r(0.9, 1.12), level: 0.3 * S.r(0.7, 1), t60: 0.075, beat: 15, strike: 0.5 });
      S.thump(S.out, t, { f0: 420, f1: 230, sweep: 0.01, tau: 0.009, level: 0.32 });
    }
    S.to(S.am(S.noise('white', 0, L), 0, L, N, 0.8, 'triangle'), S.f('bandpass', 1300, 3.2), S.g(0.5), S.out);
    S.to(S.osc('sawtooth', 146.8, 0, L), S.f('bandpass', 880, 2), S.g(0.16), S.out);
  },
};
T.duel_tether_lock = {
  ...def, ch: 1, transient: true, dur: 1, vars: 2, norm: { peak: -1 }, vol: 2.5, ref: 7, send: 0.24, prio: 6,
  desc: '조임: 줄기가 한꺼번에 꽉 물린다 — 낮은 쿵, 현이 라로 당겨지고 돌이 눌려 삐걱인다',
  recipe(S) {
    const j = S.j(1, 0.04), sum = glue(S, 2.2, 0.9);
    crack(S, 0, { level: 0.9, hp: 1500, bright: 2600 * j, tau: 0.003 });
    S.burst(S.out, 0, { color: 'white', type: 'lowpass', freq: 1900 * j, Q: 0.7, a: 0.0001, tau: 0.0055, level: 1.5 });    // the bite is the loudest thing in it, and at once
    S.thump(S.out, 0, { f0: 420 * j, f1: 120, sweep: 0.012, tau: 0.009, level: 1.1, drive: 1.6, a: 0.0002 });
    S.thump(sum, 0, { f0: 190 * j, f1: 58, sweep: 0.03, tau: 0.055, level: 0.55, drive: 1.4, a: 0.0006 });
    stone(S, sum, 0, { f0: 240 * j, level: 1, ring: 1 });
    links(S, S.out, 0, { n: 4, gap: 0.006, f: 2500, level: 0.16 });
    grit(S, sum, 0.001, { dur: 0.17, rate: (u) => 900 * (1 - u) + 160, env: (u) => 1 - u, f: [280, 2300], d: [0.002, 0.01], level: 0.9 });
    string(S, S.out, 0, { f0: 98, f1: 146.8, dur: 0.85, t60: 0.6, bright: 0.55, level: 0.7, bendTime: 0.045 });
    string(S, S.out, 0.003, { f0: 196, f1: 293.7, dur: 0.6, t60: 0.4, bright: 0.7, level: 0.4, bendTime: 0.045 });
    S.creak(sum, 0.05, { dur: 0.2, f0: 120 * j, f1: 64, modes: [260, 560, 1150, 1900], Q: 9, level: 0.45 });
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
