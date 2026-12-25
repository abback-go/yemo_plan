// OWNER: duel/foe. The body as a machine: where it stands, how it travels, which clip it plays and
// what is layered on top. It knows nothing about tactics (brain.js) or damage (index.js).
//
//   run(spec)     play an action. spec: { id, clip | pose(t, out), dur, blend, keep, steps, cues, free, home, turn, onEnd }
//                   steps [{ t, foot, dur, at: { r, f, yaw }, lift }]   cues [[t, fn], ...]
//                   free  s from which the feet look after themselves again
//   push(t0, t1, x, z, kind)   displace the body by (x, z) world metres between two clip times
//   shove(x, z, dur)   the same at once, whatever he is doing: a blow moves him, his feet catch up
//   jerk(k, hold)      his own limbs are held back for `hold` s, then come free with a snap (the streams)
//   rattle(k, n)       n ticks of the clock (stopped time too) in which the stone rings in place, k metres
//   drive(x, z)   wished velocity while no action runs (or an action asks for it)
//   lock(point)   steel stopped the blade at a world point: back to the instant it arrived there, blade on the
//                 point, limbs without speed. Then run({ bounce }) or rebound(spec, clip): thrown off from there
import * as THREE from 'three';
import { Spring, Spring3, clamp, lerp, smoothstep, wrapA } from '../../ai/kit/rig.js';
import { CH, REST, Inertia, sampleClip, mixPose, handOf, setHand } from './pose.js';
import { Feet } from './feet.js';
import { createSkeleton, layer } from './skeleton.js';
import { HOME, locoPose } from './anims.js';
import { FOE } from './tuning.js';
import { BLADE } from './model.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const EASE = {
  smooth: (u) => u * u * u * (u * (u * 6 - 15) + 10),
  lunge: (u) => { const k = u * u * (3 - 2 * u); return lerp(k, 1 - (1 - u) * (1 - u), 0.35); },
  launch: (u) => u * u,                                      // from standing to full speed
  brake: (u) => 1 - (1 - u) * (1 - u),                       // full speed at the start, standing at the end
};

/** Thrown off a point the parts of him let go one after the other: blade and hand first, then what hangs on them (s). */
const FOLLOW = [[CH.fi, 3, 0.02], [CH.chR, 3, 0.012], [CH.sp, 3, 0.02], [CH.hipR, 3, 0.03], [CH.hip, 3, 0.03], [CH.hd, 3, 0.035], [CH.look, 1, 0.02], [CH.aim, 1, 0.03], [CH.Re, 1, 0], [CH.Le, 1, 0.02]], HANDS = { R: 0, L: 0.02 };
/**
 * Blows that go in and stay in him a moment, instead of rocking him. fold: the point drives his breast-bone in,
 * the trunk closes round it, the knees give. slam: the spear stops his shoulders dead, bent back and wrung round.
 * first: share of it on the very tick; rise: s until the whole of it (a spear breaks his poise as well: the fall adds its own way); stay, dur: s until he starts to straighten / has; from: least strength.
 * last: the same share when the blow kills: he falls in that very tick as well, together they would throw his head.
 */
const LONG = {
  thrust: { shape: 'fold', first: 0.38, rise: 0.034, stay: 0.1, dur: 0.5, from: 0.5 },
  lance_fire: { shape: 'slam', first: 0.57, last: 0.36, rise: 0.055, stay: 0.1, dur: 0.6, from: FOE.spear },
};
const PAST = 10;                                              // ticks he remembers of his own blade

