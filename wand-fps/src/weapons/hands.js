// OWNER: weapons. Procedural first-person arms: a skinned leather-gloved hand
// (wrist + 4 fingers x 3 phalanges + 3-bone thumb, one draw call) and a robe
// sleeve (Lantern Oath navy wool, silver-piped hem, embroidered trim, satin
// lining, hanging bell sag and folds). Left hands are true mirrored geometry
// (not negative scale), so the same pose values work on both sides.
//
// Hand local frame (right hand): wrist joint at the origin, fingers toward -Z,
// back of the hand +Y, thumb side -X. Left hand: thumb side +X.
import * as THREE from 'three';
import { SLEEVE_BANDS } from './textures.js';
import { rngFor } from '../engine/rng.js';

const GLOVE_TILE = 0.055;     // metres per glove texture tile

// base: MCP joint (right hand), lens: phalanx lengths, r: radius
const FINGERS = [
  { name: 'index', base: [-0.0275, 0.003, -0.087], lens: [0.041, 0.024, 0.02], r: 0.0092, spread: 0.07 },
  { name: 'middle', base: [-0.008, 0.0045, -0.092], lens: [0.045, 0.027, 0.022], r: 0.0096, spread: 0.0 },
  { name: 'ring', base: [0.0115, 0.0035, -0.089], lens: [0.042, 0.026, 0.021], r: 0.009, spread: -0.06 },
  { name: 'pinky', base: [0.0295, 0.0005, -0.081], lens: [0.033, 0.02, 0.018], r: 0.0078, spread: -0.14 },
];
const THUMB = { base: [-0.024, -0.009, -0.022], dir: [-0.6, -0.28, -0.75], nail: [-0.75, 0.62, 0.1], lens: [0.042, 0.032, 0.027], r: [0.0128, 0.0112, 0.0102] };

/** Pose = { f: [[mcp, pip, dip, spread] x4], t: [flex0, yaw, roll, flex1, flex2] }. */
export const POSES = {
  relaxed: { f: [[0.22, 0.32, 0.2, 0], [0.26, 0.36, 0.22, 0], [0.3, 0.4, 0.24, 0], [0.34, 0.44, 0.26, 0]], t: [0.1, 0.0, 0.0, 0.15, 0.1] },
  flat: { f: [[0.02, 0.04, 0.02, 0.05], [0.02, 0.04, 0.02, 0], [0.02, 0.04, 0.02, -0.02], [0.03, 0.05, 0.03, -0.06]], t: [-0.1, 0.25, 0, 0.0, 0.0] },
  // wand: index laid along the shaft, others wrapped, thumb pressed on the side
  gripWand: { f: [[0.3, 0.22, 0.12, 0.02], [1.2, 1.42, 0.75, 0.04], [1.32, 1.46, 0.8, 0.0], [1.42, 1.46, 0.8, -0.06]], t: [0.45, 0.28, 0.3, 0.3, 0.25] },
  // staff rear grip: full wrap round a 3 cm shaft
  gripStaff: { f: [[1.12, 1.38, 0.75, 0.05], [1.2, 1.4, 0.78, 0.0], [1.26, 1.42, 0.8, -0.03], [1.32, 1.42, 0.8, -0.08]], t: [0.72, 0.38, 0.3, 0.38, 0.3] },
  // left hand cradling the staff from below
  cradle: { f: [[0.82, 0.95, 0.55, 0.08], [0.88, 1.0, 0.6, 0.0], [0.94, 1.04, 0.62, -0.05], [1.0, 1.06, 0.64, -0.12]], t: [0.25, 0.25, 0.1, 0.25, 0.25] },
  // open casting hand (off-hand for the wand)
  cast: { f: [[0.18, 0.3, 0.16, 0.1], [0.22, 0.34, 0.18, 0.02], [0.3, 0.42, 0.22, -0.06], [0.42, 0.52, 0.28, -0.16]], t: [-0.05, 0.35, 0.1, 0.12, 0.08] },
  // focus hand: claw under the orb
  claw: { f: [[0.62, 0.78, 0.42, 0.12], [0.6, 0.78, 0.44, 0.02], [0.66, 0.82, 0.46, -0.06], [0.74, 0.86, 0.48, -0.16]], t: [0.2, 0.32, 0.15, 0.32, 0.2] },
  // left hand cupping the right wrist (focus support)
  cup: { f: [[0.62, 0.72, 0.45, 0.05], [0.66, 0.76, 0.48, 0.0], [0.72, 0.8, 0.5, -0.04], [0.8, 0.84, 0.52, -0.1]], t: [0.35, 0.15, 0.0, 0.3, 0.25] },
  // wand off-hand: loose cupped hand holding a mote of light
  ember: { f: [[0.62, 0.85, 0.5, 0.05], [0.78, 0.95, 0.55, 0.0], [0.9, 1.0, 0.58, -0.04], [1.0, 1.05, 0.6, -0.1]], t: [0.25, 0.3, 0.15, 0.3, 0.22] },
  fist: { f: [[1.45, 1.6, 0.9, 0], [1.5, 1.62, 0.92, 0], [1.52, 1.62, 0.92, 0], [1.55, 1.6, 0.9, 0]], t: [0.75, 0.45, 0.3, 0.55, 0.5] },
  // throwing release: fingers flung open
  release: { f: [[0.0, 0.05, 0.02, 0.16], [0.0, 0.05, 0.02, 0.04], [0.02, 0.06, 0.03, -0.08], [0.04, 0.08, 0.04, -0.22]], t: [-0.2, 0.5, 0.1, 0.0, 0.0] },
  // ledge plant: fingers flat and spread
  plant: { f: [[0.12, 0.1, 0.05, 0.12], [0.1, 0.08, 0.05, 0.02], [0.12, 0.1, 0.06, -0.06], [0.16, 0.12, 0.08, -0.16]], t: [-0.15, 0.45, 0.0, 0.05, 0.05] },
};

