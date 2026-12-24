// OWNER: duel/motion. Turns duel.act into the pose of the first-person arms (DUEL.md §6, §7) and
// moves the player's head. Notes: ./NOTES.md. Clip format: ./clip.js.
//
// Per tick (120 Hz, so the result does not depend on the frame rate):
//   clip on the action clock  →  hand-over to the live base pose  →  inertial offset left by the
//   previous action  →  blade lag (second order, added)  →  tick pose
// Per frame: tick poses interpolated by time.alpha, weight layers added, elbows solved, pose written.
import * as THREE from 'three';
import { DEV } from '../events.js';
import { MOVES, TINT } from '../moves.js';
import { V, Q, RAD, clamp, ramp, smooth, smoother, fadeOffset, fadeSpeed, logQ, expQ } from './math.js';
import { CH, FN, PoseV, bakeClip, sampleClip, fingersToArray, arrayToFingers } from './clip.js';
import { FINGERS, GRIPS, GRIP_OPEN, GUARD } from './poses.js';
import { solveElbow, DEFAULT_POLE } from './arm.js';
import { createBase } from './base.js';
import { createLayers } from './layers.js';
import { createCameraReaction } from './camera.js';
import { createLinks } from './links.js';
import { MEET_AT } from './clips/dash.js';
import { PALM, GRIP } from '../arms/index.js';

const files = import.meta.glob('./clips/*.js', { eager: true });

/** Coming home when a clip has nothing left to say (sight lowered, binding let go). */
const HOME = { t: 0.2, snap: 0.12, flow: 1, carry: 1 };
const RECOIL = 0.045;                                       // s: top of the lance's recoil (clips/lance.js)
/** A flourish that grows out of a running clip keeps its speed. */
const HOME_LINK = { t: 0.16, snap: 0.1, flow: 1, carry: 1 };
const FAR = { move: 0.12, turn: 1.3 };                     // m, rad: what a transition of the length written in the clip may cover
const FLEX = { k: (Math.PI * 2 * 8.5) ** 2, z: 0.34, gain: 0.075, max: 0.12 };   // blade lag: 8.5 Hz, at most 7 degrees

/** Distance from the grip to the middle of the blade's outer third (what combat's sweep and the trails follow). */
export const outerThird = (B) => B.gripToTip - (B.gripToTip + B.guardZ) / 6;

