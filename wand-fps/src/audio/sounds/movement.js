// Player foley + player state recipes (owner: audio).

const M = {};

// --------------------------------------------------------------- footsteps
const GAIT = {
  walk:   { toe: 0.058, scuff: 0.10, cloth: 0.16, bright: 1.0, thud: 0.55, lp: 12000 },
  sprint: { toe: 0.032, scuff: 0.24, cloth: 0.3, bright: 1.12, thud: 0.8, lp: 14000 },
  crouch: { toe: 0.095, scuff: 0.05, cloth: 0.12, bright: 0.7, thud: 0.4, lp: 3800 },
};

function footstep(S, surf, gait) {
  const G = GAIT[gait];
  const sum = S.g(1); S.to(sum, S.f('lowpass', G.lp, 0.7), S.ws('tanh', 1.2), S.bus());
  const th = 0.022, tt = th + G.toe * S.j(1, 0.2);
  // robe swish just before contact
  S.burst(sum, 0, { color: 'pink', type: 'bandpass', freq: S.j(1300, 0.2), Q: 0.9, a: 0.03, tau: 0.045, level: G.cloth });
  if (surf === 'stone') {
    S.burst(sum, th, { type: 'bandpass', freq: S.j(2600, 0.15) * G.bright, Q: 1.2, a: 0.0003, tau: 0.006, level: gait === 'crouch' ? 0.55 : 1 });
    S.thump(sum, th, { f0: S.j(135, 0.12), f1: 80, sweep: 0.02, tau: 0.018, level: G.thud });
    S.burst(sum, tt, { type: 'bandpass', freq: S.j(3400, 0.15) * G.bright, Q: 1.5, a: 0.0003, tau: 0.0045, level: 0.5 });
    S.burst(sum, th + 0.006, { color: 'white', type: 'highpass', freq: 4200, a: 0.008, tau: 0.03, level: G.scuff });
    S.grains(sum, th, { kind: 'noise', count: gait === 'sprint' ? 10 : 5, span: 0.08, tauSpan: 0.04, fmin: 3000, fmax: 8000, dmin: 0.001, dmax: 0.004, level: 0.25 });
  } else if (surf === 'wood') {
    S.modal(sum, th, { f0: S.j(190, 0.15), dur: 0.22, level: 0.9, strike: 0.5, strikeTau: 0.0012, partials: [[1, 1, 0.075], [2.3, 0.6, 0.05], [3.9, 0.35, 0.035], [5.3, 0.15, 0.02]] });
    S.burst(sum, th, { type: 'bandpass', freq: S.j(1600, 0.15) * G.bright, Q: 1.5, a: 0.0003, tau: 0.005, level: 0.6 });
    S.modal(sum, tt, { f0: S.j(240, 0.15), dur: 0.15, level: 0.45, strike: 0.3, partials: [[1, 1, 0.05], [2.4, 0.5, 0.035]] });
    S.thump(sum, th, { f0: 110, f1: 70, sweep: 0.02, tau: 0.02, level: G.thud * 0.8 });
    if (S.rng.chance(0.35)) S.creak(sum, th + 0.03, { dur: S.r(0.14, 0.24), f0: 70, f1: 115, modes: [330, 760, 1600], Q: 12, level: 0.35 });
  } else { // grass / earth
    S.crackle(sum, th - 0.004, { dur: 0.15, rate: gait === 'sprint' ? 3800 : 2600, tau: 0.05, hp: 1500, lp: 7500, level: 1, click: 0.0006 });
    S.burst(sum, th - 0.01, { color: 'white', type: 'bandpass', freq: S.j(4500, 0.2), Q: 0.7, a: 0.02, tau: 0.06, level: 0.35 });
    S.thump(sum, th, { f0: 100, f1: 60, sweep: 0.02, tau: 0.025, level: G.thud * 0.7 });
    S.crackle(sum, tt, { dur: 0.08, rate: 1500, tau: 0.03, hp: 2000, lp: 7000, level: 0.6, click: 0.0005 });
  }
}

for (const surf of ['stone', 'wood', 'grass']) {
  for (const gait of ['walk', 'sprint', 'crouch']) {
    M[`fs_${surf}_${gait}`] = {
      cat: 'foley', bus: 'sfx', dur: 0.38, ch: 1, vars: 8, norm: { peak: -1.5 },
      vol: gait === 'sprint' ? -11 : gait === 'walk' ? -14 : -23, ref: 1.5, send: 0.18, prio: 1,
      desc: `발소리 ${surf}/${gait}`,
      recipe(S) { footstep(S, surf, gait); },
    };
  }
}

