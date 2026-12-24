// OWNER: duel/sound. Steel, light and stone meeting. Every hit = click of the edge (< 3 ms) +
// weight (thump, 50 to 130 Hz) + the material breaking (grit, stone modes) + pieces falling.
import { crack } from '../../../audio/sounds/weapons.js';
import { glue, stone, steel, clash, grit, pebbles, swish, stroke } from './kit.js';

const H = {};
const hit = { cat: 'duel', bus: 'sfx', ch: 2, transient: true, prio: 5, poly: 4, send: 0.16 };

H.duel_hit = {
  ...hit, dur: 0.85, vars: 4, norm: { peak: -1.5 }, vol: -2,
  desc: '베기 적중: 날이 돌을 물고 지나가는 짧은 파쇄, 묵직한 툭, 떨어지는 조각',
  recipe(S) {
    const j = S.j(1, 0.07), sum = glue(S, 1.8, 0.85);
    crack(S, 0, { level: 0.85, hp: 2200, bright: 3900 * j, tau: 0.002 });
    S.thump(sum, 0, { f0: 175 * j, f1: 62, sweep: 0.045, tau: 0.045, level: 0.72, drive: 1.6 });
    stone(S, sum, 0.001, { f0: 330 * j, level: 0.6, ring: 1.1 });
    grit(S, sum, 0.002, { dur: 0.13, rate: (u) => 1080 * (1 - u) + 200, env: (u) => Math.pow(1 - u, 1.3), f: [420, 4200], d: [0.0015, 0.008], level: 1.3 });
    const q = S.sp(-0.1); q.connect(S.out);
    steel(S, q, 0.001, { f0: 690 * j, level: 0.12, t60: 0.34, beat: 5, strike: 0.2 });                     // the blade answers
    pebbles(S, S.out, 0.05, { count: 9, span: [0.05, 0.3], size: [0.2, 0.5], level: 0.13 });
  },
};
H.duel_hit_heavy = {
  ...hit, dur: 1.1, vars: 4, norm: { peak: -1 }, vol: -2.5, send: 0.2,
  desc: '되베기 적중: 더 깊이 물린다 — 두 겹 충격, 뜯겨 나가는 돌판',
  recipe(S) {
    const j = S.j(1, 0.06), sum = glue(S, 2.2, 0.85);
    crack(S, 0, { level: 1, hp: 1800, bright: 3300 * j, tau: 0.0028 });
    S.thump(sum, 0, { f0: 190 * j, f1: 48, sweep: 0.06, tau: 0.075, level: 0.9, drive: 2 });
    S.thump(sum, 0.034, { f0: 150 * j, f1: 66, sweep: 0.04, tau: 0.04, level: 0.5 });
    stone(S, sum, 0.001, { f0: 235 * j, level: 0.62, ring: 1.5 }); stone(S, sum, 0.036, { f0: 390 * j, level: 0.42 });
    grit(S, sum, 0.002, { dur: 0.22, rate: (u) => 1170 * (1 - u) + 260, env: (u) => Math.pow(1 - u, 1.2), f: [300, 3600], d: [0.002, 0.012], level: 1.5 });
    steel(S, S.out, 0.001, { f0: 600 * j, level: 0.075, t60: 0.42, beat: 4, strike: 0.2 });
    pebbles(S, S.out, 0.06, { count: 15, span: [0.06, 0.45], size: [0.25, 0.75], level: 0.18 });
  },
};
H.duel_hit_thrust = {
  ...hit, dur: 1.5, vars: 3, norm: { peak: -1 }, vol: -0.5, send: 0.24, prio: 6,
  desc: '관통: 표면이 터지고(쿵), 날이 속을 갈고 들어가, 등 뒤로 조각이 쏟아진다',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 2.6, 0.85);
    // 1. the skin breaks
    crack(S, 0, { level: 1.15, hp: 1500, bright: 2900 * j, tau: 0.003 });
    S.thump(sum, 0, { f0: 210 * j, f1: 41, sweep: 0.085, tau: 0.09, level: 0.9, drive: 2.4 });
    stone(S, sum, 0.0005, { f0: 190 * j, level: 0.65, ring: 1.7 });
    // 2. steel grinds through: a rising scrape inside the block
    grit(S, sum, 0.008, { dur: 0.1, rate: 1710, env: (u) => 0.5 + 0.5 * u, f: [500, 2600], d: [0.0015, 0.005], Q: 5, level: 0.9, drift: 0.8 });
    const n = S.noise('white', 0.006, 0.12), bp = S.f('bandpass', 1500, 4), v = S.g(0);
    S.exp(bp.frequency, 0.006, [[0, 1300 * j], [0.1, 2700 * j]]); S.ahr(v.gain, 0.006, 0.8, 0.01, 0.075, 0.012); S.to(n, bp, v, sum);
    // 3. out through the back
    S.thump(sum, 0.105, { f0: 150 * j, f1: 52, sweep: 0.05, tau: 0.08, level: 0.85, drive: 1.5 });
    stone(S, sum, 0.105, { f0: 320 * j, level: 0.6, ring: 1.3 });
    S.burst(S.out, 0.105, { type: 'highpass', freq: 2000, tau: 0.005, level: 0.45 });
    grit(S, sum, 0.108, { dur: 0.28, rate: (u) => 990 * (1 - u) + 200, env: (u) => Math.pow(1 - u, 1.4), f: [260, 3200], d: [0.002, 0.014], level: 1.4 });
    pebbles(S, S.out, 0.12, { count: 24, span: [0.05, 0.65], size: [0.25, 0.95], level: 0.2 });
    steel(S, S.out, 0.004, { f0: 455 * j, level: 0.07, t60: 0.6, beat: 3, strike: 0 });
  },
};
H.duel_hit_light = {
  ...hit, dur: 0.95, vars: 3, norm: { peak: -1.5 }, vol: -2.3, ref: 6, send: 0.25,
  desc: '검광 적중: 유리날이 돌에 박혀 부서지는 밝은 파열과 낮은 충격',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 1.8, 0.85);
    crack(S, 0, { level: 0.9, hp: 3000, bright: 5200 * j, tau: 0.0025 });
    S.thump(sum, 0, { f0: 160 * j, f1: 55, sweep: 0.05, tau: 0.05, level: 0.7, drive: 1.6 });
    stone(S, sum, 0.001, { f0: 270 * j, level: 0.45 });
    grit(S, sum, 0.002, { dur: 0.14, rate: (u) => 810 * (1 - u) + 150, env: (u) => 1 - u, f: [500, 3800], level: 0.9 });
    // the light shatters
    S.modal(S.out, 0.001, { f0: 1174.7 * j, partials: [[1, 0.5, 0.45], [1.5, 0.45, 0.4], [2.02, 0.35, 0.3], [3.01, 0.2, 0.2]], dur: 0.7, level: 0.3 });
    S.grains(S.out, 0.004, { count: 46, span: 0.4, tauSpan: 0.1, fmin: 2400, fmax: 7000, dmin: 0.008, dmax: 0.05, level: 0.1, pitchDrop: 0.05 });
    pebbles(S, S.out, 0.05, { count: 8, span: [0.05, 0.35], size: [0.2, 0.5], level: 0.12 });
  },
};
H.duel_hit_dash = {
  ...hit, dur: 0.6, vars: 2, norm: { peak: -1.5 }, vol: -6,
  desc: '스쳐 지나며 긋기: 짧고 얇은 긁힘',
  recipe(S) {
    const j = S.j(1, 0.06), sum = glue(S, 1.6, 0.85);
    crack(S, 0, { level: 0.7, hp: 2600, bright: 4300 * j });
    S.thump(sum, 0, { f0: 190 * j, f1: 95, sweep: 0.03, tau: 0.026, level: 0.5 });
    swish(S, S.out, 0, { dur: 0.26, speed: stroke(0.18, 0.12, 0.4), f: [900, 3400 * j], Q: 4, level: 1.1, air: 0.2, pan: [0.4, -0.5] });
    steel(S, S.out, 0.002, { f0: 820 * j, level: 0.13, t60: 0.3, beat: 6, strike: 0 });
    grit(S, sum, 0.002, { dur: 0.12, rate: 900, f: [800, 4500], d: [0.001, 0.004], level: 0.8 });
    pebbles(S, S.out, 0.05, { count: 5, span: [0.03, 0.2], size: [0.2, 0.35], level: 0.1 });
  },
};

