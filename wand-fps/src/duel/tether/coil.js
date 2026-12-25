// OWNER: duel/tether. Where a strand lies on the statue.
//
// A PATH is a helix round one chain of stone (trunk, arm or leg), worked out once at boot on the real
// rest-pose mesh: how far the stone reaches at every height and angle, then a string pulled tight over
// it (hollows are bridged, ridges are not cut). Every node is stored as bone, angle, height and
// clearance, so at run time the coil is carried by the bones and stays on the stone whatever he does;
// near a joint a node belongs to both bones and turns by the share of each about the joint itself.
//
// Angles: 0 = his front, + = toward his right. psi = degrees travelled round the axis from the place
// the strand would touch if he faced us squarely; it goes on below 0 so that a turning body winds the
// strand up or off, and the first touch is always where the free strand leaves the stone as a tangent.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const RAD = Math.PI / 180, TAU = Math.PI * 2;
const ROW = 0.015, COLS = 72, FILL = 0.045;          // m per row; angle bins; deepest hollow the string bridges

/**
 * Chains from top to bottom. links: [bone, height below which it takes over, half the blend] - the pivot
 * of a blend is the joint of the lower limb (the child bone: `pivot`).
 */
const CHAINS = {
  trunk: { fill: 0.03, from: 1.72, to: 0.92, mesh: ['chest', 'spine', 'hips'], axis: [[2.2, 0, 0], [0, 0, 0]], links: [['chest'], ['spine', 1.47, 0.05, 'chest'], ['hips', 1.27, 0.05, 'spine']] },
};
for (const s of ['l', 'r']) {
  CHAINS['arm_' + s] = {
    from: 1.62, to: 1.16, mesh: ['upperarm_', 'forearm_'].map((n) => n + s), round: 1.36, above: 1.44, joints: ['upperarm_', 'forearm_', 'hand_'].map((n) => n + s),
    links: [['upperarm_' + s], ['forearm_' + s, 1.38, 0.07, 'forearm_' + s]],          // stops above the wrist: that half of the forearm rolls with the hand
  };
  CHAINS['leg_' + s] = { fill: 0.035, from: 0.96, to: 0.2, mesh: ['thigh_' + s, 'shin_' + s], joints: ['thigh_', 'shin_', 'foot_'].map((n) => n + s), links: [['thigh_' + s], ['shin_' + s, 0.6, 0.06, 'shin_' + s]] };
}

/**
 * Height along the trunk. A turn is a tilted hoop: it falls across his front from under one armpit to the
 * other hip and climbs again behind his back, where nobody sees it. The two strands tilt opposite ways, so
 * they cross in an X on every pass (psi 270, 630, 990: breast, belly, hips) and the stone between shows.
 */
const TRUNK = { y: 1.5, pitch: 0.19, tilt: 0.125, turns: 3 };
function trunkHeight(psi) {
  const at = (p) => TRUNK.y - TRUNK.pitch * (p - 270) / 360 - TRUNK.tilt * Math.sin((p - 270) * RAD);
  return psi < 0 ? at(0) - (psi / 360) * 0.05 : at(Math.min(psi, TRUNK.turns * 360));
}
/**
 * Height along the arm. The branch leaves the belly in front, on its way down to that side, and goes behind the
 * arm just above the elbow: the bit between them is in plain sight. Then it climbs to the shoulder plate. A folded
 * elbow closes stone on stone in its crook (front, below 1.45), and by the time it comes round there (psi 260) it is above it.
 */
const armHeight = (psi) => (psi < 0 ? 1.43 + (psi / 360) * 0.02 : 1.43 + 0.17 * Math.min(1, psi / 620));
/** Down the leg: two turns, over the thigh and under the knee. */
const legHeight = (psi) => 0.915 - Math.max(0, psi) / 360 * 0.33 - Math.min(0, psi) / 360 * 0.03;
/** The three coils of one strand; sign: +1 = the blue one, which binds his right side. */
const coils = (sign) => {
  const s = sign > 0 ? 'r' : 'l';
  return {
    trunk: { chain: 'trunk', start: 90 * sign, way: sign, psi: [-300, TRUNK.turns * 360], step: 12, y: trunkHeight },
    arm: { chain: 'arm_' + s, start: -100 * sign, way: -sign, psi: [-140, 640], step: 15, y: armHeight },
    leg: { chain: 'leg_' + s, start: 90 * sign, way: sign, psi: [-200, 690], step: 15, y: legHeight },
  };
};

