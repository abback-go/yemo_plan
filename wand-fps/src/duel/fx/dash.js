// OWNER: duel/fx. The flash step: lines that stream past at the rim of the picture, the pose he left behind,
// the push at the start and what the floor (or the wall) says when he stops.
import { V, UP, PALE, DRAWN, WHITE, clamp, smooth, mul, mixc } from './kit.js';
import { KIND, MARK } from './shaders.js';

const LINES = 58;
const CLEAR = [13, 24];                      // degrees around the middle of the view that stay empty / are full again
const GHOST = [{ life: 0.13, lag: 0.10, k: 0.62 }, { life: 0.16, lag: 0.23, k: 0.4 }, { life: 0.19, lag: 0.38, k: 0.24 }];

export function createDash(K) {
  const { ctx, duel, rng, pop, flash, dust } = K, { arms } = duel, P = ctx.player, eye = K.eye;
  const S = { t: 9, on: false, dir: V(0, 0, -1), from: V(), plan: 0, last: V() };
  const RAD = Math.PI / 180, _a = V(), _b = V(), _c = V(), _d = V(), _m = V();

  function start(e) {
    K.readCam();
    const D = e.direction.clone().setY(0).normalize(), X = V().crossVectors(D, UP).normalize(), F = e.from.clone(), L = e.from.distanceTo(e.to);
    S.t = 0; S.on = true; S.still = 0; S.dir.copy(D); S.from.copy(F); S.plan = L; S.last.copy(F);
    const look = V().copy(K.camB).negate(), ahead = D.dot(look), side = D.dot(K.camR);      // which way he goes on his own picture
    streams(D, X, F, L, Math.abs(side), ahead);
    ghost(D, ahead);
    // the floor he pushed off from
    dust(F.clone().add(V(0, 0.08, 0)).addScaledVector(D, -0.3), 4, V().copy(D).multiplyScalar(-1).addScaledVector(UP, 0.35).normalize(), { low: true, albedo: PALE, speed: [1, 3], cone: 0.8, size0: [0.08, 0.14], size1: [0.35, 0.6], life: [0.4, 0.8], alpha: 0.35 });
    K.last.dash = { tick: ctx.time.tick };
  }

  /** Lines that stand in the hall along his way; his own speed makes them stream: outward from the middle ahead, into it going back, straight across going aside. */
  function streams(D, X, F, L, aside, ahead) {
    const lines = [], base = 1.6;                            // around eye height
    for (let i = 0; i < LINES; i++) {
      const a = (i + rng.float(-0.35, 0.35)) / LINES * 6.283, thick = Math.pow(rng.next(), 1.9), r = 2.9 - 2.0 * thick + rng.float(-0.15, 0.15);
      const h = clamp(base + Math.sin(a) * r * 0.62, 0.06, 3.7), s = aside > 0.7 ? rng.float(-0.6, L + 1.5) : ahead < 0 ? rng.float(-5, L) : rng.float(0.4, L + 5), len = rng.float(0.8, 2.3) * (aside > 0.7 ? 0.75 : 1);
      lines.push({ a: F.clone().addScaledVector(D, s).addScaledVector(X, Math.cos(a) * r).add(V(0, h, 0)), len, px: 1.6 + 7.4 * thick, t: rng.float(-0.03, 0.05), k: rng.float(0.6, 1.15) * (1 - 0.35 * thick) });
    }
    const col = mul(mixc(DRAWN.dash, WHITE, 0.12), 3.6), unit = 2 * Math.tan(36 * RAD) / 720, look = V();
    pop(0.25, (u, age) => {
      look.copy(K.camB).negate();
      const clear = (p) => { _d.subVectors(p, eye); const l = _d.length(); return l < 0.3 ? 0 : smooth(CLEAR[0], CLEAR[1], Math.acos(clamp(_d.dot(look) / l, -1, 1)) / RAD); };
      for (const l of lines) {
        const x = (age - l.t) / 0.21; if (x <= 0 || x >= 1) continue;
        _a.copy(l.a); _b.copy(l.a).addScaledVector(D, l.len); _m.lerpVectors(_a, _b, 0.5);
        const d = _m.distanceTo(eye), near = smooth(0.4, 0.9, d), k = l.k * near * Math.sin(Math.PI * Math.pow(x, 0.45)) * flash(); if (k < 0.01) continue;
        // a spindle: broad in the middle, drawn out to nothing at both ends
        const w = l.px * unit * d * 0.5, ka = clear(_a), kb = clear(_b), km = clear(_m);
        K.world.seg(_a, _m, w * 0.12, w, KIND.STREAK, col, k * ka, k * km, 0.08, 0.5); K.world.seg(_m, _b, w, w * 0.12, KIND.STREAK, col, k * km, k * kb, 0.5, 0.92);
      }
    });
  }

  /** The pose he leaves: blade, hand and sleeve in outline, three layers that hang back one behind the other. */
  function ghost(D, ahead) {
    const v = arms.anchorsView, q = K.vmCam.quaternion, el = duel.motion && duel.motion.pose && duel.motion.pose.R && duel.motion.pose.R.elbow;
    const at = (p) => p.clone().applyQuaternion(q), base = at(v.base), tip = at(v.tip), palm = at(v.palmR), elbow = at(el || V(0.35, -0.5, 0.1));
    const cuff = palm.clone().lerp(elbow, 0.28), arm = palm.clone().lerp(elbow, 0.72), across = V().subVectors(tip, base).normalize().cross(_a.copy(K.camB)).normalize();
    // going ahead they would fly through the lens: they part to the side of the hand then, and hang back less
    const way = V().copy(D).multiplyScalar(-1).addScaledVector(D, Math.max(0, ahead) * 0.72).addScaledVector(K.camR, Math.max(0, ahead) * 0.62).addScaledVector(K.camU, -0.22 * Math.max(0, ahead));
    const col = mul(mixc(DRAWN.dash, WHITE, 0.28), 1.5), o = V();
    pop(GHOST[2].life, (u, age) => {
      for (const g of GHOST) {
        const x = age / g.life; if (x >= 1) continue;
        const k = g.k * Math.pow(1 - x, 1.2) * flash();
        o.copy(eye).addScaledVector(way, g.lag * smooth(-0.015, 0.06, age) + 0.25 * age);
        const line = (p, r, wa, wb, s, s2 = s, p1 = 1) => { _a.copy(p).add(o); _b.copy(r).add(o); K.vm.seg(_a, _b, wa, wb, KIND.SHELL, col, k * s, k * s2, 0, 1, p1); };
        _a.copy(base).add(o); _b.copy(tip).add(o); K.vm.seg(_a, _b, 0.0062, 0.003, KIND.BEAM, col, 0.45 * k, 0.8 * k, 0, 1, 0.45);
        _c.copy(base).addScaledVector(across, 0.055); _d.copy(base).addScaledVector(across, -0.055); line(_c, _d, 0.007, 0.007, 0.6);
        line(base, cuff, 0.036, 0.034, 0.34, 0.42); line(cuff, arm, 0.044, 0.052, 0.42, 0);      // the sleeve thins out toward the elbow: it must not run to the corner like a rail
      }
    }, { vm: true });
  }

  /** He stops: the soles bite, dust runs on ahead of him, a scuff that is gone at once. Against stone: grit off the wall and a jolt. */
  function stop() {
    S.on = false;
    K.readCam();
    const D = S.dir, p = P.position, went = V().subVectors(p, S.from).setY(0).length();
    if (went < 0.4) return;
    const ahead = -D.dot(K.camB), foot = V(p.x, K.floorY, p.z), X = V().crossVectors(D, UP).normalize();
    // a pillar is as often met with a shoulder as with the chest, and its plinth with the shin: his own width is swept, at two heights.
    // Cut short with nothing at his nose (the edge of the arena): the air he pushed goes on and knocks the dust off the stone behind it
    const cut = S.t < 0.14, far = cut ? 1.9 : 0.45;
    let wall = null;
    for (const g of cut ? [0, -0.38, 0.38] : [0]) for (const y of [1, P.radius + 0.08]) {
      if (wall) break;
      const w = V().copy(D).multiplyScalar(Math.cos(g)).addScaledVector(X, Math.sin(g)), h = ctx.physics.sphereCast(V(p.x, p.y + y, p.z).addScaledVector(D, -0.12), w, P.radius - 0.03, far, { hitboxes: false });
      if (h && !h.actor && -h.normal.dot(w) > 0.3) wall = h;
    }
    for (let i = 0; i < 3; i++) {
      // the way he looks is the way he flew: a puff at his own feet is under the picture, so they roll on ahead to where he sees them
      // Going back it is the track his heels drew before him
      const at = foot.clone().addScaledVector(D, ahead > 0.5 ? 2.5 + 0.7 * i : ahead < -0.5 ? -3.5 + 0.5 * i : 0.25 + 0.38 * i).addScaledVector(X, (i % 2 ? -1 : 1) * 0.14).add(V(0, 0.11, 0));
      dust(at, 4, V().copy(D).addScaledVector(UP, 0.22).normalize(), { low: true, albedo: PALE, speed: [1.6 + 0.7 * i, 3.4 + 0.8 * i], cone: 0.8, size0: [0.12, 0.2], size1: [0.5, 0.85], life: [0.36, 0.6], alpha: ahead < -0.5 ? 0.8 : 0.6, drag: 4.2 });
    }
    for (const s of [-1, 1]) {
      const long = (ahead < -0.5 ? 0.46 : 0.34) + 0.12 * (s > 0 ? 1 : 0), lay = ahead < -0.5 ? -3.0 : ahead > 0.5 ? 2.6 : -long * 0.55;      // where the picture shows the floor
      K.marks.add({ kind: MARK.SCRATCH, at: foot.clone().addScaledVector(D, lay + 0.1 * s).addScaledVector(X, 0.13 * s), normal: UP, along: D, half: long, wide: 0.055, tint: mixc(DRAWN.dash, WHITE, 0.4), t: ctx.time.t, seed: rng.next(), cover: 0.6, heat: 0.10, depth: 0.1, life: 0.42 });
    }
    K.sparks.spawn(foot.clone().addScaledVector(D, ahead > 0.5 ? 1.5 : 0).add(V(0, 0.03, 0)), V().copy(D).addScaledVector(UP, 0.3).normalize(), 8, { cone: 0.5, speed: [1.5, 5], life: [0.12, 0.3], width: 0.003, color: [3.4, 2.6, 2.2], end: [1.2, 0.7, 0.4], floor: K.floorY, pre: 0.01 });
    const hit = !!(wall && went < S.plan + 0.1);
    K.last.dashStop = { tick: ctx.time.tick, went, wall: hit, high: wall ? wall.point.y - p.y : 0 };
    if (!hit) return;
    const N = wall.normal.clone().normalize(), at = wall.point.clone().addScaledVector(N, 0.05), low = at.y - p.y < 0.7 ? 1 : 0, near = 1 - 0.45 * smooth(0.3, 1.9, wall.distance);      // off a plinth it is thrown up into the picture
    K.stone(at, V().copy(N).multiplyScalar(1 - 0.6 * low).addScaledVector(UP, 0.35 + 1.1 * low).normalize(), 14, { size: [0.008, 0.038], speed: [0.8 + 1.4 * low, 2.9 + 1.4 * low], cone: 0.9, spread: 0.3, life: 1 });
    for (let i = 0; i < 7; i++) dust(at.clone().addScaledVector(X, rng.float(-0.35, 0.35)).add(V(0, low ? rng.float(0, 0.5) : rng.float(-0.6, 0.7), 0)), 1, V().copy(N).multiplyScalar(1 - 0.7 * low).addScaledVector(X, rng.float(-0.9, 0.9)).addScaledVector(UP, -0.2 + 1.5 * low).normalize(), { low: true, albedo: PALE, speed: [0.6 + 1.6 * low, 1.8 + 1.6 * low], cone: 0.7, size0: [0.07, 0.11], size1: [0.26, 0.42], life: [0.4, 0.7], alpha: 0.6 * near, drag: 3 });
    const cam = duel.motion && duel.motion.camera;                        // the shoulder takes it: half a degree, gone in a tenth of a second
    if (cam && cam.kick) { const sx = D.dot(K.camR), f = -D.dot(K.camB); cam.kick({ pitch: 0.5 * Math.sign(f || 1) * Math.max(0.5, Math.abs(f)), roll: -1.1 * sx, z: 0.02 * f, x: -0.02 * sx }); }
  }
  return {
    start, state: S,
    /** Per tick, real seconds. */
    tick(dt, dtA = dt) {
      S.t += dt;
      // the wall stops him before the move is over: that is when the grit flies
      if (S.on && dtA > 0.002 && S.t > 0.03) { const v = S.last.distanceTo(P.position) / dtA; S.still = v < 1.5 ? (S.still || 0) + 1 : 0; }
      S.last.copy(P.position);
      if (S.on && S.t > 0.02 && (!P.dashing || S.still >= 2)) stop();
      if (S.on && S.t > 0.5) S.on = false;
    },
    /** 0..1 while the body flies: swells over the first pictures, never a flash bulb. */
    get glow() { return S.t < 0.22 ? smooth(0, 0.05, S.t) * (1 - smooth(0.12, 0.22, S.t)) : 0; },
    clear() { S.t = 9; S.on = false; },
  };
}
