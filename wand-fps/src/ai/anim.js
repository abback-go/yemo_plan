// OWNER: ai. Procedural animation for the three enemy rigs.
//
// Humanoids (battle-mage, sentinel) share one solver driven by per-type style
// parameters: a phase-based gait whose stance-foot speed equals the body speed
// (no foot sliding at constant velocity), pelvis bob/sway/twist, lean into
// velocity, two-bone leg IK onto the ground (per-foot ground probes), kneel /
// crouch, cover peeks (lean or rise), upper-body aim (spine/chest/neck/head
// share the aim yaw & pitch), right-arm aim IK with the wand pointed at the
// target, gestures (bolt recoil, orb lob, shard throw, ground slam), additive
// hit-reaction springs and staggers, coat-panel secondary motion.
// The wraith hovers: lean/roll into velocity, bobbing, trailing robe (shader
// flutter + tail bones), reaching claws, dash stretch.
//
// Everything reads e.anim (written by the brain) and ctx.time; nothing here
// changes gameplay state.
import * as THREE from 'three';
import { lookQuat, Spring, Spring3, clamp, lerp, smoothstep, wrapA, ease } from './kit/rig.js';

const V = () => new THREE.Vector3();
const _a = V(), _b = V(), _c = V(), _d = V(), _f = V(), _r = V(), _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const POLE_LEG = new THREE.Vector3(0, 0, -1), POLE_ARM = new THREE.Vector3(0, 0, 1);

export const STYLE = {
  battlemage: {
    hipH: 0.98, footX: 0.11, ankle: 0.09, strideBase: 0.92, strideK: 0.34, strideMin: 1.05, strideMax: 2.6,
    dutyWalk: 0.62, dutyRun: 0.36, liftWalk: 0.11, liftRun: 0.24, bob: 0.028, sway: 0.022, twist: 0.12,
    leanK: 0.035, armSwing: 0.32, crouchDrop: 0.42, kneel: true, heavy: 0, bend: 0.03,
  },
  sentinel: {
    hipH: 1.12, footX: 0.27, ankle: 0.14, strideBase: 1.15, strideK: 0.35, strideMin: 1.25, strideMax: 2.2,
    dutyWalk: 0.66, dutyRun: 0.5, liftWalk: 0.16, liftRun: 0.22, bob: 0.06, sway: 0.075, twist: 0.1,
    leanK: 0.03, armSwing: 0.22, crouchDrop: 0.3, kneel: false, heavy: 1, bend: 0.07,
  },
};

/** Per-enemy animation state (created at spawn). */
export function createAnimState(type) {
  return {
    t: 0, phase: 0, speed: 0, vLocal: V(), yawRate: 0, lastYaw: 0,
    aim: 0, aimTarget: V(), aimYaw: 0, aimPitch: 0, lookTarget: null,
    crouch: new Spring(90, 19), lean: new Spring(70, 16), rise: new Spring(110, 20),
    spine: new Spring3(150, 11), head: new Spring3(190, 12), armL: new Spring3(160, 12), armR: new Spring3(160, 12),
    recoil: new Spring(260, 18), stagger: 0, staggerDir: V(), staggerDur: 1,
    gesture: null,                       // { kind, t, dur }
    ground: [0, 0], groundTick: 0, hover: 0.42,
    coat: [new Spring(60, 9), new Spring(60, 9), new Spring(60, 9), new Spring(60, 9)],
    cast01: 0, orb01: 0, dash: 0, alertPose: 0, idleLook: 0,
    pose: null,                          // shot override: { name, ... }
    type,
  };
}

// --------------------------------------------------------------------------- helpers
function forwardOf(yaw, out) { return out.set(-Math.sin(yaw), 0, -Math.cos(yaw)); }
function rightOf(yaw, out) { return out.set(Math.cos(yaw), 0, -Math.sin(yaw)); }

