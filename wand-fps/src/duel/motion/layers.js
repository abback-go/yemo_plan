// OWNER: duel/motion. Weight on top of the clips, per rendered frame: the hands trail the view, the
// stride goes through them, a landing presses them down, strafing leans them, contact makes them
// ring. Everything here is ADDED to the pose; nothing filters it, so an attack keeps its own timing.
import { CH } from './clip.js';
import { V, Q, RAD, TAU, clamp, spring, expQ } from './math.js';

const S1 = () => ({ x: 0, v: 0 });

export function createLayers(ctx, duel) {
  const s = { yR: S1(), pR: S1(), yL: S1(), pL: S1(), side: S1(), fall: S1(), land: S1(), fwd: S1() };
  const _v = V(), _q = Q(), out = { R: V(), L: V(), rR: V(), rL: V() };
  let yaw = 0, pitch = 0, fresh = true, ring = 0, ringT = 9, ringAxis = 0;

  ctx.events.on(ctx.EV.PLAYER_LAND, (p) => { if (duel.active) s.land.v -= clamp((p.impactSpeed || 4) / 8, 0.25, 1.2) * 0.62; });

  return {
    reset() { for (const k in s) { s[k].x = 0; s[k].v = 0; } fresh = true; ring = 0; ringT = 9; },
    /** The blade rings after contact: amp 0..1, axis = 0 sideways, 1 up and down. */
    ring(amp, axis = 0) { ring = Math.max(ring * Math.exp(-ringT * 13), amp); ringT = 0; ringAxis = axis; },
    /**
     * Adds to the pose vector x and attitudes qR, qL. busy 0..1 = an action holds the hands (the
     * stride shows less), calm 0..1 = behind the sight, stop = inside a hit-stop.
     */
    apply(o, dt, { busy, calm, stop }) {
      const P = ctx.player, x = o.x, k = 1 - 0.9 * calm;
      if (fresh) { yaw = P.yaw; pitch = P.pitch; fresh = false; }
      let dy = P.yaw - yaw, dp = P.pitch - pitch;
      yaw = P.yaw; pitch = P.pitch;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      if (Math.abs(dy) > 0.6 || Math.abs(dp) > 0.6) dy = dp = 0;       // teleport, not a look
      if (dt > 0) {
        const wy = clamp(dy / dt, -7, 7), wp = clamp(dp / dt, -5, 5);
        // right hand carries steel (slower, a little overshoot), the left is lighter and freer
        spring(s.yR, wy * 0.0088 * k, 150, 0.62, dt); spring(s.pR, -wp * 0.0075 * k, 150, 0.62, dt);
        spring(s.yL, wy * 0.0112 * k, 105, 0.55, dt); spring(s.pL, -wp * 0.0095 * k, 105, 0.55, dt);
        const cy = Math.cos(P.yaw), sy = Math.sin(P.yaw), v = P.velocity;
        const lat = P.dashing ? 0 : (v.x * cy - v.z * sy) / 8, ahead = P.dashing ? 0 : (-v.x * sy - v.z * cy) / 8.5;
        spring(s.side, clamp(lat, -1.2, 1.2) * k, 110, 0.5, dt);
        spring(s.fwd, clamp(ahead, -1, 1.2) * k, 60, 0.9, dt);
        spring(s.fall, P.grounded ? 0 : clamp(P.velocity.y / 7, -1, 1) * k, 120, 0.8, dt);
        spring(s.land, 0, 210, 0.42, dt);
      }
      const { R, L, rR, rL } = out;
      // ---- look
      R.set(s.yR.x, s.pR.x, 0); L.set(s.yL.x, s.pL.x, 0);
      rR.set(-s.pR.x * 2.6, -s.yR.x * 2.9, s.yR.x * 1.6); rL.set(-s.pL.x * 2.2, -s.yL.x * 2.4, s.yL.x * 2.2);
      // ---- stride: the hands answer the head a tenth of a step later
      const b = P.bob, a = clamp(b.amount, 0, 1.4) * (1 - 0.55 * busy) * k;
      if (a > 1e-3) {
        const ph = Math.PI * b.phase, x1 = Math.sin(ph - 0.35), y1 = Math.cos(2 * ph - 0.75), x2 = Math.sin(ph - 0.6), y2 = Math.cos(2 * ph - 1.15);
        R.x += 0.0062 * a * x1; R.y -= 0.0052 * a * y1; L.x += 0.0075 * a * x2; L.y -= 0.0068 * a * y2;
        rR.x += 0.55 * RAD * a * y2; rR.z -= 0.9 * RAD * a * x2; rL.x += 0.9 * RAD * a * y2; rL.z -= 1.2 * RAD * a * x2;
      }
      // ---- strafe lean, flight, landing
      R.x -= 0.011 * s.side.x; L.x -= 0.015 * s.side.x; rR.z += 2.6 * RAD * s.side.x; rL.z += 3 * RAD * s.side.x; rR.y += 1.9 * RAD * s.side.x;   // hands and points stay behind the body
      R.z += 0.008 * s.fwd.x; L.z += 0.01 * s.fwd.x;
      R.y -= 0.013 * s.fall.x; L.y -= 0.017 * s.fall.x; rR.x -= 2.4 * RAD * s.fall.x;
      R.y += s.land.x; L.y += s.land.x * 1.25; rR.x += s.land.x * 1.5; rL.x += s.land.x * 2;
      // ---- contact: 17 Hz ring of the steel, and the fine buzz that keeps a hit-stop alive
      ringT += dt;
      if (ring > 0) {
        const e = ring * Math.exp(-ringT * 13), w = Math.sin(ringT * TAU * 17) * e;
        if (e < 0.01) ring = 0;
        if (ringAxis) rR.x += 1.5 * RAD * w; else rR.y += 1.5 * RAD * w;
        R.y += 0.0014 * w; R.x += 0.001 * w;
      }
      if (stop) {
        const n = ctx.time.tick - duel.tick0, j = duel.opts.shake;
        rR.x += ((n >> 1) & 1 ? 0.22 : -0.22) * RAD * j; rR.y += ((n >> 1) & 2 ? 0.16 : -0.16) * RAD * j;
        R.x += ((n >> 1) & 1 ? 0.0006 : -0.0006) * j;
      }
      for (let c = 0; c < 3; c++) { x[CH.Rp + c] += R.getComponent(c); x[CH.Lp + c] += L.getComponent(c); }
      o.qR.premultiply(expQ(_v.copy(rR), _q)); o.qL.premultiply(expQ(_v.copy(rL), _q));
    },
  };
}
