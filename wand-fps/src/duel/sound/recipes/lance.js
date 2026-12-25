// OWNER: duel/sound. Ring sight and starlance. The sight is a watch, the charge a scale in D
// (the key of the score), the shot a crack, a hole in the sound, and then the hall answers. The shot and
// its puncture have no tail and no reverb: every bit of stone and air comes a quarter of a second later.
import { crack } from '../../../audio/sounds/weapons.js';
import { glue, steel, swish, stroke, curve, stone, grit, pebbles } from './kit.js';

const L = {};
const own = { cat: 'duel', bus: 'sfx', ch: 2, prio: 4, poly: 2, send: 0.06 };

function tick(S, t, f, level, pan = 0) {
  const q = S.sp(pan); q.connect(S.out);
  S.modal(q, t, { f0: f, partials: [[1, 0.7, 0.028], [2.4, 1, 0.02], [4.7, 0.6, 0.012]], dur: 0.05, level: 0.45 * level, strike: 0.6, strikeTau: 0.0007, a: 0.0002, jitter: 0.03 });
  S.thump(q, t, { f0: f * 0.32, f1: f * 0.2, sweep: 0.006, tau: 0.006, level: 0.35 * level });
}
L.duel_ring_open = {
  ...own, dur: 0.5, vars: 2, norm: { peak: -3 }, vol: -9.5,
  desc: '고리 조준경 펼침: 빠르게 맞물리는 톱니 여덟 번, 딸깍 잠김, 얇은 유리 울림',
  recipe(S) {
    const j = S.j(1, 0.04);
    let t = 0.006; for (let i = 0; i < 8; i++) { tick(S, t, (1150 + i * 95) * j, 0.45 + i * 0.045, 0.3 - i * 0.05); t += 0.028 - i * 0.0016; }
    swish(S, S.out, 0, { dur: 0.26, speed: stroke(0.55, 0.35, 0.3), f: [700, 2100], Q: 2.5, level: 0.22, air: 0, pan: [0.35, 0] });
    tick(S, 0.205, 880 * j, 1.15); S.thump(S.out, 0.205, { f0: 320, f1: 170, sweep: 0.012, tau: 0.014, level: 0.5 });
    steel(S, S.out, 0.206, { f0: 1174.7, level: 0.06, t60: 0.26, beat: 5, strike: 0, partials: [[1, 1, 1], [2, 0.6, 0.7], [2.99, 0.3, 0.4]] });
  },
};
L.duel_ring_close = {
  ...own, prio: 2, dur: 0.3, vars: 2, norm: { peak: -4 }, vol: -16,
  desc: '조준경 접힘: 톱니가 거꾸로 풀리고 툭',
  recipe(S) { const j = S.j(1, 0.04); for (let i = 0; i < 5; i++) tick(S, 0.004 + i * 0.022, (1500 - i * 120) * j, 0.6 - i * 0.06, i * 0.05); S.thump(S.out, 0.115, { f0: 240, f1: 130, sweep: 0.014, tau: 0.016, level: 0.55 }); },
};

