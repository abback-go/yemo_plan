// OWNER: duel/motion. The light a flourish leaves behind: the circle the point writes in the air, and what the last flick
// throws off the blade. Drawn through the public door of duel/fx (fx.ribbon from an entry in fx.pops, fx.sparks): no
// material, mesh or light of its own. Everything scales with duel.opts.flash.
import * as THREE from 'three';
import { CURVES, CELL } from '../../vfx/atlas.js';
import { V, clamp, smooth } from './math.js';

const STEEL = [0.6, 0.82, 1.0], MAX = 72, FINE = 3;
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const UP = V(0, 1, 0);

export function createFlourishLight(ctx, duel) {
  const raw = Array.from({ length: MAX }, () => V()), fine = Array.from({ length: (MAX - 1) * FINE + 1 }, () => V());
  const c = V(), _d = V();
  let ring = null, seeds = 0;

  /** The stroke follows the drawn point: samples relative to the eye while it writes, fixed in the hall once it is closed. */
  function begin(clip) {
    const fx = duel.fx, eye = ctx.render.camera.position;
    if (!fx || !fx.ribbon) return;
    const r = ring = { clip: clip.name, n: 0, writing: true, closed: -1, broken: -1, at: V(), t: 0, dead: false };
    const seed = (seeds = (seeds + 7.3) % 89);
    fx.pops.push({ age: 0, dur: 2, clock: 'act', screen: null, vm: false, draw(u, age) {
      if (r.dead) return;
      r.t = age;
      const playing = duel.motion.playing;
      if (r.writing) {
        if (!playing || playing.name !== r.clip) { r.writing = false; r.broken = age; r.at.copy(eye); }       // cut short: it scatters where it is
        else {
          _d.subVectors(duel.arms.anchors.tip, eye);
          if (r.n < MAX && (r.n === 0 || raw[r.n - 1].distanceToSquared(_d) > 1.6e-5)) raw[r.n++].copy(_d);
        }
      }
      const n = r.n, org = r.writing ? eye : r.at;
      if (n < 3) return;
      const lost = r.broken < 0 ? 0 : clamp((age - r.broken) / 0.55, 0, 1), shut = r.closed < 0 ? 0 : Math.exp(-(age - r.closed) * 9);
      if (lost >= 1) { r.dead = true; return; }
      c.set(0, 0, 0); for (let i = 0; i < n; i++) c.addScaledVector(raw[i], 1 / n);
      const grow = 1 + 0.32 * lost * (2 - lost) + 0.05 * (r.closed < 0 ? 0 : 1 - shut);
      const m = (n - 1) * FINE + 1;
      for (let i = 0; i < m; i++) {
        const k = Math.min(n - 2, Math.floor(i / FINE)), w = i / FINE - k, w2 = w * w, w3 = w2 * w, a = raw[Math.max(0, k - 1)], b = raw[k], d = raw[k + 1], e = raw[Math.min(n - 1, k + 2)];
        fine[i].set(0, 0, 0).addScaledVector(a, -0.5 * w3 + w2 - 0.5 * w).addScaledVector(b, 1.5 * w3 - 2.5 * w2 + 1).addScaledVector(d, -1.5 * w3 + 2 * w2 + 0.5 * w).addScaledVector(e, 0.5 * w3 - 0.5 * w2)
          .sub(c).multiplyScalar(grow).add(c).add(org);
      }
      const F = duel.opts.flash, fresh = (i) => (r.writing && r.closed < 0 ? 0.42 + 0.58 * Math.exp(-(m - 1 - i) / 14) : 1), ends = (i) => smooth(i / 5) * (r.closed < 0 && !r.writing ? smooth((m - 1 - i) / 5) : 1);
      const hot = (0.55 + 2.2 * shut) * (1 - lost) ** 2 * F;
      if (hot > 0.01) fx.ribbon(fine, m, { kind: fx.KIND.BEAM, width: 0.02 + 0.012 * shut, color: mul(STEEL, 5), strength: (i) => hot * fresh(i) * ends(i), p: 0.24, soft: 0.02 });
      fx.ribbon(fine, m, { kind: fx.KIND.LINGER, along: 2.2, width: 0.022 + 0.05 * lost, color: mul(STEEL, 4.2), strength: (i) => (1 - lost * lost) * F * fresh(i) * ends(i), p: 0.03 + 0.9 * lost, seed, soft: 0.03 });
    } });
  }
  function close() { if (ring && ring.writing) { ring.closed = ring.t; ring.at.copy(ctx.render.camera.position); ring.writing = false; } }
  /** The two fingers of the left hand touch the figure: it comes apart into motes. */
  function answer() {
    if (!ring || ring.broken >= 0 || ring.n < 3) return;
    ring.broken = ring.t;
    const VF = ctx.vfx && ctx.vfx._debug && ctx.vfx._debug.fx; if (!VF) return;
    c.set(0, 0, 0); for (let i = 0; i < ring.n; i++) c.addScaledVector(raw[i], 1 / ring.n);
    for (let i = 0; i < ring.n; i += 2) {
      _d.subVectors(raw[i], c).normalize();
      VF.motes(raw[i].clone().add(ring.at), 1, { color: mul(STEEL, 3.2 * duel.opts.flash), dir: _d.clone(), cone: 0.5, speed: [0.12, 0.5], size: [0.005, 0.011], life: [0.3, 0.75], gravity: 0.05, drag: 1.6, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.25 });
    }
  }

  /** The last flick: light and stone dust leave the steel along its way when it stops. */
  function shed() {
    const fx = duel.fx, A = duel.arms.anchors, VF = ctx.vfx && ctx.vfx._debug && ctx.vfx._debug.fx;
    if (!fx || !fx.sparks) return;
    const way = A.tipVel.lengthSq() > 1 ? A.tipVel.clone().normalize() : V(0.7, -0.7, 0), out = _d.subVectors(A.tip, A.guard).normalize().clone();
    const under = ctx.physics.groundAt(ctx.player.position.clone().add(UP), 4), floor = under ? under.point.y : ctx.player.position.y;
    for (let i = 0; i < 9; i++) {
      const u = 0.28 + 0.09 * i, at = A.guard.clone().lerp(A.tip, u), dir = way.clone().multiplyScalar(0.75 + 0.5 * u).addScaledVector(out, 0.55).normalize();
      fx.sparks.spawn(at, dir, 3 + (i >> 1), { cone: 0.3, speed: [2 + 3 * u, 5 + 8 * u], life: [0.16, 0.34 + 0.3 * u], width: 0.0042, color: mul(STEEL, 6 * duel.opts.flash), end: mul([0.35, 0.5, 0.85], 2 * duel.opts.flash), floor, drag: 3.4, gravity: 7, pre: 0.02 });
      if (VF && i % 2 === 0) {
        fx.lights.quiet(() => VF.smoke(at, 2, { albedo: [0.44, 0.42, 0.39], dir, cone: 0.5, speed: [0.9 + u, 2.4 + 2 * u], size0: [0.02, 0.045], size1: [0.14, 0.3], life: [0.35, 0.8], alpha: 0.3, gravity: 0.5, drag: 4.2, curve: CURVES.dust, soft: { n: UP, d: -floor }, softDist: 0.2 }));
      }
    }
  }

  return {
    /** Moment `phase` of a clip (its `beats`). */
    beat(clip, phase) {
      if (phase === 'write') begin(clip); else if (phase === 'close') close(); else if (phase === 'answer') answer(); else if (phase === 'shed') shed();
    },
    get ring() { return ring; },
    reset() { if (ring) ring.dead = true; ring = null; },
  };
}
