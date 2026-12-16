// Weapon, equipment, projectile and explosion recipes (owner: audio).
// Each def: { cat, bus, dur, ch, vars, norm, vol(dB), ref, send, prio, loop?, recipe(S) }.

/** Shared master section for punchy one-shots: sum -> tanh -> out. */
function punch(S, drive = 1.6, level = 0.9) {
  const sum = S.g(1);
  S.to(sum, S.ws('tanh', drive), S.g(level), S.out);
  return sum;
}

/**
 * Unsaturated transient (goes straight to S.out, bypassing punch()) so the
 * very first milliseconds stay the loudest instant: fast attack, clean crest.
 */
export function crack(S, t, { level = 1, hp = 2500, bright = 5000, tau = 0.0022 } = {}) {
  S.burst(S.out, t, { color: 'white', type: 'highpass', freq: hp, Q: 0.7, a: 0.0001, tau, level });
  S.burst(S.out, t, { color: 'white', type: 'bandpass', freq: bright, Q: 1.1, a: 0.0001, tau: tau * 1.4, level: level * 0.6 });
}

/** Tiny arcane fizz: the signature "spell" residue shared by many sounds. */
export function fizz(S, dest, t, level = 0.4, f = 1800) {
  S.fm(dest, t, { fc: f * S.j(1, 0.08), fcTo: f * 0.33, sweep: 0.06, ratio: 1.41, index: 2.2, indexTo: 0.2, dur: 0.15, a: 0.0008, tau: 0.02, level });
  S.crackle(dest, t, { dur: 0.08, rate: 1400, tau: 0.025, hp: 2500, level: level * 1.2 });
}

const W = {};

// ------------------------------------------------------------- weapons
W.wpn_firefly_fire = {
  cat: 'weapon', bus: 'sfx', transient: true, dur: 0.6, ch: 2, vars: 6, norm: { peak: -1 }, vol: -3, send: 0.28, prio: 3, poly: 6,
  desc: '연사 완드 「반딧불」: 밝게 튀는 전격 크랙 + 서브 쿵 + 금빛 불티 + 짧은 꼬리',
  recipe(S) {
    const p = S.j(1, 0.05);
    const body = punch(S, 1.7, 0.6);
    // crack: unsaturated, always the loudest instant
    crack(S, 0, { level: 1.2, hp: 2400, bright: 5200 * p });
    // electric zap: FM chirp down + saw bite through a tracking band-pass
    S.fm(body, 0, { fc: 2400 * p, fcTo: 540 * p, sweep: 0.055, ratio: S.j(1.47, 0.03), index: 3.2, indexTo: 0.4, dur: 0.16, a: 0.0005, tau: 0.024, level: 0.55 });
    const saw = S.osc('sawtooth', 3300 * p, 0, 0.12);
    S.exp(saw.frequency, 0, [[0, 3300 * p], [0.04, 420 * p]]);
    const bp = S.f('bandpass', 2600 * p, 1.4);
    S.exp(bp.frequency, 0, [[0, 2600 * p], [0.045, 760 * p]]);
    S.to(saw, bp, S.vca(0, 0.3, 0.0004, 0.016), body);
    S.crackle(body, 0.001, { dur: 0.12, rate: 3000, tau: 0.024, hp: 2800, lp: 14000, level: 0.85 });
    // weight
    S.thump(body, 0, { f0: 112 * p, f1: 48, sweep: 0.035, tau: 0.028, level: 1.0, a: 0.001 });
    S.burst(body, 0, { color: 'pink', type: 'bandpass', freq: 1150 * p, Q: 0.9, a: 0.0006, tau: 0.016, level: 0.55 });
    // golden sparks trailing off the tip
    S.grains(S.out, 0.012, { count: 9, span: 0.1, tauSpan: 0.04, fmin: 5200, fmax: 11000, dmin: 0.005, dmax: 0.02, level: 0.06 });
    // tail: short dark slap + stereo air
    S.burst(S.out, 0.006, { color: 'pink', type: 'lowpass', freq: 2600, freqTo: 500, sweep: 0.16, a: 0.008, tau: 0.06, level: 0.1, stereo: true });
    S.reverb(body, S.out, 'open', 0.2, { lp: 4200, hp: 180 });
  },
};

