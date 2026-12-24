// OWNER: duel/arms (stub by core, to be replaced). Rapier, both hands and sleeves in the
// viewmodel scene, their lighting, and the world anchors everything else hangs on.
//
// apply(pose) places everything from a motion pose (DUEL.md §6): VIEW space, metres, -Z ahead.
//   pose.R.p / .q   grip centre / attitude of the SWORD frame (-Z tip, +-X edges, +-Y flats)
//   pose.L.p / .q   centre of the palm / attitude of the HAND frame (fingers -Z, back +Y, thumb +X)
//   elbow           view-space point the forearm comes from
// frame(dt) finishes the frame: camera, lights, anchors (call after apply).
//
// anchors (WORLD, metres): tip base guard palmL palmR tipVel. The viewmodel camera has its own
// fov, so a view point is moved to where it APPEARS in the world picture; effects that start
// there line up with the drawn sword. anchorsView holds the same points in view space.
import * as THREE from 'three';
import { buildHand, buildSleeve, solveGrip, POSES as HAND_POSES, copyPose, lerpPose } from '../../weapons/hands.js';
import { BLADE, buildRapier } from './rapier.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const PALM = V(0, -0.025, -0.06);            // palm centre in the hand frame
const Z_AXIS = V(0, 0, 1), Y_AXIS = V(0, 1, 0);
const MAX_BEND = 0.75;                        // rad, cuff toward the elbow

