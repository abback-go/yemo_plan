// OWNER: duel/bot. What the demonstration player wants, second by second.
//
// He sees the fight like a person: every announcement of the foe reaches him REACT ticks late, he
// knows the length of each attack by heart but his timing scatters by some hundredths of a second,
// and he never presses two things at once. Tactics are generators: each `yield` is one tick, and an
// exchange that is broken off (a blow is coming) simply lets go of its keys.
//
// To show everything, each tactic is weighed by what the moment allows AND by how long it has not
// been seen. Nothing is staged: he plays the same game with the same keys, and he can lose.
import * as THREE from 'three';
import { DEV } from '../events.js';
import { wrapA } from '../../ai/kit/rig.js';
import { createHand, createKeys, LAG } from './hand.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HZ = 120, DEG = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const REACT = [22, 31];                 // ticks: 183 .. 258 ms from an event to the first finger
/** From the leap of the dash to its cut, by the distance he leaps from: learnt, like the rhythm of the string. */
const DASH_TELL = 0.55, DASH_FLY = [[2.5, 0.1], [4, 0.14], [5, 0.21], [6, 0.28], [7, 0.35], [8, 0.41], [14, 0.41]];
const STRING_AT = [0.43, 0.83, 1.35];

export function createMind(ctx, duel, rng, note) {
  const P = ctx.player, act = duel.act;
  const hand = createHand(ctx, rng), keys = createKeys(rng);
  const M = {
    hand, keys, now: null, cur: null, name: '', count: {}, last: {}, t: 0,
    legs: { mode: 'orbit', want: 5, side: 1, flip: 1.5, x: 0, z: 0 }, gaze: 'foe', precise: 0, wander: V(), wanderT: 0,
    threat: null, lanced: -9999, handled: -1, done: 0, open: 0, foeDown: 0,
  };
  const inbox = [];                             // events on their way to his mind
  const foe = () => (duel.foe.enemy && duel.foe.enemy.alive && !duel.foe.dying ? duel.foe.enemy : null);
  const dist = () => { const e = foe(); return e ? Math.hypot(e.position.x - P.position.x, e.position.z - P.position.z) : 99; };
  const past = [];                              // distance as he saw it, LAG ticks ago
  const seenDist = () => past[0] === undefined ? dist() : past[0];
  const facing = () => { const g = goal(); return g ? Math.hypot(wrapA(g.yaw - P.yaw), g.pitch - P.pitch) / DEG : 0; };
  const secs = (s) => Math.max(1, Math.round(s * HZ));

  // ------------------------------------------------------------------ senses
  function goal() {
    const e = duel.foe.enemy;
    if (!e || !M.gaze) return null;
    if (M.gaze !== 'foe') return M.gaze;
    // breast height, a hand's breadth beside the middle, never the same spot for long
    const c = e.getAimPoint(V()), k = 1 - 0.85 * M.precise;
    c.y += (0.12 + M.wander.y) * k; c.x += M.wander.x * k; c.z += M.wander.z * k;
    const dx = c.x - P.eye.x, dy = c.y - P.eye.y, dz = c.z - P.eye.z;
    return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.max(0.6, Math.hypot(dx, dz))) };
  }
  /** Something happened: he will know in a moment. fast: he was waiting for it (0.12 .. 0.17 s). */
  function hear(kind, p, fast = false) { inbox.push({ at: M.t + (fast ? rng.int(14, 20) : rng.int(REACT[0], REACT[1])), born: M.t, kind, p }); }
  function learn(m) {
    if (m.kind === 'tell') {
      M.threat = { id: m.p.attack, serial: ++M.done, t0: m.p.t, d: m.p.d, hit: 0 };
      note('sees', { attack: m.p.attack, react: m.at - m.born });
    } else if (m.kind === 'end') { if (M.threat && M.threat.id === m.p.attack) M.threat = null; M.open = m.p.cut ? 0.9 : 0.65; }
    else if (m.kind === 'stagger') { M.threat = null; M.foeDown = 1.05; }
  }

  // ------------------------------------------------------------------ legs
  function walk(dt) {
    const L = M.legs, e = duel.foe.enemy;
    let x = 0, z = 0;
    if (L.mode === 'dir') { x = L.x; z = L.z; }
    else if (L.mode !== 'stand' && e) {
      const dx = e.position.x - P.position.x, dz = e.position.z - P.position.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
      L.flip -= dt;
      const sx = -uz * L.side, sz = ux * L.side;
      if (duel.arena.room(P.position, sx, sz) < 1.7) { L.side *= -1; L.flip = rng.float(1.2, 2.4); }
      else if (L.flip <= 0) { L.flip = rng.float(0.9, 2.4); if (rng.chance(0.6)) L.side *= -1; }
      const r = L.mode === 'close' ? 1 : L.mode === 'away' ? -1 : clamp((d - L.want) * 0.9, -1, 1), t = L.mode === 'close' ? 0.25 : L.mode === 'away' ? 0.55 : 0.9;
      const back = r < 0 && duel.arena.room(P.position, -ux, -uz) < 1.4 ? 0 : r;
      x = ux * back - uz * L.side * t; z = uz * back + ux * L.side * t;
    }
    const s = Math.sin(P.yaw), c = Math.cos(P.yaw), f = -x * s - z * c, r = x * c - z * s, l = Math.hypot(f, r);
    const on = (v) => l > 0.12 && v / l > 0.36;
    keys.lean('forward', on(f)); keys.lean('back', on(-f)); keys.lean('right', on(r)); keys.lean('left', on(-r));
  }
  const legs = (mode, want = M.legs.want) => { M.legs.mode = mode; M.legs.want = want; };
  /** Pick the side with more room. */
  function roomy() { const e = foe(); if (!e) return; const dx = e.position.x - P.position.x, dz = e.position.z - P.position.z, d = Math.hypot(dx, dz) || 1; M.legs.side = duel.arena.room(P.position, -dz / d, dx / d) >= duel.arena.room(P.position, dz / d, -dx / d) ? 1 : -1; M.legs.flip = 1.2; }

  // ------------------------------------------------------------------ building blocks
  const wait = function* (s) { for (let i = secs(s); i > 0; i--) yield; };
  /** Until cond or the time is up; true when cond came. */
  const until = function* (cond, s) { for (let i = secs(s); i > 0; i--) { if (cond()) return true; yield; } return cond(); };
  const free = () => ['idle', 'flourish', 'hurt', 'salute'].includes(act.id);
  /** The next beat of the dance: pressed when the hand feels the last one land. */
  const strikes = function* (n, first = 0) {
    for (let i = 0; i < n; i++) {
      if (!foe()) return;
      keys.tap('d_attack');
      yield* wait((act.id === 'thrust' && i ? 0.32 : 0.185) + rng.float(0, 0.03));
      if (i === n - 1) yield* until(() => act.t > 0.12 || free(), 0.3);
    }
    void first;
  };
  /** The sight goes up now and then, not after every step aside: a fight through a ring is a dull fight. */
  const lanceOk = () => (M.t - (M.lanced ?? -9999)) / HZ > 6.5 && !last();
  /** One more good blow and he falls: that one is struck with the blade, face to face. */
  const last = () => { const e = foe(); return !!e && e.health < 520; };
  const charge = function* (want, max) {
    if (!lanceOk()) {
      const d = dist();
      if (d > 3.6 && d < 8 && ready('dash')) { yield* plays.dashThrust.run(); return; }
      if (d < 5.5) { legs('close'); yield* until(() => dist() < 3.2, 0.5); legs('orbit', 2.3); }
      yield* strikes(rng.pick([3, 3, 4])); return;
    }
    M.lanced = M.t;
    M.precise = 1; keys.down('d_aim');
    yield* wait(rng.float(0.1, 0.16));
    keys.down('d_attack');
    yield* until(() => act.id === 'lance_aim' && act.charge >= want && facing() < 2.2, max);
    yield* until(() => facing() < 1.5, 0.45);                   // the finger waits for the eye
    keys.up('d_attack');
    yield* wait(rng.float(0.08, 0.13));
    keys.up('d_aim');
    M.precise = 0;
    yield* wait(0.12);
  };

  // ------------------------------------------------------------------ answers to a blow
  /** Seconds of action time until the blow of this threat lands (as he believes). */
  function due(th) {
    const t = duel.simT - th.t0;
    if (th.id === 'combo') return STRING_AT[th.hit] - t;
    if (th.id === 'dash') {
      if (t < DASH_TELL) th.d = seenDist();                         // where he will leap from: as far as he is now
      let k = DASH_FLY.length - 2; while (k > 0 && th.d < DASH_FLY[k][0]) k--;
      const [a, b] = [DASH_FLY[k], DASH_FLY[k + 1]];
      return DASH_TELL + a[1] + (b[1] - a[1]) * clamp((th.d - a[0]) / (b[0] - a[0]), 0, 1) - t;
    }
    if (th.id === 'shards') return 0.6 + Math.max(0, dist() - 1.2) / 38 - t;
    return 0.9 - t;
  }
  /** Badly hurt he stops fishing for the perfect moment: earlier, in the middle of the whole window. */
  const hurt = () => P.health < 52;
  /** Press so that the blow comes `lead` seconds later. A practised hand: scatter 25 ms. */
  const parryAt = function* (th, lead) {
    if (hurt()) lead = Math.max(lead, 0.1);
    const slip = clamp(rng.gauss() * 0.024, -0.05, 0.05);
    yield* until(() => due(th) <= lead + slip || M.threat !== th, 1.6);
    if (M.threat !== th) return 'gone';
    const n0 = duel.tally.parries, p0 = duel.tally.perfect, h0 = duel.tally.hurt;
    keys.tap('d_parry');
    yield* until(() => duel.tally.parries > n0 || duel.tally.hurt > h0, 0.32);
    return duel.tally.perfect > p0 ? 'perfect' : duel.tally.parries > n0 ? 'parry' : duel.tally.hurt > h0 ? 'hit' : 'none';
  };
  const answer = {
    /** Turn it aside with the edge, then through the opening. */
    *perfect(th) {
      legs('orbit', th.id === 'combo' ? 2.6 : dist());              // he does not run into it: sideways only
      // three stones at a man who keeps walking pass behind his back: he plants his feet and takes the first with the edge
      if (th.id === 'shards') { yield* until(() => due(th) <= 0.3 || M.threat !== th, 1.4); legs('stand'); }
      const lead = th.id === 'shards' ? 0.05 : 0.058;
      let r = yield* parryAt(th, lead);
      while (th.id === 'combo' && r !== 'perfect' && M.threat === th && th.hit < 2) { th.hit++; r = yield* parryAt(th, lead); }
      if (r === 'perfect' && th.id !== 'shards') yield* riposte();
      else if (r === 'perfect') { M.threat = null; yield* wait(0.36); if (rng.chance(0.6) && ready('dash')) yield* plays.dashThrust.run(); }
    },
    /** Hold the string off blow by blow, the last one with the edge. */
    *guard(th) {
      legs('orbit', 2.8);
      for (; th.hit < 3 && M.threat === th; th.hit++) { const r = yield* parryAt(th, th.hit < 2 ? 0.15 : 0.058); if (r === 'perfect') { yield* riposte(); return; } }
      yield* wait(0.08);
      if (dist() < 3.4) yield* strikes(3);
    },
    /** Straight through him while the blade falls, turn, and the light finds his back. */
    *through(th) {
      // he lets a leap come to him (walking into it would bring the blow forward), and goes under it at the last moment
      if (th.id === 'dash') { legs('orbit', dist()); yield* until(() => due(th) <= 0.13 || M.threat !== th, 1.4); }
      legs('close');
      yield* until(() => due(th) <= 0.08 || M.threat !== th, 1.4);
      if (!ready('dash')) { yield* answer.perfect(th); return; }
      keys.tap('d_dash');
      yield* wait(0.17);
      if (rng.chance(0.55)) { legs('orbit', 2.4); yield* until(() => facing() < 14, 0.5); keys.tap('d_attack'); yield* wait(0.34); if (dist() < 3.6) yield* strikes(2); return; }
      legs('away');
      yield* charge(rng.float(0.5, 0.8), 1.0);
    },
    /** Out of the way, sideways, and answer from there. */
    *aside(th) {
      legs('orbit', th.id === 'beam' ? 4.5 : 6); roomy();          // the beam turns slowly: close to him he outruns it
      yield* until(() => due(th) <= (th.id === 'beam' ? 0.02 : 0.06) || M.threat !== th, 1.6);
      keys.lean('forward', false);
      if (ready('dash')) keys.tap('d_dash');
      yield* wait(0.2);
      if (th.id === 'beam') { M.legs.flip = 3; yield* until(() => M.threat !== th, 1.5); if (ready('dash') && dist() > 3.4) yield* plays.dashThrust.run(); return; }
      if (rng.chance(0.5) && dist() < 5) { legs('close'); keys.tap('d_attack'); yield* wait(0.36); legs('orbit', 2.4); yield* strikes(rng.pick([2, 3])); } else yield* charge(rng.float(0.45, 0.95), 1.1);
    },
    /** Run along the hall across his line, low, and never stop hitting. */
    *run(th) {
      const e = foe(); if (!e) return;
      roomy();
      legs('orbit', th.id === 'beam' ? 4.5 : dist()); M.legs.flip = 3;
      yield* until(() => due(th) <= 0.1 || M.threat !== th, 1.4);
      if (th.id === 'beam' && ready('dash')) keys.tap('d_dash');
      yield* wait(th.id === 'beam' ? 0.24 : 0.46);                  // a blow roots the feet: not before the third stone is past
      yield* strikes(3);
      yield* until(() => M.threat !== th, 0.7);
    },
    /** Over it: up, and the hall slows down for a shot from the air. */
    *over(th) {
      legs('orbit', 8); roomy();
      yield* until(() => due(th) <= 0.16 || M.threat !== th, 1.4);
      keys.tap('jump'); yield* wait(0.1);
      yield* charge(rng.float(0.5, 0.75), 0.8);
    },
  };
  const riposte = function* () {
    M.threat = null;
    yield* wait(rng.float(0.13, 0.19));
    legs('close');
    keys.tap('d_attack'); yield* wait(0.2);
    if (rng.chance(0.7)) { yield* until(() => act.id !== 'thrust' || act.t > 0.29, 0.5); yield* strikes(rng.pick([2, 3, 3])); }
    legs('orbit', 6);
    yield* wait(0.45);                          // nothing pressed: the hand carries the blade home by itself
  };
  /** Which answers fit an attack: [name, weight]. */
  function choices(th) {
    const d = dist(), D = ready('dash');
    if (th.id === 'combo') return [['perfect', 3], ['guard', 1.6], ['through', D && !hurt() ? 1.5 : 0], ['aside', D ? 0.9 : 0]];
    if (th.id === 'dash') return [['perfect', 3], ['aside', D ? 1.6 : 0], ['through', D ? 0.6 : 0]];
    if (th.id === 'shards') return [['perfect', d > 4 ? 2.6 : 1], ['run', hurt() ? 0 : 1], ['over', hurt() ? 0 : 0.8]];
    return [['aside', D || hurt() ? 2 : 0], ['run', hurt() ? 0 : 1.6]];
  }

  // ------------------------------------------------------------------ what he starts himself
  const ready = (k) => duel.combat.cooldowns[k].left <= 0;
  const calm = () => !M.threat;
  const plays = {
    ranged: { w: (d) => (d > 5.5 && !last() ? 1 : 0), *run() { legs('orbit', 7); yield* until(() => facing() < 4, 0.3); yield* strikes(3); yield* wait(0.35); } },
    melee: {
      w: (d) => (d < 4.2 ? 3 : d < 7 ? 1.4 : 0.4),
      *run() { legs('close'); if (!(yield* until(() => dist() < 3.2, 1.0))) return; legs('orbit', 2.3); yield* strikes(rng.pick([3, 3, 5, 6])); legs('away'); yield* wait(0.42); },
    },
    dashThrust: {
      w: (d) => (ready('dash') && d > 3.6 && d < 8 ? 2.4 : 0),
      *run() {
        legs('close'); if (!(yield* until(() => facing() < 6 && P.velocity.lengthSq() > 9, 0.4))) return;
        keys.lean('left', false); keys.lean('right', false); keys.down('forward');
        keys.tap('d_dash'); yield* wait(rng.float(0.085, 0.12)); keys.tap('d_attack'); yield* wait(0.3); keys.up('forward');
        if (rng.chance(0.55)) { legs('orbit', 2.4); yield* strikes(rng.pick([2, 3])); }
        legs('orbit', 5); yield* wait(0.45);
      },
    },
    passTurn: {
      w: (d) => (ready('dash') && d < 2.9 ? 1.2 : 0),
      *run() { legs('close'); yield* wait(0.08); keys.tap('d_dash'); yield* wait(0.18); legs('away'); yield* charge(rng.float(0.55, 1), 1.15); },
    },
    dashLance: {
      w: (d) => (ready('dash') && d > 3.5 && lanceOk() ? 0.8 : 0),
      *run() { roomy(); legs('orbit', 8); yield* wait(0.1); keys.tap('d_dash'); yield* wait(0.2); yield* charge(rng.float(0.6, 1), 1.2); yield* wait(0.4); },
    },
    airLance: {
      w: (d) => (d > 5 && P.grounded && lanceOk() ? 0.7 : 0),
      *run() { legs('orbit', 8); keys.tap('jump'); yield* wait(rng.float(0.1, 0.16)); yield* charge(rng.float(0.5, 0.85), 1.0); yield* wait(0.3); },
    },
    quickLance: {
      w: (d) => (d > 4.5 && (M.t - M.lanced) / HZ > 4 && !last() ? 1.1 : 0),
      *run() { legs('orbit', 8); M.lanced = M.t; M.precise = 1; keys.down('d_aim'); yield* wait(0.24); yield* until(() => facing() < 1.8, 0.35); keys.tap('d_attack'); yield* wait(0.16); if (rng.chance(0.45)) { yield* until(() => act.id === 'lance_aim' && act.aim01 > 0.8 && facing() < 1.8, 0.6); keys.tap('d_attack'); yield* wait(0.14); } keys.up('d_aim'); M.precise = 0; yield* wait(0.45); },
    },
    fullLance: { w: (d) => (d > 7 && lanceOk() ? 0.5 : 0), *run() { legs('orbit', 9); yield* charge(1, 1.5); yield* wait(0.5); } },
    tether: {
      w: (d) => (ready('tether') && d > 3 && d < 13 ? 1.2 : 0),
      *run() {
        legs('orbit', 6); if (!(yield* until(() => facing() < 5, 0.4))) return;
        keys.tap('d_tether'); if (!(yield* until(() => duel.tether.state === 'wrap', 0.7))) return;
        roomy(); M.legs.flip = 2; legs('away');
        yield* wait(rng.float(1.2, 1.9));
        if (rng.chance(0.5) && ready('dash')) yield* plays.dashThrust.run(); else { keys.tap('d_tether'); yield* wait(0.12); yield* charge(rng.float(0.6, 1), 1.2); }
      },
    },
    slide: {
      w: (d) => (d > 7 && P.grounded ? 0.9 : 0),
      *run() { legs('close'); if (!(yield* until(() => P.sprinting && P.moveSpeed > 7.5, 0.7))) return; keys.tap('crouch'); yield* wait(0.12); yield* strikes(3); legs('orbit', 5); yield* wait(0.3); },
    },
    /** He is down on one knee within reach. */
    barrage: { w: () => 0, *run() { legs('close'); yield* until(() => dist() < 2.9, 0.6); legs('orbit', 2.6); yield* strikes(6); legs('away'); yield* wait(0.35); } },
    /** Badly hurt: ground between them, and only what comes is answered. */
    breathe: { w: () => 0, *run() { roomy(); legs('orbit', 10); yield* wait(rng.float(0.9, 1.4)); if (dist() > 6 && rng.chance(0.4)) yield* strikes(3); } },
    flourish: {
      w: (d) => (d > 5.5 || M.foeDown > 0.6 ? 1.3 : 0),
      *run() { legs('orbit', 8); keys.tap('d_flourish'); yield* wait(rng.float(0.55, 0.85)); },
    },
  };
  /** Weigh by the moment and by novelty, then draw. */
  function choose(list) {
    let sum = 0;
    const w = list.map(([name, k]) => { const seen = M.count[name] || 0, ago = (M.t - (M.last[name] === undefined ? -9999 : M.last[name])) / HZ; const x = k <= 0 ? 0 : k * (seen === 0 ? 2.2 + M.t / HZ / 10 : /* what he has not shown yet itches more and more */ 1 / (0.7 + 0.3 * seen)) * clamp(ago / 9, 0.12, 1); sum += x; return x; });
    if (sum <= 0) return null;
    let r = rng.float(0, sum);
    for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0 && w[i] > 0) return list[i][0]; }
    return null;
  }
  function mark(name) { M.count[name] = (M.count[name] || 0) + 1; M.last[name] = M.t; M.name = name; note('does', { name, dist: +dist().toFixed(1) }); }

  /** The hall is quiet yet: a few steps, one figure with the blade, and the point comes to rest on him. */
  const opening = function* () {
    legs('dir'); M.legs.x = 0; M.legs.z = 0;
    yield* wait(rng.float(0.35, 0.5));
    keys.tap('d_flourish');
    yield* wait(0.55);
    legs('close'); keys.up('sprint');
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
      // guard broken, or on his last legs: the big one
      let pick;
      if (last() && calm()) pick = d > 3.6 && d < 8 && ready('dash') ? 'dashThrust' : 'melee';
      else if (M.foeDown > 0.7) pick = d > 2.6 && lanceOk() && rng.chance(0.6) ? 'fullLance' : d < 3.4 ? 'barrage' : ready('dash') && d < 8 ? 'dashThrust' : lanceOk() ? 'fullLance' : 'melee';
      else if (hurt() && calm() && rng.chance(P.health < 35 ? 1 : 0.75)) pick = 'breathe';
      else pick = choose(Object.entries(plays).map(([n, p]) => [n, p.w(d)]));
      if (!pick) { legs('orbit', 4); yield* wait(0.1); continue; }
      mark(pick);
      yield* plays[pick].run();
      letGo(); legs('orbit', rng.float(4, 8));
      // he watches him for a moment before the next idea; the hand carries the blade home by itself
      yield* wait((rng.float(0.2, 0.55) + (rng.chance(0.4) ? rng.float(0.2, 0.6) : 0)) * (M.foeDown > 0 ? 0.15 : 1));
    }
  };
  function letGo() { keys.letGo(['d_attack', 'd_aim']); M.precise = 0; if (M.gaze !== 'foe') M.gaze = 'foe'; }

  // ------------------------------------------------------------------ he hears and feels
  ctx.events.on(DEV.FOE, (p) => {
    if (!M.on) return;
    if (p.phase === 'tell') hear('tell', { attack: p.attack, t: duel.simT, d: dist() });
    else if (p.phase === 'end') hear('end', { attack: p.attack, cut: !!p.cut });
    else if (p.phase === 'stagger') hear('stagger', {});
  });

  return Object.assign(M, {
    on: false,
    reset() {
      hand.reset(); keys.reset(); inbox.length = 0; past.length = 0;
      Object.assign(M, { cur: null, name: '', count: {}, last: {}, t: 0, gaze: 'foe', precise: 0, wanderT: 0, threat: null, lanced: -9999, handled: -1, done: 0, open: 0, foeDown: 0, legs: { mode: 'orbit', want: 5, side: rng.sign(), flip: 1.5, x: 0, z: 0 } });
      M.wander.set(0, 0, 0);
      M.cur = life(); M.kind = 'life';
    },
    dist, facing,
    /** One tick: senses, mind, legs, hands. s: script api of engine/input.js. */
    tick(s) {
      const dt = 1 / HZ;
      M.t++;
      past.push(dist()); if (past.length > LAG) past.shift();
      for (let i = 0; i < inbox.length; i++) if (inbox[i].at <= M.t) learn(inbox.splice(i--, 1)[0]);
      M.open = Math.max(0, M.open - dt); M.foeDown = Math.max(0, M.foeDown - ctx.time.dt);
      if ((M.wanderT -= dt) <= 0) { M.wanderT = rng.float(0.5, 1.3); M.wander.set(rng.gauss() * 0.1, rng.gauss() * 0.09, rng.gauss() * 0.1); }
      const live = duel.active && P.alive && duel.state !== 'lost';
      if (!live) { keys.reset(); s.clear(); return; }
      if (duel.state === 'won' || !foe()) { after(s, dt); return; }
      const th = M.threat;
      if (th && th.serial !== M.handled) {
        M.handled = th.serial;
        const pick = choose(choices(th));
        letGo(); mark(pick); M.cur = answer[pick](th); M.kind = 'answer';
      }
      if (M.cur.next().done) { letGo(); M.cur = life(); M.kind = 'life'; }
      walk(dt);
      hand.look(s, goal(), M.precise);
      // hand.look only moves the mouse; the keys go last because write() clears the script state
      keys.write(s);
    },
  });

  /** It is over: come to a stop, look at what is left of him, and let the hand do the honours. */
  function after(s, dt) {
    keys.letGo(['d_attack', 'd_aim', 'forward', 'back', 'left', 'right']);
    M.precise = 0;
    const e = duel.foe.enemy;
    if (e) { const dx = e.position.x - P.eye.x, dz = e.position.z - P.eye.z, d = Math.max(2.5, Math.hypot(dx, dz)); hand.look(s, { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(-0.55, d) }, 0); } else hand.look(s, null);
    keys.write(s);
  }
}