// --------------------------------------------------------------- movement
M.mv_jump = {
  cat: 'foley', bus: 'sfx', dur: 0.5, ch: 2, vars: 4, norm: { peak: -2 }, vol: -14, send: 0.15, prio: 1,
  desc: '점프: 발 밀기 + 로브 휘날림 + 짧은 날숨 + 부적 짤랑',
  recipe(S) {
    const o = S.bus();
    S.burst(o, 0, { type: 'bandpass', freq: 1800, Q: 1.2, a: 0.0005, tau: 0.01, level: 0.7 });
    S.thump(o, 0, { f0: 120, f1: 75, sweep: 0.02, tau: 0.02, level: 0.5 });
    S.burst(o, 0.01, { color: 'pink', type: 'bandpass', freq: 900, freqTo: 1900, sweep: 0.15, Q: 0.9, a: 0.05, tau: 0.08, level: 0.6, stereo: true });
    S.burst(o, 0.03, { color: 'pink', type: 'bandpass', freq: 1300, Q: 1.6, a: 0.03, tau: 0.06, level: 0.2 });
    S.grains(o, 0.04, { count: 4, span: 0.12, tauSpan: 0.06, fmin: 2400, fmax: 4800, dmin: 0.02, dmax: 0.05, level: 0.12 });
  },
};

M.mv_land_soft = {
  cat: 'foley', bus: 'sfx', dur: 0.45, ch: 2, vars: 4, norm: { peak: -1.5 }, vol: -12, send: 0.2, prio: 1,
  desc: '가벼운 착지: 쿵 + 긁힘 + 로브',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, S.ws('tanh', 1.3), o);
    S.thump(sum, 0.005, { f0: 115, f1: 58, sweep: 0.03, tau: 0.04, level: 1 });
    S.burst(sum, 0.005, { type: 'bandpass', freq: 2000, Q: 1, a: 0.0004, tau: 0.009, level: 0.7 });
    S.burst(sum, 0.03, { type: 'bandpass', freq: 2600, Q: 1.3, a: 0.0004, tau: 0.006, level: 0.4 });
    S.burst(sum, 0.01, { color: 'white', type: 'highpass', freq: 3800, a: 0.01, tau: 0.04, level: 0.18 });
    S.burst(o, 0, { color: 'pink', type: 'bandpass', freq: 1100, Q: 0.8, a: 0.02, tau: 0.06, level: 0.25, stereo: true });
  },
};

M.mv_land_hard = {
  cat: 'foley', bus: 'sfx', dur: 0.8, ch: 2, vars: 3, norm: { peak: -1 }, vol: -8, send: 0.25, prio: 2,
  desc: '강한 착지: 무거운 쿵 + 몸 충격 + 장비 덜컥 + 신음',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, S.ws('tanh', 1.8), o);
    S.thump(sum, 0.004, { f0: 95, f1: 44, sweep: 0.05, tau: 0.07, level: 1.3, drive: 1.5 });
    S.burst(sum, 0.004, { color: 'pink', type: 'lowpass', freq: 700, a: 0.001, tau: 0.05, level: 1 });
    S.burst(sum, 0.004, { type: 'bandpass', freq: 1700, Q: 0.9, a: 0.0004, tau: 0.012, level: 0.8 });
    S.grains(o, 0.02, { count: 9, span: 0.18, tauSpan: 0.08, fmin: 1500, fmax: 4200, dmin: 0.02, dmax: 0.06, level: 0.15 });
    S.grains(o, 0.01, { kind: 'noise', count: 16, span: 0.25, tauSpan: 0.1, fmin: 2000, fmax: 6000, dmin: 0.002, dmax: 0.008, level: 0.2 });
    S.voice(o, 0.03, {
      plan: [{ t: 0, dur: 0.03, kind: 'h', ph: 'w', amp: 0.3 }, { t: 0.03, dur: 0.16, kind: 'v', ph: 'w', amp: 1 }, { t: 0.19, dur: 0.12, kind: 'h', ph: 'w', amp: 0.35 }, { t: 0.31, dur: 0.1, kind: 'x' }],
      pitch: [[0, 140], [0.06, 128], [0.3, 92]], level: 0.22, rough: 0.25, breath: 0.15,
    });
    S.burst(o, 0, { color: 'pink', type: 'bandpass', freq: 1100, Q: 0.8, a: 0.02, tau: 0.08, level: 0.25, stereo: true });
  },
};

