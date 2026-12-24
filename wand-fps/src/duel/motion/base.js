// OWNER: duel/motion. The pose underneath every action: living guard, sprint, air, slide, blended by
// what the legs do. Clips hand over to it (clip.out) and idle is nothing but this.
import { CH, PoseV, bakeClip, sampleClip } from './clip.js';
import { GUARD, RUN, AIR, SLIDE } from './poses.js';
import { V, Q, RAD, clamp, smooth, spring, expQ } from './math.js';

const S1 = (x = 0) => ({ x, v: 0 });
/** One soft swell between 0 and 1. */
const bell = (u) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2);
const REST = 2.6, EVERY = [2.6, 4.8];                     // s of standing still before the hands get restless, s between two of these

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
    const n = w.near.x; x[CH.Rp + 2] -= 0.014 * n; x[CH.Lp + 2] -= 0.008 * n; turn(o.qR, -4 * n * RAD, 1.5 * n * RAD, 0);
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

  // ---- small habits of waiting hands, added to the guard: [seconds, (pose, u 0..1)]
  const habits = [
    // the last fingers lift one after another and seat the grip again; the blade nods
    [1.2, (o, u) => {
      for (let i = 0; i < 4; i++) { const k = bell((u - 0.06 - i * 0.09) / 0.5) * (0.5 + 0.25 * i); o.x[CH.Rf + i * 4] -= 0.14 * k; o.x[CH.Rf + i * 4 + 1] -= 0.2 * k; o.x[CH.Rf + i * 4 + 2] -= 0.12 * k; }
      turn(o.qR, -6.5 * bell(u) * RAD, 0, 8 * bell(u * 0.9) * RAD); o.x[CH.Rp + 1] -= 0.006 * bell(u * 0.95);
    }],
    // the wrist rolls the steel over and back while the point draws one small loop: light runs along the blade
    [1.9, (o, u) => {
      const k = bell(u), l = bell((u - 0.1) / 0.9), a = 2 * Math.PI * u;
      o.qR.multiply(_q.setFromAxisAngle(_w.set(0, 0, 1), 44 * l * RAD));
      turn(o.qR, (-2.5 * l - 5 * Math.sin(a) * k) * RAD, 5.5 * Math.cos(a) * k * RAD, 0); o.x[CH.Rp + 1] += 0.009 * l; o.x[CH.Rp] -= 0.005 * k;
    }],
    // the open hand turns over, fans its fingers and settles
    [1.7, (o, u) => {
      const k = bell(u);
      turn(o.qL, 12 * k * RAD, 0, -52 * k * RAD); o.x[CH.Lp + 1] += 0.032 * bell(u * 0.92); o.x[CH.Lp] += 0.014 * k;
      for (let i = 0; i < 4; i++) { const f = bell((u - 0.08 - i * 0.06) / 0.62); o.x[CH.Lf + i * 4] -= 0.3 * f; o.x[CH.Lf + i * 4 + 1] -= 0.26 * f; o.x[CH.Lf + i * 4 + 3] += (0.09 - 0.06 * i) * f; }
    }],
  ];
  const rng = ctx.rng('duel:idle');
  const idle = { still: 0, next: 0, i: -1, u: 0 };
  function habit(o, dt) {
    const v = ctx.player.velocity, rest = duel.act.id === 'idle' && !(duel.motion && duel.motion.playing) && Math.hypot(v.x, v.z) < 1.2 && ctx.player.grounded;
    idle.still = rest ? idle.still + dt : 0;
    if (!rest) { idle.next = 0; if (idle.i < 0) return; }
    if (idle.i < 0) {
      if (idle.still < REST) return;
      if (!idle.next) idle.next = idle.still + rng.float(0, 1.2);
      if (idle.still < idle.next) return;
      idle.i = (idle.last === undefined ? 0 : idle.last + rng.int(1, habits.length - 1)) % habits.length; idle.last = idle.i; idle.u = 0;
    }
    const [d, f] = habits[idle.i];
    idle.u += dt / d * (rest ? 1 : 3);                      // called away: hurry through it
    if (idle.u >= 1) { idle.i = -1; idle.next = idle.still + rng.float(...EVERY); return; }
    f(o, idle.u);
  }

  return {
    pose, w, poses, still,
    get t() { return t; },
    reset() { t = 0; for (const k in w) { w[k].x = 0; w[k].v = 0; } pose.copy(poses.guard); Object.assign(idle, { still: 0, next: 0, i: -1, u: 0, last: undefined }); },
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