W.wpn_starlance_fire = {
  cat: 'weapon', bus: 'sfx', transient: true, dur: 3.4, ch: 2, vars: 4, norm: { peak: -1 }, vol: 0, send: 0.35, prio: 3, poly: 3,
  desc: '장거리 지팡이 「별창」: 깊게 울리는 창 균열음 + 공명하는 막대 배음 + 서브 붐 + 멀리 굴러가는 긴 메아리',
  recipe(S) {
    const p = S.j(1, 0.04);
    const body = punch(S, 1.35, 0.62);
    // supersonic N-wave + bright crack (unsaturated)
    const nw = S.gen(0.006, (x, sr) => { const n = Math.floor(0.0019 * sr); for (let i = 0; i < n; i++) x[i] = 1 - (2 * i) / n; });
    S.to(S.src(nw, 0), S.f('highpass', 400, 0.7), S.g(1.0), S.out);
    crack(S, 0, { level: 1.0, hp: 3000, bright: 6500, tau: 0.004 });
    // resonant lance body: inharmonic rod modes with a slight downward bend
    S.modal(body, 0, {
      f0: 88 * p, dur: 1.4, level: 0.62, strike: 0.5, bend: 0.05,
      partials: [[1, 1, 0.9], [2.01, 0.5, 0.65], [2.76, 0.55, 0.5], [4.07, 0.33, 0.34], [5.4, 0.26, 0.24], [6.8, 0.15, 0.17], [8.93, 0.1, 0.12], [11.2, 0.06, 0.08]],
    });
    // lance energy: short descending sweep (dry only — never echoed)
    S.fm(body, 0, { fc: 2100 * p, fcTo: 240 * p, sweep: 0.12, ratio: 0.5, index: 1.1, indexTo: 0.2, dur: 0.3, a: 0.0008, tau: 0.04, level: 0.35, type: 'triangle' });
    S.burst(body, 0, { color: 'pink', type: 'bandpass', freq: 900, Q: 0.8, a: 0.0006, tau: 0.03, level: 0.7 });
    // sub boom
    S.thump(body, 0, { f0: 72 * p, f1: 30, sweep: 0.12, tau: 0.12, level: 1.15, a: 0.0015, drive: 1.4 });
    // faint star shimmer
    S.grains(S.out, 0.012, { count: 18, span: 0.35, tauSpan: 0.12, fmin: 4500, fmax: 10000, dmin: 0.02, dmax: 0.08, level: 0.05 });
    // long rolling echo: dark send of crack+body into the distant-terrain IR
    const send = S.g(1); S.to(body, S.f('lowpass', 2600, 0.6), send);
    S.reverb(send, S.out, 'vista', 0.95, { hp: 160 });
    const rumble = S.noise2('brown', 0.03, 2.6); const rl = S.f('lowpass', 420, 0.7); const rg = S.g(0);
    S.lin(rg.gain, 0.03, [[0, 0], [0.12, 0.5]]); rg.gain.setTargetAtTime(0, 0.2, 0.45);
    S.to(rumble, rl, S.am(rl, 0.03, 2.6, 6.5, 0.5, 'triangle'), rg, S.out);
  },
};

