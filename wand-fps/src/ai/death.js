// OWNER: ai. Deaths: battle-mage ragdoll (physics.humanoidRagdollDef) that
// later burns to ash, sentinel shatter (every piece bone becomes a rigid
// ragdoll piece plus hidden rubble chunks), wraith dissolve. Corpses fade out
// and return their body to the pool.
//
// r1: the battle-mage gets a directional death impulse at the hit part
// (headshot 220 N·s + 20 % lift, body 160, limb 110) plus a procedural death
// reaction baked into the first ragdoll velocities (head snap along the shot,
// knee buckle, spine twist toward the hit side) and tighter trunk limits so
// it does not fold into a fetal heap. Eye / wand / vial glows fade over 1.2-2 s.
// The sentinel throws its boulders up and out (away from water), keeps the
// molten cracks glowing for seconds and leaves embers + grit (vfx).
import * as THREE from 'three';
import { clamp } from './kit/rig.js';

const V = () => new THREE.Vector3();
const _a = V(), _b = V();
const UP = new THREE.Vector3(0, 1, 0);

// battle-mage bone -> humanoid particle
const JOINTS = {
  neck: 'neck', shoulder_l: 'upperarm_l', shoulder_r: 'upperarm_r', pelvis: 'hips', hip_l: 'thigh_l', hip_r: 'thigh_r',
  elbow_l: 'forearm_l', elbow_r: 'forearm_r', knee_l: 'shin_l', knee_r: 'shin_r', foot_l: 'foot_l', foot_r: 'foot_r',
};
const ATTACH = [['hips', 'hips'], ['torso', 'spine'], ['head', 'head'], ['upperarm_l', 'upperarm_l'], ['forearm_l', 'forearm_l'],
  ['upperarm_r', 'upperarm_r'], ['forearm_r', 'forearm_r'], ['thigh_l', 'thigh_l'], ['shin_l', 'shin_l'], ['thigh_r', 'thigh_r'], ['shin_r', 'shin_r']];

function humanoidJoints(e) {
  const r = e.rig, J = {};
  for (const [p, b] of Object.entries(JOINTS)) J[p] = r.worldPos(b, V());
  J.head = r.localToWorld('head', 0, 0.09, -0.005, V());
  J.chest = r.worldPos('spine', V()).lerp(r.worldPos('chest', _a), 0.7);
  J.hand_l = r.localToWorld('hand_l', 0, -0.05, 0, V());
  J.hand_r = r.localToWorld('hand_r', 0, -0.05, 0, V());
  return J;
}

/** Death impulse (N·s) per hit part. */
const IMPULSE = { head: 220, body: 160, limb: 110 };

/**
 * Battle-mage ragdoll. hit: { point, dir (unit, shot travel), part, explosion, vector? }.
 * Returns the ragdoll (or null when physics refuses).
 */
