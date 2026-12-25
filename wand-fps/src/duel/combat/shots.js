// OWNER: duel/combat. Everything that leaves the blade and flies: the crescent of a slash, the long
// bolt of a thrust, the spear of the star lance, a stone shard sent back. Own projectiles, swept
// every tick (no tunnelling at any speed or time scale); fx draws them from the public list.
//
// Record (duel.combat.shots, read only for others):
//   kind      'crescent' | 'bolt' | 'lance' | 'shard'        serial   duel.act.serial it came from
//   position  where the blow is (world; the line of the crosshair)      prev   the same one tick ago
//   visual    where to draw it: leaves the blade and joins `position` within a few metres
//   direction flight; q = orientation (-Z along the flight, +X along the cut for a crescent)
//   roll      of the cutting plane on screen, rad    width / length   m     travelled, range   m
//   charge    lance only     from, to   lance: muzzle and end of the line     object   shard: the foe's own body
//   alive     false on the tick it is spent (then it leaves the list); struck = it hit the foe
import * as THREE from 'three';
import { DEV } from '../events.js';
import { SWORDLIGHT, RETURN, MOVES, cutRoll } from '../moves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const FOE_ONLY = { team: 'player', statics: false };
const STONE_ONLY = { hitboxes: false };
const BOW = 0.14;                             // m: the middle of the young arc off `visual` (fx/index.js drawCrescent)