W.wpn_hailstone_fire = {
  cat: 'weapon', bus: 'sfx', transient: true, dur: 1.8, ch: 2, vars: 5, norm: { peak: -1 }, vol: 0, send: 0.35, prio: 3, poly: 3,
  desc: '산탄 포커스 「우박」: 낮은 펀치 + 서리 수정 파쇄 폭발 + 얼음 바스락 + 짧은 야외 꼬리',
  recipe(S) {
    const p = S.j(1, 0.05);
    const body = punch(S, 2.0, 0.6);
    crack(S, 0, { level: 1.15, hp: 1800, bright: 4200 * p, tau: 0.003 });
    S.thump(body, 0, { f0: 92 * p, f1: 38, sweep: 0.08, tau: 0.075, level: 1.2, drive: 1.8, a: 0.0012 });
    S.burst(body, 0, { color: 'brown', type: 'lowpass', freq: 450, Q: 0.8, a: 0.0008, tau: 0.05, level: 1.1 });
    S.burst(body, 0, { color: 'white', type: 'bandpass', freq: 3400 * p, freqTo: 700, sweep: 0.06, Q: 0.7, a: 0.0004, tau: 0.026, level: 0.9 });
    // crystalline shatter, split L/R so the burst is wide
    const L = S.sp(-0.6), R = S.sp(0.6); L.connect(S.out); R.connect(S.out);
    for (const side of [L, R]) S.grains(side, 0.003 + S.r(0, 0.003), { count: 34, span: 0.24, tauSpan: 0.06, fmin: 2600, fmax: 9800, dmin: 0.01, dmax: 0.07, level: 0.3 });
    S.grains(body, 0.004, { kind: 'noise', count: 40, span: 0.2, tauSpan: 0.05, fmin: 1500, fmax: 6000, dmin: 0.002, dmax: 0.008, level: 0.5, Q: 3 });
    S.modal(body, 0.002, { f0: 2150 * p, dur: 0.5, level: 0.13, partials: [[1, 1, 0.3], [1.47, 0.7, 0.24], [2.09, 0.6, 0.2], [2.81, 0.4, 0.15], [3.36, 0.3, 0.1]] });
    S.crackle(body, 0, { dur: 0.18, rate: 3000, tau: 0.045, hp: 2200, level: 0.6 });
    // frost hiss + outdoor tail
    S.burst(S.out, 0.01, { color: 'white', type: 'bandpass', freq: 6500, Q: 0.7, a: 0.01, tau: 0.12, level: 0.06, stereo: true });
    S.reverb(body, S.out, 'open', 0.32, { lp: 4200, hp: 170 });
  },
};

W.wpn_dry = {
  cat: 'weapon', bus: 'sfx', dur: 0.3, ch: 1, vars: 3, norm: { peak: -2 }, vol: -10, prio: 2,
  desc: '마나 고갈: 힘없는 지직 + 딸깍',
  recipe(S) {
    const sum = punch(S, 1.2, 1);
    S.burst(sum, 0, { type: 'bandpass', freq: 1700, Q: 2.5, a: 0.0003, tau: 0.004, level: 1 });
    S.crackle(sum, 0.004, { dur: 0.1, rate: 380, tau: 0.03, hp: 1500, lp: 6500, level: 0.6 });
    S.fm(sum, 0.002, { fc: 620, fcTo: 240, sweep: 0.08, ratio: 2.3, index: 1.5, indexTo: 0.1, dur: 0.16, tau: 0.03, level: 0.28 });
    S.burst(sum, 0, { color: 'pink', type: 'lowpass', freq: 600, tau: 0.02, level: 0.3 });
  },
};

W.wpn_low_charge = {
  cat: 'weapon', bus: 'sfx', dur: 0.2, ch: 1, vars: 2, norm: { peak: -3 }, vol: -16, prio: 1,
  desc: '마나 부족 경고: 유리 틱 두 번',
  recipe(S) {
    for (const t of [0, 0.055]) {
      S.modal(S.out, t, { f0: S.j(2900, 0.02), dur: 0.12, level: 0.5, strike: 0.5, partials: [[1, 1, 0.05], [2.31, 0.4, 0.03], [3.9, 0.2, 0.02]] });
    }
  },
};

W.wpn_reload_start = {
  cat: 'weapon', bus: 'sfx', dur: 0.8, ch: 2, vars: 3, norm: { peak: -2 }, vol: -8, prio: 2,
  desc: '재충전 시작: 손잡이 딸깍 + 천 스침 + 상승 마나 흡입',
  recipe(S) {
    S.burst(S.out, 0.015, { type: 'bandpass', freq: 2400, Q: 3, a: 0.0004, tau: 0.004, level: 0.8 });
    S.burst(S.out, 0, { color: 'pink', type: 'bandpass', freq: 1800, Q: 0.8, a: 0.04, tau: 0.07, level: 0.35 });
    // rising swell
    const n = S.noise2('pink', 0, 0.8);
    const bp = S.f('bandpass', 400, 1.6); S.exp(bp.frequency, 0, [[0, 400], [0.5, 3200]]);
    const v = S.g(0); S.lin(v.gain, 0, [[0, 0], [0.45, 0.5]]); v.gain.setTargetAtTime(0, 0.47, 0.1);
    S.to(n, bp, v, S.out);
    for (const [f, l] of [[220, 0.22], [330, 0.15], [440, 0.08]]) {
      const o = S.osc('sine', f, 0.05, 0.75); S.exp(o.frequency, 0.05, [[0, f], [0.45, f * 1.5]]);
      const g = S.g(0); S.lin(g.gain, 0.05, [[0, 0], [0.38, l]]); g.gain.setTargetAtTime(0, 0.45, 0.08);
      S.to(S.am(o, 0.05, 0.75, 14, 0.4), g, S.out);
    }
    S.grains(S.out, 0.12, { count: 14, span: 0.45, tauSpan: 10, fmin: 3500, fmax: 9000, dmin: 0.02, dmax: 0.08, level: 0.12 });
  },
};

