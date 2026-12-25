// OWNER: duel/motion. The pose underneath every action: living guard, sprint, air, slide, blended by
// what the legs do. Clips hand over to it (clip.out) and idle is nothing but this.
import { CH, PoseV, bakeClip, sampleClip } from './clip.js';
import { GUARD, RUN, AIR, SLIDE } from './poses.js';
import { V, Q, RAD, clamp, smooth, spring, expQ } from './math.js';

const S1 = (x = 0) => ({ x, v: 0 });
const THUMB = CH.Lf + 16;                               // t[0] of the left hand (clip.js fingersToArray)
/** One soft swell between 0 and 1. */
const bell = (u) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2);

export function createBase(ctx, duel, lib) {
  const still = (P) => { const c = bakeClip({ dur: 0, R: [{ t: 0, ...P.R }], L: [{ t: 0, ...P.L }] }, lib), o = new PoseV(); return sampleClip(c, 0, o); };
  const poses = { guard: still(GUARD), run: still(RUN), air: still(AIR), slide: still(SLIDE) };
  const pose = new PoseV(), tmp = new PoseV();
  const w = { run: S1(), air: S1(), slide: S1(), near: S1(), rise: S1() };
  const _w = V(), _q = Q();
  let t = 0;                                              // s since reset: breathing starts the same way every time

  /** Turn a hand by small angles (rad) about the view axes, around its own origin. */
  const turn = (q, x, y, z) => q.premultiply(expQ(_w.set(x, y, z), _q));

  function guard(o) {
    // breath lifts both hands, the point drifts on two slow periods that never meet, the wrists answer late
    const br = Math.sin(t * 1.75), b2 = Math.sin(t * 1.75 - 0.7), a = Math.sin(t * 0.83 + 0.4), c = Math.sin(t * 1.31 + 1.9);
    o.copy(poses.guard);
    const x = o.x;
    x[CH.Rp + 1] += 0.0038 * br; x[CH.Rp] += 0.0022 * a; x[CH.Rp + 2] += 0.0018 * c;
    x[CH.Lp + 1] += 0.0036 * b2 + 0.0015 * c; x[CH.Lp] -= 0.0022 * a; x[CH.Lp + 2] += 0.003 * Math.sin(t * 0.67);
    // in measure the point comes down to threaten and the hand goes forward a little
    const n = w.near.x; x[CH.Rp + 2] -= 0.014 * n; x[CH.Lp + 2] -= 0.008 * n; turn(o.qR, -2.5 * n * RAD, -1.5 * n * RAD, 0);
    turn(o.qR, (0.95 * b2 + 0.6 * c) * RAD, (1.35 * a - 0.5 * c) * RAD, 1.1 * b2 * RAD);
    turn(o.qL, 1.3 * b2 * RAD, 0.9 * a * RAD, 1.6 * c * RAD);
    for (let i = 0; i < 4; i++) {
      const s = Math.sin(t * 1.1 - i * 0.55);
      x[CH.Lf + i * 4] += 0.05 * s; x[CH.Lf + i * 4 + 1] += 0.06 * s;
      x[CH.Rf + i * 4] -= 0.012 * (1 + Math.sin(t * 0.9 - i * 0.7));
    }
  }
  function run(o) {
    // the arms counter the legs: one swing per two steps, highest speed at foot contact
    const ph = ctx.player.bob.phase * Math.PI, s = Math.sin(ph), c = Math.cos(ph), hop = Math.cos(2 * ph - 0.7);
    o.copy(poses.run);
    const x = o.x;
    x[CH.Rp] += -0.012 * s; x[CH.Rp + 1] += 0.012 * hop + 0.012 * c; x[CH.Rp + 2] += 0.034 * s;
    x[CH.Lp] += 0.03 * -s; x[CH.Lp + 1] += 0.014 * hop - 0.038 * s; x[CH.Lp + 2] += -0.075 * s;
    turn(o.qR, (2.2 * hop + 3 * s) * RAD, 5 * c * RAD, 2.5 * s * RAD);
    turn(o.qL, (-14 * s + 3 * hop) * RAD, 6 * c * RAD, -6 * s * RAD);
  }

  // ---- small habits of waiting hands, added to the guard: [seconds, (pose, u 0..1)]. The left hand has its own and more often:
  // it is the one that is looked at. Every one starts from rest and ends at rest.
  const left = [
    // from the little finger on they close one after another and open again the other way round
    [1.25, (o, u) => {
      for (let i = 0; i < 4; i++) { const at = 0.05 + (3 - i) * 0.085, k = smooth((u - at) / 0.26) * smooth((0.99 - (3 - i) * 0.05 - u) / 0.34); o.x[CH.Lf + i * 4] += 0.5 * k; o.x[CH.Lf + i * 4 + 1] += 0.62 * k; o.x[CH.Lf + i * 4 + 2] += 0.3 * k; }
      turn(o.qL, 3 * bell(u) * RAD, 0, 6 * bell(u * 0.95) * RAD); o.x[CH.Lp + 1] += 0.004 * bell(u);
    }],
    // the thumb runs along the index finger and lets it spring off
    [1.05, (o, u) => {
      const go = smooth(u / 0.4) * smooth((0.78 - u) / 0.24), off = bell((u - 0.6) / 0.4), s = smooth((u - 0.18) / 0.45);
      o.x[CH.Lf] += 0.42 * go - 0.2 * off; o.x[CH.Lf + 1] += 0.5 * go - 0.16 * off; o.x[CH.Lf + 2] += 0.2 * go;
      o.x[CH.Lf + 4] += 0.2 * go - 0.08 * off; o.x[CH.Lf + 5] += 0.2 * go;
      o.x[THUMB] += 0.42 * go; o.x[THUMB + 1] += (0.16 - 0.3 * s) * go; o.x[THUMB + 3] += 0.3 * go; o.x[THUMB + 4] += (0.1 + 0.3 * s) * go;
      turn(o.qL, -2.5 * go * RAD, 0, 9 * go * RAD);
    }],
    // it turns over, fans its fingers and settles
    [1.7, (o, u) => {
      const k = bell(u);
      turn(o.qL, 12 * k * RAD, 0, -52 * k * RAD); o.x[CH.Lp + 1] += 0.032 * bell(u * 0.92); o.x[CH.Lp] += 0.014 * k;
      for (let i = 0; i < 4; i++) { const f = bell((u - 0.08 - i * 0.06) / 0.62); o.x[CH.Lf + i * 4] -= 0.3 * f; o.x[CH.Lf + i * 4 + 1] -= 0.26 * f; o.x[CH.Lf + i * 4 + 3] += (0.09 - 0.06 * i) * f; }
    }],
  ];
  const right = [
    // the last fingers lift one after another and seat the grip again; the blade nods
    [1.3, (o, u) => {
      for (let i = 0; i < 4; i++) { const k = bell((u - 0.06 - i * 0.09) / 0.5) * (0.5 + 0.25 * i); o.x[CH.Rf + i * 4] -= 0.14 * k; o.x[CH.Rf + i * 4 + 1] -= 0.2 * k; o.x[CH.Rf + i * 4 + 2] -= 0.12 * k; }
      turn(o.qR, -4.5 * bell(u) * RAD, -3.5 * bell(u) * RAD, 8 * bell(u) * RAD); o.x[CH.Rp + 1] -= 0.006 * bell(u);
    }],
    // the wrist rolls the steel over and back while the point draws one small loop: light runs along the blade
    [2.0, (o, u) => {
      const l = bell(u), a = 2 * Math.PI * u, m = l * l;
      o.qR.multiply(_q.setFromAxisAngle(_w.set(0, 0, 1), 44 * l * RAD));
      turn(o.qR, (-1.5 * l - 4.5 * Math.sin(a) * m) * RAD, (-2.5 * l - 4 * Math.cos(a) * m) * RAD, 0); o.x[CH.Rp + 1] += 0.009 * l; o.x[CH.Rp] += 0.004 * l;
    }],
  ];
  const rng = ctx.rng('duel:idle');
  /** [first after s of standing still, s between two of them]; the two hands never answer at once. */
  const hands = [{ list: left, first: 1.3, every: [1.3, 2.6] }, { list: right, first: 4.2, every: [4.2, 6.5] }];
  const idle = { still: 0 };
  const calm = () => { idle.still = 0; for (const h of hands) Object.assign(h, { next: h.first, i: -1, u: 0, last: undefined }); };
  calm();
  function habit(o, dt) {
    const v = ctx.player.velocity, rest = duel.act.id === 'idle' && !(duel.motion && duel.motion.playing) && Math.hypot(v.x, v.z) < 1.2 && ctx.player.grounded;
    idle.still = rest ? idle.still + dt : 0;
    for (const h of hands) {
      if (!rest) h.next = h.first;
      if (h.i < 0) {
        if (!rest || idle.still < h.next || hands.some((x) => x !== h && x.i >= 0 && x.u < 0.8)) continue;
        h.i = (h.last === undefined ? 0 : h.last + rng.int(1, h.list.length - 1)) % h.list.length; h.last = h.i; h.u = 0;
      }
      const [d, f] = h.list[h.i];
      h.u += dt / d * (rest ? 1 : 3);                       // called away: hurry through it
      if (h.u >= 1) { h.i = -1; h.next = idle.still + rng.float(...h.every); continue; }
      f(o, h.u);
    }
  }

  return {
    pose, w, poses, still,
    get t() { return t; },
    reset() { t = 0; for (const k in w) { w[k].x = 0; w[k].v = 0; } pose.copy(poses.guard); calm(); },
    tick(dt) {
      const P = ctx.player, e = duel.foe && duel.foe.enemy;
      t += dt;
      const fwd = -(P.velocity.x * Math.sin(P.yaw) + P.velocity.z * Math.cos(P.yaw)), ground = P.grounded && P.state !== 'slide';
      const near = e && e.alive ? smooth((9 - Math.hypot(e.position.x - P.position.x, e.position.z - P.position.z)) / 4) : 0;
      spring(w.near, near, 60, 1, dt);
      // close to the enemy the point stays up: a sprint in measure is half a guard
      spring(w.run, ground && P.sprinting ? clamp((fwd - 5.5) / 2.2, 0, 1) * (1 - 0.55 * w.near.x) : 0, 150, 1, dt);
      spring(w.air, !P.grounded && P.state !== 'slide' ? 1 : 0, 170, 0.85, dt);
      spring(w.rise, P.grounded ? 0 : clamp(P.velocity.y / 6, -1, 1), 260, 0.9, dt);
      spring(w.slide, P.state === 'slide' ? 1 : 0, 240, 0.8, dt);
      guard(pose); habit(pose, dt);
      if (w.run.x > 1e-3) { run(tmp); pose.mix(tmp, clamp(w.run.x, 0, 1)); }
      if (w.air.x > 1e-3) {
        tmp.copy(poses.air);
        const vy = w.rise.x;                                // arms trail the body: down while rising, up while falling
        tmp.x[CH.Rp + 1] -= 0.022 * vy; tmp.x[CH.Lp + 1] -= 0.034 * vy;
        turn(tmp.qR, -5 * vy * RAD, 0, 0); turn(tmp.qL, -9 * vy * RAD, 0, 0);
        pose.mix(tmp, clamp(w.air.x, 0, 1));
      }
      if (w.slide.x > 1e-3) {
        tmp.copy(poses.slide);
        // stone rumbling through the boots, less as the slide runs out; the point rises to meet what comes next
        const v = clamp((Math.hypot(P.velocity.x, P.velocity.z) - 4) / 6, 0, 1), r = v * (Math.sin(t * 71) * 0.5 + Math.sin(t * 113 + 1) * 0.35), r2 = v * Math.sin(t * 59 + 2);
        tmp.x[CH.Rp + 1] += 0.0013 * r - 0.006 * v; tmp.x[CH.Lp + 1] += 0.002 * r2 + 0.012 * v; tmp.x[CH.Rp + 2] -= 0.02 * v;
        turn(tmp.qR, (0.5 * r + 7 * (1 - v)) * RAD, 0.35 * r2 * RAD, 0); turn(tmp.qL, 0.9 * r2 * RAD, 0, (0.8 * r + 9 * v) * RAD);
        pose.mix(tmp, clamp(w.slide.x, 0, 1));
      }
      return pose;
    },
  };
}
