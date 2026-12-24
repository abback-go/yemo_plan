// OWNER: duel/foe. The three paving stones he rips out of the floor. They are bones of his own mesh
// (model.js), so they share his material, light and shadow; this file only moves them.
//   out      not there                    rise    break out of the floor and climb to the hand
//   orbit    circle the raised hand       fly     thrown, swept against the player
//   back     returned by a perfect parry  (then: gone again)
import * as THREE from 'three';
import { clamp, smoothstep } from '../../ai/kit/rig.js';
import { DEV } from '../events.js';
import { ATTACKS } from './tuning.js';
import { SHARD_COUNT } from './model.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const A = ATTACKS.shards;
const _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

export function createShards(ctx, duel, offer, report) {
  const list = Array.from({ length: SHARD_COUNT }, (_, i) => ({
    i, state: 'out', t: 0, position: V(), prev: V(), vel: V(), from: V(), spin: V(1, 0, 0), rate: 0, ang: 0, returned: false, spent: false, passed: false, start: V(),
  }));
  const hide = (s) => { s.state = 'out'; s.returned = s.spent = false; };
  const shatter = (s, surface, at = s.position, normal = null) => { const direction = s.vel.clone().normalize(); report({ phase: 'impact', attack: 'shards', position: at.clone(), direction, normal: normal ? normal.clone() : direction.clone().negate(), index: s.i, surface, level: 0.5 }); hide(s); };

  const api = {
    list,
    get held() { return list.some((s) => s.state === 'orbit' || s.state === 'rise'); },
    get flying() { return list.some((s) => s.state === 'fly' || s.state === 'back'); },
    clear() { for (const s of list) hide(s); },
    /** The hand is in the floor: three stones break loose around `at`. */
    rip(at, floorY, rng) {
      for (const s of list) {
        const a = s.i * 2.1 + rng.float(-0.3, 0.3), r = 0.24 + 0.1 * s.i;
        Object.assign(s, { state: 'rise', t: -0.035 * s.i, ang: rng.float(0, 6), rate: rng.float(5, 9) * (s.i & 1 ? -1 : 1), returned: false, spent: false, passed: false });
        s.from.set(at.x + Math.cos(a) * r, floorY - 0.16, at.z + Math.sin(a) * r);
        s.position.copy(s.from); s.prev.copy(s.from); s.vel.set(0, 0, 0);
        s.spin.set(rng.float(-1, 1), rng.float(-0.4, 0.4), rng.float(-1, 1)).normalize();
      }
    },
    /** Let stone i go toward `target`. */
    launch(i, target) {
      const s = list[i];
      if (s.state !== 'orbit' && s.state !== 'rise') return null;
      s.state = 'fly'; s.t = 0; s.start.copy(s.position);
      s.vel.subVectors(target, s.position).normalize().multiplyScalar(A.speed);
      s.spin.crossVectors(s.vel, _a.set(0, 1, 0)).normalize(); s.rate = 26;
      return s;
    },
    /** He lost his grip: what still hung in the air drops where it is. */
    drop() { for (const s of list) if (s.state === 'orbit' || s.state === 'rise') { s.state = 'fall'; s.t = 0; s.vel.set(s.vel.x * 0.3, 0.5, s.vel.z * 0.3); } },

    /** hand: world point the stones circle. */
    tick(dt, hand, e) {
      const P = ctx.player;
      for (const s of list) {
        if (s.state === 'out') continue;
        s.t += dt; s.ang += s.rate * dt; s.prev.copy(s.position);
        if (s.state === 'rise' || s.state === 'orbit') {
          const a = s.t * 5.2 + s.i * (Math.PI * 2 / 3), r = 0.34 + 0.03 * Math.sin(s.t * 9 + s.i);
          _a.set(hand.x + Math.cos(a) * r, hand.y + 0.16 + 0.07 * Math.sin(a * 1.7 + s.i * 2), hand.z + Math.sin(a) * r);
          const u = clamp(s.t / 0.26, 0, 1);
          if (s.state === 'rise') {
            // jerk free of the floor, hang for a heartbeat, then get snatched up to the hand
            const k = u * u * (3 - 2 * u), lift = 0.5 * smoothstep(0, 0.35, u);
            s.position.copy(s.from); s.position.y += lift;
            s.position.lerp(_a, k * k);
            if (u >= 1) s.state = 'orbit';
          } else s.position.lerp(_a, 1 - Math.exp(-30 * dt));
          if (dt > 0) s.vel.subVectors(s.position, s.prev).multiplyScalar(1 / dt);
        } else if (s.state === 'fall') {
          s.vel.y -= 12 * dt; s.position.addScaledVector(s.vel, dt);
          if (s.position.y < e.position.y + 0.06) { s.position.y = e.position.y + 0.06; shatter(s, 'stone'); }
        } else if (s.state === 'fly') {
          const step = A.speed * dt, dir = _b.copy(s.vel).normalize();
          const top = _a.copy(P.position); top.y += P.height - P.radius;
          const hit = P.alive && !s.passed ? sweepCapsule(s.position, dir, step, P.position, P.radius, top.y, 0.15) : -1;
          const wall = ctx.physics.raycast(s.position, dir, step + 0.12, { hitboxes: false });
          if (hit >= 0 && !(wall && wall.distance < hit)) {
            s.position.addScaledVector(dir, hit);
            const r = offer({ attack: 'shards', index: s.i, source: 'shard', amount: A.amount[s.i], position: s.position.clone(), direction: dir.clone(), shard: s });
            if (r === 'perfect') { if (!s.returned) { s.state = 'back'; s.t = 0; s.start.copy(s.position); s.spent = false; } else s.state = 'theirs'; }
            else if (r === 'dodge' || r === 'none') s.position.addScaledVector(dir, step - hit), s.passed = true;
            else shatter(s, r === 'parry' ? 'steel' : 'flesh');
          } else if (wall) { s.position.copy(wall.point); shatter(s, wall.surface || 'stone', s.position, wall.normal); } else s.position.addScaledVector(dir, step);
          if (s.t > 2) hide(s);
        } else if (s.state === 'theirs') {
          // combat flies it now (combat/shots.js): same stone, other owner
          if (dt > 0) s.vel.subVectors(s.position, s.prev);
          if (s.spent) shatter(s, 'stone'); else if (s.t > 2) hide(s);
        } else if (s.state === 'back') {
          if (!e.alive) { hide(s); continue; }
          const T = clamp(s.start.distanceTo(e.position) / 46, 0.12, 0.7), u = clamp(s.t / T, 0, 1);
          e.getAimPoint(_a);
          s.position.lerpVectors(s.start, _a, u); s.position.y += Math.sin(u * Math.PI) * 0.5;
          s.vel.subVectors(s.position, s.prev);
          if (u >= 1) {
            const dir = _b.subVectors(_a, s.start).setY(0).normalize().clone(), at = _a.clone().addScaledVector(dir, -0.4);
            const info = { part: 'body', kind: 'shard_return', position: at, direction: dir, normal: dir.clone().negate(), attacker: P, sourcePosition: s.start.clone(), multiplied: true, poise: A.returnedPoise, strength: 0.7 };
            const r = ctx.spells.dealDamage(e, A.returned, info);
            if (r.applied > 0 || r.killed) ctx.events.emit(DEV.HIT, { id: 'shard_return', target: e, part: 'body', position: at.clone(), normal: info.normal.clone(), direction: dir.clone(), amount: r.applied, strength: 0.7, weak: false, killed: r.killed, ranged: true });
            shatter(s, 'stone', at);
          }
        }
      }
    },
    /** Write the bones (world -> the body's own space). */
    pose(rig, obj) {
      _m.copy(obj.matrixWorld).invert();
      obj.getWorldQuaternion(_q).invert();
      for (const s of list) {
        const b = rig.b('shard' + s.i);
        b.scale.setScalar(s.state === 'out' ? 0 : 1);
        if (s.state === 'out') { b.position.set(0, 1.4, 0); b.updateMatrixWorld(true); continue; }
        b.position.copy(s.position).applyMatrix4(_m);
        b.quaternion.setFromAxisAngle(s.spin, s.ang).premultiply(_q);
        b.updateMatrixWorld(true);
      }
    },
  };
  return api;
}

/** Distance along dir at which a ball of radius r meets the upright capsule, or -1. */
export function sweepCapsule(o, dir, len, feet, radius, topY, r) {
  const R = radius + r, N = Math.max(1, Math.ceil(len / 0.05));
  for (let k = 0; k <= N; k++) {
    const d = len * k / N, x = o.x + dir.x * d - feet.x, z = o.z + dir.z * d - feet.z, y = o.y + dir.y * d;
    const cy = clamp(y, feet.y + radius, topY);
    if (x * x + z * z + (y - cy) * (y - cy) < R * R) return d;
  }
  return -1;
}