W.wpn_reload_loop = {
  cat: 'weapon', bus: 'sfx', dur: 2.8, ch: 2, vars: 1, loop: { len: 2.4, mode: 'xfade', x: 0.4 }, norm: { peak: -4 }, vol: -14, prio: 2,
  desc: '재충전 채널링 루프: 낮은 웅웅 + 반짝이는 배음 + 소용돌이 노이즈',
  recipe(S) {
    const D = 2.8;
    const hum = S.osc('sawtooth', 110, 0, D); const lp = S.f('lowpass', 900, 0.8);
    S.to(S.am(hum, 0, D, 7, 0.3), lp, S.g(0.22), S.out);
    for (const [f, l] of [[220, 0.12], [330, 0.08], [1320, 0.035], [1980, 0.025], [2640, 0.018]]) {
      const o = S.osc('sine', f * S.j(1, 0.003), 0, D);
      S.to(S.am(o, 0, D, S.r(0.9, 2.6), 0.6), S.g(l), S.out);
    }
    const n = S.noise2('pink', 0, D); const bp = S.f('bandpass', 1500, 2.2);
    S.wander(bp.frequency, 0, D, 800, 2600, 6);
    S.to(n, bp, S.g(0.35), S.out);
    S.grains(S.out, 0, { count: 34, span: D - 0.1, tauSpan: 1e3, fmin: 3000, fmax: 9500, dmin: 0.02, dmax: 0.09, level: 0.12, dur: D });
  },
};

W.wpn_reload_end = {
  cat: 'weapon', bus: 'sfx', dur: 0.9, ch: 2, vars: 3, norm: { peak: -1.5 }, vol: -6, prio: 2,
  desc: '재충전 완료: 걸쇠 딸깍 + 짧은 쿵 + 화음 차임',
  recipe(S) {
    const p = S.j(1, 0.02);
    const o = S.bus();
    S.burst(o, 0, { type: 'bandpass', freq: 3000, Q: 3, a: 0.0003, tau: 0.004, level: 0.9 });
    S.burst(o, 0.035, { type: 'bandpass', freq: 1900, Q: 3, a: 0.0003, tau: 0.005, level: 0.8 });
    S.burst(o, 0.03, { color: 'pink', type: 'lowpass', freq: 2000, freqTo: 300, sweep: 0.08, a: 0.002, tau: 0.05, level: 0.6 });
    S.thump(o, 0.03, { f0: 95, f1: 60, sweep: 0.04, tau: 0.04, level: 0.6 });
    S.modal(o, 0.04, { f0: 880 * p, dur: 0.85, level: 0.22, partials: [[1, 1, 0.7], [1.26, 0.8, 0.6], [1.498, 0.8, 0.55], [2, 0.4, 0.4], [2.52, 0.25, 0.3], [3.0, 0.15, 0.2]] });
    S.reverb(o, S.out, 'shimmer', 0.12);
  },
};

W.wpn_reload_cancel = {
  cat: 'weapon', bus: 'sfx', dur: 0.6, ch: 2, vars: 2, norm: { peak: -3 }, vol: -12, prio: 2,
  desc: '재충전 취소: 흩어지는 마나 — 하강 FM + 짧은 지직',
  recipe(S) {
    const o = S.bus();
    S.fm(o, 0, { fc: 900, fcTo: 180, sweep: 0.3, ratio: 1.5, index: 1.5, indexTo: 0.2, dur: 0.45, a: 0.004, tau: 0.08, level: 0.4 });
    S.crackle(o, 0, { dur: 0.2, rate: 900, tau: 0.06, hp: 2500, level: 0.5 });
    S.burst(o, 0, { color: 'pink', type: 'bandpass', freq: 2000, freqTo: 500, sweep: 0.25, Q: 1, a: 0.005, tau: 0.08, level: 0.4, stereo: true });
  },
};