M.mv_slide = {
  cat: 'foley', bus: 'sfx', dur: 1.15, ch: 2, vars: 3, norm: { peak: -1.5 }, vol: -9, send: 0.2, prio: 2,
  desc: '슬라이드: 착지 쿵 + 석재 마찰 지속음 + 로브 바람',
  recipe(S) {
    const o = S.bus();
    S.thump(o, 0, { f0: 120, f1: 60, sweep: 0.03, tau: 0.04, level: 0.9 });
    S.burst(o, 0, { type: 'bandpass', freq: 1500, Q: 0.9, a: 0.0005, tau: 0.012, level: 0.6 });
    const n = S.noise2('white', 0, 1.1); const bp = S.f('bandpass', 1800, 0.8); S.wander(bp.frequency, 0, 1.1, 1300, 2600, 6);
    const v = S.g(0); S.ahr(v.gain, 0, 0.55, 0.03, 0.55, 0.16);
    S.to(n, bp, S.am(bp, 0, 1.1, 23, 0.35, 'triangle'), v, o);
    S.grains(o, 0.02, { kind: 'noise', count: 90, span: 0.8, tauSpan: 1e3, fmin: 1500, fmax: 6000, dmin: 0.001, dmax: 0.006, level: 0.35, dur: 1.0 });
    const r = S.noise2('brown', 0, 1.1); const rl = S.f('lowpass', 300, 0.7); const rv = S.g(0); S.ahr(rv.gain, 0, 0.9, 0.04, 0.5, 0.15);
    S.to(r, rl, rv, o);
    S.burst(o, 0, { color: 'pink', type: 'bandpass', freq: 700, freqTo: 1500, sweep: 0.5, Q: 0.8, a: 0.1, tau: 0.2, level: 0.25, stereo: true });
  },
};

M.mv_mantle = {
  cat: 'foley', bus: 'sfx', dur: 0.75, ch: 2, vars: 3, norm: { peak: -1.5 }, vol: -10, send: 0.2, prio: 2,
  desc: '맨틀: 손바닥 두 번 + 로브 + 힘주는 숨 + 발 디딤',
  recipe(S) {
    const o = S.bus();
    for (const [t, f] of [[0, 1200], [0.085, 1050]]) {
      S.burst(o, t, { color: 'pink', type: 'bandpass', freq: S.j(f, 0.1), Q: 0.8, a: 0.0006, tau: 0.012, level: 0.9 });
      S.thump(o, t, { f0: 190, f1: 120, sweep: 0.015, tau: 0.015, level: 0.5 });
    }
    S.burst(o, 0.02, { color: 'pink', type: 'bandpass', freq: 1300, Q: 0.7, a: 0.08, tau: 0.12, level: 0.35, stereo: true });
    S.burst(o, 0.2, { color: 'white', type: 'highpass', freq: 3000, a: 0.04, tau: 0.06, level: 0.15 });
    S.voice(o, 0.05, {
      plan: [{ t: 0, dur: 0.06, kind: 'h', ph: 'w', amp: 0.5 }, { t: 0.06, dur: 0.12, kind: 'v', ph: 'w', amp: 0.7 }, { t: 0.18, dur: 0.14, kind: 'h', ph: 'y', amp: 0.4 }, { t: 0.32, dur: 0.1, kind: 'x' }],
      pitch: [[0, 125], [0.1, 132], [0.3, 100]], level: 0.16, rough: 0.15, breath: 0.25,
    });
    S.thump(o, 0.42, { f0: 115, f1: 65, sweep: 0.02, tau: 0.03, level: 0.6 });
    S.burst(o, 0.42, { type: 'bandpass', freq: 2400, Q: 1.2, a: 0.0004, tau: 0.006, level: 0.45 });
  },
};