/** Ground height under a world point (cached per foot, refreshed every few ticks). */
function probeGround(ctx, e, i, p) {
  const A = e.anim;
  const ph = ctx.physics;
  _c.set(p.x, e.position.y + 0.8, p.z);
  const hit = ph.groundAt(_c, 1.6);
  const y = hit ? hit.point.y : e.position.y;
  A.ground[i] = Math.abs(y - e.position.y) < 0.55 ? y : e.position.y;
  return A.ground[i];
}

// --------------------------------------------------------------------------- humanoid
export function animateHumanoid(ctx, e, dt) {
  const A = e.anim, S = STYLE[e.type], rig = e.rig, obj = e.object3d;
  A.t += dt;
  obj.position.copy(e.position);
  obj.rotation.set(0, e.yaw, 0);
  rig.reset();

  // ---- locomotion inputs (character space)
  const fw = forwardOf(e.yaw, _f), rt = rightOf(e.yaw, _r);
  const vx = e.velocity.dot(rt), vz = e.velocity.dot(fw);
  const spd = Math.hypot(vx, vz);
  A.yawRate = dt > 0 ? wrapA(e.yaw - A.lastYaw) / dt : 0;
  A.lastYaw = e.yaw;
  A.speed = lerp(A.speed, spd, ease(10, dt));
  const turnStep = Math.min(1.2, Math.abs(A.yawRate) * 0.35);
  const gaitSpeed = Math.max(A.speed, turnStep);
  const run01 = smoothstep(2.0, 4.2, A.speed);
  const stride = clamp(S.strideBase + S.strideK * gaitSpeed, S.strideMin, S.strideMax);
  const moving01 = smoothstep(0.05, 0.45, gaitSpeed);
  A.phase = (A.phase + (gaitSpeed / stride) * dt) % 1;
  const duty = lerp(S.dutyWalk, S.dutyRun, run01);
  const lift = lerp(S.liftWalk, S.liftRun, run01);
  // movement direction in char space (x right, z forward)
  let mx = 0, mz = 1;
  if (A.speed > 0.05) { mx = vx / Math.max(1e-4, spd); mz = vz / Math.max(1e-4, spd); }
  A.vLocal.set(vx, 0, vz);

  // ---- stance poses
  const crouch = A.crouch.step(A.crouchTarget ?? 0, dt);
  const lean = A.lean.step(A.leanTarget ?? 0, dt);
  const rise = A.rise.step(A.riseTarget ?? 0, dt);       // peek over low cover (0 = kneel, 1 = stand)
  const kneel = S.kneel ? clamp(crouch * (1 - rise), 0, 1) : 0;
  const stg = A.stagger;                                  // 0..1 progress (0 = none)
  const stgW = stg > 0 ? Math.sin(Math.min(1, stg) * Math.PI) : 0;

  // ---- pelvis
  const hips = rig.b('hips');
  const cyc = A.phase * Math.PI * 2;
  const bob = (S.bob * (1 - run01 * 0.3)) * moving01 * Math.cos(cyc * 2) * (S.heavy ? -1 : 1);
  const sway = S.sway * moving01 * (1 - run01 * 0.6) * Math.sin(cyc);
  let hipDrop = S.bend + crouch * S.crouchDrop * (1 - rise * 0.85) + kneel * 0.08 + run01 * 0.06 * moving01;
  // ground adaptation: lower the pelvis to the lower foot ground
  if ((++A.groundTick & 3) === 0 || A.groundTick < 4) {
    for (let i = 0; i < 2; i++) { const s = i === 0 ? -1 : 1; _a.copy(e.position).addScaledVector(rt, s * S.footX).addScaledVector(fw, 0.05); probeGround(ctx, e, i, _a); }
  }
  const gMin = Math.min(A.ground[0], A.ground[1]) - e.position.y;
  hipDrop -= Math.min(0, gMin);
  hips.position.y -= hipDrop - bob;
  hips.position.x += sway + lean * 0.12;
  hips.position.z += kneel * 0.06 + stgW * 0.08 * A.staggerDir.z;
  const leanFwd = clamp(A.speed * S.leanK * (mz >= 0 ? 1 : -0.6), -0.15, 0.25) + crouch * 0.18 * (1 - rise * 0.6) + kneel * 0.08;
  const hipYaw = S.twist * moving01 * Math.sin(cyc) * (1 - run01 * 0.3);
  // heavy idle weight shift (sentinel): slow ±4° hip roll, counter-rotated up the spine
  const shift = S.heavy ? (1 - moving01) * Math.sin(A.t * 0.55 + e.id) * 0.07 : 0;
  hips.position.x += shift * 0.3;
  rig.rot('hips', leanFwd * 0.4 - stgW * 0.18, hipYaw, -sway * 1.6 + shift + stgW * 0.12 * A.staggerDir.x);

  // ---- upper body aim (distribute across spine/chest/neck/head)
  let aimYaw = 0, aimPitch = 0;
  const aimW = A.aim;
  if (A.lookTarget || aimW > 0.001) {
    const tgt = A.lookTarget || A.aimTarget;
    _a.copy(tgt).sub(e.position);
    aimYaw = wrapA(Math.atan2(-_a.x, -_a.z) - e.yaw);
    const eyeH = S.hipH * 1.58 - hipDrop;
    aimPitch = Math.atan2(_a.y - eyeH, Math.hypot(_a.x, _a.z));
  }
  aimYaw = clamp(aimYaw, -1.3, 1.3);
  aimPitch = clamp(aimPitch, -0.7, 0.7);
  A.aimYaw = lerp(A.aimYaw, aimYaw, ease(14, dt));
  A.aimPitch = lerp(A.aimPitch, aimPitch, ease(14, dt));
  const ay = A.aimYaw, ap = A.aimPitch;
  const sp = A.spine.stepZero(dt), hd = A.head.stepZero(dt);
  const breathe = Math.sin(A.t * (S.heavy ? 1.1 : 1.6)) * (S.heavy ? 0.02 : 0.012);
  const bodyLeanSide = lean * 0.32;                      // peek lean around high cover
  const crouchCurl = crouch * (1 - rise) * 0.22;
  const counter = S.heavy ? sway * 1.6 * 0.55 - shift * 0.75 : 0;   // spine counters the hip roll (heavy gait)
  rig.rot('spine', leanFwd * 0.5 - ap * 0.2 + crouchCurl + sp.x * 0.6 + breathe - stgW * 0.25, ay * 0.25 - hipYaw * 0.8 + sp.y * 0.5, bodyLeanSide * 0.5 + sp.z * 0.5 + counter);
  rig.rot('chest', leanFwd * 0.2 - ap * 0.3 + crouchCurl * 0.5 + sp.x * 0.4 + breathe * 0.6 - stgW * 0.2, ay * 0.3 + sp.y * 0.5 - hipYaw * 0.4, bodyLeanSide * 0.5 + sp.z * 0.5 + counter * 0.4);
  const idleLook = (1 - aimW) * Math.sin(A.t * 0.37 + e.id) * 0.45 * (1 - moving01);
  rig.rot('neck', -ap * 0.25 + hd.x * 0.3 - crouchCurl * 0.5, ay * 0.2 + idleLook * 0.4 + hd.y * 0.3, -bodyLeanSide * 0.4 + hd.z * 0.3);
  rig.rot('head', -ap * 0.25 + hd.x * 0.7 - crouchCurl * 0.4 - (S.heavy ? 0.05 : 0), ay * 0.25 + idleLook * 0.6 + hd.y * 0.7, -bodyLeanSide * 0.3 + hd.z * 0.7);
  obj.updateMatrixWorld(true);

  // ---- legs (IK onto ground)
  const gL = A.ground[0], gR = A.ground[1];
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? -1 : 1, side = i === 0 ? 'l' : 'r';
    const off = i === 0 ? 0 : 0.5;
    const psi = (A.phase + off) % 1;
    let along, up;
    const half = duty * stride * 0.5 * moving01;
    if (psi < duty) { along = half - (psi / duty) * 2 * half; up = 0; }
    else { const u = (psi - duty) / (1 - duty); along = -half + u * 2 * half; up = Math.sin(u * Math.PI) * lift * moving01; }
    // char-space foot target
    let fx = s * S.footX + mx * along, fz = mz * along;           // fz: forward(+)
    let fy = up;
    let toe = 0;
    if (kneel > 0.01) {
      // kneel: left foot planted forward, right knee down / foot back on its toes
      if (i === 0) { fx = lerp(fx, -S.footX * 1.1, kneel); fz = lerp(fz, 0.2, kneel); }
      else { fx = lerp(fx, S.footX * 1.2, kneel); fz = lerp(fz, -0.36, kneel); fy = lerp(fy, 0.04, kneel); toe = kneel * 0.9; }
    } else if (crouch > 0.01) { fx += s * 0.04 * crouch; fz += (i === 0 ? 0.08 : -0.06) * crouch; }
    if (stgW > 0) { fz += (i === 0 ? -0.12 : 0.1) * stgW; }
    const g = i === 0 ? gL : gR;
    _b.copy(e.position).addScaledVector(rt, fx).addScaledVector(fw, fz);
    _b.y = g + S.ankle + fy;
    // knee pole: forward + slightly outward
    _c.copy(fw).addScaledVector(rt, s * 0.15).normalize();
    rig.ik2('thigh_' + side, 'shin_' + side, 'foot_' + side, _b, _c, POLE_LEG);
    // foot: flat on the ground facing the body yaw (toe-off pitch in swing)
    const swingPitch = psi >= duty ? -Math.sin(((psi - duty) / (1 - duty)) * Math.PI) * 0.35 * moving01 : 0;
    _d.copy(fw).applyAxisAngle(rt, swingPitch + toe * 0.9);
    lookQuat(_d, _up, _q);
    rig.setWorldQuat('foot_' + side, _q);
  }

  // ---- arms
  const armSwing = S.armSwing * moving01 * (1 + run01);
  const al = A.armL.stepZero(dt), ar = A.armR.stepZero(dt);
  const rec = A.recoil.step(0, dt);
  if (e.type === 'battlemage') armsBattlemage(ctx, e, dt, { aimW, armSwing, cyc, al, ar, rec, fw, rt, crouch, rise, stgW, hipDrop });
  else armsSentinel(ctx, e, dt, { aimW, armSwing, cyc, al, ar, rec, fw, rt, stgW });

  // ---- coat panels (battle-mage)
  if (e.type === 'battlemage') {
    const tl = rig.b('thigh_l').quaternion, tr = rig.b('thigh_r').quaternion;
    const swingL = 2 * Math.asin(clamp(tl.x, -1, 1)), swingR = 2 * Math.asin(clamp(tr.x, -1, 1));
    const wind = Math.sin(A.t * 1.7 + e.id) * 0.03;
    const drag = clamp(-A.vLocal.z * 0.06, -0.35, 0.35);   // moving forward -> panels trail back
    const tgt = [Math.max(swingL, -0.1) * 0.9 + drag + kneel * 0.5, Math.max(swingR, -0.1) * 0.9 + drag + kneel * 0.2,
      Math.min(swingL, 0.1) * 0.7 + drag * 1.4 - kneel * 0.2, Math.min(swingR, 0.1) * 0.7 + drag * 1.4 - kneel * 0.5];
    const names = ['coat_fl', 'coat_fr', 'coat_bl', 'coat_br'];
    for (let k = 0; k < 4; k++) {
      const x = A.coat[k].step(tgt[k] + wind, dt);
      rig.rot(names[k], x, 0, (k % 2 ? 1 : -1) * (Math.abs(A.vLocal.x) * 0.03 + run01 * 0.04));
    }
    rig.update('hips');
  }
}