W.wpn_ads_in = {
  cat: 'weapon', bus: 'sfx', dur: 0.4, ch: 2, vars: 3, norm: { peak: -3 }, vol: -14, prio: 1,
  desc: '조준: 가죽·천 스침 + 수정 조준경 반짝',
  recipe(S) {
    S.burst(S.out, 0, { color: 'pink', type: 'bandpass', freq: 1400, Q: 0.8, a: 0.03, tau: 0.045, level: 0.7, stereo: true });
    S.creak(S.out, 0.02, { dur: 0.14, f0: 80, f1: 130, modes: [520, 1100, 2300], Q: 9, level: 0.12 });
    S.modal(S.out, 0.07, { f0: S.j(4800, 0.02), dur: 0.3, level: 0.12, partials: [[1, 1, 0.16], [1.5, 0.5, 0.12], [2.23, 0.3, 0.08]] });
  },
};

W.wpn_ads_out = {
  cat: 'weapon', bus: 'sfx', dur: 0.3, ch: 2, vars: 3, norm: { peak: -3 }, vol: -16, prio: 1,
  desc: '조준 해제: 부드러운 스침',
  recipe(S) {
    S.burst(S.out, 0, { color: 'pink', type: 'bandpass', freq: 1100, Q: 0.7, a: 0.025, tau: 0.04, level: 0.7, stereo: true });
    S.burst(S.out, 0.06, { color: 'pink', type: 'lowpass', freq: 500, a: 0.002, tau: 0.02, level: 0.35 });
  },
};

W.wpn_equip = {
  cat: 'weapon', bus: 'sfx', dur: 0.75, ch: 2, vars: 3, norm: { peak: -2 }, vol: -8, prio: 2,
  desc: '꺼내기: 휘두름 + 손잡이 톡 + 각성 반짝임',
  recipe(S) {
    const n = S.noise2('pink', 0, 0.4); const bp = S.f('bandpass', 600, 1.2); S.exp(bp.frequency, 0, [[0, 600], [0.2, 2400]]);
    const v = S.g(0); S.lin(v.gain, 0, [[0, 0], [0.12, 0.6]]); v.gain.setTargetAtTime(0, 0.14, 0.05);
    S.to(n, bp, v, S.out);
    S.modal(S.out, 0.17, { f0: S.j(420, 0.05), dur: 0.15, level: 0.5, strike: 0.4, partials: [[1, 1, 0.06], [2.4, 0.5, 0.04], [4.1, 0.25, 0.025]] });
    for (const [f, l] of [[660, 0.15], [990, 0.1], [1320, 0.06]]) {
      const o = S.osc('sine', f, 0.15, 0.55); S.exp(o.frequency, 0.15, [[0, f * 0.8], [0.2, f]]);
      const g = S.g(0); S.lin(g.gain, 0.15, [[0, 0], [0.15, l]]); g.gain.setTargetAtTime(0, 0.32, 0.08);
      S.to(o, g, S.out);
    }
    S.grains(S.out, 0.2, { count: 12, span: 0.3, tauSpan: 0.2, fmin: 4000, fmax: 9000, dmin: 0.02, dmax: 0.07, level: 0.12 });
  },
};

// ------------------------------------------------------------- projectiles
W.proj_flyby = {
  cat: 'weapon', bus: 'sfx', dur: 0.55, ch: 1, vars: 4, norm: { peak: -1.5 }, vol: -4, ref: 2, send: 0.1, prio: 2,
  desc: '근접 통과음: 도플러로 내려가는 쉬익 + 지글거림',
  recipe(S) {
    const p = S.j(1, 0.08), tp = S.r(0.17, 0.22);
    const env = (g, peak) => { S.exp(g.gain, 0, [[0, 0.001], [tp, peak]]); g.gain.setTargetAtTime(0, tp, 0.06); return g; };
    const n = S.noise('pink', 0, 0.55); const bp = S.f('bandpass', 2800 * p, 1.4); S.exp(bp.frequency, 0, [[0, 2800 * p], [0.4, 750 * p]]);
    S.to(n, bp, env(S.g(0), 1), S.out);
    const o = S.osc('sine', 1600 * p, 0, 0.55); S.exp(o.frequency, 0, [[0, 1600 * p], [0.4, 700 * p]]);
    S.to(o, env(S.g(0), 0.18), S.out);
    S.crackle(S.out, tp - 0.08, { dur: 0.2, rate: 900, tau: 0.08, hp: 2500, level: 0.35 });
  },
};

