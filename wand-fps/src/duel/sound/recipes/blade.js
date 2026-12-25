// OWNER: duel/sound. The rapier in the air: cuts, thrust, swordlight, flourishes, hum.
// Own blade = stereo, the sweep is baked in (slash1 right to left, slash2 left to right).
// t = 0 is the tick of the ACTION event; the loudest moment sits in the active window of moves.js.
import { glue, swish, stroke, steel, curve, grit, pad } from './kit.js';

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
// Two halves. The AIR is one held voice per family; ../air.js drives its loudness and pitch with the tip of the
// blade, so it is loud where the picture is fast and nowhere else. The CONTACTS (leather, rings, a blade stopped
// dead) belong to the beats and never whistle. Three families, three materials: wrist = a thin steel whistle,
// circle = a round, hollow glass tone, reverse = leather and rings with hardly any whistle.
const show = { ...own, send: 0.06, prio: 1, poly: 4 };
const air = { ...show, prio: 2, poly: 2, dur: 1.2, vars: 1, loop: { len: 1.2, mode: 'xfade', x: 0.2 }, norm: { peak: -4 } };
/** The tone a thin edge sings in the wind: steady in loudness, never quite steady in pitch. */
function aeolian(S, dest, L, f, level, drift = 0.03, type = 'sine') {
  const o = S.osc(type, f, 0, L); S.wander(o.frequency, 0, L, f * (1 - drift), f * (1 + drift), 18); S.to(o, S.g(level), dest);
}
const band = (S, dest, L, color, f, Q, level) => S.to(S.noise(color, 0, L), S.f('bandpass', f, Q), S.g(level), dest);
/** The voice goes round the ear `hz` times a second from the start of the clip on. */
const orbit = (S, L, hz, wide) => { const pn = new StereoPannerNode(S.ac); curve(pn.pan, 0, L, (u) => wide * Math.sin(u * L * hz * Math.PI * 2 + 0.6)); pn.connect(S.out); return pn; };

B.duel_air_wrist = {
  ...air, vol: -9.5,
  desc: '손목 돌리기의 바람(반복): 얇은 쇠 휘파람. 크기와 높이는 칼끝의 속도',
  recipe(S) {
    const L = 1.45, o = orbit(S, L, 3.4, 0.4);
    aeolian(S, o, L, 2350, 0.16, 0.035); aeolian(S, o, L, 3560, 0.07, 0.03); aeolian(S, o, L, 4720, 0.03, 0.03);
    band(S, o, L, 'white', 2400, 7, 1.5); band(S, o, L, 'white', 5200, 3, 0.28); band(S, o, L, 'pink', 700, 0.8, 0.22);
  },
};
B.duel_air_circle = {
  ...air, vol: -7,
  desc: '원 돌리기의 바람(반복): 속이 빈 둥근 유리 울림. 한 바퀴에 한 번 부풀고, 고리가 닫히기 전에 끝난다',
  recipe(S) {
    const L = 1.45, o = orbit(S, L, 2.4, 0.55);
    aeolian(S, o, L, 587.3, 0.22, 0.012); aeolian(S, o, L, 881, 0.17, 0.012); aeolian(S, o, L, 1174.7, 0.1, 0.01); aeolian(S, o, L, 2349, 0.04, 0.008);
    band(S, o, L, 'pink', 620, 2.2, 1.5); band(S, o, L, 'white', 1250, 5, 0.6);
  },
};
B.duel_air_reverse = {
  ...air, vol: -7.5,
  desc: '바로잡기(반복): 손잡이가 손가락 마디를 하나씩 타 넘으며 구르는 가죽 소리와 가드 고리의 잘그락. 휘파람 없음',
  recipe(S) {
    const L = 1.45, N = 21, o = orbit(S, L, 2, 0.25);
    for (let i = 0; i < L * N - 1; i++) {                    // knuckle after knuckle: 21 a second at rate 1
      const t = (i + 0.2) / N * S.r(0.99, 1.01);
      S.thump(o, t, { f0: 330 * S.r(0.9, 1.1), f1: 190, sweep: 0.012, tau: 0.01, level: 0.62 * S.r(0.75, 1) });
      if (i % 2 === 0) steel(S, o, t + S.r(0, 0.02), { f0: 5000 * S.r(0.78, 1.3), level: 0.15 * S.r(0.5, 1), t60: S.r(0.06, 0.13), beat: 21, strike: 0.25, partials: [[1, 1, 1], [1.83, 0.55, 0.7], [2.9, 0.3, 0.5]] });
    }
    S.to(S.am(S.noise('pink', 0, L), 0, L, N, 0.75, 'triangle'), S.f('bandpass', 700, 0.9), S.g(0.95), o);
    band(S, o, L, 'pink', 260, 0.8, 0.5);
  },
};
B.duel_air_salute = {
  ...air, vol: -9,
  desc: '검례의 바람(반복): 옅은 자락의 바람 위에 날이 두 음으로 길게 운다',
  recipe(S) { const L = 1.45, o = orbit(S, L, 1.1, 0.25); band(S, o, L, 'pink', 480, 1.1, 0.5); band(S, o, L, 'white', 1500, 5, 1); aeolian(S, o, L, 1762, 0.2, 0.012); aeolian(S, o, L, 2640, 0.08, 0.012); },
};

