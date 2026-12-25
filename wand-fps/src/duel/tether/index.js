// OWNER: duel/tether. Twin binding 「쌍류 속박」 (DUEL.md §9): a blue stream from the left palm and a gold
// one from the point of the sword twist round each other, strike a moving foe on either side, wind
// round his trunk, the near arm and leg, and draw tight.
//
//   coil.js    the paths on the stone (bone-local)       strand.js  the free span: weave, string, drape round his arms
//   draw.js / shaders.js  one mesh, one program          this file  phases, load, events, light
//
// Phases (state):  idle -> reach (60 m/s) -> wrap (MOVES.tether.wrap) -> taut -> idle
// Stage 2 will add 'pull' and 'clash' between taut and idle; both names are taken, nothing else is.
// After release() / a break the state is idle at once (combat waits for that) while the streams still
// unravel for a third of a second.
//
// For other modules:
//   state, bound (wrap | taut), load 0..1 (also in act.strain while the act holds), t (s in the state)
//   cast(origin, direction, target | null), release(), snap() (the foe tears loose), reset()
//   turns(i)            how often strand i (0 blue, 1 gold) goes round him right now
//   eachWrapped(fn)     fn(strand, path, world point, outward normal, node) for every point on the stone (path.name: trunk|arm|leg)
//   pull(), clash()     stage 2, return false
import * as THREE from 'three';
import { DEV } from '../events.js';
import { MOVES } from '../moves.js';
import { buildFoeModel } from '../foe/index.js';
import { createLights } from '../fx/lights.js';
import { KIND as SHEET } from '../fx/shaders.js';
import { buildPaths, Frames, Solids } from './coil.js';
import { Strand, Pair, Drape } from './strand.js';
import { createDraw, KIND } from './draw.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const UP = V(0, 1, 0);

/** Drawn a breath deeper than the runes: bloom bleaches paler colours to the same white. */
const BLUE = [0.05, 0.27, 1.0], GOLD = [1.0, 0.43, 0.045], COL = [BLUE, GOLD];
/** The strands themselves: blue is a dark colour to the eye and needs more light to stand beside gold. */
const CORD = [BLUE.map((x) => x * 1.45), GOLD];
const FLY = { miss: 17, comet: 1.1 };                   // m a cast into the air reaches; m of bright strand behind a head: a frame or two, then the trail is a thread
const LET_GO = { unwind: 0.17, back: 0.15 };            // s: off the body, then home to the hands
const SNAP = 0.34, CUT = 0.16;                          // s: a break; streams dropped for another action
const LIFT = { fly: 0.024, open: 0.028, taut: 0.012 };  // m of air under the strand: while winding, extra right behind the head, drawn tight
const HAUL = { bite: [0.45, 0.28], tight: [1.6, 0.2], lead: 0.04, stop: 2.4, quiet: 1.35 };   // they win ground: m he is jerked toward the hands and s it takes, at the bite and when they are drawn tight; s his feet see of it in advance; m from the player where that ends; s from the bite in which he can announce nothing new
const ROOT = 0.09;                                      // m a strand reaches back into the hand it leaves
const SPIN = 1100;                                      // degrees per second the first touch slides over the stone at most: 13 cm in a picture
const LEAN = [-100, 120];                               // degrees the first touch may move from the edge of the trunk: toward his back (when he bows before the player), toward his front
const FORK = 322;                                       // degrees of the first turn at which the arm's branch leaves: below the breast, in front
const GOLD_HOT = [3.4, 1.7, 0.35], GOLD_THIN = [1.5, 0.62, 0.08];      // threads round the blade (HDR)
/** Spark colours per strand: at birth and dying. */
const spark = (o) => COL.map((c) => ({ color: c.map((x) => x * 6), end: c.map((x) => x * 1.5), ...o }));      // one per strand, made once
const SPARK = {
  cast: spark({ cone: 0.6, speed: [4, 13], life: [0.1, 0.26], width: 0.0035, drag: 4, gravity: 3, pre: 0.02 }),
  bite: spark({ cone: 1.2, speed: [2, 8], life: [0.12, 0.4], width: 0.004, drag: 2.6, pre: 0.02 }),
  rub: spark({ cone: 0.6, speed: [1, 4], life: [0.12, 0.42], width: 0.0036, drag: 2.2, pre: 0.015 }),
  head: spark({ cone: 0.9, speed: [1.5, 6], life: [0.1, 0.35], width: 0.0036, drag: 2.4, pre: 0.012 }),
};
/** Points of one strip: place, metres along it, strength, heat, and how much of a cord it is (0 light in the air .. 1 bound on the stone). */
const line = (n) => ({ P: Array.from({ length: n }, () => V()), S: new Float32Array(n), K: new Float32Array(n), H: new Float32Array(n), B: new Float32Array(n) });
const PEAK = 0.72;                                      // load from which the strain is felt as an event