export function lerpPose(a, b, t, out) {
  out = out || { f: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], t: [0, 0, 0, 0, 0] };
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) out.f[i][k] = a.f[i][k] + (b.f[i][k] - a.f[i][k]) * t;
  for (let k = 0; k < 5; k++) out.t[k] = a.t[k] + (b.t[k] - a.t[k]) * t;
  return out;
}
export function copyPose(a, out) { return lerpPose(a, a, 0, out); }

const _e = new THREE.Euler(), _q = new THREE.Quaternion();

/**
 * Build a skinned gloved hand. Returns { mesh, root, setPose(pose), tips[], palmCenter }.
 * mesh is positioned at the wrist; its transform is the hand frame.
 */
export function buildHand(side, material) {
  const s = side === 'left' ? -1 : 1;
  const bones = [];
  const pieces = [];     // { geo (in bone-local space), bone }
  const root = new THREE.Bone(); root.name = side + ':wrist'; bones.push(root);
  // glove cuff rides its own bone so the wrist can bend toward the forearm
  const cuffBone = new THREE.Bone(); cuffBone.name = side + ':cuff'; root.add(cuffBone); bones.push(cuffBone);

  // ---------------------------------------------------------------- palm
  {
    // superellipsoid palm (poles along Z so they hide under knuckles / cuff)
    const g = new THREE.SphereGeometry(1, 28, 22);
    g.rotateX(Math.PI / 2);
    const p = g.attributes.position, uvA = g.attributes.uv;
    const se = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
    for (let i = 0; i < p.count; i++) {
      const nx = p.getX(i), ny = p.getY(i), nz = p.getZ(i);
      let x = 0.041 * se(nx, 0.42), y = 0.0145 * se(ny, 0.62), z = 0.049 * se(nz, 0.4);
      uvA.setXY(i, x / 0.09 + 0.5, z / 0.09 + 0.5 + (y < 0 ? 0.5 : 0));
      const w = (z + 0.049) / 0.098;              // 0 = knuckle end, 1 = wrist end
      x *= 1 - 0.24 * w * w;                       // taper toward the wrist
      if (y > 0) y *= 1 + 0.45 * Math.max(0, 1 - Math.pow(Math.abs(x) / 0.045, 2)) * (1 - 0.5 * w);   // domed back
      if (y < 0) y *= 1 - 0.25 * Math.max(0, -x / 0.041 - 0.2) * w;                // thinner heel on thumb side
      p.setXYZ(i, x, y, z - 0.047);
    }
    smoothNormals(g);
    scaleUV(g, 0.09 / GLOVE_TILE);
    pieces.push({ geo: g, bone: root });
    // thenar (thumb ball) and hypothenar pads (palm side)
    const thenar = new THREE.SphereGeometry(1, 14, 10);
    thenar.scale(0.017, 0.012, 0.03); thenar.rotateY(-0.35); thenar.translate(-0.02, -0.007, -0.034);
    scaleUV(thenar, 0.06 / GLOVE_TILE);
    pieces.push({ geo: thenar, bone: root });
    const hyp = new THREE.SphereGeometry(1, 12, 8);
    hyp.scale(0.013, 0.01, 0.032); hyp.translate(0.027, -0.006, -0.046);
    scaleUV(hyp, 0.05 / GLOVE_TILE);
    pieces.push({ geo: hyp, bone: root });
    // knuckle ridge on the back
    for (const f of FINGERS) {
      const k = new THREE.SphereGeometry(1, 10, 8);
      k.scale(f.r * 1.05, f.r * 0.7, f.r * 1.1);
      k.translate(f.base[0], f.base[1] + 0.009, f.base[2] + 0.006);
      scaleUV(k, 0.03 / GLOVE_TILE);
      pieces.push({ geo: k, bone: root });
    }
  }
  // ---------------------------------------------------------------- glove cuff
  {
    const rings = [];
    const N = 7;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const z = 0.074 - u * 0.082;
      const r = 0.0405 + 0.0045 * (1 - u) - 0.004 * Math.max(0, u - 0.75) * 4;
      rings.push({ z, r });
    }
    const g = tube(rings, 20, 1.18, 0.8, GLOVE_TILE);
    // strap band
    const band = tube([{ z: 0.03, r: 0.0418 }, { z: 0.026, r: 0.0436 }, { z: 0.014, r: 0.0436 }, { z: 0.01, r: 0.0418 }], 20, 1.18, 0.8, GLOVE_TILE);
    pieces.push({ geo: g, bone: cuffBone }, { geo: band, bone: cuffBone });
  }

  // ---------------------------------------------------------------- fingers
  const fingers = [];
  for (const f of FINGERS) {
    const b0 = new THREE.Bone(), b1 = new THREE.Bone(), b2 = new THREE.Bone();
    b0.name = `${side}:${f.name}0`; b1.name = `${side}:${f.name}1`; b2.name = `${side}:${f.name}2`;
    b0.position.set(f.base[0] * s, f.base[1], f.base[2]);
    b1.position.set(0, 0, -f.lens[0]);
    b2.position.set(0, 0, -f.lens[1]);
    root.add(b0); b0.add(b1); b1.add(b2);
    bones.push(b0, b1, b2);
    const radii = [f.r, f.r * 0.92, f.r * 0.82];
    [b0, b1, b2].forEach((b, k) => {
      const L = f.lens[k], r = radii[k];
      const g = new THREE.CapsuleGeometry(r, L, 5, 12, 2);
      g.rotateX(-Math.PI / 2);
      g.scale(1, 0.86, 1);
      g.translate(0, 0, -L / 2 + (k === 0 ? 0.004 : 0));
      scaleUV(g, (L + 2 * r) / GLOVE_TILE);
      pieces.push({ geo: g, bone: b });
    });
    const tip = new THREE.Object3D(); tip.position.set(0, 0, -f.lens[2]); b2.add(tip);
    fingers.push({ b: [b0, b1, b2], spread: f.spread, tip });
  }
  // ---------------------------------------------------------------- thumb
  const t0 = new THREE.Bone(), t1 = new THREE.Bone(), t2 = new THREE.Bone();
  t0.name = side + ':thumb0'; t1.name = side + ':thumb1'; t2.name = side + ':thumb2';
  t0.position.set(THUMB.base[0] * s, THUMB.base[1], THUMB.base[2]);
  const dir = new THREE.Vector3(THUMB.dir[0] * s, THUMB.dir[1], THUMB.dir[2]).normalize();
  const zt = dir.clone().negate();
  const nail = new THREE.Vector3(THUMB.nail[0] * s, THUMB.nail[1], THUMB.nail[2]);
  const yt = nail.addScaledVector(zt, -nail.dot(zt)).normalize();
  const xt = new THREE.Vector3().crossVectors(yt, zt);
  const thumbRest = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xt, yt, zt));
  t0.quaternion.copy(thumbRest);
  t1.position.set(0, 0, -THUMB.lens[0]);
  t2.position.set(0, 0, -THUMB.lens[1]);
  root.add(t0); t0.add(t1); t1.add(t2);
  bones.push(t0, t1, t2);
  [t0, t1, t2].forEach((b, k) => {
    const L = THUMB.lens[k], r = THUMB.r[k];
    const g = new THREE.CapsuleGeometry(r, L, 5, 12, 2);
    g.rotateX(-Math.PI / 2);
    g.scale(1, 0.88, 1);
    g.translate(0, 0, -L / 2 + (k === 0 ? 0.006 : 0));
    scaleUV(g, (L + 2 * r) / GLOVE_TILE);
    pieces.push({ geo: g, bone: b });
  });
  const thumbTip = new THREE.Object3D(); thumbTip.position.set(0, 0, -THUMB.lens[2]); t2.add(thumbTip);

  // ---------------------------------------------------------------- skin
  root.updateMatrixWorld(true);
  const geos = [];
  for (const pc of pieces) {
    let g = pc.geo;
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    // mirror the local geometry for the left hand (bones are mirrored by position only)
    if (s < 0) mirrorGeo(g);
    g.applyMatrix4(pc.bone.matrixWorld);
    const bi = bones.indexOf(pc.bone);
    const n = g.attributes.position.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    geos.push(g);
  }
  const geo = mergeAll(geos);
  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.name = 'vm:hand:' + side;
  mesh.frustumCulled = false;
  mesh.add(root);
  mesh.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  mesh.bind(skeleton);

  const pose = copyPose(POSES.relaxed);
  function setPose(p) {
    copyPose(p, pose);
    for (let i = 0; i < 4; i++) {
      const F = fingers[i], c = p.f[i];
      _e.set(-c[0], (F.spread + c[3]) * s, 0, 'YXZ');
      F.b[0].quaternion.setFromEuler(_e);
      F.b[1].quaternion.setFromAxisAngle(X_AXIS, -c[1]);
      F.b[2].quaternion.setFromAxisAngle(X_AXIS, -c[2]);
    }
    const T = p.t;
    _e.set(-T[0], T[1] * s, T[2] * s, 'YXZ');
    t0.quaternion.copy(thumbRest).multiply(_q.setFromEuler(_e));
    t1.quaternion.setFromAxisAngle(X_AXIS, -T[3]);
    t2.quaternion.setFromAxisAngle(X_AXIS, -T[4]);
  }
  setPose(POSES.relaxed);
  return { mesh, root, cuff: cuffBone, bones, setPose, pose, side, sign: s, tips: fingers.map((f) => f.tip).concat([thumbTip]) };
}
const X_AXIS = new THREE.Vector3(1, 0, 0);