/** Outermost stone per height and angle round a chain, measured on the rest-pose triangles. */
function radiusMap(C, geometry, tpl) {
  const pos = geometry.attributes.position.array, skin = geometry.attributes.skinIndex.array, ix = geometry.index.array;
  const ids = new Set(C.mesh.map((n) => tpl.index.get(n))), rows = Math.ceil((C.from - C.to) / ROW) + 9, y0 = C.to - 4 * ROW;
  const R = new Float32Array(rows * COLS), a = V(), b = V(), c = V();
  // what swings away with the lower limb (the spike of the elbow) carries nothing above `above`
  const L = C.above ? new Float32Array(rows * COLS) : null, low = L ? tpl.index.get(C.mesh[1]) : -1;
  for (let t = 0; t < ix.length; t += 3) {
    if (!ids.has(skin[ix[t] * 4])) continue;
    a.fromArray(pos, ix[t] * 3); b.fromArray(pos, ix[t + 1] * 3); c.fromArray(pos, ix[t + 2] * 3);
    if (Math.max(a.y, b.y, c.y) < y0 || Math.min(a.y, b.y, c.y) > y0 + rows * ROW) continue;
    const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.012));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, v = j / n, w = 1 - u - v, y = a.y * w + b.y * u + c.y * v, r = Math.round((y - y0) / ROW);
      if (r < 0 || r >= rows) continue;
      const ax = C.at(y), x = a.x * w + b.x * u + c.x * v - ax[0], z = a.z * w + b.z * u + c.z * v - ax[1];
      const k = r * COLS + ((Math.round(Math.atan2(x, -z) / TAU * COLS) % COLS) + COLS) % COLS;
      const Q = L && y > C.above && skin[ix[t] * 4] === low ? L : R; Q[k] = Math.max(Q[k], Math.hypot(x, z));
    }
  }
  if (L) for (let k = 0; k < R.length; k++) R[k] = Math.max(R[k], Math.min(L[k], R[k] + 0.02));
  // the strand is as thick as its core: it rests on whatever stands proud within a centimetre or two of it
  const O = new Float32Array(R.length);
  for (let r = 0; r < rows; r++) for (let k = 0; k < COLS; k++) {
    let m = 0;
    for (let i = -1; i <= 1; i++) { const q = clamp(r + i, 0, rows - 1) * COLS; for (let j = -1; j <= 1; j++) m = Math.max(m, R[q + (k + j + COLS) % COLS]); }
    O[r * COLS + k] = m;
  }
  // below `round` the stone rolls freely under the coil (forearm): what counts is its widest reach at each height
  if (C.round) for (let r = 0; r < rows; r++) { const k = smooth(C.round + 0.05, C.round - 0.02, y0 + r * ROW); if (k > 0) { let m = 0; for (let c = 0; c < COLS; c++) m = Math.max(m, O[r * COLS + c]); for (let c = 0; c < COLS; c++) O[r * COLS + c] = lerp(O[r * COLS + c], m, k); } }
  return (y, phi) => {
    const v = clamp((y - y0) / ROW, 0, rows - 1.001), r = Math.floor(v), fv = v - r, h = (((phi / TAU) % 1) + 1) % 1 * COLS, k = Math.floor(h) % COLS, fh = h - Math.floor(h), k1 = (k + 1) % COLS;
    return lerp(lerp(O[r * COLS + k], O[r * COLS + k1], fh), lerp(O[(r + 1) * COLS + k], O[(r + 1) * COLS + k1], fh), fv);
  };
}