/** 0.9 s like MOVES.lance: a note bending up from D3 to D4 while the air is drawn in. */
L.duel_charge = {
  ...own, steady: true, dur: 1.15, vars: 1, norm: { peak: -4 }, vol: -14, fadeOut: 0.1,
  desc: '별창 충전: 낮은 라에서 한 옥타브 끌려 올라가는 현과 빨려드는 바람',
  recipe(S) {
    const T = 0.9, up = (u) => Math.min(1, u * 1.15 / T), D = 1.13;
    const lp = S.f('lowpass', 400, 1.6), v = S.g(0); S.exp(lp.frequency, 0, [[0, 260], [T, 2400]]);
    curve(v.gain, 0, D, (u) => { const x = u * 1.13; return (0.1 + 0.9 * Math.pow(Math.min(1, x / T), 1.6)) * Math.min(1, x / 0.05) * (x > T ? Math.max(0, 1 - (x - T) / 0.22) : 1); });
    for (const [f, g, p] of [[146.83, 0.3, -0.35], [147.5, 0.3, 0.35], [220, 0.14, 0], [73.4, 0.3, 0]]) {
      const o = S.osc('sawtooth', f, 0, D); o.frequency.setValueAtTime(f, 0); curve(o.frequency, 0, D, (u) => f * Math.pow(2, Math.pow(up(u * D / 1.15), 1.5)));
      S.to(o, S.g(g), S.sp(p), lp);
    }
    S.to(lp, v, S.out);
    const n = S.noise2('white', 0, D), bp = S.f('bandpass', 700, 2.2), nv = S.g(0);
    S.exp(bp.frequency, 0, [[0, 600], [T, 3600]]); curve(nv.gain, 0, D, (u) => { const x = u * D; return 0.4 * Math.pow(Math.min(1, x / T), 2.2) * (x > T ? Math.max(0, 1 - (x - T) / 0.12) : 1); });
    S.to(n, bp, nv, S.out);
  },
};
const NOTES = [293.66, 349.23, 440, 523.25, 587.33, 698.46, 880];           // D F A C D F A
/** variation = index of the pip, so that the notes always climb. */
L.duel_pip = {
  ...own, steady: true, poly: 8, early: 7, dur: 0.7, vars: 7, norm: { fixedDb: -2, ceil: -3 }, vol: -9.6, send: 0.12,
  desc: '충전 눈금 일곱: 라-파-라-도-라-파-라로 한 칸씩 오르는 유리 종',
  recipe(S, v) {
    const f = NOTES[v], q = S.sp(-0.3 + v * 0.1); q.connect(S.out);
    S.modal(q, 0, { f0: f, partials: [[1, 1, 0.6], [2, 0.5, 0.42], [3.01, 0.24, 0.28], [5.4, 0.1, 0.12]], dur: 0.7, level: 0.42 + v * 0.03, a: 0.0012, jitter: 0.0008 });
    tick(S, 0, 1300 + v * 110, 0.32, -0.3 + v * 0.1);
  },
};
L.duel_full = {
  ...own, steady: true, dur: 1.5, vars: 1, norm: { peak: -3 }, vol: -8.7, send: 0.2, prio: 5,
  desc: '만충: 고리가 닫히는 딸깍 위로 라단조 화음이 반짝이며 열린다',
  recipe(S) {
    tick(S, 0, 1500, 1.1); S.thump(S.out, 0, { f0: 294, f1: 147, sweep: 0.03, tau: 0.05, level: 0.5 });
    [[587.33, 0.2, -0.5, 0], [880, 0.17, 0.5, 0.018], [1174.7, 0.13, -0.25, 0.036], [1760, 0.08, 0.3, 0.054]].forEach(([f, g, p, t]) => {
      for (const s of [-1, 1]) { const o = S.osc('sine', f + s * 1.6, t, 1.4), v = S.g(0); S.perc(v.gain, t, g * 0.6, 0.006, 0.3); S.to(S.am(o, t, 1.4, 11 + f / 400, 0.35), v, S.sp(p), S.out); }
    });
    S.grains(S.out, 0.01, { count: 60, span: 0.8, tauSpan: 0.3, fmin: 3500, fmax: 9000, dmin: 0.01, dmax: 0.06, level: 0.03 });
  },
};
L.duel_ready = {
  ...own, steady: true, dur: 1.6, vars: 1, loop: { len: 1.6, mode: 'xfade', x: 0.3 }, norm: { peak: -8 }, vol: -17, prio: 3, poly: 1,
  desc: '만충 유지(반복): 손끝에서 떠는 얇은 유리',
  recipe(S) {
    const D = 1.95, sum = S.g(1); S.to(S.am(sum, 0, D, 12.5, 0.45), S.out);
    for (const [f, g, p] of [[587.5, 0.2, -0.4], [588.75, 0.2, 0.4], [880, 0.14, 0], [146.875, 0.3, 0]]) S.to(S.osc('sine', f, 0, D), S.g(g), S.sp(p), sum);
    S.to(S.noise2('white', 0, D), S.f('bandpass', 4200, 2.5), S.g(0.05), sum);
  },
};

