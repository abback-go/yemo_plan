// OWNER: duel/sound. The rapier in the air: cuts, thrust, swordlight, flourishes, hum.
// Own blade = stereo, the sweep is baked in (slash1 right to left, slash2 left to right).
// t = 0 is the tick of the ACTION event; the loudest moment sits in the active window of moves.js.
import { glue, swish, stroke, steel, curve, grit } from './kit.js';

const B = {};
const own = { cat: 'duel', bus: 'sfx', ch: 2, prio: 3, poly: 3, send: 0.08 };

/** The blade keeps singing for a moment after a fast stroke. */
const sing = (S, dest, t, f0, level, t60 = 0.3) => steel(S, dest, t, { f0, level, t60, strike: 0, a: 0.03, beat: 4, partials: [[1, 1, 1], [1.52, 0.5, 0.7], [2.756, 0.3, 0.5]] });

function cut(S, { at, len, f, pan, body = 1, edge = 0.5, song = 2350 }) {
  const j = S.j(1, 0.05), sum = glue(S, 1.3, 0.95), p = at / len;
  // the arm: cloth and a push of air under the whistle
  swish(S, sum, 0, { dur: len, speed: stroke(p * 0.82, 0.13, 0.2), f: [90, 420 * j], Q: 0.9, level: 0.5 * body, air: 0.5, pan: [pan * 0.4, -pan * 0.4], color: 'pink' });
  // the blade: vortex tone that climbs and falls with the speed of the tip
  swish(S, sum, 0, { dur: len, speed: stroke(p, 0.1, 0.15), f: [f[0] * j, f[1] * j], Q: 2.6, level: 0.85, air: 0.75, edge: edge * 0.5, pan: [pan, -pan], pow: 2.2 });
  // the thin edge: brighter, later and shorter than the rest
  swish(S, S.out, 0, { dur: len, speed: stroke(p * 1.08, 0.055, 0.085), f: [1800, 5600 * j], Q: 1.3, level: 0.2 * edge, air: 0, pan: [pan * 0.9, -pan * 0.9], pow: 2.6 });
  sing(S, S.sp(-pan * 0.5), at, song * j, 0.012);
}

B.duel_slash1 = {
  ...own, dur: 0.46, vars: 4, norm: { peak: -3 }, vol: -8,
  desc: '첫 베기: 오른쪽에서 왼쪽으로, 팔이 미는 낮은 바람 위로 날이 우는 소리',
  recipe(S) { cut(S, { at: 0.082, len: 0.46, f: [340, 1950], pan: 0.6 }); },
};
B.duel_slash2 = {
  ...own, dur: 0.42, vars: 4, norm: { peak: -3 }, vol: -8,
  desc: '되베기: 왼쪽에서 오른쪽으로, 더 높고 짧다',
  recipe(S) { cut(S, { at: 0.078, len: 0.42, f: [450, 2700], pan: -0.6, body: 0.75, edge: 0.75, song: 2750 }); },
};
B.duel_thrust = {
  ...own, dur: 0.6, vars: 3, norm: { peak: -2.5 }, vol: -6,
  desc: '찌르기: 짧게 들이마시고 몸이 통째로 밀고 나가는 깊은 바람, 끝에서 쇠가 운다',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 1.6, 0.95);
    // drawn back: a short inward breath
    swish(S, sum, 0, { dur: 0.075, speed: (u) => Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 2, f: [500, 1100], Q: 1.2, level: 0.13, air: 0.5 });
    // the lunge: low, wide, straight ahead (no pan)
    swish(S, sum, 0.05, { dur: 0.42, speed: stroke(0.15, 0.09, 0.3), f: [80, 300 * j], Q: 1, level: 1.1, air: 0.7, color: 'pink' });
    swish(S, sum, 0.05, { dur: 0.4, speed: stroke(0.15, 0.075, 0.2), f: [190, 980 * j], Q: 2.4, level: 1.15, air: 0.9 });
    // the point opens the air: a narrow tone that drops as it slows
    swish(S, S.out, 0.05, { dur: 0.3, speed: stroke(0.17, 0.07, 0.2), f: [900, 3300 * j], Q: 5, level: 0.13, air: 0, edge: 0.25 });
    S.thump(sum, 0.085, { f0: 120 * j, f1: 48, sweep: 0.09, tau: 0.07, level: 0.5, a: 0.012 });
    sing(S, S.out, 0.12, 1850 * j, 0.02, 0.42);
  },
};

