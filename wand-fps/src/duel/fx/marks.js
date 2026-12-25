// OWNER: duel/fx. Cuts, punctures, scratches: glowing marks projected onto the stone through the
// depth copy (see duel:mark in shaders.js). A mark on the foe is stored in the space of the bone it
// hit and travels with it. Heat cools over HEAT s of action time; the dark scar stays a while.
import * as THREE from 'three';
import { MARK, MARK_VERT, MARK_FRAG } from './shaders.js';

const V = () => new THREE.Vector3();
export const CAP = 40;
const HEAT = 0.6;
const LIFE = [7, 9, 14, 20];                 // s, by kind

export function createMarks(core) {
  const g = new THREE.InstancedBufferGeometry();
  const box = new THREE.BoxGeometry(2, 2, 2);
  g.setAttribute('position', box.getAttribute('position')); g.setIndex(box.index);
  const attr = {};
  for (const [k, n] of [['aC', 4], ['aX', 4], ['aY', 4], ['aN', 4], ['aTint', 3]]) {
    attr[k] = new THREE.InstancedBufferAttribute(new Float32Array(CAP * n), n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(k, attr[k]);
  }
  g.instanceCount = 0;
  const mat = new THREE.RawShaderMaterial({
    name: 'duel:mark', glslVersion: THREE.GLSL3, vertexShader: MARK_VERT, fragmentShader: MARK_FRAG,
    uniforms: { uSoft: core.U.uSoft, uDepth: core.U.uDepth, uDepthInfo: core.U.uDepthInfo },
    ...core.premul, side: THREE.BackSide, depthTest: false,   // back faces, no depth test: also right from inside the box
  });
  mat.toneMapped = false;
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'duel:marks'; mesh.frustumCulled = false; mesh.renderOrder = 1.5;
  mesh.onBeforeRender = (r, s, c) => core.setOut(r, c);

  const list = [];
  const _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), c = V(), x = V(), y = V(), n = V(), _t = V();

  /** The bone under a world point: the actor's hitbox (of that part) whose centre is nearest. */
  function boneAt(actor, part, p) {
    let best = null, bd = Infinity;
    for (const h of (actor && actor.hitboxes) || []) {
      if (!h.object) continue;
      const d = _t.copy(h.offset || _t.set(0, 0, 0)).applyMatrix4(h.object.matrixWorld).distanceTo(p) - (h.radius || 0) * 0.5 - (h.height || 0) * 0.25 + (h.part === part ? 0 : 0.6);
      if (d < bd) { bd = d; best = h.object; }
    }
    return best;
  }

  /**
   * kind MARK.*, at: world point, normal: out of the stone, along: world direction of the cut,
   * half: half length (m), wide: half width (m), tint: linear colour, actor/part: what was hit (null = static), life: s (0: by kind)
   */
  function add({ kind, at, normal, along, half, wide, tint, t, seed, cover = 1, actor = null, part = null, heat = 1, depth = 0.3, life = 0 }) {
    const N = normal.clone().normalize();
    const X = along.clone().addScaledVector(N, -along.dot(N));
    if (X.lengthSq() < 1e-4) { X.set(1, 0, 0).addScaledVector(N, -N.x); if (X.lengthSq() < 1e-3) X.set(0, 0, 1); }
    X.normalize();
    const Y = V().crossVectors(N, X);
    const m = {
      kind, t0: t, seed, cover, heat, tint: [...tint], half, wide, depth, life, hot: 0,
      p: at.clone(), x: X, n: N.negate(), y: Y, bone: actor ? boneAt(actor, part, at) : null, actor,
    };
    if (m.bone) {
      _m.copy(m.bone.matrixWorld).invert(); _n.setFromMatrix4(_m);
      m.p.applyMatrix4(_m); m.x.applyMatrix3(_n); m.y.applyMatrix3(_n); m.n.applyMatrix3(_n);
    }
    if (list.length >= CAP) list.shift();
    list.push(m);
    return m;
  }

  /** t: action time; dtR: real seconds of this picture. Heat goes on cooling in a hit-stop, or the held picture is a white hole. */
  function frame(t, flash, dtR = 0) {
    let k = 0;
    for (let i = 0; i < list.length; i++) {
      const m = list[i], age = t - m.t0, life = m.life || LIFE[m.kind];
      if (age > life || (m.actor && !m.actor.alive)) { list.splice(i--, 1); continue; }
      if (m.bone) {
        const M = m.bone.matrixWorld; _n.setFromMatrix4(M);
        c.copy(m.p).applyMatrix4(M); x.copy(m.x).applyMatrix3(_n).normalize(); y.copy(m.y).applyMatrix3(_n).normalize(); n.copy(m.n).applyMatrix3(_n).normalize();
      } else { c.copy(m.p); x.copy(m.x); y.copy(m.y); n.copy(m.n); }
      const u = Math.max(0, age); m.hot = Math.max(u, m.hot + (m.shown ? 0.6 * dtR : 0)); m.shown = true;
      const q = Math.max(0, 1 - m.hot / HEAT), h = m.heat * q * q * (4.2 * q * q * q + 0.55) * (0.25 + 0.75 * flash);
      const open = Math.min(1, 0.55 + u * 9), fade = Math.min(1, (life - u) / Math.min(1.2, life * 0.8));
      x.multiplyScalar(m.half * open); y.multiplyScalar(m.wide); n.multiplyScalar(m.depth);
      attr.aC.setXYZW(k, c.x, c.y, c.z, m.kind);
      attr.aX.setXYZW(k, x.x, x.y, x.z, h);
      attr.aY.setXYZW(k, y.x, y.y, y.z, m.seed);
      attr.aN.setXYZW(k, n.x, n.y, n.z, m.cover * fade);
      attr.aTint.setXYZ(k, m.tint[0], m.tint[1], m.tint[2]);
      k++;
    }
    g.instanceCount = k; mesh.visible = k > 0;
    if (k) for (const a in attr) attr[a].needsUpdate = true;
  }
  return { mesh, add, frame, list, clear() { list.length = 0; g.instanceCount = 0; }, MARK };
}