function armsBattlemage(ctx, e, dt, o) {
  const A = e.anim, rig = e.rig;
  const { aimW, armSwing, cyc, al, ar, rec, fw, rt, crouch, stgW } = o;
  const g = A.gesture;
  // right arm: aim IK
  const sh = rig.worldPos('upperarm_r', _a);
  if (aimW > 0.02 && !(g && g.kind === 'orb' && g.t < g.dur * 0.6)) {
    const dir = _b.copy(A.aimTarget).sub(sh).normalize();
    // keep the wand inside a sane cone in front of the body
    const reach = 0.5 - rec * 0.09;
    const tgt = _c.copy(sh).addScaledVector(dir, reach).addScaledVector(_up, -0.04 + rec * 0.02).addScaledVector(rt, -0.03);
    // blend from the idle hand position
    rig.worldPos('hand_r', _d);
    tgt.lerp(_d, 1 - aimW);
    const pole = _f.set(0, 0, 0).addScaledVector(rt, 0.7).addScaledVector(_up, -0.8).addScaledVector(fw, 0.2).normalize();
    rig.ik2('upperarm_r', 'forearm_r', 'hand_r', tgt, pole, POLE_ARM);
    // wand along the aim direction (hand -Z = wand forward), wrist rolled slightly
    lookQuat(dir, _up.clone().addScaledVector(rt, -0.25), _q);
    rig.b('hand_r').getWorldQuaternion(_q2);
    _q2.slerp(_q, aimW);
    _q2.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-rec * 0.5 + ar.x, ar.y, 0)));
    rig.setWorldQuat('hand_r', _q2);
  } else {
    rig.rot('upperarm_r', -Math.sin(cyc) * armSwing + 0.08 + ar.x - stgW * 0.6, 0, 0.1 + ar.z + stgW * 0.4);
    rig.rot('forearm_r', 0.35 + Math.max(0, -Math.sin(cyc)) * armSwing * 0.8 + crouch * 0.4, 0, 0);
    rig.rot('hand_r', -0.2, 0.15, 0);
    rig.update('upperarm_r');
  }
  // left arm: guard / gesture / swing
  if (g && g.kind === 'orb') {
    // overhand lob: wind back (0..0.45), release (0.45..0.6), follow through
    const u = g.t / g.dur;
    const shl = rig.worldPos('upperarm_l', _a);
    const back = smoothstep(0, 0.4, u) * (1 - smoothstep(0.45, 0.62, u));
    const fwd = smoothstep(0.45, 0.62, u) * (1 - smoothstep(0.75, 1, u));
    const tgt = _c.copy(shl).addScaledVector(fw, -0.1 * back + 0.48 * fwd).addScaledVector(_up, 0.25 * back + 0.12 * fwd).addScaledVector(rt, -0.12 * back + 0.06 * fwd);
    tgt.addScaledVector(fw, 0.12).addScaledVector(_up, -0.32 * (1 - back - fwd)).addScaledVector(rt, -0.05);
    const pole = _f.set(0, 0, 0).addScaledVector(rt, -0.8).addScaledVector(_up, -0.5).normalize();
    rig.ik2('upperarm_l', 'forearm_l', 'hand_l', tgt, pole, POLE_ARM);
  } else if (aimW > 0.3) {
    // casting stance: off-hand raised beside the chest, palm toward the target
    const shl = rig.worldPos('upperarm_l', _a);
    const tgt = _c.copy(shl).addScaledVector(fw, 0.28 + al.x * 0.2).addScaledVector(_up, -0.24 + al.y * 0.2).addScaledVector(rt, 0.12);
    const pole = _f.set(0, 0, 0).addScaledVector(rt, -0.8).addScaledVector(_up, -0.6).normalize();
    rig.ik2('upperarm_l', 'forearm_l', 'hand_l', tgt.lerp(rig.worldPos('hand_l', _d), 1 - aimW), pole, POLE_ARM);
    rig.addRot('hand_l', 0.2, -0.3, 0.5);
    rig.update('hand_l');
  } else {
    rig.rot('upperarm_l', Math.sin(cyc) * armSwing + 0.05 + al.x - stgW * 0.7, 0, -0.1 + al.z - stgW * 0.3);
    rig.rot('forearm_l', 0.3 + Math.max(0, Math.sin(cyc)) * armSwing * 0.8 + crouch * 0.5, 0, 0);
    rig.update('upperarm_l');
  }
}