// ------------------------------------------------------------- equipment
W.eq_throw = {
  cat: 'equipment', bus: 'sfx', dur: 0.7, ch: 2, vars: 3, norm: { peak: -2 }, vol: -6, prio: 2,
  desc: '충격파 투척: 휘두름 + 룬 웅웅',
  recipe(S) {
    S.burst(S.out, 0, { color: 'pink', type: 'bandpass', freq: 500, freqTo: 2000, sweep: 0.25, Q: 1.1, a: 0.1, tau: 0.07, level: 0.8, stereo: true });
    S.fm(S.out, 0.03, { fc: 220, fcTo: 440, sweep: 0.3, ratio: 2, index: 1, dur: 0.6, a: 0.06, tau: 0.12, level: 0.35, hold: 0.1 });
    S.grains(S.out, 0.05, { count: 10, span: 0.3, tauSpan: 0.2, fmin: 2500, fmax: 6000, dmin: 0.02, dmax: 0.06, level: 0.15 });
  },
};

W.eq_ward_up = {
  cat: 'equipment', bus: 'sfx', dur: 1.5, ch: 2, vars: 2, norm: { peak: -1.5 }, vol: -4, prio: 3,
  desc: '수호 결계 전개: 상승 FM + 합창풍 화음 팽창 + 수정 반짝',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.g(1), S.out);
    S.fm(sum, 0, { fc: 200, fcTo: 820, sweep: 0.38, ratio: 1.5, index: 2, indexTo: 0.5, dur: 0.9, a: 0.02, tau: 0.18, level: 0.4, hold: 0.25 });
    const pad = S.g(1); const lp = S.f('lowpass', 3200, 0.7); S.to(pad, lp, sum);
    for (const [f, pan] of [[220, -0.4], [277.2, 0.3], [329.6, -0.2], [440, 0.45], [554.4, 0]]) {
      const o = S.pw('organ', f, 0, 1.4); const g = S.g(0); S.ahr(g.gain, 0, 0.12, 0.22, 0.22, 0.28);
      S.to(o, g, S.sp(pan), pad);
    }
    S.burst(sum, 0, { color: 'white', type: 'highpass', freq: 2000, a: 0.0005, tau: 0.01, level: 0.4 });
    S.thump(sum, 0, { f0: 120, f1: 55, sweep: 0.12, tau: 0.08, level: 0.6 });
    S.grains(S.out, 0.05, { count: 30, span: 0.8, tauSpan: 0.4, fmin: 3000, fmax: 10000, dmin: 0.03, dmax: 0.15, level: 0.12 });
    S.reverb(sum, S.out, 'shimmer', 0.35);
  },
};

W.eq_ward_loop = {
  cat: 'equipment', bus: 'sfx', dur: 3.5, ch: 2, vars: 1, loop: { len: 3, mode: 'xfade', x: 0.5 }, norm: { peak: -6 }, vol: -16, prio: 2,
  desc: '결계 유지 루프: 맥놀이 웅웅 + 미세한 반짝 노이즈',
  recipe(S) {
    const D = 3.5;
    for (const [f, l, pan] of [[110, 0.3, 0], [110.6, 0.25, 0], [220, 0.2, -0.3], [330.4, 0.12, 0.3], [440, 0.06, 0]]) {
      const o = S.pw('organ', f, 0, D);
      S.to(S.am(o, 0, D, S.r(2.5, 3.5), 0.3), S.g(l), S.sp(pan), S.out);
    }
    const n = S.noise2('white', 0, D); const bp = S.f('bandpass', 3000, 3); S.wander(bp.frequency, 0, D, 2000, 4500, 5);
    S.to(n, bp, S.g(0.12), S.out);
  },
};