// ---------------------------------------------------------------- the shots
L.duel_quickshot = {
  ...own, prio: 6, poly: 3, transient: true, dur: 0.7, vars: 3, norm: { peak: -1.5 }, vol: -2.4, send: 0.2,
  desc: '빠른 사격: 짧게 내리꽂는 빛의 탁, 꼬리 거의 없음',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 1.8, 0.85);
    crack(S, 0, { level: 1, hp: 2600, bright: 4700 * j });
    S.fm(sum, 0, { fc: 2100 * j, fcTo: 330 * j, sweep: 0.05, ratio: 1.5, index: 1.6, indexTo: 0.2, dur: 0.16, a: 0.0006, tau: 0.026, level: 0.6 });
    S.thump(sum, 0, { f0: 190 * j, f1: 66, sweep: 0.04, tau: 0.036, level: 0.8, drive: 1.5 });
    S.burst(sum, 0.001, { color: 'pink', freq: 1700, freqTo: 500, sweep: 0.08, Q: 0.8, tau: 0.03, level: 1.4 });
    S.modal(S.out, 0, { f0: 1174.7, partials: [[1, 0.6, 0.3], [1.5, 0.4, 0.25], [2.01, 0.3, 0.2]], dur: 0.4, level: 0.2 });
  },
};
L.duel_lance = {
  ...own, prio: 9, poly: 2, transient: { headMs: 8, ratio: 0.6 }, dur: 0.24, vars: 2, norm: { peak: -0.5 }, vol: 0, send: 0, steady: true,
  desc: '별창 발사: 마른 채찍 같은 딱 한 번 — 바로 뒤는 비어 있다',
  recipe(S) {
    const j = S.j(1, 0.04), sum = glue(S, 3, 0.95);
    crack(S, 0, { level: 1.5, hp: 1700, bright: 3400 * j, tau: 0.004 });
    S.burst(S.out, 0, { freq: 1500 * j, Q: 0.7, a: 0.0001, tau: 0.008, level: 1.5 });
    S.fm(sum, 0, { fc: 3000 * j, fcTo: 240, sweep: 0.035, ratio: 1.41, index: 2.4, indexTo: 0.1, dur: 0.1, a: 0.0004, tau: 0.014, level: 0.8 });
    S.thump(sum, 0, { f0: 260 * j, f1: 74, sweep: 0.03, tau: 0.034, level: 1.2, drive: 2, dur: 0.2 });
    S.burst(sum, 0, { color: 'pink', freq: 1100, freqTo: 420, sweep: 0.07, Q: 0.6, a: 0.0006, tau: 0.035, level: 1.1, dur: 0.2 });     // the air closing behind it: gone by 150 ms
  },
};
/**
 * The answer of the hall, 0.25 to 0.3 s later. Three things at once: the stone of the vault cracking (200 to 900 Hz, the part
 * a small speaker plays), the wave under it, and the whole nave ringing after both.
 */
