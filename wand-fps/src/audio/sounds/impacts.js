// Surface impact recipes for spell projectiles (owner: audio). Mono, spatial.
import { fizz, crack } from './weapons.js';

const I = {};
const base = { cat: 'impact', bus: 'sfx', ch: 1, vars: 4, norm: { peak: -1 }, vol: -4, ref: 2.5, send: 0.35, prio: 2, poly: 6, transient: { headMs: 10, ratio: 0.8 } };

I.imp_stone = {
  ...base, dur: 0.6, desc: '석재 피격: 날카로운 균열 + 돌 조각 + 둔탁한 쿵 + 먼지',
  recipe(S) {
    const o = S.bus(); const sh = S.ws('tanh', 1.4); const sum = S.g(1); S.to(sum, sh, o);
    crack(S, 0, { level: 0.9, hp: 2200, bright: S.j(3200, 0.15), tau: 0.0025 });
    S.burst(sum, 0, { type: 'bandpass', freq: S.j(2800, 0.15), Q: 1.1, a: 0.0002, tau: 0.007, level: 1.2 });
    S.burst(sum, 0, { color: 'white', type: 'highpass', freq: 5000, a: 0.0002, tau: 0.003, level: 0.6 });
    S.thump(sum, 0, { f0: S.j(160, 0.1), f1: 85, sweep: 0.03, tau: 0.03, level: 0.8 });
    S.grains(sum, 0.004, { kind: 'noise', count: 26, span: 0.16, tauSpan: 0.05, fmin: 2500, fmax: 8000, dmin: 0.002, dmax: 0.012, level: 0.5 });
    S.burst(o, 0.01, { color: 'pink', type: 'bandpass', freq: 3500, Q: 0.6, a: 0.01, tau: 0.08, level: 0.12 });
    fizz(S, sum, 0, 0.22);
  },
};

I.imp_wood = {
  ...base, dur: 0.55, desc: '목재 피격: 속 빈 노크 + 나뭇결 쪼개짐',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, S.ws('tanh', 1.3), o);
    const f = S.j(260, 0.12);
    S.modal(sum, 0, { f0: f, dur: 0.3, level: 0.9, strike: 0.6, strikeTau: 0.0015, partials: [[1, 1, 0.09], [2.27, 0.7, 0.06], [3.9, 0.45, 0.045], [5.6, 0.25, 0.03]] });
    crack(S, 0, { level: 0.85, hp: 1800, bright: 2400, tau: 0.0025 });
    S.burst(sum, 0, { type: 'bandpass', freq: 1700, Q: 1.4, a: 0.0002, tau: 0.006, level: 0.9 });
    S.crackle(sum, 0.003, { dur: 0.12, rate: 900, tau: 0.04, hp: 1800, lp: 7000, level: 0.7, click: 0.0007 });
    S.thump(sum, 0, { f0: 130, f1: 80, sweep: 0.03, tau: 0.03, level: 0.5 });
    fizz(S, sum, 0, 0.18);
  },
};

I.imp_metal = {
  ...base, dur: 1.0, desc: '금속 피격: 비조화 배음 쨍그랑 + 딱',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, S.ws('tanh', 1.2), o);
    const f = S.j(620, 0.15);
    S.modal(sum, 0, { f0: f, dur: 0.95, level: 0.7, strike: 0.5, partials: [[1, 1, 0.6], [2.32, 0.8, 0.45], [4.25, 0.55, 0.32], [6.63, 0.4, 0.22], [9.38, 0.25, 0.14], [1.52, 0.3, 0.4]] });
    crack(S, 0, { level: 1, hp: 3500, bright: 6000, tau: 0.002 });
    S.thump(sum, 0, { f0: 220, f1: 140, sweep: 0.02, tau: 0.02, level: 0.4 });
    fizz(S, sum, 0, 0.2);
  },
};

I.imp_glass = {
  ...base, dur: 0.9, desc: '유리 피격: 바삭한 균열 + 쏟아지는 고음 파편',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, S.ws('tanh', 1.2), o);
    crack(S, 0, { level: 1.1, hp: 3000, bright: 7000, tau: 0.003 });
    S.modal(sum, 0, { f0: S.j(1900, 0.1), dur: 0.5, level: 0.35, partials: [[1, 1, 0.3], [1.61, 0.7, 0.25], [2.43, 0.5, 0.2], [3.3, 0.35, 0.14]] });
    S.grains(sum, 0.005, { count: 60, span: 0.45, tauSpan: 0.12, fmin: 3500, fmax: 11000, dmin: 0.01, dmax: 0.07, level: 0.45 });
    S.grains(sum, 0.12, { kind: 'noise', count: 18, span: 0.4, tauSpan: 0.2, fmin: 3000, fmax: 8000, dmin: 0.002, dmax: 0.01, level: 0.18 });
    fizz(S, sum, 0, 0.15);
  },
};

