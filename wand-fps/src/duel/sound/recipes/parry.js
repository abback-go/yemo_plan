// OWNER: duel/sound. Guard, parry, evade.
import { crack } from '../../../audio/sounds/weapons.js';
import { glue, stone, steel, clash, grit, pebbles, swish, stroke } from './kit.js';

const P = {};
const def = { cat: 'duel', bus: 'sfx', ch: 2, prio: 6, poly: 3, send: 0.18, transient: true };

P.duel_guard = {
  ...def, transient: false, prio: 2, dur: 0.3, vars: 3, norm: { peak: -4 }, vol: -15, send: 0.05,
  desc: '쳐내기 준비: 짧고 단단한 손목 채기, 가죽과 쇠',
  recipe(S) {
    const j = S.j(1, 0.06);
    swish(S, S.out, 0, { dur: 0.2, speed: stroke(0.22, 0.13, 0.22), f: [500, 1900 * j], Q: 2, level: 0.8, air: 0.7, edge: 0.3, pan: [0.45, -0.1] });
    S.burst(S.out, 0.045, { color: 'pink', freq: 700, Q: 1, tau: 0.012, level: 0.55 });
    steel(S, S.out, 0.045, { f0: 1480 * j, level: 0.03, t60: 0.14, beat: 6, strike: 0.4 });
  },
};
P.duel_parry = {
  ...def, dur: 0.9, vars: 4, norm: { peak: -1 }, vol: -0.5,
  desc: '쳐내기: 돌칼을 옆으로 흘리는 짧고 꽉 찬 쇳소리',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 1.7, 0.85);
    crack(S, 0, { level: 0.7, hp: 2300, bright: 3600 * j, tau: 0.0024 });
    S.thump(sum, 0, { f0: 200 * j, f1: 80, sweep: 0.03, tau: 0.036, level: 0.7, drive: 1.5 });
    stone(S, sum, 0.0005, { f0: 230 * j, level: 0.3, ring: 0.9 });
    clash(S, S.out, 0.0003, { f0: 440 * j, level: 0.72, t60: 0.7, bright: 0.98 });
    // the stone blade slides off the steel
    const n = S.noise('white', 0.008, 0.16), bp = S.f('bandpass', 2000, 5), v = S.g(0);
    S.exp(bp.frequency, 0.008, [[0, 1500 * j], [0.13, 3100 * j]]); S.perc(v.gain, 0.008, 0.5, 0.012, 0.04); S.to(S.am(n, 0.008, 0.16, 120, 0.5, 'triangle'), bp, v, S.out);
    S.crackle(S.out, 0.004, { dur: 0.2, rate: 600, tau: 0.06, hp: 3000, level: 0.14 });
  },
};
/** Bell partials without the minor third: hum, strike note, fifth, octave, twelfth, double octave. */
const BELL = [[0.5, 0.32, 1.15], [1, 0.9, 1], [1.5, 0.42, 0.62], [2, 0.9, 0.78], [3.01, 0.5, 0.5], [4.06, 0.36, 0.36], [5.43, 0.2, 0.24], [6.8, 0.1, 0.16]];
P.duel_parry_perfect = {
  ...def, dur: 3, vars: 3, norm: { peak: -1 }, vol: -0.5, send: 0.4, prio: 8, poly: 2, steady: true, transient: { headMs: 14, ratio: 0.9 },
  desc: '완벽한 쳐내기: 한순간 비었다가 맑은 종처럼 길게 우는 강철, 아래로 꺼지는 저음',
  recipe(S, v) {
    const f0 = [587.33, 587.33, 587.33][v] * S.j(1, 0.002), sum = glue(S, 2, 0.8);
    crack(S, 0, { level: 1.05, hp: 2600, bright: 4200, tau: 0.0018 });
    S.thump(sum, 0, { f0: 190, f1: 36.7, sweep: 0.12, tau: 0.17, level: 0.85, drive: 1.4 });
    stone(S, sum, 0, { f0: 190, level: 0.26 });
    // the bell: struck by the crack, opens over a few ms, beats slowly
    const bell = S.g(1); bell.connect(S.out);
    steel(S, bell, 0.0006, { f0, level: 0.62, t60: 2.3, beat: [1.6, 2.1, 1.3][v], strike: 0, a: 0.0022, jitter: 0.0008, partials: BELL });
    // edge of the steel: high, brief, keeps it metal and not a church
    steel(S, S.out, 0.0004, { f0: 1510 * S.j(1, 0.03), level: 0.1, t60: 0.3, beat: 8, strike: 0, partials: [[1, 1, 1], [1.83, 0.6, 0.7], [2.756, 0.45, 0.5]] });
    S.crackle(S.out, 0.004, { dur: 0.4, rate: 420, tau: 0.12, hp: 3500, level: 0.1 });
    S.reverb(bell, S.out, 'shimmer', 0.22, { pre: 0.03, hp: 400, lp: 5200 });
  },
};
P.duel_deflect = {
  ...def, dur: 1, vars: 3, norm: { peak: -1.5 }, vol: -0.5, send: 0.24,
  desc: '파편 되돌리기: 짧은 땡, 돌조각이 돌며 멀어지는 윙',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 1.5, 0.85);
    crack(S, 0, { level: 0.62, hp: 2800, bright: 4300 * j });
    S.thump(sum, 0, { f0: 260 * j, f1: 120, sweep: 0.02, tau: 0.022, level: 0.55 });
    stone(S, sum, 0, { f0: 520 * j, level: 0.6, ring: 0.8 });
    steel(S, S.out, 0.0003, { f0: 880 * j, level: 0.34, t60: 0.5, beat: 5, strike: 0.2, partials: [[1, 1, 1], [2, 0.5, 0.7], [2.756, 0.7, 0.6], [5.404, 0.25, 0.3]] });
    // spinning away: tremolo that slows and sinks
    const L = 0.75, n = S.noise('white', 0.02, L), bp = S.f('bandpass', 1700, 6), v = S.g(0);
    S.exp(bp.frequency, 0.02, [[0, 1900 * j], [L, 700]]); S.lin(v.gain, 0.02, [[0, 0], [0.03, 0.75], [L, 0]]);
    const m = S.g(0.5), o = S.osc('sine', 34, 0.02, L), d = S.g(0.5); S.exp(o.frequency, 0.02, [[0, 38], [L, 19]]); S.to(o, d, m.gain);
    S.to(n, bp, m, v, S.out);
    pebbles(S, S.out, 0.04, { count: 5, span: [0.05, 0.3], size: [0.2, 0.35], level: 0.09 });
  },
};
P.duel_dash = {
  ...def, transient: false, prio: 4, early: 2, dur: 0.6, vars: 4, norm: { peak: -3 }, vol: -8, send: 0.12,
  desc: '회피 질주: 바닥을 차는 툭, 옷자락과 바람이 한꺼번에 지나간다',
  recipe(S, v) {
    const j = S.j(1, 0.06), sum = glue(S, 1.4, 0.95), p = v % 2 ? 0.35 : -0.35;
    S.thump(sum, 0, { f0: 130 * j, f1: 52, sweep: 0.05, tau: 0.045, level: 0.8 });
    S.burst(sum, 0, { color: 'pink', freq: 1300 * j, Q: 0.7, a: 0.002, tau: 0.014, level: 0.6 });               // boot on stone
    swish(S, sum, 0, { dur: 0.5, speed: stroke(0.16, 0.1, 0.3), f: [130, 620 * j], Q: 1, level: 1.2, air: 0.9, pan: [p, -p], color: 'pink' });
    swish(S, sum, 0, { dur: 0.42, speed: stroke(0.2, 0.1, 0.22), f: [500, 2600 * j], Q: 1.1, level: 0.42, air: 0.2, pan: [p * 1.4, -p * 1.4] });
    // coat flaps
    for (const [t, g] of [[0.07, 0.5], [0.125, 0.4], [0.19, 0.26], [0.27, 0.15]]) S.burst(sum, S.j(t, 0.1), { color: 'pink', freq: 380 * S.j(1, 0.2), Q: 0.9, a: 0.008, tau: 0.018, level: g });
  },
};
P.duel_dodge = {
  ...def, transient: false, prio: 4, early: 2, dur: 0.7, vars: 2, norm: { peak: -3 }, vol: -9, send: 0.2,
  desc: '간발의 차: 돌덩이가 귓가를 훑고 지나가는 낮은 바람과 되돌아오는 숨',
  recipe(S, v) {
    const p = v ? 0.8 : -0.8;
    swish(S, S.out, 0, { dur: 0.6, speed: stroke(0.18, 0.12, 0.3), f: [90, 480], Q: 1.4, level: 1.1, air: 0.8, pan: [p, -p], color: 'pink' });
    swish(S, S.out, 0.01, { dur: 0.42, speed: stroke(0.2, 0.09, 0.22), f: [500, 1900], Q: 5, level: 0.7, air: 0, pan: [p, -p] });
  },
};
P.duel_deny = {
  ...def, transient: false, prio: 1, dur: 0.2, vars: 2, norm: { peak: -4 }, vol: -16, send: 0, bus: 'ui',
  desc: '아직 안 됨: 식은 룬이 짧게 툭',
  recipe(S) { S.thump(S.out, 0, { f0: 392, f1: 262, sweep: 0.03, tau: 0.03, level: 0.8 }); S.burst(S.out, 0, { freq: 1100, Q: 2, tau: 0.007, level: 0.5 }); },
};
P.duel_hurt = {
  ...def, dur: 1, vars: 3, norm: { peak: -1 }, vol: -4.5, send: 0.1, prio: 7,
  desc: '맞음: 가슴을 치는 둔한 충격, 숨이 빠지고 귀가 먹먹해진다',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 2.2, 0.85);
    S.burst(S.out, 0, { type: 'lowpass', freq: 2600, tau: 0.004, a: 0.0003, level: 0.9 });
    S.thump(sum, 0, { f0: 150 * j, f1: 52, sweep: 0.06, tau: 0.065, level: 0.72, drive: 2 });
    stone(S, sum, 0, { f0: 215 * j, level: 0.6 });
    S.burst(sum, 0.001, { color: 'pink', freq: 1050, freqTo: 380, sweep: 0.1, Q: 0.7, tau: 0.045, level: 2.8 });      // cloth and body
    S.burst(sum, 0.016, { color: 'pink', freq: 700, Q: 1, tau: 0.025, level: 1.1 });
    grit(S, sum, 0.004, { dur: 0.1, rate: 900, f: [500, 3000], level: 0.8 });
    // breath knocked out (no voice)
    const n = S.noise('pink', 0.05, 0.4), v = S.g(0); S.lin(v.gain, 0.05, [[0, 0], [0.05, 1.1], [0.12, 0.7], [0.38, 0]]);
    const a = S.f('bandpass', 700 * j, 3), b = S.f('bandpass', 1350 * j, 4), bg = S.g(0.5); n.connect(a); n.connect(b); a.connect(v); S.to(b, bg, v); v.connect(S.out);
    const o = S.osc('sine', 1975, 0.02, 0.95), og = S.g(0); S.lin(og.gain, 0.02, [[0, 0], [0.1, 0.013], [0.5, 0.005], [0.9, 0]]); S.to(o, og, S.out);   // ears
  },
};
P.duel_hurt_heavy = {
  ...P.duel_hurt, dur: 1.4, vars: 2, vol: -2, prio: 8,
  desc: '크게 맞음: 쇳소리가 섞인 내려찍기, 낮은 울림이 오래 남는다',
  recipe(S, v) {
    P.duel_hurt.recipe(S, v);
    S.thump(S.out, 0.01, { f0: 90, f1: 34, sweep: 0.12, tau: 0.24, level: 0.9 });
    steel(S, S.out, 0.002, { f0: 340, level: 0.07, t60: 0.5, beat: 7, strike: 0.2 });
  },
};

export default P;
