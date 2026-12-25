// OWNER: duel/fx. The sheet of light the blade sweeps out: a true surface along the path the drawn blade took.
//
// Samples are taken once per rendered frame (the pose only exists then) from the view-space anchors and stored
// relative to the EYE with world orientation: running or dashing never smears the sheet across the lens, turning
// the head leaves it where it was cut. It is drawn in the viewmodel layer, the layer of the blade itself: the arc
// passes in front of the foe exactly like the steel that drew it, his shoulder never bites a piece out of it.
// Between two samples the hilt follows a cubic through its neighbours and the blade direction a cubic on the
// sphere, cut every few degrees: a blade that covers sixty degrees in one frame still leaves an arc, not a chord.
//
// What it looks like belongs to the action (SHEET in index.js): a crescent for a cut, only the thin line the point
// draws while the blade is raised or comes back, a straight streak behind the point for a thrust, nothing when hurt.
import * as THREE from 'three';
import { KIND } from './shaders.js';

const V = () => new THREE.Vector3();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const N = 16;
const SLICE = 0.075;                         // rad per slice
const TOP = 1.035;                           // the sheet ends a breath past the point
export const FAST = [4.2, 16];               // m/s of the tip across its own axis (view space): sheet begins / is full

export function createTrail() {
  const S = [];
  for (let i = 0; i < N; i++) S.push({ t: 0, b: V(), d: V(), len: 1, w: 0, body: 1, life: 0.1, streak: 0, c: [1, 1, 1] });
  let n = 0;                                 // S[0..n-1], oldest first
  const vTip = V(), vPrev = V(), vDir = V(), vVel = V(), _a = V(), _b = V();
  let has = false, seed = 1;
  const st = { speed: 0, speed01: 0, across: 0, cut: V().set(-0.86, -0.5, 0), cutSpeed: 0, slices: 0 };

  /**
   * One rendered frame. vb / vt: hilt end and tip in view space, quat: attitude of the camera, t: time drawn,
   * dtR: real seconds since the last frame, color: colour of the spell,
   * look: { gain, body 0..1 (width of the crescent), life (s a piece stays), streak 0..1 (line behind the point) }
   */
  function sample(vb, vt, quat, t, dtR, color, look) {
    if (!(dtR > 0)) return;
    vTip.copy(vt); vDir.subVectors(vt, vb).normalize();
    if (!has) { vPrev.copy(vTip); has = true; }
    const last = n ? S[n - 1] : null, dtA = last ? t - last.t : dtR;
    // speed of the point on screen's own terms; time never counts shorter than a third of the real frame
    vVel.subVectors(vTip, vPrev).multiplyScalar(1 / Math.max(dtA, dtR * 0.35));
    vPrev.copy(vTip);
    st.speed = vVel.length();
    vVel.addScaledVector(vDir, -vVel.dot(vDir));
    st.across = vVel.length();
    st.speed01 += (smooth(3, 20, st.speed) - st.speed01) * (1 - Math.exp(-dtR * (smooth(3, 20, st.speed) > st.speed01 ? 90 : 14)));
    if (st.across > 7) { st.cut.copy(vVel).multiplyScalar(1 / st.across); st.cutSpeed = st.across; } else st.cutSpeed *= Math.exp(-dtR * 12);
    let s;
    if (last && dtA < 0.0035 && n > 1) s = last;           // hit-stop: move the newest sample instead of piling up
    else {
      if (n === N) { const o = S.shift(); S.push(o); n--; }
      s = S[n++];
    }
    s.t = t; s.b.copy(vb).applyQuaternion(quat); s.d.subVectors(vt, vb).applyQuaternion(quat); s.len = s.d.length(); s.d.multiplyScalar(1 / s.len);
    s.w = smooth(FAST[0], FAST[1], st.across) * look.gain; s.body = look.body; s.life = look.life;
    s.streak = (look.streak || 0) * smooth(3, 9, st.speed);
    s.c[0] = color.r; s.c[1] = color.g; s.c[2] = color.b;
    if (s.w === 0 && n > 1 && S[n - 2].w === 0) seed = (seed * 1.37 + 3.1) % 97;
  }

  // tangent of a track at sample i (per second)
  function tangent(i, key, out) {
    const d = (j) => _a.subVectors(S[j + 1][key], S[j][key]).multiplyScalar(1 / Math.max(1e-4, S[j + 1].t - S[j].t));
    if (n < 2) return out.set(0, 0, 0);
    if (i === 0) return out.copy(d(0));
    if (i === n - 1) { out.copy(d(n - 2)); if (n > 2) { tangent(n - 2, key, _b); out.multiplyScalar(1.6).addScaledVector(_b, -0.6); } return out; }
    const h0 = S[i].t - S[i - 1].t, h1 = S[i + 1].t - S[i].t;
    out.copy(d(i - 1)).multiplyScalar(h1 / (h0 + h1)); return out.addScaledVector(d(i), h0 / (h0 + h1));
  }
  const p0 = V(), p1 = V(), q0 = V(), q1 = V(), b0 = V(), d0 = V(), tb0 = V(), tb1 = V(), td0 = V(), td1 = V();
  const herm = (a, b, ma, mb, h, u, o) => {
    const u2 = u * u, u3 = u2 * u;
    return o.copy(a).multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(ma, (u3 - 2 * u2 + u) * h).addScaledVector(b, 3 * u2 - 2 * u3).addScaledVector(mb, (u3 - u2) * h);
  };
  const ageOf = (s, t) => (t - s.t) / s.life;

  function draw(B, eye, t, flash) {
    st.slices = 0;
    for (let i = n - 1; i > 0; i--) {
      const A = S[i - 1], C = S[i], h = C.t - A.t, eC = ageOf(C, t), eA = ageOf(A, t);
      if (eC > 1 && eA > 1) continue;
      if (h <= 1e-5 || h > 0.12) continue;
      if (C.streak > 0.01 && A.streak > 0.01) streak(B, eye, A, C, eA, eC, flash);
      if (A.w <= 0.002 && C.w <= 0.002) continue;
      tangent(i - 1, 'b', tb0); tangent(i, 'b', tb1); tangent(i - 1, 'd', td0); tangent(i, 'd', td1);
      const ang = A.d.angleTo(C.d), m = Math.max(1, Math.min(16, Math.ceil(ang / SLICE))), body = Math.max(A.body, C.body), lo = 0.96 - 0.46 * body;
      const at = (u, hilt, tip) => {
        herm(A.b, C.b, tb0, tb1, h, u, b0); herm(A.d, C.d, td0, td1, h, u, d0).normalize();
        const L = A.len + (C.len - A.len) * u;
        hilt.copy(b0).addScaledVector(d0, L * lo).add(eye); tip.copy(b0).addScaledVector(d0, L * TOP).add(eye);
      };
      const c = [C.c[0] * 1.9 * flash, C.c[1] * 1.9 * flash, C.c[2] * 1.9 * flash];
      at(1, p1, q1);
      let w1 = C.w, a1 = Math.min(1, eC);
      for (let k = m - 1; k >= 0; k--) {
        const u = k / m; at(u, p0, q0);
        const w0 = A.w + (C.w - A.w) * u, a0 = Math.min(1, eA + (eC - eA) * u);
        B.quad(p1, q1, q0, p0, KIND.BLADE, c, w1, w1, w0, w0, a1, lo, a1, TOP, a0, TOP, a0, lo, A.body + (C.body - A.body) * u, seed);
        st.slices++;
        p1.copy(p0); q1.copy(q0); w1 = w0; a1 = a0;
      }
    }
  }
  /** Behind the point of a thrust: one straight hot line, thick at the point, nothing at its other end. */
  function streak(B, eye, A, C, eA, eC, flash) {
    const a = Math.min(1, eA), c = Math.min(1, eC), col = [C.c[0] * 3 * flash, C.c[1] * 3 * flash, C.c[2] * 3 * flash];
    p0.copy(A.b).addScaledVector(A.d, A.len).add(eye); p1.copy(C.b).addScaledVector(C.d, C.len).add(eye);
    B.seg(p0, p1, 0.0085 * (1 - a), 0.0085 * (1 - c), KIND.BEAM, col, A.streak * (1 - a), C.streak * (1 - c), 0, 1, 0.3);
    st.slices++;
  }
  return {
    sample, draw, state: st, samples: S, get n() { return n; },
    /** The stroke is over this instant (blade met blade): what hangs in the air is gone in `left` s of sheet time. */
    cut(t, left) { for (let i = 0; i < n; i++) S[i].life = Math.min(S[i].life, t - S[i].t + left); },
    clear() { n = 0; has = false; st.speed = st.speed01 = st.across = st.cutSpeed = 0; },
  };
}
