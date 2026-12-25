// OWNER: duel/motion. Parries. Four guards, one for each way the stone comes (blows.js names it), each with two
// answers, and the three beats that send a volley back.
//
//   a  a cut from my left       palm up, point high left, the hand low: the blade stands across under the eye
//   b  a cut from my right      hand low in the middle, point up and right
//   c  a blow from above        the arm goes up, the blade lies over the head, point left
//   d  a low blow (his dash)    point low left, wound outward round his blade
//
// parry_hit_*  perfect: it gives 4 degrees while the world stands still, then throws the stone back the way it came,
//              fastest in the first picture after the freeze. parry_set_*  a plain parry: it gives more and pushes less.
// Hit clips: t 0 contact, GIVE the bottom of the give (index.js times it to the end of the hit-stop), then the throw.
import { lerp, RAD } from '../math.js';

export const GIVE = 0.022;

const HOME_R = { p: [0.168, -0.172, -0.404], to: [10, 16, 52], f: 'soft' };
/**
 * The off hand gets out of the way of the stone: low left, then flung outward as the blow is thrown off.
 * w = 1 where the blades meet low on the left (a, d): it is drawn further out, so that no finger is under the sparks.
 */
const LEFT = {
  in: (w) => [
    { t: 0, p: [-0.196 - 0.03 * w, -0.186, -0.41], d: [14 - 12 * w, 34, 54], f: 'ready' },
    { t: 0.036, p: [-0.246 - 0.052 * w, -0.214, -0.404], d: [-2 - 6 * w, 36 - 4 * w, 52], f: 'flat' },
    { t: 0.18, p: [-0.244 - 0.05 * w, -0.214, -0.4], d: [-1 - 6 * w, 34 - 2 * w, 54], f: 'flat' },
    { t: 0.36, p: [-0.182, -0.184, -0.41], d: [23, 25, 61], f: 'ready' },
  ],
  hit: (g, w) => [
    { t: 0, p: [-0.246 - 0.052 * w, -0.214, -0.404], d: [-2 - 6 * w, 36 - 4 * w, 52], f: 'flat' },
    { t: GIVE, p: [-0.236 - 0.056 * w, -0.216, -0.39], d: [2 - 12 * w, 33, 50], f: ['flat', 'clench', 0.45], k: 0.4 },
    { t: 0.06, p: [-0.236 - 0.052 * g - 0.036 * w, -0.196, -0.384], d: [-10 * g, 32, 66], f: 'release' },
    { t: 0.13, p: [-0.236 - 0.062 * g - 0.016 * w, -0.19, -0.376], d: [-13 * g + 5 * w, 30, 70], f: ['release', 'ready', 0.3] },
    { t: 0.4, p: [-0.18, -0.182, -0.408], d: [22, 24, 62], f: 'ready' },
  ],
};

// [hand, seen [az, el, roll]] : on = the guard, give = under the weight, then where the throw passes, turns, comes back over
const WAYS = {
  a: {
    low: 1,
    lead: [[0.158, -0.158, -0.412], [-14, 18, 44]], half: [[0.14, -0.158, -0.424], [-31, 17, 26]],
    on: [[0.128, -0.164, -0.432], [-42, 14, 14]], give: [[0.14, -0.171, -0.412], [-38, 10.5, 12]],
    push: [[0.104, -0.13, -0.462], [-50, 32, 24]], top: [[0.106, -0.112, -0.462], [-43, 45, 34]], over: [[0.136, -0.118, -0.436], [-20, 44, 46]],
  },
  b: {
    lead: [[0.13, -0.18, -0.41], [2, 21, 36]], half: [[0.07, -0.18, -0.424], [18, 25, 8]],
    on: [[0.022, -0.17, -0.434], [28, 25, -10]], give: [[0.014, -0.178, -0.414], [23.5, 21.5, -10]],
    push: [[0.082, -0.158, -0.46], [46, 25, -8]], top: [[0.12, -0.142, -0.458], [52, 34, 4]], over: [[0.152, -0.142, -0.432], [38, 38, 26]],
  },
  c: {
    lead: [[0.176, -0.1, -0.41], [-14, 24, 96]], half: [[0.187, 0.01, -0.42], [-31, 21, 180]],
    on: [[0.19, 0.056, -0.426], [-40, 11.5, 236]], give: [[0.194, 0.042, -0.404], [-38, 7, 238]],
    push: [[0.182, 0.098, -0.468], [-28, 35, 222]], top: [[0.184, 0.092, -0.466], [-15, 46, 190]], over: [[0.188, 0.016, -0.438], [2, 44, 122]],
  },
  d: {
    low: 1,
    lead: [[0.162, -0.138, -0.41], [-17, 9, 42]], half: [[0.144, -0.108, -0.424], [-33, -4, 22]],
    on: [[0.13, -0.096, -0.434], [-42, -10, 10]], give: [[0.142, -0.1, -0.414], [-39, -14, 10]],
    push: [[0.104, -0.096, -0.462], [-53, 3, 8]], top: [[0.098, -0.086, -0.462], [-50, 27, 16]], over: [[0.128, -0.1, -0.438], [-28, 41, 38]],
  },
};
const key = (t, [p, to], more) => ({ t, p, to, f: 'grip', ...more });
const between = (a, b, w) => [a[0].map((v, i) => lerp(v, b[0][i], w)), a[1].map((v, i) => lerp(v, b[1][i], w))];