export function createArms(ctx) {
  const vmScene = ctx.render.viewmodel.scene, vmCam = ctx.render.viewmodel.camera, cam = ctx.render.camera;
  const old = ctx.weapons.viewmodel;
  const M = old.materials;

  // ---- grip: solved once, the shaft runs obliquely from the pinky heel to the thumb web
  const deg = (50 * Math.PI) / 180;
  const G = solveGrip({ rc: 0.009, dir: [-Math.cos(deg), 0.08, -Math.sin(deg)], through: [0, -0.063], cup: 0.25, thumb: { pref: [0.6, 0, 0, 0.5, 0.5], win: [0.75, 0.75, 0.6] } });
  const POSES = { ...HAND_POSES, grip: G.pose };
  // Sword frame inside the right hand: tip along the solved axis, -X edge to the knuckles, +X edge to the
  // wrist, +Y flat to the palm side. With the blade ahead and the palm half up, +Y (the sight ring) is up
  // and the forearm comes in from the lower right.
  const swordInHand = (() => {
    const z = G.axis.clone().negate();
    const x = V(0, 0, 1).addScaledVector(z, -V(0, 0, 1).dot(z)).normalize();
    const y = V().crossVectors(z, x);
    return new THREE.Matrix4().makeBasis(x, y, z).setPosition(G.point);
  })();
  const handInSword = swordInHand.clone().invert();

  const rig = new THREE.Group(); rig.name = 'duel:rig';
  const rapier = buildRapier(M);
  const handR = buildHand('right', M.glove), handL = buildHand('left', M.glove);
  const sleeveR = buildSleeve('right', M.sleeve), sleeveL = buildSleeve('left', M.sleeve);
  sleeveR.name = 'duel:sleeve:right'; sleeveL.name = 'duel:sleeve:left';
  handR.mesh.name = 'duel:hand:right'; handL.mesh.name = 'duel:hand:left';
  rig.add(rapier.group, handR.mesh, handL.mesh, sleeveR, sleeveL);
  vmScene.add(rig);

  // ---- lights: the old fixed set (hemi, key, rim, vm:tip as the blade light) + one for the left palm
  const L = {};
  vmScene.traverse((o) => { if (o.isLight) L[o.name] = o; });
  const left = new THREE.PointLight(0x4090ff, 0, 1.4, 2); left.name = 'duel:vm:left';
  rig.add(left);
  const glows = { blade: { c: new THREE.Color(0.75, 0.88, 1), i: 0 }, left: { c: new THREE.Color(0.25, 0.55, 1), i: 0 } };

  const anchors = { tip: V(), base: V(), guard: V(), palmL: V(), palmR: V(), tipVel: V() };
  const anchorsView = { tip: V(), base: V(), guard: V(), palmL: V(), palmR: V() };
  const runes = { lit: 0, color: new THREE.Color(0.75, 0.88, 1), power: 1 };
  let scope01 = 0, fresh = true;

  const camPos = V(), camQ = new THREE.Quaternion(), _s = V(), _p = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
  const _m = new THREE.Matrix4(), _x = V(), _y = V(), _z = V(), _h = V(), _prev = V(), ONE = V(1, 1, 1);

  function syncCamera(fov) {
    cam.updateMatrixWorld();
    cam.matrixWorld.decompose(camPos, camQ, _s);
    vmCam.position.copy(camPos); vmCam.quaternion.copy(camQ);
    if (Math.abs(vmCam.fov - fov) > 1e-3) { vmCam.fov = fov; vmCam.updateProjectionMatrix(); }
    vmCam.updateMatrixWorld();
    rig.position.copy(camPos); rig.quaternion.copy(camQ);
    old.rig.position.copy(camPos); old.rig.quaternion.copy(camQ);        // carries vm:tip
  }
  function viewToWorld(v, out) {
    const k = Math.tan((cam.fov * Math.PI) / 360) / Math.tan((vmCam.fov * Math.PI) / 360);
    return out.set(v.x * k, v.y * k, v.z).applyMatrix4(cam.matrixWorld);
  }

  /** Bend the cuff toward the elbow and hang the sleeve along that forearm (rig space). */
  function placeArm(sleeve, hand, elbow, slim) {
    _p.copy(hand.mesh.position);
    _h.set(0, 0, 1).applyQuaternion(hand.mesh.quaternion);
    _z.copy(elbow).sub(_p).normalize().multiplyScalar(0.7).addScaledVector(_h, 0.3).normalize();
    const ang = Math.acos(clamp(_z.dot(_h), -1, 1));
    if (ang > MAX_BEND) { _x.crossVectors(_h, _z).normalize(); _z.copy(_h).applyAxisAngle(_x, MAX_BEND); }
    _y.copy(_z).applyQuaternion(_q2.copy(hand.mesh.quaternion).invert());
    hand.cuff.quaternion.setFromUnitVectors(Z_AXIS, _y);
    _y.copy(Y_AXIS).addScaledVector(_z, -_z.y).normalize();
    _x.crossVectors(_y, _z);
    _m.makeBasis(_x, _y, _z);
    sleeve.quaternion.setFromRotationMatrix(_m);
    sleeve.position.copy(_p).addScaledVector(_z, 0.05);
    sleeve.scale.set(slim, slim, 1);
  }

  function apply(pose) {
    syncCamera(pose.vmFov || 56);
    // ---- sword
    const S = rapier.group, free = pose.sword ? pose.sword.free : 0;
    S.position.copy(pose.R.p); S.quaternion.copy(pose.R.q);
    if (free > 0) { S.position.lerp(pose.sword.p, free); S.quaternion.slerp(pose.sword.q, free); }
    // ---- right hand follows the grip; a reversed grip turns the hand, not the blade
    _q.copy(pose.R.q);
    if (pose.R.flip) _q.multiply(_q2.setFromAxisAngle(Y_AXIS, Math.PI * pose.R.flip));
    _m.compose(pose.R.p, _q, ONE).multiply(handInSword);
    _m.decompose(handR.mesh.position, handR.mesh.quaternion, _s);
    handR.setPose(pose.R.fingers || POSES.grip);
    // ---- left hand: placed by its palm
    handL.mesh.quaternion.copy(pose.L.q);
    handL.mesh.position.copy(pose.L.p).sub(_x.copy(PALM).applyQuaternion(pose.L.q));
    handL.setPose(pose.L.fingers || POSES.relaxed);
    placeArm(sleeveR, handR, pose.R.elbow, 0.86);
    placeArm(sleeveL, handL, pose.L.elbow, 0.9);
    // ---- sight ring and runes
    scope01 = pose.scope01 || 0;
    rapier.setScope(scope01);
    if (pose.runes) api.setRunes(pose.runes.lit, pose.runes.color, pose.runes.power);
    // ---- anchors in view space
    const at = (z, out, y = 0) => out.set(0, y, z).applyQuaternion(S.quaternion).add(S.position);
    at(-BLADE.gripToTip, anchorsView.tip); at(BLADE.guardZ - 0.03, anchorsView.base); at(BLADE.guardZ, anchorsView.guard);
    anchorsView.palmL.copy(pose.L.p);
    anchorsView.palmR.copy(PALM).applyQuaternion(handR.mesh.quaternion).add(handR.mesh.position);
  }

  const _amb = new THREE.Color(), _kd = V(), _rd = V(), camR = V(), camU = V(), camF = V();
  /** Hands and sword take the light of the place the player stands in (same recipe as the wand viewmodel). */
  function lights() {
    camR.setFromMatrixColumn(vmCam.matrixWorld, 0); camU.setFromMatrixColumn(vmCam.matrixWorld, 1); camF.setFromMatrixColumn(vmCam.matrixWorld, 2).negate();
    const s = ctx.lighting.sampleAt(_p.copy(camPos));
    _amb.copy(s.ambient);
    const lum = (_amb.r * 0.3 + _amb.g * 0.59 + _amb.b * 0.11) * s.ambientIntensity;
    const lift = lum < 0.16 ? 0.16 / Math.max(lum, 1e-3) : 1;
    const hemi = L['vm:hemi'], key = L['vm:key'], rim = L['vm:rim'], tip = L['vm:tip'];
    hemi.color.copy(_amb).multiplyScalar(Math.min(3, s.ambientIntensity * lift * 1.6));
    hemi.groundColor.setRGB(0.09, 0.075, 0.06).multiplyScalar(Math.min(3, lift));
    hemi.intensity = 1;
    key.color.copy(s.key); key.intensity = clamp(s.keyIntensity * 1.5, 1.3, 3.2);
    _kd.copy(s.keyDirection).normalize();
    _rd.copy(camU).multiplyScalar(0.75).addScaledVector(camR, -0.35).addScaledVector(camF, -0.55).normalize();
    _kd.lerp(_rd, clamp(_kd.dot(camF) + 0.25, 0, 1) * 0.75).normalize();
    key.position.copy(camPos).addScaledVector(_kd, 3); key.target.position.copy(camPos);
    _rd.copy(camF).multiplyScalar(0.8).addScaledVector(camU, 0.55).addScaledVector(camR, 0.35).normalize();
    rim.position.copy(camPos).addScaledVector(_rd, 3); rim.target.position.copy(camPos);
    rim.color.setRGB(0.62, 0.74, 1); rim.intensity = 1.6;
    for (const o of [key, key.target, rim, rim.target]) o.updateMatrixWorld();
    // magic on the hands: blade light sits a third up the blade, palm light just off the palm
    tip.position.copy(anchorsView.base).lerp(anchorsView.tip, 0.3).add(_x.set(0, 0.03, 0.03));
    tip.color.copy(glows.blade.c); tip.intensity = glows.blade.i; tip.distance = 2;
    left.position.copy(anchorsView.palmL).add(_x.set(0, 0.02, -0.06));
    left.color.copy(glows.left.c); left.intensity = glows.left.i;
  }

  function frame(dt) {
    rig.updateMatrixWorld(true);
    _prev.copy(anchors.tip);
    for (const k of ['tip', 'base', 'guard', 'palmL', 'palmR']) viewToWorld(anchorsView[k], anchors[k]);
    if (fresh || dt <= 0) { anchors.tipVel.set(0, 0, 0); fresh = false; } else anchors.tipVel.subVectors(anchors.tip, _prev).multiplyScalar(1 / dt);
    lights();
    rapier.ringLight.color.copy(runes.color).multiplyScalar(1.6 * scope01);
  }

  const api = {
    BLADE, POSES, lerpPose, copyPose, rig, hands: { right: handR, left: handL }, rapier,
    anchors, anchorsView, viewToWorld,
    apply, frame,
    /** lit 0..1 = share of the seven runes alight from the guard out, colour (linear), power 1 = calm glow. */
    setRunes(lit, color, power = 1) {
      runes.lit = lit; if (color) runes.color.copy(color); runes.power = power;
      rapier.runeU.uLit.value = lit; rapier.runeU.uColor.value.copy(runes.color); rapier.runeU.uPower.value = power;
    },
    /** Light cast on the hands: which = 'blade' | 'left', colour (linear), intensity (cd). Keeps its value until changed. */
    glow(which, color, intensity) { const g = glows[which]; if (!g) return; if (color) g.c.copy(color); g.i = intensity; },
    reset() { fresh = true; glows.blade.i = 0; glows.left.i = 0; },
    stop() { rig.visible = true; },
  };
  return api;
}