export function createBody(ctx, e, skin) {
  const rig = e.rig, sk = createSkeleton(e), feet = new Feet(), blend = new Inertia();
  const now = new Float64Array(CH.N), next = new Float64Array(CH.N), add = layer();
  const lean = new Spring3(130, 17), dip = new Spring(260, 19), jolt = new Spring3(420, 26), shake = new Spring3(900, 30);
  const flinches = [], shoves = [];
  const vel = V(), want = V(), disp = V(), was = V(), acc = V(), lastVel = V(), look = V();
  const past = Array.from({ length: PAST }, () => ({ P: new Float64Array(CH.N), x: 0, z: 0, yaw: 0, a: V(), b: V() })), held = new Float64Array(CH.N);
  let pastN = 0;
  const S = { t: 0, act: null, bounce: null, moves: [], yawRate: 0, face: null, turn: FOE.turn, run: 0, walk: 0, back: 0, side: 0, accel: FOE.accel, tremble: 0, bound: 0, bind: 0, loose: 0, heaveT: 0.3, heaveWas: 0.3, heaveN: 0, loosed: 0, jerk: null, rattle: null, balk: null, idleT: 0, idleN: 0 };
  const P = { x: 0, z: 0, yaw: 0 };

  function displacement(t, out) {
    out.x = out.z = 0;
    for (const m of S.moves) { const u = clamp((t - m.t0) / (m.t1 - m.t0), 0, 1), k = EASE[m.kind](u); out.x += m.x * k; out.z += m.z * k; }
    return out;
  }
  const d0 = { x: 0, z: 0 }, d1 = { x: 0, z: 0 };
  /** At once at full speed, braking over the second half: a shove, not a jump. */
  const shoved = (t, m, k) => { const u = clamp(t / m.dur, 0, 1), v = Math.max(0, u - 0.5); return (u - v * v) / 0.75 * k; };
  function predict(tau, out) {
    const a = S.act;
    out.yaw = e.yaw + clamp(S.yawRate * tau * 0.6, -0.5, 0.5);
    if (a) {
      displacement(a.t, d0); displacement(a.t + tau, d1);
      const c = a.coast ? tau : (1 - Math.exp(-tau * 9)) / 9;
      out.x = e.position.x + d1.x - d0.x + vel.x * c; out.z = e.position.z + d1.z - d0.z + vel.z * c;
    } else { out.x = e.position.x + vel.x * tau; out.z = e.position.z + vel.z * tau; }
    for (const m of shoves) { out.x += m.x - shoved(m.t, m, m.x); out.z += m.z - shoved(m.t, m, m.z); }
    return out;
  }

  function translate(dx, dz) {
    if (!dx && !dz) return;
    const p = ctx.player, to = V(e.position.x + dx, 0, e.position.z + dz);
    // he does not walk through the player
    const nx = to.x - p.position.x, nz = to.z - p.position.z, d = Math.hypot(nx, nz), cur = Math.hypot(e.position.x - p.position.x, e.position.z - p.position.z);
    if (p.alive && d < FOE.bodies && d < cur && !e.dying) { const k = Math.max(Math.min(cur, FOE.bodies) / Math.max(d, 1e-3), 1); dx = p.position.x + nx * k - e.position.x; dz = p.position.z + nz * k - e.position.z; }
    const r = ctx.physics.moveCapsule(e.position, e.T.radius, 1.9, disp.set(dx, 0, dz), { stepHeight: 0.4, snap: 0.45 });
    e.position.copy(r.position);
  }

  function pose(t, out, dt) {
    const a = S.act;
    if (a) { if (a.pose) a.pose(t, out); else sampleClip(a.clip, t, out); return out; }
    M.t = S.t + dt; M.run = S.run; M.walk = S.walk; M.phase = feet.phase; M.side = S.side; M.back = S.back;
    return locoPose(M, out);
  }
  const M = { t: 0, run: 0, walk: 0, phase: 0, side: 0, back: 0 };

  /** From the pose he was stopped in (b.from) to what the clip wants, fastest at once. The hands go their own way through the air while the trunk lags behind. t: clip time. */
  const hA = { p: V(), q: new THREE.Quaternion() }, hB = { p: V(), q: new THREE.Quaternion() }, goal2 = { R: { p: V(), q: new THREE.Quaternion() }, L: { p: V(), q: new THREE.Quaternion() } };
  function thrown(b, t, P) {
    const k = (lag) => 1 - Math.pow(1 - clamp((t - b.t0 - b.hold - lag) / b.dur, 0, 1), b.pow);
    handOf(P, 'R', goal2.R); handOf(P, 'L', goal2.L);
    for (const [i, n, lag] of FOLLOW) { const u = k(lag); for (let c = i; c < i + n; c++) P[c] = lerp(b.from[c], P[c], u); }
    for (const s of ['R', 'L']) { const u = k(HANDS[s]), g = goal2[s]; handOf(b.from, s, hA); hB.p.lerpVectors(hA.p, g.p, u); hB.q.copy(hA.q).slerp(g.q, u); setHand(P, s, hB.p, hB.q); }
    return P;
  }
  const bouncing = (b) => { S.bounce = { hold: 0, dur: 0.12, pow: 3, ...b, act: S.act, t0: S.act.t, from: blend.out.slice() }; blend.rest(); };

  /** 0.62 at the very tick of the blow (a heavy one less of its longer way: 0.2 m of the head is all an eye takes for a movement), 1 two frames later, through zero and home inside a quarter second. */
  const ring = (t, dur, k0, f) => {
    if (t >= dur) return 0;
    if (f && f.long) {                                                     // a stab or a spear: driven in at once, it stays in him, then he straightens
      const a = lerp(f.long.first, 1, Math.sin(Math.min(1, t / f.long.rise) * Math.PI / 2));
      return a * (1 - smoothstep(f.long.stay, dur, t));
    }
    const u = t / dur;
    if (u < 0.13) return lerp(clamp(0.5 / k0, 0.42, 0.62), 1, Math.sin(u / 0.13 * Math.PI / 2));
    const k = (u - 0.13) / 0.87;
    return Math.cos(k * Math.PI * 1.32) * (1 - k) * (1 - k);
  };

  const api = {
    e, rig, feet, vel, skeleton: sk, state: S, blend, now, look,
    get act() { return S.act; },
    get speed() { return Math.hypot(vel.x, vel.z); },
    reset() {
      S.act = null; S.bounce = null; pastN = 0; S.moves.length = 0; shoves.length = 0; S.loosed = 0; S.jerk = S.rattle = S.balk = null; S.idleT = S.idleN = 0; S.yawRate = 0; S.t = 0; S.run = S.walk = S.back = S.side = 0; S.face = null; S.tremble = 0; S.bound = S.bind = S.loose = 0; S.heaveT = S.heaveWas = 0.3; S.heaveN = 0; S.turn = FOE.turn; S.accel = FOE.accel;
      vel.set(0, 0, 0); want.set(0, 0, 0); lastVel.set(0, 0, 0); flinches.length = 0;
      for (const s of [lean, jolt, shake]) s.reset(); dip.reset();
      feet.reset(e.position.x, e.position.y, e.position.z, e.yaw, HOME.guard); blend.snap(); sk.reset();
    },
    drive(x, z) { want.set(x, 0, z); },
    /** Hard stop of whatever the legs were doing (a blow, a parry). */
    halt(k = 0) { vel.multiplyScalar(k); want.set(0, 0, 0); S.moves.length = 0; },
    run(spec) {
      S.moves.length = 0;
      S.act = { ...spec, t: 0, cue: 0, step: 0 }; S.bounce = null;
      if (spec.bounce) bouncing(spec.bounce);
      else blend.cut((spec.blend || 0.09) * (1 + 0.8 * S.bind), spec.keep === undefined ? 1 : spec.keep);        // wound up he starts everything heavily
      if (spec.home) S.home = spec.home; else S.home = null;
      return S.act;
    },
    /** The running action goes on with another clip on the same clock, thrown off the pose he is in. */
    rebound(spec, clip) { S.act.clip = clip; bouncing(spec); },
    /** One more step of `foot` at clip time t (s); the steps the clip has planned up to `skip` are dropped. */
    reStep(foot, t, dur, at, skip) {
      const a = S.act, rest = (a.steps || []).slice(a.step).filter((s) => s.t > skip);
      for (const o of feet.f) if (!o.planted && o.u < 0.12) feet.stay(o);             // lifted only now: it stays where it is
      a.steps = [{ t, foot, dur, at, lift: 0.07 }, ...rest]; a.step = 0;
    },
    /** After every tick: where the blade is now (root, tip). */
    remember(a, b) { const h = past[pastN++ % PAST]; h.P.set(blend.out); h.x = e.position.x; h.z = e.position.z; h.yaw = e.yaw; h.a.copy(a); h.b.copy(b); },
    /**
     * The player's steel is in the way at `star`: he never got past it. Back (at most a few ticks) to the
     * instant the edge arrived, then hand and blade are laid exactly on the point, on the side they came
     * from. back: the blade itself hangs so many ticks behind the hand (its edge would lie there pointing into the eye).
     * Returns the way the blade was going there.
     */
    lock(star, back = 0, clear = 0.055) {
      const N = Math.min(pastN, PAST), at = (k) => past[(pastN - 1 - k) % PAST];         // 0: now
      const nearest = (h, out) => { const d = V().subVectors(h.b, h.a); return out.copy(h.a).addScaledVector(d, clamp(V().subVectors(star, h.a).dot(d) / d.lengthSq(), 0, 1)); };
      const way = V();
      if (N > 3) { const d = V().subVectors(at(0).b, at(0).a).normalize(); nearest(at(0), way).sub(nearest(at(3), V())); way.addScaledVector(d, -way.dot(d)); }
      if (way.lengthSq() < 1e-6) way.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw)); way.normalize();
      const side = (h) => nearest(h, V()).sub(star).dot(way) + clear;
      let k = 0; while (k < N - 1 && side(at(k)) > 0) k++;
      const pose = (w, out) => { const j = Math.min(N - 1, Math.floor(w) + 1), u = j - w, a = at(j), b = at(Math.max(0, j - 1)); mixPose(a.P, b.P, u, out); return [a, b, u]; };
      const s0 = side(at(k)), w = k ? k - (s0 < 0 ? clamp(-s0 / (side(at(k - 1)) - s0), 0, 1) : 0) : 0;
      if (back && N > 1) { pose(Math.min(N - 1, w + back), held); handOf(held, 'R', hB); }
      if (w > 0) { const [a, b, u] = pose(w, held); e.position.x = lerp(a.x, b.x, u); e.position.z = lerp(a.z, b.z, u); e.yaw = a.yaw + wrapA(b.yaw - a.yaw) * u; } else held.set(blend.out);
      if (w > 0) for (const c of [CH.hip, CH.hipR, CH.sp, CH.chR, CH.hd]) for (let i = c; i < c + 3; i++) held[i] = lerp(held[i], blend.out[i], 0.5);       // the blade goes back to where it met the steel, his own weight only half the way
      if (back && N > 1) { handOf(held, 'R', hA); setHand(held, 'R', hA.p, hB.q); }
      add.armR.set(0, 0, 0); add.bladeR.set(0, 0, 0); jolt.reset(); shake.reset(); S.moves.length = 0; vel.set(0, 0, 0); lastVel.set(0, 0, 0);
      const p = V().copy(star).addScaledVector(way, -clear), h = V(), d = V(), chest = rig.b('chest'), Q = new THREE.Quaternion(), T = new THREE.Quaternion(), put = () => sk.apply(held, add, feet, S.look === false ? null : look, 1 / 120);
      put();
      // the hand gives first, as far as the arm allows; what is left the wrist makes up
      for (let pass = 0; pass < 3; pass++) {
        rig.localToWorld('hand_r', 0, 0, 0, h); rig.localToWorld('hand_r', 0, -1, 0, d).sub(h).normalize();
        const off = V().subVectors(p, h), along = off.dot(d); off.addScaledVector(d, -along);
        if (pass === 0) {
          const v = h.add(off.clampLength(0, 0.3)).applyMatrix4(new THREE.Matrix4().copy(chest.matrixWorld).invert()).sub(REST.shoulderR), l = v.length();
          held[CH.Rd] = v.x / l; held[CH.Rd + 1] = v.y / l; held[CH.Rd + 2] = v.z / l; held[CH.Rr] = l;
        } else {
          Q.setFromUnitVectors(d, V().subVectors(p, h).normalize());
          T.setFromRotationMatrix(rig.b('hand_r').matrixWorld).premultiply(Q).premultiply(chest.getWorldQuaternion(Q).invert());
          const s = held[CH.Rq] * T.x + held[CH.Rq + 1] * T.y + held[CH.Rq + 2] * T.z + held[CH.Rq + 3] * T.w < 0 ? -1 : 1;
          held[CH.Rq] = T.x * s; held[CH.Rq + 1] = T.y * s; held[CH.Rq + 2] = T.z * s; held[CH.Rq + 3] = T.w * s;
        }
        put();
      }
      blend.out.set(held); blend.vel.fill(0); blend.rest();
      return way;
    },
    end() { if (!S.act) return; S.act = null; S.bounce = null; S.moves.length = 0; S.home = null; blend.cut(0.16); },
    /** What is left of his own way forward, against `dir`, shrinks to share k: the blow took it out of his legs. */
    balk(dir, k, hold = 0.2) { S.balk = { x: dir.x, z: dir.z, k, until: S.t + hold }; for (const m of S.moves) if (m.x * dir.x + m.z * dir.z < 0) { m.x *= k; m.z *= k; } },
    shove(x, z, dur = 0.15) { shoves.push({ t: 0, dur, x, z }); S.loosed = dur + 0.3; },
    jerk(k, hold = 0.09) { S.jerk = { t: 0, k, hold }; },
    rattle(k, n = 12) { S.rattle = { k, n, from: ctx.time.tick }; },
    push(t0, t1, x, z, kind = 'smooth') { const b = S.balk; if (b && S.t < b.until && x * b.x + z * b.z < 0) { x *= b.k; z *= b.k; } S.moves.push({ t0, t1: Math.max(t1, t0 + 0.02), x, z, kind }); },
    predict,

    /**
     * A blow lands: twist by leverage. at = world point, dir = the way it travels, strength 0..1.
     */
    flinch(at, dir, part, strength, tag) {
      const c = Math.cos(e.yaw), s = Math.sin(e.yaw), rx = at.x - e.position.x, rz = at.z - e.position.z;
      const px = rx * c - rz * s, pz = rx * s + rz * c, dx = dir.x * c - dir.z * s, dz = dir.x * s + dir.z * c;
      if (flinches.length > 5) flinches.shift();
      // seen from the front a push straight back barely shows: a blow always turns him a little as well
      const side = px < 0 ? -1 : 1, lever = clamp((pz * dx - px * dz) * 2.4, -1, 1), tw = Math.abs(lever) < 0.4 ? 0.4 * (Math.abs(dz) > 0.5 ? side * -Math.sign(dz) : Math.sign(lever) || 1) : lever;
      const long = LONG[tag] && (e.health <= 0 && LONG[tag].last ? { ...LONG[tag], first: LONG[tag].last } : LONG[tag]), busy = 1 + 0.6 * api.flinching;                 // still rocking from the last blow: the next adds less, or a flurry throws his head about
      if (long && strength >= long.from) flinches.push({ t: 0, dur: long.dur, k: (0.45 + 0.75 * strength) / (long.shape === 'fold' ? 1.05 : busy), dx, dz, tw: Math.sign(tw || 1) * Math.max(0.7, Math.abs(tw)), h: at.y - e.position.y, side, part, tag, long });
      else flinches.push({ t: 0, dur: 0.25 + 0.05 * strength, k: (0.45 + 0.75 * strength) / busy, dx, dz, tw, h: at.y - e.position.y, side, part, tag });
    },
    /** The pose itself now says what the blow did: less of it on top. */
    soften(k) { for (const f of flinches) f.k *= k; },
    /** Impulse through the sword arm (steel met stone). */
    clank(k) { jolt.v.x += -k * 9; jolt.v.z += k * 7; shake.v.set(k * 3, k * 2, -k * 3); },
    thud(k) { dip.kick(-k); },
    /** The blade is driven into the floor where it points now, and comes loose at clip time `until`. */
    plant(until) {
      const a = rig.localToWorld('hand_r', 0, 0, 0, V()), d = rig.localToWorld('hand_r', 0, -1, 0, V()).sub(a), y = e.position.y;
      const t = d.y < -0.12 ? clamp((a.y - y) / -d.y, 0.9, BLADE.length - 0.06) : BLADE.length - 0.1;
      const point = a.addScaledVector(d, t); point.y = y;
      sk.state.plant = { point, reach: t, k: 0, until, act: S.act };
    },

    tick(dt) {
      const a = S.act;
      S.t += dt;
      was.copy(e.position);
      // ---- clock of the action, cues and scripted steps
      if (a) {
        a.t += dt;
        while (a.cues && a.cue < a.cues.length && S.act === a && a.t >= a.cues[a.cue][0] - 1e-7) a.cues[a.cue++][1](a);
        if (S.act === a) while (a.steps && a.step < a.steps.length && a.t >= a.steps[a.step].t - 1e-7) { const s = a.steps[a.step++]; feet.step(s.foot, Math.max(0.05, s.dur - (a.t - s.t)), s.at, s.lift === undefined ? 0.12 : s.lift); }
        if (S.act === a && a.t >= a.dur - 1e-7) { api.end(); if (a.onEnd) a.onEnd(a); }
      }
      const act = S.act, scripted = act && !act.coast;
      // ---- turn
      const max = act ? (act.turn === undefined ? FOE.turnAttack : act.turn) : S.turn;
      const goal = S.face === null ? 0 : clamp(wrapA(S.face - e.yaw) * 11, -max, max);
      const dw = clamp(goal - S.yawRate, -90 * dt, 90 * dt);
      S.yawRate += dw; e.yaw = wrapA(e.yaw + S.yawRate * dt);
      // ---- travel
      if (scripted) want.set(0, 0, 0);
      const ax = want.x - vel.x, az = want.z - vel.z, al = Math.hypot(ax, az), lim = (act && act.accel ? act.accel : scripted ? 60 : S.accel) * dt;
      if (al > lim) { vel.x += ax / al * lim; vel.z += az / al * lim; } else { vel.x = want.x; vel.z = want.z; }
      if (act) { displacement(act.t - dt, d0); displacement(act.t, d1); } else d0.x = d0.z = d1.x = d1.z = 0;
      let sx = 0, sz = 0;
      for (let i = shoves.length - 1; i >= 0; i--) { const m = shoves[i], t0 = m.t; m.t += dt; sx += shoved(m.t, m, m.x) - shoved(t0, m, m.x); sz += shoved(m.t, m, m.z) - shoved(t0, m, m.z); if (m.t >= m.dur) shoves.splice(i, 1); }
      S.loosed = Math.max(0, S.loosed - dt);
      translate(vel.x * dt + d1.x - d0.x + sx, vel.z * dt + d1.z - d0.z + sz);
      const vx = dt > 1e-6 ? (e.position.x - was.x) / dt : 0, vz = dt > 1e-6 ? (e.position.z - was.z) / dt : 0;
      e.velocity.set(vx, 0, vz);
      // ---- how he moves, seen from himself
      const c = Math.cos(e.yaw), s = Math.sin(e.yaw), sp = Math.hypot(vel.x, vel.z), fwd = -(vel.x * s + vel.z * c), sid = vel.x * c - vel.z * s;
      const k = 1 - Math.exp(-dt * 9);
      S.run = lerp(S.run, smoothstep(3.0, 5.2, sp) * (fwd > -0.5 ? 1 : 0.25), k); S.walk = lerp(S.walk, smoothstep(0.2, 1.6, sp), k);
      S.side = lerp(S.side, clamp(sid / 4, -1, 1), k); S.back = lerp(S.back, clamp(-fwd / 3, 0, 1), k);
      // ---- weight: the trunk answers acceleration
      if (dt > 1e-6) { acc.set((vx - lastVel.x) / dt, 0, (vz - lastVel.z) / dt); lastVel.set(vx, 0, vz); const al2 = acc.length(); if (al2 > 45) acc.multiplyScalar(45 / al2); }
      const af = -(acc.x * s + acc.z * c), as = acc.x * c - acc.z * s;
      lean.step(disp.set(af * 0.0045, 0, as * 0.0045), Math.min(dt, 1 / 60)); dip.step(0, Math.min(dt, 1 / 60));
      jolt.stepZero(Math.min(dt, 1 / 60)); shake.stepZero(Math.min(dt, 1 / 60));

      // ---- pose
      pose(act ? act.t : 0, now, 0); pose(act ? act.t + Math.max(dt, 1e-4) : 0, next, Math.max(dt, 1e-4));
      if (S.bounce) { const b = S.bounce; if (b.act !== act || act.t > b.t0 + b.hold + b.dur + 0.04) S.bounce = null; else { thrown(b, act.t, now); thrown(b, act.t + Math.max(dt, 1e-4), next); } }
      const shown = blend.step(now, next, Math.max(dt, 1e-7));
      // ---- feet
      // standing on guard he tries the ground now and then: the front foot half a step out, and later back in
      if (act || sp > 0.2 || S.bind > 0.05 || S.loosed > 0) S.idleT = 0;
      else if ((S.idleT += dt) > 2.7 && feet.f[0].planted && feet.f[1].planted) { S.idleT = 0; S.idleN++; feet.step(0, 0.3, S.idleN & 1 ? { r: -0.29, f: 0.54, yaw: 0.02 } : HOME.guard[0], 0.05); }
      const landed = feet.update(dt, { x: e.position.x, y: e.position.y, z: e.position.z, yaw: e.yaw, vx: scripted ? 0 : vel.x, vz: scripted ? 0 : vel.z, pace: Math.hypot(vx, vz), haste: act && act.haste, home: S.home || HOME.guard, script: !!scripted && act.t < (act.free === undefined ? 1e9 : act.free) && S.loosed <= 0, predict });
      for (const i of landed) { const f = feet.f[i], w = scripted ? 0.75 : clamp(0.25 + sp / 9, 0.25, 1); dip.kick(-0.35 * w); if (api.onStep) api.onStep(f, w, i); }
      // ---- layers
      for (const n of ['hip', 'hipR', 'sp', 'ch', 'hd', 'armR', 'armL', 'bladeR']) add[n].set(0, 0, 0);
      add.hip.y += dip.x; add.hipR.x += lean.x.x; add.sp.x += lean.x.x * 0.9; add.hipR.z += lean.x.z * 0.7; add.sp.z += lean.x.z; add.hd.x -= lean.x.x * 0.8;
      add.bladeR.set(jolt.x.x, 0, jolt.x.z); add.armR.copy(shake.x).multiplyScalar(0.5); add.ch.x += shake.x.y * 0.6;
      if (S.tremble > 0) { const q = S.tremble; add.ch.x += 0.012 * q * Math.sin(S.t * 71); add.ch.z += 0.01 * q * Math.sin(S.t * 83 + 1); add.armR.y += 0.012 * q * Math.sin(S.t * 97); add.armL.y += 0.016 * q * Math.sin(S.t * 89 + 2); add.hd.y += 0.02 * q * Math.sin(S.t * 67); }
      // wound up in the streams: the arms are dragged in and toward the pull, the trunk hangs back against it, everything shakes
      S.bind += clamp((e.dying ? 0 : S.bound) - S.bind, -dt / 0.12, dt / 0.16);
      S.loose += clamp((act && act.id !== 'ward' && !act.coast ? 1 : 0) - S.loose, -dt / 0.16, dt / 0.16);        // an attack of his own takes most of the slack out of it
      if (S.bind > 0.01) {
        const q = S.bind, tight = smoothstep(0.5, 0.8, q), P0 = ctx.player.position, hx = P0.x - e.position.x, hz = P0.z - e.position.z, hl = Math.hypot(hx, hz) || 1, shk = (f, ph) => Math.sin(S.t * f + ph) * tight;
        const free = 1 - 0.65 * smoothstep(0, 1, S.loose);
        // he heaves against it: a hard jerk backwards with the shoulders, then the streams win the ground back, slower
        S.heaveT = (S.heaveT + dt * tight / 0.74) % 1; const hv = S.heaveT < 0.2 ? smoothstep(0, 0.2, S.heaveT) : 1 - smoothstep(0.3, 1, S.heaveT), heave = hv * tight * free, sag = (1 - hv) * tight * free;
        add.ch.x -= 0.2 * q * free + 0.2 * heave - 0.1 * sag; add.sp.x -= 0.1 * q * free + 0.16 * heave - 0.08 * sag; add.hipR.x -= 0.05 * tight + 0.1 * heave; add.hip.y -= 0.05 * q + 0.05 * tight + 0.07 * sag; add.hd.x += 0.24 * q * free - 0.34 * heave;
        add.ch.y += 0.2 * heave * (S.heaveN & 1 ? 1 : -1); add.sp.z += 0.07 * heave * (S.heaveN & 1 ? 1 : -1); if (S.heaveT < S.heaveWas) S.heaveN++; S.heaveWas = S.heaveT;
        add.hip.x -= (hx / hl * c - hz / hl * s) * 0.07 * heave; add.hip.z -= (hx / hl * s + hz / hl * c) * 0.1 * heave;
        add.ch.y += 0.05 * shk(23, 0) * free; add.ch.z += 0.045 * shk(17, 1.3); add.hd.z += 0.05 * shk(29, 0.4);
        const c2 = Math.cos(e.yaw), s2 = Math.sin(e.yaw), pull = (0.1 * q + 0.1 * tight) * free, inn = (0.1 * q + 0.08 * tight) * free;
        // running in them he leans into the pull and drags his arms behind him
        if (act && act.id === 'dash_run') { const w = tight * smoothstep(0.08, 0.2, act.t); add.hipR.x += 0.06 * w; add.sp.x += 0.06 * w; add.hd.x -= 0.08 * w; add.armL.x += s2 * 0.3 * w; add.armL.z += c2 * 0.3 * w; add.armR.x += s2 * 0.1 * w; add.armR.z += c2 * 0.1 * w; add.ch.y += 0.09 * w * Math.sin(S.t * 26); }
        add.armL.x += (hx / hl) * pull + c2 * inn; add.armL.z += (hz / hl) * pull - s2 * inn; add.armL.y += -0.06 * q + 0.03 * shk(41, 0.7);
        add.armR.x += (hx / hl) * pull * 0.8 - c2 * inn * 0.6; add.armR.z += (hz / hl) * pull * 0.8 + s2 * inn * 0.6; add.armR.y += -0.05 * q + 0.03 * shk(37, 2.1);
      }
      for (let i = flinches.length - 1; i >= 0; i--) {
        const f = flinches[i], g = ring(f.t, f.dur, f.k, f) * f.k;
        f.t += dt;
        if (f.t >= f.dur) { flinches.splice(i, 1); continue; }
        if (f.long && f.long.shape === 'fold') {
          // dz > 0: from the front. The point pushes the middle of him away and the rest closes over it
          add.hip.x += f.dx * 0.12 * g; add.hip.z += f.dz * 0.15 * g; add.hip.y -= 0.15 * g;
          add.hipR.x += f.dz * 0.2 * g; add.sp.x += f.dz * 0.26 * g; add.ch.x += f.dz * 0.3 * g; add.ch.z += f.dx * 0.2 * g;
          add.ch.y += f.tw * 0.42 * g; add.sp.y += f.tw * 0.24 * g; add.sp.z -= f.tw * 0.1 * g; add.hipR.z -= f.tw * 0.07 * g;
          add.hd.x += f.dz * 0.1 * g; add.hd.y -= f.tw * 0.3 * g;
          add.armL.z -= f.dz * 0.16 * g; add.armR.z -= f.dz * 0.12 * g; add.armL.y -= 0.1 * g; add.armR.y -= 0.06 * g;
          continue;
        }
        if (f.long) {
          add.hip.x += f.dx * 0.08 * g; add.hip.z += f.dz * 0.1 * g; add.hip.y -= 0.05 * g;
          add.hipR.x -= f.dz * 0.08 * g; add.sp.x -= f.dz * 0.13 * g; add.ch.x -= f.dz * 0.16 * g; add.sp.z += f.dx * 0.16 * g; add.ch.z += f.dx * 0.18 * g;
          add.ch.y += f.tw * 0.34 * g; add.sp.y += f.tw * 0.2 * g; add.hipR.y += f.tw * 0.1 * g;
          add.hd.x += f.dz * 0.2 * g; add.hd.y -= f.tw * 0.25 * g;
          const L = f.tw > 0 ? add.armR : add.armL, wx = f.dx * c + f.dz * s, wz = -f.dx * s + f.dz * c;
          L.x += wx * 0.26 * g; L.z += wz * 0.26 * g; L.y += 0.12 * g;
          continue;
        }
        const arm = f.part === 'limb' && f.h > 0.95, leg = f.h < 0.95, head = f.part === 'head' && f.h > 1.9, tk = arm ? 1.25 : leg ? 0.5 : 1;
        add.ch.x -= f.dz * 0.3 * g * tk; add.ch.y += f.tw * 0.42 * g * tk; add.ch.z += f.dx * 0.3 * g * tk;
        add.sp.x -= f.dz * 0.17 * g; add.sp.y += f.tw * 0.2 * g; add.sp.z += f.dx * 0.17 * g;
        add.hip.x += f.dx * 0.06 * g; add.hip.z += f.dz * 0.06 * g; add.hip.y -= (leg ? 0.11 : 0.025) * Math.abs(g);
        const hk = head ? 0.75 : 0.22;
        add.hd.x -= f.dz * hk * g; add.hd.z += f.dx * hk * g; add.hd.y += (head ? f.tw * 0.6 : -f.tw * 0.35) * g;
        if (leg) { add.hipR.z += -f.side * 0.14 * g; add.hipR.x += 0.08 * g; }
        const push = arm ? 0.3 : 0.09, L = f.side < 0 ? add.armL : add.armR, O = f.side < 0 ? add.armR : add.armL;
        const wx = f.dx * c + f.dz * s, wz = -f.dx * s + f.dz * c;
        L.x += wx * push * g; L.z += wz * push * g; L.y += 0.05 * g; O.x += wx * 0.05 * g; O.z += wz * 0.05 * g;
      }
      if (S.jerk) {
        // the hips are already on their way, arms and shoulders are held where they were; then the streams give and all of it comes after at once
        const j = S.jerk, q = j.k * (smoothstep(0, 0.055, j.t) * (1 - smoothstep(j.hold, j.hold + 0.06, j.t)) - (act && act.id === 'dash_run' ? 0.12 : 0.25) * smoothstep(j.hold + 0.01, j.hold + 0.07, j.t) * (1 - smoothstep(j.hold + 0.06, j.hold + 0.2, j.t)));
        j.t += dt;
        add.ch.x -= 0.34 * q; add.sp.x -= 0.24 * q; add.hipR.x += 0.08 * q; add.hip.z -= 0.1 * q; add.hip.y -= 0.05 * Math.abs(q); add.hd.x += 0.2 * q; add.ch.y -= 0.16 * q;
        add.armL.x += (s * 0.22 + c * 0.12) * q; add.armL.z += (c * 0.22 - s * 0.12) * q; add.armR.x += (s * 0.24 - c * 0.12) * q; add.armR.z += (c * 0.24 + s * 0.12) * q;
        if (j.t > j.hold + 0.2) S.jerk = null;
      }
      if (S.rattle) {
        const r = S.rattle, n = ctx.time.tick - r.from;
        if (n >= r.n || n < 0) S.rattle = null;
        else { const k = r.k * (1 - n / r.n), h = (n >> 1) & 1 ? 1 : -1; add.hip.x += k * h; add.hip.y += k * 0.4 * ((n >> 2) & 1 ? 1 : -1); add.ch.z += k * 0.5 * h; add.armR.y -= k * 0.8 * h; add.armL.y += k * 0.8 * h; }
      }
      // turning he drags the blade round: its point comes after him by a tenth of a second
      if (!act) add.bladeR.y -= clamp(S.yawRate * 0.1, -0.3, 0.3);
      const pl = sk.state.plant;
      if (pl) {
        const out = S.act !== pl.act || S.act.t > pl.until;
        pl.k = clamp(pl.k + (out ? -dt / 0.14 : dt / 0.05), 0, 1);
        if (out && pl.k <= 0) sk.state.plant = null;
      }
      sk.state.swift = !!(act && act.swift);
      sk.apply(shown, add, feet, S.look === false ? null : look, dt);
      if (skin) skin.tick(dt);
    },
    /** A blow's reaction as it stands right now (tests): sum of live flinch strengths. */
    get flinching() { return flinches.reduce((m, f) => m + Math.abs(ring(f.t, f.dur, f.k, f) * f.k), 0); },
  };
  return api;
}
