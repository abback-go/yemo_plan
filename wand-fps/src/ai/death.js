// OWNER: ai. Deaths: battle-mage ragdoll (physics.humanoidRagdollDef) that
// later burns to ash, sentinel shatter (every bone becomes a rigid ragdoll
// piece plus hidden rubble chunks), wraith dissolve. Corpses fade out and
// return their body to the pool.
import * as THREE from 'three';
import { clamp } from './kit/rig.js';

const V = () => new THREE.Vector3();
const _a = V(), _b = V();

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

/** Battle-mage ragdoll. Returns the ragdoll (or null when physics refuses). */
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
  const rd = ph.createRagdoll(def);
  if (!rd) return null;
  if (crouched) {
    const dt = 1 / 120;
    for (const p of rd.particles) { const j = J[p.name]; if (j) { p.position.copy(j); p.prev.copy(j).addScaledVector(vel, -dt); } }
  }
  if (hit && hit.vector) rd.applyImpulse(hit.point || J.chest, hit.vector);
  for (const [seg, bone] of ATTACH) rd.attach(seg, e.rig.b(bone));
  return rd;
}

// sentinel piece centres in bone-local space (identity bind rotations)
function pieceCenter(tpl, bone, out) {
  const T = tpl.tpl, i = T.index.get(bone);
  const kids = T.parent.map((p, k) => (p === i ? k : -1)).filter((k) => k >= 0 && !T.names[k].startsWith('chunk'));
  if (kids.length === 1) return out.subVectors(T.abs[kids[0]], T.abs[i]).multiplyScalar(0.5);
  const leaf = { hand_l: [0, -0.15, -0.02], hand_r: [0, -0.15, -0.02], foot_l: [0, -0.08, -0.08], foot_r: [0, -0.08, -0.08], head: [0, 0.15, -0.05], chest: [0, 0.14, 0], hips: [0, 0.0, 0] }[bone];
  return leaf ? out.set(...leaf) : out.set(0, 0, 0);
}

/** Sentinel shatter: one rigid 3-particle body per bone, no joints between them. */
export function shatterSentinel(ctx, e, hit, rng) {
  const ph = ctx.physics;
  if (!ph.createRagdoll) return null;
  const tpl = e.tpl, rig = e.rig;
  rig.collapsed = null;
  for (const c of tpl.chunks) rig.b(c.bone).scale.set(1, 1, 1);
  e.object3d.updateMatrixWorld(true);
  const core = rig.localToWorld('chest', 0, 0.11, 0.2, V());
  const particles = [], constraints = [], segments = [];
  const pieces = Object.entries(tpl.pieces).map(([bone, r]) => [bone, r, false]).concat(tpl.chunks.map((c) => [c.bone, c.r, true]));
  const dt = 1 / 120;
  const base = e.velocity.clone(); base.y = Math.max(0, base.y);
  for (const [bone, r, chunk] of pieces) {
    const b = rig.b(bone);
    const c = chunk ? _a.set(0, 0, 0) : pieceCenter(tpl, bone, _a);
    const s = Math.max(0.06, r * 0.8);
    const p0 = c.clone().applyMatrix4(b.matrixWorld);
    const p1 = c.clone().add(_b.set(0, s, 0)).applyMatrix4(b.matrixWorld);
    const p2 = c.clone().add(_b.set(s, 0, 0)).applyMatrix4(b.matrixWorld);
    const out = p0.clone().sub(core); out.y = Math.max(0.1, out.y * 0.4); out.normalize();
    const sp = chunk ? rng.float(3, 6.5) : rng.float(0.6, 2.2) * (bone.startsWith('thigh') || bone.startsWith('shin') || bone.startsWith('foot') ? 0.3 : 1);
    const v = out.multiplyScalar(sp).add(base); v.y += chunk ? rng.float(1.5, 3.5) : rng.float(0, 1.2);
    if (hit && hit.vector) v.addScaledVector(hit.vector, chunk ? 0.04 : 0.015);
    const k = particles.length;
    const rad = Math.max(0.05, r * 0.55), mass = chunk ? 2 : 8 + r * 40;
    for (const p of [p0, p1, p2]) particles.push({ name: `${bone}:${particles.length - k}`, position: p, radius: rad, mass });
    constraints.push({ a: k, b: k + 1 }, { a: k, b: k + 2 }, { a: k + 1, b: k + 2 });
    segments.push({ name: bone, a: k, b: k + 1, ref: [k, k + 2] });
    // spin
    const spin = V().set(rng.float(-1, 1), rng.float(-1, 1), rng.float(-1, 1)).multiplyScalar(chunk ? 2 : 0.8);
    for (let q = 0; q < 3; q++) {
      const P = particles[k + q];
      const w = V().crossVectors(spin, V().subVectors(P.position, p0));
      P.vel = v.clone().add(w);
    }
  }
  const rd = ph.createRagdoll({ particles, constraints, segments, iterations: 4, surface: 'stone', maxAwake: 5, friction: 0.35, restitution: 0.12, sleepSpeed: 0.2 });
  if (!rd) return null;
  rd.particles.forEach((p, i) => { const v = particles[i].vel; if (v) p.prev.copy(p.position).addScaledVector(v, -dt); });
  // attach parent-first (template order)
  for (const name of tpl.tpl.names) if (name !== 'root' && (tpl.pieces[name] || name.startsWith('chunk'))) rd.attach(name, rig.b(name));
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
  if (e.type === 'sentinel') glow(Math.max(0, 1 - t / 2.2));
  else if (t < 0.6) U.aiGlowCh.value.set(Math.max(0, 1 - t * 2), Math.max(0, 1 - t * 2), Math.max(0, 1 - t * 2), 0);
  if (t > hold) U.aiDissolve.value.x = clamp((t - hold) / burn, 0, 1);
  return t > hold + burn + 0.05;
}