W.eq_ward_hit = {
  cat: 'equipment', bus: 'sfx', transient: true, dur: 1.0, ch: 2, vars: 4, norm: { peak: -1.5 }, vol: -4, ref: 3, prio: 2,
  desc: '결계 피격: 유리질 공명 "웅" + 딱 + 쿵',
  recipe(S) {
    const p = S.j(1, 0.06);
    const o = S.bus();
    S.modal(o, 0, { f0: 380 * p, dur: 0.95, level: 0.5, strike: 0.3, bend: -0.04, partials: [[1, 1, 0.6], [1.58, 0.7, 0.45], [2.3, 0.5, 0.35], [3.1, 0.35, 0.25], [4.2, 0.25, 0.18]] });
    S.burst(o, 0, { color: 'white', type: 'highpass', freq: 2500, a: 0.0003, tau: 0.004, level: 0.7 });
    S.crackle(o, 0, { dur: 0.15, rate: 1500, tau: 0.04, hp: 2500, level: 0.5 });
    S.thump(o, 0, { f0: 140, f1: 80, sweep: 0.06, tau: 0.05, level: 0.7 });
    S.reverb(o, S.out, 'shimmer', 0.18);
  },
};

W.eq_ward_down = {
  cat: 'equipment', bus: 'sfx', dur: 1.4, ch: 2, vars: 2, norm: { peak: -2 }, vol: -6, prio: 2,
  desc: '결계 소멸: 하강 FM + 흩어지는 반짝임',
  recipe(S) {
    const o = S.bus();
    S.fm(o, 0, { fc: 800, fcTo: 140, sweep: 0.6, ratio: 1.5, index: 1.5, indexTo: 0.2, dur: 1.0, a: 0.01, tau: 0.2, level: 0.4, hold: 0.2 });
    S.burst(o, 0, { color: 'pink', type: 'bandpass', freq: 2500, freqTo: 400, sweep: 0.5, Q: 1, a: 0.01, tau: 0.15, level: 0.4, stereo: true });
    S.grains(o, 0.02, { count: 45, span: 0.9, tauSpan: 0.35, fmin: 2500, fmax: 9000, dmin: 0.015, dmax: 0.08, level: 0.25 });
    S.reverb(o, S.out, 'shimmer', 0.2);
  },
};

W.eq_blink = {
  cat: 'equipment', bus: 'sfx', dur: 0.8, ch: 2, vars: 3, norm: { peak: -1.5 }, vol: -3, prio: 3,
  desc: '순보: 역재생 같은 흡입 + 급강하 "즈윕" + 공기 펑',
  recipe(S) {
    const tc = S.r(0.15, 0.17);
    const o = S.bus();
    const n = S.noise2('pink', 0, 0.3); const bp = S.f('bandpass', 1200, 1);
    S.exp(bp.frequency, 0, [[0, 600], [tc, 2600]]);
    const v = S.g(0); S.exp(v.gain, 0, [[0, 0.001], [tc, 1]]); v.gain.setTargetAtTime(0, tc, 0.012);
    S.to(n, bp, v, o);
    S.fm(o, tc - 0.02, { fc: 2600, fcTo: 170, sweep: 0.12, ratio: 1.5, index: 1.8, indexTo: 0.2, dur: 0.3, a: 0.002, tau: 0.05, level: 0.45 });
    S.thump(o, tc, { f0: 160, f1: 55, sweep: 0.05, tau: 0.035, level: 0.8 });
    S.burst(o, tc, { color: 'pink', type: 'bandpass', freq: 800, Q: 0.8, a: 0.003, tau: 0.11, level: 0.35, stereo: true });
    S.reverb(o, S.out, 'shimmer', 0.12);
  },
};