export function ragdollBattlemage(ctx, e, hit) {
  const ph = ctx.physics;
  if (!ph.createRagdoll || !ph.humanoidRagdollDef) return null;
  e.object3d.updateMatrixWorld(true);
  const J = humanoidJoints(e);
  const crouched = (e.anim.crouch.x || 0) > 0.3;
  const vel = e.velocity.clone(); vel.y = Math.max(0, vel.y);
  // a crouched pose would bake shortened range limits into the def: build the
  // standing template and move the particles onto the pose instead
  const def = ph.humanoidRagdollDef(crouched
    ? { position: e.position.clone(), yaw: e.yaw, mass: 70, surface: 'flesh' }
    : { position: e.position.clone(), yaw: e.yaw, joints: J, mass: 70, surface: 'flesh', velocity: vel });
  // tighter trunk: no fetal fold (hip flexion, head-to-pelvis, neck-to-knee)
  for (const c of def.constraints) if (c.a === 'chest' && (c.b === 'knee_l' || c.b === 'knee_r')) c.min = 0.74;
  def.constraints.push({ a: 'head', b: 'pelvis', min: 0.84, max: 1.04 }, { a: 'neck', b: 'knee_l', min: 0.72, max: 1.08 }, { a: 'neck', b: 'knee_r', min: 0.72, max: 1.08 });
  const rd = ph.createRagdoll(def);
  if (!rd) return null;
  const dt = 1 / 120;
  if (crouched) {
    for (const p of rd.particles) { const j = J[p.name]; if (j) { p.position.copy(j); p.prev.copy(j).addScaledVector(vel, -dt); } }
  }
  // ---- directional impulse at the hit part
  const dir = (hit && hit.dir ? hit.dir.clone() : V().set(0, 0, 1)).setY(0);
  if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
  dir.normalize();
  const part = (hit && hit.part) || 'body';
  const at = part === 'head' ? J.head : (hit && hit.point ? hit.point.clone() : J.chest);
  const mag = IMPULSE[part] ?? IMPULSE.body;
  const imp = dir.clone().multiplyScalar(mag).addScaledVector(UP, mag * (part === 'head' ? 0.2 : 0.08));
  if (hit && hit.explosion && hit.vector) imp.add(hit.vector);
  rd.applyImpulse(at, imp);
  // ---- procedural death reaction, baked into the first velocities
  const kick = (name, v) => { const p = rd.particle(name); if (p) p.prev.addScaledVector(v, -dt); };
  const fw = V().set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw)), rt = V().set(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
  if (part === 'head') kick('head', _a.copy(dir).multiplyScalar(3.2).addScaledVector(UP, 0.6));
  // knees buckle forward and down, so the body folds at the knees instead of tipping as a plank
  for (const k of ['knee_l', 'knee_r']) kick(k, _a.copy(fw).multiplyScalar(0.8).addScaledVector(UP, -1.3));
  // spine twist toward the hit side
  const side = hit && hit.point ? Math.sign(_b.copy(hit.point).sub(J.chest).dot(rt)) || 1 : (e.id % 2 ? 1 : -1);
  kick(side > 0 ? 'shoulder_r' : 'shoulder_l', _a.copy(dir).multiplyScalar(1.8));
  kick(side > 0 ? 'shoulder_l' : 'shoulder_r', _a.copy(dir).multiplyScalar(-0.6).addScaledVector(rt, side * 0.4));
  // the casting arm flings out
  kick(side > 0 ? 'hand_r' : 'hand_l', _a.copy(rt).multiplyScalar(side * 2.2).addScaledVector(UP, 1.0));
  for (const [seg, bone] of ATTACH) rd.attach(seg, e.rig.b(bone));
  return rd;
}