const at = (S, pan) => { const q = S.sp(pan); q.connect(S.out); return q; };
/** A few small rings hanging on the guard. */
const rings = (S, dest, t, { n, span, f = 5200, level }) => { for (let i = 0; i < n; i++) steel(S, dest, t + span * Math.pow(i / Math.max(1, n - 1), 0.8) * S.r(0.92, 1.05), { f0: f * S.r(0.78, 1.3), level: level * S.r(0.55, 1), t60: S.r(0.09, 0.2), beat: 21, strike: 0.25, partials: [[1, 1, 1], [1.83, 0.55, 0.7], [2.9, 0.3, 0.5]] }); };
/** Leather over leather: many soft, dull contacts that stick and slip. */
const leather = (S, dest, t, dur, level, env = (u) => Math.sin(Math.PI * u)) => {
  grit(S, dest, t, { dur, rate: 340, env, f: [260, 1500], d: [0.002, 0.007], Q: 1.6, level });
  const n = S.noise('pink', t, dur), v = S.g(0); curve(v.gain, t, dur, (u) => level * 0.8 * env(u)); S.to(S.am(n, t, dur, 38, 0.7, 'triangle'), S.f('bandpass', 620, 1.1), v, dest);
};

B.duel_wrist_set = {
  ...show, dur: 0.16, vars: 4, norm: { peak: -5 }, vol: -24,
  desc: '손목을 감는 순간: 장갑 가죽이 손잡이에 조이는 소리',
  recipe(S) { leather(S, S.out, 0, 0.11, 0.8, (u) => (1 - u) * Math.min(1, u * 14)); S.thump(S.out, 0.001, { f0: 210, f1: 130, sweep: 0.02, tau: 0.016, level: 0.35 }); },
};
B.duel_wrist_ring = {
  ...show, dur: 0.5, vars: 4, norm: { peak: -5 }, vol: -18,
  desc: '칼끝이 가장 빠른 때: 얇은 날이 울음 하나를 놓는다',
  recipe(S) { const j = S.j(1, 0.05); steel(S, S.out, 0, { f0: 1980 * j, level: 0.3, t60: 0.34, strike: 0, a: 0.012, beat: 7, partials: [[1, 1, 1], [1.503, 0.6, 0.8], [2.756, 0.4, 0.5]] }); },
};
B.duel_wrist_stop = {
  ...show, dur: 0.34, vars: 4, norm: { peak: -3 }, vol: -15.5,
  desc: '돌던 날이 딱 멎는다: 짧게 죽는 쇠, 주먹이 닫히는 톡',
  recipe(S) {
    const j = S.j(1, 0.06);
    S.burst(S.out, 0, { type: 'highpass', freq: 3200, tau: 0.0022, a: 0.0002, level: 0.55 });
    S.thump(S.out, 0.0005, { f0: 330 * j, f1: 170, sweep: 0.014, tau: 0.016, level: 0.6 });
    const q = at(S, 0.2); steel(S, q, 0.0005, { f0: 905 * j, level: 0.3, t60: 0.16, beat: 11, strike: 0.4 });
  },
};
B.duel_circle_write = {
  ...show, dur: 0.3, vars: 2, norm: { peak: -6 }, vol: -26, send: 0.12,
  desc: '빛으로 원을 긋기 시작: 젖은 잔 테두리를 문지르는 첫 떨림',
  recipe(S) { pad(S, S.out, 0, { dur: 0.24, notes: [[1174.7, 0.3, -0.3], [1762, 0.2, 0.3], [2349, 0.08]], env: (u) => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 1.5), beat: 3 }); S.grains(S.out, 0, { count: 12, span: 0.16, tauSpan: 0.07, fmin: 3800, fmax: 7800, dmin: 0.008, dmax: 0.03, level: 0.06 }); },
};
B.duel_circle_close = {
  ...show, dur: 0.7, vars: 3, norm: { peak: -3 }, vol: -13, send: 0.16,
  desc: '고리가 닫힘: 속이 빈 툭, 그 위로 맑은 잔 울림 하나',
  recipe(S) {
    const j = S.j(1, 0.03);
    S.thump(S.out, 0, { f0: 260 * j, f1: 147, sweep: 0.018, tau: 0.032, level: 0.95 });
    S.burst(S.out, 0, { color: 'pink', freq: 900 * j, Q: 1.2, a: 0.0006, tau: 0.01, level: 1 });
    S.modal(S.out, 0.001, { f0: 587.3, partials: [[1, 0.8, 0.09], [2.0, 0.5, 0.4], [3.0, 0.32, 0.36], [5.01, 0.1, 0.2]], dur: 0.6, level: 0.3, a: 0.0006, jitter: 0.002 });
  },
};
B.duel_circle_answer = {
  ...show, dur: 0.45, vars: 3, norm: { peak: -3 }, vol: -17,
  desc: '고리 한가운데를 찌르고 멈춘 칼끝: 바늘 같은 츳, 높은 쇠 한 가닥',
  recipe(S) {
    const j = S.j(1, 0.04);
    S.burst(S.out, 0, { freq: 4300 * j, freqTo: 6800, sweep: 0.03, Q: 1.4, a: 0.004, tau: 0.012, level: 0.9 });
    steel(S, S.out, 0.004, { f0: 2640 * j, level: 0.2, t60: 0.3, beat: 8, strike: 0.2, partials: [[1, 1, 1], [1.5, 0.5, 0.7]] });
  },
};
B.duel_reverse_roll = {
  ...show, dur: 0.26, vars: 4, norm: { peak: -4 }, vol: -20,
  desc: '손가락이 풀린다: 가죽이 손잡이에서 떨어지고 가드의 고리가 첫 소리를 낸다 (구르는 소리는 duel_air_reverse)',
  recipe(S) {
    S.thump(S.out, 0, { f0: 290, f1: 180, sweep: 0.012, tau: 0.012, level: 0.6 });
    leather(S, S.out, 0, 0.08, 0.8, (u) => Math.min(1, u * 12) * (1 - u));
    const q = at(S, 0.2); rings(S, q, 0.004, { n: 4, span: 0.07, level: 0.16 });
  },
};
B.duel_reverse_catch = {
  ...show, dur: 0.4, vars: 4, norm: { peak: -2 }, vol: -15,
  desc: '받아 쥠: 손바닥이 손잡이를 단단히 채는 턱, 고리들이 한꺼번에 멎는다',
  recipe(S) {
    const j = S.j(1, 0.06);
    S.thump(S.out, 0, { f0: 190 * j, f1: 92, sweep: 0.022, tau: 0.036, level: 1.1, drive: 1.5 });
    S.burst(S.out, 0, { color: 'pink', freq: 780 * j, Q: 0.8, a: 0.0008, tau: 0.013, level: 1.5 });
    leather(S, S.out, 0.012, 0.09, 0.4, (u) => 1 - u);
    const q = at(S, 0.2); rings(S, q, 0.001, { n: 4, span: 0.014, f: 4300, level: 0.13 });
    steel(S, q, 0.001, { f0: 742 * j, level: 0.1, t60: 0.12, beat: 6, strike: 0.3 });
  },
};
B.duel_flick = {
  ...show, dur: 0.24, vars: 4, norm: { peak: -4 }, vol: -20,
  desc: '칼끝을 채는 손목: 소매 끝이 탁 치고 날이 파르르 떤다',
  recipe(S) {
    const j = S.j(1, 0.08);
    S.burst(S.out, 0, { color: 'pink', freq: 1700 * j, Q: 0.9, a: 0.0008, tau: 0.008, level: 1.2 });
    steel(S, at(S, 0.2), 0.001, { f0: 1420 * j, level: 0.2, t60: 0.16, beat: 27, strike: 0.2, partials: [[1, 1, 1], [2.756, 0.6, 0.7]] });
  },
};
B.duel_shake = {
  ...show, dur: 0.3, vars: 4, norm: { peak: -4 }, vol: -22,
  desc: '날에 묻은 것을 턴다: 돌가루가 튀어 흩어지고 날이 잔떨림으로 남는다',
  recipe(S) {
    grit(S, S.out, 0, { dur: 0.13, rate: 300, env: (u) => Math.pow(1 - u, 1.3), f: [1800, 6500], d: [0.001, 0.004], level: 0.6 });
    const q = at(S, -0.2); steel(S, q, 0, { f0: 780 * S.j(1, 0.05), level: 0.12, t60: 0.22, beat: 31, strike: 0.2 });
  },
};
B.duel_finish = {
  ...show, dur: 0.6, vars: 3, norm: { peak: -3 }, vol: -10,
  desc: '마무리 털기: 채던 칼끝이 허공에 딱 박히고, 긴 날이 부르르 떤다',
  recipe(S) {
    const j = S.j(1, 0.05);
    S.burst(at(S, 0.2), 0, { freq: 2600 * j, Q: 0.7, a: 0.0004, tau: 0.007, level: 1.1 });
    S.burst(S.out, 0, { type: 'highpass', freq: 3400, a: 0.0003, tau: 0.005, level: 0.6 });
    S.thump(S.out, 0, { f0: 280, f1: 110, sweep: 0.022, tau: 0.026, level: 0.75 });
    // stopped dead: the long blade shivers
    const q = at(S, 0.3); steel(S, q, 0.001, { f0: 640 * j, level: 0.16, t60: 0.42, beat: 13, strike: 0.2, partials: [[1, 0.7, 1], [2.756, 1, 0.8], [5.404, 0.5, 0.45]] });
  },
};
B.duel_salute_raise = {
  ...show, dur: 2.2, vars: 1, norm: { peak: -4 }, vol: -12, send: 0.2,
  desc: '칼을 세워 올림: 길게 뽑혀 나오며 점점 밝아지는 쇠의 울음',
  recipe(S) {
    const P = [[1, 0.7, 1], [1.5, 0.45, 0.9], [2.756, 0.6, 0.75], [4.1, 0.3, 0.55], [5.404, 0.24, 0.45]];
    steel(S, at(S, -0.15), 0, { f0: 587.3, level: 0.3, t60: 2, beat: 2.4, strike: 0, a: 0.2, partials: P });
    steel(S, at(S, 0.2), 0.05, { f0: 881, level: 0.18, t60: 1.5, beat: 3.1, strike: 0, a: 0.24, partials: P });
    // the edge drawn along leather
    const n = S.noise('white', 0, 0.42), bp = S.f('bandpass', 2600, 6), v = S.g(0); S.exp(bp.frequency, 0, [[0, 1900], [0.4, 6200]]); curve(v.gain, 0, 0.42, (u) => 0.45 * Math.sin(Math.PI * Math.pow(u, 0.7)) ** 2); S.to(n, bp, v, S.out);
  },
};
B.duel_salute = {
  ...show, dur: 1.6, vars: 1, norm: { peak: -4 }, vol: -14, send: 0.24,
  desc: '검례: 칼이 얼굴 앞에 멎는다 — 가드가 가슴에 닿는 낮은 울림과 한 점의 종',
  recipe(S) {
    S.thump(S.out, 0, { f0: 170, f1: 73.4, sweep: 0.04, tau: 0.1, level: 0.6, a: 0.004 });
    steel(S, S.out, 0.002, { f0: 293.7, level: 0.24, t60: 1.3, beat: 1.6, strike: 0.1, a: 0.006, partials: [[1, 0.6, 1], [2, 0.8, 0.9], [3, 0.4, 0.7], [4.02, 0.24, 0.5]] });
    leather(S, S.out, 0, 0.1, 0.25, (u) => 1 - u);
  },
};
B.duel_salute_lower = {
  ...show, dur: 0.8, vars: 1, norm: { peak: -5 }, vol: -18, send: 0.14,
  desc: '칼을 내림: 소매가 스치고, 울음이 한 음 내려앉으며 잦아든다',
  recipe(S) {
    swish(S, S.out, 0, { dur: 0.45, speed: stroke(0.4, 0.25, 0.35), f: [160, 700], Q: 0.9, level: 0.7, air: 0.6, color: 'pink' });
    steel(S, S.out, 0, { f0: 523.25, level: 0.14, t60: 0.7, beat: 2.4, strike: 0, a: 0.05, bend: 0.12, partials: [[1, 0.8, 1], [2, 0.4, 0.7]] });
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
