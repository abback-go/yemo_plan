// OWNER: duel/foe. Puts a pose (pose.js channels) on the duellist's bones: torso chain, girdle and
// arms by two-bone IK in the chest frame, legs by IK onto the feet of feet.js. The pelvis is as low
// as the shorter leg demands, and a trailing heel lifts before a leg overstretches, so a planted
// foot is never dragged. Whatever the trunk does, the visor stays level and on the player (LEVEL): he is
// fighting somebody. Only a blow to the head or a pose with `look` 0 lets it hang. Additive layers (flinch, tremble) sit on top of everything.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapA, ease, lookQuat } from '../../ai/kit/rig.js';
import { CH, REST, torsoQuat } from './pose.js';
import { ANKLE, BALL } from './feet.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LEG = 0.463 + 0.4635, REACH = LEG * 0.992, HEEL = 1.0;     // m, m, rad (highest heel raise)
const LEVEL = 0.17, GAZE = 26;                                        // rad the visor may lean on its own accord; rad/s the head can turn against the trunk
const LIMB = { elbow: 26, blade: 34, twist: 40 };                     // rad/s: how fast an elbow may swing round the arm, and the blade turn when he is not striking
const POLE_ARM = V(0, 0, 1), POLE_LEG = V(0, 0, -1), UP = V(0, 1, 0);

/** Extra rotations / offsets on top of the pose; the controller refills it every tick. */
export function layer() {
  return { hip: V(), hipR: V(), sp: V(), ch: V(), hd: V(), armR: V(), armL: V(), bladeR: V(), drop: 0 };
}

