// OWNER: duel/bot. What the demonstration player wants, second by second.
//
// He sees the fight like a person: every announcement of the foe reaches him REACT ticks late, he
// knows the length of each attack by heart but his timing scatters by some hundredths of a second,
// and he never presses two things at once. Tactics are generators: each `yield` is one tick, and an
// exchange that is broken off (a blow is coming) simply lets go of its keys.
//
// To show everything, each tactic is weighed by what the moment allows AND by how long it has not
// been seen. Nothing is staged: he plays the same game with the same keys, and he can lose.
//
// Four habits make the fight worth watching:
//   he stays before him      a dash leaves the foe at most 45 degrees off, and the eyes set out with the feet
//   he shoots when he is on  the shot leaves after the breast has stood in the ring for a tenth of a second, or not at all
//   he is never idle         half a second without a blow and the hand does something: a cut of light, a figure
//   he finishes it           below LAST he strikes nothing small any more: a spear with all runes lit, or the answer to a perfect parry
import * as THREE from 'three';
import { DEV } from '../events.js';
import { wrapA } from '../../ai/kit/rig.js';
import { createHand, createKeys } from './hand.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HZ = 120, DEG = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const REACT = [22, 31];                 // ticks: 183 .. 258 ms from an event to the first finger
export const LAG = 9;                          // ticks (75 ms): age of what the pursuit sees
/** From the leap of the dash to its cut, by the distance he leaps from: learnt, like the rhythm of the string. */
const DASH_TELL = 0.55, DASH_FLY = [[2.5, 0.1], [4, 0.14], [5, 0.21], [6, 0.28], [7, 0.35], [8, 0.41], [14, 0.41]];
const STRING_AT = [0.43, 0.83, 1.35];
const BEAM_AT = 0.9, BEAM_FOR = 1.5;
const LAST = 185;                              // health a spear with all its runes lit takes for certain
const PACE = 66;                               // s: how long the whole of his stone should last
const RIPOSTE = 66;                            // ... and the thrust after a perfect parry
const IDLE = [0.3, 0.42];                      // s the hand stays empty before it finds itself something to do