// ------------------------------------------------------------- explosions
function debris(S, dest, t, { count = 140, span = 2.0, level = 0.5, chunks = 8 } = {}) {
  // pebbles + grit: resonant noise grains, sparser and duller with time
  // distance-darkened: steep low-pass after the resonators
  const bus = S.g(1); S.to(bus, S.f('lowpass', 4200, 0.7), S.f('lowpass', 5200, 0.7), S.f('highpass', 120, 0.7), dest);
  S.grains(bus, t, { kind: 'noise', count, span, tauSpan: span * 0.3, fmin: 700, fmax: 4200, dmin: 0.003, dmax: 0.02, level, amin: 0.1, amax: 1, Q: 3.5 });
  for (let i = 0; i < chunks; i++) {
    const tt = t + Math.pow(S.rng.next(), 1.6) * span * 0.6;
    S.thump(bus, tt, { f0: S.r(150, 260), f1: S.r(75, 115), sweep: 0.03, tau: S.r(0.02, 0.05), level: S.r(0.1, 0.26) * Math.exp(-(tt - t) * 1.2), a: 0.003 });
  }
}

W.exp_shockwave = {
  cat: 'explosion', bus: 'sfx', transient: { headMs: 15, ratio: 0.86 }, dur: 3.6, ch: 2, vars: 3, norm: { peak: -1 }, vol: 0, ref: 6, rolloff: 0.8, send: 0.4, prio: 4, poly: 3,
  desc: '비전 충격파 폭발: 압력 크랙 + 공기 "훔프" + 서브 + 룬 파열 + 굴러떨어지는 잔해',
  recipe(S) {
    const sum = punch(S, 1.6, 0.62);
    crack(S, 0, { level: 1.1, hp: 1200, bright: 3000, tau: 0.005 });
    // whoomp: air displacement — low-passed noise with a falling cutoff
    S.burst(sum, 0, { color: 'pink', type: 'lowpass', freq: 2400, freqTo: 130, sweep: 0.42, Q: 0.9, a: 0.003, tau: 0.2, level: 1.5, stereo: true });
    S.thump(sum, 0, { f0: 64, f1: 26, sweep: 0.45, tau: 0.32, level: 1.4, a: 0.003, drive: 2 });
    // rune burst: FM growl falling + glassy chime spray
    S.fm(sum, 0, { fc: 180, fcTo: 70, sweep: 0.55, ratio: 1.5, index: 5, indexTo: 0.5, dur: 1.2, a: 0.008, tau: 0.22, level: 0.3 });
    S.grains(S.out, 0.01, { count: 26, span: 0.45, tauSpan: 0.12, fmin: 2600, fmax: 7500, dmin: 0.02, dmax: 0.1, level: 0.07 });
    // debris raining down
    debris(S, S.out, 0.15, { count: 130, span: 2.2, level: 0.22, chunks: 9 });
    // long low roll-off + outdoor reflections
    S.burst(S.out, 0.02, { color: 'brown', type: 'lowpass', freq: 220, a: 0.05, tau: 0.7, level: 0.5, stereo: true });
    S.reverb(sum, S.out, 'vista', 0.55, { lp: 3500, hp: 120 });
  },
};

W.exp_orb_small = {
  cat: 'explosion', bus: 'sfx', transient: { headMs: 15, ratio: 0.86 }, dur: 2.0, ch: 2, vars: 3, norm: { peak: -1 }, vol: -3, ref: 4, send: 0.38, prio: 3, poly: 3,
  desc: '적 구체 폭발: 작은 훔프 + 병든 녹색 지글거림 + 잔해',
  recipe(S) {
    const sum = punch(S, 1.8, 0.62);
    crack(S, 0, { level: 1.05, hp: 1600, bright: 3600, tau: 0.004 });
    S.burst(sum, 0, { color: 'pink', type: 'lowpass', freq: 1800, freqTo: 200, sweep: 0.25, a: 0.003, tau: 0.11, level: 1.3, stereo: true });
    S.thump(sum, 0, { f0: 82, f1: 40, sweep: 0.14, tau: 0.14, level: 1.1, drive: 1.5 });
    S.crackle(sum, 0, { dur: 0.45, rate: 2400, tau: 0.12, hp: 1800, level: 0.55 });
    S.fm(sum, 0, { fc: 300, fcTo: 120, sweep: 0.3, ratio: 0.5, index: 3, indexTo: 0.5, dur: 0.6, type: 'sawtooth', a: 0.003, tau: 0.1, level: 0.22 });
    debris(S, S.out, 0.08, { count: 45, span: 1.0, level: 0.2, chunks: 3 });
    S.reverb(sum, S.out, 'open', 0.35, { lp: 4500 });
  },
};

export default W;
