// OWNER: duel/arms. The two gloved hands (grown from src/weapons/hands.js).
//
// Hand: ONE skinned mesh per hand (one draw call) built from smooth tubes and a
// sculpted palm, bound with blended weights so joints bend as continuous skin
// instead of capsules:
//   wrist ─ cuff (glove gauntlet + strap + press stud)
//         ├ index / middle 0-1-2           (3 phalanges each)
//         ├ metaRing  ─ ring 0-1-2          (palm cupping: 4th / 5th metacarpal arch)
//         ├ metaPinky ─ pinky 0-1-2
//         └ thumb 0 (metacarpal, carries the thenar) - 1 - 2
// The skin itself (one melted body, charts, skin weights) lives in sculpt.js; this file adds the
// gauntlet, the bones and the poses. UVs address a glove atlas (anatomy.js GLOVE_ATLAS).
//
// Grips: solveGrip() seats a shaft (cylinder) in the palm and closes every
// finger / the thumb around it with a small deterministic optimiser (contact,
// no penetration of shaft / palm / neighbours, anatomical joint coupling).
// measureGrip() re-checks the posed, skinned result on the CPU.
//
// Hand local frame (right hand): wrist joint at the origin, fingers toward -Z,
// back of the hand +Y, thumb side -X. The left hand is true mirrored geometry
// (not negative scale) with mirrored joint rotations, so pose values are shared.
import * as THREE from 'three';
import { POSES, copyPose } from './poses.js';
import { FINGERS, THUMB, CUP, CUFF, CUFF_CY, STRAP, GLOVE_ATLAS as GA, atlasUV, fingerSpan, thumbSpan } from './anatomy.js';
import { sculpt, fingerRadius, thumbRadius, knuckleZ, THUMB_REST } from './sculpt.js';
import { lampLight, lampUniform } from './lamps.js';
export { fingerRadius, thumbRadius };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
const pw = (v, e) => (v < 0 ? -Math.pow(-v, e) : Math.pow(v, e));
const mix = (a, b, t) => a + (b - a) * t;

// ===================================================================== bones
const BI = { wrist: 0, cuff: 1, metaRing: 2, metaPinky: 3 };
const fingerBone = (i, k) => 4 + i * 3 + k;
const thumbBone = (k) => 16 + k;
/**
 * Joint helper bones (one per finger / thumb joint): a sibling of the joint's child bone that turns
 * HALF of the joint rotation and is pushed toward the back of the digit as the joint flexes. Skin
 * around a joint blends parent -> helper -> child, so no two influences are more than half the
 * flexion apart: knuckles keep their volume (no linear-blend collapse / hose bend) and the palmar
 * side folds into a crease instead of pinching.
 */
const fingerHelper = (i, k) => 19 + i * 3 + k;
const thumbHelper = (k) => 31 + k;
const fingerParent = (i) => (i === 2 ? BI.metaRing : i === 3 ? BI.metaPinky : BI.wrist);
const CUP_AXIS = new THREE.Vector3(...CUP.axis).normalize();
const CUP_PIVOT = new THREE.Vector3(...CUP.pivot);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const ONE = new THREE.Vector3(1, 1, 1);
/** Dorsal push of a joint helper: share of the digit radius per (1 - cos(half angle)). */
const HELPER_PUSH = 0.55;

// ===================================================================== geometry
class Part {
  constructor() { this.p = []; this.uv = []; this.w = []; this.idx = []; this.n = 0; this.tag = []; this.nor = []; }
  v(x, y, z, u, v, w, tag = 0, nor = null) { this.p.push(x, y, z); this.uv.push(u, v); this.w.push(w); this.tag.push(tag); this.nor.push(nor); return this.n++; }
  /** rows x cols grid from vertex `base`: outward when rows run toward -Z and cols turn CCW about +Z. */
  grid(base, rows, cols, flip = false) {
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) {
      const a = base + i * cols + j, b = a + cols, c = a + 1, d = b + 1;
      if (flip) this.idx.push(a, c, b, c, d, b); else this.idx.push(a, b, c, c, b, d);
    }
  }
}
const _uv = [0, 0];
const _pt = new THREE.Vector3();

/** Skin charts from sculpt.js -> one part each: back / palm (tags 1 / 2), finger0..3 (10..), thumb (20). */
const BONES = { ...BI, finger: fingerBone, fingerH: fingerHelper, thumb: thumbBone, thumbH: thumbHelper };
const TIP_ROWS = 7;     // last rows of a digit counted as "fingertip" by measureGrip
function buildSkin(P, ranges) {
  sculpt(BONES, (name, rows, cols, at) => {
    const base = P.n, palm = name === 'back' || name === 'palm';
    const rect = palm ? GA.palm : name === 'thumb' ? GA.thumb : GA.fingers[+name[6]];
    const own = [];
    const tag = name === 'back' ? 1 : name === 'palm' ? 2 : name === 'thumb' ? 20 : 10 + +name[6];
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const q = at(i, j);
      atlasUV(rect, q.a, q.b, _uv); own.push(q.g);
      P.v(q.p[0] / 1000, q.p[1] / 1000, q.p[2] / 1000, _uv[0], _uv[1], q.w, tag, q.n);
    }
    // what lies deep under a neighbour is never seen: drop it, or a clenched fist turns it inside out through the skin
    const from = P.idx.length; P.grid(base, rows, cols);
    const all = P.idx.splice(from), seen = (i) => own[i - base] > -3.5;
    for (let t = 0; t < all.length; t += 3) if (seen(all[t]) || seen(all[t + 1]) || seen(all[t + 2])) P.idx.push(all[t], all[t + 1], all[t + 2]);
    const key = palm ? 'palm' : name;
    ranges[key] = [ranges[key] ? ranges[key][0] : base, P.n]; ranges[key].cols = cols;
  });
}

