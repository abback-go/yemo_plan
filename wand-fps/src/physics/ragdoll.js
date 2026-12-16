// OWNER: core (physics). Verlet ragdolls: particles + distance constraints
// (equality and range), angle limits expressed as range constraints, sphere-
// vs-static-world collision with friction, continuous collision for fast
// particles, impulses at a hit point, sleeping, and segment transforms that
// drive meshes. Def format documented in ./NOTES.md.
import * as THREE from 'three';

const V = () => new THREE.Vector3();
const _v = V(), _w = V(), _n = V(), _cp = V(), _x = V(), _y = V(), _z = V(), _mn = V(), _mx = V();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V(), _p = V();

export const RAGDOLL_DEFAULTS = {
  gravity: 16,          // m/s² (a little heavier than 9.81 reads better in games)
  damping: 0.998,       // per 120 Hz step, air drag
  friction: 0.18,       // fraction of tangential velocity removed per contact step
  staticFriction: 0.45, // m/s: slower tangential sliding sticks (Coulomb-style static friction)
  restitution: 0.08,
  iterations: 8,
  sleepSpeed: 0.12,     // m/s; below this for sleepTime -> asleep
  sleepTime: 0.35,
  maxAwake: 7,          // seconds; forced sleep afterwards
  maxDv: 25,            // cap per-particle velocity change from an impulse
};
const MAX_ACTIVE = 10;

let RID = 1;