export function createMotion(ctx, duel) {
  const { arms, act } = duel;

  // ------------------------------------------------------------------ clips
  const grip = fingersToArray(arms.POSES.grip), open = fingersToArray(GRIP_OPEN);
  const isThumb = (c) => c >= 16 && c < 21;
  function gripBy(w) {
    const o = new Float64Array(FN);
    for (let c = 0; c < FN; c++) { const k = c < 16 ? w[c >> 2] : isThumb(c) ? w[4] : (w[2] + w[3]) / 2; o[c] = grip[c] + (open[c] - grip[c]) * k; }
    return o;
  }
  function resolve(f, side) {
    if (f === undefined) return side === 'R' ? grip : resolve('ready', side);
    if (Array.isArray(f)) {
      if (typeof f[0] === 'number') return gripBy(f);                  // how far each finger leaves the grip
      const a = resolve(f[0], side), b = resolve(f[1], side); return a.map((v, i) => v + (b[i] - v) * f[2]);
    }
    if (typeof f === 'object') return fingersToArray(f);
    if (side === 'R' && GRIPS[f]) return gripBy(GRIPS[f]);
    const p = FINGERS[f] || arms.POSES[f];
    if (!p) throw new Error(`duel/motion: unknown finger pose "${f}"`);
    return fingersToArray(p);
  }
  const lib = { resolve, guard: GUARD, poles: DEFAULT_POLE, BLADE: arms.BLADE, AIM: arms.AIM, outer: outerThird(arms.BLADE) };
  const clips = new Map();
  for (const path in files) {
    const d = files[path].default, list = typeof d === 'function' ? d(lib) : d;
    for (const c of list || []) {
      if (clips.has(c.name)) throw new Error(`duel/motion: two clips named ${c.name}`);
      clips.set(c.name, bakeClip(c, lib));
    }
  }

  const base = createBase(ctx, duel, lib);
  const layers = createLayers(ctx, duel);
  const camera = createCameraReaction(ctx, duel);
  const links = createLinks(ctx, duel, clips);

  // ------------------------------------------------------------------ state
  const pose = {
    R: { p: V(), q: Q(), fingers: arms.copyPose(arms.POSES.grip), flip: 0, elbow: V() },
    L: { p: V(), q: Q(), fingers: arms.copyPose(arms.POSES.grip), elbow: V() },
    sword: { free: 0, p: V(), q: Q() },
    scope01: 0, strain01: 0, runes: { lit: 0, color: new THREE.Color(...TINT.steel), power: 1 }, vmFov: 56,
  };
  const tickA = new PoseV(), tickB = new PoseV(), cur = new PoseV(), view = new PoseV(), smp = new PoseV(), aux = new PoseV();
  const OFF = CH.N + 9;                       // offset channels: scalars, then rotation vectors of qR, qL, qS
  const off = { x0: new Float64Array(OFF), v0: new Float64Array(OFF), t: 9, T: 0, snap: 0 };
  const st = {
    serial: -1, clip: null, t: 0, lead: 0, tail: false, link: false, cut: -1, dashTime: 0.16, idleT: 0, prevAct: 'idle', dtA: 1 / 120, init: false,
    lit: 0, power: 1, scope: 0, bound: null, flash: 0, fallT: -1,
  };
  const flex = { x: V(), v: V(), w: V(), q: Q(), fresh: true };
  const HS = { q: Q(), p: V(), ok: false };   // the hand frame inside the sword frame, read off the arms once
  const wrist = { R: { flex: 0, dev: 0, fresh: true }, L: { flex: 0, dev: 0, fresh: true } };
  const _v = V(), _w = V(), _u = V(), _q = Q(), _q2 = Q(), _qh = Q(), _c = new THREE.Color();
  const api = {};

  function readGrip() {
    const S = arms.rapier.group, H = arms.hands.right.mesh;
    HS.q.copy(S.quaternion).invert();
    HS.p.subVectors(H.position, S.position).applyQuaternion(HS.q);
    HS.q.multiply(H.quaternion);
    HS.ok = true;
  }

  // ------------------------------------------------------------------ inertial transition
  /** Everything the new clip does not explain yet becomes an offset that fades. */
  function absorb(clip, t0, how) {
    const d = Math.max(st.dtA, 1e-5);
    evaluate(clip, t0, aux);
    if (how.flow > 0) evaluate(clip, t0 + d, smp);
    const flow = how.flow, carry = how.carry;
    for (let c = 0; c < CH.N; c++) {
      const now = tickB.x[c], old = tickA.x[c];
      off.x0[c] = now - aux.x[c];
      off.v0[c] = carry * (now - old) / d - (flow ? flow * (smp.x[c] - aux.x[c]) / d : 0);
    }
    rotOffset(tickB.qR, tickA.qR, aux.qR, smp.qR, CH.N, d, flow, carry);
    rotOffset(tickB.qL, tickA.qL, aux.qL, smp.qL, CH.N + 3, d, flow, carry);
    rotOffset(tickB.qS, tickA.qS, aux.qS, smp.qS, CH.N + 6, d, flow, carry);
    // a pose far from the new clip (dash out of a cut, a blow taken mid-lance) needs longer to be absorbed:
    // no transition may be faster than the fastest move the hands make on purpose
    const size = Math.max(1, Math.hypot(off.x0[CH.Rp], off.x0[CH.Rp + 1], off.x0[CH.Rp + 2]) / FAR.move, Math.hypot(off.x0[CH.Lp], off.x0[CH.Lp + 1], off.x0[CH.Lp + 2]) / FAR.move,
      Math.hypot(off.x0[CH.N], off.x0[CH.N + 1], off.x0[CH.N + 2]) / FAR.turn, Math.hypot(off.x0[CH.N + 3], off.x0[CH.N + 4], off.x0[CH.N + 5]) / FAR.turn);
    off.t = 0; off.T = how.t * Math.min(1.8, Math.sqrt(size)); off.snap = how.snap / size;
  }
  function rotOffset(now, old, want, next, at, d, flow, carry) {
    logQ(_q.copy(now).multiply(_q2.copy(want).invert()), _v);            // view-space turn from the clip to what is on screen
    logQ(_q.copy(now).multiply(_q2.copy(old).invert()), _w).multiplyScalar(carry / d);
    if (flow) _w.addScaledVector(logQ(_q.copy(next).multiply(_q2.copy(want).invert()), _u), -flow / d);
    for (let k = 0; k < 3; k++) { off.x0[at + k] = _v.getComponent(k); off.v0[at + k] = _w.getComponent(k); }
  }
  function addOffset(o) {
    const { T } = off;
    if (off.t >= T) return;
    const a = fadeOffset(off.t / T, off.snap), b = fadeSpeed(off.t, Math.min(T, 0.055));
    for (let c = 0; c < CH.N; c++) o.x[c] += off.x0[c] * a + off.v0[c] * b;
    for (const [q, at] of [[o.qR, CH.N], [o.qL, CH.N + 3], [o.qS, CH.N + 6]]) {
      _v.set(off.x0[at] * a + off.v0[at] * b, off.x0[at + 1] * a + off.v0[at + 1] * b, off.x0[at + 2] * a + off.v0[at + 2] * b);
      q.premultiply(expQ(_v, _q));
    }
  }

  /** Clip at t, handed over to the base pose. */
  function evaluate(clip, t, o) {
    if (!clip) return o.copy(base.pose);
    sampleClip(clip, t, o);
    if (clip.mod) clip.mod(o, t, api.env);
    const w = clip.out[0] === Infinity ? 0 : smoother((t - clip.out[0]) / (clip.out[1] - clip.out[0]));
    return w > 0 ? o.mix(base.pose, w) : o;
  }

  function play(clip, t0, { link = false, how = null, from = 0 } = {}) {
    st.clip = clip; st.t = t0; st.link = link; st.tail = false;
    if (st.init) absorb(clip, from, how || (clip ? clip.in : HOME));
  }

  // ------------------------------------------------------------------ what plays now
  /** Clip time at action time t. A clip with `meet` reaches its contact key exactly when the act touches (st.cut). */
  function clipTime(t) {
    const m = st.clip && st.clip.meet, cut = st.cut;
    if (!m || cut <= 0) return t;
    if (t >= cut) return m.at + t - cut;
    const wait = cut - (m.at - m.hold);
    if (cut < m.at) return m.at - (cut - t) * Math.min(1.6, m.at / cut);
    if (t >= wait) return m.at - (cut - t);
    const u = t / wait, n = Math.max(1, (wait / m.hold - 0.25) / 0.75);      // sets off at full speed, then creeps
    return m.hold * (0.25 * u + 0.75 * (1 - (1 - u) ** n));
  }
  function choose(dtA) {
    const alive = ctx.player.alive && duel.state !== 'lost';
    if (!alive) {
      if (st.fallT < 0) { st.fallT = 0; startFall(); play(clips.get('fall') || null, 0); }
      st.serial = act.serial; st.fallT += dtA; st.t = st.fallT;
      return;
    }
    st.fallT = -1;
    if (act.serial !== st.serial) {
      const from = st.prevAct;
      st.serial = act.serial;
      if (act.id === 'idle') {
        const link = st.link ? null : links.after(from);
        if (st.link) { st.t += dtA; off.t += dtA; }
        else if (link) play(clips.get(link), 0, { link: true });
        else if (st.clip && ((st.t < st.clip.end && st.clip.dur !== Infinity) || (from === 'tether' && st.clip.own))) { st.tail = true; st.t += dtA; off.t += dtA; }     // let the follow-through finish
        else play(null, 0);
      } else {
        const clip = clipFor(act);
        st.lead = Math.max(0, dtA - act.t);                    // an action that began in this very tick is already one tick old on screen
        const age = act.t + st.lead;
        st.clip = clip;
        play(clip, clipTime(age), { from: clipTime(0) });
        off.t = age;                                          // the offset is as old as the action
        return;
      }
    } else {
      st.t = act.id === 'idle' || act.id === 'lance_aim' || st.link || (st.clip && st.clip.own) ? st.t + dtA : clipTime(act.t + st.lead); off.t += dtA;
      // the blow is long over and no key is down: the flourish grows out of the way back instead of waiting for the end
      if (act.id !== 'idle' && !st.link && st.clip && st.t >= st.clip.linkAt) {
        const link = links.after(act.id);
        if (link) play(clips.get(link), 0, { link: true, how: HOME_LINK });
      }
    }
    st.prevAct = act.id;
    if (act.id === 'idle' && st.clip && st.t >= st.clip.end && st.clip.dur !== Infinity) {
      // after its hand-over a clip IS the base pose: dropping it changes nothing on screen
      st.clip = null; st.link = false; st.tail = false;
    }
    if (act.id === 'idle' || act.id === 'tether') {
      // the binding: bite and wind, haul, let go (combat holds the act for as long as the strands do)
      const n = st.clip ? st.clip.name : '', holds = n === 'tether_hold' || n === 'tether_taut';
      if (st.bound && (!n || n === 'tether' || holds)) { const w = st.bound === 'latch' ? 'tether_hold' : 'tether_taut'; if (n !== w) play(clips.get(w), 0); }
      else if (!st.bound && holds) play(clips.get('tether_slack'), 0);
    }
  }
  function clipFor(a) {
    let n = a.id;
    st.cut = -1;
    if (n === 'flourish') n = a.name && clips.has(a.name) ? a.name : links.names[0];
    if (n === 'dash' && a.dir) {
      const P = ctx.player, f = -(a.dir.x * Math.sin(P.yaw) + a.dir.z * Math.cos(P.yaw)), r = a.dir.x * Math.cos(P.yaw) - a.dir.z * Math.sin(P.yaw);
      api.env.dash.set(r, 0, f);
      if (f < -0.4) n = 'dash_back';
      const D = MOVES.dash, go = Math.atan2(r, f);
      if (a.variant === 'charge') { n = 'dash_charge'; st.cut = st.dashTime; api.env.meetYaw = -clamp(go, -0.3, 0.3); api.env.meetOut = false; }
      else if (a.variant === 'pass') {
        // where he stands in view at the cut; from there he slides toward his side of the path, blade and all
        const by = go + a.side * Math.atan2(D.clear, D.cutAhead);
        if (Math.abs(by) < 80 * RAD) {
          n = a.side > 0 ? 'dash_pass_r' : 'dash_pass_l'; st.cut = a.cutT;
          const more = clamp(a.side * by - MEET_AT * RAD, -0.7, 0.4);
          api.env.meetYaw = -a.side * more; api.env.meetOut = more > 0;
        }
      }
    }
    return clips.get(n) || null;
  }

  // ------------------------------------------------------------------ blade lag
  /** The steel answers its own acceleration: it hangs back when the wrist whips, runs on when it stops. */
  function bend(o, dtA) {
    const d = Math.max(dtA, 1e-5);
    if (flex.fresh) { flex.q.copy(o.qR); flex.w.set(0, 0, 0); flex.x.set(0, 0, 0); flex.v.set(0, 0, 0); flex.fresh = false; return; }
    logQ(_q.copy(o.qR).multiply(_q2.copy(flex.q).invert()), _w).divideScalar(d);
    flex.q.copy(o.qR);
    _u.subVectors(_w, flex.w); flex.w.copy(_w);                   // change of angular velocity in this tick
    flex.v.addScaledVector(_u, -FLEX.gain);
    const n = 3, h = dtA / n, c = 2 * FLEX.z * Math.sqrt(FLEX.k);
    for (let i = 0; i < n; i++) { flex.v.addScaledVector(flex.x, -FLEX.k * h).multiplyScalar(1 / (1 + c * h)); flex.x.addScaledVector(flex.v, h); }
    const l = flex.x.length();
    if (l > FLEX.max) { flex.x.multiplyScalar(FLEX.max / l); }
    _v.copy(flex.x).multiplyScalar(1 - 0.85 * act.aim01);
    o.qR.premultiply(expQ(_v, _q));
  }

  // ------------------------------------------------------------------ the sword leaves a dead hand
  const drop = { p: V(), v: V(), q: Q(), w: V() };
  function startFall() {
    const C = ctx.render.camera;
    drop.p.copy(pose.R.p); drop.q.copy(pose.R.q);
    drop.v.set(0.25, 0.35, -0.5); drop.w.set(-3.4, 1.1, 2.2);
    C.updateMatrixWorld();
  }
  function fallStep(dtA) {
    // free fall in the world, seen from a head that is going down too
    _v.set(0, -9.8, 0).applyQuaternion(_q.copy(ctx.render.camera.quaternion).invert());
    drop.v.addScaledVector(_v, dtA); drop.p.addScaledVector(drop.v, dtA);
    drop.q.premultiply(expQ(_v.copy(drop.w).multiplyScalar(dtA), _q)).normalize();
  }

  // ------------------------------------------------------------------ events the hands feel
  const on = (t, fn) => ctx.events.on(t, (p) => { if (duel.active) fn(p); });
  on(DEV.DASH, (p) => { st.dashTime = (MOVES.dash.time * p.from.distanceTo(p.to)) / MOVES.dash.distance; });
  on(DEV.HIT, (p) => { if (!p.ranged) layers.ring(p.id === 'thrust' ? 1 : p.id === 'dash' ? 0.6 : 0.75, p.id === 'thrust' ? 1 : 0); });
  on(DEV.WALL, (p) => { if (p.id === 'slash1' || p.id === 'slash2' || p.id === 'thrust') layers.ring(0.9, p.id === 'thrust' ? 1 : 0); });
  on(DEV.PARRY, (p) => { layers.ring(p.perfect ? 1.6 : 1.2, 1); st.flash = p.perfect ? 3 : 1.5; });
  on(DEV.TETHER, (p) => {
    if (p.phase === 'latch' || p.phase === 'taut' || p.phase === 'strain') st.bound = p.phase;
    else if (p.phase === 'release' || p.phase === 'break') st.bound = null;
    if (p.phase === 'latch') layers.ring(0.8, 0);
  });
  on(DEV.LANCE, (p) => { if (p.phase === 'pip') st.flash = Math.max(st.flash, 0.5); if (p.phase === 'full') st.flash = 1.6; });
  on(DEV.RELEASE, (p) => { st.flash = Math.max(st.flash, p.id === 'thrust' ? 1 : p.id === 'lance_fire' ? 1.5 + 1.5 * (p.charge || 0) : 0.6); });

  // ------------------------------------------------------------------ api
  Object.assign(api, {
    pose, clips, camera, layers, base,
    /** Names the flourish key steps through (combat reads it). */
    FLOURISHES: links.names,
    /** Seconds each flourish and the salute hold their act (combat reads them): the length of the clip. */
    FLOURISH_TIME: Object.fromEntries([...clips.values()].filter((c) => c.flourish).map((c) => [c.name, c.dur])),
    SALUTE_TIME: clips.get('salute').dur,
    /** What clip.mod(pose, t, env) may read. */
    env: { ctx, duel, dash: V(), meetYaw: 0, meetOut: false, foeDir: V(0, 0, -1) },
    /** Tick pose without the per-frame layers (continuity tests). */
    tickPose: tickB, CH,

    boot() { sync(cur, 0, 0); arms.apply(pose); readGrip(); },
    reset() {
      Object.assign(st, { serial: act.serial, clip: null, t: 0, lead: 0, tail: false, link: false, prevAct: 'idle', init: false, lit: 0, power: 1, scope: 0, bound: null, flash: 0, fallT: -1 });
      off.t = 9; flex.fresh = true; wrist.R.fresh = wrist.L.fresh = true;
      base.reset(); layers.reset(); camera.reset(); links.reset();
      tickA.copy(base.pose); tickB.copy(base.pose); cur.copy(base.pose);
      pose.runes.color.setRGB(...TINT.steel);
    },

    update(dtA, dt) {
      if (act.id === 'lance_aim') dtA = dt;                  // the eye and the held breath run in real time: slow motion gives the shot time, not a slow hand
      // the shot throws the arm before the world stands still: the freeze catches it at the top of the recoil
      if (act.id === 'lance_fire' && st.serial === act.serial && st.t < RECOIL) { st.lead += dt - dtA; dtA = dt; }
      st.dtA = st.init ? st.dtA : dtA;
      base.tick(dtA);
      choose(dtA);
      const s = smp;
      evaluate(st.clip, st.t, s);
      addOffset(s);
      if (st.fallT >= 0) { fallStep(dtA); for (let k = 0; k < 3; k++) s.x[CH.Sp + k] = drop.p.getComponent(k); s.qS.copy(drop.q); }
      tickA.copy(tickB); tickB.copy(s);
      if (!st.init) tickA.copy(s);
      st.init = true; st.dtA = dtA;
      cur0.copy(cur); cur.copy(s);
      bend(cur, dtA);
      // ---- light on the steel, sight, zoom (the player reads fovScale in this frame's preRender)
      const id = act.id, def = act.def, tint = def.tint || TINT.steel;
      const want = id === 'lance_aim' ? 0.1 + 0.9 * act.charge : id === 'idle' ? (st.bound ? 1 : 0) : 1;
      st.lit += (want - st.lit) * (1 - Math.exp(-(want > st.lit ? 26 : 7) * dt));
      st.flash *= Math.exp(-9 * dt);
      pose.runes.lit = st.lit; pose.runes.power = 1 + st.flash;
      if (id !== 'idle' || st.bound) pose.runes.color.lerp(_c.setRGB(...(st.bound && id === 'idle' ? TINT.tetherR : tint)), 1 - Math.exp(-24 * dt));
      else pose.runes.color.lerp(_c.setRGB(...TINT.steel), 1 - Math.exp(-3 * dt));
      st.scope0 = st.scope; st.scope = act.aim01;
      ctx.player.fovScale = 1 + (MOVES.lance_aim.fovScale - 1) * smooth(st.scope);
    },

    frame(dt) {
      const a = ctx.time.alpha ?? 1;
      if (a >= 1) view.copy(cur); else view.copy(cur0).mix(cur, a);
      const aim = smooth(lerp1(st.scope0 || 0, st.scope, a));
      const busy = st.clip ? 1 - ramp(st.clip.out[0], st.clip.out[1], st.t) : 0;
      if (st.fallT < 0) layers.apply(view, dt, { busy, calm: aim, stop: ctx.time.stop < 0.5 });
      sync(view, aim, dt);
    },
    stop() { ctx.player.fovScale = 1; camera.reset(); },
    dispose() { camera.dispose(); },
  });
  Object.defineProperties(api, {
    /** 0..1 load on the arms (tether); the camera leans on it. */
    strain: { get: () => pose.strain01 },
    /** { name, t, link, tail } of the clip on screen, null for the bare base pose. */
    playing: { get: () => (st.clip ? { name: st.clip.name, t: st.t, link: st.link, tail: st.tail } : null) },
  });
  const cur0 = new PoseV();
  const lerp1 = (p, q, w) => p + (q - p) * w;

  /** Pose vector → the pose object the arms read. */
  function sync(o, aim, dt) {
    const x = o.x;
    pose.R.p.set(x[CH.Rp], x[CH.Rp + 1], x[CH.Rp + 2]); pose.R.q.copy(o.qR);
    pose.L.p.set(x[CH.Lp], x[CH.Lp + 1], x[CH.Lp + 2]); pose.L.q.copy(o.qL);
    arrayToFingers(x, CH.Rf, pose.R.fingers); arrayToFingers(x, CH.Lf, pose.L.fingers);
    pose.R.flip = clamp(x[CH.flip], 0, 1);
    pose.sword.free = clamp(x[CH.free], 0, 1);
    pose.sword.p.set(x[CH.Sp], x[CH.Sp + 1], x[CH.Sp + 2]); pose.sword.q.copy(o.qS);
    pose.strain01 = clamp(x[CH.strain], 0, 1);
    pose.scope01 = aim;
    pose.vmFov = 56 - 4 * aim;
    // ---- elbows
    if (HS.ok) {
      _w.copy(HS.p); _qh.copy(HS.q);
      if (pose.R.flip) {                                       // the hand turns end for end on the handle (arms/index.js apply)
        _q.setFromAxisAngle(_v.set(1, 0, 0), Math.PI * pose.R.flip); _qh.premultiply(_q);
        _w.z -= GRIP.flipAt; _w.applyQuaternion(_q); _w.z += GRIP.flipAt;
      }
      _w.applyQuaternion(pose.R.q).add(pose.R.p); _qh.premultiply(pose.R.q);
      api.wristR = solveElbow('R', _w, _qh, _u.set(x[CH.Re], x[CH.Re + 1], x[CH.Re + 2]), pose.R.elbow, wrist.R, dt);
    }
    _w.copy(PALM).applyQuaternion(pose.L.q).negate().add(pose.L.p);
    api.wristL = solveElbow('L', _w, pose.L.q, _u.set(x[CH.Le], x[CH.Le + 1], x[CH.Le + 2]), pose.L.elbow, wrist.L, dt);
  }
  return api;
}
