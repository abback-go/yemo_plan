// OWNER: duel/fx. The star lance: threads of light drawn into the sight ring, the spear itself, what it leaves in
// the air, and the held breath of the slow motion around it.
//
// There is ONE line, from the point of the sword to the place it struck. While the spear lives its near end is the
// point on the picture, every frame, whatever the arm and the head do; after HOLD the line stays where it was in the
// hall, lets go from the near end on and fades toward the far one. The afterglow is the same line. Widths are angles:
// nothing at the point, broadest at two thirds of the way, narrow again at the mark, so no end is ever a cut plank.
// Around the mark (3 degrees) it is white for the first picture only: after that the wound is what one sees.
import * as THREE from 'three';
import { SLOWMO } from '../moves.js';
import { CURVES, CELL } from '../../vfx/atlas.js';
import { KIND } from './shaders.js';
import { V, UP, WHITE, DRAWN, clamp, smooth, mul, mixc } from './kit.js';

const HOLD = 0.1;                            // s the near end stays on the point (real time)
const GRIP = 0.16;                           // s after which the spear itself is out and only the afterglow is left
const STEPS = 18;
const CALM = Math.tan(3 * Math.PI / 180);    // the disc around the mark that must stay readable
const AIR = [0.24, 0.50, 1.0];               // the torn air is blue; white belongs to the spear alone
const BEHIND = 3;                            // the charge threads run this many times further away than the ring: behind hands, sleeves and steel

