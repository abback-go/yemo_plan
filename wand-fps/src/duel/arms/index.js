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
import { weighLamps } from './lamps.js';
import { buildHallEnvironment, buildWear } from './env.js';
import { BLADE, buildRapier } from './rapier.js';
import { MOVES, TINT } from '../moves.js';
import { DEV } from '../events.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const PALM = V(0, -0.025, -0.06);      // palm centre in the hand frame
const Z_AXIS = V(0, 0, 1), X_AXIS = V(1, 0, 0);
const MAX_BEND = 0.75;                        // rad, wrist toward the elbow
const SLEEVE_AT = 0.055;                      // hem behind the wrist, m
const EYE_TO_RING = 0.392;                    // m: at this distance the opening is 13 degrees wide

/**
 * The rapier grip: handle oblique in the fist, thumb wrapped over the index finger. The handle passes right under
 * the index knuckle, so that finger lies forward; the others are held a little open to stay beside it, and it
 * leans on the middle one with a round bend instead of hooking its tip back to the handle.
 */
export const GRIP = {
  rc: 0.0098, oblique: 35, roll: 15, flipAt: -0.012,
  bend: [[0.8, 1.6], [1.1, 1.92], [1.3, 1.7], [1.76, 1.25]], close: [0.5, 0, 0, 0],
  coup: [0.7, 0.1, 0.3, 0.3], hold: [[1, 0, 0.004], [0, 0.2, 0.3], [0.05, 1, 0.7], [1, 1, 0.7]],
};
export function solveRapierGrip() {
  const a = (GRIP.oblique * Math.PI) / 180;
  const G = solveGrip({
    rc: GRIP.rc, dir: [-Math.cos(a), 0.08, -Math.sin(a)], through: [0, -0.063], cup: 0.25, bend: GRIP.bend, bendK: 100, close: GRIP.close, coup: GRIP.coup, hold: GRIP.hold,
    thumb: { wrap: true, side: 0.9, along: 0.7, shaft: 3, pref: [0.6, 0, 0, 0.65, 0.5], win: [1.2, 1.2, 1.2] },
  });
  // Sword frame inside the right hand: tip along the solved axis, +X toward the wrist, +Y out of the palm,
  // then the hand rolls about the handle so that with the sight upright the forearm comes from lower right.
  const z = G.axis.clone().negate(), x = V(0, 0, 1).addScaledVector(z, -z.z).normalize(), y = V().crossVectors(z, x);
  G.swordInHand = new THREE.Matrix4().makeBasis(x, y, z).setPosition(G.point).multiply(new THREE.Matrix4().makeRotationZ((GRIP.roll * Math.PI) / 180));
  G.handInSword = G.swordInHand.clone().invert();
  return G;
}

/**
 * The spell colours of the duel are pale; drawn as light they all bleach to the same white (the tone curve keeps 5 % of
 * their saturation at the brightness of a rune). Same hue, driven apart until the weakest channel is nearly gone.
 */
export function deepen(c, out, most = 4.5) {
  const hi = Math.max(c.r, c.g, c.b, 1e-4), lo = Math.max(Math.min(c.r, c.g, c.b) / hi, 1e-3);
  const p = Math.min(most, Math.max(1, Math.log(0.02) / Math.log(Math.min(lo, 0.98))));
  return out.setRGB(Math.pow(c.r / hi, p), Math.pow(c.g / hi, p), Math.pow(c.b / hi, p));
}
const RUNE_FLARE = 0.08;                      // s: a rune that has just been lit flares this long
const SHOW = 0.40;                             // rad the idle left hand rolls to show its back
const smooth01 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const FLARE = 2.2;                            // cd of a perfect parry at the hands
const FOLD_CUT = 0.045;                       // s: the sight snaps shut in this time when another move breaks the aim