export function createTether(ctx, duel) {
  const rng = ctx.rng('duel:tether');
  const { act, arms, clock } = duel;
  const def = MOVES.tether, DEG = Math.PI / 180;
  const S = {
    t: 0, target: null, show: 'none', showT: 0, cut: -1, gather: 0,
    flown: 0, dist: 1, turns: 1, run: 0, sunk: 0, near: 0.3, wide: 0, sag: 0, trail: 0, load: 0, peakT: 9, seed: 0, heat: 0, tight: 0, flash: 0, whirl: 0, fresh: true,
  };
  let state = 'idle', draw = null, lights = null, frames = null, solids = null;
  const pair = new Pair();
  const sides = [0, 1].map((i) => ({
    i, sign: i ? -1 : 1, string: new Strand(), drape: new Drape(), paths: null, psi: { trunk: 0, arm: 0, leg: 0 }, edge: 0, lean: 0, leanTo: 0, look: 0,
    from: V(), head: V(), touch: V(), arm0: V(), end: V(),
    ...line(420), n: 0, spanN: 0, arm: line(90), an: 0,
    tip: V(), tipDir: V(), armTip: V(), armTipDir: V(), tail: 0, wound: 0,
  }));
  const arcs = Array.from({ length: 6 }, () => ({ on: false, t: 0, life: 0.06, u: 0.5, du: 0, j: new Float32Array(10), seed: 0 }));
  const ARC = line(6), { P: AP, S: AS, K: AK, H: AH } = ARC;
  let arcT = 0;
  const a = V(), b = V(), c = V(), d = V(), e = V(), n0 = V(), mid = V(), lastC = V(), velC = V(), lastA = V(), half = V(), ray = { o: V(), d: V(0, 0, -1) };
  const drag = { m: 0, t: 1, dur: 1 };                           // the haul on its way: metres, share of its time gone, s

  const foeOf = () => (duel.foe.enemy && duel.foe.enemy.alive && !duel.foe.dying ? duel.foe.enemy : null);
  const live = () => state === 'wrap' || state === 'taut';
  const emit = (phase, p) => ctx.events.emit(DEV.TETHER, { phase, position: p.clone() });
  const lightK = () => 0.35 + 0.65 * duel.opts.flash;

  // ------------------------------------------------------------------ the body
  function readBody() { frames.read(S.target.rig); }
  /** Where strand i first meets the stone as seen from its hand, and the slower-moving starts of its arm and leg coils. */
  function contacts(s, dt) {
    const P = s.paths, F = frames, g = s.psi;
    const slew = (k, want, rate) => { g[k] = dt > 0 ? g[k] + clamp(want - g[k], -rate * dt, rate * dt) : want; };
    // he spins: the touch stays where it is in the air and slides over the stone as fast as the eye still follows. What is left is the strand's own way
    const edge = P.trunk.touch(F, s.from, g.trunk + s.lean), was = g.trunk;
    if (dt > 0) g.trunk += edge - s.edge;
    s.edge = edge; slew('trunk', way(s, edge, dt), 620);
    if (dt > 0) g.trunk = was + clamp(g.trunk - was, -SPIN * dt, SPIN * dt);
    P.trunk.at(F, Math.max(FORK, g.trunk + 8), LIFT.taut, a); slew('arm', P.arm.touch(F, a, g.arm), 1000);
    P.trunk.at(F, P.trunk.psi1, LIFT.taut, a); slew('leg', P.leg.touch(F, a, g.leg), 1000);
    P.trunk.at(F, g.trunk, liftNow(), s.touch);
  }
  /**
   * Seen from the hand the trunk's edge is mostly hidden by his arm and shoulder plate, and a strand sent there would have to
   * climb round them. So the first touch moves in from the edge toward his front until the way is clear (and up his back
   * when he is bent over at the player's feet): psi of the tangent in, psi of the touch out.
   */
  function way(s, tangent, dt) {
    if (dt === 0 || --s.look <= 0) {
      s.look = 5; solids.read(S.target.rig);
      const P = s.paths.trunk; let best = Infinity, pick = s.lean;
      for (let lean = LEAN[0]; lean <= LEAN[1]; lean += 20) {
        P.at(frames, clamp(tangent - lean, P.psi0 + P.step, P.psi1 - P.step), LIFT.fly, a); let deep = 0, hit = 0; const L = a.distanceTo(s.from), far = Math.min(1.6, L);
        for (let j = 1; j < 14; j++) { const t = 0.05 + (far - 0.05) * j / 14, k = solids.push(b.copy(a).lerp(s.from, t / L), LIFT.fly * 0.8); if (k > 0) { hit++; deep = Math.max(deep, k); } }
        const cost = deep + 0.012 * hit + 0.0006 * Math.abs(lean) + (dt === 0 ? 0 : 0.0007 * Math.abs(lean - s.lean));
        if (cost < best) { best = cost; pick = lean; }
      }
      s.leanTo = pick; if (dt === 0) s.lean = pick;
    }
    s.lean += clamp(s.leanTo - s.lean, -400 * dt, 400 * dt);
    return clamp(tangent - s.lean, s.paths.trunk.psi0 + s.paths.trunk.step, s.paths.trunk.psi1 - s.paths.trunk.step);
  }
  const liftNow = () => (state === 'taut' ? lerp(LIFT.fly, LIFT.taut, S.tight) : LIFT.fly);

  // ------------------------------------------------------------------ phases
  function hands() {
    const A = arms.anchors;
    if (S.cut >= 0) return;                               // dropped for another action: the ends stay where they were let go
    sides[0].from.copy(A.palmL); sides[1].from.lerpVectors(A.tip, A.base, S.sunk);
  }
  function setState(s) { state = s; S.t = 0; }

  function cast(origin, direction, target) {
    clear();
    S.target = target || null; S.show = 'live'; setState('reach');
    ray.o.copy(origin); ray.d.copy(direction).normalize();
    S.seed = rng.next(); S.heat = 1; S.flash = 1; S.trail = 1;
    hands();
    for (const s of sides) { s.string.reset(); s.drape.reset(); }
    frames.reset();
    if (S.target) { readBody(); for (const s of sides) { s.psi.trunk = s.psi.arm = s.psi.leg = 0; contacts(s, 0); contacts(s, 0); } }
    else {
      const h = ctx.physics.raycast(ray.o, ray.d, FLY.miss, { team: 'player' }), reach = h ? Math.max(1.5, h.distance - 0.15) : FLY.miss;
      const r = a.crossVectors(ray.d, UP).normalize();
      for (const s of sides) s.touch.copy(ray.o).addScaledVector(ray.d, reach).addScaledVector(r, -0.22 * s.sign);
    }
    S.dist = Math.max(0.5, (sides[0].from.distanceTo(sides[0].touch) + sides[1].from.distanceTo(sides[1].touch)) / 2); S.flown = 0;
    S.turns = S.dist < 3.2 ? 0 : clamp(1 + 0.12 * (S.dist - 4.5), 1, 2.2);
    Object.assign(S, shapeOf('reach', S.dist));
    lay(); wayOut();
    mid.addVectors(sides[0].from, sides[1].from).multiplyScalar(0.5);
    emit('cast', mid);
    for (const s of sides) { s.head.copy(s.from); air(s, 0.06, a).sub(s.from).normalize(); duel.fx.sparks.spawn(s.from, a, 7, SPARK.cast[s.i]); }
  }

  /** What the pair looks like in the air in each phase, L metres long: { wide, sag, near }. Under arm's reach of him it is two plain strands. */
  function shapeOf(phase, L) {
    const room = smooth(1.7, 5.5, L);
    if (phase === 'reach') return { wide: 0.02 + 0.085 * room, sag: clamp(0.14 * (L - 0.9), 0.03, 0.7), near: 0.3 };
    if (phase === 'wrap') return { wide: lerp(0.105, 0.04, S.run) * room, sag: lerp(0.45, 0.12, S.run) * room, near: 0.32 };
    return { wide: (0.04 - 0.012 * S.load) * room, sag: 0.05 * room, near: 0.42 };
  }
  /** Set the pair between the hands and the stone as they are now. */
  function lay() {
    // let go, the pair spins itself apart while it comes home
    const undo = S.was === 'bound' && (S.show === 'loose' || S.show === 'back') ? 1 - smooth(0, 0.85, S.showT / (LET_GO.unwind + LET_GO.back)) : 1, [s0, s1] = sides;
    pair.set(s0.from, s1.from, s0.end, s1.end, S.turns, S.wide * undo, S.sag, S.near);
  }
  /** Where the free strands end: on the stone, or where a dropped or missed cast ends. */
  function ends() { const on = S.target && bound(); for (const s of sides) if (on) s.paths.trunk.at(frames, s.psi.trunk, liftNow(), s.end); else s.end.copy(s.touch); }
  const bound = () => state === 'reach' || live() || S.show === 'loose' || ((S.show === 'snap' || S.show === 'back') && S.was === 'bound');
  /** Point of strand s at u 0 (hand) .. 1 (stone) as it is drawn: weave, swing of the string, and the way round his arms. */
  function air(s, u, out) { return pair.at(u, s.sign, out).addScaledVector(s.string.offset(u, _o), swing()).add(s.drape.offset(u, _o)); }
  /** Share of its swing a short span shows: an arm's length of drawn string hardly bends. */
  const swing = () => Math.min(1, 0.2 + 0.32 * pair.len);
  const _o = V(), _s0 = V();
  /** One tick of the detour round his shoulders, arms and thighs. */
  function wayOut(dt = 0.05) {
    if (!S.target || !bound() || !S.target.rig) return;
    solids.read(S.target.rig);
    // the point of the sword is in him: the gold strand comes off the steel where it goes in
    const A = arms.anchors; let k = 0; while (k < 0.8 && solids.push(b.lerpVectors(A.tip, A.base, k), LIFT.fly) > 0) k += 0.05;
    S.sunk += clamp(k - S.sunk, -4 * dt, 9 * dt);
    for (const s of sides) s.drape.step(dt, pair.len, (u, out) => pair.at(u, s.sign, out).addScaledVector(s.string.offset(u, _o), swing()), (p) => solids.push(p, LIFT.fly * 0.8));
  }

  function reach(dt) {
    S.flown += def.speed * dt;
    const f = S.flown / S.dist;
    for (const s of sides) air(s, Math.min(1, f), s.head);
    if (f < 1) return;
    if (!S.target) { finish('release', 'back'); return; }
    latch();
  }

  function latch() {
    setState('wrap'); S.run = 0; S.flown = S.dist; S.heat = 1; S.flash = 1;
    mid.addVectors(sides[0].touch, sides[1].touch).multiplyScalar(0.5);
    for (const s of sides) {
      b.subVectors(s.from, s.touch).normalize();
      duel.fx.sparks.spawn(s.touch, b, 10, SPARK.bite[s.i]);
    }
    tug(duel.foe.attack ? 0.1 : 0.45, 0);                      // in the middle of a blow his whole weight is already on its way
    const mind = duel.foe.brain; if (mind && mind.hush) mind.hush(HAUL.quiet);       // his arms are not his own: no throw, no blow begins until he has found his feet again
    haul(HAUL.bite);
    lastC.copy(mid); velC.set(0, 0, 0);
    emit('latch', mid);
  }

  /** They take him along: half a step at the bite, and when the bow snaps straight two strides more, feet stumbling after. Not in the middle of his own blow, which is a fight for every inch already. */
  function haul([reach, time]) {
    const B = duel.foe.body; if (!B || !B.shove || duel.foe.attack || !S.target) return;
    if (B.halt) B.halt(0.15);                                  // a spring away from the hands is over: they have him
    b.subVectors(ctx.player.position, S.target.position).setY(0);
    drag.m = clamp(b.length() - HAUL.stop, 0, reach); drag.t = drag.m > 0.1 ? 0 : 1; drag.dur = time;
  }
  /** ...tick by tick: a foot of his that comes down meanwhile looks only HAUL.lead s ahead. The whole way in one shove set it down a metre in front of him, and his hips dropped onto it. */
  function dragOn(dt) {
    if (drag.t >= 1 || !S.target || dt <= 0) return;
    const way = (u) => { const v = Math.max(0, u - 0.5); return (u - v * v) / 0.75; }, u0 = drag.t; drag.t = Math.min(1, u0 + dt / drag.dur);
    b.subVectors(ctx.player.position, S.target.position).setY(0); const d = b.length(), m = Math.min(d - HAUL.stop, drag.m * (way(drag.t) - way(u0)));
    if (m > 0) duel.foe.body.shove(b.x / d * m, b.z / d * m, HAUL.lead);
  }

  /** A jerk along the streams: the stone gives toward the hands (a pose of its own is asked of foe: setBound). */
  function tug(k, side) {
    const B = duel.foe.body;
    if (!B || !B.flinch || !S.target) return;
    b.subVectors(ctx.player.eye, mid).setY(0).normalize();
    if (side) b.addScaledVector(c.crossVectors(b, UP), side * 0.5).normalize();
    B.flinch(mid, b, 'body', k, 'tether');
  }

  function wrap(dt) {
    S.run = 1 - Math.pow(1 - clamp(S.t / def.wrap, 0, 1), 1.75);
    if (S.t < def.wrap) return;
    // ---- drawn tight: the bow snaps through, a jolt runs out along both strands and he is hauled off balance
    S.run = 1; setState('taut'); S.peakT = 0; S.load = Math.max(S.load, 0.85); S.heat = 1; S.flash = 0.8;
    for (const s of sides) {
      c.crossVectors(b.subVectors(s.touch, s.from).normalize(), UP).normalize();
      s.string.packet(c, -s.sign * 0.055, 2.6);
      wound(s, 14, 0.7);
    }
    tug(duel.foe.attack ? 0.5 : 0.7, 0);                       // in the middle of a blow he has his feet set
    haul(HAUL.tight);
    emit('taut', mid);
  }
  /** Sparks along the coils. */
  function wound(s, n, k) {
    for (let i = 0; i < n; i++) {
      const p = i % 3 === 0 ? s.paths.arm : i % 3 === 1 ? s.paths.leg : s.paths.trunk, psi = rng.float(Math.max(0, p === s.paths.trunk ? s.psi.trunk : 0), p.psi1);
      const j = clamp(Math.round((psi - p.psi0) / p.step), 0, p.n - 2);
      p.node(frames, j, 0.03, a, n0); p.node(frames, j + 1, 0.03, b);
      b.sub(a).normalize().multiplyScalar(0.7).add(n0).normalize();
      const o = SPARK.rub[s.i]; o.speed[1] = 4 + 4 * k; duel.fx.sparks.spawn(a, b, 1 + (i % 2), o);
    }
  }

  function strain(dt) {
    // ---- load: how hard he tears at it. Away from the hands and across them, and the bound arm swinging
    b.subVectors(mid, ctx.player.eye).setY(0).normalize();
    const away = Math.max(0, velC.dot(b)), across = Math.sqrt(Math.max(0, velC.lengthSq() - away * away));
    const swing = sides[0].arm0.distanceTo(lastA) / Math.max(dt, 1e-5); lastA.copy(sides[0].arm0);
    const surge = 0.10 * Math.sin(S.t * 5.1) + 0.07 * Math.sin(S.t * 8.7 + 1);
    const want = clamp(0.40 + surge + 0.055 * away + 0.035 * across + 0.045 * Math.min(swing, 12), 0.2, 1);
    S.load += (want - S.load) * (1 - Math.exp(-dt * (want > S.load ? 16 : 3.2)));
    S.peakT += dt;
    if (S.load > PEAK && S.peakT > 0.55) {
      S.peakT = 0; S.heat = Math.max(S.heat, 0.8);
      for (const s of sides) { c.crossVectors(b, UP).normalize().multiplyScalar(rng.sign()).addScaledVector(UP, rng.float(-1, 1)).normalize(); s.string.packet(c, 0.045, 2.8); wound(s, 4, 0.4); }
      tug(0.3, rng.sign());
      emit('strain', mid);
    }
    if (sides[0].from.distanceTo(sides[0].touch) > def.range * 1.25) finish('break');
  }

  function finish(phase, how) {
    if (state === 'idle') return;
    drag.t = 1;
    const at = S.target && live() ? mid : a.addVectors(sides[0].head, sides[1].head).multiplyScalar(0.5);
    S.was = live() ? 'bound' : 'free';
    S.show = phase === 'break' ? 'snap' : how === 'back' || S.was === 'free' ? 'back' : 'loose'; S.showT = 0; S.run0 = S.run; S.heat = Math.max(S.heat, 0.5);
    if (S.show === 'back') S.showT = S.was === 'free' ? 0 : LET_GO.unwind;
    if (phase === 'break') { S.flash = 1; for (const s of sides) { wound(s, 18, 1); s.string.pluck(b.set(0, 1, 0), 5 * s.sign, 0.5); } }
    else for (const s of sides) { c.crossVectors(b.subVectors(s.touch, s.from).normalize(), UP).normalize(); s.string.pluck(c, -s.sign * 4, 0.75); }
    state = 'idle'; S.t = 0;
    if (duel.foe.setBound) duel.foe.setBound(0);
    emit(phase, at);
  }

  function clear() {
    Object.assign(S, { flown: 0, dist: 1, turns: 1, sunk: 0, near: 0.3, wide: 0, sag: 0, trail: 0, seed: 0, whirl: 0, fresh: true, was: '' });
    drag.t = 1; state = 'idle'; S.t = 0; S.target = null; S.show = 'none'; S.showT = 0; S.cut = -1; S.run = 0; S.load = 0; S.peakT = 9; S.heat = 0; S.tight = 0; S.flash = 0; S.gather = 0;
    for (const s of sides) { s.string.reset(); s.drape.reset(); s.n = s.an = s.spanN = 0; s.wound = 0; s.edge = s.lean = s.leanTo = s.look = 0; }        // no cast remembers where the last one touched him
    for (const k of arcs) k.on = false;
    arcT = 0; lastA.set(0, 0, 0);
  }

  // ------------------------------------------------------------------ shape of this frame
  /** Metres of strand i from the first touch to the end of the leg. */
  const mainLength = (s) => { const T = s.paths.trunk, L = s.paths.leg; return T.length * clamp((T.psi1 - s.psi.trunk) / T.psi1, 0.1, 2) + 0.2 + L.length * clamp((L.psi1 - s.psi.leg) / L.psi1, 0.1, 2); };
  const hermite = (p0, m0, p1, m1, t, out) => { const t2 = t * t, t3 = t2 * t; return out.copy(p0).multiplyScalar(2 * t3 - 3 * t2 + 1).addScaledVector(m0, t3 - 2 * t2 + t).addScaledVector(p1, 3 * t2 - 2 * t3).addScaledVector(m1, t3 - t2); };

  const W = { P: null, S: null, K: null, H: null, B: null, n: 0, s: 0, cord: 0, limit: 0, done: false };
  /** Add a point to the strand being written; past the head it ends exactly at the head. */
  function add(p, k, h) {
    if (W.done || W.n >= W.P.length) return;
    let s = W.s;
    if (W.n > 0) {
      const l = p.distanceTo(W.P[W.n - 1]);
      if (s + l >= W.limit) { const t = clamp((W.limit - s) / Math.max(l, 1e-6), 0, 1); if (t < 0.02 && W.n > 1) { W.done = true; return; } p = e.copy(W.P[W.n - 1]).lerp(p, t); s = W.limit; W.done = true; } else s += l;
    }
    W.P[W.n].copy(p); W.S[W.n] = s; W.K[W.n] = k; W.H[W.n] = h; W.B[W.n] = W.cord; W.n++; W.s = s;
  }
  function open(l, s, limit, cord) { W.P = l.P; W.S = l.S; W.K = l.K; W.H = l.H; W.B = l.B; W.n = 0; W.s = s; W.limit = limit; W.cord = cord; W.done = false; }
  /** Lift under a point `back` metres behind the head. */
  function liftAt(back) {
    if (S.show === 'loose') { const x = clamp(S.showT / LET_GO.unwind, 0, 1); return LIFT.taut + 0.05 * x + 0.16 * Math.exp(-back / 0.7) * smooth(0, 0.3, x); }
    if (S.show === 'snap') { const x = S.showT / SNAP; return LIFT.taut + 0.5 * x * x + 0.05 * x; }
    if (state === 'taut') return lerp(LIFT.fly, LIFT.taut, S.tight) + 0.0035 * S.load * Math.sin(back * 31 - S.t * 145);
    return LIFT.fly + LIFT.open * Math.exp(-back / 0.45);
  }
  function coil(path, from, headS, k) {
    const first = Math.floor((from - path.psi0) / path.step) + 1;
    path.at(frames, from, liftAt(headS - W.s), d); add(d, k, 0);
    for (let j = first; j < path.n && !W.done; j++) add(path.node(frames, j, liftAt(headS - W.s), d), k, 0);
  }
  const m0 = V(), m1 = V(), q0 = V(), q1 = V();
  function bridge(path, from, headS, k) {
    // leave the way we came, arrive the way we go on
    const n = W.n; if (n < 2 || W.done) return;
    q0.copy(W.P[n - 1]); m0.copy(q0).sub(W.P[n - 2]).normalize();
    path.at(frames, from, liftAt(headS - W.s), q1); path.at(frames, from + path.step * 0.5, liftAt(headS - W.s), m1); m1.sub(q1).normalize();
    const l = q0.distanceTo(q1); m0.multiplyScalar(l); m1.multiplyScalar(l);
    const steps = clamp(Math.ceil(l / 0.05), 3, 8);
    for (let j = 1; j < steps; j++) add(hermite(q0, m0, q1, m1, j / steps, d), k, 0);
  }

  function shape() {
    const on = bound(), k0 = gone(), free = state === 'reach' || (S.show === 'back' && S.was === 'free');
    if (S.target && on) readBody();
    ends(); lay();
    const back = S.show === 'back' ? clamp((S.showT - (S.was === 'free' ? 0 : LET_GO.unwind)) / LET_GO.back, 0, 1) : 0;
    const L = pair.len, uEnd = (free ? clamp(S.flown / S.dist, 0, 1) : 1) * (1 - back * back * (3 - 2 * back));
    const snap = S.show === 'snap' ? S.showT / SNAP : 0, zone = L - Math.min(1.9, L);
    for (const s of sides) {
      open(s, -ROOT, 1e9, 0);
      air(s, 0, d); add(_s0.copy(d).addScaledVector(air(s, Math.min(0.02, 0.05 / L), e).sub(d).normalize(), -ROOT), 0, 0);      // it starts inside the fist and the steel, which are drawn over it
      // steps that look alike to the eye: longer farther out, short again where it bends round him
      for (let x = 0, last = false; !last;) {
        const u = Math.min(uEnd, x / L); last = u >= uEnd;
        // torn apart in the middle, both ends run home
        const gap = snap > 0 ? smooth(0, 0.10, Math.abs(u - 0.5) - 0.62 * snap) * (1 - snap) : 1, trail = smooth(0.4, 0.4 + 2 * FLY.comet, (uEnd - u) * L);
        add(air(s, u, d), k0 * gap * (1 - 0.45 * back), S.heat * 0.6 * (1 - S.trail) + S.trail * lerp(1.7, -1, trail));
        x += Math.min(0.05 * (x + 0.9), x + 0.4 > zone ? 0.07 : 0.4);
      }
      s.spanN = W.n; s.wound = 0; s.an = 0;
      if (W.n > 1) { s.tip.copy(W.P[W.n - 1]); s.tipDir.subVectors(W.P[W.n - 1], W.P[W.n - 2]).normalize(); }
      if (!S.target || !on || free || S.show === 'back') { s.n = W.n; continue; }
      // ---- on the stone
      let run = S.run;
      if (S.show === 'loose') { const x = clamp(S.showT / LET_GO.unwind, 0, 1); run = S.run0 * (1 - Math.pow(x, 1.6)); }
      const k = k0 * (S.show === 'snap' ? Math.pow(1 - snap, 0.8) : 1), M = mainLength(s), sT = W.s, head = sT + (run >= 1 ? 1e6 : M * run), hs = run >= 1 && state === 'taut' ? sT + M : sT + M * run;
      W.limit = head;
      const T = s.paths.trunk, G = s.paths.leg, A = s.paths.arm;
      const iT = W.n; W.cord = 1;
      for (let j = iT - 1; j >= 0 && sT - W.S[j] < 0.3; j--) W.B[j] = 1 - (sT - W.S[j]) / 0.3;       // over a hand's breadth the light becomes a cord
      coil(T, s.psi.trunk, hs, k);
      if (!W.done) { bridge(G, s.psi.leg, hs, k); coil(G, s.psi.leg, hs, k); }
      s.n = W.n;
      s.tip.copy(W.P[W.n - 1]); s.tipDir.subVectors(W.P[W.n - 1], W.P[W.n - 2]).normalize();
      const w = run < 1 ? S.heat : 0;
      for (let j = iT; j < W.n; j++) W.H[j] = S.heat * 0.6 + w * 1.4 * Math.exp(-(W.s - W.S[j]) / 0.5);
      s.wound = (W.s - sT) / M;
      // ---- the branch round the arm leaves the first turn just past the touch
      const fork = Math.max(FORK, s.psi.trunk + 8), rf = forkRun(s), ra = clamp((run - rf) / (1 - rf), 0, 1), La = A.length * clamp((A.psi1 - s.psi.arm) / A.psi1, 0.1, 2) + 0.2;
      if (ra <= 0) continue;
      const s0f = sT + T.length * (fork - s.psi.trunk) / T.psi1; open(s.arm, s0f, run >= 1 ? 1e9 : s0f + La * ra, 1);
      const hsA = s0f + La * (run >= 1 ? 1 : ra);
      T.at(frames, fork - 6, liftAt(9), d); add(d, k, 0); T.at(frames, fork, liftAt(9), d); add(d, k, 0);
      bridge(A, s.psi.arm, hsA, k); coil(A, s.psi.arm, hsA, k);
      s.an = W.n;
      s.armTip.copy(W.P[W.n - 1]); if (W.n > 1) s.armTipDir.subVectors(W.P[W.n - 1], W.P[W.n - 2]).normalize();
      for (let j = 0; j < W.n; j++) W.H[j] = S.heat * 0.6 + w * 1.4 * Math.exp(-(W.s - W.S[j]) / 0.4);
    }
  }

  // ------------------------------------------------------------------ small arcs where the strands cross
  function tickArcs(dt) {
    for (const k of arcs) if (k.on && (k.t += dt) >= k.life) k.on = false;
    if (state === 'idle') return;
    arcT -= dt;
    if (arcT > 0) return;
    arcT = rng.float(0.018, 0.075) / (0.6 + S.load);
    const k = arcs.find((x) => !x.on); if (!k) return;
    k.on = true; k.t = 0; k.life = rng.float(0.035, 0.085); k.u = rng.float(0.16, 0.86); k.du = rng.float(-0.05, 0.05); k.seed = rng.next();
    for (let i = 0; i < k.j.length; i++) k.j[i] = rng.float(-1, 1);
  }
  function drawArcs() {
    const frac = state === 'reach' ? clamp(S.flown / S.dist, 0, 1) : 1;
    if (state === 'idle' || frac < 0.4) return;
    for (const k of arcs) {
      if (!k.on) continue;
      air(sides[0], k.u, a); air(sides[1], clamp(k.u + k.du, 0.02, 0.98), b);
      const L = a.distanceTo(b); if (L > 0.3) continue;
      n0.subVectors(b, a).normalize(); q0.crossVectors(n0, pair.dir).normalize(); q1.crossVectors(n0, q0);
      for (let i = 0; i < 6; i++) {
        const t = i / 5, w = (i === 0 || i === 5 ? 0 : 0.22) * Math.max(L, 0.05), j = (i + (k.t > k.life * 0.5 ? 3 : 0)) % 5;
        AP[i].lerpVectors(a, b, t).addScaledVector(q0, k.j[j] * w).addScaledVector(q1, k.j[j + 5] * w);
        AS[i] = t * L; AK[i] = (1 - k.t / k.life) * 0.9 * lightK(); AH[i] = 0;
      }
      draw.strip(ARC, 3, BLUE, k.seed, KIND.ARC, 0.02);
      for (let i = 0; i < 4; i++) { AP[i].copy(AP[i + 2]); AS[i] = AS[i + 2]; AK[i] = AK[i + 2]; }
      draw.strip(ARC, 4, GOLD, k.seed, KIND.ARC, 0.02);
    }
  }

  const api = {
    get state() { return state; }, get t() { return S.t; }, get bound() { return live(); }, get load() { return live() ? S.load : 0; },
    /** 'live' | 'loose' | 'back' | 'snap' | 'none': what is still seen, state or no state. */
    get show() { return S.show; },
    sides, S, pair, get solids() { return solids; }, get _frames() { return frames; }, shape: () => { if (draw && S.show !== 'none') shape(); }, air: (i, u, out) => air(sides[i], u, out), get draw() { return draw; }, get lights() { return lights; },
    cast,
    release() { finish('release'); },
    /** He tears loose (foe). */
    snap() { finish('break'); },
    /** Stage 2: haul him to his knees / meet his beam. */
    pull() { return false; }, clash() { return false; },
    boot() {
      const core = ctx.vfx._debug.core, model = buildFoeModel(), paths = buildPaths(model);
      sides.forEach((s, i) => { s.paths = paths[i]; });
      frames = new Frames(model.tpl); solids = new Solids(model);
      draw = createDraw(core);
      lights = createLights(ctx);
      ctx.render.scene.add(draw.host);
      draw.onCamera(paint);
    },
    reset() { clear(); if (duel.fx.palm) duel.fx.palm(null, 0); if (lights) lights.clear(); if (draw) { draw.batch.n = 0; draw.flush(); } if (duel.foe.setBound) duel.foe.setBound(0); },
    stop() { api.reset(); },
    turns(i) {
      const s = sides[i]; if (!live()) return 0;
      const P = s.paths, part = (p, psi) => (p.psi1 - psi) / 360;
      const tr = part(P.trunk, s.psi.trunk), lg = part(P.leg, s.psi.leg), ar = part(P.arm, s.psi.arm);
      return S.run >= 1 ? tr + lg + ar : S.run * (tr + lg + ar);
    },
    eachWrapped(fn) {
      if (!live()) return;
      readBody();
      for (const s of sides) for (const name of ['trunk', 'arm', 'leg']) {
        const p = s.paths[name], g = s.psi[name];
        for (let j = Math.floor((g - p.psi0) / p.step) + 1; j < p.n; j++) {
          const back = state === 'taut' ? 9 : behind(s, name, j); if (back < 0) break;
          p.node(frames, j, liftAt(back), a, n0);                              // the clearance the picture uses
          fn(s, p, a, n0, j);
        }
      }
    },
    update(dtA, dt) {
      if (!draw) return;
      hands();
      // ---- light gathers in both hands before the throw
      const load = act.id === 'tether' && state === 'idle' && S.show === 'none' && act.phase === 'windup' ? clamp(act.t / def.windup, 0, 1) : 0;
      S.gather = load > 0 ? load : Math.max(0, S.gather - dt / 0.1);
      if (S.show === 'none') return;
      // ---- he falls: the streams have nothing left to hold
      if (S.target && state !== 'idle' && foeOf() !== S.target) finish('break');
      frames.settle(dtA);
      S.t += dtA; S.flash = Math.max(0, S.flash - dt / 0.12); S.heat = Math.max(0, S.heat - dtA / 0.3);
      if (state === 'reach') reach(dtA);
      else if (live()) {
        readBody();
        for (const s of sides) { contacts(s, dtA); s.paths.arm.at(frames, 200, 0, s.arm0); }
        mid.addVectors(sides[0].touch, sides[1].touch).multiplyScalar(0.5);
        if (dtA > 1e-6) { b.subVectors(mid, lastC).multiplyScalar(1 / dtA); if (b.lengthSq() > 900) b.setLength(30); velC.lerp(b, 1 - Math.exp(-dtA / 0.04)); lastC.copy(mid); }
        if (state === 'wrap') wrap(dtA); else strain(dtA);
        if (live()) dragOn(dtA);
      } else {
        S.showT += dtA;
        if (S.cut < 0 && act.id !== 'idle' && act.id !== 'tether' && act.id !== 'hurt') S.cut = 0;
        if (S.cut >= 0) S.cut += dtA;
        if (S.show === 'loose' && S.showT >= LET_GO.unwind) { S.show = 'back'; if (S.target) for (const s of sides) s.head.copy(s.touch); }
        if (S.target && S.was === 'bound' && S.target.rig) { readBody(); for (const s of sides) contacts(s, dtA); }
        const end = S.show === 'snap' ? SNAP : S.was === 'free' ? LET_GO.back : LET_GO.unwind + LET_GO.back;
        if (S.showT >= end || S.cut >= CUT) { clear(); return; }
      }
      S.tight = state === 'taut' ? 1 - Math.exp(-S.t / 0.045) : 0;
      // ---- the air between: narrower and straighter from phase to phase, never at once
      const want = shapeOf(state === 'idle' ? (S.was === 'bound' ? 'taut' : 'reach') : state, pair.len), ease = 1 - Math.exp(-dtA * (state === 'taut' ? 20 : 14));
      S.wide += (want.wide - S.wide) * ease; S.sag += (want.sag - S.sag) * ease; S.near += (want.near - S.near) * ease * 0.5;
      S.trail = state === 'reach' ? 1 : Math.max(0, S.trail - dtA / 0.2);
      // ---- the strings
      const tautHz = lerp(3.4, 6.2 + 2.4 * S.load, S.tight), hz = state === 'taut' ? tautHz : state === 'wrap' ? lerp(1.8, 3.4, S.run) : 1.6;
      // while he whirls round, the pair is flung round with him: that much less is left for the strings to swing on their own
      ends(); lay();
      c.subVectors(sides[0].end, sides[1].end).multiplyScalar(0.5); if (dtA > 1e-6) { S.whirl += (Math.min(20, S.fresh ? 0 : c.distanceTo(half) / dtA) - S.whirl) * (1 - Math.exp(-dtA / 0.02)); half.copy(c); S.fresh = false; }
      const vmax = Math.min(clamp(5.2 - 0.32 * S.whirl, 2, 5.2), state === 'taut' ? lerp(3.2, 5.2, clamp(S.t / 0.08, 0, 1)) : 9);       // and the snap itself comes from the hands
      for (const s of sides) {
        s.string.step(dtA, s.from, s.end, hz, state === 'taut' ? 11 : 7, state === 'taut' ? 0.35 : 0.6, s.drape.on ? Math.min(vmax, 2.2) : vmax);      // pressed against his arm it cannot swing free
        if (state === 'taut' && dtA > 1e-5) {
          // the hum: fine, fast, never at rest; loud when he pulls
          const k = (0.35 + 1.5 * S.load * S.load) * Math.sqrt(dtA * 120);
          for (let n = 2; n <= 5; n++) { c.set(rng.gauss(), rng.gauss(), rng.gauss()).multiplyScalar(k * (n === 3 || n === 4 ? 0.42 : 0.2)); s.string.v[n].add(c); }
        }
        if (state === 'wrap' && dtA > 1e-4) {
          // the running heads strike light from the stone
          if (s.n > 2) duel.fx.sparks.spawn(s.tip, s.tipDir, 1, SPARK.head[s.i]);
          if (s.an > 2 && rng.chance(0.5)) duel.fx.sparks.spawn(s.armTip, s.armTipDir, 1, SPARK.head[s.i]);
        }
      }
      wayOut(dtA);
      tickArcs(dtA);
      if (live() && act.id === 'tether') act.strain = state === 'taut' ? S.load : 0.3 + 0.4 * S.run;
      if (duel.foe.setBound) duel.foe.setBound(state === 'taut' ? 0.55 + 0.45 * S.load : state === 'wrap' ? 0.55 : 0);      // held from the bite on: his step is gone in that very tick
    },
    frame() {
      if (!draw) return;
      hands();
      if (S.show !== 'none') shape();
      draw.uniforms.uTaut.value = state === 'taut' ? S.tight : state === 'wrap' ? 0.4 * S.run : 0; draw.uniforms.uLoad.value = S.load;
      paint(ctx.render.camera);
      blade();
      light();
    },
  };

  /** Share of the winding after which the head has come to the fork. */
  const forkRun = (s) => clamp(s.paths.trunk.length * (Math.max(FORK, s.psi.trunk + 8) - s.psi.trunk) / s.paths.trunk.psi1 / mainLength(s), 0.02, 0.9);
  /** While winding: metres node j of this coil lies behind the running head (negative: not reached yet). Same lengths as shape(). */
  function behind(s, name, j) {
    const p = s.paths[name], psi = p.psi0 + j * p.step, T = s.paths.trunk, L = mainLength(s), share = (q, g) => q.length * (psi - g) / q.psi1;
    if (name === 'arm') { const La = p.length * clamp((p.psi1 - s.psi.arm) / p.psi1, 0.1, 2) + 0.2; const rf = forkRun(s); return La * clamp((S.run - rf) / (1 - rf), 0, 1) - 0.2 - share(p, s.psi.arm); }
    return L * S.run - (name === 'trunk' ? share(T, s.psi.trunk) : T.length * (T.psi1 - s.psi.trunk) / T.psi1 + 0.2 + share(p, s.psi.leg));
  }

  // ------------------------------------------------------------------ paint: from the state alone, for any camera
  const gone = () => (S.cut >= 0 ? 1 - clamp(S.cut / CUT, 0, 1) : 1);
  /** 1 while the streams live, down to 0 when the last of them is home or torn. */
  const fade = () => (S.show === 'back' ? 1 - clamp((S.showT - (S.was === 'free' ? 0 : LET_GO.unwind)) / LET_GO.back, 0, 1) : S.show === 'snap' ? 1 - S.showT / SNAP : 1);
  const hum = () => (state === 'taut' ? 0.8 + 0.5 * S.load + 0.12 * Math.sin(S.t * 90) : 1);

  function paint(cam) {
    const F = lightK();
    draw.begin(cam, ctx.render.height || 720);
    if (S.show === 'none') {
      const g = S.gather;
      if (g > 0) for (const s of sides) draw.glow(s.from, 0.05 + 0.07 * g, COL[s.i], 1.1 * g * g * F, 0.4 * g);
    } else {
      for (const s of sides) {
        draw.strip(s, s.n, CORD[s.i], S.seed + s.i * 0.37);
        if (s.an > 1) draw.strip(s.arm, s.an, CORD[s.i], S.seed + s.i * 0.37 + 0.11);
      }
      drawArcs();
      const out = fade();
      if (S.cut < 0) for (const s of sides) draw.glow(s.from, (s.i ? 0.03 : 0.07) + (s.i ? 0.02 : 0.05) * S.flash, COL[s.i], (0.75 * hum() + 1.3 * S.flash) * out * F, 0.35 + 0.4 * S.flash);
      if (state === 'reach' || (state === 'wrap' && S.run < 1)) {
        const k = state === 'reach' ? 1 : 1 - 0.7 * S.run;
        for (const s of sides) {
          draw.glow(s.tip, 0.11, COL[s.i], 2.1 * k * F, 1);
          if (s.an > 1) draw.glow(s.armTip, 0.08, COL[s.i], 1.3 * k * F, 0.8);
        }
      }
      if (S.flash > 0 && live()) for (const s of sides) draw.glow(s.end, 0.1 + 0.12 * (1 - S.flash), COL[s.i], 1.7 * S.flash * F, 0.8);
    }
    draw.flush();
  }

  /** The gold stream is drawn out of the sword: a thread climbs round the blade from guard to point and leaves there. */
  const e0 = V(), e1 = V(), bd = V(), bx = V(), by = V(), bp = V(), bq = V();
  function blade() {
    const vm = duel.fx.batches && duel.fx.batches.vm, A = arms.anchorsView;
    const up = S.show === 'none' ? S.gather : 1, k = (S.show === 'none' ? S.gather : fade() * gone() * (0.45 + 0.35 * hum() * (state === 'taut' ? 1 : 0.8) + 0.5 * S.flash)) * lightK();
    if (!vm || !(k > 0.01)) return;
    const M = ctx.render.viewmodel.camera.matrixWorld, N = 18, t0 = ctx.time.t;
    e0.copy(A.base).applyMatrix4(M); e1.copy(A.tip).applyMatrix4(M); bd.subVectors(e1, e0).normalize();
    bx.crossVectors(bd, UP).normalize(); by.crossVectors(bd, bx);
    for (let c2 = 0; c2 < 2; c2++) for (let j = 0; j <= N; j++) {
      const t = j / N, th = (c2 ? -1 : 1) * (t * 15 - t0 * 11) + c2 * 2, r = lerp(0.02, 0.003, t) * (c2 ? 0.8 : 1);
      bp.lerpVectors(e0, e1, t).addScaledVector(bx, r * Math.cos(th)).addScaledVector(by, r * Math.sin(th));
      if (j > 0 && (j - 1) / N < up) vm.seg(bq, bp, 0.0075, 0.0075, SHEET.STRAND, c2 ? GOLD_THIN : GOLD_HOT, k * ((j - 1) / N) ** 1.3, k * t ** 1.3, (j - 1) * 0.06 - t0 * 2.5, j * 0.06 - t0 * 2.5, 0.6, 0.3 + c2 * 0.4);
      bq.copy(bp);
    }
    vm.bill(e1, 0.024 + 0.014 * S.flash, 0.024 + 0.014 * S.flash, 0, SHEET.GLOW, GOLD, 1.1 * k * up);
  }

  /** Held lights: the palm (through fx, which lights the glove too) and one lamp that travels with the heads, then stands before his breast. */
  function light() {
    const F = lightK(), g = S.gather;
    if (S.show === 'none') {
      duel.fx.palm(g > 0 ? BLUE : null, g * g);
      lights.set('mover', g > 0 ? sides[1].from : null, g > 0 ? GOLD : null, 0.7 * g * g * F, 4);
    } else {
      const out = fade() * gone(), L = lights.slots.mover, beat = 0.5 + 0.5 * Math.sin(S.t * 13 + 1.2 * Math.sin(S.t * 31));
      duel.fx.palm(BLUE, (0.75 * hum() + 1.3 * S.flash) * out);
      if (live()) { b.subVectors(ctx.player.eye, mid).setY(0).normalize(); a.copy(mid).addScaledVector(b, 0.95).addScaledVector(UP, -0.25); } else a.addVectors(sides[0].tip, sides[1].tip).multiplyScalar(0.5);
      for (let i = 0; i < 3; i++) L.c[i] = lerp(BLUE[i], GOLD[i], 0.35 + 0.4 * beat);
      lights.set('mover', a, null, (1.5 * hum() + 3.2 * S.flash) * out * F, 6);
    }
    lights.frame();
  }
  return api;
}
