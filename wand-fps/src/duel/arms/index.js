// OWNER: duel/arms. The rapier, both gloved hands and sleeves in the viewmodel scene, their light,
// and the world anchors everything else hangs on.
//
// apply(pose) places everything from a motion pose (DUEL.md §6): VIEW space, metres, -Z ahead.
//   pose.R.p / .q    grip centre / attitude of the SWORD frame (-Z tip, -X knuckle side, +X wrist side, +Y sight side)
//   pose.R.flip      0..1 reversed grip: the hand turns end for end on the handle, the sword stays where p / q say
//   pose.L.p / .q    centre of the palm / attitude of the HAND frame (fingers -Z, back +Y, thumb +X)
//   .elbow           view-space point the forearm comes from; the wrist bends toward it (up to 43 degrees)
//   pose.sword       { free 0..1, p, q }: the sword leaves the hand (toss)
// frame(dt) finishes the frame: camera, light, anchors (call after apply).
//
// anchors (WORLD, metres): tip base guard palmL palmR tipVel. The viewmodel camera has its own fov, so a
// view point is moved to where it APPEARS in the world picture; effects that start there line up with
// the drawn sword. anchorsView holds the same points in view space.
//
// AIM: the pose of the sword that puts the middle of the sight on the view axis at the distance the ring
// was drawn for (R.p, sword frame parallel to the view).
import * as THREE from 'three';
import { rngFor } from '../../engine/rng.js';
import { buildHand, solveGrip, gloveMaterial, shadeBones } from './hands.js';
import { POSES as BASE, copyPose, lerpPose } from './poses.js';
import { buildSleeve, paintSleeve } from './sleeve.js';
import { paintGloveAtlas } from './glove.js';
import { GLOVE_ATLAS } from './anatomy.js';
import { buildSet } from './tex.js';
import { buildHallEnvironment, buildWear } from './env.js';
import { BLADE, buildRapier } from './rapier.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const PALM = V(0, -0.025, -0.06);      // palm centre in the hand frame
const Z_AXIS = V(0, 0, 1), X_AXIS = V(1, 0, 0);
const MAX_BEND = 0.75;                        // rad, wrist toward the elbow
const SLEEVE_AT = 0.055;                      // hem behind the wrist, m
const EYE_TO_RING = 0.392;                    // m: at this distance the opening is 14 degrees wide

/** The rapier grip: handle oblique in the fist, thumb wrapped over the index finger. */
export const GRIP = { rc: 0.0098, oblique: 35, roll: 15, flipAt: -0.012, bend: [[0.75, 1.45], [1.0, 1.55], [1.15, 1.5], [1.2, 1.4]] };
export function solveRapierGrip() {
  const a = (GRIP.oblique * Math.PI) / 180;
  const G = solveGrip({
    rc: GRIP.rc, dir: [-Math.cos(a), 0.08, -Math.sin(a)], through: [0, -0.063], cup: 0.25, bend: GRIP.bend,
    thumb: { wrap: true, side: 0.9, along: 0.7, shaft: 3, pref: [0.6, 0, 0, 0.65, 0.5], win: [1.2, 1.2, 1.2] },
  });
  // Sword frame inside the right hand: tip along the solved axis, +X toward the wrist, +Y out of the palm,
  // then the hand rolls about the handle so that with the sight upright the forearm comes from lower right.
  const z = G.axis.clone().negate(), x = V(0, 0, 1).addScaledVector(z, -z.z).normalize(), y = V().crossVectors(z, x);
  G.swordInHand = new THREE.Matrix4().makeBasis(x, y, z).setPosition(G.point).multiply(new THREE.Matrix4().makeRotationZ((GRIP.roll * Math.PI) / 180));
  G.handInSword = G.swordInHand.clone().invert();
  return G;
}