// ---------------------------------------------------------------- blade / light on the hall
H.duel_wall = {
  ...hit, dur: 0.9, vars: 3, norm: { peak: -1.5 }, vol: -4, ref: 5,
  desc: '벽 치기: 날이 튕기는 쨍, 불꽃이 튀는 긁힘',
  recipe(S) {
    const j = S.j(1, 0.06), sum = glue(S, 1.5, 0.85);
    crack(S, 0, { level: 0.9, hp: 2500, bright: 4300 * j });
    S.thump(sum, 0, { f0: 230 * j, f1: 105, sweep: 0.025, tau: 0.026, level: 0.55 });
    stone(S, sum, 0, { f0: 420 * j, level: 0.22, ring: 0.8 });
    clash(S, S.out, 0.0005, { f0: 620 * j, level: 0.6, t60: 0.38, bright: 0.94 });
    grit(S, sum, 0.003, { dur: 0.2, rate: (u) => 1100 * (1 - u) + 200, env: (u) => 1 - u, f: [900, 4200], d: [0.001, 0.004], level: 0.42 });
    const n = S.noise('white', 0.004, 0.11), bp = S.f('bandpass', 2600, 3), v = S.g(0);                      // scrape
    S.exp(bp.frequency, 0.004, [[0, 3600 * j], [0.1, 1900 * j]]); S.perc(v.gain, 0.004, 0.75, 0.004, 0.04); S.to(S.am(n, 0.004, 0.11, 140 * j, 0.6, 'triangle'), bp, v, S.out);
    S.crackle(S.out, 0.01, { dur: 0.25, rate: 420, tau: 0.12, hp: 3000, level: 0.2 });
  },
};
H.duel_light_break = {
  ...hit, dur: 0.8, vars: 2, norm: { peak: -2 }, vol: -5, ref: 6, send: 0.3, prio: 3,
  desc: '검광이 벽에 부서짐: 얇은 유리와 돌 부스러기',
  recipe(S) {
    const j = S.j(1, 0.06);
    crack(S, 0, { level: 0.7, hp: 2800, bright: 4600 * j });
    S.thump(S.out, 0, { f0: 200, f1: 85, sweep: 0.03, tau: 0.04, level: 0.6 }); stone(S, S.out, 0, { f0: 480 * j, level: 0.4 });
    S.grains(S.out, 0.002, { count: 40, span: 0.35, tauSpan: 0.09, fmin: 2300, fmax: 7000, dmin: 0.008, dmax: 0.045, level: 0.09 });
    pebbles(S, S.out, 0.04, { count: 7, span: [0.03, 0.3], size: [0.2, 0.4], level: 0.12 });
  },
};

export default H;