export function createSkeleton(e) {
  const rig = e.rig, obj = e.object3d, B = (n) => rig.b(n);
  // swift: he is striking, the blade may be as fast as the clip says. Otherwise stone has weight (LIMB)
  const S = { plant: null, headYaw: 0, headPitch: 0, aimYaw: 0, drop: 0, twistL: 0, twistR: 0, first: true, swift: false, poleL: V(), poleR: V(), blade: new THREE.Quaternion(), dt: 0 };
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), qi = new THREE.Quaternion();
  const a = V(), b = V(), c = V(), d = V(), hipL = V(), hipR = V(), fw = V(), rt = V(), ank = [V(), V()];
  const eul = new THREE.Euler();

  /** Turn bone n by an authored rotation (rad: bow, turn left, lean right) plus an additive one. */
  const torso = (n, p, y, r, add) => B(n).quaternion.copy(torsoQuat(p + add.x, y + add.y, r + add.z, qa));

  function arm(P, side, add, chestQ) {
    const right = side === 'r', sx = right ? 1 : -1;
    const iD = right ? CH.Rd : CH.Ld, iR = right ? CH.Rr : CH.Lr, iQ = right ? CH.Rq : CH.Lq, iE = right ? CH.Re : CH.Le;
    const D = a.set(P[iD], P[iD + 1], P[iD + 2]);
    // girdle: the shoulder rises and reaches with the hand
    const rise = smoothstep(-0.15, 0.95, D.y) * 0.44 - smoothstep(0.2, 1, -D.y) * 0.05, fwd = clamp(-D.z, -0.8, 1) * 0.24;
    B('clav_' + side).quaternion.setFromEuler(eul.set(0, sx * fwd, sx * rise, 'YXZ'));
    B('clav_' + side).updateMatrixWorld(true);
    const target = b.copy(right ? REST.shoulderR : REST.shoulderL).addScaledVector(D, P[iR]).applyMatrix4(B('chest').matrixWorld).add(add);
    qb.set(P[iQ], P[iQ + 1], P[iQ + 2], P[iQ + 3]);
    if (right) {
      const far = S.blade.angleTo(qb), max = LIMB.blade * S.dt;
      if (!S.first && !S.swift && far > max) qb.copy(pi.copy(S.blade).slerp(qb, max / far));
      S.blade.copy(qb);
    }
    qb.premultiply(chestQ);
    if (right && S.plant && S.plant.k > 0) {
      // stuck in the floor: the point stays, hand and wrist give
      const pl = S.plant, dir = pd.subVectors(pl.point, target), len = dir.length();
      dir.multiplyScalar(1 / len);
      pq.setFromUnitVectors(pv.set(0, -1, 0).applyQuaternion(qb), dir);
      qb.premultiply(pi.identity().slerp(pq, pl.k));
      target.addScaledVector(dir, (len - pl.reach) * pl.k);
    }
    // elbow: hangs down, back and out; when the arm itself points that way, straight out
    const base = c.set(sx * 0.5, -0.72, 0.48).normalize(), al = D.dot(base);
    base.lerp(d.set(sx, 0.05, 0.15).normalize(), smoothstep(0.55, 0.95, Math.abs(al)));
    base.addScaledVector(D, -base.dot(D)).normalize();
    base.applyAxisAngle(D, P[iE] * sx);
    // an arm that passes close to the shoulder would throw its elbow round in one frame
    const was = right ? S.poleR : S.poleL, swing = was.angleTo(base), most = LIMB.elbow * S.dt;
    if (!S.first && swing > most) { pv.crossVectors(was, base); if (pv.lengthSq() < 1e-8) pv.copy(D); base.copy(was).applyAxisAngle(pv.normalize(), most).addScaledVector(D, -base.dot(D)); if (base.lengthSq() < 1e-6) base.copy(was); base.normalize(); }
    was.copy(base); base.applyQuaternion(chestQ);
    const reach = rig.ik2('upperarm_' + side, 'forearm_' + side, 'hand_' + side, target, base, POLE_ARM, 0.995, true);
    // hand / blade attitude, and the forearm that turns with it
    if (right && (add2.x || add2.y || add2.z)) qb.premultiply(qc.setFromEuler(eul.set(add2.x, add2.y, add2.z, 'XYZ')));
    B('forearm_' + side).getWorldQuaternion(qc);
    const rel = qi.copy(qc).invert().multiply(qb);
    let tw = 2 * Math.atan2(rel.y, rel.w); tw = wrapA(tw);
    const k = right ? 'twistR' : 'twistL';
    if (S.first) S[k] = tw; else {                                     // the short way round, until the skin has had enough: then back, but at a pace the eye can follow
      let d = wrapA(tw - S[k]); if (Math.abs(S[k] + d) > 3.6) d = wrapA(tw) - S[k];
      S[k] += clamp(d, -LIMB.twist * S.dt, LIMB.twist * S.dt);
    }
    B('twist_' + side).quaternion.setFromAxisAngle(UP, S[k] * 0.72);
    rig.setWorldQuat('hand_' + side, qb);
    // the pauldron follows its arm half way: plates slide over each other instead of turning as one lump
    B('pauld_' + side).quaternion.identity().slerp(B('upperarm_' + side).quaternion, 0.42);
    B('pauld_' + side).updateMatrixWorld(true);
    return reach;
  }
  const add2 = V(), pd = V(), pv = V(), pq = new THREE.Quaternion(), pi = new THREE.Quaternion();

  /**
   * P: pose. add: layer(). feet: Feet. yaw: body yaw. look: world point or null. dt: s.
   */
  function apply(P, add, feet, look, dt) {
    S.dt = dt;
    obj.position.copy(e.position);
    obj.rotation.set(0, e.yaw, 0);
    const hips = B('hips');
    fw.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw)); rt.set(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
    // ---- torso
    let ty = 0;
    if (look) ty = clamp(wrapA(Math.atan2(-(look.x - e.position.x), -(look.z - e.position.z)) - e.yaw), -0.75, 0.75);
    S.aimYaw = S.first ? ty : lerp(S.aimYaw, ty, ease(11, dt));
    const aim = S.aimYaw * P[CH.aim];
    hips.position.set(REST.hips.x + P[0] + add.hip.x, REST.hips.y + P[1] + add.hip.y, REST.hips.z - P[2] + add.hip.z);
    torso('hips', P[3], P[4], P[5], add.hipR);
    torso('spine', P[6], P[7] + aim * 0.45, P[8], add.sp);
    torso('chest', P[9], P[10] + aim * 0.55, P[11], add.ch);
    // ---- pelvis height: what the legs can span
    obj.updateMatrixWorld(true);
    let need = 0;
    feet.f.forEach((o, i) => {
      const H = i === 0 ? hipL.setFromMatrixPosition(B('thigh_l').matrixWorld) : hipR.setFromMatrixPosition(B('thigh_r').matrixWorld);
      if (!o.planted) { o.over = o.far = 0; return; }
      const sy = Math.sin(o.yaw), cy = Math.cos(o.yaw), hx = H.x - o.x, hz = H.z - o.z;
      const along = -(hx * sy + hz * cy), across2 = Math.max(0, hx * hx + hz * hz - along * along);   // hip ahead of the ball (+) along the foot
      const dist = (r) => { const s = Math.sin(r), k = Math.cos(r), ay = o.y + ANKLE * k + BALL * s, af = -BALL * k + ANKLE * s; return Math.sqrt((H.y - ay) ** 2 + (along - af) ** 2 + across2); };
      let r = 0;
      if (dist(0) > REACH && along > -BALL) {                          // only a trailing foot may roll onto its toes
        if (dist(HEEL) > REACH) r = HEEL; else { let lo = 0, hi = HEEL; for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (dist(m) > REACH) lo = m; else hi = m; } r = hi; }
      }
      o.pitch = r;
      const s = Math.sin(r), k = Math.cos(r), ay = o.y + ANKLE * k + BALL * s, af = -BALL * k + ANKLE * s, h2 = (along - af) ** 2 + across2;
      const low = ay + Math.sqrt(Math.max(0.09, REACH * REACH - h2)), n = H.y - low;
      o.over = Math.max(0, n) + (h2 > REACH * REACH * 0.82 ? 0.12 : 0);
      o.far = Math.sqrt(h2) / REACH;                                    // 1: the hip is as far from the ankle along the floor as the leg is long. No crouch helps: the foot would be dragged
      need = Math.max(need, n);
    });
    S.drop = S.first ? need : Math.max(need, S.drop * Math.exp(-dt * 9));
    if (S.drop > 0) { hips.position.y -= S.drop; obj.updateMatrixWorld(true); }
    // ---- head keeps its eyes on the target
    const chestQ = B('chest').getWorldQuaternion(new THREE.Quaternion());
    let hy = 0, hp = 0;
    if (look) {
      c.copy(look).sub(a.setFromMatrixPosition(B('head').matrixWorld)).applyQuaternion(qi.copy(chestQ).invert());
      hy = clamp(Math.atan2(-c.x, -c.z), -1.25, 1.25); hp = clamp(-Math.atan2(c.y, Math.hypot(c.x, c.z)), -0.95, 0.8);
    }
    // eyes hold the target while the shoulders swing under them; only as fast as stone turns
    const kh = S.first ? 1 : ease(45, dt), gz = S.first ? 9 : GAZE * dt;
    S.headYaw += clamp((hy - S.headYaw) * kh, -gz, gz); S.headPitch += clamp((hp - S.headPitch) * kh, -gz, gz);
    const w = P[CH.look];
    B('neck').quaternion.copy(torsoQuat(S.headPitch * w * 0.4 + P[12] * 0.4 + add.hd.x * 0.35, S.headYaw * w * 0.4 + P[13] * 0.4 + add.hd.y * 0.35, P[14] * 0.4 + add.hd.z * 0.35, qa));
    B('head').quaternion.copy(torsoQuat(S.headPitch * w * 0.6 + P[12] * 0.6 + add.hd.x * 0.65, S.headYaw * w * 0.6 + P[13] * 0.6 + add.hd.y * 0.65, P[14] * 0.6 + add.hd.z * 0.65, qa));
    B('neck').updateMatrixWorld(true);
    // ---- and the visor stays level: the lean of the shoulders ends at the neck
    const hm = B('head').matrixWorld.elements, flatten = Math.hypot(hm[8], hm[10]), roll = flatten > 0.2 ? Math.atan2(hm[1], (hm[0] * hm[10] - hm[2] * hm[8]) / flatten) : 0;       // how far his right ear is up
    const free = LEVEL + Math.abs(add.hd.z) + (1 - smoothstep(0.1, 0.6, w)) * 3, a0 = Math.abs(roll), over = a0 > free * 0.6 ? a0 - Math.min(a0, free * (0.6 + 0.4 * Math.tanh((a0 / free - 0.6) / 0.4))) : 0;
    if (over > 0) {
      qb.setFromAxisAngle(pv.set(0, 0, 1), -Math.sign(roll) * over * 0.35); B('neck').quaternion.multiply(qb);
      qb.setFromAxisAngle(pv, -Math.sign(roll) * over * 0.65); B('head').quaternion.multiply(qb);
      B('neck').updateMatrixWorld(true);
    }
    // ---- arms
    add2.copy(add.bladeR);
    S.reachR = arm(P, 'r', add.armR, chestQ);
    add2.set(0, 0, 0);
    S.reachL = arm(P, 'l', add.armL, chestQ);
    fingers(P);
    // ---- legs
    feet.f.forEach((o, i) => {
      const side = i === 0 ? 'l' : 'r', sy = Math.sin(o.yaw), cy = Math.cos(o.yaw), s = Math.sin(o.pitch), k = Math.cos(o.pitch);
      const af = -BALL * k + ANKLE * s, ay = o.y + ANKLE * k + BALL * s;
      ank[i].set(o.x - sy * af, ay, o.z - cy * af);
      // knees point between where the body and the foot face, a little outward
      const my = e.yaw + clamp(wrapA(o.yaw - e.yaw), -1.5, 1.5) * 0.65;
      c.set(-Math.sin(my), 0, -Math.cos(my)).addScaledVector(rt, o.s * 0.16).normalize();
      rig.ik2('thigh_' + side, 'shin_' + side, 'foot_' + side, ank[i], c, POLE_LEG, 0.995, true);
      d.set(-sy * k, -s, -cy * k);
      rig.setWorldQuat('foot_' + side, lookQuat(d, UP, qb));
    });
    S.first = false;
  }

  function fingers(P) {
    const [i, m, t] = [P[CH.fi], P[CH.fi + 1], P[CH.fi + 2]];
    const set = (n, k, fan) => {
      B(n + '_a').quaternion.setFromEuler(eul.set(fan * (1 - k), 0, -0.12 + 1.45 * k, 'XYZ'));
      B(n + '_b').quaternion.setFromEuler(eul.set(0, 0, 0.08 + 1.55 * k, 'XYZ'));
    };
    set('f1', i, 0.2); set('f2', m, 0.05); set('f3', Math.min(1.05, m * 1.04), -0.09); set('f4', Math.min(1.1, m * 1.1), -0.24);
    B('th_a').quaternion.setFromEuler(eul.set(0.5 * t - 0.25, 0.25 * t, 0.25 + 0.5 * t, 'XYZ'));
    B('th_b').quaternion.setFromEuler(eul.set(0.3 * t, 0, 0.2 + 0.7 * t, 'XYZ'));
    B('hand_l').updateMatrixWorld(true);
  }

  return { apply, state: S, reset() { S.first = true; S.drop = 0; S.plant = null; } };
}