// ---------------------------------------------------------------- swordlight
B.duel_crescent = {
  ...own, dur: 0.95, vars: 3, norm: { peak: -2 }, vol: -4.5, send: 0.22,
  desc: '검광 던지기: 빛이 날에서 뜯겨 나가는 유리 같은 찢김, 낮은 밀침, 은빛 꼬리',
  recipe(S) {
    const j = S.j(1, 0.04), sum = glue(S, 1.5, 0.9);
    // tear: noise band ripping upward, chopped into teeth
    const n = S.noise2('white', 0, 0.2), bp = S.f('bandpass', 1500, 1.6), v = S.g(0);
    S.exp(bp.frequency, 0, [[0, 1300 * j], [0.045, 5200 * j], [0.18, 2100]]); S.perc(v.gain, 0, 1.5, 0.003, 0.04);
    S.to(S.am(n, 0, 0.2, 95 * j, 0.7, 'triangle'), bp, v, S.out);
    // light leaves the steel: two glass tones a fifth apart falling away
    for (const [f, g, p] of [[1174.7, 0.2, -0.35], [1760, 0.16, 0.35], [2349, 0.07, 0]]) {
      const o = S.osc('sine', f * j, 0, 0.9); S.exp(o.frequency, 0, [[0, f * 1.35 * j], [0.05, f * j], [0.85, f * 0.94 * j]]);
      S.to(o, S.vca(0, g, 0.003, 0.13), S.sp(p), S.out);
    }
    // recoil of the throw
    S.thump(sum, 0, { f0: 230 * j, f1: 74, sweep: 0.06, tau: 0.05, level: 0.6, drive: 1.5 });
    S.burst(sum, 0.002, { color: 'pink', freq: 900, freqTo: 260, sweep: 0.16, Q: 0.8, a: 0.004, tau: 0.07, level: 0.8 });
    S.grains(S.out, 0.03, { count: 26, span: 0.4, tauSpan: 0.16, fmin: 3200, fmax: 8200, dmin: 0.012, dmax: 0.05, level: 0.035 });
  },
};
B.duel_crescent_fly = {
  ...own, ch: 1, dur: 0.8, vars: 1, loop: { len: 0.8, mode: 'xfade', x: 0.2 }, norm: { peak: -6 }, vol: -9, ref: 3, send: 0.2, prio: 2, poly: 3,
  desc: '검광 비행(반복): 도는 초승달의 텅 빈 울음',
  recipe(S) {
    const L = 1.05, spin = S.osc('sine', 22.5, 0, L), d = S.g(0.42), v = S.g(0.58);
    S.to(spin, d, v.gain); v.connect(S.out);
    S.to(S.noise('white', 0, L), S.f('bandpass', 1400, 3), S.g(0.9), v);
    S.to(S.noise('pink', 0, L), S.f('bandpass', 420, 1.2), S.g(0.9), v);
    for (const [f, g] of [[587.5, 0.1], [881.25, 0.08], [1762.5, 0.03]]) S.to(S.osc('sine', f, 0, L), S.g(g), v);
  },
};