export function createLance(K) {
  const { ctx, duel, rng, pop, star, flash, viewPoint, distort, centerOn, R } = K, { arms, act, clock } = duel, eye = K.eye;
  const spears = [];
  const _a = V(), _b = V(), _c = V(), _q = V();
  let drain = 0, breath = -1;                // slow motion: how much colour is out, seconds since it began
  const ring = () => ({ z: (arms.AIM && arms.AIM.eyeToRing) || 0.44, r: (arms.BLADE && arms.BLADE.scopeRadius) || 0.034 });

  function event(e) {
    if (e.phase === 'pip' || e.phase === 'full') {
      const full = e.phase === 'full', f = clamp(e.charge, 0, 1);
      const at = () => viewPoint(_c.copy(arms.anchorsView.base).lerp(arms.anchorsView.tip, 0.12 + 0.62 * f), _b);
      star(at, 0, full ? 0.05 : 0.02, mul(mixc(DRAWN.lance, WHITE, 0.4), full ? 6 : 4), 1, full ? 0.16 : 0.09, 1, null, 'vm');
      return;
    }
    if (e.phase === 'fire' && e.to) fire(e);
  }

  function fire(e) {
    const c = clamp(e.charge, 0, 1), A = arms.anchors.tip.clone(), B = e.to.clone(), D = V().subVectors(B, A), L = D.length(); D.multiplyScalar(1 / L);
    const X = V().crossVectors(D, UP).normalize(), Y = V().crossVectors(X, D), tint = DRAWN.lance, hot = mixc(tint, WHITE, 0.18), seed = rng.next() * 40;
    const shot = duel.combat.shots && duel.combat.shots.find((x) => x.kind === 'lance' && x.serial === e.serial);
    // ---- the air it tears: long wisps winding beside the shaft
    const wisps = [];
    for (let i = 0; i < (c < 0.3 ? 0 : 7); i++) {
      const d = rng.float(1.2, 3.6), n = Math.min(12, Math.floor((L - d - 0.6) / 0.7)); if (n < 4) continue;
      wisps.push({ a: i * 0.9 + rng.float(-0.3, 0.3), r: 0.16 + 0.26 * rng.next() * c, d, turn: rng.next() < 0.7 ? 1 : -1, k: rng.float(0.5, 1.1), P: Array.from({ length: Math.max(5, n - (rng.next() * 4 | 0)) }, () => V()) });
    }
    K.last.lance = { tick: ctx.time.tick, charge: c };
    spears.push({ A, B, D, L, X, Y, c, seed, hot, shot, wisps, age: 0, life: 0.75 + 0.5 * c, reach: e.hits && e.hits.length ? e.hits[0].distanceTo(eye) : L, pts: Array.from({ length: STEPS + 1 }, () => V()) });
    if (spears.length > 4) spears.shift();
    // ---- rings it punches in the air: they open around the mark, never on it
    const rings = c > 0.3 ? 3 : 2, rl = 0.09 + 0.11 * c;
    for (let i = 0; i < rings; i++) {
      const d = 1.9 + Math.pow(i, 1.5) * 1.9; if (d > L - 0.5) break;
      const at = V().copy(e.from).lerp(B, clamp(d / L, 0, 1)), t0 = d / 420, r0 = Math.max(0.16, 1.9 * CALM * at.distanceTo(eye)), r1 = 0.42 + 0.55 * c + i * 0.09, s = rng.next() * 20;
      pop(rl + t0, (u, age) => { const x = clamp((age - t0) / rl, 0, 1); if (age < t0) return; const g = 1 - (1 - x) * (1 - x) * (1 - x), r = r0 + r1 * g; K.world.flat(at, X, Y, r, KIND.RING, mul(AIR, 1.5 + 0.9 * c), Math.pow(1 - x, 1.5) * flash(), Math.min(1, 0.3 + 1.0 * x), s, 0.05); });
    }
    // ---- muzzle: light through the sight ring, a flash on the point
    const ringAt = () => _b.set(0, 0, -ring().z).applyMatrix4(K.vmCam.matrixWorld), rr = ring().r * 1.15;
    pop(0.075, (u) => { K.vm.bill(ringAt(), rr * (1.15 + 1.1 * u), rr * (1.15 + 1.1 * u), 0, KIND.RING, mul(hot, 1.7 + 0.8 * c), (1 - u) * (1 - u) * flash(), 0.15 + 0.5 * u, seed); }, { vm: true });
    star(() => viewPoint(arms.anchorsView.tip, _b), 0.6, 0.05 + 0.06 * c, mul(hot, 3), 1, 0.05, 1, null, 'vm');
    // ---- motes that stay along the way
    const nm = Math.round(10 + 26 * c);
    for (let i = 0; i < nm; i++) {
      const u = Math.pow(rng.next(), 1.5), p = V().lerpVectors(A, B, u * Math.min(1, 22 / L)).addScaledVector(X, rng.float(-1, 1) * (0.08 + 0.24 * c)).addScaledVector(Y, rng.float(-1, 1) * (0.08 + 0.24 * c));
      if (p.distanceTo(eye) < 1.4) continue;
      K.VF.motes(p, 1, { t: ctx.time.t + 0.12 + rng.float(0, 0.5), color: mul(tint, 3.5), speed: [0.05, 0.35], size: [0.008, 0.014 + 0.012 * c], life: [0.5, 1.1], gravity: 0.12, drag: 1.2, cell: CELL.diamond, curve: CURVES.mote, twinkle: true, flow: 0.35 });
    }
    // ---- the air it drags along: threads beside the shaft, all running to the mark and all ending before it
    const threads = [], nt = Math.round(10 + 30 * c), F = V().copy(B).sub(eye).normalize();
    for (let i = 0; i < nt; i++) {
      const a = rng.float(0, 6.283), d = 1.6 + Math.min(L * 0.8, 24) * Math.pow(rng.next(), 1.6), len = rng.float(1.2, 4.5), r = Math.max((0.2 + 0.9 * rng.next()) * (0.5 + 0.7 * c), 1.7 * CALM * (d + len + 3));
      if (d + len > L) continue;
      threads.push({ a: V().copy(eye).addScaledVector(F, d).addScaledVector(X, Math.cos(a) * r).addScaledVector(Y, Math.sin(a) * r), len, w: rng.float(0.005, 0.016), t: d / 600, k: rng.float(0.35, 1) });
    }
    const tcol = mul(hot, 4 + 2.5 * c), q = V();
    pop(0.2 + 0.08 * c, (u, age) => {
      for (const l of threads) {
        const x = clamp((age - l.t) / (0.15 + 0.08 * c), 0, 1); if (age < l.t || x >= 1) continue;
        const f = (1 - x) * (1 - x) * l.k * flash();
        q.copy(l.a).addScaledVector(F, 5 * x); _q.copy(q).addScaledVector(F, l.len * (1 - 0.5 * x));
        K.world.seg(q, _q, l.w, l.w, KIND.STREAK, tcol, f * 0.7, f);
      }
    });
    // ---- light that runs down the nave with it, pillar after pillar; it stops short of the one it hits, or his chest burns out to paper
    const lp = V(), reach = e.hits && e.hits.length ? e.hits[0].distanceTo(eye) : L, far = clamp(e.hits && e.hits.length ? reach - 3.2 : L - 0.8, 0.8, 6 + 18 * c), near = clamp(reach / 9, 0.3, 1), li = (5 + 11 * c) * near;
    pop(0.34, () => {}, { screen: (u) => { lp.copy(A).addScaledVector(D, Math.min(far, 1.6 + far * (1 - (1 - u) * (1 - u)))).addScaledVector(UP, 0.5); K.mover.lance = { p: lp, i: li * (u < 0.12 ? 1 : 1 - (u - 0.12) / 0.88) * flash(), c: tint, d: 14 + 6 * c }; } });
    if (c >= 0.5) {
      const k = (c - 0.4) / 0.6, end = e.hits && e.hits.length ? e.hits[0].clone() : B;
      pop(0.3, () => {}, { screen: (u) => {
        const f = (1 - u) * (1 - u) * flash() * k;
        R.radial = Math.max(R.radial, 0.85 * f * (0.5 + 0.5 * near)); R.chroma = Math.max(R.chroma, 0.42 * f * near); R.radialInner = 0.12 + 0.05 * u; centerOn(B);
        R.exposureBias += 0.22 * f * f * near;
      } });
      pop(0.28, () => {}, { screen: (u) => { const f = (1 - u) * k * near, ahead = 3.2 + 20 * u; distort(end, Math.min(1.5 * (0.35 + u), 0.12 * reach), 0.9 * f); if (ahead < reach - 1.5) distort(V().copy(A).addScaledVector(D, ahead), 0.7 + 0.7 * u, 0.55 * f); } });
    }
  }

  /** The line, and what becomes of it. */
  function drawSpears(frameDt) {
    for (let i = spears.length - 1; i >= 0; i--) {
      const s = spears[i];
      if (s.age <= HOLD) { s.A.copy(arms.anchors.tip); s.D.subVectors(s.B, s.A); s.L = s.D.length(); s.D.multiplyScalar(1 / s.L); }
      const d0 = Math.max(0.3, s.A.distanceTo(eye)), run = s.shot && s.shot.alive && s.age < 0.05 ? clamp(s.shot.travelled / s.L, 0.08, 1) : 1, top = 1 - d0 / (d0 + s.L * run), n = STEPS + 1, first = s.first === undefined;
      s.first = false;
      // points at even steps on the picture, not in metres
      for (let j = 0; j < n; j++) { const f = (j / STEPS) * top; s.pts[j].copy(s.A).addScaledVector(s.D, Math.min(s.L, d0 / (1 - f) - d0)); }
      const x = (j) => j / STEPS, dist = (j) => s.pts[j].distanceTo(eye);
      const aim = _a.subVectors(s.B, eye).normalize();
      const calm = s.pts.map((p) => { _b.subVectors(p, eye); const z = _b.dot(aim), r = Math.sqrt(Math.max(0, _b.lengthSq() - z * z)) / Math.max(z, 0.01); return smooth(0.6 * CALM, 1.9 * CALM, r); });
      const form = (v) => (v < 0.68 ? Math.pow(Math.sin(1.5708 * v / 0.68), 1.15) : 1 - 0.62 * Math.pow((v - 0.68) / 0.32, 1.5));
      // ---- the spear: full for the first picture, thin and gone at GRIP
      const u = clamp(s.age / GRIP, 0, 1);
      if (u < 1) {
        const f = first ? 1 : Math.pow(1 - u, 1.4), gone = smooth(HOLD, GRIP, s.age);
        const ang = (0.017 + 0.021 * s.c) * (0.45 + 0.55 * f);
        K.world.ribbon(s.pts, n, { kind: KIND.BEAM, p: 0.2, soft: 0.02, color: mul(s.hot, 5 + 4 * s.c),
          width: (j) => Math.max(1e-4, ang * dist(j) * form(x(j))),
          strength: (j) => f * flash() * smooth(0, 0.22, x(j) - gone) * (first ? 1 : 0.30 + 0.70 * calm[j]) });
      }
      // ---- the afterglow: born on the same line, visible as the spear thins; it lets go at the near end first
      const a = clamp((s.age - 0.03) / (s.life - 0.03), 0, 1);
      if (s.age > 0.03) {
        // once the point lets go, the near two thirds are eaten within a tenth of a second: he moves on, and a line left hanging beside the sword would belong to nothing
        const k = (0.45 + 0.45 * s.c) * Math.pow(1 - a, 1.3) * flash(), late = s.age - HOLD, gone = late <= 0 ? 0 : 0.62 * (1 - Math.pow(1 - clamp(late / 0.1, 0, 1), 2)) + 0.45 * clamp(late / (s.life * 0.8), 0, 1);
        K.world.ribbon(s.pts, n, { kind: KIND.LINGER, along: 0.22, soft: 0.05, seed: s.seed, p: 0.05 + 0.8 * a, color: mul(DRAWN.lance, 3),
          width: (j) => Math.max(1e-4, (0.010 + 0.010 * s.c + 0.012 * Math.sqrt(a)) * dist(j) * form(x(j))),
          strength: (j) => k * smooth(gone, gone + 0.3, x(j)) * (0.3 + 0.7 * calm[j]) * (late <= 0 ? 1 : smooth(1.0, 2.6, dist(j))) });
      }
      drawWisps(s, a);
      s.age += frameDt;
      if (s.age >= s.life) spears.splice(i, 1);
    }
  }
  function drawWisps(s, x) {
    const open = 1 - (1 - x) * (1 - x), k = (0.5 + 0.7 * s.c) * Math.pow(1 - x, 1.4) * flash();
    for (const w of s.wisps) {
      const P = w.P, n = P.length;
      for (let j = 0; j < n; j++) {
        const d = w.d + j * 0.7, a = w.a + 0.07 * w.turn * (d - w.d) + 0.3 * w.turn * open, r = w.r * (1 + 0.3 * open) + (0.02 + 0.07 * open) * Math.sin(d * 1.1 + w.a * 5);
        P[j].copy(s.A).addScaledVector(s.D, d + 0.5 * open).addScaledVector(s.X, Math.cos(a) * r).addScaledVector(s.Y, Math.sin(a) * r);
      }
      K.world.ribbon(P, n, { kind: KIND.LINGER, along: 0.3, width: 0.012 + 0.03 * open, color: mul(DRAWN.lance, 4), strength: (j) => w.k * k * Math.sin(Math.PI * Math.pow(j / (n - 1), 0.5)) * smooth(0.9, 2, P[j].distanceTo(eye)), p: 0.03 + 0.85 * x, seed: s.seed + w.a, soft: 0.05 });
    }
  }

  const BLUE = [0.035, 0.24, 1.0], RIM = [];
  /** Threads of light drawn into the sight ring while the lance charges. They live behind everything the player holds. */
  function drawCharge(rt) {
    const a = act.aim01, c = act.id === 'lance_aim' ? act.charge : 0;
    if (c <= 0.01 || a < 0.6) return;
    const r0 = ring().r * BEHIND, z = -ring().z * BEHIND, n = 9 + Math.round(17 * c), F = flash();
    // slow far out, fast at the rim: the way in is a fall
    const at = (x, th, o) => { const r = r0 * (1.02 + 3.4 * (1 - Math.pow(x, 2.4))), g = th + 0.75 * x * x; return o.set(Math.cos(g) * r, Math.sin(g) * r, z).applyMatrix4(K.vmCam.matrixWorld); };
    for (let i = 0; i < n; i++) {
      const run = rt * (1.25 + 1.3 * c) * (0.8 + 0.4 * ((i * 0.377) % 1)) + i * 0.618, ph = run % 1, lap = Math.floor(run), th = (i * 2.39996 + lap * 1.7) % 6.283, mix = (i * 0.754 + lap * 0.31) % 1;
      const long = 0.05 * (1 + 3 * mix * mix), w = (0.0011 + 0.0007 * c + 0.0007 * (1 - mix)) * BEHIND, k = (0.5 + 0.9 * c) * smooth(0.02, 0.5, ph) * F, S = 5, col = mul(BLUE, 3.0);
      const head = Math.min(1, ph), tail = Math.max(0, ph - long * (0.5 + 1.6 * ph));
      at(tail, th, _a);
      for (let j = 1; j <= S; j++) {
        at(tail + (head - tail) * (j / S), th, _c);
        K.vm.seg(_a, _c, w * ((j - 1) / S), w * (j / S), KIND.SPARK, col, k, k, (j - 1) / S, j / S, 1);
        _a.copy(_c);
      }
      // it soaks into the twisted ring: a small light runs along the rim where it went in
      const in_ = smooth(0.88, 1, ph); if (in_ > 0.01) { const g = r0 * (0.10 + 0.10 * in_); K.vm.bill(at(1, th, _c), g, g, null, KIND.GLOW, mul(BLUE, 2.4), in_ * k); }
      const out = 1 - smooth(0, 0.14, ph); if (lap > 0 && out > 0.01) { const g = r0 * 0.2 * out; K.vm.bill(at(1, (i * 2.39996 + (lap - 1) * 1.7) % 6.283, _c), g, g, null, KIND.GLOW, mul(BLUE, 2.4), out * (0.5 + 0.9 * c) * F); }
    }
  }

  // ------------------------------------------------------------------ the held breath
  /** Slow motion for the lance: colour drains, the edges close, dust hangs, and a thin line around the ring runs out with the time that is left. */
  function slow(frameDt) {
    const on = clock.slowing && clock.reason === 'lance';
    if (on && breath < 0) { breath = 0; hang(); }
    if (on) breath += frameDt; else breath = -1;
    drain += clamp((on ? 1 : 0) - drain, -frameDt / 0.06, frameDt / 0.08);
    if (drain <= 0.001) return;
    const F = flash();
    R.desat = Math.max(R.desat, 0.58 * drain * (0.4 + 0.6 * F)); R.edgeDark = Math.max(R.edgeDark, 0.42 * drain * (0.4 + 0.6 * F));
    if (!on || act.aim01 < 0.3) return;
    const left = clamp(1 - breath / (SLOWMO.lanceTime + 0.05), 0, 1), M = 1.02, r = ring().r * 1.62 * M, z = -ring().z * M, m = 44, len = 6.283 * left, col = mul(DRAWN.lance, 1.7);
    for (let i = 0; i <= m; i++) (RIM[i] || (RIM[i] = V())).set(Math.sin(len * (i / m - 0.5)) * r, Math.cos(len * (i / m - 0.5)) * r, z).applyMatrix4(K.vmCam.matrixWorld);
    if (left > 0.01) K.vm.ribbon(RIM, m + 1, { kind: KIND.BEAM, p: 0.5, width: 0.0011, color: col, strength: 0.85 * drain * smooth(0.3, 0.9, act.aim01) * F });
  }
  /** What was in the air stays there: grit and motes between the pillars, outside the line of aim. */
  function hang() {
    K.readCam();
    const f = V().copy(K.camB).negate();
    for (let i = 0; i < 30; i++) {
      const d = rng.float(1.3, 6), a = rng.float(0, 6.283), r = d * rng.float(0.16, 0.75), p = V().copy(eye).addScaledVector(f, d).addScaledVector(K.camR, Math.cos(a) * r).addScaledVector(K.camU, Math.sin(a) * r * 0.62);
      if (p.y < K.floorY + 0.05) p.y = K.floorY + rng.float(0.05, 0.5);
      K.VF.motes(p, 1, { color: i % 3 ? [0.9, 1.0, 1.25] : mul(DRAWN.lance, 2.2), speed: [0.05, 0.4], dir: UP, cone: 1.3, size: [0.003 + 0.0006 * d, 0.006 + 0.0014 * d], life: [0.5, 0.95], gravity: 0.25, drag: 0.8, cell: i % 3 ? CELL.mote : CELL.diamond, curve: CURVES.mote, flow: 0.12 });
    }
    // grit shaken off the floor hangs at knee height
    for (let i = 0; i < 3; i++) {
      const a = rng.float(-0.7, 0.7), d = rng.float(2, 4.5), p = V().copy(eye).addScaledVector(V(f.x, 0, f.z).normalize(), d * Math.cos(a)).addScaledVector(K.camR, d * Math.sin(a)); p.y = K.floorY + 0.05;
      K.stone(p, UP, 5, { size: [0.008, 0.03], speed: [1.6, 3.4], cone: 0.5, spread: 0.4, life: 1.1 });
    }
  }
  return { event, spears, ring, frame(rt, frameDt) { drawSpears(frameDt); drawCharge(rt); slow(frameDt); }, clear() { spears.length = 0; drain = 0; breath = -1; } };
}