export function createRagdollSystem(world) {
  const list = [];

  function resolveIndex(rd, k) {
    if (typeof k === 'number') return k;
    const i = rd.index[k];
    if (i === undefined) throw new Error(`ragdoll: unknown particle "${k}"`);
    return i;
  }

  function create(def) {
    if (!def || !Array.isArray(def.particles) || def.particles.length === 0) return null;
    const o = { ...RAGDOLL_DEFAULTS, ...def };
    const dt = 1 / 120;
    const rd = {
      id: RID++, def, particles: [], constraints: [], segments: [], index: {}, bindings: [],
      asleep: false, frozen: false, age: 0, still: 0, lastImpact: -1,
      gravity: o.gravity, damping: o.damping, friction: o.friction, staticFriction: o.staticFriction, restitution: o.restitution,
      iterations: o.iterations, sleepSpeed: o.sleepSpeed, sleepTime: o.sleepTime, maxAwake: o.maxAwake, maxDv: o.maxDv,
      surface: def.surface || 'flesh', userData: def.userData || {},
    };
    def.particles.forEach((pd, i) => {
      const pos = pd.position.clone();
      const mass = pd.mass ?? 1;
      rd.particles.push({ name: pd.name || String(i), position: pos, prev: pos.clone(), radius: pd.radius ?? 0.08, mass, invMass: mass > 0 ? 1 / mass : 0, contact: false, normal: V(), contactSurface: null });
      if (pd.name) rd.index[pd.name] = i;
    });
    const P = rd.particles;
    for (const c of def.constraints || []) {
      const a = resolveIndex(rd, c.a), b = resolveIndex(rd, c.b);
      const rest = c.length ?? P[a].position.distanceTo(P[b].position);
      const k = { a, b, rest, min: null, max: null, stiffness: c.stiffness ?? 1 };
      if (c.min !== undefined || c.max !== undefined) {
        k.min = c.min !== undefined ? (c.relative === false ? c.min : c.min * rest) : 0;
        k.max = c.max !== undefined ? (c.relative === false ? c.max : c.max * rest) : Infinity;
      }
      rd.constraints.push(k);
    }
    for (const l of def.limits || []) {
      // angle at b between (a-b) and (c-b) in [min,max] radians -> |a-c| range
      const a = resolveIndex(rd, l.a), b = resolveIndex(rd, l.b), c = resolveIndex(rd, l.c);
      const L1 = P[a].position.distanceTo(P[b].position), L2 = P[c].position.distanceTo(P[b].position);
      const d = (ang) => Math.sqrt(Math.max(0, L1 * L1 + L2 * L2 - 2 * L1 * L2 * Math.cos(ang)));
      rd.constraints.push({ a, b: c, rest: d((l.min + l.max) / 2), min: d(l.min ?? 0), max: d(l.max ?? Math.PI), stiffness: l.stiffness ?? 0.8 });
    }
    for (const s of def.segments || []) {
      rd.segments.push({ name: s.name, a: resolveIndex(rd, s.a), b: resolveIndex(rd, s.b), ref: s.ref ? [resolveIndex(rd, s.ref[0]), resolveIndex(rd, s.ref[1])] : null });
    }
    if (def.velocity) for (const p of P) p.prev.addScaledVector(def.velocity, -dt);
    if (def.impulse) applyImpulse(rd, def.impulse.point, def.impulse.vector);

    // public methods
    rd.applyImpulse = (point, vector) => applyImpulse(rd, point, vector);
    rd.wake = () => { if (!rd.frozen) { rd.asleep = false; rd.still = 0; } };
    rd.particle = (name) => P[resolveIndex(rd, name)];
    rd.center = (out = V()) => { out.set(0, 0, 0); for (const p of P) out.add(p.position); return out.multiplyScalar(1 / P.length); };
    rd.getSegment = (name, outPos, outQuat) => getSegment(rd, name, outPos, outQuat);
    rd.attach = (segName, object) => attach(rd, segName, object);
    rd.detach = (object) => { rd.bindings = rd.bindings.filter((b) => b.object !== object); };
    rd.sync = () => syncRagdoll(rd);
    rd.dispose = () => { const i = list.indexOf(rd); if (i >= 0) list.splice(i, 1); rd.disposed = true; };
    list.push(rd);
    // cap simultaneously simulated ragdolls: freeze the oldest awake ones
    let awake = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      if (r.asleep) continue;
      if (++awake > MAX_ACTIVE) { r.asleep = true; r.frozen = true; }
    }
    return rd;
  }

  function applyImpulse(rd, point, vector) {
    const P = rd.particles;
    let wsum = 0;
    const ws = new Array(P.length);
    for (let i = 0; i < P.length; i++) {
      const d = P[i].position.distanceTo(point);
      const w = Math.exp(-(d * d) / (0.35 * 0.35));
      ws[i] = w; wsum += w;
    }
    if (wsum < 1e-6) { for (let i = 0; i < P.length; i++) ws[i] = 1; wsum = P.length; }
    const dt = 1 / 120;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (p.invMass === 0) continue;
      _v.copy(vector).multiplyScalar((ws[i] / wsum) * p.invMass);
      const l = _v.length();
      if (l > rd.maxDv) _v.multiplyScalar(rd.maxDv / l);
      p.prev.addScaledVector(_v, -dt);
    }
    if (!rd.frozen) { rd.asleep = false; rd.still = 0; }
  }

  function satisfy(rd) {
    const P = rd.particles;
    for (const c of rd.constraints) {
      const pa = P[c.a], pb = P[c.b];
      _v.subVectors(pb.position, pa.position);
      const d = _v.length();
      if (d < 1e-9) continue;
      let target;
      if (c.min === null) target = c.rest;
      else if (d < c.min) target = c.min;
      else if (d > c.max) target = c.max;
      else continue;
      const wsum = pa.invMass + pb.invMass;
      if (wsum === 0) continue;
      const diff = ((d - target) / d) * c.stiffness / wsum;
      pa.position.addScaledVector(_v, diff * pa.invMass);
      pb.position.addScaledVector(_v, -diff * pb.invMass);
    }
  }

  function collide(rd, cands) {
    const P = rd.particles;
    for (const p of P) {
      for (let i = 0; i < cands.length; i++) {
        const prim = cands[i];
        if (!prim.collider.enabled) continue;
        const r = p.radius;
        if (prim.max.x < p.position.x - r || prim.min.x > p.position.x + r || prim.max.y < p.position.y - r || prim.min.y > p.position.y + r || prim.max.z < p.position.z - r || prim.min.z > p.position.z + r) continue;
        const depth = world.sphereContact(prim, p.position, r, p.prev, _n, _cp);
        if (depth <= 1e-6) continue;
        p.position.addScaledVector(_n, depth);
        if (!p.contact || _n.y > p.normal.y) { p.normal.copy(_n); p.contactSurface = prim.collider.surface; }
        p.contact = true;
      }
    }
  }

  function stepOne(rd, dt) {
    const P = rd.particles;
    rd.age += dt;
    const g = rd.gravity * dt * dt;
    // integrate
    _mn.set(Infinity, Infinity, Infinity); _mx.set(-Infinity, -Infinity, -Infinity);
    let maxR = 0;
    for (const p of P) {
      _v.subVectors(p.position, p.prev).multiplyScalar(rd.damping);
      p.prev.copy(p.position);
      p.position.add(_v);
      if (p.invMass > 0) p.position.y -= g;
      p.contact = false;
      _mn.min(p.prev).min(p.position); _mx.max(p.prev).max(p.position);
      if (p.radius > maxR) maxR = p.radius;
    }
    // continuous collision for fast particles (avoid tunnelling thin floors)
    for (const p of P) {
      _v.subVectors(p.position, p.prev);
      const len = _v.length();
      if (len > p.radius * 0.6) {
        const hit = world.raycastStatic(p.prev, _v, len + p.radius);
        if (hit && hit.distance < len + p.radius) {
          const back = Math.max(0, hit.distance - p.radius);
          p.position.copy(p.prev).addScaledVector(_v, back / len);
        }
      }
    }
    _mn.addScalar(-maxR - 0.05); _mx.addScalar(maxR + 0.05);
    const cands = world.gather(_mn, _mx).slice();
    // pre-collision normal speeds for impact events
    for (let it = 0; it < rd.iterations; it++) {
      satisfy(rd);
      collide(rd, cands);
    }
    // friction / restitution on contacting particles
    let maxSpeed = 0, sumSpeed = 0, impact = 0, impactP = null;
    for (const p of P) {
      _v.subVectors(p.position, p.prev);
      if (p.contact) {
        const vn = _v.dot(p.normal);
        _w.copy(p.normal).multiplyScalar(vn);       // normal part
        _x.subVectors(_v, _w);                       // tangential part
        if (_x.length() < rd.staticFriction * dt * Math.max(0.2, p.normal.y)) _x.set(0, 0, 0);
        else _x.multiplyScalar(1 - rd.friction);
        const vnOut = vn < 0 ? -vn * rd.restitution : vn;
        if (vn < 0 && -vn / dt > impact) { impact = -vn / dt; impactP = p; }
        _v.copy(_x).addScaledVector(p.normal, vnOut);
        p.prev.subVectors(p.position, _v);
      }
      const sp = _v.length() / dt;
      sumSpeed += sp;
      if (sp > maxSpeed) maxSpeed = sp;
    }
    if (impactP && impact > 3 && rd.age - rd.lastImpact > 0.12 && world.events) {
      rd.lastImpact = rd.age;
      world.events.emit('physics:impact', { position: impactP.position.clone(), speed: impact, surface: impactP.contactSurface || 'stone', kind: 'ragdoll', ragdoll: rd });
    }
    // settle faster when nearly at rest
    if (maxSpeed < 0.6) for (const p of P) { _v.subVectors(p.position, p.prev).multiplyScalar(0.85); p.prev.subVectors(p.position, _v); }
    const avgSpeed = sumSpeed / P.length;
    if (avgSpeed < rd.sleepSpeed && maxSpeed < rd.sleepSpeed * 2.5) rd.still += dt; else rd.still = 0;
    if (rd.still > rd.sleepTime || rd.age > rd.maxAwake) {
      rd.asleep = true;
      for (const p of P) p.prev.copy(p.position);
    }
  }

  function step(dt) {
    for (let i = 0; i < list.length; i++) {
      const rd = list[i];
      if (rd.asleep) continue;
      stepOne(rd, dt);
    }
  }

  function getSegment(rd, name, outPos, outQuat) {
    const seg = typeof name === 'number' ? rd.segments[name] : rd.segments.find((s) => s.name === name);
    if (!seg) return false;
    const P = rd.particles;
    const a = P[seg.a].position, b = P[seg.b].position;
    if (outPos) outPos.copy(a);
    if (outQuat) {
      _y.subVectors(b, a);
      if (_y.lengthSq() < 1e-12) _y.set(0, 1, 0); else _y.normalize();
      if (seg.ref) _x.subVectors(P[seg.ref[1]].position, P[seg.ref[0]].position);
      else _x.set(1, 0, 0);
      _x.addScaledVector(_y, -_x.dot(_y));
      if (_x.lengthSq() < 1e-8) { _x.set(1, 0, 0).addScaledVector(_y, -_y.x); if (_x.lengthSq() < 1e-8) _x.set(0, 0, 1).addScaledVector(_y, -_y.z); }
      _x.normalize();
      _z.crossVectors(_x, _y);
      _m.makeBasis(_x, _y, _z);
      outQuat.setFromRotationMatrix(_m);
    }
    return true;
  }

  const _sp = V(), _sq = new THREE.Quaternion(), _one = new THREE.Vector3(1, 1, 1);
  function segMatrix(rd, segName, out) {
    if (!getSegment(rd, segName, _sp, _sq)) return null;
    return out.compose(_sp, _sq, _one);
  }

  function attach(rd, segName, object) {
    object.updateWorldMatrix(true, false);
    const sm = segMatrix(rd, segName, new THREE.Matrix4());
    if (!sm) return null;
    const offset = sm.clone().invert().multiply(object.matrixWorld);
    const b = { object, seg: segName, offset };
    rd.bindings.push(b);
    rd.syncedAsleep = false;
    return b;
  }

  function syncRagdoll(rd) {
    for (const b of rd.bindings) {
      if (!segMatrix(rd, b.seg, _m)) continue;
      _m.multiply(b.offset);                         // desired world matrix
      const parent = b.object.parent;
      if (parent) { parent.updateWorldMatrix(true, false); _m2.copy(parent.matrixWorld).invert().multiply(_m); }
      else _m2.copy(_m);
      _m2.decompose(b.object.position, b.object.quaternion, _s);
      b.object.scale.copy(_s);
    }
  }

  function sync() {
    for (const rd of list) {
      if (!rd.bindings.length || (rd.asleep && rd.syncedAsleep)) continue;
      syncRagdoll(rd);
      rd.syncedAsleep = rd.asleep;
    }
  }

  function clear() { list.length = 0; }

  return { list, create, step, sync, clear };
}

