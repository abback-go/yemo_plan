// OWNER: duel/tether. Everything the streams draw, in one dynamic mesh and one draw call (storage and
// billboards come from fx/batch.js, the look from shaders.js).
import * as THREE from 'three';
import { Batch } from '../fx/batch.js';
import { KIND, VERT, FRAG } from './shaders.js';

const V = () => new THREE.Vector3();
const CAP = 1300;                             // quads: two strands of up to 420 + 90 pieces, arcs, glows
const AIR = 0.085, CORD = 0.04;                // m: half width of the strip in the air and on the stone

export function createDraw(core) {
  const uniforms = {
    uTime: core.U.uTime, uSoft: core.U.uSoft, uDepth: core.U.uDepth, uDepthInfo: core.U.uDepthInfo,
    uPx: { value: 0.002 }, uTaut: { value: 0 }, uLoad: { value: 0 },
  };
  const material = new THREE.RawShaderMaterial({ name: 'duel:tether', glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms, ...core.premul });
  material.toneMapped = false;
  const B = new Batch('duel:tether', CAP, material, (r, s, c) => core.setOut(r, c));
  B.mesh.renderOrder = 8;
  // Strips face the eye they were written for. A debug or capture camera takes over only while the picture
  // is drawn; three calls update() of a LOD with the camera that is really drawing, before the upload.
  const host = new THREE.LOD(), at = V(); let repaint = null;
  host.name = 'duel:tether:host'; host.add(B.mesh);
  host.update = (camera) => { if (repaint && B.mesh.visible && at.setFromMatrixPosition(camera.matrixWorld).distanceToSquared(B.eye) > 1e-6) repaint(camera); };
  const MAX = 420, W = new Float32Array(MAX), view = V(), t = V(), s0 = V(), s1 = V(), a0 = V(), b0 = V(), a1 = V(), b1 = V();
  return {
    host, mesh: B.mesh, batch: B, uniforms,
    /** fn(camera) writes and flushes the whole batch for that camera; it must not change any state. */
    onCamera(fn) { repaint = fn; },
    begin(camera, height) { B.begin(camera, height); uniforms.uPx.value = B.px; },
    flush() { B.flush(); },
    /**
     * Strip through n points. P: places, S: metres along it, K: strength, H: heat (below 0 a strand thins out
     * to a thread), B: 0 light in the air .. 1 a cord on the stone. A strip wider than the bend it follows folds into a fan, so on the screen it is
     * never wider than its own radius there (a coil seen end-on, a loop closing on itself).
     */
    strip({ P, S, K, H, B: C }, n, col, seed, kind = KIND.STRAND, hw = 0) {
      if (n < 2) return;
      n = Math.min(n, MAX);
      for (let i = 0; i < n; i++) {
        const p = P[i], d = p.distanceTo(B.eye), floor = Math.max(0.02, 3.2 * d * B.px);
        let w = Math.min(Math.max(hw || AIR + (CORD - AIR) * C[i], floor), 0.085 * d + 0.006);
        view.subVectors(p, B.eye).multiplyScalar(1 / Math.max(d, 1e-5));
        const i0 = Math.max(0, i - 2), i1 = Math.min(n - 1, i + 2);
        if (i0 < i && i1 > i) {
          t.subVectors(p, P[i0]); t.addScaledVector(view, -t.dot(view)); s1.subVectors(P[i1], p); s1.addScaledVector(view, -s1.dot(view));
          const l0 = t.length(), l1 = s1.length(), turn = Math.acos(Math.max(-1, Math.min(1, t.dot(s1) / Math.max(1e-9, l0 * l1))));
          w = Math.min(w, Math.max(floor, 0.8 * 0.5 * (l0 + l1) / Math.max(turn, 1e-4)));
        }
        W[i] = w;
      }
      W[0] = Math.min(W[0], W[1] * 1.3); W[n - 1] = Math.min(W[n - 1], W[n - 2] * 1.3);
      for (let i = 1; i < n; i++) W[i] = Math.min(W[i], W[i - 1] + 0.35 * P[i].distanceTo(P[i - 1]) + 0.002);
      for (let i = n - 2; i >= 0; i--) W[i] = Math.min(W[i], W[i + 1] + 0.35 * P[i].distanceTo(P[i + 1]) + 0.002);
      for (let i = 0; i < n; i++) {
        t.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]);
        B.side(P[i], t, s1); if (i > 0 && s1.dot(s0) < 0) s1.negate();
        a1.copy(P[i]).addScaledVector(s1, -W[i]); b1.copy(P[i]).addScaledVector(s1, W[i]);
        if (i > 0 && (K[i - 1] > 0.004 || K[i] > 0.004)) {
          const w0 = W[i - 1], w1 = W[i], o = B.n * 52;
          B.quad(a0, b0, b1, a1, kind, col, K[i - 1], K[i - 1], K[i], K[i], S[i - 1], -w0, S[i - 1], w0, S[i], w1, S[i], -w1, w0, seed, H[i - 1]);
          if (B.n * 52 > o) { const D = B.data; D[o + 32] = D[o + 45] = w1; D[o + 34] = D[o + 47] = H[i]; if (kind === KIND.STRAND) { D[o + 5] = D[o + 18] = 0.4 * C[i - 1]; D[o + 31] = D[o + 44] = 0.4 * C[i]; } }      // width, heat and cord of the far end
        }
        a0.copy(a1); b0.copy(b1); s0.copy(s1);
      }
    },
    /** Round light. hot 0..1: share of the white middle. */
    glow(at, r, col, k, hot = 0) { B.bill(at, r, r, null, KIND.GLOW, col, k, hot, 0, 0); },
  };
}
export { KIND };