L.duel_lance_boom = {
  ...own, prio: 9, poly: 2, transient: { headMs: 10, ratio: 0.5 }, dur: 4.2, vars: 2, norm: { peak: -1 }, vol: 0, send: 0.35, fadeOut: 0.8, steady: true,
  desc: '늦은 굉음: 홀의 돌이 쩍쩍 갈라지며 되받고, 그 밑으로 낮은 파도, 성당만 한 긴 꼬리',
  recipe(S) {
    const j = S.j(1, 0.03), sum = glue(S, 2.6, 0.8), rock = S.g(1), wet = S.g(1);
    // the wave
    S.thump(sum, 0, { f0: 96 * j, f1: 33, sweep: 0.2, tau: 0.28, level: 0.62, a: 0.004, drive: 1.6 });
    S.thump(sum, 0, { f0: 290 * j, f1: 92, sweep: 0.07, tau: 0.1, level: 0.75, a: 0.0015, drive: 1.5 });
    const n = S.noise2('brown', 0, 2), lp = S.f('lowpass', 900, 0.6), v = S.g(0); S.exp(lp.frequency, 0, [[0, 1500], [0.35, 420], [1.8, 120]]); S.perc(v.gain, 0, 0.8, 0.006, 0.24); S.to(n, lp, v, sum);
    // the stone: a blow over the whole width, then ribs and slabs letting go one after another
    S.burst(rock, 0, { color: 'pink', type: 'bandpass', freq: 640, freqTo: 380, sweep: 0.3, Q: 0.5, a: 0.001, tau: 0.13, level: 4.2, stereo: true });
    S.burst(rock, 0, { color: 'white', type: 'lowpass', freq: 5200, freqTo: 900, sweep: 0.12, a: 0.0006, tau: 0.028, level: 0.85, stereo: true });
    [[0, -0.2, 236, 1], [0.021, 0.5, 318, 0.8], [0.052, -0.65, 274, 0.85], [0.094, 0.7, 402, 0.62], [0.139, -0.45, 221, 0.66], [0.205, 0.35, 356, 0.46], [0.29, -0.75, 294, 0.36], [0.41, 0.8, 247, 0.26]].forEach(([t, p, f, g]) => {
      const q = S.sp(p); q.connect(rock); stone(S, q, t * j, { f0: f * S.j(1, 0.05), level: 1.15 * g, ring: 2.6, bright: 0.8 });
      S.burst(q, t * j, { color: 'pink', freq: f * 2.1, freqTo: f * 1.3, sweep: 0.1, Q: 0.7, a: 0.0015, tau: 0.045, level: 1.7 * g });
    });
    grit(S, rock, 0.004, { dur: 0.75, rate: (u) => 620 * Math.pow(1 - u, 1.5) + 40, env: (u) => Math.pow(1 - u, 1.6), f: [220, 1500], d: [0.004, 0.02], Q: 2.4, level: 1.5 });
    S.to(rock, S.f('highpass', 130, 0.7), sum);
    S.to(rock, wet); S.to(sum, S.g(0.35), wet); S.reverb(wet, S.out, 'cathedral', 0.95, { hp: 150, lp: 3400, pre: 0.012 });
    // the shot rings on in the vault
    S.modal(S.out, 0.05, { f0: 293.66, partials: [[1, 0.6, 2.2], [1.5, 0.4, 1.9], [2.003, 0.3, 1.5], [3, 0.12, 0.9]], dur: 3, level: 0.05, a: 0.12 });
  },
};
/** Only the puncture, dry and over in 60 ms: the hole in the sound belongs to the lance. What falls, falls with the boom. */
L.duel_lance_hit = {
  ...own, prio: 8, poly: 2, transient: true, ref: 9, dur: 0.1, vars: 2, norm: { peak: -1 }, vol: -3, send: 0, fadeOut: 0.03,
  desc: '별창 적중: 돌이 뚫리는 마른 파열 하나. 무너지는 소리는 굉음과 함께 온다',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 2.6, 0.85);
    crack(S, 0, { level: 1.1, hp: 1800, bright: 3200 * j, tau: 0.003 });
    S.thump(sum, 0, { f0: 240 * j, f1: 78, sweep: 0.03, tau: 0.014, level: 1.1, drive: 2, dur: 0.08 });
    grit(S, sum, 0.001, { dur: 0.045, rate: 1500, env: (u) => Math.pow(1 - u, 2), f: [300, 3400], d: [0.001, 0.004], level: 1.4 });
  },
};
L.duel_lance_burst = {
  ...own, prio: 8, poly: 2, transient: true, ref: 9, dur: 2.2, vars: 2, norm: { peak: -1 }, vol: -2.5, send: 0.32, steady: true,
  desc: '뚫린 자리가 터짐: 굉음에 맞춰 돌이 안에서부터 갈라지고 조각이 길게 쏟아진다',
  recipe(S) {
    const j = S.j(1, 0.05), sum = glue(S, 2.6, 0.85);
    crack(S, 0, { level: 0.8, hp: 1500, bright: 2600 * j, tau: 0.003 });
    S.thump(sum, 0, { f0: 170 * j, f1: 58, sweep: 0.08, tau: 0.1, level: 0.8, drive: 2 });
    for (const [t, f, g] of [[0, 205, 0.8], [0.03, 340, 0.6], [0.075, 262, 0.6], [0.14, 420, 0.4], [0.23, 300, 0.3]]) stone(S, sum, t * j, { f0: f * j, level: g, ring: 1.8 });
    grit(S, sum, 0.002, { dur: 0.4, rate: (u) => 1200 * (1 - u) + 180, env: (u) => Math.pow(1 - u, 1.2), f: [240, 3000], d: [0.002, 0.014], level: 1.4 });
    S.modal(S.out, 0.001, { f0: 880 * j, partials: [[1, 0.5, 0.8], [1.335, 0.4, 0.7], [2.01, 0.3, 0.5]], dur: 1.2, level: 0.16 });
    pebbles(S, S.out, 0.1, { count: 30, span: [0.05, 1.05], size: [0.25, 1], level: 0.22 });
  },
};
L.duel_quick_hit = {
  ...own, prio: 5, poly: 3, transient: true, ref: 8, dur: 0.7, vars: 2, norm: { peak: -1.5 }, vol: -2.5, send: 0.22,
  desc: '빠른 사격 적중: 작게 튀는 돌과 빛',
  recipe(S) {
    const j = S.j(1, 0.06), sum = glue(S, 1.6, 0.85);
    crack(S, 0, { level: 0.9, hp: 2600, bright: 4200 * j }); S.thump(sum, 0, { f0: 190 * j, f1: 84, sweep: 0.03, tau: 0.03, level: 0.6 }); stone(S, sum, 0, { f0: 380 * j, level: 0.6 });
    S.modal(S.out, 0.001, { f0: 1760, partials: [[1, 0.6, 0.26], [1.5, 0.4, 0.2]], dur: 0.35, level: 0.2 });
    grit(S, sum, 0.002, { dur: 0.09, rate: 760, f: [600, 4000], level: 1.1 }); pebbles(S, S.out, 0.03, { count: 6, span: [0.03, 0.3], size: [0.2, 0.4], level: 0.13 });
  },
};

export default L;