/** All paths of both strands. model: duel/foe/model.js buildFoeModel(). */
export function buildPaths(model) {
  const { tpl } = model, geometry = model.meshes[0].geometry, maps = {};
  for (const n in CHAINS) {
    const C = CHAINS[n];
    const ax = C.axis || C.joints.map((j) => { const p = tpl.rest(j); return [p.y, p.x, p.z]; });
    C.at = (y) => { let i = 0; while (i < ax.length - 2 && y < ax[i + 1][0]) i++; const [ya, xa, za] = ax[i], [yb, xb, zb] = ax[i + 1], t = (y - ya) / (yb - ya); return [lerp(xa, xb, t), lerp(za, zb, t)]; };
    maps[n] = radiusMap(C, geometry, tpl);
  }
  const out = [];
  for (const sign of [1, -1]) {
    const set = {}, D = coils(sign);
    for (const name in D) set[name] = new Path(name, D[name], CHAINS[D[name].chain], maps[D[name].chain], tpl);
    out.push(set);
  }
  return out;
}

/**
 * Bone frames of the living body, read once per tick / frame.
 *
 * The limbs are posed by two-bone IK, whose roll about the limb is free: with the elbow folded deep the
 * forearm turns over by up to 180 degrees between two ticks, and a coil fixed to it would jump round
 * the arm. So the lower limb only bends here (hinge, no roll of its own), and when the upper one rolls
 * faster than a limb can, the coil keeps its place and follows within a fifth of a second.
 */
export class Frames {
  constructor(tpl) {
    this.f = new Map(BONES.map((n) => [n, { o: V(), q: new THREE.Quaternion() }])); this._s = V();
    this.limbs = [];
    for (const s of ['l', 'r']) for (const [up, low, end, root] of [['upperarm_', 'forearm_', 'hand_', 'chest'], ['thigh_', 'shin_', 'foot_', 'hips']]) {
      const d = (a, b) => V().subVectors(tpl.rest(b + s), tpl.rest(a + s)).normalize();
      this.limbs.push({ up: this.f.get(up + s), low: this.f.get(low + s), root: this.f.get(root), du: d(up, low), dl: d(low, end), last: new THREE.Quaternion(), lag: 0, fresh: true });
    }
    this._q = new THREE.Quaternion(); this._r = new THREE.Quaternion(); this._a = V(); this._b = V();
  }
  reset() { for (const l of this.limbs) { l.fresh = true; l.lag = 0; } }
  /** The coil catches up with a limb that rolled away under it. */
  settle(dt) { for (const l of this.limbs) l.lag -= clamp(l.lag, -dt * FOLLOW, dt * FOLLOW); }
  read(rig) {
    for (const [n, f] of this.f) rig.b(n).matrixWorld.decompose(f.o, f.q, this._s);
    const q = this._q, r = this._r, a = this._a, b = this._b;
    for (const l of this.limbs) {
      q.copy(l.root.q).invert().multiply(l.up.q);
      if (l.fresh) { l.last.copy(q); l.fresh = false; }
      r.copy(l.last).invert().multiply(q); l.last.copy(q);
      let roll = 2 * Math.atan2(r.x * l.du.x + r.y * l.du.y + r.z * l.du.z, r.w); if (roll > Math.PI) roll -= TAU; else if (roll < -Math.PI) roll += TAU;
      l.lag += roll - clamp(roll, -ROLL, ROLL);
      if (l.lag > Math.PI) l.lag -= TAU; else if (l.lag < -Math.PI) l.lag += TAU;
      b.copy(l.dl).applyQuaternion(l.low.q);                                   // where the lower limb really points
      if (l.lag) l.up.q.multiply(r.setFromAxisAngle(l.du, -l.lag));
      a.copy(l.dl).applyQuaternion(l.up.q);
      l.low.q.copy(r.setFromUnitVectors(a, b)).multiply(l.up.q);
    }
  }
  get(n) { return this.f.get(n); }
}
export const BONES = [...new Set(Object.values(CHAINS).flatMap((c) => c.links.map((l) => l[0])))];
const ROLL = 9 * RAD, FOLLOW = 9;                    // rad per tick a limb may roll before the coil lets it slip; rad/s it follows

const _h = V(), _v = V(), _q = new THREE.Quaternion();