export function createMind(ctx, duel, rng, note) {
  const P = ctx.player, act = duel.act;
  const hand = createHand(ctx, rng), keys = createKeys(rng);
  const M = {
    hand, keys, now: null, cur: null, name: '', count: {}, last: {}, t: 0,
    legs: { mode: 'orbit', want: 5, side: 1, flip: 1.5, rest: 0, x: 0, z: 0 }, precise: 0, drift: V(), wander: V(), wanderT: 0,
    threat: null, lanced: -9999, handled: -1, done: 0, foeDown: 0, fell: false, fellAt: -9999,
    shot: null,                                 // the sight is up: { want, on (ticks he has stood in the ring) }
    ahead: null,                                // where his own feet will be in a moment: { p, until }
    him: null,                                  // where the foe will be in a moment: { p, until }
    idle: 0, patience: 0.4, fire: 0,
    sentBack: 0,                                // volleys he has turned back on the foe
    turned: 0,                                  // degrees the picture has turned of late (it fades in a third of a second), + to the left
  };
  const inbox = [];                             // events on their way to his mind
  const foe = () => (duel.foe.enemy && duel.foe.enemy.alive && !duel.foe.dying ? duel.foe.enemy : null);
  const dist = () => { const e = foe(); return e ? Math.hypot(e.position.x - P.position.x, e.position.z - P.position.z) : 99; };
  const past = [];                              // distance as he saw it, LAG ticks ago
  const seenDist = () => past[0] === undefined ? dist() : past[0];
  const secs = (s) => Math.max(1, Math.round(s * HZ));
  /** Degrees between the middle of the picture and his breast. */
  const off = () => { const e = foe(); if (!e) return 0; const c = e.getAimPoint(V()).sub(P.eye); return c.angleTo(P.forward(V())) / DEG; };
  const facing = off;

  // ------------------------------------------------------------------ the eye
  const trail = [], pace = V();                 // where he was, tick by tick; his speed as the eye has it
  const lean = V(0, 1.3, 0);                    // his breast from where he stands, as it hangs over on the average of a quarter second
  /**
   * What is looked at: the man, not his collar bone. In a swing his breast flies half a metre to and fro, twenty degrees
   * at arm's length; nobody's eyes go along with that. Behind the sight, across the hall, it is the breast itself.
   */
  function watchHim() {
    const e = duel.foe.enemy; if (!e) return;
    // struck down he falls out of his own feet: now the eyes stay on the breast itself, all the way to the floor
    if (duel.foe.dying) { const c = V().copy(duel.foe.anchors.chest); trail.length = 0; for (let i = 0; i < 2; i++) trail.push(c); pace.set(0, 0, 0); return; }
    const b = e.getAimPoint(V()), k = Math.max(M.precise, last() ? 0.8 : 0, clamp((dist() - 3) / 5, 0, 1));
    lean.lerp(V().subVectors(b, e.position), 1 - Math.exp(-ctx.time.slow / HZ / 0.24));
    const at = V().copy(lean); at.x *= 0.45; at.z *= 0.45;
    trail.push(at.add(e.position).lerp(b, k)); if (trail.length > LAG + 7) trail.shift();
    const n = trail.length - 1 - LAG; if (n < 6) return;
    const s = V().subVectors(trail[n], trail[n - 6]).multiplyScalar(HZ / 6);
    pace.lerp(s.length() > 40 ? s.setLength(40) : s, 0.16);
  }
  /** Where he stands, as far as one can know: seen LAG ticks ago and carried on, less boldly the nearer he is. */
  function him(out = V()) {
    if (M.him) { if (M.t <= M.him.until) return out.copy(M.him.p); M.him = null; }
    out.copy(trail[Math.max(0, trail.length - 1 - LAG)]);
    const d = Math.hypot(out.x - P.position.x, out.z - P.position.z), go = V().copy(pace).multiplyScalar((LAG / HZ) * 0.9), most = clamp(d * 0.16, 0.25, 1.6);
    if (go.length() > most) go.setLength(most);
    return out.add(go);
  }
  function goal() {
    if (!duel.foe.enemy || !trail.length) return null;
    const c = him(), e = M.ahead && M.t <= M.ahead.until ? M.ahead.p : P.eye, k = 1 - 0.85 * M.precise;
    const lift = duel.foe.dying || last() ? 0 : 0.1 * k;                // between his collar and his eyes; the last blow and the fall belong to the breast
    const dx = c.x - e.x, dy = c.y + lift - e.y, dz = c.z - e.z, d = Math.max(0.9, Math.hypot(dx, dz));
    return { yaw: Math.atan2(-dx, -dz) + M.drift.x * k, pitch: Math.atan2(dy, d) + M.drift.y * k };
  }

  // ------------------------------------------------------------------ senses
  /** Something happened: he will know in a moment. fast: he was waiting for it (0.12 .. 0.17 s). */
  function hear(kind, p, fast = false) { inbox.push({ at: M.t + (fast ? rng.int(14, 20) : rng.int(REACT[0], REACT[1])), born: M.t, kind, p }); }
  function learn(m) {
    if (m.kind === 'tell') {
      if (m.born < M.fellAt) return;            // that one is over: he went down since
      M.threat = { id: m.p.attack, serial: ++M.done, t0: m.p.t, d: m.p.d, hit: 0, tied: duel.tether.state !== 'idle', lands: 0 };
      note('sees', { attack: m.p.attack, react: m.at - m.born });
    } else if (m.kind === 'launch') {
      // held back by the streams he takes longer: the leap itself shows how long
      const th = M.threat; if (th && th.id === 'dash' && m.p.d > 0.5) th.lands = m.p.t + m.p.d - 0.1; else if (th) th.tied = false;
    } else if (m.kind === 'end') { if (M.threat && M.threat.id === m.p.attack) M.threat = null; } else if (m.kind === 'stagger') { M.threat = null; M.foeDown = 1.2; M.fell = true; M.fellAt = m.born; }
  }

  // ------------------------------------------------------------------ legs
  function walk(dt) {
    const L = M.legs, e = duel.foe.enemy;
    if (L.mode === 'feet') return;                                     // the keys are where he put them (step)
    let x = 0, z = 0;
    if (L.mode === 'dir') { x = L.x; z = L.z; } else if (L.mode !== 'stand' && e) {
      const dx = e.position.x - P.position.x, dz = e.position.z - P.position.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
      L.flip -= dt; L.rest -= dt;
      const sx = -uz * L.side, sz = ux * L.side;
      // the other way round: he stops first. A picture that is thrown from left to right makes nobody dizzy but the audience
      const wall = duel.arena.room(P.position, sx, sz) < 1.7, skirt = L.mode === 'skirt';       // skirt: running from the fire he never turns back into it; where the hall ends he runs at the man
      if (wall && !skirt) { L.side *= -1; L.rest = 0.34; L.flip = rng.float(1.8, 3.2); } else if (L.flip <= 0 && !skirt) { L.flip = rng.float(1.8, 3.4); if (rng.chance(0.5)) { L.side *= -1; L.rest = 0.38; } }
      const r = L.mode === 'close' ? 1 : L.mode === 'away' ? -1 : L.mode === 'face' ? (d > L.want + 0.25 ? 1 : d < L.want - 0.45 ? -1 : 0) : clamp((d - L.want) * 0.9, -1, 1);
      const t = skirt ? (wall ? 0 : 0.95) : L.rest > 0 || L.mode === 'face' ? 0 : L.mode === 'close' ? (d > 5 ? 0.3 : 0) : (L.mode === 'away' ? 0.55 : 0.9) * clamp((d - 3) / 1.6, 0, 1);
      const back = r < 0 && duel.arena.room(P.position, -ux, -uz) < 1.4 ? 0 : skirt ? (wall ? (d > 3.5 ? 1 : 0) : 0.3) : r;
      x = ux * back - uz * L.side * t; z = uz * back + ux * L.side * t;
    }
    const s = Math.sin(P.yaw), c = Math.cos(P.yaw), f = -x * s - z * c, r = x * c - z * s, l = Math.hypot(f, r);
    const on = (v) => l > 0.12 && v / l > 0.36;
    keys.lean('forward', on(f)); keys.lean('back', on(-f)); keys.lean('right', on(r)); keys.lean('left', on(-r));
  }
  const legs = (mode, want = M.legs.want) => { M.legs.mode = mode; M.legs.want = want; };
  /** Pick the side with more room. */
  function roomy() { const e = foe(); if (!e) return; const dx = e.position.x - P.position.x, dz = e.position.z - P.position.z, d = Math.hypot(dx, dz) || 1; M.legs.side = duel.arena.room(P.position, -dz / d, dx / d) >= duel.arena.room(P.position, dz / d, -dx / d) ? 1 : -1; M.legs.flip = 2.2; M.legs.rest = 0; }

  // ------------------------------------------------------------------ building blocks
  const wait = function* (s) { for (let i = secs(s); i > 0; i--) yield; };
  /** Until cond or the time is up; true when cond came. */
  const until = function* (cond, s) { for (let i = secs(s); i > 0; i--) { if (cond()) return true; yield; } return cond(); };
  const free = () => ['idle', 'flourish', 'hurt', 'salute'].includes(act.id);
  /** One more good blow and he falls. That one is not to be a scratch. */
  const last = () => { const e = foe(); return !!e && e.health <= LAST; };
  /** The next beat of the dance: pressed when the hand feels the last one land. light: no thrust among them. */
  const strikes = function* (n, light = false) {
    for (let i = 0; i < n; i++) {
      if (!foe() || last()) return;
      if (light && duel.combat.nextCombo === 2) return;
      keys.tap('d_attack');
      yield* wait((act.id === 'thrust' && i ? 0.32 : 0.185) + rng.float(0, 0.03));
      if (i === n - 1) yield* until(() => act.t > 0.12 || free(), 0.3);
    }
  };
  /** Something for the hand that does not cut the furnace short: light across the hall, or a figure when the next beat would be the thrust. */
  const light = function* (n) { if (last() || duel.combat.nextCombo === 2) { keys.tap('d_flourish'); yield* wait(0.2); } else yield* strikes(n, true); };
  /** The sight goes up now and then, not after every step aside: a fight through a ring is a dull fight. */
  const lanceOk = () => (M.t - M.lanced) / HZ > 6.5 && risen();
  /** Just up from his knees he owes an answer. Slow time now would only stretch the silence. */
  const risen = () => (M.t - M.fellAt) / HZ > 2.4;
  /** How far off the middle he may stand when the shot leaves: well inside the ring, and well on the stone. */
  const ring = () => clamp(Math.atan2(0.26, dist()) / DEG, 1.5, 2.8);
  /** Take the sight up, charge, let go when he stands in it. Without him in the ring there is no shot. */
  const charge = function* (want, most) {
    M.lanced = M.t; M.precise = 1; M.shot = { want, on: 0, fired: false };
    keys.down('d_aim');
    yield* wait(last() ? 0.04 : rng.float(0.05, 0.09));
    // the quick one: first the ring, then a tap of the trigger; no rune has time to light
    if (want === 0) yield* until(() => act.id === 'lance_aim' && act.aim01 >= 0.9 && M.shot.on >= 8, most);
    keys.down('d_attack');
    for (let i = secs(most + 0.9); i > 0; i--) {
      if (act.id !== 'lance_aim' && i < secs(most)) break;              // something else has the hand
      if (act.id === 'lance_aim' && act.charge >= want - 1e-6 && act.aim01 >= 0.98 && M.shot.on >= 12) { M.shot.fired = true; break; }
      yield;
    }
    if (M.shot.fired) { keys.up('d_attack'); yield* until(() => act.id === 'lance_fire', 0.06); yield* wait(rng.float(0.1, 0.15)); keys.up('d_aim'); } else keys.lower();
    M.precise = 0; const hit = M.shot.fired; M.shot = null;
    yield* wait(0.1);
    return hit;
  };
  /**
   * A step out of the line, never past him: the way that leaves him before the eyes. Of the eight ways the keys know,
   * the one after which he stands at most 45 degrees off, with ground under it and air between the two. The eyes
   * set out first, a breath before the feet, for the place where he will be seen from there.
   */
  const step = function* ({ at = null, far = 5.5, wide = 0, on = 0 } = {}) {
    const e = foe(); if (!e) return false;
    const c = at || e.position, s = Math.sin(P.yaw), k = Math.cos(P.yaw), D = duel.MOVES.dash.distance;
    let best = null;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, f = Math.round(Math.cos(a) * 1.4) > 0 ? 1 : Math.round(Math.cos(a) * 1.4) < 0 ? -1 : 0, r = Math.round(Math.sin(a) * 1.4) > 0 ? 1 : Math.round(Math.sin(a) * 1.4) < 0 ? -1 : 0;
      let x = -s * f + k * r, z = -k * f - s * r; const l = Math.hypot(x, z); x /= l; z /= l;
      const go = Math.min(D, duel.arena.room(P.position, x, z)), nx = P.position.x + x * go, nz = P.position.z + z * go;
      const swing = wrapA(Math.atan2(-(c.x - nx), -(c.z - nz)) - P.yaw), turn = Math.abs(swing) / DEG, d = Math.hypot(c.x - nx, c.z - nz);
      // how near the way passes him
      const ex = e.position.x - P.position.x, ez = e.position.z - P.position.z, u = clamp(ex * x + ez * z, 0, go), near = Math.hypot(ex - x * u, ez - z * u), side = Math.abs(ex * z - ez * x) / Math.max(0.5, Math.hypot(ex, ez)) * go;
      const cost = Math.max(0, turn - 42) * 0.12 + Math.max(0, 2.1 - near) * 4 * (u > 0.4 ? 1 : 0) + Math.max(0, 4.6 - go) * 1.2 + Math.abs(d - far) * 0.16 + Math.max(0, (wide || 3) - side) * 0.8 + (on ? Math.max(0, on - duel.arena.room(V(nx, P.position.y, nz), x, z)) * 0.5 : 0) + rng.float(0, 0.5)
        + Math.max(0, -Math.sign(swing) * hand.state.turn) / 25       // and not against the way the picture is turning already, or has just turned
        + Math.max(0, -Math.sign(swing) * M.turned - 3) / 6 * Math.min(1, turn / 15);
      if (!best || cost < best.cost) best = { cost, f, r, x, z, go, p: V(nx, P.eye.y, nz), turn };
    }
    M.ahead = { p: best.p, until: M.t + 30 };
    if (at) M.him = { p: V(at.x, at.y + 1.35, at.z), until: M.t + 26 };
    M.legs.mode = 'feet'; keys.feet(best.f, best.r);
    M.legs.side = Math.sign(best.x * -(e.position.z - P.position.z) + best.z * (e.position.x - P.position.x)) || M.legs.side; M.legs.flip = 2.6; M.legs.rest = 0;
    yield* wait(0.025);
    if (!ready('dash')) return false;
    keys.tap('d_dash');
    yield* until(() => act.id === 'dash', 0.05);
    yield* until(() => act.id !== 'dash' || act.t > 0.155, 0.22);
    return true;
  };

  // ------------------------------------------------------------------ answers to a blow
  /** Seconds of action time until the blow of this threat lands (as he believes). */
  function due(th) {
    const t = duel.simT - th.t0;
    if (th.id === 'combo') return STRING_AT[Math.min(2, th.hit)] - t;
    if (th.id === 'dash') {
      if (th.lands) return th.lands - duel.simT;
      if (t < DASH_TELL) th.d = seenDist();                         // where he will leap from: as far as he is now
      let k = DASH_FLY.length - 2; while (k > 0 && th.d < DASH_FLY[k][0]) k--;
      const [a, b] = [DASH_FLY[k], DASH_FLY[k + 1]];
      const left = DASH_TELL + a[1] + (b[1] - a[1]) * clamp((th.d - a[0]) / (b[0] - a[0]), 0, 1) - t;
      return th.tied && t < DASH_TELL + 0.3 ? Math.max(left, 0.2) : left;          // the streams are on him: wait for the leap
    }
    if (th.id === 'shards') {
      // a stone in the air is where it is; one that has not left his hand yet has the whole way before it
      const air = duel.foe.shards.list.filter((s) => s.state === 'fly' && !s.passed).map((s) => (s.position.distanceTo(P.eye) - 1.2) / 38);
      const way = Math.max(0, dist() - 1.2) / 38;
      return air.length ? Math.min(...air) : Math.max(0.6 + way - t, way);
    }
    return BEAM_AT - t;
  }
  /** Badly hurt he stops fishing for the perfect moment: earlier, in the middle of the whole window. */
  const hurt = () => P.health < 52;
  /** Press so that the blow comes `lead` seconds later. A practised hand: scatter 25 ms, 15 when it is the last one. */
  const parryAt = function* (th, lead) {
    if (hurt()) lead = Math.max(lead, 0.1);
    const slip = clamp(rng.gauss() * (last() ? 0.015 : 0.024), -0.05, 0.05);
    yield* until(() => due(th) <= lead + slip || M.threat !== th, 1.6);
    if (M.threat !== th) return 'gone';
    const n0 = duel.tally.parries, p0 = duel.tally.perfect, h0 = duel.tally.hurt;
    keys.tap('d_parry');
    yield* until(() => duel.tally.parries > n0 || duel.tally.hurt > h0, 0.32);
    return duel.tally.perfect > p0 ? 'perfect' : duel.tally.parries > n0 ? 'parry' : duel.tally.hurt > h0 ? 'hit' : 'none';
  };
  /** Where a leaping foe comes to stand: at arm's length from where the player was. */
  const landing = () => { const e = foe(), dx = e.position.x - P.position.x, dz = e.position.z - P.position.z, d = Math.hypot(dx, dz) || 1, r = Math.min(d, 1.9); return V(P.position.x + (dx / d) * r, e.position.y, P.position.z + (dz / d) * r); };
  const answer = {
    /** Turn it aside with the edge, then through the opening. */
    *perfect(th) {
      if (th.id === 'combo') legs('face', 2.6); else legs('stand');        // he does not run into it, and he does not walk out of it
      const lead = th.id === 'shards' ? 0.05 : 0.058;
      let r = yield* parryAt(th, lead);
      while (th.id === 'combo' && r !== 'perfect' && M.threat === th && th.hit < 2) { th.hit++; r = yield* parryAt(th, lead); }
      if (th.id === 'shards' && r !== 'gone') {
        M.threat = null; if (r === 'perfect') M.sentBack++;
        yield* volley(r === 'perfect' || r === 'parry');
      }
      if (r === 'perfect' && th.id !== 'shards') yield* riposte();
      else if (r === 'perfect') { if (rng.chance(0.6) && ready('dash') && !last()) yield* plays.dashThrust.run(); }
    },
    /** Hold the string off blow by blow, the last one with the edge. */
    *guard(th) {
      legs('face', 2.7);
      for (; th.hit < 3 && M.threat === th; th.hit++) { const r = yield* parryAt(th, th.hit < 2 ? 0.15 : 0.058); if (r === 'perfect') { yield* riposte(); return; } }
      yield* wait(0.06);
      if (dist() < 3.4) yield* strikes(rng.pick([2, 3]));
    },
    /** Out of the way, at the last moment, and answer from there. */
    *aside(th) {
      legs(th.id === 'combo' ? 'away' : 'orbit', 6);
      yield* until(() => due(th) <= (th.id === 'shards' ? 0.05 : 0.12) || M.threat !== th, 1.6);
      if (M.threat !== th) return;
      if (!ready('dash')) { yield* answer.perfect(th); return; }
      yield* step({ at: th.id === 'dash' ? landing() : null, wide: th.id === 'shards' ? 5 : 3.5, far: 5 });
      if (th.id === 'shards') { legs('orbit', 6.5); yield* volley(false); }      // the last stone was thrown where he would be by now
      if (last()) { yield* plays.finish.run(); return; }
      if (lanceOk() && rng.chance(0.6)) { legs('orbit', 6.5); yield* charge(rng.pick([0.55, 0.8, 1]), 1.3); return; }
      // two more blows of the string are on their way: from out there with light, and in only when the last one has cut the air
      if (th.id === 'combo') {
        const left = () => STRING_AT[2] + 0.08 - (duel.simT - th.t0);
        legs('orbit', 5.5); yield* until(() => duel.combat.nextCombo !== 2 && off() < 10, 0.52);      // the step still has 0.15 s to run, and the thrust out of it 0.35
        if (left() > 0.1 && M.threat === th) yield* light(2);
        yield* until(() => left() < 0 || M.threat !== th, 1);
      }
      // a long lunge of light out of the step, then after it on foot
      legs('close'); yield* until(() => off() < 9, 0.3); keys.tap('d_attack'); yield* wait(0.36);
      yield* until(() => dist() < 3.2, 0.45); legs('face', 2.3); yield* strikes(rng.pick([2, 3]));
    },
    /** Over it: up, and the hall slows down for a shot from the air. */
    *over(th) {
      legs('orbit', 8); roomy();
      yield* until(() => due(th) <= 0.16 || M.threat !== th, 1.4);
      keys.tap('jump'); yield* wait(0.08);
      yield* charge(last() ? 1 : rng.float(0.5, 0.75), 0.9);
    },
    /**
     * The furnace opens. He has nine tenths of a second and uses them: gives him the ground for it, one cut of light, and
     * leaves the line in one step as the floor catches fire where he stood. He runs on the way the step took him, for who
     * stops is caught again, cuts across the burning furrow, and is on him before it has gone out.
     */
    *beam(th) {
      // straight before him: run aside now and the step has to throw the picture back
      legs('face', clamp(dist(), 9, 10.5));
      yield* until(() => due(th) <= 0.64, 0.8);
      // the first beat only: from here two cuts lead up to the thrust that will put the furnace out
      if (duel.combat.nextCombo === 0) yield* light(1); else keys.tap('d_flourish');
      // not on his feet again for the step: he runs, but only when the eyes have chosen their line (a quarter of a second before the fire)
      yield* until(() => due(th) <= 0.24 || M.threat !== th, 1);
      if (duel.combat.cooldowns.dash.left > due(th)) { roomy(); legs('skirt'); }
      yield* until(() => due(th) <= 0.015 || M.threat !== th, 1.2);
      if (M.threat !== th) return;
      // it rakes in from three metres before him: three quarters of a second are his. Not on his feet again yet, he runs
      const lit = () => -due(th), burns = () => M.threat === th && lit() < BEAM_FOR;
      if (duel.combat.cooldowns.dash.left > 0.25) yield* light(1);
      const quick = yield* until(() => ready('dash'), 0.85 - lit());
      if (quick) yield* step({ wide: 6, far: 8, on: 3.5 });
      legs('skirt');
      if (last()) { keys.tap('d_flourish'); yield* until(() => !burns(), 1.2); yield* plays.finish.run(); return; }
      if (quick) yield* until(() => lit() > 0.55 && duel.combat.nextCombo !== 2 && off() < 10, 0.75);      // a cut straight out of the step would be the thrust, too soon
      yield* light(2);
      yield* until(() => !burns() || lit() > 1.06, 0.6);
      if (burns()) { keys.tap('d_attack'); yield* wait(0.2); yield* until(() => !burns(), 0.5); }
      legs('close'); yield* until(() => dist() < 3.1, 0.6); legs('face', 2.3); yield* strikes(3);
    },
  };
  const riposte = function* () {
    M.threat = null;
    yield* wait(rng.float(0.12, 0.16));
    legs('close');
    keys.tap('d_attack'); yield* wait(last() ? 0.12 : 0.2);
    if (last()) {
      yield* until(() => act.id === 'thrust' && act.t > 0.16, 0.3);
      yield* plays.finish.run(); return;
    }
    legs('face', 2.3);
    if (rng.chance(ahead() > 2 ? 0.15 : 0.5)) { yield* until(() => act.id !== 'thrust' || act.t > 0.29, 0.5); yield* strikes(rng.pick([2, 3, 3])); }
    legs('orbit', 5.5);
    yield* wait(0.3);                           // nothing pressed: the hand carries the blade home by itself
  };
  /** The first stone is dealt with. As long as others circle his hand or fly, the blade stays up: a thrust now would meet them with the fingers. swept: he has just parried one. */
  const volley = function* (swept) {
    const stones = duel.foe.shards.list, more = () => stones.some((s) => s.state === 'rise' || s.state === 'orbit' || (s.state === 'fly' && !s.passed));
    const near = () => stones.some((s) => s.state === 'fly' && !s.passed && s.position.distanceTo(P.eye) < 2.6);
    let last = swept ? M.t : -999;               // the sweep of one parry takes along what comes within four tenths of a second
    if (swept) yield* wait(0.24);
    for (let i = secs(1.1); i > 0 && more(); i--) {
      if ((M.t - last) / HZ > 0.4 && (near() || (dist() < 5 && (M.t - last) / HZ > 0.44))) { last = M.t; keys.tap('d_parry'); }
      yield;
    }
    yield* wait(0.06);
  };
  /** The stone is going faster than a fight of a good minute has room for: s. Then he leaves out the cuts nobody asked for. */
  const ahead = () => { const e = foe(); return e ? (1 - e.health / e.maxHealth) * PACE - duel.fightT : 0; };
  /** Which answers fit an attack: [name, weight]. */
  function choices(th) {
    const d = dist(), D = ready('dash'), F = last();
    if (th.id === 'combo') return [['perfect', 3], ['guard', F ? 0 : 1.6], ['aside', D && !F ? 1 : 0]];
    if (th.id === 'dash') return [['perfect', 2.6], ['aside', D && !F ? 2 : 0]];
    if (th.id === 'shards') return F ? [['aside', D ? 2 : 0], ['over', 1]] : [['perfect', (d > 4 ? 2.6 : 1.2) * (M.sentBack ? 1 : 5)], ['aside', D ? 1.5 : 0], ['over', hurt() || !lanceOk() ? 0 : M.count.over ? 0.5 : 1]];
    return [['beam', 1]];
  }

  // ------------------------------------------------------------------ what he starts himself
  const ready = (k) => duel.combat.cooldowns[k].left <= 0;
  const calm = () => !M.threat;
  /** He wants to see the furnace once: in the middle of the fight he gives him the distance for it. */
  const waitingForFire = () => M.fire < 39.9 && duel.fightT > 38 && duel.fightT < 56 && !hurt() && !last();
  const plays = {
    ranged: { w: (d) => (d > 5.5 ? 1 : 0), *run() { legs('orbit', 7); yield* until(() => facing() < 4, 0.3); yield* strikes(3); yield* wait(0.2); } },
    melee: {
      w: (d) => (d < 4.2 ? 3 : d < 7 ? 1.4 : 0.4),
      *run() { legs('close'); if (!(yield* until(() => dist() < 3.2, 1.0))) return; legs('face', 2.3); yield* strikes(rng.pick(ahead() > 2 ? [2, 3] : [2, 3, 3, 3, 5])); legs('away'); yield* wait(0.3); },
    },
    /** Enough of the clinch: one step back into the hall, and from there with light or with the spear. */
    withdraw: {
      w: (d) => (d < 4.2 && ready('dash') && !waitingForFire() ? 2.1 : 0),
      *run() {
        if (!(yield* step({ far: 8.5, wide: 3 }))) return;
        const next = choose(['ranged', 'quickLance', 'airLance', 'fullLance', 'slide'].map((n) => [n, n === 'ranged' ? 0.8 : plays[n].w(Math.max(7.1, dist()))]));
        if (next) { mark(next); yield* plays[next].run(); }
      },
    },
    dashThrust: {
      w: (d) => (ready('dash') && d > 3.6 && d < 8 ? (waitingForFire() ? 0 : 2.4) : 0),       // the step is kept for the fire
      *run() {
        legs('close'); if (!(yield* until(() => facing() < 7, 0.35))) return;
        if (M.threat || dist() < 3.1 || dist() > 8.1) return;
        M.legs.mode = 'feet'; keys.feet(1, 0); yield;
        keys.tap('d_dash'); yield* wait(rng.float(0.085, 0.12)); keys.tap('d_attack'); yield* wait(0.3);
        legs('face', 2.3); if (last()) return;
        if (rng.chance(ahead() > 2 ? 0.3 : 0.65)) yield* strikes(rng.pick([2, 3]));
        legs('orbit', 5); yield* wait(0.25);
      },
    },
    dashLance: {
      w: (d) => (ready('dash') && d > 3 && lanceOk() && !waitingForFire() ? 0.9 : 0),
      *run() { if (!(yield* step({ wide: 4.2, far: 7 }))) return; legs('orbit', 8); yield* charge(rng.pick([0.6, 0.8, 1]), 1.3); yield* wait(0.25); },
    },
    airLance: {
      w: (d) => (d > 5 && P.grounded && lanceOk() ? 1.2 : 0),
      *run() { legs('orbit', 8); keys.tap('jump'); yield* wait(rng.float(0.08, 0.13)); yield* charge(rng.float(0.5, 0.85), 1.0); yield* wait(0.2); },
    },
    quickLance: {
      w: (d) => (d > 4.5 && (M.t - M.lanced) / HZ > 4 && risen() ? 1.5 : 0),
      *run() { legs('orbit', 8); if ((yield* charge(0, 0.6)) && rng.chance(0.4) && !last()) { yield* until(() => act.id !== 'lance_fire' || act.t > 0.28, 0.3); yield* charge(0, 0.5); } yield* wait(0.2); },
    },
    fullLance: { w: (d) => (d > 5.5 && lanceOk() ? 0.7 : 0), *run() { legs('orbit', 8.5); yield* charge(1, 1.6); yield* wait(0.25); } },
    tether: {
      w: (d) => (ready('tether') && d > 3 && d < 13 ? 1.2 : 0),
      *run() {
        legs('orbit', 6); if (!(yield* until(() => facing() < 5, 0.4))) return;
        keys.tap('d_tether'); if (!(yield* until(() => duel.tether.state === 'wrap', 0.7))) return;
        roomy(); legs('away');
        yield* wait(rng.float(1.1, 1.7));
        if (rng.chance(0.5) && ready('dash') && dist() < 8) yield* plays.dashThrust.run(); else if (lanceOk()) { keys.tap('d_tether'); yield* wait(0.1); yield* charge(rng.pick([0.7, 1]), 1.3); }
      },
    },
    slide: {
      w: (d) => (d > 7 && P.grounded ? 0.9 : 0),
      *run() { legs('close'); if (!(yield* until(() => P.sprinting && P.moveSpeed > 7.5, 0.7))) return; keys.tap('crouch'); yield* wait(0.12); yield* strikes(3); legs('orbit', 5); yield* wait(0.2); },
    },
    /** He gives ground and stands there, the blade playing in his hand, eyes on the foe: come, show me. Who stands still tempts the furnace (foe/brain.js). */
    distance: {
      w: () => 0,
      *run() { legs('face', 10.5); if (dist() < 4 && ready('dash')) yield* step({ far: 11, wide: 3 }); legs('face', 10.5); keys.tap('d_flourish'); yield* until(() => !waitingForFire(), rng.float(1.1, 1.6)); },
    },
    /** He is down on one knee: whatever the hand was doing, now it strikes. */
    punish: {
      w: () => 0,
      *run() {
        if (last()) { yield* plays.finish.run(); return; }
        const d = dist();
        if (d > 3.3 && d < 8.1 && ready('dash') && off() < 14) { M.legs.mode = 'feet'; keys.feet(1, 0); keys.tap('d_dash'); yield* wait(0.1); keys.tap('d_attack'); yield* wait(0.3); } else if (d > 3.3) { legs('close'); yield* strikes(1); yield* until(() => dist() < 3.2, 0.5); }
        legs('face', 2.5);
        while (M.foeDown > 0.1 && foe() && !last()) yield* strikes(1);
        legs('orbit', 5); yield* wait(0.15);
      },
    },
    /** The last blow: all seven runes, and he in the middle of the ring. He charges on the way to four metres: far enough for a spear. */
    finish: {
      w: () => 0,
      *run() {
        const e = foe(); if (!e) return;
        // on his knees within arm's reach, with a little life to spare: one more cut, and then the spear
        if (M.foeDown > 0.25 && dist() < 3.2 && e.health > 62 && duel.combat.nextCombo !== 2) { legs('face', 2.4); keys.tap('d_attack'); yield* until(() => /^slash/.test(act.id) && act.t > 0.12, 0.3); }
        legs('face', 4.2);                      // near enough to see him break
        yield* until(() => ['idle', 'flourish'].includes(act.id) || act.t > 0.16, 0.35);
        yield* charge(1, 2.2);
      },
    },
    /** Badly hurt: ground between them, and only what comes is answered. */
    breathe: { w: () => 0, *run() { roomy(); legs('orbit', 10); yield* wait(rng.float(0.9, 1.4)); if (dist() > 6 && rng.chance(0.4)) yield* strikes(3); } },
    flourish: {
      w: (d) => (d > 5.5 ? 1.6 : 0),
      *run() { legs('orbit', 8); keys.tap('d_flourish'); yield* wait(rng.float(0.5, 0.75)); },
    },
  };
  /** Weigh by the moment and by novelty, then draw. */
  function choose(list) {
    let sum = 0;
    const w = list.map(([name, k]) => { const seen = M.count[name] || 0, ago = (M.t - (M.last[name] === undefined ? -9999 : M.last[name])) / HZ; const x = k <= 0 ? 0 : k * (seen === 0 ? 2.2 + M.t / HZ / 4 : /* what he has not shown yet itches more and more */ 1 / (0.7 + 0.3 * seen)) * clamp(ago / 9, 0.12, 1); sum += x; return x; });
    if (sum <= 0) return null;
    let r = rng.float(0, sum);
    for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0 && w[i] > 0) return list[i][0]; }
    return null;
  }
  function mark(name) { M.count[name] = (M.count[name] || 0) + 1; M.last[name] = M.t; M.name = name; note('does', { name, dist: +dist().toFixed(1) }); }

  /**
   * The hand has been empty for a while. Something small that can be broken off at once: a beat of the dance (light
   * across the hall, steel when he is near), or a figure with the blade when there is time to breathe.
   */
  function fill() {
    const th = M.threat, d = dist(), left = th ? due(th) : 9;
    if (th && (left < 0.42 || th.id === 'beam')) return false;          // now he waits for it, blade ready
    if (last()) { if (d < 4 || th) return false; keys.tap('d_flourish'); return true; }
    const quiet = !th && d > 4.6 && (M.t - (M.last.figure === undefined ? -9999 : M.last.figure)) / HZ > 5;
    if (quiet || waitingForFire() && d > 7) { M.last.figure = M.t; keys.tap('d_flourish'); } else keys.tap('d_attack');
    return true;
  }

  /** The hall is quiet yet: a breath, then he walks up to him, one figure with the blade on the way, and the point comes to rest on him. */
  const opening = function* () {
    legs('dir'); M.legs.x = 0; M.legs.z = 0;
    yield* wait(rng.float(0.35, 0.5));
    keys.tap('d_flourish'); legs('close');
    yield* wait(0.55);
    yield* until(() => duel.state === 'fight', 4);
    yield* wait(rng.float(0.05, 0.25));
  };
  /** The whole man. */
  const life = function* () {
    if (duel.state !== 'fight') yield* opening();
    while (true) {
      const e = foe();
      if (!e) { yield; continue; }
      const d = dist();
      let pick;
      if (last()) pick = 'finish';
      else if (hurt() && calm() && rng.chance(P.health < 35 ? 1 : 0.75)) pick = 'breathe';
      else if (waitingForFire() && calm() && (d > 4 || ready('dash')) && rng.chance(0.8)) pick = 'distance';
      else pick = choose(Object.entries(plays).map(([n, p]) => [n, p.w(d)]));
      if (!pick) { legs('orbit', 4); yield* wait(0.1); continue; }
      mark(pick);
      yield* plays[pick].run();
      letGo(); if (M.legs.mode !== 'orbit') legs('orbit', rng.float(4.5, 8));
      // he watches him for a moment before the next idea; the hand carries the blade home by itself
      yield* wait(rng.float(0.1, 0.35));
    }
  };
  function letGo() { if (act.id === 'lance_aim' && !(M.shot && M.shot.fired)) keys.lower(); else keys.letGo(['d_attack', 'd_aim']); M.precise = 0; M.shot = null; if (M.legs.mode === 'feet') legs('orbit', 5.5); }

  // ------------------------------------------------------------------ he hears and feels
  ctx.events.on(DEV.FOE, (p) => {
    if (!M.on) return;
    if (p.phase === 'tell') hear('tell', { attack: p.attack, t: duel.simT, d: dist() });
    else if (p.phase === 'end') hear('end', { attack: p.attack, cut: !!p.cut });
    else if (p.phase === 'launch' && p.attack === 'dash') hear('launch', { t: duel.simT, d: p.duration }, true);
    else if (p.phase === 'stagger') hear('stagger', {}, true);
    if (p.phase === 'strike' && p.attack === 'beam') M.fire = duel.fightT;
  });
  // his own feet need no eyes: he knows where a step takes him while he is still on the way
  ctx.events.on(DEV.DASH, (p) => { if (M.on && p.to) M.ahead = { p: V(p.to.x, P.eye.y, p.to.z), until: M.t + 19 }; });

  return Object.assign(M, {
    on: false,
    reset() {
      hand.reset(); keys.reset(); inbox.length = 0; past.length = 0; trail.length = 0; pace.set(0, 0, 0); lean.set(0, 1.3, 0);
      Object.assign(M, { cur: null, name: '', count: {}, last: {}, t: 0, precise: 0, wanderT: 0, threat: null, lanced: -9999, handled: -1, done: 0, foeDown: 0, fell: false, fellAt: -9999, shot: null, ahead: null, him: null, idle: 0, patience: 0.4, fire: 0, turned: 0, sentBack: 0, legs: { mode: 'orbit', want: 5, side: rng.sign(), flip: 1.5, rest: 0, x: 0, z: 0 } });
      M.wander.set(0, 0, 0); M.drift.set(0, 0, 0);
      M.cur = life(); M.kind = 'life';
    },
    dist, facing, off,
    /** One tick: senses, mind, legs, hands. s: script api of engine/input.js. */
    tick(s) {
      const dt = 1 / HZ;
      M.t++;
      past.push(dist()); if (past.length > LAG) past.shift();
      watchHim();
      for (let i = 0; i < inbox.length; i++) if (inbox[i].at <= M.t) learn(inbox.splice(i--, 1)[0]);
      M.foeDown = Math.max(0, M.foeDown - ctx.time.dt);
      if ((M.wanderT -= dt) <= 0) { M.wanderT = rng.float(0.9, 1.9); M.wander.set(rng.gauss() * 0.8 * DEG, rng.gauss() * 0.6 * DEG, 0); }
      M.drift.lerp(M.wander, 0.012);
      const live = duel.active && P.alive && duel.state !== 'lost';
      if (!live) { keys.reset(); s.clear(); return; }
      if (duel.state === 'won' || !foe()) { after(s); return; }
      if (M.shot && act.id === 'lance_aim') M.shot.on = off() <= ring() ? M.shot.on + 1 : 0;
      const th = M.threat;
      // he goes down: whatever the hand is at, now it strikes. Only a shot that is nearly ready leaves first
      if (M.fell && !(M.shot && act.id === 'lance_aim' && act.charge > 0.4)) { M.fell = false; if (M.name !== 'punish' && M.foeDown > 0.3) { letGo(); mark('punish'); M.cur = plays.punish.run(); M.kind = 'answer'; } }
      if (th && th.serial !== M.handled && !inTime(th)) {
        M.handled = th.serial;
        if (M.shot && act.id === 'lance_aim' && M.shot.on >= 6 && act.charge > 0.3 && !last()) M.shot.fired = true;     // the trigger, not the rest: he is in the ring
        const pick = choose(choices(th));
        letGo(); mark(pick); M.cur = answer[pick](th); M.kind = 'answer';
      }
      if (M.cur.next().done) { letGo(); M.cur = life(); M.kind = 'life'; }
      M.idle = act.id === 'idle' && duel.state === 'fight' ? M.idle + dt : 0;
      if (M.idle > (th && due(th) < 0.85 ? 0.05 : M.patience) && !keys.busy && fill()) { M.idle = 0; M.patience = rng.float(IDLE[0], IDLE[1]); }
      walk(dt);
      hand.look(s, goal(), { precise: M.precise, k: handPace() });
      M.turned = (M.turned + hand.state.turn * dt) * Math.exp(-dt / 0.33);
      // hand.look only moves the mouse; the keys go last because write() clears the script state
      keys.write(s);
    },
  });

  /** The shot can still leave before the blow comes, and leave time for an answer: into the teeth of it. */
  function inTime(th) {
    if (!M.shot || act.id !== 'lance_aim' || th.id === 'beam') return false;
    return due(th) - Math.max(0, M.shot.want - act.charge) * duel.MOVES.lance_aim.chargeTime - 0.1 > 0.2;
  }
  /** Time runs slower: so does the hand. Behind the sight that slowness is his gain, there he keeps half of his own pace. */
  function handPace() { const k = ctx.time.slow; return M.precise > 0.5 ? Math.max(k, 0.65) : Math.max(0.2, k); }

  /** It is over: he does not take his eyes off him while he breaks, comes to a stop, and lets the hand do the honours. */
  function after(s) {
    // after the shot that felled him the finger stays on the trigger until he has come apart: a hand let go would start to play with the sword (motion/links.js)
    const frozen = act.id === 'lance_fire' && duel.state !== 'won';
    keys.letGo(['d_aim', 'forward', 'back', 'left', 'right', ...(frozen ? [] : ['d_attack'])]);
    if (frozen) keys.down('d_attack');
    M.precise = 0; M.shot = null; M.ahead = null; M.him = null;
    const e = duel.foe.enemy;
    let g = null;
    if (e && duel.state !== 'won') g = goal();
    else if (e) {
      // what is left of him lies where he fell
      const dx = e.position.x - P.eye.x, dz = e.position.z - P.eye.z, d = Math.max(2.5, Math.hypot(dx, dz));
      g = { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(-0.55, d) };
    }
    hand.look(s, g, { precise: duel.state === 'won' ? 0 : 0.7, k: duel.state === 'won' ? 1 : Math.max(0.8, handPace()), haste: duel.state === 'won' ? 3.2 : 17, most: duel.state === 'won' ? 0.7 : 2.4 });
    keys.write(s);
  }
}