const guard = (id, W) => ({
  name: id === 'a' ? 'parry' : `parry_${id}`, dur: 0.36, out: [0.2, 0.44], in: { t: 0.055, snap: 0.45, carry: 0.4, point: 0.6 },
  R: [key(0, W.lead), key(0.018, W.half), key(0.036, W.on), key(0.06, between(W.on, W.give, 0.25)), key(0.18, between(W.on, W.give, 0.5)), { t: 0.36, ...HOME_R }],
  L: LEFT.in(W.low || 0),
});
const throwOff = (id, W) => ({
  name: id === 'a' ? 'parry_hit' : `parry_hit_${id}`, dur: 0.4, linkAt: 0.092, out: [0.2, 0.5], in: { t: 0.05, snap: 0.6, carry: 0.2 },
  R: [key(0, W.on), key(GIVE, W.give, { k: 0.3 }), key(0.043, W.push), key(0.082, W.top), key(0.165, W.over), { t: 0.4, ...HOME_R }],
  L: LEFT.hit(1, W.low || 0),
});
const hold = (id, W) => {
  const deep = between(W.on, W.give, 1.5), push = between(deep, W.push, 0.66), top = between(push, W.top, 0.5);
  return {
    name: id === 'a' ? 'parry_set' : `parry_set_${id}`, dur: 0.36, out: [0.13, 0.4], in: { t: 0.05, snap: 0.6, carry: 0.2 },
    R: [key(0, W.on), key(GIVE, deep, { k: 0.3 }), key(0.054, push), key(0.088, top, { k: 0.7 }), key(0.17, between(top, W.over, 0.7), { f: 'whip' }), { t: 0.36, ...HOME_R }],
    L: LEFT.hit(0.6, W.low || 0),
  };
};

// ------------------------------------------------------------------ a volley: three beats, each struck out of the last
/** `hold` = the blade is drawn back, `at` = steel on the stone, at full speed (index.js puts it on the tick it comes). */
const beat = (name, R, L, more) => ({ name, dur: 0.36, out: [0.17, 0.42], in: { t: 0.045, snap: 0.5, carry: 0.5 }, meet: { hold: 0.03, at: 0.06 }, R, L, ...more });
const off = (t, x, f, d = [0, 38, 54]) => ({ t, p: [x, -0.2, -0.396], d, f });
/**
 * A stone comes at the face and is taken STONE before the eye by the forte (combat/stones.js, which brings the last inches
 * by itself: reach.js). So each beat is written from that place outward: the blade turns about it, the fist goes round it.
 * at = which stone, [yaw, pitch, roll] = attitude of the sword, out = metres the forte still is from the place.
 */