export class Path {
  constructor(name, D, C, radius, tpl) {
    this.name = name; this.way = D.way; this.start = D.start; this.step = D.step; this.psi0 = D.psi[0]; this.psi1 = D.psi[1];
    const n = this.n = Math.round((D.psi[1] - D.psi[0]) / D.step) + 1, raw = [], r = [];
    this.y = new Float64Array(n); this.phi = new Float64Array(n); this.rest = []; this.normal = [];
    for (let i = 0; i < n; i++) {
      const psi = D.psi[0] + i * D.step; this.y[i] = D.y(psi); this.phi[i] = (D.start + D.way * psi) * RAD;
      raw.push(radius(this.y[i], this.phi[i])); r.push(raw[i]);
    }
    // pull the string tight: a node inside the chord of its neighbours comes out to the chord
    for (let pass = 0; pass < 600; pass++) for (let i = 1; i < n - 1; i++) {
      const chord = 2 * r[i - 1] * r[i + 1] * Math.cos(D.step * RAD) / (r[i - 1] + r[i + 1]);      // where the ray at angle i crosses the chord
      r[i] = Math.max(raw[i], Math.min(raw[i] + (C.fill || FILL), Math.max(r[i], chord)));
    }
    for (let pass = 0; pass < 3; pass++) for (let i = 1; i < n - 1; i++) r[i] = Math.max(raw[i], (r[i - 1] + 2 * r[i] + r[i + 1]) / 4);
    this.r = r; this.raw = raw;
    const links = C.links, rest = links.map((l) => tpl.rest(l[0]).clone()), piv = links.map((l) => (l[3] ? tpl.rest(l[3]).clone() : null));
    this.links = links; this.linkRest = rest; this.pivot = piv;
    this.link = new Uint8Array(n); this.w = new Float32Array(n);           // node belongs to link[i], with share w to the next one down
    for (let i = 0; i < n; i++) {
      const y = this.y[i], [ax, az] = C.at(y), s = Math.sin(this.phi[i]), c = Math.cos(this.phi[i]);
      this.normal.push(V(s, 0, -c)); this.rest.push(V(ax + s * r[i], y, az - c * r[i]));
      let k = 0; while (k < links.length - 1 && y < links[k + 1][1] - links[k + 1][2]) k++;
      this.link[i] = k;
      const nx = links[k + 1]; this.w[i] = nx ? 1 - smooth(nx[1] - nx[2], nx[1] + nx[2], y) : 0;
    }
    // the ellipse the first turn runs on, for the tangent
    const y = D.y(0), [cx, cz] = C.at(y); this.cx = cx; this.cz = cz; this.cy = y;
    const at = (deg) => { let m = 0; for (let i = 0; i < n; i++) if (Math.abs(this.y[i] - y) < 0.12 && Math.abs(((this.phi[i] / RAD - deg) % 180 + 270) % 180 - 90) <= D.step) m = Math.max(m, r[i]); return m || r[0]; };
    this.rx = at(90); this.rz = at(0);
    this.length = 0; for (let i = Math.round(-D.psi[0] / D.step) + 1; i < n; i++) this.length += this.rest[i].distanceTo(this.rest[i - 1]);
  }
  /** World point (and outward normal) of node i with `lift` metres of air under it. */
  node(F, i, lift, out, nout) {
    const k = this.link[i], w = this.w[i], A = F.get(this.links[k][0]);
    _v.copy(this.rest[i]).addScaledVector(this.normal[i], lift);
    if (w <= 0) { out.copy(_v.sub(this.linkRest[k]).applyQuaternion(A.q)).add(A.o); if (nout) nout.copy(this.normal[i]).applyQuaternion(A.q); return out; }
    const B = F.get(this.links[k + 1][0]), J = F.get(this.links[k + 1][3]);
    _q.copy(A.q).slerp(B.q, w);
    out.copy(_v.sub(this.pivot[k + 1]).applyQuaternion(_q)).add(J.o);
    if (nout) nout.copy(this.normal[i]).applyQuaternion(_q);
    return out;
  }
  /** Point at any psi (between nodes). */
  at(F, psi, lift, out) {
    const x = clamp((psi - this.psi0) / this.step, 0, this.n - 1.0001), i = Math.floor(x);
    this.node(F, i, lift, out); this.node(F, i + 1, lift, _h);
    return out.lerp(_h, x - i);
  }
  /** psi at which a line from the world point H leaves this coil as a tangent, on the turn nearest to `near`. */
  touch(F, H, near) {
    const A = F.get(this.links[0][0]);
    _h.copy(H).sub(A.o).applyQuaternion(_q.copy(A.q).invert()).add(this.linkRest[0]);
    const X = (_h.x - this.cx) / this.rx, Z = -(_h.z - this.cz) / this.rz, d = Math.hypot(X, Z);
    if (d < 0.05) return near;
    const phi = Math.atan2(X, Z) + this.way * Math.acos(Math.min(1, 1 / d));
    let psi = this.way * (phi / RAD - this.start);
    psi += Math.round((near - psi) / 360) * 360;
    return clamp(psi, this.psi0 + this.step, this.psi1 - this.step);
  }
}