// ---------------------------------------------------------------- flourishes
const show = { ...own, send: 0.06, prio: 1, poly: 4 };
B.duel_flick = {
  ...show, dur: 0.3, vars: 5, norm: { peak: -4 }, vol: -15.5,
  desc: '손목 놀림: 칼끝이 한 번 도는 가볍고 빠른 휘파람',
  recipe(S, v) {
    const j = S.j(1, 0.09), p = v % 2 ? 0.45 : -0.45, sum = S.g(1); sum.connect(S.out);
    swish(S, sum, 0, { dur: 0.28, speed: stroke(0.33, 0.17, 0.24), f: [420, 2300 * j], Q: 3, level: 0.8, air: 0.5, edge: 0.45, pan: [p, -p] });
    sing(S, S.sp(-p), 0.1, 3100 * j, 0.012, 0.18);
  },
};
B.duel_circle = {
  ...show, dur: 0.7, vars: 3, norm: { peak: -4 }, vol: -15.5,
  desc: '원 돌리기: 귀 옆을 두 번 스치는 긴 휘파람',
  recipe(S) {
    const j = S.j(1, 0.06), L = 0.66, two = (u) => Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.7) * (0.42 + 0.58 * Math.pow(Math.sin(Math.PI * (u * 2 + 0.08)), 2));
    const pn = new StereoPannerNode(S.ac); curve(pn.pan, 0, L, (u) => 0.6 * Math.sin(u * Math.PI * 2 + 0.6)); pn.connect(S.out);
    swish(S, pn, 0, { dur: L, speed: two, f: [260, 1750 * j], Q: 3, level: 0.8, air: 0.55, edge: 0.4 });
    swish(S, pn, 0, { dur: L, speed: two, f: [90, 330], Q: 1, level: 0.35, air: 0, color: 'pink' });
  },
};
B.duel_finish = {
  ...show, dur: 0.6, vars: 3, norm: { peak: -3 }, vol: -10,
  desc: '마무리 털기: 칼끝을 아래로 채는 날카로운 한 번, 멈춘 날이 떤다',
  recipe(S) {
    const j = S.j(1, 0.05);
    swish(S, S.out, 0, { dur: 0.17, speed: stroke(0.62, 0.3, 0.11), f: [380, 3000 * j], Q: 2.2, level: 1, air: 0.7, edge: 0.6, pan: [-0.2, 0.55] });
    S.burst(S.sp(0.4), 0.108, { freq: 2600, Q: 0.8, tau: 0.004, level: 0.35 });
    S.thump(S.out, 0.106, { f0: 260, f1: 120, sweep: 0.02, tau: 0.018, level: 0.3 });
    // stopped dead: the long blade shivers
    const q = S.sp(0.35); q.connect(S.out);
    steel(S, q, 0.11, { f0: 640 * j, level: 0.07, t60: 0.42, beat: 9, strike: 0, a: 0.002, partials: [[1, 0.7, 1], [2.756, 1, 0.8], [5.404, 0.5, 0.45]] });
  },
};
B.duel_catch = {
  ...show, dur: 0.3, vars: 4, norm: { peak: -3 }, vol: -15,
  desc: '받아 쥐기: 가죽 손바닥이 손잡이를 채는 툭, 밑동의 작은 쇳소리',
  recipe(S) {
    const j = S.j(1, 0.08);
    S.thump(S.out, 0.002, { f0: 230 * j, f1: 115, sweep: 0.02, tau: 0.022, level: 0.8 });
    S.burst(S.out, 0, { color: 'pink', freq: 820 * j, Q: 0.9, a: 0.001, tau: 0.014, level: 1.3 });
    grit(S, S.out, 0.012, { dur: 0.07, rate: 260, f: [500, 2200], d: [0.002, 0.006], level: 0.4 });        // leather takes the weight
    const q = S.sp(0.25); q.connect(S.out);
    steel(S, q, 0.004, { f0: 1240 * j, level: 0.075, t60: 0.13, beat: 6, strike: 0.5 });
  },
};
B.duel_salute = {
  ...show, dur: 1.4, vars: 1, norm: { peak: -4 }, vol: -12.5, send: 0.16,
  desc: '검례: 날을 세우며 길게 뽑히는 맑은 쇳소리',
  recipe(S) {
    swish(S, S.out, 0, { dur: 0.5, speed: stroke(0.45, 0.24, 0.3), f: [260, 1500], Q: 2, level: 0.6, air: 0.7, pan: [0.4, -0.1] });
    steel(S, S.out, 0.16, { f0: 587.3, level: 0.1, t60: 1, beat: 2.2, strike: 0, a: 0.12, partials: [[1, 0.5, 1], [2, 0.7, 0.9], [3, 0.35, 0.7], [4.02, 0.2, 0.5]] });
  },
};
B.duel_drop = {
  ...show, dur: 1.5, vars: 1, norm: { peak: -2 }, vol: -8, send: 0.25,
  desc: '칼을 놓침: 돌바닥에 떨어져 세 번 튀고 눕는 쇳소리',
  recipe(S) {
    [[0.34, 1, 0.9], [0.55, 0.6, 0.7], [0.69, 0.42, 0.6], [0.77, 0.3, 0.45], [0.83, 0.2, 0.4]].forEach(([t, g, r], i) => {
      const q = S.sp(0.15 + i * 0.05); q.connect(S.out);
      steel(S, q, t, { f0: [612, 655, 580, 640, 620][i], level: 0.34 * g, t60: 0.55 * r, beat: 7, strike: 0.7, bright: 0.8 });
      S.thump(S.out, t, { f0: 190, f1: 90, sweep: 0.02, tau: 0.03, level: 0.4 * g });
    });
    grit(S, S.out, 0.85, { dur: 0.3, rate: 200, f: [1500, 5000], level: 0.14 });
  },
};

/** The carved runes: so quiet that it is only missed when it stops. */
B.duel_hum = {
  ...own, dur: 8, vars: 1, loop: { len: 8, mode: 'xfade', x: 1.2 }, norm: { peak: -9 }, vol: -31, send: 0, prio: 1, poly: 1,
  desc: '룬의 허밍(반복): 거의 들리지 않는 라단조 다섯째 음과 유리 숨',
  recipe(S) {
    const L = 9.2, sum = S.g(1); sum.connect(S.out);
    for (const [f, g, p] of [[146.83, 0.34, -0.2], [220, 0.26, 0.25], [293.66, 0.12, 0], [587.33, 0.05, -0.5], [880, 0.035, 0.5]]) {
      const v = S.g(0), q = S.sp(p); S.wander(v.gain, 0, L, g * 0.45, g, 10);
      S.osc('sine', f - 0.21, 0, L).connect(v); S.osc('sine', f + 0.24, 0, L).connect(v); S.to(v, q, sum);
    }
    const n = S.noise2('pink', 0, L), v = S.g(0); S.wander(v.gain, 0, L, 0.05, 0.13, 14);
    S.to(n, S.f('bandpass', 1500, 2.2), v, sum);
  },
};

export default B;
