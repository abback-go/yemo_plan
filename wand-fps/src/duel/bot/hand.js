// OWNER: duel/bot. A human hand on mouse and keyboard, on the engine clock.
//
// Mouse: one unbroken movement. The gaze has a place it wants to rest on (mind.js: where he was seen a
// moment ago, carried on as far as the eye trusts it); the hand is drawn there like an arm with weight,
// critically damped: it starts at once, is fastest a tenth of a second later and arrives without flying
// past. While the place wanders, the hand wanders along with it. Within a small ring around the goal it
// lies still, wider when he only watches, narrow behind the sight.
//   Its clock is the clock of the fight: when time runs at a third, so does the hand. A stroke at full
// speed through a slowed picture is what makes a finish look out of control.
//
// Keys: a tap lasts as long as a finger needs, and a finger does not change its mind within 80 ms.
import { wrapA } from '../../ai/kit/rig.js';

const HZ = 120, DEG = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
/** What is left of an error once the part nobody would bother to correct is taken off. */
const beyond = (e, r) => (e > r ? e - r : e < -r ? e + r : 0);

const FAST = 5.6;                   // rad/s: no arm swings a mouse faster than this for long

export function createHand(ctx, rng) {
  const P = ctx.player;
  const M = { err: 0, speed: 0, turn: 0, precise: 0 };              // turn: deg/s, + to the left
  let v = [0, 0], g = null, gv = [0, 0], carry = [0, 0], tremor = [0, 0];

  return {
    state: M,
    reset() { v = [0, 0]; g = null; gv = [0, 0]; carry = [0, 0]; tremor = [0, 0]; Object.assign(M, { err: 0, speed: 0, turn: 0, precise: 0 }); },
    /**
     * goal: { yaw, pitch } where the gaze should rest now, or null (the hand comes to rest where it is).
     * precise 0..1: how carefully. k: pace of the hand (1 = real time). haste: how quick, rad/s of the spring.
     */
    look(s, goal, { precise = 0, k = 1, haste = 10.5, most = FAST } = {}) {
      const dt = k / HZ, w = haste + 4 * precise;
      M.precise = precise;
      if (goal) {
        if (g) {
          const ry = wrapA(goal.yaw - g.yaw) / dt, rp = (goal.pitch - g.pitch) / dt, a = 1 - Math.exp(-dt * 16);
          // a leap of the goal is a new idea, not a speed to run along with
          if (Math.abs(ry) < 7) gv[0] += (clamp(ry, -3, 3) - gv[0]) * a;
          if (Math.abs(rp) < 7) gv[1] += (clamp(rp, -1.6, 1.6) - gv[1]) * a;
        }
        g = { yaw: goal.yaw, pitch: goal.pitch };
        const ey = wrapA(goal.yaw - P.yaw), ep = goal.pitch - P.pitch, still = (1.1 - 0.95 * precise) * DEG;
        M.err = Math.hypot(ey, ep) / DEG;
        v[0] += (w * w * beyond(ey, still) + 2 * w * (gv[0] * 0.88 - v[0])) * dt;
        v[1] += (w * w * beyond(ep, still) + 2 * w * (gv[1] * 0.85 - v[1])) * dt;
      } else { g = null; gv = [0, 0]; const d = Math.exp(-dt * 9); v[0] *= d; v[1] *= d; }
      const l = Math.hypot(v[0], v[1]); if (l > most) { v[0] *= most / l; v[1] *= most / l; }
      let dy = v[0] * dt, dp = v[1] * dt;
      // the hand is alive: a slow drift of a few hundredths of a degree
      for (let i = 0; i < 2; i++) tremor[i] = tremor[i] * 0.96 + rng.gauss() * 0.0012 * DEG * (1 - 0.6 * precise);
      dy += tremor[0]; dp += tremor[1];
      M.speed = Math.hypot(dy, dp) * HZ / DEG; M.turn = dy * HZ / DEG;
      // a mouse counts whole steps; what is left over stays in the pad
      const S = ctx.input.sensitivity, x = -dy / S + carry[0], y = -dp / S + carry[1], ix = Math.round(x), iy = Math.round(y);
      carry[0] = x - ix; carry[1] = y - iy;
      if (ix || iy) s.look(ix, iy);
    },
  };
}

/** Fingers. down(a) / up(a) hold; tap(a) presses for 50 .. 75 ms; every change is remembered for the log. */
export function createKeys(rng) {
  const held = Object.create(null), taps = [];
  const last = Object.create(null);
  let n = 0, late = null;
  return {
    reset() { for (const k in held) delete held[k]; taps.length = 0; for (const k in last) delete last[k]; n = 0; late = null; },
    down(a) { held[a] = true; if (late && late.a === a) late = null; },
    up(a) { held[a] = false; },
    is(a) { return !!held[a]; },
    /** A finger is on its way, or down on something. */
    get busy() { return taps.length > 0 || !!held.d_attack || !!held.d_aim; },
    /** Legs: wanted state, obeyed at most every 80 ms per key. */
    lean(a, on) { if (!!held[a] === !!on || n - (last[a] === undefined ? -99 : last[a]) < 10) return; held[a] = !!on; last[a] = n; },
    /** The feet at once, whatever they did (a step to the side is one decision, not four). */
    feet(f, r) { for (const [a, on] of [['forward', f > 0], ['back', f < 0], ['right', r > 0], ['left', r < 0]]) { if (!!held[a] !== on) last[a] = n; held[a] = on; } },
    tap(a) { const t = taps.find((x) => x.a === a); if (t) { t.gap = 2; t.t = rng.int(6, 9); } else taps.push({ a, t: rng.int(6, 9), gap: held[a] ? 2 : 0 }); },
    letGo(list) { for (const a of list) held[a] = false; },
    /** Take the sight down without a shot: the aiming finger first, the trigger only when the sight is gone. */
    lower() { held.d_aim = false; if (held.d_attack) late = { a: 'd_attack', t: 4 }; },
    /** Once per tick: writes the script state. */
    write(s) {
      n++; s.clear();
      if (late && --late.t <= 0) { held[late.a] = false; late = null; }
      for (const a in held) s.hold(a, held[a]);
      for (let i = taps.length - 1; i >= 0; i--) {
        const t = taps[i];
        if (t.gap > 0) { t.gap--; s.hold(t.a, false); continue; }     // the finger has to come up before it can go down again
        s.hold(t.a, true);
        if (--t.t <= 0) taps.splice(i, 1);
      }
      for (const a in held) if (!held[a] && !taps.some((t) => t.a === a)) delete held[a];
    },
  };
}