export function createArms(ctx, duel) {
  const vmScene = ctx.render.viewmodel.scene, vmCam = ctx.render.viewmodel.camera, cam = ctx.render.camera;
  const old = ctx.weapons.viewmodel;

  // ---- materials
  const q = ctx.mode === 'playtest' ? 0.25 : 1, seed = (k) => rngFor('duel:tex:' + k).int(1, 1e6), S = (n) => Math.max(32, Math.round(n * q));
  const gloveSet = buildSet('duel_glove', S(GLOVE_ATLAS.W * 1.5), S(GLOVE_ATLAS.H * 1.5), paintGloveAtlas(seed('glove'), q), { normalStrength: 0.75 });
  const sleeveSet = buildSet('duel_sleeve', S(512), S(1024), paintSleeve(seed('sleeve')), { normalStrength: 1.2 });
  // (lamp weights: light of the blade, light of the left palm)
  const leather = (...lamps) => gloveMaterial({ map: gloveSet.map, normalMap: gloveSet.normalMap, roughnessMap: gloveSet.rm, metalnessMap: gloveSet.rm, roughness: 1, metalness: 1, envMapIntensity: 0.8 }, lamps);
  const cloth = (...lamps) => weighLamps(new THREE.MeshPhysicalMaterial({
    name: 'duel_sleeve', map: sleeveSet.map, normalMap: sleeveSet.normalMap, roughnessMap: sleeveSet.rm, metalnessMap: sleeveSet.rm, roughness: 1, metalness: 1,
    sheen: 0.7, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.16, 0.19, 0.32), envMapIntensity: 0.6,
  }), ...lamps);
  const M = {
    // same program, but each hand has its own contact shade and its own magic: gold at the sword, blue in the left palm
    glove: leather(1, 0.08), gloveL: leather(0.5, 1), sleeve: cloth(1, 0.08), sleeveL: cloth(0.5, 1),
  };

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
  const sleeveR = buildSleeve('right', M.sleeve), sleeveL = buildSleeve('left', M.sleeveL);
  rig.add(rapier.group, handR.mesh, handL.mesh, sleeveR, sleeveL);
  vmScene.add(rig);

  // ---- lights: the old fixed set (hemi, key, rim, vm:tip as the blade light) + one for the left palm
  const L = {};
  vmScene.traverse((o) => { if (o.isLight) L[o.name] = o; });
  const left = new THREE.PointLight(0x4090ff, 0, 1.4, 2); left.name = 'duel:vm:left';
  rig.add(left);
  /** Short flares of what the sword does: { c: colour, i: strength, t, T: s to half } */
  const flares = [];
  const glows = { blade: { c: new THREE.Color(0.75, 0.88, 1), i: 0 }, left: { c: new THREE.Color(0.25, 0.55, 1), i: 0 } };

  const anchors = { tip: V(), base: V(), guard: V(), palmL: V(), palmR: V(), tipVel: V() };
  const anchorsView = { tip: V(), base: V(), guard: V(), palmL: V(), palmR: V() };
  const runes = { lit: 0, color: new THREE.Color(0.75, 0.88, 1), power: 1 };
  const drawn = new THREE.Color(), GOLD = new THREE.Color(...TINT.tetherR);
  const rune = { on: new Float32Array(BLADE.runes), burst: new Float32Array(BLADE.runes), count: 0, pulse: 9, gold: 0 };
  const sight = { want: 0, k: 0, whip: 9, cut: false };
  let flash = 0, fresh = true, clock = 0, rest = 0;

  const camPos = V(), camQ = Q(), _s = V(), _p = V(), _q = Q(), _q2 = Q();
  const _mT = new THREE.Matrix4(), _mR = new THREE.Matrix4(), handle = { a: V(), b: V(), r: GRIP.rc };
  const _m = new THREE.Matrix4(), _x = V(), _y = V(), _z = V(), _h = V(), _prev = V(), ONE = V(1, 1, 1);

  function syncCamera(fov) {
    cam.updateMatrixWorld();
    cam.matrixWorld.decompose(camPos, camQ, _s);
    vmCam.position.copy(camPos); vmCam.quaternion.copy(camQ);
    if (vmCam.fov !== fov) { vmCam.fov = fov; vmCam.updateProjectionMatrix(); }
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
    // ---- left hand: placed by its palm; at rest it rolls a little further, so that its back with the linked rings shows
    handL.mesh.quaternion.copy(pose.L.q);
    if (rest > 0) {
      _x.copy(pose.L.p).negate().applyQuaternion(_q2.copy(pose.L.q).invert());
      const a = Math.atan2(-_x.x, _x.y);
      handL.mesh.quaternion.multiply(_q2.setFromAxisAngle(Z_AXIS, clamp(a, -SHOW, SHOW) * rest * smooth01((2.6 - Math.abs(a)) / 0.6)));
    }
    handL.mesh.position.copy(pose.L.p).sub(_x.copy(PALM).applyQuaternion(handL.mesh.quaternion));
    handL.setPose(pose.L.fingers || POSES.relaxed);
    // ---- contact shade: where the handle lies in the right hand
    _mR.compose(handR.mesh.position, handR.mesh.quaternion, ONE).invert().multiply(_mT.compose(W.position, W.quaternion, ONE));
    handle.a.set(0, 0, -0.064).applyMatrix4(_mR); handle.b.set(0, 0, 0.052).applyMatrix4(_mR);
    shadeBones(handR, handR.pose, handle); shadeBones(handL, handL.pose);
    placeArm(sleeveR, handR, pose.R.elbow);
    placeArm(sleeveL, handL, pose.L.elbow);
    // ---- sight and runes (they move on in frame)
    sight.want = clamp(pose.scope01 || 0, 0, 1);
    if (pose.runes) api.setRunes(pose.runes.lit, pose.runes.color, pose.runes.power);
    // ---- anchors in view space
    const at = (z, out) => out.set(0, 0, z).applyQuaternion(W.quaternion).add(W.position);
    at(-BLADE.gripToTip, anchorsView.tip); at(BLADE.guardZ - 0.03, anchorsView.base); at(BLADE.guardZ, anchorsView.guard);
    anchorsView.palmL.copy(pose.L.p);
    anchorsView.palmR.copy(PALM).applyQuaternion(handR.mesh.quaternion).add(handR.mesh.position);
  }

  // ------------------------------------------------------------------ sight and runes
  /**
   * The sight opens and shuts as motion asks. A move that breaks the aim (dash, parry, cut) does not wait for that:
   * the light goes out in the same frame, the ring snaps shut in FOLD_CUT and knocks once against its rest.
   */
  function stepSight(dt) {
    const id = duel.act.id, was = sight.k, broken = !api.lookdev && id !== 'idle' && id !== 'lance_aim' && id !== 'lance_fire';
    if (broken && was > 0 && !sight.cut) { sight.cut = true; sight.from = was; }
    if (!broken && (sight.want > 0.02 || was === 0)) sight.cut = false;
    if (sight.cut) sight.k = Math.min(sight.want, Math.max(0, was - (sight.from * dt) / FOLD_CUT)); else sight.k = sight.want;
    if (sight.k >= 0.995 && was < 0.995) flash = 1;            // the clasp shuts: one short flare
    sight.whip = sight.k > 0 ? 0 : sight.whip + dt;
    if (was > 0 && sight.k === 0) sight.kick = sight.cut ? 1 : 0.35;
    const w = sight.whip, whip = w > 0 && w < 0.4 ? 0.3 * sight.kick * Math.exp(-11 * w) * Math.abs(Math.sin(24 * w)) : 0;
    const p = rune.pulse / 0.18, pulse = p < 1 ? Math.sin(Math.PI * p) : 0;
    rapier.setScope(sight.k, whip, pulse);
    rapier.metal.U.uPulse.value = pulse * duel.opts.flash;
    rapier.light.visible = sight.k > 0 && !sight.cut;
  }
  /** One state per rune: alight (0..1) and flare of the one just lit. Blade and band of the sight show the same seven. */
  function stepRunes(dt) {
    const act = duel.act, n = BLADE.runes, aiming = !api.lookdev && act.id === 'lance_aim';
    const count = aiming ? Math.floor(act.charge * MOVES.lance_aim.pips + 1e-6) : -1, out = rapier.metal.U.uRune.value;
    if (aiming && count >= n && rune.count < n && rune.count >= 0) rune.pulse = 0;
    for (let k = 0; k < n; k++) {
      const want = aiming ? (k < count ? 1 : 0) : clamp(runes.lit * n - k, 0, 1), was = rune.on[k];
      rune.on[k] = want > was ? want : Math.max(want, was - dt * 9);
      if (aiming && want === 1 && was < 0.5) rune.burst[k] = 1;
      else if (!aiming && want > was) rune.burst[k] = Math.max(rune.burst[k], 0.6 * want);
      else rune.burst[k] = Math.max(0, rune.burst[k] - dt / RUNE_FLARE);
      out[k].set(rune.on[k], rune.burst[k] * duel.opts.flash);
    }
    rune.count = count; rune.pulse += dt;
    // the tether ties the sword's end of the bond in gold, whatever colour the left hand throws it with
    const tied = act.id === 'tether' || (act.id === 'idle' && duel.tether && duel.tether.bound);
    rune.gold = tied && !api.lookdev ? Math.min(1, rune.gold + dt * 30) : Math.max(0, rune.gold - dt * 6);
    drawn.copy(runes.color).lerp(GOLD, rune.gold);
    deepen(drawn, rapier.metal.U.uColor.value); deepen(drawn, rapier.reticle.U.uColor.value, 2);
    rapier.metal.U.uPower.value = runes.power;
    rapier.reticle.U.uCharge.value = aiming ? act.charge : 0;
  }
  const flare = (tint, i, T) => { flares.push({ c: deepen(new THREE.Color(...tint), new THREE.Color(), 2.6), i: i * duel.opts.flash, t: 0, T }); if (flares.length > 4) flares.shift(); };
  const on = (type, fn) => ctx.events.on(type, (e) => { if (duel.active) fn(e || {}); });
  on(DEV.PARRY, (e) => flare(TINT.parry, (e.perfect ? 1 : 0.4) * (e.chain ? 0.6 : 1), 0.045));
  on(DEV.LANCE, (e) => { if (e.phase === 'fire') flare(TINT.lance, 0.3 + 0.5 * (e.charge || 0), 0.04); });
  on(DEV.HIT, (e) => { if (!e.ranged && !e.blocked) flare(TINT.steel, 0.16 + 0.14 * (e.strength || 0), 0.03); });

  // ------------------------------------------------------------------ light
  const _c = new THREE.Color(), _c2 = new THREE.Color(), _f = new THREE.Color(), _h2 = new THREE.Color();
  let sign = 0;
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
    // ---- magic on the hands: the blade light sits just above the guard, so it falls on glove, rings and cuff, the palm light just off the palm
    const own = Math.max(0.08 * runes.power * (0.15 + runes.lit), 1.3 * rune.gold), lead = 1.5 * glows.blade.i > own;      // what the lit runes give by themselves
    deepen(lead ? _c.copy(glows.blade.c).lerp(GOLD, rune.gold) : drawn, _c, 2).multiplyScalar(Math.max(own, 1.5 * glows.blade.i));
    tip.position.copy(anchorsView.base).lerp(anchorsView.tip, 0.12).add(_x.set(0, 0.03, 0.03));
    left.position.copy(anchorsView.palmL).add(_x.set(0, 0.02, -0.06));
    _c2.copy(glows.left.c).multiplyScalar(glows.left.i);
    // a blow that flashes lights the hands from where it happened: both lamps go there and come back as it cools
    _f.setRGB(0, 0, 0);
    for (let i = flares.length - 1; i >= 0; i--) {
      const f = flares[i], k = f.i * Math.pow(0.5, f.t / f.T);
      _f.r += f.c.r * k; _f.g += f.c.g * k; _f.b += f.c.b * k; f.t += dt;
      if (f.t > 0.4) flares.splice(i, 1);
    }
    const fl = Math.max(_f.r, _f.g, _f.b), wT = fl / (fl + 0.4 * Math.max(_c.r, _c.g, _c.b) + 1e-4), wL = fl / (fl + 0.4 * Math.max(_c2.r, _c2.g, _c2.b) + 1e-4);
    _x.copy(anchorsView.base).lerp(anchorsView.tip, 0.3).add(_y.set(0, 0.03, 0.05));
    // (the left hand shows the eye its back: its lamp stands on the near side, or only an edge would light)
    tip.position.lerp(_z.copy(anchorsView.palmR).lerp(_x, 0.62), wT); left.position.lerp(_z.copy(anchorsView.palmL).lerp(_x, 0.5).add(_y.set(0.04, 0.06, 0.16)), wL);
    const G = M.glove.userData.U, GL = M.gloveL.userData.U;
    tip.color.copy(_c).add(_h2.copy(_f).multiplyScalar(0.6 * FLARE)); tip.intensity = 1; tip.distance = 2;
    left.color.copy(_c2).add(_h2.copy(_f).multiplyScalar(0.4 * FLARE)); left.intensity = 1;
    // while it flashes each lamp keeps to its own hand: together they would count twice
    GL.uLamp.value[0] = M.sleeveL.userData.lamp.value[0] = 0.5 * (1 - wT); G.uLamp.value[1] = M.sleeve.userData.lamp.value[1] = 0.08 * (1 - wL);
    for (const [H, U] of [[handR.mesh, G], [handL.mesh, GL]]) {
      _m.compose(H.position, H.quaternion, ONE).invert();
      U.uLampAt.value[0].copy(tip.position).applyMatrix4(_m); U.uLampAt.value[1].copy(left.position).applyMatrix4(_m);
    }
    // ---- the tall windows along the upper edge of both hands; the rings on the left glove breathe while the tether is ready
    G.uRim.value.setRGB(0.16 + 0.3 * rune.gold, 0.15 + 0.12 * rune.gold, 0.31 - 0.28 * rune.gold); GL.uRim.value.setRGB(0.40, 0.34, 0.80);
    G.uRimDir.value.set(-0.35, 0.9, 0.1).normalize(); GL.uRimDir.value.set(0.25, 0.95, 0.05).normalize();
    clock += dt;
    const cd = duel.combat && duel.combat.cooldowns, ready = duel.active && cd && cd.tether.k >= 1 ? 1 : 0;
    sign += (ready - sign) * (1 - Math.exp(-dt * 8));
    deepen(_c.setRGB(...TINT.tetherL), GL.uSign.value, 2).multiplyScalar(sign * (0.34 + 0.16 * Math.sin(clock * 2.1)));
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
    rest += ((!api.lookdev && duel.active && duel.act.id === 'idle' && !(duel.tether && duel.tether.bound) ? 1 : 0) - rest) * (1 - Math.exp(-dt * (duel.act.id === 'idle' ? 5 : 14)));
    stepRunes(dt); stepSight(dt);
    rig.updateMatrixWorld(true);
    _prev.copy(anchors.tip);
    for (const k of ['tip', 'base', 'guard', 'palmL', 'palmR']) viewToWorld(anchorsView[k], anchors[k]);
    if (fresh || dt <= 0) anchors.tipVel.set(0, 0, 0); else anchors.tipVel.subVectors(anchors.tip, _prev).multiplyScalar(1 / dt);
    lights(dt);
    fresh = false;
    flash *= Math.exp(-dt * 14);
    const u = rapier.reticle.U;
    u.uFlash.value = flash * duel.opts.flash; u.uPower.value = 0.85 * Math.max(0.6, runes.power);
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
    /** lit 0..1 = share of the seven runes alight from the guard out, colour (linear), power 1 = calm glow. While the lance charges act.charge counts instead. */
    setRunes(lit, color, power = 1) { runes.lit = lit; if (color) runes.color.copy(color); runes.power = power; },
    /** Light cast on the hands: which = 'blade' | 'left', colour (linear), intensity (cd). Keeps its value until changed. */
    glow(which, color, intensity) { const g = glows[which]; if (!g) return; if (color) g.c.copy(color); g.i = intensity; },
    reset() {
      fresh = true; flash = 0; clock = 0; sign = 0; rest = 0; flares.length = 0;
      rune.on.fill(0); rune.burst.fill(0); Object.assign(rune, { count: 0, pulse: 9, gold: 0 }); Object.assign(sight, { want: 0, k: 0, whip: 9, cut: false });
      glows.blade.i = 0; glows.left.i = 0; api.debugView = null; api.lookdev = null;
    },
    stop() { rig.visible = true; },
  };
  return api;
}