function armsSentinel(ctx, e, dt, o) {
  const A = e.anim, rig = e.rig;
  const { aimW, armSwing, cyc, al, ar, fw, rt, stgW } = o;
  const g = A.gesture;
  // per-limb phase offsets (arms lag the legs by 0.2 / 0.3 cycle) and unequal idle drift: no mirrored pose
  const idleL = Math.sin(A.t * 1.1) * 0.03, idleR = Math.sin(A.t * 0.83 + 1.7) * 0.04;
  let lx = Math.sin(cyc - 0.2 * Math.PI * 2) * armSwing + 0.1 + idleL + al.x, rx = -Math.sin(cyc - 0.3 * Math.PI * 2) * armSwing * 1.15 + 0.16 + idleR + ar.x;
  let lz = -0.2 + al.z, rz = 0.15 + ar.z, lel = 0.3, rel = 0.42;
  // guard: lead (right) fist higher and further out than the left
  if (aimW > 0.02) { lx += 0.16 * aimW; rx += 0.34 * aimW; lel += 0.25 * aimW; rel += 0.45 * aimW; lz -= 0.06 * aimW; rz += 0.14 * aimW; }
  if (g) {
    const u = clamp(g.t / g.dur, 0, 1);
    if (g.kind === 'slam') {
      // wind up (0..0.62): lead (right) fist high and far back, the left lower and later, torso
      // twisted toward the lead side; smash down (0.62..0.72) whipping the twist through; recover
      const up = smoothstep(0, 0.6, u) * (1 - smoothstep(0.62, 0.72, u));
      const upL = smoothstep(0.12, 0.6, u) * (1 - smoothstep(0.64, 0.74, u));
      const down = smoothstep(0.62, 0.72, u) * (1 - smoothstep(0.82, 1, u));
      rx = lerp(rx, 2.95, up); rel = lerp(rel, 1.3, up); rz = lerp(rz, 0.52, up);
      lx = lerp(lx, 2.15, upL); lel = lerp(lel, 0.8, upL); lz = lerp(lz, -0.22, upL);
      rx = lerp(rx, 0.75, down); rel = lerp(rel, 0.15, down); rz = lerp(rz, -0.02, down);
      lx = lerp(lx, 1.05, down); lel = lerp(lel, 0.3, down); lz = lerp(lz, -0.1, down);
      rig.addRot('spine', 0.35 * down - 0.25 * up, -0.16 * up + 0.12 * down, 0.05 * up);
      rig.addRot('chest', 0.25 * down - 0.2 * up, -0.2 * up + 0.16 * down, 0.06 * up - 0.04 * down);
      rig.addRot('hips', 0.1 * down, 0.08 * up - 0.06 * down, -0.04 * up);
      rig.update('hips');
    } else if (g.kind === 'throw') {
      // wind the throwing arm back, hurl forward; the other arm braces
      const right = g.side > 0;
      const wind = smoothstep(0, 0.5, u) * (1 - smoothstep(0.5, 0.62, u));
      const hurl = smoothstep(0.5, 0.62, u) * (1 - smoothstep(0.75, 1, u));
      const x = -0.9 * wind + 1.7 * hurl, el = 1.4 * wind + 0.15 * hurl, zz = 0.4 * wind - 0.1 * hurl;
      if (right) { rx = lerp(rx, x, wind + hurl); rel = lerp(rel, el, wind + hurl); rz = lerp(rz, 0.18 + zz, wind + hurl); lx = lerp(lx, 0.6, wind + hurl); }
      else { lx = lerp(lx, x, wind + hurl); lel = lerp(lel, el, wind + hurl); lz = lerp(lz, -0.18 - zz, wind + hurl); rx = lerp(rx, 0.6, wind + hurl); }
      rig.addRot('chest', 0.1 * hurl, (right ? 1 : -1) * (0.35 * wind - 0.45 * hurl), 0);
      rig.update('chest');
    }
  }
  rig.rot('upperarm_l', lx - stgW * 0.5, 0, lz - stgW * 0.3);
  rig.rot('forearm_l', lel, 0, 0);
  rig.rot('upperarm_r', rx - stgW * 0.5, 0, rz + stgW * 0.3);
  rig.rot('forearm_r', rel, 0, 0);
  rig.update('upperarm_l');
  rig.update('upperarm_r');
  void fw; void rt;
}