/** Sentinel shatter: one rigid 3-particle body per piece, no joints between them. */
export function shatterSentinel(ctx, e, hit, rng) {
  const ph = ctx.physics;
  if (!ph.createRagdoll) return null;
  const tpl = e.tpl, rig = e.rig;
  rig.collapsed = null;
  for (const c of tpl.chunks) rig.b(c.bone).scale.set(1, 1, 1);
  e.object3d.updateMatrixWorld(true);
  const core = rig.localToWorld('chest', 0, -0.05, 0.1, V());
  const particles = [], constraints = [], segments = [];
  const pieces = Object.entries(tpl.pieces).map(([bone, d]) => [bone, d.r, d.c, false]).concat(tpl.chunks.map((c) => [c.bone, c.r, [0, 0, 0], true]));
  const dt = 1 / 120;
  const base = e.velocity.clone(); base.y = Math.max(0, base.y);
  const lowBones = /^(thigh|shin|foot)/;
  for (const [bone, r, cc, chunk] of pieces) {
    const b = rig.b(bone);
    const c = _a.set(cc[0], cc[1], cc[2]);
    const s = Math.max(0.06, r * 0.8);
    const p0 = c.clone().applyMatrix4(b.matrixWorld);
    const p1 = c.clone().add(_b.set(0, s, 0)).applyMatrix4(b.matrixWorld);
    const p2 = c.clone().add(_b.set(s, 0, 0)).applyMatrix4(b.matrixWorld);
    const out = p0.clone().sub(core); out.y = 0;
    if (out.lengthSq() < 1e-4) out.set(rng.float(-1, 1), 0, rng.float(-1, 1));
    out.normalize();
    const low = lowBones.test(bone);
    const sp = chunk ? rng.float(2.5, 5) : low ? rng.float(0.3, 0.9) : rng.float(1.4, 2.9);
    const v = out.multiplyScalar(sp).add(base);
    v.y += chunk ? rng.float(2.0, 4.0) : low ? rng.float(0, 0.6) : rng.float(1.6, 3.2) * (p0.y - e.position.y > 1.5 ? 1 : 0.6);
    if (hit && hit.vector) v.addScaledVector(hit.vector, chunk ? 0.03 : 0.012);
    // keep the debris out of water (fountains, basins): flip the horizontal throw if it would land wet
    const land = _b.set(p0.x + v.x * 0.5, p0.y + 0.6, p0.z + v.z * 0.5);
    const g = ph.groundAt(land, 4);
    if (g && g.surface === 'water') { v.x = -v.x; v.z = -v.z; }
    const k = particles.length;
    const rad = Math.max(0.05, r * 0.55), mass = chunk ? 2 : 8 + r * 40;
    for (const p of [p0, p1, p2]) particles.push({ name: `${bone}:${particles.length - k}`, position: p, radius: rad, mass });
    constraints.push({ a: k, b: k + 1 }, { a: k, b: k + 2 }, { a: k + 1, b: k + 2 });
    segments.push({ name: bone, a: k, b: k + 1, ref: [k, k + 2] });
    // tumble
    const spin = V().set(rng.float(-1, 1), rng.float(-1, 1), rng.float(-1, 1)).multiplyScalar(chunk ? 3 : low ? 0.6 : 2.2);
    for (let q = 0; q < 3; q++) {
      const P = particles[k + q];
      const w = V().crossVectors(spin, V().subVectors(P.position, p0));
      P.vel = v.clone().add(w);
    }
  }
  const rd = ph.createRagdoll({ particles, constraints, segments, iterations: 4, surface: 'stone', maxAwake: 5, friction: 0.4, restitution: 0.14, sleepSpeed: 0.2 });
  if (!rd) return null;
  rd.particles.forEach((p, i) => { const v = particles[i].vel; if (v) p.prev.copy(p.position).addScaledVector(v, -dt); });
  // attach parent-first (template order)
  for (const name of tpl.tpl.names) if (name !== 'root' && (tpl.pieces[name] || name.startsWith('chunk'))) rd.attach(name, rig.b(name));
  // grit puff + lingering embers (vfx is optional)
  const vfx = ctx.vfx;
  if (vfx && typeof vfx.spawn === 'function') {
    try {
      const feet = e.position.clone();
      vfx.spawn('dust', { position: feet.clone().setY(feet.y + 0.2), count: 6, speed: 1.6, size: 1.2, albedo: [0.3, 0.28, 0.26] });
      vfx.spawn('embers', { position: core.clone(), count: 20, speed: 2.2, spread: 0.5, color: [6, 1.9, 0.4] });
    } catch (err) { /* optional */ }
  }
  return rd;
}

/**
 * Per-tick corpse update. Returns true when the body can return to the pool.
 *   dissolve schedule per type (seconds after death)
 */
export function updateCorpse(ctx, e, dt) {
  e.deadT += dt;
  const t = e.deadT, U = e.shared;
  const glow = (g) => { for (const m of e.inst.mats) m.userData.ai.aiGlow.value.x = g; };
  if (e.type === 'wraith') {
    const k = clamp(t / 1.35, 0, 1);
    U.aiDissolve.value.x = k;
    U.aiDissolve.value.w = Math.max(0, 1 - t * 2) * 0.6;
    e.object3d.position.y += dt * 0.35;
    U.aiGlowCh.value.x = 1 + Math.sin(k * Math.PI) * 2;
    glow(1 + k);
    return t > 1.45;
  }
  const hold = e.T.corpse, burn = 1.6;
  if (e.type === 'sentinel') {
    // white-hot on the break, then the molten cracks cool slowly (still glowing when the pieces settle)
    glow(t < 0.12 ? 1.8 : 0.22 + 0.9 * Math.exp(-(t - 0.12) / 1.5));
    U.aiGlowCh.value.x = Math.max(0, 1 - t / 1.2);
  } else {
    // eyes fade over 1.8 s, wand gem 1.2 s, the vials keep a dim alchemical glow until the body burns
    U.aiGlowCh.value.set(Math.max(0, 1 - t / 1.8), Math.max(0, 1 - t / 1.2), Math.max(0.35, 1 - t / 2.5), 0);
  }
  if (t > hold) U.aiDissolve.value.x = clamp((t - hold) / burn, 0, 1);
  return t > hold + burn + 0.05;
}