// ---------------------------------------------------------------------------
// Humanoid template (1.8 m, facing -Z at yaw 0, character's right = +X).
const HUMANOID = [
  ['head', 0, 1.68, 0, 0.12, 5],
  ['neck', 0, 1.50, 0, 0.07, 3],
  ['shoulder_l', -0.19, 1.43, 0, 0.07, 3],
  ['shoulder_r', 0.19, 1.43, 0, 0.07, 3],
  ['chest', 0, 1.24, -0.03, 0.14, 12],
  ['pelvis', 0, 0.98, 0, 0.13, 12],
  ['hip_l', -0.1, 0.9, 0, 0.08, 4],
  ['hip_r', 0.1, 0.9, 0, 0.08, 4],
  ['elbow_l', -0.23, 1.13, 0.01, 0.05, 2],
  ['elbow_r', 0.23, 1.13, 0.01, 0.05, 2],
  ['hand_l', -0.25, 0.86, -0.04, 0.05, 1.5],
  ['hand_r', 0.25, 0.86, -0.04, 0.05, 1.5],
  ['knee_l', -0.11, 0.5, -0.03, 0.06, 4],
  ['knee_r', 0.11, 0.5, -0.03, 0.06, 4],
  ['foot_l', -0.11, 0.08, 0.02, 0.06, 2],
  ['foot_r', 0.11, 0.08, 0.02, 0.06, 2],
];
const RIGID = [
  ['head', 'neck'], ['neck', 'shoulder_l'], ['neck', 'shoulder_r'], ['shoulder_l', 'shoulder_r'],
  ['neck', 'chest'], ['shoulder_l', 'chest'], ['shoulder_r', 'chest'], ['chest', 'pelvis'],
  ['pelvis', 'hip_l'], ['pelvis', 'hip_r'], ['hip_l', 'hip_r'],
  ['shoulder_l', 'elbow_l'], ['elbow_l', 'hand_l'], ['shoulder_r', 'elbow_r'], ['elbow_r', 'hand_r'],
  ['hip_l', 'knee_l'], ['knee_l', 'foot_l'], ['hip_r', 'knee_r'], ['knee_r', 'foot_r'],
];
const RANGES = [
  // [a, b, minScale, maxScale] relative to rest length
  ['head', 'shoulder_l', 0.82, 1.12], ['head', 'shoulder_r', 0.82, 1.12], ['head', 'chest', 0.85, 1.08],
  ['shoulder_l', 'hip_l', 0.86, 1.05], ['shoulder_r', 'hip_r', 0.86, 1.05],
  ['shoulder_l', 'hip_r', 0.9, 1.05], ['shoulder_r', 'hip_l', 0.9, 1.05],
  ['chest', 'hip_l', 0.85, 1.1], ['chest', 'hip_r', 0.85, 1.1],
  ['chest', 'knee_l', 0.55, 1.06], ['chest', 'knee_r', 0.55, 1.06],          // hip flexion limit
  ['knee_l', 'knee_r', 0.6, 4.5],                                             // legs don't merge
  ['elbow_l', 'shoulder_r', 0.7, 2.0], ['elbow_r', 'shoulder_l', 0.7, 2.0],   // arms don't pass through chest
  ['hand_l', 'chest', 0.35, 3], ['hand_r', 'chest', 0.35, 3],
];
const LIMITS = [
  ['shoulder_l', 'elbow_l', 'hand_l', THREE.MathUtils.degToRad(28), THREE.MathUtils.degToRad(178)],
  ['shoulder_r', 'elbow_r', 'hand_r', THREE.MathUtils.degToRad(28), THREE.MathUtils.degToRad(178)],
  ['hip_l', 'knee_l', 'foot_l', THREE.MathUtils.degToRad(35), THREE.MathUtils.degToRad(178)],
  ['hip_r', 'knee_r', 'foot_r', THREE.MathUtils.degToRad(35), THREE.MathUtils.degToRad(178)],
  ['neck', 'chest', 'pelvis', THREE.MathUtils.degToRad(120), THREE.MathUtils.degToRad(180)],
];
const SEGMENTS = [
  ['head', 'neck', 'head', ['shoulder_l', 'shoulder_r']],
  ['torso', 'pelvis', 'neck', ['shoulder_l', 'shoulder_r']],
  ['hips', 'pelvis', 'chest', ['hip_l', 'hip_r']],
  ['upperarm_l', 'shoulder_l', 'elbow_l', ['shoulder_l', 'shoulder_r']],
  ['forearm_l', 'elbow_l', 'hand_l', ['shoulder_l', 'shoulder_r']],
  ['upperarm_r', 'shoulder_r', 'elbow_r', ['shoulder_l', 'shoulder_r']],
  ['forearm_r', 'elbow_r', 'hand_r', ['shoulder_l', 'shoulder_r']],
  ['thigh_l', 'hip_l', 'knee_l', ['hip_l', 'hip_r']],
  ['shin_l', 'knee_l', 'foot_l', ['hip_l', 'hip_r']],
  ['thigh_r', 'hip_r', 'knee_r', ['hip_l', 'hip_r']],
  ['shin_r', 'knee_r', 'foot_r', ['hip_l', 'hip_r']],
];
export const HUMANOID_PARTICLES = HUMANOID.map((h) => h[0]);
export const HUMANOID_SEGMENTS = SEGMENTS.map((s) => s[0]);