export function createShots(ctx, duel, foeOf, strike) {
  const list = [];
  const P = ctx.player;
  const _m = new THREE.Matrix4(), _a = V();

  function orient(q, dir, right) {
    const z = dir.clone().negate(), x = right.clone().addScaledVector(dir, -right.dot(dir)).normalize();
    return q.setFromRotationMatrix(_m.makeBasis(x, V().crossVectors(z, x), z));
  }
  /** Bend a direction toward the foe by at most assistDeg, if it already points close to him. */
  function assist(origin, dir) {
    const e = foeOf();
    if (!e) return dir;
    const to = e.getAimPoint(V()).sub(origin).normalize(), a = dir.angleTo(to);
    if (a > SWORDLIGHT.assistCone * RAD || a < 1e-4) return dir;
    const axis = V().crossVectors(dir, to).normalize();
    return dir.applyAxisAngle(axis, Math.min(a, SWORDLIGHT.assistDeg * RAD));
  }

  /** Sword-light of the running attack. basis = view basis { f, r, u }. */
  function swordLight(act, basis) {
    const def = act.def, bolt = !def.sweep, S = SWORDLIGHT, B = S.bolt;
    const dir = assist(P.eye, basis.f.clone()), roll = cutRoll(def);
    const right = basis.r.clone().multiplyScalar(Math.cos(roll)).addScaledVector(basis.u, Math.sin(roll));
    // a crescent peels off the film of light where the edge crosses the line of aim; fx draws its arc BOW beside `visual`
    const bow = V().crossVectors(dir, right).normalize(); if (bow.dot(basis.u) - 0.35 * bow.dot(basis.r) < 0) bow.negate();
    const from = bolt ? duel.arms.anchors.tip.clone() : P.eye.clone().addScaledVector(dir, 1.1).addScaledVector(bow, -BOW).addScaledVector(right, 0.15);
    const s = {
      kind: bolt ? 'bolt' : 'crescent', id: def.id, serial: act.serial, combo: act.combo, def, alive: true, struck: false, expired: false,
      position: P.eye.clone(), prev: P.eye.clone(), origin: P.eye.clone(), visual: from.clone(), from, offset: from.clone().sub(P.eye),
      direction: dir, right, roll, q: orient(new THREE.Quaternion(), dir, right), mid: bow.multiplyScalar(BOW),       // visual + mid = middle of the drawn arc
      speed: bolt ? B.speed : S.speed, range: bolt ? B.range : S.range, radius: bolt ? B.radius : S.radius, width: bolt ? 0 : S.width, length: bolt ? B.length : 0.5,
      travelled: 0, age: 0, pierce: bolt, hit: null, charge: 0,
    };
    list.push(s);
    return s;
  }

  /** The star lance: a line fixed at the trigger, run through at MOVES.lance_fire.speed. */
  function lance(act, dir, charge, from) {
    const def = MOVES.lance_fire, wall = ctx.physics.raycast(P.eye, dir, def.range, STONE_ONLY);
    const end = wall ? wall.distance : def.range, to = P.eye.clone().addScaledVector(dir, end);
    const s = {
      kind: 'lance', id: def.id, serial: act.serial, combo: 0, def, alive: true, struck: false, expired: false,
      position: P.eye.clone(), prev: P.eye.clone(), origin: P.eye.clone(), visual: from.clone(), from, to, offset: from.clone().sub(P.eye),
      direction: dir.clone(), right: V(1, 0, 0), roll: 0, q: new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), dir),
      speed: def.speed, range: end, radius: def.radius, width: 0, length: 3, travelled: 0, age: 0, pierce: true, hit: null, charge, wall,
    };
    list.push(s);
    return s;
  }

  /**
   * Send a stone back at the foe: a curve that leaves the blade the way the parry threw it and always
   * ends on him, however he moves. `object` (optional) = the foe's own shard { position: Vector3, … }:
   * its position is then written by this module every tick and `object.returned` / `object.spent` are
   * set, so the same stone the player saw coming flies back.
   */
  function sendBack(at, object, kick) {
    const e = foeOf();
    if (!e) return null;
    const target = e.getAimPoint(V()), d = at.distanceTo(target);
    const s = {
      kind: 'shard', id: 'parry', serial: duel.act.serial, combo: 0, def: MOVES.parry, alive: true, struck: false, expired: false,
      position: at.clone(), prev: at.clone(), origin: at.clone(), visual: at.clone(), from: at.clone(), offset: V(),
      direction: target.clone().sub(at).normalize(), right: V(1, 0, 0), roll: 0, q: new THREE.Quaternion(),
      speed: RETURN.speed, range: d, radius: 0.2, width: 0, length: 0.3, travelled: 0, age: 0, pierce: false, hit: null, charge: 0,
      time: clamp(d / RETURN.speed, 0.14, 0.7), bow: kick.clone().multiplyScalar(RETURN.arc * clamp(d / 8, 0.35, 1.6)), object: object || null,
    };
    if (object) { object.returned = true; object.position.copy(at); }
    list.push(s);
    return s;
  }

  const spend = (s) => { s.alive = false; if (s.object) s.object.spent = true; };

  /** First touch of the foe within `step` metres of flight. A crescent is as wide as it looks. */
  function touch(s, step) {
    if (s.kind !== 'crescent') return ctx.physics.sphereCast(s.position, s.direction, s.radius, step, FOE_ONLY);
    // young crescents are still opening: full width after 3 m
    const w = s.width * 0.5 * clamp(0.45 + s.travelled / 5, 0, 1);
    for (const k of [0, 0.35, -0.35, 0.7, -0.7, 1, -1]) {
      const h = ctx.physics.sphereCast(_a.copy(s.position).addScaledVector(s.right, k * w).addScaledVector(s.direction, -0.35 * k * k), s.direction, s.radius, step, FOE_ONLY);
      if (h) return h;
    }
    return null;
  }

  function stepShard(s, dt) {
    const e = foeOf();
    s.age += dt;
    const u = clamp(s.age / s.time, 0, 1);
    s.prev.copy(s.position);
    if (!e) { spend(s); s.expired = true; return; }
    const target = e.getAimPoint(_a), b = 4 * u * (1 - u) * (1 - 0.45 * u);          // bow: early and gone at the end
    s.position.lerpVectors(s.origin, target, u).addScaledVector(s.bow, b * 0.75);
    s.direction.subVectors(s.position, s.prev);
    if (s.direction.lengthSq() < 1e-10) s.direction.subVectors(target, s.position);
    const step = s.direction.length();
    s.direction.normalize();
    s.travelled += step;
    s.visual.copy(s.position);
    if (s.object) s.object.position.copy(s.position);
    const h = ctx.physics.sphereCast(s.prev, s.direction, s.radius, step + 0.02, FOE_ONLY);
    if (h || u >= 1) {
      const n = s.direction.clone().negate();
      s.struck = true;
      strike(e, h || { point: target.clone(), normal: n, part: 'body' }, s.direction, { id: 'shard_return', serial: s.serial, amount: RETURN.dmg, poise: RETURN.poise, strength: RETURN.strength, ranged: true });
      spend(s);
    }
  }

  function step(dt) {
    let w = 0;
    for (const s of list) if (s.alive) list[w++] = s;            // what was spent last tick has been seen by everyone
    list.length = w;
    for (const s of list.slice()) {
      if (s.kind === 'shard') { stepShard(s, dt); continue; }
      const want = Math.min(s.speed * dt, s.range - s.travelled);
      s.age += dt;
      s.prev.copy(s.position);
      const wall = s.kind === 'lance' ? null : ctx.physics.sphereCast(s.position, s.direction, 0.08, want, STONE_ONLY);
      const run = wall ? wall.distance : want;
      if (!s.hit) {
        let h = touch(s, run);
        if (h && h.actor === foeOf()) {
          // a line that also crosses a vital part exactly counts there, not where the wide probe first brushed
          if (s.kind === 'lance') { const x = ctx.physics.raycast(s.position, s.direction, run + 1.2, FOE_ONLY); if (x && x.actor === h.actor) h = x; }
          s.hit = h; s.struck = true;
          land(s, h);
          if (!s.pierce) { s.position.copy(h.center || h.point); s.travelled += h.distance; spend(s); place(s); continue; }
        }
      }
      s.position.addScaledVector(s.direction, run);
      s.travelled += run;
      if (wall) {
        ctx.events.emit(DEV.WALL, { id: s.id, serial: s.serial, position: wall.point.clone(), normal: wall.normal.clone(), direction: s.direction.clone(), surface: wall.surface, ranged: true, charge: 0 });
        spend(s);
      } else if (s.travelled >= s.range - 1e-6) {
        if (s.wall) ctx.events.emit(DEV.WALL, { id: s.id, serial: s.serial, position: s.wall.point.clone(), normal: s.wall.normal.clone(), direction: s.direction.clone(), surface: s.wall.surface, ranged: true, charge: s.charge });
        else s.expired = true;
        spend(s);
      }
      place(s);
    }
  }
  function place(s) {
    const k = clamp(1 - (s.travelled - (s.born || 0)) / (s.kind === 'lance' ? 12 : 6), 0, 1);
    s.visual.copy(s.position).addScaledVector(s.offset, k * k);
  }

  /**
   * Per frame, when the sword of this picture stands: a crescent that is about to be seen for the first time lies
   * on the edge, where the blade is nearest to the line of aim, and peels off from there.
   */
  function frame() {
    for (const s of list) {
      if (s.kind !== 'crescent' || s.born !== undefined) continue;
      const A = duel.arms.anchors, at = V(), p = V(); let least = 9;
      for (let i = 0; i <= 10; i++) { p.lerpVectors(A.base, A.tip, 0.5 + 0.045 * i).sub(P.eye); const a = p.angleTo(s.direction); if (a < least) { least = a; at.copy(p); } }
      s.born = s.travelled;
      s.visual.copy(P.eye).add(at).sub(s.mid);
      s.offset.subVectors(s.visual, s.position);
    }
  }

  /** The far side of the body along the flight: where a piercing blow comes out. */
  function exitOf(h, dir) {
    const back = ctx.physics.raycast(h.point.clone().addScaledVector(dir, 2.6), dir.clone().negate(), 2.7, FOE_ONLY);
    return back && back.actor === h.actor ? back.point.clone() : h.point.clone().addScaledVector(dir, 0.7);
  }
  function land(s, h) {
    if (s.kind === 'lance') {
      const def = s.def, c = s.charge, full = c >= 1 - 1e-6;
      const r = strike(h.actor, h, s.direction, {
        id: 'lance_fire', serial: s.serial, amount: full ? def.dmgFull : lerp(def.dmg, def.dmgHigh, c), poise: full ? def.poiseFull : lerp(def.poise, def.poiseHigh, c),
        strength: 0.6 + 0.4 * c, ranged: true, charge: c, exit: exitOf(h, s.direction),
      });
      if (r.applied > 0 && c >= def.stopFrom) duel.clock.stop(lerp(def.stopMid, def.stopFull, (c - def.stopFrom) / (1 - def.stopFrom)));
      return;
    }
    const cut = s.kind === 'crescent' ? s.right.clone().multiplyScalar(0.8).addScaledVector(s.direction, 0.6).normalize() : s.direction;
    strike(h.actor, h, cut, {
      id: s.id, serial: s.serial, amount: s.def.dmg * SWORDLIGHT.dmgMul, poise: s.def.poise * SWORDLIGHT.poiseMul,
      strength: s.def.heavy * 0.7, ranged: true, exit: s.pierce ? exitOf(h, s.direction) : null,
    });
  }

  return { list, swordLight, lance, sendBack, step, frame, clear() { for (const s of list) spend(s); list.length = 0; } };
}