// --------------------------------------------------------------- player state
M.pl_hurt = {
  cat: 'player', bus: 'sfx', dur: 0.55, ch: 2, vars: 5, norm: { peak: -1.5 }, vol: -5, prio: 3,
  desc: '피격: 둔타 + 찰싹 + 신음',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, S.ws('tanh', 1.5), o);
    S.thump(sum, 0, { f0: 115, f1: 55, sweep: 0.04, tau: 0.05, level: 1 });
    S.burst(sum, 0, { type: 'bandpass', freq: 950, Q: 1.2, a: 0.0006, tau: 0.016, level: 0.7 });
    const p = S.j(1, 0.08);
    S.voice(o, 0.012, {
      plan: [{ t: 0, dur: 0.04, kind: 's', ph: 1500, amp: 0.25 }, { t: 0.04, dur: 0.2, kind: 'v', ph: S.pick(['w', 'a', 'y']), amp: 1 }, { t: 0.24, dur: 0.1, kind: 'h', ph: 'w', amp: 0.35 }, { t: 0.34, dur: 0.05, kind: 'x' }],
      pitch: [[0, 155 * p], [0.07, 140 * p], [0.3, 96 * p]], level: 0.45, rough: 0.2, breath: 0.12,
    });
    S.burst(o, 0, { color: 'pink', type: 'bandpass', freq: 2200, Q: 0.7, a: 0.004, tau: 0.04, level: 0.2, stereo: true });
  },
};

M.pl_heartbeat = {
  cat: 'player', bus: 'ui', dur: 0.8, ch: 1, vars: 2, norm: { peak: -1.5 }, vol: -6, prio: 3,
  desc: '저체력 심장 박동: 쿵-쿵',
  recipe(S) {
    const o = S.bus(); const sum = S.g(1); S.to(sum, S.f('lowpass', 170, 0.7), S.ws('tanh', 1.2), o);
    S.thump(sum, 0.005, { f0: 66, f1: 46, sweep: 0.05, tau: 0.06, level: 1, a: 0.008 });
    S.thump(sum, 0.175, { f0: 72, f1: 52, sweep: 0.04, tau: 0.05, level: 0.62, a: 0.008 });
    S.burst(sum, 0, { color: 'brown', type: 'lowpass', freq: 120, a: 0.05, tau: 0.1, level: 0.3 });
  },
};

M.pl_tinnitus = {
  cat: 'player', bus: 'ui', dur: 3.6, ch: 1, vars: 1, norm: { peak: -3 }, vol: -12, prio: 3,
  desc: '폭발 이명: 3.76 kHz 맥놀이 사인 + 느린 감쇠',
  recipe(S) {
    const v = S.g(0); S.ahr(v.gain, 0, 1, 0.04, 0.4, 0.9); v.connect(S.out);
    for (const [f, l] of [[3760, 0.5], [3772, 0.45], [6150, 0.06], [1880, 0.03]]) S.to(S.osc('sine', f, 0, 3.6), S.g(l), v);
  },
};

M.pl_death = {
  cat: 'player', bus: 'sfx', dur: 2.6, ch: 2, vars: 1, norm: { peak: -1.5 }, vol: -4, prio: 3,
  desc: '사망: 무거운 쿵 + 꺼지는 날숨 + 낮은 웅웅',
  recipe(S) {
    const o = S.bus();
    S.thump(o, 0, { f0: 90, f1: 40, sweep: 0.08, tau: 0.12, level: 1.1, drive: 1.5 });
    S.burst(o, 0, { color: 'pink', type: 'lowpass', freq: 600, a: 0.002, tau: 0.08, level: 0.8 });
    S.voice(o, 0.05, {
      plan: [{ t: 0, dur: 0.45, kind: 'v', ph: 'w', amp: 0.8 }, { t: 0.45, dur: 0.5, kind: 'h', ph: 'u', amp: 0.35 }, { t: 0.95, dur: 0.1, kind: 'x' }],
      pitch: [[0, 125], [0.5, 80], [0.9, 62]], level: 0.3, rough: 0.3, breath: 0.2,
    });
    const d = S.osc('sine', 55, 0, 2.5); const dv = S.g(0); S.ahr(dv.gain, 0, 0.35, 0.3, 0.5, 0.5); S.to(d, dv, o);
    const w = S.osc('sine', 2800, 0, 2); S.to(w, S.vca(0, 0.05, 0.05, 0.4), o);
    S.reverb(o, S.out, 'hall', 0.25);
  },
};

export default M;