/**
 * Build a humanoid ragdoll def.
 * opts: { position (feet, world), yaw=0, scale=1, mass=65, joints:{name:Vector3 world},
 *         velocity, impulse:{point,vector}, surface, radiusScale=1, ...overrides }
 */
export function humanoidRagdollDef(opts = {}) {
  const pos = opts.position || new THREE.Vector3();
  const yaw = opts.yaw || 0, sc = opts.scale ?? 1, rs = opts.radiusScale ?? 1;
  const massScale = (opts.mass ?? 65) / 65;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const joints = opts.joints || {};
  const particles = HUMANOID.map(([name, x, y, z, r, m]) => {
    let p;
    if (joints[name]) p = joints[name].clone();
    else {
      const lx = x * sc, lz = z * sc;
      // rotate around Y by yaw (yaw 0 faces -Z)
      p = new THREE.Vector3(pos.x + lx * cos + lz * sin, pos.y + y * sc, pos.z - lx * sin + lz * cos);
    }
    return { name, position: p, radius: r * sc * rs, mass: m * massScale };
  });
  const constraints = RIGID.map(([a, b]) => ({ a, b }));
  for (const [a, b, mn, mx] of RANGES) constraints.push({ a, b, min: mn, max: mx });
  const limits = LIMITS.map(([a, b, c, min, max]) => ({ a, b, c, min, max }));
  const segments = SEGMENTS.map(([name, a, b, ref]) => ({ name, a, b, ref }));
  const { position: _p0, yaw: _y0, scale: _s0, joints: _j0, mass: _m0, radiusScale: _r0, ...rest } = opts;
  return { particles, constraints, limits, segments, ...rest };
}
