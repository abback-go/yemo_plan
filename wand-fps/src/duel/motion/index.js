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
import { V, Q, RAD, clamp, ramp, smooth, smoother, fadeOffset, fadeSpeed, logQ, expQ, spring } from './math.js';
import { CH, FN, PoseV, bakeClip, sampleClip, fingersToArray, arrayToFingers } from './clip.js';
import { FINGERS, GRIPS, GRIP_OPEN, GUARD } from './poses.js';
import { solveElbow, splitTurn, applyTurn, BLADE, DEFAULT_POLE } from './arm.js';
import { createBase } from './base.js';
import { createHold } from './hold.js';
import { createLayers } from './layers.js';
import { createMeet } from './meet.js';
import { REST, createCameraReaction } from './camera.js';
import { createLinks, BEAT } from './links.js';
import { createBlows } from './blows.js';
import { createFlourishLight } from './flourish-light.js';
import { MEET_AT } from './clips/dash.js';
import { GIVE } from './clips/parry.js';
import { FULL } from './clips/lance.js';
import { PALM, GRIP } from '../arms/index.js';

const files = import.meta.glob('./clips/*.js', { eager: true });

/** Coming home when a clip has nothing left to say (sight lowered, binding let go). */
const HOME = { t: 0.2, snap: 0.12, flow: 1, carry: 1 };
/** From one recoil into its twin. */
const SAME = { t: 0.1, snap: 0.1, flow: 1, carry: 1 };
const RECOIL = 0.045;                                       // s: top of the lance's recoil (clips/lance.js)
/**
 * A perfect parry runs on the hand's own clock: the give of the clip (GIVE) fills the hit-stop, the throw goes off at full
 * speed in the first picture after it, and only then does the hand fall in with the slow world again.
 */
