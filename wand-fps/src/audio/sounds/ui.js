// UI / feedback recipes (owner: audio): 2D, dry, instantly readable.

const U = {};
const base = { cat: 'ui', bus: 'ui', ch: 2, norm: { peak: -1.5 }, prio: 4 };

U.ui_hitmarker = {
  ...base, dur: 0.16, vars: 4, vol: -9, poly: 4,
  desc: '히트마커: 짧고 건조한 금속성 "틱" + 미세한 몸통',
  recipe(S) {
    const f = S.j(3100, 0.04);
    S.modal(S.out, 0, { f0: f, dur: 0.1, level: 0.7, strike: 0.9, strikeTau: 0.0006, partials: [[1, 1, 0.035], [1.53, 0.55, 0.025], [2.41, 0.35, 0.018]] });
    S.burst(S.out, 0, { color: 'white', type: 'highpass', freq: 5200, a: 0.0002, tau: 0.0025, level: 0.8 });
    S.burst(S.out, 0, { type: 'bandpass', freq: 1300, Q: 1.4, a: 0.0003, tau: 0.006, level: 0.45 });
  },
};

U.ui_headshot = {
  ...base, dur: 0.6, vars: 3, vol: -7, poly: 3,
  desc: '헤드샷: 높은 "딩" 핑 — 투명한 금속 울림 + 클릭',
  recipe(S) {
    const f = S.j(2350, 0.02);
    S.modal(S.out, 0, { f0: f, dur: 0.55, level: 0.75, strike: 0.6, strikeTau: 0.0005, partials: [[1, 1, 0.42], [2.01, 0.38, 0.3], [2.98, 0.22, 0.2], [4.13, 0.12, 0.12], [1.5, 0.12, 0.25]] });
    S.burst(S.out, 0, { color: 'white', type: 'highpass', freq: 6000, a: 0.0002, tau: 0.002, level: 0.7 });
  },
};

U.ui_kill = {
  ...base, transient: { headMs: 15, ratio: 0.9 }, dur: 0.75, vars: 3, vol: -6, poly: 3,
  desc: '처치 확인: 묵직한 "툭" + 두 음 수정 차임 + 짧은 반짝',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.ws('tanh', 1.3), S.out);
    S.thump(sum, 0, { f0: 180, f1: 75, sweep: 0.04, tau: 0.035, level: 0.9 });
    S.burst(sum, 0, { type: 'bandpass', freq: 1900, Q: 1.6, a: 0.0003, tau: 0.006, level: 0.7 });
    const f = S.j(1174.7, 0.01);
    S.modal(sum, 0.012, { f0: f, dur: 0.6, level: 0.32, partials: [[1, 1, 0.45], [2.0, 0.3, 0.3], [3.0, 0.12, 0.2]] });
    S.modal(sum, 0.07, { f0: f * 1.335, dur: 0.6, level: 0.28, partials: [[1, 1, 0.5], [2.0, 0.28, 0.32], [3.0, 0.1, 0.2]] });
    S.grains(S.out, 0.06, { count: 8, span: 0.18, tauSpan: 0.1, fmin: 5000, fmax: 9500, dmin: 0.015, dmax: 0.05, level: 0.12 });
  },
};

U.ui_seal = {
  ...base, dur: 0.6, vars: 2, vol: -12, poly: 2,
  desc: '속삭임 인장 교신: 부드러운 스퀠치 + 상승 두 음 + 숨결',
  recipe(S) {
    S.burst(S.out, 0, { color: 'white', type: 'bandpass', freq: 2400, Q: 2.2, a: 0.002, tau: 0.03, level: 0.5 });
    for (const [t, f] of [[0.02, 1318.5], [0.09, 1975.5]]) {
      const o = S.osc('sine', f, t, 0.4); const g = S.vca(t, 0.3, 0.004, 0.09);
      S.to(S.am(o, t, 0.4, 31, 0.35), g, S.out);
    }
    S.burst(S.out, 0.03, { color: 'pink', type: 'bandpass', freq: 3500, Q: 0.7, a: 0.05, tau: 0.08, level: 0.25, stereo: true });
  },
};

U.ui_objective = {
  ...base, dur: 1.8, vars: 1, vol: -10, poly: 1,
  desc: '새 목표: 부드러운 세 음 종 아르페지오 (D–F–A)',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.out);
    for (const [t, f] of [[0, 587.3], [0.12, 698.5], [0.24, 880]]) S.modal(sum, t, { f0: f, dur: 1.4, level: 0.35, strike: 0.15, partials: [[1, 1, 1.1], [2.0, 0.25, 0.7], [2.76, 0.12, 0.5], [5.4, 0.04, 0.25]] });
    S.reverb(sum, S.out, 'shimmer', 0.25);
  },
};

U.ui_ready = {
  ...base, dur: 0.6, vars: 2, vol: -13, poly: 2,
  desc: '장비 준비: 유리질 짧은 핑',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.out);
    S.modal(sum, 0, { f0: S.j(1760, 0.01), dur: 0.5, level: 0.4, strike: 0.2, partials: [[1, 1, 0.35], [2.32, 0.3, 0.2], [3.1, 0.12, 0.15]] });
    S.grains(sum, 0.01, { count: 5, span: 0.1, tauSpan: 0.05, fmin: 5500, fmax: 8500, dmin: 0.02, dmax: 0.05, level: 0.1 });
    S.reverb(sum, S.out, 'shimmer', 0.18);
  },
};

export default U;