export function createArms(ctx) {
  const vmScene = ctx.render.viewmodel.scene, vmCam = ctx.render.viewmodel.camera, cam = ctx.render.camera;
  const old = ctx.weapons.viewmodel;

  // ---- materials
  const q = ctx.mode === 'playtest' ? 0.25 : 1, seed = (k) => rngFor('duel:tex:' + k).int(1, 1e6), S = (n) => Math.max(32, Math.round(n * q));
  const gloveSet = buildSet('duel_glove', S(GLOVE_ATLAS.W * 1.5), S(GLOVE_ATLAS.H * 1.5), paintGloveAtlas(seed('glove'), q), { normalStrength: 0.75 });
  const sleeveSet = buildSet('duel_sleeve', S(512), S(1024), paintSleeve(seed('sleeve')), { normalStrength: 1.2 });
  const leather = () => gloveMaterial({ map: gloveSet.map, normalMap: gloveSet.normalMap, roughnessMap: gloveSet.rm, metalnessMap: gloveSet.rm, roughness: 1, metalness: 1, envMapIntensity: 0.8 });
  const M = {
    glove: leather(), gloveL: leather(),               // same program; each hand has its own contact shade
    sleeve: new THREE.MeshPhysicalMaterial({
      map: sleeveSet.map, normalMap: sleeveSet.normalMap, roughnessMap: sleeveSet.rm, metalnessMap: sleeveSet.rm, roughness: 1, metalness: 1,
      sheen: 0.7, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.16, 0.19, 0.32), envMapIntensity: 0.6,
    }),
  };
  M.sleeve.name = 'duel_sleeve';

  // ---- grip
  const G = solveRapierGrip();
  const POSES = {
    ...BASE, grip: G.pose, gripReverse: G.pose,
    gripLoose: lerpPose(G.pose, BASE.relaxed, 0.24),          // fingers lift off the handle, still round it
    gripOpen: lerpPose(G.pose, BASE.open, 0.72),              // hand opens to let go or to catch
  };

  // ---- meshes
  const rig = new THREE.Group(); rig.name = 'duel:rig';
  const rapier = buildRapier({ env: ctx.render.renderer ? buildHallEnvironment(ctx.render.renderer) : null, detail: buildWear(seed('wear'), S(256)) });
  const handR = buildHand('right', M.glove), handL = buildHand('left', M.gloveL);
  const sleeveR = buildSleeve('right', M.sleeve), sleeveL = buildSleeve('left', M.sleeve);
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
  let scope01 = 0, flash = 0, fresh = true;

  const camPos = V(), camQ = Q(), _s = V(), _p = V(), _q = Q(), _q2 = Q();
  const _mT = new THREE.Matrix4(), _mR = new THREE.Matrix4(), handle = { a: V(), b: V(), r: GRIP.rc };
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

  /** Bend the wrist toward the elbow and hang the sleeve along that forearm (rig space). It rolls with the hand. */
  function placeArm(sleeve, hand, elbow) {
    _p.copy(hand.mesh.position);
    _h.set(0, 0, 1).applyQuaternion(hand.mesh.quaternion);
    _z.copy(elbow).sub(_p).normalize().multiplyScalar(0.7).addScaledVector(_h, 0.3).normalize();
    const ang = Math.acos(clamp(_z.dot(_h), -1, 1));
    if (ang > MAX_BEND) { _x.crossVectors(_h, _z).normalize(); _z.copy(_h).applyAxisAngle(_x, MAX_BEND); }
    _y.copy(_z).applyQuaternion(_q2.copy(hand.mesh.quaternion).invert());
    hand.cuff.quaternion.setFromUnitVectors(Z_AXIS, _y);
    sleeve.quaternion.copy(hand.mesh.quaternion).multiply(hand.cuff.quaternion);
    sleeve.position.copy(_p).addScaledVector(_z, SLEEVE_AT);
  }

  function apply(pose) {
    if (api.lookdev) pose = api.lookdev(pose) || pose;
    syncCamera(pose.vmFov || 56);
    // ---- sword
    const W = rapier.group, free = pose.sword ? pose.sword.free : 0;
    W.position.copy(pose.R.p); W.quaternion.copy(pose.R.q);
    if (free > 0) { W.position.lerp(pose.sword.p, free); W.quaternion.slerp(pose.sword.q, free); }
    // ---- right hand on the handle; reversed, it is turned end for end about the knuckle-to-wrist line
    _m.compose(pose.R.p, pose.R.q, ONE);
    if (pose.R.flip) {
      _m.multiply(_mT.makeTranslation(0, 0, GRIP.flipAt)).multiply(_mR.makeRotationX(Math.PI * pose.R.flip)).multiply(_mT.makeTranslation(0, 0, -GRIP.flipAt));
    }
    _m.multiply(G.handInSword).decompose(handR.mesh.position, handR.mesh.quaternion, _s);
    handR.setPose(pose.R.fingers || POSES.grip);
    // ---- left hand: placed by its palm
    handL.mesh.quaternion.copy(pose.L.q);
    handL.mesh.position.copy(pose.L.p).sub(_x.copy(PALM).applyQuaternion(pose.L.q));
    handL.setPose(pose.L.fingers || POSES.relaxed);
    // ---- contact shade: where the handle lies in the right hand
    _mR.compose(handR.mesh.position, handR.mesh.quaternion, ONE).invert().multiply(_mT.compose(W.position, W.quaternion, ONE));
    handle.a.set(0, 0, -0.064).applyMatrix4(_mR); handle.b.set(0, 0, 0.052).applyMatrix4(_mR);
    shadeBones(handR, handR.pose, handle); shadeBones(handL, handL.pose);
    placeArm(sleeveR, handR, pose.R.elbow);
    placeArm(sleeveL, handL, pose.L.elbow);
    // ---- sight and runes
    const k = clamp(pose.scope01 || 0, 0, 1);
    if (k >= 0.995 && scope01 < 0.995) flash = 1;              // the clasp shuts: one short flare
    scope01 = k;
    rapier.setScope(k);
    if (pose.runes) api.setRunes(pose.runes.lit, pose.runes.color, pose.runes.power);
    // ---- anchors in view space
    const at = (z, out) => out.set(0, 0, z).applyQuaternion(W.quaternion).add(W.position);
    at(-BLADE.gripToTip, anchorsView.tip); at(BLADE.guardZ - 0.03, anchorsView.base); at(BLADE.guardZ, anchorsView.guard);
    anchorsView.palmL.copy(pose.L.p);
    anchorsView.palmR.copy(PALM).applyQuaternion(handR.mesh.quaternion).add(handR.mesh.position);
  }

  // ------------------------------------------------------------------ light
  const _amb = new THREE.Color(), _kd = V(), _rd = V(), camR = V(), camU = V(), camF = V();
  const lamp = { dir: V(0, 1, 0), col: new THREE.Color(1, 1, 1), i: 1.5 };
  /** Hands and sword take the light of the place the player stands in, with floors so they always read. */
  function lights(dt) {
    camR.setFromMatrixColumn(vmCam.matrixWorld, 0); camU.setFromMatrixColumn(vmCam.matrixWorld, 1); camF.setFromMatrixColumn(vmCam.matrixWorld, 2).negate();
    const s = ctx.lighting.sampleAt(_p.copy(camPos));
    _amb.copy(s.ambient);
    const lum = (_amb.r * 0.3 + _amb.g * 0.59 + _amb.b * 0.11) * s.ambientIntensity;
    const lift = lum < 0.16 ? 0.16 / Math.max(lum, 1e-3) : 1;
    const hemi = L['vm:hemi'], key = L['vm:key'], rim = L['vm:rim'], tip = L['vm:tip'];
    hemi.color.copy(_amb).multiplyScalar(Math.min(3, s.ambientIntensity * lift * 1.6));
    hemi.groundColor.setRGB(0.15, 0.13, 0.115).multiplyScalar(Math.min(3, lift));
    hemi.intensity = 1;
    // the key swings over as the player runs from lamp to lamp; a flash is taken at once
    const want = clamp(s.keyIntensity * 1.5, 1.3, 3.2), k = fresh ? 1 : 1 - Math.exp(-9 * dt), up = want > lamp.i ? 1 : k;
    _kd.copy(s.keyDirection).normalize();
    lamp.i += (want - lamp.i) * up; lamp.col.lerp(s.key, Math.max(k, want > lamp.i + 0.6 ? 1 : 0));
    lamp.dir.lerp(_kd, k); if (lamp.dir.lengthSq() < 1e-4) lamp.dir.copy(_kd); lamp.dir.normalize();
    key.color.copy(lamp.col); key.intensity = lamp.i;
    _kd.copy(lamp.dir);
    _rd.copy(camU).multiplyScalar(0.75).addScaledVector(camR, -0.35).addScaledVector(camF, -0.55).normalize();
    _kd.lerp(_rd, clamp(_kd.dot(camF) + 0.25, 0, 1) * 0.75).normalize();     // never lit only from behind
    key.position.copy(camPos).addScaledVector(_kd, 3); key.target.position.copy(camPos);
    _rd.copy(camF).multiplyScalar(0.8).addScaledVector(camU, 0.55).addScaledVector(camR, 0.35).normalize();
    rim.position.copy(camPos).addScaledVector(_rd, 3); rim.target.position.copy(camPos);
    rim.color.setRGB(0.62, 0.74, 1); rim.intensity = 1.25;
    for (const o of [key, key.target, rim, rim.target]) o.updateMatrixWorld();
    // magic on the hands: the blade light sits just above the guard, so it falls on glove, rings and cuff, the palm light just off the palm
    tip.position.copy(anchorsView.base).lerp(anchorsView.tip, 0.12).add(_x.set(0, 0.03, 0.03));
    const own = 0.08 * runes.power * (0.15 + runes.lit);          // what the lit runes give by themselves
    tip.color.copy(1.5 * glows.blade.i > own ? glows.blade.c : runes.color); tip.intensity = Math.max(own, 1.5 * glows.blade.i); tip.distance = 2;
    left.position.copy(anchorsView.palmL).add(_x.set(0, 0.02, -0.06));
    left.color.copy(glows.left.c); left.intensity = glows.left.i;
  }

  /** Close-up camera for clips: { eye, target, up, fov } in the space 'view' | 'sword' | 'handL' | 'handR'. */
  const _t = V();
  function closeUp(D) {
    const o = { sword: rapier.group, handL: handL.mesh, handR: handR.mesh }[D.space];
    const M4 = o ? o.matrixWorld : rig.matrixWorld;
    vmCam.position.fromArray(D.eye).applyMatrix4(M4);
    _t.fromArray(D.target).applyMatrix4(M4);
    vmCam.up.fromArray(D.up || [0, 1, 0]).transformDirection(M4);
    vmCam.lookAt(_t); vmCam.up.set(0, 1, 0);
    vmCam.fov = D.fov || 30; vmCam.updateProjectionMatrix(); vmCam.updateMatrixWorld();
  }

  function frame(dt) {
    rig.updateMatrixWorld(true);
    _prev.copy(anchors.tip);
    for (const k of ['tip', 'base', 'guard', 'palmL', 'palmR']) viewToWorld(anchorsView[k], anchors[k]);
    if (fresh || dt <= 0) anchors.tipVel.set(0, 0, 0); else anchors.tipVel.subVectors(anchors.tip, _prev).multiplyScalar(1 / dt);
    lights(dt);
    fresh = false;
    flash *= Math.exp(-dt * 14);
    const u = rapier.reticle.U;
    u.uColor.value.copy(runes.color); u.uFlash.value = flash; u.uPower.value = 0.85 * Math.max(0.6, runes.power);
    if (api.debugView) closeUp(api.debugView);
  }

  const api = {
    BLADE, POSES, lerpPose, copyPose, rig, hands: { right: handR, left: handL }, sleeves: { right: sleeveR, left: sleeveL }, rapier,
    grip: G, materials: M,
    AIM: { p: V(0, -BLADE.scopeCenter.y, -EYE_TO_RING - BLADE.scopeCenter.z), q: Q(), eyeToRing: EYE_TO_RING },
    anchors, anchorsView, viewToWorld,
    /** Clips only: debugView = close-up camera, lookdev = (pose) => pose used instead of motion's. Cleared by reset(). */
    debugView: null, lookdev: null,
    apply, frame,
    /** lit 0..1 = share of the fourteen runes alight from the guard out, colour (linear), power 1 = calm glow. */
    setRunes(lit, color, power = 1) {
      runes.lit = lit; if (color) runes.color.copy(color); runes.power = power;
      const u = rapier.metal.U; u.uLit.value = lit; u.uColor.value.copy(runes.color); u.uPower.value = power;
      rapier.reticle.U.uCharge.value = scope01 > 0.9 ? clamp((lit - 0.12) / 0.88, 0, 1) : 0;
    },
    /** Light cast on the hands: which = 'blade' | 'left', colour (linear), intensity (cd). Keeps its value until changed. */
    glow(which, color, intensity) { const g = glows[which]; if (!g) return; if (color) g.c.copy(color); g.i = intensity; },
    reset() { fresh = true; flash = 0; glows.blade.i = 0; glows.left.i = 0; api.debugView = null; api.lookdev = null; },
    stop() { rig.visible = true; },
  };
  return api;
}