const THROW = { stop: GIVE / 0.083, free: 0.07, blend: 0.06, stone: 0.06 };
/** A flourish that grows out of a running clip keeps its speed. */
const QUICK = 0.053;                                     // s: a stone nearer than this leaves no time for a wind-up
const HOME_LINK = { t: 0.16, snap: 0.1, flow: 1, carry: 1 };
const FAR = { move: 0.12, turn: 1.3 };                     // m, rad: what a transition of the length written in the clip may cover
const WHIP = 32 * RAD * 120, EVEN = 0.35, STEP_MAX = 38 * RAD;      // rad/s; 0 = constant speed .. 1 = from rest to rest; rad in one tick
/** Which way both fists are thrown by a blow from each side (blows.js), metres at 26 points of damage. */
const JOLT = { a: [0.07, -0.05], b: [-0.075, -0.02], c: [0.012, -0.085], d: [0.07, 0.02] };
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
  const lib = { resolve, guard: GUARD, poles: DEFAULT_POLE, BLADE: arms.BLADE, AIM: arms.AIM, outer: outerThird(arms.BLADE), hold: createHold(arms.grip.handInSword) };
  const clips = new Map();
  for (const path in files) {
    const d = files[path].default, list = typeof d === 'function' ? d(lib) : d;
    for (const c of list || []) {
      if (clips.has(c.name)) throw new Error(`duel/motion: two clips named ${c.name}`);
      const b = bakeClip(c, lib), m = MOVES[c.act || c.name];
      // s: from here the blow can touch a body before the crosshair (half way from the start of the sweep to its middle)
      b.lands = m && m.sweep ? (m.sweep[0][0] + m.sweep[1][0]) / 2 : m && m.stab ? m.active[0] : 0;
      clips.set(c.name, b);
    }
  }

  const base = createBase(ctx, duel, lib);
  const blows = createBlows(ctx, duel);
  const layers = createLayers(ctx, duel), meet = createMeet(ctx, duel, blows);
  const camera = createCameraReaction(ctx, duel);
  const links = createLinks(ctx, duel, clips, blows);
  const light = createFlourishLight(ctx, duel);

  // ------------------------------------------------------------------ state
  const pose = {
    R: { p: V(), q: Q(), fingers: arms.copyPose(arms.POSES.grip), flip: 0, elbow: V() },
    L: { p: V(), q: Q(), fingers: arms.copyPose(arms.POSES.grip), elbow: V() },
    sword: { free: 0, p: V(), q: Q() },
    scope01: 0, strain01: 0, runes: { lit: 0, color: new THREE.Color(...TINT.steel), power: 1 }, vmFov: 56,
  };
  const tickA = new PoseV(), tickB = new PoseV(), cur = new PoseV(), view = new PoseV(), smp = new PoseV(), aux = new PoseV();
  const OFF = CH.N + 10;                      // offset channels: scalars, then the swing of the right forearm, the turn of qL and of the sword as it is seen (rotation vectors), the twist of the right fist about its forearm
  const off = { x0: new Float64Array(OFF), v0: new Float64Array(OFF), t: 9, T: 0, Ts: 0, snap: 0, loose: false, axis: V(0, 0, 1) };
  const seenA = steel(), seenB = steel(), seenC = steel(), seenN = steel();
  const st = {
    serial: -1, clip: null, t: 0, lead: 0, tail: false, link: false, cut: -1, dashTime: 0.16, idleT: 0, prevAct: 'idle', dtA: 1 / 120, init: false,
    lit: 0, power: 1, scope: 0, scope0: 0, sight: false, bound: null, flash: 0, fallT: -1, loose: false, beat: 0, side: 'a', volley: false, braked: false, missed: false, empty: false, stood: 0, stand: 0, late: false, held: null,
  };
  const aside = { x: 0, v: 0 };
  const flex = { x: V(), v: V(), w: V(), q: Q(), fresh: true };
  const HS = { q: Q(), p: V(), fore: V(0.79, -0.21, 0.57).normalize(), ok: false };   // the hand frame inside the sword frame, read off the arms once
  const forearm = { R: { f: V(), fresh: true }, L: { f: V(), fresh: true } };
  const _v = V(), _w = V(), _u = V(), _q = Q(), _q2 = Q(), _qh = Q(), _qs = Q(), _c = new THREE.Color();
  const api = {};

  function readGrip() {
    const S = arms.rapier.group, H = arms.hands.right.mesh;
    HS.q.copy(S.quaternion).invert();
    HS.p.subVectors(H.position, S.position).applyQuaternion(HS.q);
    HS.q.multiply(H.quaternion); HS.fore.set(0, 0, 1).applyQuaternion(HS.q);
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
    // the fist: forearm by the shortest way, and the hand turned over about it (arm.js); a move that has to put its point
    // somewhere at once (in.point) sends the steel by the shortest way instead
    off.axis.copy(HS.fore).lerp(BLADE, how.point || 0).normalize();
    off.x0[CH.N + 9] = splitTurn(tickB.qR, aux.qR, HS.fore, _v, off.axis);
    logQ(_q.copy(tickB.qR).multiply(_q2.copy(tickA.qR).invert()), _w).multiplyScalar(carry / d);
    if (flow) _w.addScaledVector(logQ(_q.copy(smp.qR).multiply(_q2.copy(aux.qR).invert()), _u), -flow / d);
    _u.copy(off.axis).applyQuaternion(tickB.qR); off.v0[CH.N + 9] = _w.dot(_u); _w.addScaledVector(_u, -off.v0[CH.N + 9]);
    for (let k = 0; k < 3; k++) { off.x0[CH.N + k] = _v.getComponent(k); off.v0[CH.N + k] = _w.getComponent(k); }
    rotOffset(tickB.qL, tickA.qL, aux.qL, smp.qL, CH.N + 3, d, flow, carry);
    // the sword as it is seen, not as it lies in the hand: out of a reversed grip the steel takes its own shortest way
    // to the new move and the fist closes on it there; two turns added up would whip the point round the room
    steelOf(tickB, seenB); steelOf(tickA, seenA); steelOf(aux, seenC); if (flow) steelOf(smp, seenN);
    off.loose = !(held(tickB) && held(aux));
    for (let k = 0; k < 3; k++) {
      const c = CH.Sp + k, now = seenB.p.getComponent(k), want = seenC.p.getComponent(k);
      off.x0[c] = now - want;
      off.v0[c] = carry * (now - seenA.p.getComponent(k)) / d - (flow ? flow * (seenN.p.getComponent(k) - want) / d : 0);
    }
    rotOffset(seenB.q, seenA.q, seenC.q, seenN.q, CH.N + 6, d, flow, carry);
    // a pose far from the new clip (dash out of a cut, a blow taken mid-lance) needs longer to be absorbed:
    // no transition may be faster than the fastest move the hands make on purpose
    const size = Math.max(1, Math.hypot(off.x0[CH.Rp], off.x0[CH.Rp + 1], off.x0[CH.Rp + 2]) / FAR.move, Math.hypot(off.x0[CH.Lp], off.x0[CH.Lp + 1], off.x0[CH.Lp + 2]) / FAR.move,
      Math.hypot(off.x0[CH.N], off.x0[CH.N + 1], off.x0[CH.N + 2], off.x0[CH.N + 9]) / FAR.turn, Math.hypot(off.x0[CH.N + 3], off.x0[CH.N + 4], off.x0[CH.N + 5]) / FAR.turn,
      Math.hypot(off.x0[CH.N + 6], off.x0[CH.N + 7], off.x0[CH.N + 8]) / FAR.turn);
    off.t = 0; off.T = how.t * Math.min(1.8, Math.sqrt(size)); off.snap = how.snap / size;
    // a loose sword is on its line when the blow lands, even if the hand is still arriving; and it swings there at an
    // even pace, never faster than WHIP
    off.Ts = off.T;
    if (off.loose) off.Ts = Math.max(clip && clip.lands ? Math.min(off.T, clip.lands) : off.T, (Math.hypot(off.x0[CH.N + 6], off.x0[CH.N + 7], off.x0[CH.N + 8]) * (1 + EVEN)) / WHIP);
  }
  function steel() { return { p: V(), q: Q() }; }
  const held = (o) => o.x[CH.Sp] ** 2 + o.x[CH.Sp + 1] ** 2 + o.x[CH.Sp + 2] ** 2 < 1e-10 && 1 - Math.abs(o.qS.w) < 1e-9;
  /** The sword in the view: the fist, and the play of the hilt in it. */
  function steelOf(o, r) {
    r.p.set(o.x[CH.Sp], o.x[CH.Sp + 1], o.x[CH.Sp + 2]).applyQuaternion(o.qR); r.p.x += o.x[CH.Rp]; r.p.y += o.x[CH.Rp + 1]; r.p.z += o.x[CH.Rp + 2];
    r.q.copy(o.qR).multiply(o.qS);
    return r;
  }
  function rotOffset(now, old, want, next, at, d, flow, carry) {
    logQ(_q.copy(now).multiply(_q2.copy(want).invert()), _v);            // view-space turn from the clip to what is on screen
    logQ(_q.copy(now).multiply(_q2.copy(old).invert()), _w).multiplyScalar(carry / d);
    if (flow) _w.addScaledVector(logQ(_q.copy(next).multiply(_q2.copy(want).invert()), _u), -flow / d);
    for (let k = 0; k < 3; k++) { off.x0[at + k] = _v.getComponent(k); off.v0[at + k] = _w.getComponent(k); }
  }
  function addOffset(o) {
    const { T } = off;
    if (off.t >= Math.max(T, off.Ts)) return;
    const a = off.t >= T ? 0 : fadeOffset(off.t / T, off.snap), b = fadeSpeed(off.t, Math.min(T, 0.055));
    const loose = off.loose || !held(o), S = seenC, us = off.t / off.Ts;
    const as = !off.loose ? a : us >= 1 ? 0 : 1 - us + (EVEN / (2 * Math.PI)) * Math.sin(2 * Math.PI * us), bs = !off.loose ? b : fadeSpeed(off.t, Math.min(off.Ts, 0.055));
    if (loose) steelOf(o, S);                                // where the clip has it, before the hand is moved
    for (let c = 0; c < CH.N; c++) if (c < CH.Sp || c > CH.Sp + 2) o.x[c] += off.x0[c] * a + off.v0[c] * b;
    _v.set(off.x0[CH.N] * a + off.v0[CH.N] * b, off.x0[CH.N + 1] * a + off.v0[CH.N + 1] * b, off.x0[CH.N + 2] * a + off.v0[CH.N + 2] * b);
    applyTurn(o.qR, _v, off.x0[CH.N + 9] * a + off.v0[CH.N + 9] * b, off.axis);
    turnBy(o.qL, CH.N + 3, a, b);
    if (!loose) return;
    turnBy(S.q, CH.N + 6, as, bs);
    for (let k = 0; k < 3; k++) S.p.setComponent(k, S.p.getComponent(k) + off.x0[CH.Sp + k] * as + off.v0[CH.Sp + k] * bs - o.x[CH.Rp + k]);
    _q.copy(o.qR).invert(); S.p.applyQuaternion(_q);
    for (let k = 0; k < 3; k++) o.x[CH.Sp + k] = S.p.getComponent(k);
    o.qS.copy(_q).multiply(S.q);
  }
  /**
   * The way back and the cut itself can add up (out of a reversed grip, or from the far end of the salute's flick into
   * the opposite wind-up): what is more than a hand can turn in one tick waits for the next.
   */
  function leash(o) {
    if (off.t > 0.2 || !st.init) return;
    if (!off.loose) { hold(o.qR, tickB.qR); return; }        // a held sword turns with the fist
    steelOf(o, seenC); steelOf(tickB, seenB);
    const fist = hold(o.qR, tickB.qR), blade = hold(seenC.q, seenB.q);
    if (!fist && !blade) return;
    _q.copy(o.qR).invert();
    for (let k = 0; k < 3; k++) seenC.p.setComponent(k, seenC.p.getComponent(k) - o.x[CH.Rp + k]);
    seenC.p.applyQuaternion(_q); for (let k = 0; k < 3; k++) o.x[CH.Sp + k] = seenC.p.getComponent(k);
    o.qS.copy(_q).multiply(seenC.q);
  }
  function hold(q, was) {
    const l = logQ(_q.copy(q).multiply(_q2.copy(was).invert()), _v).length();
    if (l <= STEP_MAX) return false;
    q.copy(was).premultiply(expQ(_v.multiplyScalar(STEP_MAX / l), _q)); return true;
  }
  function turnBy(q, at, a, b) {
    _v.set(off.x0[at] * a + off.v0[at] * b, off.x0[at + 1] * a + off.v0[at + 1] * b, off.x0[at + 2] * a + off.v0[at + 2] * b);
    q.premultiply(expQ(_v, _q));
  }

  /** Clip at t, handed over to the base pose. */
  function evaluate(clip, t, o) {
    if (!clip) return o.copy(base.pose);
    sampleClip(clip, t, o);
    if (clip.mod) clip.mod(o, t, api.env);
    const w = clip.out[0] === Infinity || stays(clip) ? 0 : smoother((t - clip.out[0]) / (clip.out[1] - clip.out[0]));
    return w > 0 ? o.mix(base.pose, w) : o;
  }

  /** A clip whose last pose holds for as long as the duel is in that state (the salute, after a victory). */
  const stays = (clip) => !!clip.stay && duel.state === clip.stay;

  function play(clip, t0, { link = false, how = null, from = 0 } = {}) {
    st.clip = clip; st.t = t0; st.beat = 0; st.link = link; st.tail = false;
    if (st.init) absorb(clip, from, how || (clip ? clip.in : HOME));
    if (from === t0) { st.t += st.dtA; off.t = st.init ? st.dtA : 9; }          // this tick is lived through too: a clip that takes over in mid-swing must not stand still for it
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
        if (clip && clip === st.clip && act.id === 'parry_hit' && clip.meet && Math.abs(st.t - clip.meet.at) < 0.04) {
          st.cut = -1; st.t += dtA; st.lead = st.t - act.t; off.t += dtA; return;      // this beat of the volley was struck for this very stone: it goes on
        }
        st.lead = Math.max(0, dtA - act.t);                    // an action that began in this very tick is already one tick old on screen
        const age = act.t + st.lead, up = act.id === 'lance_aim' && st.sight ? clip.up : 0;      // the ring never left the eye
        st.clip = clip;
        play(clip, clipTime(age) + up, { from: clipTime(0) + up });
        if (act.id === 'dash' && clip.meet && st.cut > 0) off.T = off.Ts = Math.min(off.T, Math.max(st.cut, 0.7 * off.T));      // close by the cut comes early: the blade has to be out there by then
        off.t = age;                                          // the offset is as old as the action
        return;
      }
    } else {
      st.t = act.id === 'idle' || act.id === 'lance_aim' || st.link || (st.clip && st.clip.own) ? st.t + dtA : clipTime(act.t + st.lead); off.t += dtA;
      // the blow is long over and no key is down: the flourish grows out of the way back instead of waiting for the end
      if (act.id !== 'idle' && !st.link && st.clip && st.t >= st.clip.linkAt && !(act.id === 'lance_fire' && act.charge >= FULL && act.t < clips.get('lance_full').linkAt)) {
        const link = links.after(act.id);
        if (link) play(clips.get(link), 0, { link: true, how: HOME_LINK });
      }
    }
    st.prevAct = act.id;
    volley();
    // the sight was kept after a shot and the key comes up now. While it still kicks: the same recoil, but one that does not
    // come back to the eye first (the two begin alike), so the arm never stops on its way down
    if (st.clip && st.clip.sight && !st.sight && act.id !== 'lance_aim') {
      if (act.id === 'lance_fire' && act.t < 0.1) { play(clips.get(st.clip.name === 'lance_kick_full' ? 'lance_full' : 'lance_fire'), st.t, { from: Math.max(0, st.t - st.dtA), how: SAME }); off.t = st.dtA; } else play(clips.get('lance_lower'), 0);
    }
    if (act.id === 'idle' && st.clip && st.t >= st.clip.end && st.clip.dur !== Infinity && !stays(st.clip)) {
      // after its hand-over a clip IS the base pose: dropping it changes nothing on screen
      st.clip = null; st.link = false; st.tail = false;
    }
    if (act.id === 'idle' || act.id === 'tether') {
      // the binding: bite and wind, haul, let go (combat holds the act for as long as the strands do)
      const n = st.clip ? st.clip.name : '', holds = n === 'tether_hold' || n === 'tether_taut';
      if (st.bound && (!n || n === 'tether' || holds)) { const w = st.bound === 'latch' ? 'tether_hold' : 'tether_taut'; if (n !== w) play(clips.get(w), 0); }
      else if (!st.bound && holds) play(clips.get('tether_slack'), 0);
      else if (st.empty && n === 'tether') play(clips.get('tether_miss'), 0);
      st.empty = false;
    }
  }
  /** The killing blow stays where it ended until he has come apart (foe: dying, then gone); the salute grows out of that. */
  function stand(dtA) {
    const e = duel.foe && duel.foe.enemy, c = st.clip;
    if (!e || !e.dying || !e.alive || !c || c.flourish || c.stay || c.dur === Infinity || c.name === 'hurt') { st.stood = 0; return; }
    const at = c.stand ?? c.out[0] * 0.62;
    if (!st.stood || st.held !== c) {
      st.stood = 0; if (st.t <= at) return;
      st.held = c;
      st.late = st.t > at + 0.02; st.stand = st.late ? st.t : at;                 // a stone or a wave on its way back killed him: the arm is past that place already. It runs out from where it is, never back
    }
    st.stood += dtA; st.t = st.stand + (st.late ? 0.05 * (1 - Math.exp(-20 * st.stood)) : 0.016 * (1 - Math.exp(-5 * st.stood)));
    if (act.id !== 'idle' && !st.link && !c.own) st.lead = st.t - act.t + (c.meet && st.cut > 0 ? st.cut - c.meet.at : 0);      // afterwards the act's clock goes on from here
  }
  /** The rest of a volley is struck out of the first parry: each beat sets off so that its contact falls on the stone (combat: MOVES.parry.volley). */
  function volley() {
    const s = blows.stones[0], c = s && clips.get(`parry_s${s.i + 1}`);
    if (c && c.own && st.clip === c && st.t < c.meet.at && s.due >= 0) st.t += clamp(c.meet.at - s.due - st.t, -0.003, 0.003);      // the clock runs up out of the slow motion meanwhile
    if (!c || !c.own || !st.volley || (act.id !== 'parry_hit' && act.id !== 'idle') || st.clip === c || s.due > c.meet.at || s.due < 0.01) return;
    const t = c.meet.at - s.due;
    play(c, t, { from: Math.max(0, t - st.dtA) });           // thrown so close that part of the wind-up is over: that part is left out, not made up for in one tick
  }
  /**
   * The ring at the eye, 0..1. While the aim key stays down a shot does not close it: combat's own aim01 (which decides when
   * the next shot may go) sinks and climbs again behind the picture.
   */
  function sight(dt) {
    const held = duel.canAct && duel.input.held('d_aim'), fire = act.id === 'lance_fire';
    if (fire && st.serial !== act.serial) st.sight = held && st.scope > 0.55;      // seen before choose() picks the clip
    if (st.sight && !(held && (fire || act.id === 'lance_aim' || (act.id === 'idle' && act.t < 0.1)))) st.sight = false;
    st.scope0 = st.scope;
    const rate = dt / MOVES.lance_aim.ready, big = fire && act.charge >= FULL;
    const to = st.sight ? 1 : act.id === 'lance_aim' ? act.aim01 : fire && act.t < 0.06 ? st.scope : 0;
    if (act.id === 'lance_aim' && st.scope < 0.9 && act.aim01 >= 0.9) st.flash = Math.max(st.flash, 0.7);          // the ring lights up as it closes round the eye
    st.scope = to > st.scope ? Math.min(to, act.id === 'lance_aim' && !st.sight ? act.aim01 : st.scope + rate) : Math.max(to, st.scope - rate * (big ? 0.75 : act.id === 'dash' ? 1.9 : 1));       // the feet do not carry a narrowed eye along
  }
  /** He is held and sets off (a stride, a lunge, a sidestep): the arms feel it before the strands say so. */
  const haul = { v: V(), wait: 0, fresh: true };
  function lean(dt) {
    const e = duel.foe && duel.foe.enemy; haul.wait -= dt;
    if (!st.bound || st.bound === 'latch' || !e || !e.velocity) { haul.fresh = true; return; }
    if (haul.fresh) { haul.v.copy(e.velocity); haul.fresh = false; return; }
    const jump = _v.subVectors(e.velocity, haul.v).length();
    haul.v.lerp(e.velocity, 1 - Math.exp(-14 * dt));
    if (haul.wait <= 0 && jump > 1.6) { layers.tug(clamp(jump / 4, 0.6, 1.1)); haul.wait = 0.45; }
  }
  function clipFor(a) {
    let n = a.id;
    st.cut = -1;
    if (n === 'parry') {
      const s = blows.stones[0];
      st.side = blows.side; st.volley = !!s && s.eta < 0.22;
      if (st.volley) { st.cut = Math.max(0.012, s.due + st.dtA); return clips.get(st.cut < QUICK ? 'parry_s1q' : 'parry_s1'); }
      if (st.side !== 'a') n = `parry_${st.side}`;
    } else if (n === 'parry_hit') {
      if (st.volley) { const c = st.clip; if (c && c.meet && c.name.startsWith('parry_s')) return c; }
      n = (a.perfect ? 'parry_hit' : 'parry_set') + (st.side === 'a' ? '' : `_${st.side}`);
    }
    if (n === 'lance_fire') { const big = a.charge >= FULL; n = st.sight ? (big ? 'lance_kick_full' : 'lance_kick') : big ? 'lance_full' : 'lance_fire'; }
    if (n === 'flourish') n = links.variant(a.name && clips.has(a.name) ? a.name : links.names[0]);
    if (n === 'thrust' && a.variant === 'lunge') n = 'thrust_lunge';
    if (n === 'dash' && a.dir) {
      const P = ctx.player, f = -(a.dir.x * Math.sin(P.yaw) + a.dir.z * Math.cos(P.yaw)), r = a.dir.x * Math.cos(P.yaw) - a.dir.z * Math.sin(P.yaw);
      api.env.dash.set(r, 0, f);
      if (f < -0.4) n = 'dash_back';
      const D = MOVES.dash, go = Math.atan2(r, f);
      if (a.variant === 'charge') { n = 'dash_charge'; st.cut = st.dashTime; api.env.meetYaw = -clamp(go, -0.3, 0.3); api.env.meetOut = false; }
      else if (a.variant === 'pass') {
        // where he stands in view at the cut; from there he slides toward his side of the path, blade and all
        // `dir` makes that the rim of his flank; the blade is laid half way from there to the middle of him, into the stone and not along its edge
        let by = go + a.side * Math.atan2(D.clear, D.cutAhead); const cut = duel.combat.dash.run.cut;
        if (cut) {
          const e = duel.foe.enemy.position, x = e.x - cut.eye.x, z = e.z - cut.eye.z, s = Math.sin(P.yaw), k = Math.cos(P.yaw);
          by += a.side * 0.5 * clamp(a.side * (Math.atan2(x * k - z * s, -(x * s + z * k)) - by), 0, 0.35);
        }
        if (Math.abs(by) < 80 * RAD) {
          n = a.side > 0 ? 'dash_pass_r' : 'dash_pass_l'; st.cut = a.cutT;
          const more = clamp(a.side * by - MEET_AT * RAD, -0.7, 0.4);
          api.env.meetYaw = -a.side * more; api.env.meetOut = more > 0;
        }
      }
    }
    return clips.get(n) || null;
  }

  /** The moments a clip names (`beats`): announced for sound and effects, answered here with light and a tremor of the steel. */
  function beats() {
    const c = st.clip;
    if (!c || !c.beats) return;
    while (st.beat < c.beats.length && st.t >= c.beats[st.beat][0]) {
      const phase = c.beats[st.beat++][1];
      if (phase === 'catch' || phase === 'stop') layers.ring(0.32, phase === 'catch' ? 1 : 0);
      light.beat(c, phase); camera.beat(phase);
      ctx.events.emit(BEAT, { name: c.family || c.name, clip: c.name, phase, serial: act.serial, auto: st.link, position: arms.anchors.guard.clone() });
    }
  }

  // ------------------------------------------------------------------ blade lag
  /** The steel answers its own acceleration: it hangs back when the wrist whips, runs on when it stops. */
  function bend(o, dtA) {
    const d = Math.max(dtA, 1e-5);
    _qs.copy(o.qR); if (st.fallT < 0) _qs.multiply(o.qS);         // the steel, also while it runs through the fingers
    if (flex.fresh) { flex.q.copy(_qs); flex.w.set(0, 0, 0); flex.x.set(0, 0, 0); flex.v.set(0, 0, 0); flex.fresh = false; return; }
    logQ(_q.copy(_qs).multiply(_q2.copy(flex.q).invert()), _w).divideScalar(d);
    flex.q.copy(_qs);
    _u.subVectors(_w, flex.w); flex.w.copy(_w);                   // change of angular velocity in this tick
    flex.v.addScaledVector(_u, -FLEX.gain);
    const n = 3, h = dtA / n, c = 2 * FLEX.z * Math.sqrt(FLEX.k);
    for (let i = 0; i < n; i++) { flex.v.addScaledVector(flex.x, -FLEX.k * h).multiplyScalar(1 / (1 + c * h)); flex.x.addScaledVector(flex.v, h); }
    const l = flex.x.length();
    if (l > FLEX.max) { flex.x.multiplyScalar(FLEX.max / l); }
    _v.copy(flex.x).multiplyScalar(1 - 0.85 * st.scope);
    o.qR.premultiply(expQ(_v, _q));
  }

  // ------------------------------------------------------------------ the sword leaves a dead hand
  const drop = { p: V(), v: V(), q: Q(), w: V() };
  function startFall() {
    const C = ctx.render.camera;
    st.loose = pose.sword.free > 0;                              // struck down in the middle of a flourish: it is in the air already
    if (st.loose) { drop.p.copy(pose.sword.p); drop.q.copy(pose.sword.q); } else { drop.p.copy(pose.R.p); drop.q.copy(pose.R.q); }
    for (let k = 0; k < 3; k++) cur.x[CH.Sp + k] = drop.p.getComponent(k);
    cur.qS.copy(drop.q);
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
  on(DEV.HIT, (p) => { if (!p.ranged && p.blocked) layers.ring(p.id === 'thrust' ? 1.7 : 1.35, 1); else if (!p.ranged) layers.ring(p.id === 'thrust' ? 1 : p.id === 'dash' ? 0.6 : 0.75, p.id === 'thrust' ? 1 : 0); });
  on(DEV.PLAYER_HIT, (p) => {
    if (p.attack === 'beam') return;
    const n = clamp((p.amount || 10) / 26, 0.35, 1.1) * (act.id === 'hurt' ? 0.55 : 1), melee = p.attack === 'combo' || p.attack === 'dash', [x, y] = melee ? JOLT[blows.from] : [0.02, -0.03];
    layers.jolt(x * n, y * n, 0.055 * n, 0.6 * REST(p.amount || 10)); layers.ring(1.3 * n, 1);
  });
  on(DEV.WALL, (p) => { if (p.id === 'slash1' || p.id === 'slash2' || p.id === 'thrust') layers.ring(0.9, p.id === 'thrust' ? 1 : 0); });
  on(DEV.PARRY, (p) => { layers.ring(p.perfect ? 1.6 : 1.2, 1); st.flash = p.perfect ? 3 : 1.5; });
  on(DEV.TETHER, (p) => {
    if (p.phase === 'latch' || p.phase === 'taut' || p.phase === 'strain') st.bound = p.phase;
    else if (p.phase === 'release' || p.phase === 'break') { st.empty = st.missed; st.missed = false; st.bound = null; }
    if (p.phase === 'latch') { layers.ring(0.8, 0); st.missed = false; }
    if (p.phase === 'cast') { st.missed = true; haul.fresh = true; }
    if (p.phase === 'strain') { layers.tug(1); layers.ring(0.9, 1); haul.wait = 0.3; }
  });
  on(DEV.LANCE, (p) => { if (p.phase === 'pip') st.flash = Math.max(st.flash, 0.5); if (p.phase === 'full') st.flash = 1.6; });
  on(DEV.RELEASE, (p) => { st.flash = Math.max(st.flash, p.id === 'thrust' ? 1 : p.id === 'lance_fire' ? 1.5 + 1.5 * (p.charge || 0) : 0.6); });

  // ------------------------------------------------------------------ api
  Object.assign(api, {
    blows,
    pose, clips, camera, layers, meet, base, light,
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
    /** Play one of the auto links by itself (tools and tests; the game goes through links.js). */
    show(name) { play(clips.get(name), 0, { link: true }); },
    reset() {
      Object.assign(st, { serial: act.serial, clip: null, t: 0, lead: 0, tail: false, link: false, prevAct: 'idle', init: false, lit: 0, power: 1, scope: 0, scope0: 0, sight: false, bound: null, flash: 0, fallT: -1, loose: false, beat: 0, stood: 0 });
      aside.x = aside.v = 0;
      off.t = 9; flex.fresh = true; forearm.R.fresh = forearm.L.fresh = true;
      base.reset(); layers.reset(); meet.reset(); camera.reset(); links.reset(); light.reset(); blows.reset(); st.dtA = 1 / 120; st.side = 'a'; st.volley = false;
      Object.assign(api.env, { meetYaw: 0, meetOut: false, pullYaw: 0, pullPitch: 0, pullClose: 0 }); api.env.dash.set(0, 0, 0);
      tickA.copy(base.pose); tickB.copy(base.pose); cur.copy(base.pose);
      pose.runes.color.setRGB(...TINT.steel);
    },

    update(dtA, dt) {
      if (act.id === 'lance_aim') dtA = dt;                  // the eye and the held breath run in real time: slow motion gives the shot time, not a slow hand
      // the shot throws the arm before the world stands still: the freeze catches it at the top of the recoil
      if (act.id === 'lance_fire' && st.serial === act.serial && st.t < RECOIL) { st.lead += dt - dtA; dtA = dt; }
      if (act.id === 'parry_hit' && act.perfect && st.serial === act.serial && !st.link && !(st.clip && st.clip.own)) {
        const w = dtA / dt, stopped = ctx.time.stop < 0.2, t = st.t - (st.volley ? st.clip.meet.at : 0);
        const k = Math.max(w, stopped ? (st.volley ? THROW.stone : THROW.stop) : 1 - ramp(THROW.free, THROW.free + THROW.blend, t));
        st.lead += (k - w) * dt; dtA = k * dt;
      }
      if (st.link && st.clip && st.clip.link && st.clip.link.includes('parry_hit')) dtA = dt;      // and what grows out of it stays on that clock
      blows.tick(ctx.time.dt);
      sight(dt); lean(dt);
      st.dtA = st.init ? st.dtA : dtA;
      base.tick(dtA);
      choose(dtA);
      stand(dtA);
      beats();
      if (act.id === 'dash' && !st.braked && act.t >= st.dashTime) { st.braked = true; camera.brake(clamp(api.env.dash.x, -1, 1), api.env.dash.z); }
      if (act.id !== 'dash' || act.t < 0.05) st.braked = false;
      camera.follow(st.clip, st.t, dt);
      const s = smp;
      evaluate(st.clip, st.t, s);
      addOffset(s);
      // he winds up while a flourish is still turning: it goes on, further to the right, and he is seen through nothing
      spring(aside, blows.busy && st.clip && st.clip.flourish && !stays(st.clip) ? 1 : 0, 190, 1, dt);
      if (aside.x > 1e-3) { s.x[CH.Rp] += 0.045 * aside.x; s.qR.premultiply(expQ(_v.set(0, -15 * aside.x * RAD, 0), _q)); }
      if (st.stood) { const w = smooth(st.stood / 0.35); s.x[CH.Rp + 1] -= (0.005 + 0.0025 * Math.sin(st.stood * 7)) * w; s.x[CH.Lp + 1] -= (0.007 + 0.003 * Math.sin(st.stood * 7 - 0.8)) * w; }      // the breath that was held for the blow
      leash(s);
      if (st.fallT >= 0) { fallStep(dtA); for (let k = 0; k < 3; k++) s.x[CH.Sp + k] = drop.p.getComponent(k); s.qS.copy(drop.q); if (st.loose) s.x[CH.free] = 1; }
      tickA.copy(tickB); tickB.copy(s);
      if (!st.init) tickA.copy(s);
      st.init = true; st.dtA = dtA;
      cur0.copy(cur); cur.copy(s);
      bend(cur, dtA);
      // ---- light on the steel, sight, zoom (the player reads fovScale in this frame's preRender)
      const id = act.id, def = act.def, tint = def.tint || TINT.steel;
      const want = id === 'lance_aim' ? 0.1 + 0.9 * act.charge : id === 'idle' ? (st.bound ? 1 : 0) : 1;
      const hot = st.link && st.clip && st.clip.link && st.clip.link.includes('lance_fire');          // the ring is swung through the air while it cools
      st.lit += (want - st.lit) * (1 - Math.exp(-(want > st.lit ? 26 : hot ? 1.8 : 7) * dt));
      st.flash *= Math.exp(-9 * dt);
      pose.runes.lit = st.lit; pose.runes.power = 1 + st.flash;
      if (id !== 'idle' || st.bound) pose.runes.color.lerp(_c.setRGB(...(st.bound && id === 'idle' ? TINT.tetherR : tint)), 1 - Math.exp(-24 * dt));
      else pose.runes.color.lerp(_c.setRGB(...TINT.steel), 1 - Math.exp(-(hot ? 1.2 : 3) * dt));
      ctx.player.fovScale = 1 + (MOVES.lance_aim.fovScale - 1) * smooth(st.scope);
    },

    frame(dt) {
      const a = ctx.time.alpha ?? 1;
      if (a >= 1) view.copy(cur); else view.copy(cur0).mix(cur, a);
      const aim = smooth(lerp1(st.scope0 || 0, st.scope, a));
      const busy = st.clip ? 1 - ramp(st.clip.out[0], st.clip.out[1], st.t) : 0;
      if (st.fallT < 0) { layers.apply(view, dt, { busy, calm: aim, stop: ctx.time.stop < 0.5 }); meet.apply(view, dt); }
      sync(view, aim, dt);
    },
    stop() { ctx.player.fovScale = 1; camera.reset(); },
    dispose() { camera.dispose(); },
  });
  Object.defineProperties(api, {
    /** Which guard the last parry took (clips/parry.js). */
    side: { get: () => st.side },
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
    pose.sword.p.set(x[CH.Sp], x[CH.Sp + 1], x[CH.Sp + 2]); pose.sword.q.copy(o.qS);
    if (st.fallT >= 0) pose.sword.free = clamp(x[CH.free], 0, 1);
    else {
      // held, or running through the fingers: the hand carries it either way
      pose.sword.free = pose.sword.p.lengthSq() > 1e-10 || 1 - Math.abs(o.qS.w) > 1e-9 ? 1 : 0;
      pose.sword.p.applyQuaternion(pose.R.q).add(pose.R.p); pose.sword.q.premultiply(pose.R.q);
    }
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
      api.wristR = solveElbow('R', _w, _qh, _u.set(x[CH.Re], x[CH.Re + 1], x[CH.Re + 2]), pose.R.elbow, forearm.R, dt);
    }
    _w.copy(PALM).applyQuaternion(pose.L.q).negate().add(pose.L.p);
    api.wristL = solveElbow('L', _w, pose.L.q, _u.set(x[CH.Le], x[CH.Le + 1], x[CH.Le + 2]), pose.L.elbow, forearm.L, dt);
  }
  return api;
}
