// OWNER: duel/bot. A human hand on mouse and keyboard, on the engine clock.
//
// Mouse: what the eye knows about the target is LAG old. The hand follows it with a smooth pursuit
// (the target's own angular speed, late and never complete) and with separate strokes: minimum-jerk
// curves whose length follows from the distance (Fitts), which start only after the eye has judged
// the error, land a little beside the goal and are then corrected by the next, shorter stroke. That
// is where the curves, the overshoot and the small second look come from; nothing is filtered.
//
// Keys: a tap lasts as long as a finger needs, and a finger does not change its mind within 80 ms.
import { wrapA } from '../../ai/kit/rig.js';

const HZ = 120, DEG = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
/** Minimum-jerk path 0..1. */
const jerk = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (u * (u * 6 - 15) + 10));

export const LAG = 12;              // ticks (0.1 s): age of what the pursuit sees

export function createHand(ctx, rng) {
  const P = ctx.player;
  const seen = [];                  // ring of { yaw, pitch } of the goal as the eye had it
  let stroke = null, rest = 0, carry = [0, 0], pv = [0, 0], tremor = [0, 0];
  const M = { err: 0, speed: 0, precise: 0, strokes: 0, over: 0 };

  function newStroke(ey, ep) {
    const e = Math.hypot(ey, ep) / DEG;
    // 0.11 s for a nudge, 0.26 s for 20 degrees, 0.42 s for turning round
    const T = 0.1 + 0.05 * Math.log2(1 + e / 1.6);
    // short strokes fall short or go over by a hair, long ones usually fly past
    const g = 1 + rng.gauss() * 0.045 * (1 - 0.5 * M.precise) + (e > 14 ? 0.045 : 0), side = rng.gauss() * 0.03 * e * DEG * (1 - 0.6 * M.precise);
    const l = Math.hypot(ey, ep) || 1;
    stroke = { y: ey * g - (ep / l) * side, p: ep * g * 0.97 + (ey / l) * side, t: 0, T, done: 0 };
    M.strokes++; if (g > 1.05) M.over++;
  }

  return {
    state: M,
    reset() { seen.length = 0; stroke = null; rest = 0; carry = [0, 0]; pv = [0, 0]; tremor = [0, 0]; Object.assign(M, { err: 0, speed: 0, precise: 0, strokes: 0, over: 0 }); },
    /** goal: { yaw, pitch } where the gaze should rest now, or null (hand lies still). precise 0..1: how carefully. */
    look(s, goal, precise = 0) {
      const dt = 1 / HZ;
      M.precise = precise;
      if (goal) seen.push({ yaw: goal.yaw, pitch: goal.pitch }); else seen.length = 0;
      if (seen.length > LAG + 8) seen.shift();
      const now = seen[Math.max(0, seen.length - 1 - LAG)], old = seen[Math.max(0, seen.length - 7 - LAG)];
      let vy = 0, vp = 0;
      if (now && old && seen.length > LAG + 4) {
        const n = Math.min(6, seen.length - 1 - LAG);
        vy = clamp(wrapA(now.yaw - old.yaw) / (n * dt), -3.2, 3.2) * 0.94; vp = clamp((now.pitch - old.pitch) / (n * dt), -1.5, 1.5) * 0.9;
      }
      const k = 1 - Math.exp(-dt * 22);
      pv[0] += (vy - pv[0]) * k; pv[1] += (vp - pv[1]) * k;
      let dy = pv[0] * dt, dp = pv[1] * dt;
      if (stroke) {
        stroke.t += dt;
        const u = jerk(stroke.t / stroke.T), d = u - stroke.done; stroke.done = u;
        dy += stroke.y * d; dp += stroke.p * d;
        if (stroke.t >= stroke.T) { stroke = null; rest = rng.float(0.05, 0.11) - 0.03 * precise; }
        else if (now && stroke.t > 0.07) {
          // he has just stepped past him: the stroke under way was for where he stood, so begin the turn now
          const ey = wrapA(now.yaw + pv[0] * LAG * dt - P.yaw - stroke.y * (1 - u)), ep = now.pitch - P.pitch;
          if (Math.abs(ey) > 32 * DEG) newStroke(wrapA(ey + stroke.y * (1 - u)), ep);
        }
      } else if (goal) {
        rest -= dt;
        if (now && rest <= 0) {
          // the eye extrapolates what it sees by the lag it knows it has
          const ey = wrapA(now.yaw + pv[0] * LAG * dt - P.yaw), ep = now.pitch + pv[1] * LAG * dt - P.pitch, e = Math.hypot(ey, ep) / DEG;
          M.err = e;
          if (e > 1.7 - 1.25 * precise) newStroke(ey, ep);
        }
      }
      // the hand is alive: a slow drift of a few hundredths of a degree
      for (let i = 0; i < 2; i++) { tremor[i] = tremor[i] * 0.96 + rng.gauss() * 0.0012 * DEG * (1 - 0.6 * precise); }
      dy += tremor[0]; dp += tremor[1];
      M.speed = Math.hypot(dy, dp) / dt / DEG;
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
  let n = 0;
  return {
    reset() { for (const k in held) delete held[k]; taps.length = 0; for (const k in last) delete last[k]; n = 0; },
    down(a) { held[a] = true; },
    up(a) { held[a] = false; },
    is(a) { return !!held[a]; },
    /** Legs: wanted state, obeyed at most every 80 ms per key. */
    lean(a, on) { if (!!held[a] === !!on || n - (last[a] === undefined ? -99 : last[a]) < 10) return; held[a] = !!on; last[a] = n; },
    tap(a) { const t = taps.find((x) => x.a === a); if (t) { t.gap = 2; t.t = rng.int(6, 9); } else taps.push({ a, t: rng.int(6, 9), gap: held[a] ? 2 : 0 }); },
    letGo(list) { for (const a of list) held[a] = false; },
    /** Once per tick: writes the script state. */
    write(s) {
      n++; s.clear();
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