function scaleUV(g, k) {
  const uv = g.attributes.uv;
  if (!uv) return g;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k);
  return g;
}
function mirrorGeo(g) {
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); if (n) n.setX(i, -n.getX(i)); }
  // flip winding (non-indexed triangles)
  const swap = (attr) => {
    if (!attr) return;
    const a = attr.array, sz = attr.itemSize;
    for (let t = 0; t < attr.count; t += 3) for (let k = 0; k < sz; k++) { const i1 = (t + 1) * sz + k, i2 = (t + 2) * sz + k; const v = a[i1]; a[i1] = a[i2]; a[i2] = v; }
  };
  for (const k of Object.keys(g.attributes)) swap(g.attributes[k]);
}
function mergeAll(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  const names = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'];
  for (const k of names) {
    const first = list[0].attributes[k];
    const Arr = first.array.constructor;
    const arr = new Arr(n * first.itemSize);
    let o = 0;
    for (const g of list) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(arr, first.itemSize));
  }
  return out;
}

/** Elliptical tube (non-indexed) along -Z: rings [{z, r}] from +Z to -Z. */
function tube(rings, radial, sx, sy, tile) {
  const pos = [], uv = [];
  let arc = 0;
  const circ = 2 * Math.PI * rings[0].r;
  const P = rings.map((q, i) => {
    if (i > 0) arc += Math.hypot(q.z - rings[i - 1].z, q.r - rings[i - 1].r);
    return { ...q, arc };
  });
  const vtx = (q, j) => {
    const th = (j / radial) * Math.PI * 2;
    return [Math.cos(th) * q.r * sx, Math.sin(th) * q.r * sy, q.z, q.arc / tile, (j / radial) * circ / tile];
  };
  for (let i = 0; i < P.length - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = vtx(P[i], j), b = vtx(P[i], j + 1), c = vtx(P[i + 1], j), d = vtx(P[i + 1], j + 1);
      for (const v of [a, c, b, b, c, d]) { pos.push(v[0], v[1], v[2]); uv.push(v[3], v[4]); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  smoothNormals(g);
  return g;
}

// ===================================================================== sleeve
/**
 * Robe sleeve in its own frame: hem opening at z = 0, +Z toward the elbow,
 * +Y = up (gravity sag hangs toward -Y). Mirrored for the left arm.
 */
export function buildSleeve(side, material) {
  const s = side === 'left' ? -1 : 1;
  const rng = rngFor('weapons:sleeve:' + side);
  const radial = 40;
  const L = 0.44;
  const R = (z) => {
    const t = Math.min(1, Math.max(0, z / L));
    return 0.06 + 0.016 * Math.pow(1 - Math.min(1, t / 0.35), 2) + 0.008 * t * t;
  };
  // profile: outer (elbow -> hem), hem roll, inner lining (hem -> 0.075 inside)
  const prof = [];
  const NO = 18;
  for (let i = 0; i <= NO; i++) { const z = L * (1 - i / NO); prof.push({ z, off: 0, outer: true }); }
  for (let i = 1; i <= 5; i++) { const a = (i / 5) * Math.PI; prof.push({ z: -0.0034 * Math.sin(a), off: -0.0034 * (1 - Math.cos(a)), outer: false }); }
  for (let i = 1; i <= 4; i++) prof.push({ z: 0.075 * (i / 4), off: -0.0068, outer: false });
  let arc = 0;
  for (let i = 0; i < prof.length; i++) { if (i > 0) arc += Math.hypot(prof[i].z - prof[i - 1].z, prof[i].off - prof[i - 1].off); prof[i].arc = arc; }
  const total = arc;
  // fold field: a few seeded angular folds whose amplitude grows toward the hem
  const folds = Array.from({ length: 6 }, () => ({ k: rng.int(3, 9), ph: rng.float(0, Math.PI * 2), a: rng.float(0.0012, 0.0032), zk: rng.float(6, 18) }));
  const pos = [], uv = [];
  const vert = (pi, j) => {
    const q = prof[pi];
    const th = (j / radial) * Math.PI * 2;
    const zc = Math.max(0, q.z);
    let r = R(zc) + q.off;
    const hemW = 1 - Math.min(1, zc / 0.22);
    let fold = 0;
    for (const f of folds) fold += f.a * Math.sin(f.k * th + f.ph + zc * f.zk);
    fold *= 0.35 + 0.65 * hemW;
    // elbow compression rings
    fold += 0.0016 * Math.sin(zc * 70 + th * 2) * Math.max(0, (zc - 0.25) / 0.2);
    r += fold;
    const below = Math.max(0, -Math.sin(th));
    let x = Math.cos(th) * r * 1.02, y = Math.sin(th) * r * 0.9;
    // bell: the lower half hangs and the hem dips forward at the bottom
    y -= 0.03 * hemW * hemW * Math.pow(below, 1.4);
    let z = q.z - 0.016 * Math.pow(below, 1.6) * (1 - Math.min(1, zc / 0.05));
    if (!q.outer) z = q.z - 0.016 * Math.pow(below, 1.6) * (1 - Math.min(1, zc / 0.05));
    x *= s;
    const v = (total - q.arc) / SLEEVE_BANDS.length;
    const u = (j / radial) * 2;
    return [x, y, z, u, v];
  };
  for (let i = 0; i < prof.length - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = vert(i, j), b = vert(i, j + 1), c = vert(i + 1, j), d = vert(i + 1, j + 1);
      const tri = s > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c];
      for (const v of tri) { pos.push(v[0], v[1], v[2]); uv.push(v[3], v[4]); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // smooth normals: index by rounded position
  smoothNormals(g);
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'vm:sleeve:' + side;
  mesh.frustumCulled = false;
  return mesh;
}

export function smoothNormals(g) {
  g.computeVertexNormals();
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
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    for (const i of a[3]) n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
}