/**
 * What stands in the way of a strand in the air: each part as a turned solid (the same radius maps, in the frame of its own bone).
 */
const SOLIDS = { chest: ['chest'], spine: ['spine'], hips: ['hips'], head: ['head'] };
for (const s of ['l', 'r']) { SOLIDS['pauld_' + s] = ['pauld_' + s]; SOLIDS['upperarm_' + s] = ['upperarm_' + s]; SOLIDS['forearm_' + s] = ['forearm_' + s, 'twist_' + s]; SOLIDS['thigh_' + s] = ['thigh_' + s]; SOLIDS['shin_' + s] = ['shin_' + s]; }
export class Solids {
  constructor(model) {
    const { tpl } = model, g = model.meshes[0].geometry, P = g.attributes.position.array, S = g.attributes.skinIndex.array, I = g.index.array;
    this.list = Object.keys(SOLIDS).map((bone) => {
      const ids = new Set(SOLIDS[bone].map((n) => tpl.index.get(n))), box = new THREE.Box3(), q = V();
      for (let t = 0; t < I.length; t++) if (ids.has(S[I[t] * 4])) box.expandByPoint(q.fromArray(P, I[t] * 3));
      const c = box.getCenter(V()), C = { from: box.max.y, to: box.min.y, mesh: SOLIDS[bone], at: () => [c.x, c.z] }, h = box.getSize(V()).multiplyScalar(0.5);
      return { bone, rest: tpl.rest(bone).clone(), y0: box.min.y, y1: box.max.y, x: c.x, z: c.z, radius: radiusMap(C, g, tpl), mid: c, reach: h.length() + 0.03, inv: new THREE.Matrix4(), m: null, at: V() };
    });
    this._l = V(); this._n = V();
  }
  read(rig) { for (const s of this.list) { s.m = rig.b(s.bone).matrixWorld; s.inv.copy(s.m).invert(); s.at.copy(s.mid).sub(s.rest).applyMatrix4(s.m); } }
  /** Move p out of every part (with `lift` of air), by the shortest way. Returns the deepest it was in (m), 0 = free. */
  push(p, lift, skip = null) {
    let deep = 0; const l = this._l, n = this._n;
    for (const s of this.list) {
      if (skip && skip(s.bone) || p.distanceToSquared(s.at) > (s.reach + lift) ** 2) continue;
      const d = this.depth(s, p, l, n) + lift; if (d <= 0) continue;
      deep = Math.max(deep, d); p.addScaledVector(n.transformDirection(s.m), d);
    }
    return deep;
  }
  /** Metres p lies inside part s (negative: outside), n: the way out in the frame of the bone. */
  depth(s, p, l, n) {
    l.copy(p).applyMatrix4(s.inv).add(s.rest);
    const x = l.x - s.x, z = l.z - s.z, r = Math.hypot(x, z), side = s.radius(clamp(l.y, s.y0, s.y1), Math.atan2(x, -z)) - r, top = s.y1 - l.y, low = l.y - s.y0;
    if (side <= top && side <= low) { n.set(x / Math.max(r, 1e-5), 0, z / Math.max(r, 1e-5)); return side; }
    n.set(0, top < low ? 1 : -1, 0); return Math.min(top, low);
  }
}
