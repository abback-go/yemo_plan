// OWNER: ai. Shared model-building helpers (hands, weight curves, rings along bones).
import * as THREE from 'three';
import { tube, merge, ellipsoid, box, M, smooth01, loft } from '../kit/geo.js';

/** Piecewise-linear bone blend by height: ctrl = [[y, bone], ...] ascending y. */
export function byY(ctrl, axis = 'y') {
  return (p) => {
    const y = p[axis];
    if (y <= ctrl[0][0]) return [[ctrl[0][1], 1]];
    for (let k = 0; k < ctrl.length - 1; k++) {
      const [y0, b0] = ctrl[k], [y1, b1] = ctrl[k + 1];
      if (y <= y1) {
        const t = smooth01(y0, y1, y);
        if (b0 === b1) return [[b0, 1]];
        return [[b0, 1 - t], [b1, t]];
      }
    }
    return [[ctrl[ctrl.length - 1][1], 1]];
  };
}

/** Rings following a bone line a->b (centres interpolated, y descending ok). */
export function ringsAlong(a, b, list) {
  // list: [[t, rx, rz]] t in [0,1] along a->b ; returns rings for loft (sorted by y ascending)
  const rings = list.map(([t, rx, rz, f]) => ({ y: a.y + (b.y - a.y) * t, rx, rz, cx: a.x + (b.x - a.x) * t, cz: a.z + (b.z - a.z) * t, f }));
  rings.sort((p, q) => p.y - q.y);
  return rings;
}

/** Arc of points (for curled fingers). */
function curl(base, dirDown, dirCurl, lens, angles) {
  const pts = [base.clone()];
  let p = base.clone();
  let ang = 0;
  for (let i = 0; i < lens.length; i++) {
    ang += angles[i];
    const d = dirDown.clone().multiplyScalar(Math.cos(ang)).addScaledVector(dirCurl, Math.sin(ang));
    p = p.clone().addScaledVector(d, lens[i]);
    pts.push(p);
  }
  return pts;
}

/**
 * Gloved hand in hand-bone space (origin = wrist). side +1 = right, -1 = left.
 * Rest: arm hanging, palm facing the body (inward = -side X), fingers down, thumb forward (-Z).
 * pose: 'fist' (grip around a Z-axis rod at (-side*0.012, -0.105, 0)), 'open' (spread, slightly curled claw), 'relaxed'.
 */
export function handGeo(side, pose = 'fist', scale = 1) {
  const s = side;
  const parts = [];
  const sc = scale;
  // palm block
  const palm = box(0.034 * sc, 0.088 * sc, 0.082 * sc, 0.012 * sc, 2);
  palm.applyMatrix4(M(0.004 * s * sc, -0.052 * sc, 0, 0, 0, 0));
  parts.push(palm);
  // wrist / cuff base
  const wr = loft([{ y: -0.012 * sc, rx: 0.026 * sc, rz: 0.038 * sc }, { y: 0.02 * sc, rx: 0.028 * sc, rz: 0.036 * sc }], { segs: 10 });
  parts.push(wr);
  const inward = new THREE.Vector3(-s, 0, 0), down = new THREE.Vector3(0, -1, 0);
  const fz = [-0.029, -0.0095, 0.0095, 0.029];
  const flen = [[0.042, 0.027, 0.022], [0.046, 0.03, 0.024], [0.044, 0.028, 0.022], [0.034, 0.022, 0.019]];
  for (let k = 0; k < 4; k++) {
    const base = new THREE.Vector3(0.002 * s, -0.094, fz[k]).multiplyScalar(sc);
    let ang;
    if (pose === 'fist') ang = [0.15, 1.45, 1.35];
    else if (pose === 'open') ang = [-0.15 + k * 0.05, 0.45, 0.35];
    else ang = [0.2, 0.55, 0.45];
    const spread = pose === 'open' ? (k - 1.5) * 0.12 : 0;
    const dd = down.clone().addScaledVector(new THREE.Vector3(0, 0, 1), spread).normalize();
    const pts = curl(base, dd, inward, flen[k].map((l) => l * sc), ang);
    parts.push(tube(pts, [0.0098, 0.0092, 0.0085, 0.0075].map((r) => r * sc), { segs: 6, capEnd: true, capStart: true }));
  }
  // thumb
  {
    const base = new THREE.Vector3(-0.012 * s, -0.028, -0.03).multiplyScalar(sc);
    const d1 = new THREE.Vector3(-0.35 * s, -0.75, -0.55).normalize();
    const curlDir = pose === 'fist' ? new THREE.Vector3(0.3 * s, -0.2, 0.9).normalize() : new THREE.Vector3(-0.2 * s, -0.3, 0.3).normalize();
    const pts = curl(base, d1, curlDir, [0.03, 0.026, 0.022].map((l) => l * sc), pose === 'fist' ? [0.1, 0.9, 0.7] : [0, 0.3, 0.25]);
    parts.push(tube(pts, [0.012, 0.011, 0.0095, 0.008].map((r) => r * sc), { segs: 6, capEnd: true, capStart: true }));
  }
  return merge(parts);
}

/** Bony claw hand (wraith). side +1 right. Fingers long and hooked. */
export function clawGeo(side, scale = 1) {
  const s = side, sc = scale;
  const parts = [];
  const palm = ellipsoid(0.02 * sc, 0.05 * sc, 0.038 * sc, { ws: 10, hs: 8 });
  palm.applyMatrix4(M(0, -0.045 * sc, 0));
  parts.push(palm);
  const fz = [-0.026, -0.009, 0.009, 0.026];
  for (let k = 0; k < 4; k++) {
    const base = new THREE.Vector3(0, -0.085, fz[k]).multiplyScalar(sc);
    const dd = new THREE.Vector3(0, -1, (k - 1.5) * 0.18).normalize();
    const pts = curl(base, dd, new THREE.Vector3(-s, 0, -0.2).normalize(), [0.055, 0.045, 0.04, 0.03].map((l) => l * sc), [0.1, 0.35, 0.45, 0.5]);
    parts.push(tube(pts, [0.0075, 0.0065, 0.0055, 0.004, 0.0012].map((r) => r * sc), { segs: 5, capStart: true }));
  }
  const tb = new THREE.Vector3(-0.01 * s, -0.03, -0.028).multiplyScalar(sc);
  parts.push(tube(curl(tb, new THREE.Vector3(-0.4 * s, -0.7, -0.5).normalize(), new THREE.Vector3(0.2 * s, -0.3, 0.6).normalize(), [0.04, 0.035, 0.03].map((l) => l * sc), [0, 0.4, 0.5]), [0.008, 0.007, 0.005, 0.0015].map((r) => r * sc), { segs: 5, capStart: true }));
  return merge(parts);
}

export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** Glow vertices (see kit/shader.js): aCloth = [channel + 1, flicker]. */
export const glowTag = (ch, flicker = 0) => () => [ch + 1, flicker, 0, 0];
export const GLOWM = [1, 0, 0, 0];