/** Cuff half extents at z (interpolated rings). */
function cuffAt(z) {
  if (z <= CUFF[0][0]) return [CUFF[0][1], CUFF[0][2]];
  for (let i = 1; i < CUFF.length; i++) {
    if (z <= CUFF[i][0]) {
      const a = CUFF[i - 1], b = CUFF[i], t = (z - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  }
  const l = CUFF[CUFF.length - 1];
  return [l[1], l[2]];
}
const cuffWeights = (z) => { const k = ss(-0.004, 0.026, z); return [[BI.wrist, 1 - k], [BI.cuff, k]]; };
const vtx = (P, i) => new THREE.Vector3(P.p[i * 3], P.p[i * 3 + 1], P.p[i * 3 + 2]);

/** Point of the oval section, as square as the wrist at its front end, rounder toward the hem. */
function cuffPoint(th, rx, ry, z) {
  const e = 2 / mix(2.7, 2.2, ss(0.0, 0.06, z));
  return _pt.set(pw(Math.cos(th), e) * rx, CUFF_CY + pw(Math.sin(th), e) * ry, z);
}
function buildCuff(P) {
  const NC = 40, z0 = CUFF[0][0], z1 = CUFF[CUFF.length - 1][0], l = CUFF[CUFF.length - 1], f = CUFF[0];
  const rings = [];
  // front hem: rolled over the wrist, its lip pressed into the glove
  for (const [dz, inset] of [[0.0016, 0.0022], [0.0002, 0.0014], [-0.0006, 0.0006], [-0.0004, 0.0001]]) rings.push({ z: z0 + dz, rx: f[1] - inset, ry: f[2] - inset, b: 0 });
  const N = 15;
  for (let i = 0; i <= N; i++) { const z = z0 + 0.0006 + (z1 - z0 - 0.0006) * (i / N), [rx, ry] = cuffAt(z); rings.push({ z, rx, ry, b: (z - z0) / (z1 - z0) }); }
  for (let k = 1; k <= 3; k++) { const a = (k / 3) * Math.PI, inset = 0.0011 * (1 - Math.cos(a)); rings.push({ z: l[0] + 0.0013 * Math.sin(a), rx: l[1] - inset, ry: l[2] - inset, b: 1 }); }
  rings.push({ z: l[0] - 0.012, rx: l[1] - 0.0026, ry: l[2] - 0.0026, b: 1 });
  const band = (list, rect, tag) => {
    const base = P.n;
    for (const q of list) for (let j = 0; j <= NC; j++) {
      const p = cuffPoint((j / NC) * TAU, q.rx, q.ry, q.z);
      atlasUV(rect, j / NC, clamp(q.b, 0, 1), _uv);
      P.v(p.x, p.y, p.z, _uv[0], _uv[1], cuffWeights(q.z), tag);
    }
    P.grid(base, list.length, NC + 1, true);
  };
  band(rings, GA.cuff, 30);
  const S0 = STRAP.z0, S1 = STRAP.z1, L = STRAP.lift;
  band([[S0 - 0.0004, -0.0003], [S0, L * 0.55], [S0 + 0.0012, L], [S1 - 0.0012, L], [S1, L * 0.55], [S1 + 0.0004, -0.0003]].map(([z, lift]) => { const [rx, ry] = cuffAt(z); return { z, rx: rx + lift, ry: ry + lift, b: (z - S0) / (S1 - S0) }; }), GA.strap, 31);
  // press stud (dome on the strap, dorsal / ulnar side)
  const st = STRAP.stud, [rx, ry] = cuffAt(st.z);
  let th = 1.1; for (let i = 0; i < 24; i++) th += (cuffPoint(th, rx + L, ry + L, st.z).x - st.x) * 12;
  const c0 = cuffPoint(th - 0.01, rx + L * 1.02, ry + L * 1.02, st.z).clone(), c1 = cuffPoint(th + 0.01, rx + L * 1.02, ry + L * 1.02, st.z).clone();
  const cx = (c0.x + c1.x) / 2, cy = (c0.y + c1.y) / 2, n = new THREE.Vector3(c1.y - c0.y, c0.x - c1.x, 0).normalize(); if (n.y < 0) n.negate();
  const tz = new THREE.Vector3(0, 0, 1), tx = new THREE.Vector3().crossVectors(n, tz).normalize();
  const prof = [[0, 0.0021], [0.18, 0.002], [0.55, 0.0017], [0.8, 0.0013], [0.93, 0.0009], [1.0, 0.0004], [1.04, -0.0002]];
  const NS = 16;
  const db = P.n;
  for (const [rr, h] of prof) {
    for (let j = 0; j <= NS; j++) {
      const a = (j / NS) * TAU;
      _pt.set(cx, cy, st.z).addScaledVector(tx, Math.cos(a) * rr * st.r).addScaledVector(tz, Math.sin(a) * rr * st.r).addScaledVector(n, h);
      const A = GA.metal, k = 0.45 * Math.min(1, rr);
      P.v(_pt.x, _pt.y, _pt.z, (A[0] + A[2] * (0.5 + k * Math.cos(a))) / GA.W, (A[1] + A[3] * (0.5 + k * Math.sin(a))) / GA.H, cuffWeights(st.z), 32);
    }
  }
  const i0 = P.idx.length;
  P.grid(db, prof.length, NS + 1);
  // make the dome face outward (along n)
  const tri = P.idx;
  const fn = new THREE.Vector3().crossVectors(vtx(P, tri[i0 + 1]).sub(vtx(P, tri[i0])), vtx(P, tri[i0 + 2]).sub(vtx(P, tri[i0])));
  if (fn.dot(n) < 0) for (let k = i0; k < tri.length; k += 3) { const t = tri[k + 1]; tri[k + 1] = tri[k + 2]; tri[k + 2] = t; }
}

let _model = null;
/** Right-hand rest model (cached): merged arrays + part vertex ranges. */
function handModel() {
  if (_model) return _model;
  const P = new Part();
  const ranges = {};
  buildSkin(P, ranges);
  const a0 = P.n; buildCuff(P); ranges.cuff = [a0, P.n];
  const n = P.n;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const m = new Map(); for (const e of P.w[i]) m.set(e[0], (m.get(e[0]) || 0) + e[1]);
    const w = [...m].filter((e) => e[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
    let sum = 0; for (const e of w) sum += e[1];
    w.forEach((e, k) => { si[i * 4 + k] = e[0]; sw[i * 4 + k] = e[1] / sum; });
  }
  _model = {
    pos: new Float32Array(P.p), uv: new Float32Array(P.uv), si, sw,
    index: n > 65535 ? new Uint32Array(P.idx) : new Uint16Array(P.idx), n, ranges, tag: new Uint8Array(P.tag), nor: P.nor,
  };
  return _model;
}

// ===================================================================== hand
/** Reflect a right-hand rotation across the YZ plane (left hand): (x, -y, -z, w). */
function mirrorQuat(q, s) { if (s < 0) { q.y = -q.y; q.z = -q.z; } return q; }
const _eu = new THREE.Euler(), _qq = new THREE.Quaternion();
/** MCP rotation: abduction about the palm normal, roll (undoes most of the palm cupping roll), flexion. */
function fingerBaseQuat(i, mcp, spread, c, out) {
  const roll = i < 2 ? 0 : c * (i === 2 ? CUP.ring : CUP.pinky) * CUP.counter;
  return out.setFromEuler(_eu.set(-mcp, FINGERS[i].spread + spread, roll, 'YZX'));
}
function thumbBaseQuat(T, out) { return out.copy(THUMB_REST).multiply(_qq.setFromEuler(_eu.set(-T[0], T[1], T[2], 'YXZ'))); }

/**
 * Build a skinned gloved hand. Returns { mesh, root, cuff, bones, setPose(pose), pose, side, sign, tips[] }.
 * mesh is positioned at the wrist; its transform is the hand frame.
 */
const _hp = new THREE.Vector3();
export function buildHand(side, material) {
  const s = side === 'left' ? -1 : 1;
  const M = handModel();
  const pos = M.pos.slice(), index = M.index.slice();
  if (s < 0) {
    for (let i = 0; i < M.n; i++) pos[i * 3] = -pos[i * 3];
    for (let t = 0; t < index.length; t += 3) { const k = index[t + 1]; index[t + 1] = index[t + 2]; index[t + 2] = k; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(M.uv.slice(), 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(M.si.slice(), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(M.sw.slice(), 4));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  smoothNormals(geo);
  const N = geo.attributes.normal;                    // the skin brings its own normals (sculpt.js)
  for (let i = 0; i < M.n; i++) if (M.nor[i]) N.setXYZ(i, M.nor[i][0] * s, M.nor[i][1], M.nor[i][2]);

  // ---- bones (rest pose = bind pose)
  const bones = [];
  const mk = (name, parent, p) => {
    const b = new THREE.Bone(); b.name = side + ':' + name;
    if (p) b.position.set(p[0] * s, p[1], p[2]);
    if (parent) parent.add(b);
    bones.push(b); return b;
  };
  const root = mk('wrist', null, null);
  const cuff = mk('cuff', root, null);
  const metaRing = mk('metaRing', root, CUP.pivot);
  const metaPinky = mk('metaPinky', root, CUP.pivot);
  const fingers = [];
  for (let i = 0; i < 4; i++) {
    const F = FINGERS[i];
    const par = i === 2 ? metaRing : i === 3 ? metaPinky : root;
    const off = i >= 2 ? [F.base[0] - CUP.pivot[0], F.base[1] - CUP.pivot[1], F.base[2] - CUP.pivot[2]] : F.base;
    const b0 = mk(F.name + '0', par, off), b1 = mk(F.name + '1', b0, [0, 0, -F.lens[0]]), b2 = mk(F.name + '2', b1, [0, 0, -F.lens[1]]);
    const tip = new THREE.Object3D(); tip.position.set(0, 0, -F.lens[2]); b2.add(tip);
    fingers.push({ b: [b0, b1, b2], tip });
  }
  const t0 = mk('thumb0', root, THUMB.base), t1 = mk('thumb1', t0, [0, 0, -THUMB.lens[0]]), t2 = mk('thumb2', t1, [0, 0, -THUMB.lens[1]]);
  const thumbTip = new THREE.Object3D(); thumbTip.position.set(0, 0, -THUMB.lens[2]); t2.add(thumbTip);
  t0.quaternion.copy(mirrorQuat(THUMB_REST.clone(), s));
  // joint helpers (bone order: fingers x 3 joints, then thumb x 3; see fingerHelper / thumbHelper)
  const helpers = [];
  const mkHelper = (name, child, rad) => {
    const h = new THREE.Bone(); h.name = side + ':' + name;
    h.position.copy(child.position); h.quaternion.copy(child.quaternion);
    child.parent.add(h); bones.push(h);
    helpers.push({ h, child, q0: child.quaternion.clone(), p0: child.position.clone(), rad });
  };
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) mkHelper(FINGERS[i].name + 'H' + k, fingers[i].b[k], FINGERS[i].r * [1, 0.86, 0.76][k]);
  [t0, t1, t2].forEach((b, k) => mkHelper('thumbH' + k, b, THUMB.r[k]));

  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.name = 'duel:hand:' + side;
  mesh.frustumCulled = false;
  mesh.add(root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));

  const pose = copyPose(POSES.relaxed);
  const q = new THREE.Quaternion();
  function setPose(p) {
    copyPose(p, pose);
    const c = p.c || 0;
    metaRing.quaternion.copy(mirrorQuat(q.setFromAxisAngle(CUP_AXIS, c * CUP.ring), s));
    metaPinky.quaternion.copy(mirrorQuat(q.setFromAxisAngle(CUP_AXIS, c * CUP.pinky), s));
    for (let i = 0; i < 4; i++) {
      const Fb = fingers[i].b, a = p.f[i];
      Fb[0].quaternion.copy(mirrorQuat(fingerBaseQuat(i, a[0], a[3], c, q), s));
      Fb[1].quaternion.setFromAxisAngle(X_AXIS, -a[1]);
      Fb[2].quaternion.setFromAxisAngle(X_AXIS, -a[2]);
    }
    t0.quaternion.copy(mirrorQuat(thumbBaseQuat(p.t, q), s));
    t1.quaternion.setFromAxisAngle(X_AXIS, -p.t[3]);
    t2.quaternion.setFromAxisAngle(X_AXIS, -p.t[4]);
    for (const H of helpers) {
      H.h.quaternion.copy(H.q0).slerp(H.child.quaternion, 0.5);
      const ang = 2 * Math.acos(clamp(Math.abs(H.q0.dot(H.child.quaternion)), 0, 1));
      _hp.set(0, H.rad * HELPER_PUSH * (1 - Math.cos(ang / 2)), 0).applyQuaternion(H.h.quaternion);
      H.h.position.copy(H.p0).add(_hp);
    }
  }
  setPose(POSES.relaxed);
  return { mesh, root, cuff, bones, setPose, pose, side, sign: s, tips: fingers.map((f) => f.tip).concat([thumbTip]) };
}

// ===================================================================== kinematics (right-hand space)
const _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4(), _qk = new THREE.Quaternion(), _vk = new THREE.Vector3();
/** Palm cupping transform T(pivot) R T(-pivot) for share k of cup angle c. */
function cupMatrix(c, k, out) {
  out.makeRotationAxis(CUP_AXIS, c * k);
  _vk.copy(CUP_PIVOT).applyMatrix4(out);
  return out.setPosition(CUP_PIVOT.x - _vk.x, CUP_PIVOT.y - _vk.y, CUP_PIVOT.z - _vk.z);
}
/** Joint positions [MCP, PIP, DIP, TIP] of finger i for a = [mcp, pip, dip, spread] and cup c. */
export function fingerChain(i, a, c, out) {
  const F = FINGERS[i];
  if (i >= 2) cupMatrix(c, i === 2 ? CUP.ring : CUP.pinky, _m0); else _m0.identity();
  fingerBaseQuat(i, a[0], a[3], c, _qk);
  _m1.compose(_vk.fromArray(F.base), _qk, ONE);
  _m0.multiply(_m1); out[0].setFromMatrixPosition(_m0);
  _m1.makeRotationX(-a[1]).setPosition(0, 0, -F.lens[0]); _m0.multiply(_m1); out[1].setFromMatrixPosition(_m0);
  _m1.makeRotationX(-a[2]).setPosition(0, 0, -F.lens[1]); _m0.multiply(_m1); out[2].setFromMatrixPosition(_m0);
  out[3].set(0, 0, -F.lens[2]).applyMatrix4(_m0);
  return out;
}
/** Joint positions [CMC, MCP, IP, TIP] of the thumb for t = [flex0, yaw, roll, flex1, flex2]. */
export function thumbChain(t, out) {
  thumbBaseQuat(t, _qk);
  _m0.compose(_vk.fromArray(THUMB.base), _qk, ONE); out[0].setFromMatrixPosition(_m0);
  _m1.makeRotationX(-t[3]).setPosition(0, 0, -THUMB.lens[0]); _m0.multiply(_m1); out[1].setFromMatrixPosition(_m0);
  _m1.makeRotationX(-t[4]).setPosition(0, 0, -THUMB.lens[1]); _m0.multiply(_m1); out[2].setFromMatrixPosition(_m0);
  out[3].set(0, 0, -THUMB.lens[2]).applyMatrix4(_m0);
  return out;
}

// ===================================================================== contact shade
/**
 * Glove leather of one hand: a standard material that also knows where the bones of ITS hand are.
 * Every vertex is shaded by the fingers, the palm and (right hand) the handle that stand over it, so
 * fingers sit on the grip, on each other and on the palm instead of floating.  Both hands use one program.
 * occ: vec4[27] in the hand frame (m, radius): four chains of 5 (wrist, MCP, PIP, DIP, tip), one of 4, handle a, b.
 */
export function gloveMaterial(params, lamps = [1, 1]) {
  const m = new THREE.MeshStandardMaterial(params), occ = Array.from({ length: 27 }, () => new THREE.Vector4());
  const U = {
    uOcc: { value: occ }, uLamp: lampUniform(...lamps), uLampAt: { value: [new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0, -1)] },   // lamps in the hand frame
    uRim: { value: new THREE.Color(0, 0, 0) }, uRimDir: { value: new THREE.Vector3(0, 1, 0) },                                          // edge light of the windows (direction in view space)
    uSign: { value: new THREE.Color(0, 0, 0) },                                                                                        // light in the linked rings on the back of the hand
  };
  m.name = 'duel_glove'; m.userData.occ = occ; m.userData.U = U;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uOcc[ 27 ]; uniform vec3 uLampAt[ 2 ]; varying float vShade; varying vec2 vLamp;
        float under( vec3 p, vec3 n, vec4 a, vec4 b ) {
          vec3 ab = b.xyz - a.xyz; float t = clamp( dot( p - a.xyz, ab ) / max( dot( ab, ab ), 1e-9 ), 0.0, 1.0 );
          vec3 v = a.xyz + ab * t - p; float r = mix( a.w, b.w, t ), l = length( v ), d = max( l, r ), k = r / d;
          // skin pressed into the fold behind a bone lies inside it: no light at all; else the share of the sky a long bone covers
          return max( clamp( dot( n, v ) / d, 0.0, 1.0 ) * k * sqrt( k ), 1.0 - smoothstep( 0.45 * r, 0.7 * r, l ) );
        }
        // 1 = the lamp sees p, 0 = the bone a..b stands between them (soft at its flanks; the skin over a bone is not shaded by that bone)
        float past( vec3 p, vec3 dir, float len, vec4 a, vec4 b ) {
          vec3 u = b.xyz - a.xyz, w = a.xyz - p; float uu = max( dot( u, u ), 1e-9 ), ud = dot( u, dir );
          float s = clamp( ( dot( w, dir ) * ud - dot( w, u ) ) / max( uu - ud * ud, 1e-9 ), 0.0, 1.0 );
          float t = clamp( dot( w + u * s, dir ), 0.0, len ); s = clamp( dot( p + dir * t - a.xyz, u ) / uu, 0.0, 1.0 );
          float r = mix( a.w, b.w, s ), d = length( w + u * s - dir * t );
          return 1.0 - ( 1.0 - smoothstep( 0.6 * r, 1.25 * r, d ) ) * smoothstep( 0.2 * r, 1.2 * r, t );
        }`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        {
          float open = 1.0; vec2 sees = vec2( 1.0 );
          vec3 o = transformed + 0.001 * objectNormal, l0 = uLampAt[ 0 ] - o, l1 = uLampAt[ 1 ] - o; float n0 = length( l0 ), n1 = length( l1 );
          for ( int i = 0; i < 26; i ++ ) if ( uOcc[ i + 1 ].w > 0.0 && uOcc[ i ].w > 0.0 && ( i > 19 || i % 5 != 4 ) ) {
            open *= 1.0 - 0.92 * under( transformed, objectNormal, uOcc[ i ], uOcc[ i + 1 ] );
            sees *= vec2( past( o, l0 / n0, n0, uOcc[ i ], uOcc[ i + 1 ] ), past( o, l1 / n1, n1, uOcc[ i ], uOcc[ i + 1 ] ) );
          }
          vShade = open; vLamp = sees;
        }`);
    s.fragmentShader = lampLight(s.fragmentShader, 'clamp( UNROLLED_LOOP_INDEX == 0 ? vLamp.x : vLamp.y, 0.0, 1.0 )')
      .replace('#include <common>', '#include <common>\nvarying float vShade; varying vec2 vLamp; uniform vec3 uRim, uRimDir, uSign;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float open = clamp( vShade, 0.0, 1.0 );                      // (pixels at the rim of a triangle extrapolate)
        {
          vec3 V0 = normalize( vViewPosition ); float ndv = clamp( dot( normal, V0 ), 0.0, 1.0 );
          totalEmissiveRadiance += uRim * pow( 1.0 - ndv, 2.4 ) * smoothstep( -0.1, 0.75, dot( normal, uRimDir ) ) * open * open * ( 1.3 - roughnessFactor );
          totalEmissiveRadiance += uSign * texture2D( roughnessMap, vRoughnessMapUv ).r;
        }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= open * open;
        float inFist = smoothstep( 0.08, 0.72, open );               // the lamps of the hall do not shine through the fingers
        reflectedLight.directDiffuse *= inFist; reflectedLight.directSpecular *= mix( 0.42, 1.0, metalnessFactor ) * inFist;`);
  };
  m.customProgramCacheKey = () => 'duel_glove_2';
  return m;
}
const _oc = [0, 1, 2, 3].map(() => new THREE.Vector3());
/** Radii of the shading bones (m) and where the metacarpals start. */
const CARPAL = [[-0.012, -0.001, -0.022], [-0.004, -0.001, -0.022], [0.005, -0.001, -0.02], [0.014, -0.002, -0.018]];
/** Writes the bones of a pose into the shade uniforms. handle: { a, b, r } in the hand frame or null. */
export function shadeBones(hand, pose, handle = null) {
  const O = hand.mesh.material.userData.occ; if (!O) return;
  const s = hand.sign;
  for (let i = 0; i < 4; i++) {
    fingerChain(i, pose.f[i], pose.c || 0, _oc); _oc[3].lerp(_oc[2], 0.3);
    const r = FINGERS[i].r, C = CARPAL[i];
    O[i * 5].set(C[0] * s, C[1], C[2], i ? 0.0105 : 0.0105);
    for (let k = 0; k < 4; k++) O[i * 5 + 1 + k].set(_oc[k].x * s, _oc[k].y, _oc[k].z, r * [1, 0.92, 0.86, 0.6][k]);
  }
  thumbChain(pose.t, _oc); _oc[3].lerp(_oc[2], 0.3);
  for (let k = 0; k < 4; k++) O[20 + k].set(_oc[k].x * s, _oc[k].y, _oc[k].z, THUMB.r[Math.min(k, 2)] * [0.9, 0.95, 0.9, 0.6][k]);
  O[24].w = 0;                                       // break between the chains
  if (handle) { O[25].set(handle.a.x, handle.a.y, handle.a.z, handle.r); O[26].set(handle.b.x, handle.b.y, handle.b.z, handle.r); } else O[25].w = O[26].w = 0;
}

// ===================================================================== grip solver
/** Palm vertices (rest) posed by the cupping bone only (seating + palm collision). */
function posedPalm(c) {
  const M = handModel();
  const [a, b] = M.ranges.palm;
  const share = (j) => (j === BI.metaPinky || j === fingerBone(3, 0) || j === fingerHelper(3, 0) ? CUP.pinky : j === BI.metaRing || j === fingerBone(2, 0) || j === fingerHelper(2, 0) ? CUP.ring : 0);
  const mP = cupMatrix(c, CUP.pinky, new THREE.Matrix4()), mR = cupMatrix(c, CUP.ring, new THREE.Matrix4());
  const out = [];
  for (let i = a; i < b; i++) {
    const p0 = new THREE.Vector3(M.pos[i * 3], M.pos[i * 3 + 1], M.pos[i * 3 + 2]), p = p0.clone();
    if (p0.z * 1000 < knuckleZ(p0.x * 1000) - 3) continue;       // past the knuckles the skin goes with the fingers
    for (let k = 0; k < 4; k++) { const h = share(M.si[i * 4 + k]); if (h) p.addScaledVector(_vk.copy(p0).applyMatrix4(h === 1 ? mP : mR).sub(p0), M.sw[i * 4 + k]); }
    out.push({ p, palmar: M.tag[i] === 2 });
  }
  return out;
}
/** Height field of the palmar skin: min y per 2 mm (x, z) cell. */
function palmField(pts) {
  const X0 = -0.06, Z0 = -0.12, CS = 0.002, NX = 60, NZ = 72;
  const f = new Float32Array(NX * NZ).fill(NaN);
  for (const v of pts) {
    if (!v.palmar) continue;
    const ix = Math.floor((v.p.x - X0) / CS), iz = Math.floor((v.p.z - Z0) / CS);
    if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ) continue;
    const k = iz * NX + ix;
    if (!(f[k] <= v.p.y)) f[k] = v.p.y;
  }
  const g = f.slice();
  for (let iz = 1; iz < NZ - 1; iz++) for (let ix = 1; ix < NX - 1; ix++) {
    const k = iz * NX + ix;
    if (!Number.isNaN(f[k])) continue;
    let m = NaN, n = 0;
    for (const dd of [-1, 1, -NX, NX]) if (!Number.isNaN(f[k + dd])) { m = Number.isNaN(m) ? f[k + dd] : Math.min(m, f[k + dd]); n++; }
    if (n >= 2) g[k] = m;
  }
  return {
    /** clearance (m) of a sphere (p, r) below the palmar skin; +Infinity outside the footprint. */
    gap(p, r) {
      const ix = Math.floor((p.x - X0) / CS), iz = Math.floor((p.z - Z0) / CS);
      if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ) return Infinity;
      const y = g[iz * NX + ix];
      return Number.isNaN(y) ? Infinity : y - p.y - r;
    },
  };
}
function lineDist(p, C, d) {
  const vx = p.x - C.x, vy = p.y - C.y, vz = p.z - C.z;
  const t = vx * d.x + vy * d.y + vz * d.z;
  const qx = vx - t * d.x, qy = vy - t * d.y, qz = vz - t * d.z;
  return Math.sqrt(qx * qx + qy * qy + qz * qz);
}
function segDist(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz;
  let t = l2 > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = a.x + abx * t - p.x, y = a.y + aby * t - p.y, z = a.z + abz * t - p.z;
  return Math.sqrt(x * x + y * y + z * z);
}
/** Deterministic coordinate pattern search inside box bounds. */
function patternSearch(cost, x, lo, hi, steps = [0.06, 0.025, 0.01, 0.004]) {
  let best = cost(x);
  for (const st of steps) {
    for (let it = 0; it < 80; it++) {
      let improved = false;
      for (let d = 0; d < x.length; d++) {
        for (const sg of [1, -1]) {
          const old = x[d];
          x[d] = clamp(old + sg * st, lo[d], hi[d]);
          const c = cost(x);
          if (c < best - 1e-9) { best = c; improved = true; break; }
          x[d] = old;
        }
      }
      if (!improved) break;
    }
  }
  return best;
}
function gridSearch(cost, axes) {
  const x = axes.map((a) => a[0]);
  let best = Infinity, bx = x.slice();
  const rec = (d) => {
    if (d === axes.length) { const c = cost(x); if (c < best) { best = c; bx = x.slice(); } return; }
    for (const v of axes[d]) { x[d] = v; rec(d + 1); }
  };
  rec(0);
  return bx;
}
const span = (a, b, st) => { const o = []; for (let v = a; v <= b + 1e-9; v += st) o.push(v); return o; };

const MCP_MAX = [1.62, 1.66, 1.72, 1.8], PIP_MAX = 1.92, DIP_MAX = 1.4;
const KCOL = 0.95;   // contact radius factor (palmar side incl. pads)

/** Collision samples (position, radius, s, segment) along a chain of joints J. */
function chainSamples(J, lens, radiusAt, seg, out, n = 6) {
  if (out.length) {   // same chain again: only the positions move (s, r, seg are fixed per sample)
    for (const o of out) o.p.lerpVectors(J[o.seg], J[o.seg + 1], o.f);
    return out;
  }
  const st = [0, lens[0], lens[0] + lens[1]];
  for (const [sa, sb, g] of seg) {
    for (let m = 0; m <= n; m++) {
      const s = sa + (sb - sa) * (m / n);
      const o = { p: new THREE.Vector3(), r: radiusAt(s), s, seg: g, f: (s - st[g]) / lens[g] };
      o.p.lerpVectors(J[g], J[g + 1], o.f);
      out.push(o);
    }
  }
  return out;
}

/**
 * Seat a shaft in the RIGHT palm and close the hand around it.
 * spec: { rc (shaft radius incl. wrap, m), dir [x,y,z] (toward the implement tip, hand space),
 *         through [x, z] (the axis passes here; y is solved so the shaft presses `seat` into the palm),
 *         seat (m, default 0.0007), cup (palm arch, rad), spread (share of the squaring yaw, 0..1),
 *         thumb: { pref: [5], win: [3] }, touch (target contact gap, m), bend ([mcp, pip] per finger, pull of strength bendK),
 *         close (rad per finger, turned toward the little finger), coup (dip / pip per finger),
 *         hold (per finger: how much the first, middle, last phalanx insist on touching the shaft) }
 * Returns { pose, axis (unit Vector3), point (Vector3 on the axis), rc, fit (mm gaps per digit) }.
 */
export function solveGrip(spec) {
  const rc = spec.rc, cup = spec.cup ?? 0.2;
  const d = new THREE.Vector3(...spec.dir).normalize();
  const cloud = posedPalm(cup);
  // ---- seat: raise the axis from below until it presses `seat` into the palm
  const C = new THREE.Vector3(spec.through[0], -0.08, spec.through[1]);
  const seat = spec.seat ?? 0.0007;
  const minGap = (y) => { C.y = y; let m = Infinity; for (const v of cloud) { const g = lineDist(v.p, C, d) - rc; if (g < m) m = g; } return m; };
  let lo = -0.08, hi = 0.0;
  for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; if (minGap(mid) > -seat) lo = mid; else hi = mid; }
  C.y = lo;
  const field = palmField(cloud);
  const touch = (spec.touch ?? 0.0002) * 1000;

  // ---- fingers: an independent pass, then Gauss-Seidel passes against the neighbours' capsules
  const pose = { f: [null, null, null, null], t: [0, 0, 0, 0, 0], c: cup };
  const J = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const smps = [[], [], [], []];
  const fit = { seatY: +(C.y * 1000).toFixed(2), fingers: [], thumb: null };
  const ideal = Math.atan2(-d.z, -d.x);   // yaw that would square the fingers to an oblique shaft
  const caps = [[], [], [], []];
  const setCaps = (i, a) => {
    fingerChain(i, a, cup, J);
    for (let k = 0; k < 3; k++) {
      const c = caps[i][k] || (caps[i][k] = { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 });
      c.a.copy(J[k]); c.b.copy(J[k + 1]); c.r = FINGERS[i].r * 0.9;
    }
  };
  const FS = FINGERS.map((F) => {
    const { J1, J2, T, rt } = fingerSpan(F);
    return { F, seg: [[0, J1, 0], [J1, J2, 1], [J2, T - 0.55 * rt, 2]], rAt: (s) => fingerRadius(F, s), spr0: -F.spread * (spec.unfan ?? 0.75) - ideal * (spec.spread ?? 0) - (spec.close ? spec.close[FINGERS.indexOf(F)] : 0) };
  });
  const evalF = (i, a, others, detail) => {
    const { F, seg, rAt, spr0 } = FS[i];
    const smp = smps[i];
    fingerChain(i, a, cup, J);
    chainSamples(J, F.lens, rAt, seg, smp);
    let pen = 0, g0 = Infinity, g1 = Infinity, g2s = Infinity, g2p = Infinity, gf = Infinity;
    for (const o of smp) {
      const r = o.r * KCOL;
      const gs = (lineDist(o.p, C, d) - rc - r) * 1000;
      if (gs < 0) pen += gs * gs;
      if (o.seg === 0) { if (gs < g0) g0 = gs; } else if (o.seg === 1) { if (gs < g1) g1 = gs; } else if (gs < g2s) g2s = gs;
      if (o.s > 0.026) {
        const gp = field.gap(o.p, r) * 1000;
        if (gp < 0) pen += gp * gp;
        if (o.seg === 2 && gp < g2p) g2p = gp;
      }
      for (const j of others) for (const c of caps[j]) {
        const g = (segDist(o.p, c.a, c.b) - o.r * 0.9 - c.r) * 1000;
        if (g < 0) pen += g * g;
        if (o.seg === 2 && g < gf) gf = g;
      }
    }
    if (detail) return { g0, g1, g2s, g2p, gf, pen };
    const gt = Math.min(g2s, g2p);
    const hold = spec.hold ? spec.hold[i] : [1, 1, 0.7];
    let E = 40 * pen + hold[0] * Math.max(0, g0 - touch) ** 2 + hold[1] * Math.max(0, g1 - touch) ** 2 + hold[2] * Math.max(0, gt - touch) ** 2;
    E += 4 * (a[2] - (spec.coup ? spec.coup[i] : 0.55) * a[1]) ** 2 + 20 * (a[3] - spr0) ** 2;
    if (spec.bend) E += (spec.bendK ?? 2) * ((a[0] - spec.bend[i][0]) ** 2 + (a[1] - spec.bend[i][1]) ** 2);      // how this grip is usually held
    return E;
  };
  const others = (i) => [0, 1, 2, 3].filter((j) => j !== i && pose.f[j]);
  const around = (v, h, st, lo, hi) => span(Math.max(lo, v - h), Math.min(hi, v + h), st);
  const solveF = (i, mode) => {
    const { spr0 } = FS[i];
    const lo4 = [0, 0, 0, spr0 - 0.25], hi4 = [MCP_MAX[i], PIP_MAX, DIP_MAX, spr0 + 0.25];
    const oth = mode === 0 ? [] : others(i);
    const cost = (a) => evalF(i, a, oth, false);
    let x;
    if (mode === 0) x = gridSearch(cost, [span(0.2, MCP_MAX[i], 0.12), span(0.2, PIP_MAX, 0.14), span(0, DIP_MAX, 0.2), [spr0]]);
    else if (mode === 1) {
      const p = pose.f[i];
      x = gridSearch(cost, [around(p[0], 0.3, 0.1, 0, MCP_MAX[i]), around(p[1], 0.3, 0.1, 0, PIP_MAX), around(p[2], 0.3, 0.15, 0, DIP_MAX), around(p[3], 0.2, 0.1, lo4[3], hi4[3])]);
    } else x = pose.f[i].slice();
    patternSearch(cost, x, lo4, hi4);
    pose.f[i] = x; setCaps(i, x);
  };
  for (let i = 0; i < 4; i++) solveF(i, 0);             // pass 0: each finger alone
  for (const i of [1, 2, 0, 3]) solveF(i, 1);           // pass 1: local search against all neighbours
  for (const i of [0, 1, 2, 3]) solveF(i, 2);           // pass 2: polish
  const r2 = (v) => (Number.isFinite(v) ? +v.toFixed(2) : null);
  for (let i = 0; i < 4; i++) {
    const x = pose.f[i], g = evalF(i, x, others(i), true);
    fit.fingers.push({ name: FINGERS[i].name, angles: x.map((v) => +v.toFixed(3)), proximal: r2(g.g0), middle: r2(g.g1), tipShaft: r2(g.g2s), tipPalm: r2(g.g2p), tipFinger: r2(g.gf), pen: +Math.sqrt(g.pen).toFixed(2) });
  }
  // ---- thumb: wraps over the shaft on the tip side of the fist and rests on the
  // index / middle fingers (power grip), never reaching back toward the butt.
  const TS = spec.thumb || {};
  const pref = TS.pref || [0.5, 0.3, 0.2, 0.35, 0.3];
  const win = TS.win || [0.45, 0.45, 0.3];
  const tJ = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const tsm = [];
  const { J1: TJ1, J2: TJ2, T: TT, rt: Trt } = thumbSpan();
  const tseg = [[0.008, TJ1, 0], [TJ1, TJ2, 1], [TJ2, TT - 0.55 * Trt, 2]];
  const allCaps = caps.flat();
  const restCaps = [caps[0][1], caps[0][2], caps[1][1], caps[1][2]];
  const axial = (p) => ((p.x - C.x) * d.x + (p.y - C.y) * d.y + (p.z - C.z) * d.z) * 1000;
  const mid = new THREE.Vector3();
  const tMin = axial(mid.addVectors(caps[1][1].a, caps[1][1].b).multiplyScalar(0.5)) + (TS.axial ?? 0);
  // power-grip closure: the thumb's distal pad lies across the OUTSIDE of the index / middle middle
  // phalanges (the side away from the shaft), closing the ring around the shaft with no gap
  const tgt = new THREE.Vector3(), pad = new THREE.Vector3(), nrm = new THREE.Vector3(), acr = new THREE.Vector3(), tdir = new THREE.Vector3();
  {
    // on the index middle phalanx at `along`, on its back (away from the shaft) turned `side` rad
    // toward the thumb side, one finger + one thumb radius out
    const ca = caps[0][1];
    tgt.lerpVectors(ca.a, ca.b, TS.along ?? 0.55);
    const u = new THREE.Vector3().subVectors(ca.b, ca.a).normalize();
    nrm.subVectors(tgt, C); nrm.addScaledVector(d, -nrm.dot(d)); nrm.addScaledVector(u, -nrm.dot(u)).normalize();
    const rad = new THREE.Vector3(-1, 0, 0);
    rad.addScaledVector(u, -rad.dot(u)); rad.addScaledVector(nrm, -rad.dot(nrm)).normalize();
    const a = TS.side ?? 0.6;
    nrm.multiplyScalar(Math.cos(a)).addScaledVector(rad, Math.sin(a));
    tgt.addScaledVector(nrm, (TS.lift ?? 1) * (FINGERS[0].r * 0.82 + THUMB.r[2] * 0.85));
    // preferred distal direction: across the finger toward the little-finger side
    acr.crossVectors(u, nrm).normalize();
    if (acr.x < 0) acr.negate();
  }
  const wrap = !!TS.wrap;
  const evalT = (t, detail) => {
    thumbChain(t, tJ);
    chainSamples(tJ, THUMB.lens, thumbRadius, tseg, tsm);
    let pen = 0, gD = Infinity, gP = Infinity, gI = Infinity, lag = 0;
    for (const o of tsm) {
      const r = o.r * KCOL;
      const gs = (lineDist(o.p, C, d) - rc - r) * 1000;
      if (gs < 0) pen += gs * gs;
      if (o.seg === 2 && gs < gD) gD = gs;
      if (o.seg === 1 && gs < gP) gP = gs;
      if (o.seg >= 1) {
        for (const c of allCaps) {
          const g = (segDist(o.p, c.a, c.b) - o.r * 0.9 - c.r) * 1000;
          if (g < 0) pen += g * g;
        }
        const gp = field.gap(o.p, r) * 1000; if (gp < 0) pen += gp * gp;
      }
      if (o.seg === 2) {
        for (const c of restCaps) { const g = (segDist(o.p, c.a, c.b) - o.r * 0.9 - c.r) * 1000; if (g < gI) gI = g; }
        const ta = axial(o.p); if (ta < tMin) lag += (tMin - ta) ** 2;
      }
    }
    pad.lerpVectors(tJ[2], tJ[3], 0.45);
    const dT = pad.distanceTo(tgt) * 1000;
    const across = 1 - tdir.subVectors(tJ[3], tJ[2]).normalize().dot(acr);
    if (detail) return { gD, gP, gI, pen, lag, dT, across };
    const wI = TS.onFinger ?? 1;
    let E;
    if (wrap) {
      E = 40 * pen + 0.5 * dT * dT + wI * Math.max(0, gI - touch) ** 2 + (TS.shaft ?? 0.3) * Math.max(0, Math.min(gP, gD) - touch) ** 2 + (TS.across ?? 0) * 1000 * across * across;
      for (let k = 0; k < 3; k++) E += 0.3 * (t[k] - pref[k]) ** 2;
      E += 8 * (t[3] - pref[3]) ** 2 + 8 * (t[4] - pref[4]) ** 2;
    } else {
      E = 40 * pen + wI * Math.max(0, gI - touch) ** 2 + Math.max(0, Math.min(gD, gP) - touch) ** 2 + 0.3 * lag;
      for (let k = 0; k < 3; k++) E += 2 * (t[k] - pref[k]) ** 2;
      E += 0.6 * (t[4] - 0.8 * t[3]) ** 2;
    }
    return E;
  };
  const tl = [pref[0] - win[0], pref[1] - win[1], pref[2] - win[2], 0, 0];
  const th = [pref[0] + win[0], pref[1] + win[1], pref[2] + win[2], 1.15, 1.3];
  const gd = wrap ? 5 : 3;
  const tx = gridSearch(evalT, [span(tl[0], th[0], win[0] / gd), span(tl[1], th[1], win[1] / gd), span(tl[2], th[2], win[2] / gd), span(0, 1.15, 0.2875), span(0, 1.3, 0.325)]);
  patternSearch(evalT, tx, tl, th);
  pose.t = tx;
  const gt = evalT(tx, true);
  fit.thumb = { angles: tx.map((v) => +v.toFixed(3)), distal: r2(gt.gD), proximal: r2(gt.gP), onFinger: r2(gt.gI), target: r2(gt.dT), across: r2(Math.acos(1 - gt.across) * 57.3), lag: +Math.sqrt(gt.lag).toFixed(1), pen: +Math.sqrt(gt.pen).toFixed(2) };
  return { pose, axis: d, point: C.clone(), rc, fit };
}

/** A right-hand grip result expressed for the left hand (x mirrored; the pose is shared). */
export function mirrorGrip(g) {
  return { pose: g.pose, axis: new THREE.Vector3(-g.axis.x, g.axis.y, g.axis.z), point: new THREE.Vector3(-g.point.x, g.point.y, g.point.z), rc: g.rc, fit: g.fit };
}

// ===================================================================== verification
const _sv = new THREE.Vector3();
/**
 * Skin the hand on the CPU in its current pose and measure it against a shaft given
 * in HAND-LOCAL space (point C, unit axis d, radius rc). Distances in mm:
 *  palmPen    deepest shaft penetration into the palm skin (compression; must stay small)
 *  palmGap    closest palm skin to the shaft surface (contact: ~0)
 *  backHand   true if a shaft section under the palm lies on the back-of-hand side of the palm mid-surface
 *  digits[]   per finger / thumb: gap (closest skin), pen (deepest penetration), tip (closest fingertip skin)
 */
export function measureGrip(hand, C, d, rc) {
  const M = handModel();
  const mesh = hand.mesh;
  mesh.updateMatrixWorld(true);
  const P = mesh.geometry.attributes.position;
  const skin = (i, out) => mesh.applyBoneTransform(i, out.fromBufferAttribute(P, i));
  const res = { palmPen: 0, palmGap: Infinity, backHand: false, digits: [] };
  const [pa, pb] = M.ranges.palm;
  const dors = [], palm = [];
  for (let i = pa; i < pb; i++) {
    skin(i, _sv);
    const g = lineDist(_sv, C, d) - rc;
    if (-g > res.palmPen) res.palmPen = -g;
    if (g < res.palmGap) res.palmGap = g;
    (M.tag[i] === 1 ? dors : palm).push(_sv.clone());
  }
  for (let t = -0.07; t <= 0.07; t += 0.004) {
    const S = C.clone().addScaledVector(d, t);
    let yd = -Infinity, yp = Infinity;
    for (const v of dors) if (Math.abs(v.x - S.x) < 0.0035 && Math.abs(v.z - S.z) < 0.0035) yd = Math.max(yd, v.y);
    for (const v of palm) if (Math.abs(v.x - S.x) < 0.0035 && Math.abs(v.z - S.z) < 0.0035) yp = Math.min(yp, v.y);
    if (Number.isFinite(yd) && Number.isFinite(yp) && S.y + rc * 0.25 > (yd + yp) / 2) { res.backHand = true; res.backAt = Math.round(t * 1000); }
  }
  res.palmPen = +(res.palmPen * 1000).toFixed(2); res.palmGap = +(res.palmGap * 1000).toFixed(2);
  const digit = (name, rg) => {
    let gap = Infinity, pen = 0, tip = Infinity;
    const tipFrom = rg[1] - rg.cols * TIP_ROWS;
    for (let i = rg[0]; i < rg[1]; i++) {
      skin(i, _sv);
      const g = lineDist(_sv, C, d) - rc;
      if (g < gap) gap = g;
      if (-g > pen) pen = -g;
      if (i >= tipFrom && g < tip) tip = g;
    }
    res.digits.push({ name, gap: +(gap * 1000).toFixed(2), pen: +(pen * 1000).toFixed(2), tip: +(tip * 1000).toFixed(2) });
  };
  for (let i = 0; i < 4; i++) digit(FINGERS[i].name, M.ranges['finger' + i]);
  digit('thumb', M.ranges.thumb);
  return res;
}

/** Average the normals of vertices that share a position (seams, poles; non-indexed meshes get face normals first). */
export function smoothNormals(g) {
  if (!g.attributes.normal || !g.index) g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  const map = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 1e5)},${Math.round(p.getY(i) * 1e5)},${Math.round(p.getZ(i) * 1e5)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    let a = map.get(k);
    if (!a) { a = [0, 0, 0, []]; map.set(k, a); }
    a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); a[3].push(i);
  }
  for (const a of map.values()) {
    if (a[3].length < 2) continue;
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    for (const i of a[3]) n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
}