I.imp_ethereal = {
  ...base, dur: 0.8, desc: '영체 피격: 공기 같은 "훔" + 꺾이는 하강음 + 숨결 + 반짝',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, o);
    const p = S.j(1, 0.1);
    crack(S, 0, { level: 0.8, hp: 3000, bright: 5500, tau: 0.003 });
    S.thump(sum, 0, { f0: 240, f1: 120, sweep: 0.03, tau: 0.03, level: 0.5 });
    const t1 = S.osc('triangle', 820 * p, 0, 0.6); S.exp(t1.frequency, 0, [[0, 820 * p], [0.35, 210 * p]]);
    const f1 = S.f('bandpass', 700, 2); S.exp(f1.frequency, 0, [[0, 900], [0.35, 300]]);
    S.to(t1, f1, S.vca(0, 0.8, 0.004, 0.1), sum);
    S.burst(sum, 0, { color: 'pink', type: 'bandpass', freq: 1200, freqTo: 500, sweep: 0.3, Q: 1.2, a: 0.01, tau: 0.12, level: 0.8 });
    S.burst(sum, 0, { color: 'white', type: 'highpass', freq: 4000, a: 0.0005, tau: 0.01, level: 0.4 });
    S.grains(sum, 0.02, { count: 22, span: 0.4, tauSpan: 0.2, fmin: 2000, fmax: 7000, dmin: 0.03, dmax: 0.12, level: 0.25 });
    S.reverb(sum, o, 'shimmer', 0.25);
  },
};

I.imp_flesh = {
  ...base, dur: 0.4, desc: '육체 피격: 묵직한 둔타 + 젖은 찰싹 + 옷감',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, S.ws('tanh', 1.6), o);
    crack(S, 0, { level: 0.75, hp: 1200, bright: 1800, tau: 0.003 });
    S.thump(sum, 0, { f0: S.j(150, 0.1), f1: 70, sweep: 0.04, tau: 0.04, level: 1.1 });
    S.burst(sum, 0, { color: 'pink', type: 'lowpass', freq: 500, a: 0.001, tau: 0.03, level: 0.9 });
    S.burst(sum, 0.002, { type: 'bandpass', freq: S.j(1200, 0.15), Q: 1.4, a: 0.0006, tau: 0.014, level: 0.7 });
    S.burst(sum, 0.004, { color: 'pink', type: 'bandpass', freq: 2500, Q: 0.7, a: 0.004, tau: 0.03, level: 0.3 });
    fizz(S, sum, 0, 0.18);
  },
};

I.imp_soft = {
  ...base, dur: 0.45, desc: '흙·풀·천·종이 피격: 먹먹한 쿵 + 흙먼지',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, S.ws('tanh', 1.3), o);
    crack(S, 0, { level: 0.7, hp: 1500, bright: 2200, tau: 0.003 });
    S.thump(sum, 0, { f0: 120, f1: 60, sweep: 0.04, tau: 0.04, level: 0.9 });
    S.burst(sum, 0, { color: 'pink', type: 'lowpass', freq: 900, a: 0.001, tau: 0.03, level: 0.9 });
    S.grains(sum, 0.005, { kind: 'noise', count: 30, span: 0.2, tauSpan: 0.08, fmin: 1000, fmax: 4000, dmin: 0.002, dmax: 0.01, level: 0.4 });
    S.burst(o, 0.01, { color: 'pink', type: 'bandpass', freq: 2200, Q: 0.6, a: 0.01, tau: 0.09, level: 0.12 });
    fizz(S, sum, 0, 0.2);
  },
};

I.imp_water = {
  ...base, dur: 0.7, desc: '물 피격: 철썩 + 상승하는 기포음',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, o);
    S.burst(sum, 0, { color: 'white', type: 'bandpass', freq: 1500, freqTo: 4000, sweep: 0.05, Q: 0.6, a: 0.001, tau: 0.05, level: 1 });
    S.thump(sum, 0, { f0: 110, f1: 60, sweep: 0.05, tau: 0.04, level: 0.6 });
    for (let i = 0; i < 9; i++) {
      const t = S.r(0.01, 0.3), f = S.r(500, 1500);
      const b = S.osc('sine', f, t, 0.08); S.exp(b.frequency, t, [[0, f], [0.03, f * 1.8]]);
      S.to(b, S.vca(t, S.r(0.1, 0.35), 0.001, 0.012), sum);
    }
    S.burst(sum, 0.05, { color: 'pink', type: 'highpass', freq: 3000, a: 0.02, tau: 0.12, level: 0.2 });
  },
};

I.imp_bodyfall = {
  ...base, dur: 0.6, vars: 5, norm: { peak: -1.5 }, vol: -6, ref: 3, send: 0.3,
  desc: '쓰러진 몸(랙돌) 충돌: 둔탁한 몸 쿵 + 로브 펄럭 + 장신구 짤랑',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, S.ws('tanh', 1.4), o);
    S.thump(sum, 0, { f0: S.j(115, 0.12), f1: 52, sweep: 0.04, tau: 0.05, level: 1 });
    S.burst(sum, 0, { color: 'pink', type: 'lowpass', freq: 650, a: 0.002, tau: 0.04, level: 0.8 });
    S.burst(sum, 0.004, { type: 'bandpass', freq: S.j(1500, 0.2), Q: 0.9, a: 0.0006, tau: 0.01, level: 0.5 });
    S.burst(o, 0.01, { color: 'pink', type: 'bandpass', freq: 1200, Q: 0.7, a: 0.02, tau: 0.07, level: 0.3 });
    if (S.rng.chance(0.6)) S.grains(o, 0.02, { count: 5, span: 0.12, tauSpan: 0.05, fmin: 2400, fmax: 5200, dmin: 0.02, dmax: 0.06, level: 0.12 });
  },
};

export default I;