export const STONE = [[0.004, 0.033, -0.746], [0.068, -0.003, -0.75], [0.056, 0.019, -0.754]], FORTE = 0.375;
const along = ([yaw, pitch]) => [Math.sin(yaw * RAD) * Math.cos(pitch * RAD), Math.sin(pitch * RAD), -Math.cos(yaw * RAD) * Math.cos(pitch * RAD)];
const taken = (i, d, out = [0, 0, 0]) => { const s = along(d); return { p: STONE[i].map((v, k) => v + out[k] - s[k] * FORTE), d }; };
// taken high left, driven up over the right shoulder
const first = (name, wind) => beat(name, [
    ...wind, { t: 0.06, ...taken(0, [-37, 31, 24]), f: 'grip', k: 1.7 },
    { t: 0.084, ...taken(0, [-16, 36, 28], [0.04, 0.03, 0]), f: 'grip' }, key(0.12, [[0.178, -0.112, -0.448], [26, 38, 34]]), key(0.19, [[0.2, -0.13, -0.42], [14, 30, 56]], { f: 'whip' }), { t: 0.36, ...HOME_R },
  ], [off(0, -0.2, 'ready'), off(0.045, -0.24, 'flat'), off(0.11, -0.29, 'release', [-12, 32, 66]), off(0.36, -0.182, 'ready', [23, 25, 61])]);
const VOLLEY = [
  first('parry_s1', [key(0, [[0.15, -0.166, -0.41], [-22, 12, 40]]), { t: 0.03, ...taken(0, [-58, 2, 22], [-0.06, -0.08, 0.03]), f: 'grip', k: 0.6 }]),
  // pressed when the stone is nearly there: no wind-up, the blade goes straight to it
  first('parry_s1q', [{ t: 0, ...taken(0, [-44, 14, 26], [-0.03, -0.05, 0.02]), f: 'grip' }]),
  // back again from right to left: the blade turns about the stone while the fist goes the other way under it
  beat('parry_s2', [
    { t: 0, p: [0.17, -0.166, -0.43], d: [18, 32, 76], f: 'whip' }, { t: 0.032, ...taken(1, [39, 26, 96], [0.13, 0.02, 0.02]), f: 'whip', k: 0.2 }, { t: 0.08, ...taken(1, [-1, 32, 112]), f: 'grip', k: 2.15 },
    { t: 0.112, ...taken(1, [-36, 21, 104], [0, 0.01, 0]), f: 'grip' }, { t: 0.147, p: [0.25, -0.12, -0.45], d: [-46, 6, 70], f: 'grip' }, { t: 0.19, p: [0.24, -0.13, -0.43], d: [-42, 2, 54], f: 'whip' }, { t: 0.36, ...HOME_R },
  ], [off(0, -0.25, 'release', [-6, 34, 62]), off(0.05, -0.234, 'clench', [4, 40, 50]), off(0.12, -0.262, 'balance', [-6, 32, 66]), off(0.36, -0.182, 'ready', [23, 25, 61])], { own: true, meet: { hold: 0.028, at: 0.08 }, in: { t: 0.045, snap: 0.3, flow: 0.4, carry: 0.8 } }),
  // and up: from low on the left the blade comes under the last one, level when it meets it, and lifts it over
  beat('parry_s3', [
    { t: 0, p: [0.26, -0.13, -0.44], d: [-46, 0, 50], f: 'whip' }, { t: 0.034, ...taken(2, [-46, -29, 30], [0, -0.11, 0.02]), f: 'whip', k: 0.2 }, { t: 0.08, ...taken(2, [-45, 0, 18]), f: 'grip', k: 2.2 },
    { t: 0.104, ...taken(2, [-34, 33, 20], [0, 0.03, 0]), f: 'grip' }, key(0.144, [[0.206, -0.058, -0.46], [-4, 45, 34]]), key(0.215, [[0.18, -0.09, -0.426], [16, 42, 46]], { f: 'whip' }), { t: 0.36, ...HOME_R },
  ], [off(0, -0.25, 'balance', [-4, 32, 66]), off(0.05, -0.236, 'clench', [6, 36, 48]), off(0.12, -0.3, 'release', [-18, 26, 70]), off(0.36, -0.182, 'ready', [23, 25, 61])], { own: true, meet: { hold: 0.03, at: 0.08 }, in: { t: 0.045, snap: 0.3, flow: 0.4, carry: 0.8 } }),
];

export default [
  ...Object.entries(WAYS).flatMap(([id, W]) => [guard(id, W), throwOff(id, W), hold(id, W)]),
  ...VOLLEY,
];
