// OWNER: props. Instanced books.
//
// Unit book: spine on the -x face at x = 0, fore-edge at x = 1 (depth),
// y 0..1 (height), z -0.5..0.5 (thickness). An instance matrix scales it to
// (depth, height, thickness). Two shared geometries, drawn as two
// InstancedMeshes with the SAME instance matrices:
//   leather (leather_book): spine (UV 0..1 = the gilt spine texture), both
//           covers and the board edges on top (UVs squeezed into the plain
//           leather zone u .05-.30, v .41-.47, src/materials/NOTES.md)
//   pages   (paper_parchment): page block head + fore-edge, inset 2-8 %,
//           UVs in the blank margin of the parchment sheet
// Colour: leather_book bookTints -> instanceColor (gilt stays gold: metal).
import * as THREE from 'three';

const PL = [0.06, 0.415, 0.29, 0.465];   // plain leather zone (u0, v0, u1, v1)
const PB = [0.012, 0.012, 0.03, 0.03];   // blank parchment margin

function build(faces) {
  const pos = [], nrm = [], uv = [], idx = [];
  for (const f of faces) {
    const [o, U, V, n, t] = f;
    const b = pos.length / 3;
    const P = [o, [o[0] + U[0], o[1] + U[1], o[2] + U[2]], [o[0] + U[0] + V[0], o[1] + U[1] + V[1], o[2] + U[2] + V[2]], [o[0] + V[0], o[1] + V[1], o[2] + V[2]]];
    const T = [[t[0], t[1]], [t[2], t[1]], [t[2], t[3]], [t[0], t[3]]];
    for (let i = 0; i < 4; i++) { pos.push(...P[i]); nrm.push(...n); uv.push(...T[i]); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function bookGeometries() {
  // 12 triangles per book (17k+ books): the page block fills the boards' thickness, so the
  // thin board-edge strips are not needed; covers read as the darker rim around the pages.
  const zi = 0.47, xe = 0.975;
  const leather = build([
    // spine (-x): u along +z, v up
    [[0, 0, -0.5], [0, 0, 1], [0, 1, 0], [-1, 0, 0], [0, 0, 1, 1]],
    // front cover (+z) and back cover (-z)
    [[0, 0, 0.5], [1, 0, 0], [0, 1, 0], [0, 0, 1], PL],
    [[1, 0, -0.5], [-1, 0, 0], [0, 1, 0], [0, 0, -1], PL],
  ]);
  const pages = build([
    // head (+y), slightly below the boards
    [[0.02, 0.985, zi], [xe - 0.02, 0, 0], [0, 0, -2 * zi], [0, 1, 0], PB],
    // fore-edge (+x)
    [[xe, 0.015, zi], [0, 0, -2 * zi], [0, 0.97, 0], [1, 0, 0], PB],
    // tail (-y): visible on leaning / stacked books
    [[0.02, 0.015, -zi], [xe - 0.02, 0, 0], [0, 0, 2 * zi], [0, -1, 0], PB],
  ]);
  return { leather, pages };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/**
 * Fill one shelf row with books (kit local space). Row runs along +x from x0 to
 * x1 at floor height y, shelf front edge at z = zf (books' spines face +z),
 * usable height hMax, depth dMax. Gaps, leaning books and flat stacks.
 * Returns number of books.
 */
export function fillRow(k, rng, x0, x1, y, zf, hMax, dMax, o = {}) {
  const tints = o.tints;
  let x = x0 + rng.float(0, 0.03);
  let n = 0;
  const fill = o.fill ?? 0.9;
  const tintFor = () => {
    const base = rng.int(0, 8);
    const b = rng.float(0.62, 1.08);
    return [base, b];
  };
  // a "set" (series) shares size and colour for a few books
  let setLeft = 0, setH = 0, setD = 0, setT = 0, setTint = null;
  while (x < x1 - 0.025) {
    const r = rng.next();
    // gap
    if (r > fill + 0.08 && x > x0 + 0.1 && x < x1 - 0.25) {
      const gap = rng.float(0.06, 0.22);
      // a leaning book into the gap
      if (rng.chance(0.55) && x + gap < x1) {
        const h = Math.min(hMax * 0.95, rng.float(0.2, 0.32)), d = Math.min(dMax, rng.float(0.15, 0.22)), t = rng.float(0.025, 0.05);
        const lean = Math.min(0.5, Math.asin(Math.min(0.95, (gap - t) / h)));
        if (lean > 0.08) {
          // pivot on the bottom corner on the gap side, lean against the previous book
          k.book(x + t * 0.5 * Math.cos(lean), y + t * 0.5 * Math.sin(lean), zf - 0.012, Math.PI / 2, lean, 0, d, h, t, tintFor());
          n++;
        }
      }
      x += gap;
      continue;
    }
    // flat stack
    if (r > fill && r <= fill + 0.08 && x < x1 - 0.32) {
      const cnt = rng.int(3, 7);
      let yy = y;
      const bw = rng.float(0.17, 0.26), bd = Math.min(dMax, rng.float(0.15, 0.22));
      for (let i = 0; i < cnt; i++) {
        const t = rng.float(0.025, 0.06);
        if (yy + t > y + hMax - 0.01) break;
        // lying: rotate so thickness is vertical; spine faces +z
        k.book(x + bw + rng.float(-0.012, 0.0), yy + t / 2, zf - 0.012, Math.PI / 2 + rng.float(-0.06, 0.06), -Math.PI / 2, 0, bd, bw, t, tintFor());
        yy += t;
        n++;
      }
      x += bw + 0.02;
      continue;
    }
    if (setLeft <= 0) {
      setLeft = rng.chance(0.35) ? rng.int(3, 8) : 1;
      setH = Math.min(hMax - 0.015, rng.chance(0.15) ? rng.float(0.32, 0.42) : rng.float(0.19, 0.3));
      setD = Math.min(dMax, setH * rng.float(0.62, 0.78));
      setT = rng.float(0.022, 0.065);
      setTint = tintFor();
    }
    const h = setLeft > 1 ? setH : Math.min(hMax - 0.015, setH * rng.float(0.85, 1.1));
    const t = setLeft > 1 ? setT : rng.float(0.02, 0.075);
    if (x + t > x1) break;
    const pull = rng.chance(0.12) ? rng.float(0.01, 0.045) : rng.float(0, 0.008);
    const tilt = rng.chance(0.1) ? rng.float(-0.05, 0.05) : 0;
    k.book(x + t / 2, y, zf - 0.006 + pull, Math.PI / 2 + rng.float(-0.03, 0.03), 0, tilt, setD, h, t, setTint);
    x += t + rng.float(0, 0.004);
    setLeft--;
    n++;
  }
  return n;
}

/** Book instance buffers for one cell. */
export function buildBookMeshes(geos, leatherMat, pageMat, list, tints, name) {
  const n = list.length;
  if (!n) return [];
  const L = new THREE.InstancedMesh(geos.leather, leatherMat, n);
  const P = new THREE.InstancedMesh(geos.pages, pageMat, n);
  const c = new THREE.Color(), cp = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const b = list[i];
    L.setMatrixAt(i, b.m); P.setMatrixAt(i, b.m);
    const t = b.tint;
    if (Array.isArray(t) && t.length === 2) c.copy(tints[t[0] % tints.length]).multiplyScalar(t[1]);
    else if (Array.isArray(t)) c.setRGB(t[0], t[1], t[2]);
    else c.setRGB(1, 1, 1);
    L.setColorAt(i, c);
    const age = 0.78 + ((i * 2654435761) >>> 0) / 4294967296 * 0.26;
    cp.setRGB(age, age * 0.97, age * 0.88);
    P.setColorAt(i, cp);
  }
  for (const m of [L, P]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    m.castShadow = false;
    m.receiveShadow = true;
    m.name = name;
  }
  P.name = name + ':pages';
  return [L, P];
}

export { _m, _q, _p, _s };