// --------------------------------------------------------------------------- wraith
export function animateWraith(ctx, e, dt) {
  const A = e.anim, rig = e.rig, obj = e.object3d;
  A.t += dt;
  rig.reset();
  const fw = forwardOf(e.yaw, _f), rt = rightOf(e.yaw, _r);
  const vx = e.velocity.dot(rt), vz = e.velocity.dot(fw), vy = e.velocity.y;
  A.vLocal.x = lerp(A.vLocal.x, vx, ease(6, dt));
  A.vLocal.z = lerp(A.vLocal.z, vz, ease(6, dt));
  A.vLocal.y = lerp(A.vLocal.y, vy, ease(6, dt));
  const bob = Math.sin(A.t * 1.9 + e.id) * 0.07 + Math.sin(A.t * 3.3) * 0.02;
  obj.position.copy(e.position);
  obj.position.y += A.hover + bob;
  obj.rotation.set(0, e.yaw, 0);
  const dash = A.dash;
  const pitch = clamp(A.vLocal.z * 0.06, -0.3, 0.55) + dash * 0.35;
  const roll = clamp(-A.vLocal.x * 0.07, -0.45, 0.45);
  const sp = A.spine.stepZero(dt), hd = A.head.stepZero(dt);
  const stgW = A.stagger > 0 ? Math.sin(Math.min(1, A.stagger) * Math.PI) : 0;
  rig.rot('hips', pitch * 0.5 - stgW * 0.4, 0, roll * 0.6);
  const sw = Math.sin(A.t * 1.3 + e.id * 2.0);
  rig.rot('spine', pitch * 0.3 + sp.x + 0.05 * sw, sp.y, roll * 0.3 + sp.z);
  rig.rot('chest', pitch * 0.2 + sp.x * 0.5 - 0.08, sp.y * 0.5, sp.z * 0.5);
  // head: look at target
  let ay = 0, ap = 0;
  if (A.lookTarget || A.aim > 0.01) {
    _a.copy(A.lookTarget || A.aimTarget).sub(obj.position);
    ay = clamp(wrapA(Math.atan2(-_a.x, -_a.z) - e.yaw), -1.2, 1.2);
    ap = clamp(Math.atan2(_a.y - 1.8, Math.hypot(_a.x, _a.z)), -0.8, 0.6);
  }
  A.aimYaw = lerp(A.aimYaw, ay, ease(8, dt));
  A.aimPitch = lerp(A.aimPitch, ap, ease(8, dt));
  rig.rot('neck', -A.aimPitch * 0.4 + hd.x * 0.4 + 0.12, A.aimYaw * 0.4 + hd.y * 0.4, hd.z * 0.4 + Math.sin(A.t * 0.9) * 0.08);
  rig.rot('head', -A.aimPitch * 0.4 + hd.x * 0.6 + 0.08, A.aimYaw * 0.5 + hd.y * 0.6, hd.z * 0.6 + Math.sin(A.t * 1.7 + 1) * 0.1);
  // tail trails behind velocity
  rig.rot('tail1', -pitch * 0.6 + clamp(A.vLocal.z * 0.08, -0.4, 0.6) + Math.sin(A.t * 2.1) * 0.12, 0, -roll * 0.6 + Math.sin(A.t * 1.6 + 1) * 0.1);
  rig.rot('tail2', clamp(A.vLocal.z * 0.06, -0.3, 0.5) + Math.sin(A.t * 2.1 - 0.8) * 0.18, 0, Math.sin(A.t * 1.6 + 0.2) * 0.15);
  // arms: menace (claws forward) when aware, cast gesture, dash reach
  const al = A.armL.stepZero(dt), ar = A.armR.stepZero(dt);
  const aware = A.aim;
  const g = A.gesture;
  let cast = 0;
  if (g && g.kind === 'bolt') { const u = clamp(g.t / g.dur, 0, 1); cast = Math.sin(u * Math.PI); }
  const reach = Math.max(dash, aware * 0.55);
  // slow asymmetric drift (±15°) on top of a faster tremor: the two arms never mirror
  const dL = Math.sin(A.t * 0.71 + 0.5 + e.id) * 0.26, dR = Math.sin(A.t * 0.53 + 2.1 + e.id * 1.7) * 0.26;
  const wL = Math.sin(A.t * 2.2 + 0.5) * 0.07 + dL, wR = Math.sin(A.t * 2.0 + 2.1) * 0.07 + dR;
  const rL = Math.sin(A.t * 0.61 + 1.3) * 0.18, rR = Math.sin(A.t * 0.47 + 0.2) * 0.18;
  rig.rot('upperarm_l', 0.25 + reach * 1.0 + wL + al.x - stgW * 0.6, 0.2 * reach + rL * 0.5, -0.2 - 0.06 * reach + al.z + rL);
  rig.rot('forearm_l', 0.95 - reach * 0.25 + wL * 0.5, 0, 0);
  rig.rot('hand_l', 0.45 + dL * 0.6, 0, -0.25);
  rig.rot('upperarm_r', 0.35 + Math.max(reach * 1.35, cast * 1.3) + wR + ar.x - stgW * 0.6, -0.2 * reach - rR * 0.5, 0.14 + 0.06 * reach + ar.z - 0.1 * cast - rR);
  rig.rot('forearm_r', 0.7 - Math.max(reach, cast) * 0.3 + wR * 0.5, 0, 0);
  rig.rot('hand_r', 0.25 - cast * 0.6 + dR * 0.5, 0, 0.2);
  obj.updateMatrixWorld(true);
  // shader trailing offset (rest space): opposite to local velocity, plus droop
  const drift = e.shared.aiDrift.value;
  drift.set(-A.vLocal.x * 0.05, -0.02 - Math.max(0, A.vLocal.y) * 0.03, A.vLocal.z * 0.07, 1 + dash * 0.8);
}

/** Hit reaction: kick the springs from a hit direction (world) and part. */
export function hitReact(e, dirWorld, part, amount) {
  const A = e.anim;
  const fw = forwardOf(e.yaw, _f), rt = rightOf(e.yaw, _r);
  const dz = dirWorld.dot(fw), dx = dirWorld.dot(rt);   // hit travelling forward(+)/right(+)
  const k = clamp(amount / 40, 0.25, 1.6) * (e.type === 'sentinel' ? 0.45 : 1);
  if (part === 'head') { A.head.kick(-dz * 9 * k - 4 * k, dx * 6 * k, -dx * 8 * k); A.spine.kick(-dz * 2 * k, 0, -dx * 2 * k); }
  else if (part === 'limb') { (dx > 0 ? A.armL : A.armR).kick(-6 * k, 0, dx * 5 * k); A.spine.kick(-dz * 2 * k, dx * 2 * k, -dx * 2 * k); }
  else { A.spine.kick(dz * 7 * k + 2 * k, dx * 5 * k, -dx * 6 * k); A.head.kick(dz * 4 * k, 0, -dx * 3 * k); }
}
