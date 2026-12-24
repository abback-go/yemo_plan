// Cloth & leather & paper: oath banners with embroidered crests (original
// designs, ARCHITECTURE §7), woven rug, crushed velvet, book-spine leather,
// parchment with pseudo-script.
import { rngFor, texSize, fbm, voronoi, dots, stroke, surface, pack, boxBlur, clamp01, clamp, lerp, sstep, hex, mix3, wrapi, TAU, hash2, atlasMips } from './lib.js';
import { Canvas, Circle, Ring, Seg, Taper, Box, Poly, Arc, Union, Sub, Inter, Almond, Place } from './sdf.js';

// ------------------------------------------------------------ crest designs
// Design space: x in about [-1,1], y in about [-1.2,1.3], y up.
function crestLantern() {
  const main = [
    Ring(0, 1.1, 0.15, 0.035),
    Poly([[-0.44, 0.66], [0.44, 0.66], [0.17, 0.9], [-0.17, 0.9]]),
    Box(0, 0.95, 0.07, 0.05, 0.02),
    Sub(Box(0, 0.08, 0.42, 0.56, 0.05), Box(0, 0.08, 0.33, 0.47, 0.03)),
    Seg(-0.165, -0.4, -0.165, 0.56, 0.018), Seg(0.165, -0.4, 0.165, 0.56, 0.018),
    Poly([[-0.52, -0.47], [0.52, -0.47], [0.36, -0.62], [-0.36, -0.62]]),
    Box(0, -0.71, 0.25, 0.06, 0.02),
  ];
  for (let i = 0; i < 12; i++) {
    const a = Math.PI / 2 + (i + 0.5) / 12 * TAU;
    if (Math.abs(Math.sin(a)) > 0.93) continue;
    const r0 = 0.86, r1 = i % 2 ? 1.08 : 1.2, cy = 0.1;
    main.push(Taper(Math.cos(a) * r0, cy + Math.sin(a) * r0 * 1.05, Math.cos(a) * r1, cy + Math.sin(a) * r1 * 1.05, 0.035, 0.008));
  }
  const flame = [
    Circle(0, -0.2, 0.15),
    Taper(0, -0.2, 0.03, 0.4, 0.15, 0.0),
    Taper(-0.06, -0.22, -0.21, 0.16, 0.09, 0.0),
    Taper(0.06, -0.22, 0.21, 0.16, 0.09, 0.0),
  ];
  const core = [Taper(0, -0.22, 0.01, 0.15, 0.07, 0.0)];
  return [
    { shapes: main, key: 'main' },
    { shapes: flame, key: 'accent' },
    { shapes: core, key: 'accent2' },
  ];
}

function crestThorn() {
  const main = [];
  const R = 0.8;
  for (let k = 0; k < 2; k++) {
    let px = null, py = null;
    for (let i = 0; i <= 120; i++) {
      const a = i / 120 * TAU;
      const r = R + (k ? -1 : 1) * 0.055 * Math.sin(a * 6);
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (px !== null) main.push(Seg(px, py, x, y, 0.038));
      px = x; py = y;
    }
  }
  for (let i = 0; i < 18; i++) {
    const a = (i + 0.25) / 18 * TAU, out = i % 3 !== 2;
    const r0 = out ? R + 0.04 : R - 0.04, r1 = out ? R + 0.2 : R - 0.15;
    const ca = Math.cos(a), sa = Math.sin(a), ta = a + (out ? 0.12 : -0.12);
    const bw = 0.05;
    main.push(Poly([[ca * r0 - sa * bw, sa * r0 + ca * bw], [ca * r0 + sa * bw, sa * r0 - ca * bw], [Math.cos(ta) * r1, Math.sin(ta) * r1]]));
  }
  const leaves = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.6;
    const bx = Math.cos(a) * R, by = Math.sin(a) * R;
    const la = a + Math.PI * 0.62;
    leaves.push(Place(Almond(0.13, 0, 0.13, 0.05), bx, by, la));
  }
  const rose = [];
  for (let i = 0; i < 5; i++) { const a = Math.PI / 2 + i / 5 * TAU; rose.push(Circle(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.135)); }
  const roseC = [Circle(0, 0, 0.075)];
  return [
    { shapes: main, key: 'main' },
    { shapes: leaves, key: 'main' },
    { shapes: rose, key: 'accent' },
    { shapes: roseC, key: 'accent2' },
  ];
}

function crestDeep() {
  const a0 = Math.PI * 1.1, a1 = Math.PI * 1.9, R = 0.64, cy = -0.06;
  const ex0 = Math.cos(a0) * R, ey0 = cy + Math.sin(a0) * R, ex1 = Math.cos(a1) * R, ey1 = cy + Math.sin(a1) * R;
  const main = [
    Ring(0, 1.0, 0.15, 0.04),
    Box(0, 0.7, 0.44, 0.05, 0.025),
    Circle(-0.47, 0.7, 0.075), Circle(0.47, 0.7, 0.075),
    Box(0, -0.02, 0.055, 0.7, 0.02),
    Arc(0, cy, R, a0, a1, 0.05),
    Circle(0, -0.72, 0.09),
    Poly([[ex0 - 0.04, ey0 - 0.08], [ex0 + 0.1, ey0 + 0.02], [ex0 - 0.1, ey0 + 0.3]]),
    Poly([[ex1 + 0.04, ey1 - 0.08], [ex1 - 0.1, ey1 + 0.02], [ex1 + 0.1, ey1 + 0.3]]),
  ];
  const eye = [Almond(0, 0.22, 0.42, 0.17)];
  const iris = [Circle(0, 0.22, 0.12)];
  const pupil = [Circle(0, 0.22, 0.05)];
  // wave crests beneath the anchor
  const waves = [];
  for (let k = 0; k < 3; k++) waves.push(Arc(-0.6 + k * 0.6, -1.08, 0.22, Math.PI * 0.15, Math.PI * 0.85, 0.028));
  return [
    { shapes: main, key: 'main' },
    { shapes: waves, key: 'main' },
    { shapes: eye, key: 'accent' },
    { shapes: iris, key: 'main' },
    { shapes: pupil, key: 'accent2' },
  ];
}

const BANNERS = {
  lantern: {
    field: '#1d3561', field2: '#152a4e', thread: { main: ['#c9ced6', 0.85, 0.32], accent: ['#e0a23c', 0.75, 0.36], accent2: ['#f5e3a8', 0.6, 0.3] },
    outline: '#0c1428', trim: 'main', crest: crestLantern, tail: (u) => 0.14 * (1 - Math.abs(u - 0.5) * 2),
  },
  thorn: {
    field: '#6e1a24', field2: '#55121b', thread: { main: ['#b08049', 0.85, 0.38], accent: ['#d6a35e', 0.8, 0.34], accent2: ['#7c2a1d', 0.2, 0.6] },
    outline: '#2a0a0e', trim: 'main', crest: crestThorn, tail: (u) => 0.15 * Math.abs(u - 0.5) * 2,
  },
  deep: {
    field: '#1c4a48', field2: '#123634', thread: { main: ['#2e3134', 0.7, 0.42], accent: ['#c6ccd0', 0.85, 0.3], accent2: ['#0f1112', 0.5, 0.5] },
    outline: '#a9b2b6', trim: 'accent', crest: crestDeep, tail: (u) => 0.09 * Math.abs(Math.sin(u * Math.PI * 3)),
  },
};

/** Oath banner: 512x1024, UV u across, v up (v=1 top hem). Alpha cuts the tail. */
export function banner(q, kind) {
  const B = BANNERS[kind];
  const w = texSize(512, q), h = texSize(1024, q);
  const rng = rngFor('banner:' + kind);
  const W = 0.9, Hm = 1.8, px = W / w;
  const S = w * 0.34, ox = w * 0.5, oy = h * 0.6;
  const layers = B.crest();
  const cans = layers.map((L) => { const c = new Canvas(w, h, ox, oy, S); for (const sh of L.shapes) c.draw(sh); return c; });
  const all = new Canvas(w, h, ox, oy, S);
  for (const c of cans) for (let i = 0; i < all.d.length; i++) if (c.d[i] < all.d[i]) all.d[i] = c.d[i];
  const dye = fbm(w, h, 3, rng, { octaves: 5 });
  const fine = fbm(w, h, Math.round(w / 6), rng, { octaves: 2 });
  const fray = fbm(w, h, Math.round(w / 3), rng, { octaves: 1, ay: 6 });
  const F1 = hex(B.field), F2 = hex(B.field2), OL = hex(B.outline);
  const T = {}; for (const k in B.thread) T[k] = { c: hex(B.thread[k][0]), me: B.thread[k][1], ro: B.thread[k][2] };
  const s = surface(w, h);
  s.A = new Float32Array(w * h);
  const sw = 3 * w / 512; // stitch period px
  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++, o++) {
      const u = (x + 0.5) / w;
      // woven field: twill ribs + dye variation
      const rib = 0.5 + 0.5 * Math.sin(TAU * (x + y) / (4 * w / 512));
      let c = mix3(F1, F2, clamp01(0.5 + dye[o] * 0.9));
      let k = 0.92 + 0.08 * rib + 0.04 * fine[o];
      let H = 0.00022 * rib + 0.0003 * dye[o];
      let me = 0, ro = 0.88 + 0.06 * fine[o];
      // border cords
      const eU = Math.min(u, 1 - u) * W, eV = (1 - v) * Hm;
      const edgeD = Math.min(eU, eV);
      const tail = B.tail(u), cut = (v - tail) * Hm;
      const bd = Math.min(edgeD, cut);
      const cord = (d0) => 1 - sstep(0.004, 0.0065, Math.abs(bd - d0));
      const cordA = Math.max(cord(0.03), cord(0.05));
      // little diamonds between the cords
      let dia = 0;
      if (bd > 0.033 && bd < 0.047) {
        const along = eU < eV && eU < cut ? v * Hm : u * W;
        const t = Math.abs(((along / 0.035) % 1) - 0.5) * 2;
        dia = (Math.abs(bd - 0.04) / 0.007 + t * 0.9 < 0.95) ? 1 : 0;
      }
      const trimT = T[B.trim];
      const tr = Math.max(cordA, dia);
      if (tr > 0) { c = mix3(c, trimT.c, tr); me = lerp(me, trimT.me, tr); ro = lerp(ro, trimT.ro, tr); H += 0.0009 * tr; k = lerp(k, 0.9 + 0.2 * (0.5 + 0.5 * Math.sin(TAU * (x - y) / sw)), tr); }
      // top hem sleeve
      if (eV < 0.07) { k *= 0.82 + 0.1 * (0.5 + 0.5 * Math.sin(TAU * y / (3 * w / 512))); if (eV > 0.062) { k *= 0.6; H -= 0.0004; } }
      // crest layers (later layers on top)
      const cd = all.d[o];
      if (cd < 3) {
        const ol = clamp01(0.5 - (cd - 2.2)) * (1 - clamp01(0.5 - cd));
        if (ol > 0) { c = mix3(c, OL, ol); me = lerp(me, B.outline === '#a9b2b6' ? 0.8 : 0.1, ol); ro = lerp(ro, 0.5, ol); H += 0.0006 * ol; }
        for (let li = 0; li < layers.length; li++) {
          const cv = cans[li].cov(o);
          if (cv <= 0) continue;
          const th = T[layers[li].key];
          const depth = clamp01(-cans[li].d[o] / (5 * w / 512));
          const ang = li * 1.1 + 0.6;
          const st = 0.5 + 0.5 * Math.cos(TAU * ((x * Math.cos(ang) + y * Math.sin(ang)) / sw));
          c = mix3(c, th.c, cv);
          me = lerp(me, th.me, cv); ro = lerp(ro, th.ro + 0.12 * (1 - st), cv);
          k = lerp(k, 0.85 + 0.25 * st, cv);
          H = lerp(H, 0.0009 + 0.0011 * Math.sqrt(depth) + 0.0003 * st + li * 0.0002, cv);
        }
      }
      // alpha: tail cut + fringe of loose threads
      let a = 1;
      const fz = 0.022;
      if (cut < 0) a = 0;
      else if (cut < fz) { a = (fray[o] * 0.5 + 0.5) > 0.35 + 0.6 * (1 - cut / fz) ? 1 : 0; k *= 0.85; }
      if (eU < 0.0025) a = (fray[o] > 0) ? a : 0;
      s.A[o] = a;
      s.H[o] = H; s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k; s.Me[o] = me; s.Ro[o] = clamp(ro, 0.2, 1);
    }
  }
  return pack(s, { tileX: W, tileY: Hm, aoRadii: [0.003, 0.01], aoWeights: [80, 20], aoAlbedo: 0.5 });
}

// --------------------------------------------------------------------- rug
const RC = {
  red: '#6a2226', red2: '#4e181b', ind: '#1e2840', ind2: '#2a3658', ivo: '#b3a487', och: '#8e6a32', brn: '#2b1d16', grn: '#2f4a3a',
  grn2: '#41593a', rust: '#7a3a22', sand: '#a08a62', teal: '#24484a', warp: '#6e5f4c', fringe: '#c2b291',
};
const RCOL = Object.fromEntries(Object.entries(RC).map(([k, v]) => [k, hex(v)]));

/** Field + border design of rug variant v at X,Y in [-1,1]; d = distance to the nearest edge. */
function rugDesign(v, X, Y, ax, ay, d) {
  const C = RCOL;
  if (d < 0.025) return C.brn;
  if (v === 0) {
    if (d < 0.04) return (Math.floor((ax > ay ? Y : X) * 60) & 1) ? C.ivo : C.red2;
    if (d < 0.14) {
      const along = (1 - ax < 1 - ay) ? Y : X, t = (d - 0.04) / 0.1;
      const m = Math.abs(((along / 0.16 + 10) % 1) - 0.5) * 2, dd = Math.abs(t - 0.5) * 2 + m, step = Math.floor(dd * 6) / 6;
      if (Math.abs(t - 0.5) > 0.42) return C.ind;
      return step < 0.5 ? (step < 0.25 ? C.red : C.ind) : step < 0.84 ? C.och : C.ivo;
    }
    if (d < 0.165) return d < 0.152 ? C.och : C.brn;
    const r8 = Math.max(ax + ay * 0.42, ay + ax * 0.42, (ax + ay) * 0.76);
    if (r8 < 0.46) {
      const r2 = Math.max(ax, ay) * 0.7 + (ax + ay) * 0.35;
      if (r8 > 0.43) return C.ivo; if (r8 > 0.4) return C.och;
      return r2 < 0.12 ? C.red : r2 < 0.16 ? C.och : r2 < 0.3 ? ((Math.floor((Math.atan2(Y, X) / TAU + 1) * 16) & 1) ? C.ind : C.grn) : r2 < 0.33 ? C.och : C.ind;
    }
    const cx = 1 - ax, cy = 1 - ay, sp = Math.max(cx, cy) + Math.min(cx, cy) * 0.5;
    if (sp < 0.5 && Math.min(cx, cy) > 0.165) return sp < 0.45 ? C.ind : C.ivo;
    const gu = (X + 1) * 7, gv = (Y + 1) * 7, fu = gu - Math.floor(gu) - 0.5, fv = gv - Math.floor(gv) - 0.5, rr = Math.abs(fu) + Math.abs(fv);
    return rr < 0.07 ? C.och : rr < 0.17 ? C.ind : (Math.abs(fu) < 0.025 || Math.abs(fv) < 0.025) && rr < 0.42 ? C.red2 : C.red;
  }
  if (v === 1) {
    // indigo field, all-over lattice of ivory rosettes, red border with running hooks
    if (d < 0.05) return (Math.floor((ax > ay ? Y : X) * 40) & 1) ? C.och : C.brn;
    if (d < 0.15) {
      const along = (1 - ax < 1 - ay) ? Y : X, t = (d - 0.05) / 0.1;
      const ph = ((along * 6 + 20) % 1), hook = Math.abs(t - 0.5 - 0.25 * Math.sin(ph * TAU)) < 0.14;
      return hook ? C.ivo : C.red;
    }
    if (d < 0.17) return C.och;
    const gu = (X + 1) * 5, gv = (Y + 1) * 7, fu = gu - Math.floor(gu) - 0.5, fv = gv - Math.floor(gv) - 0.5;
    const r = Math.hypot(fu, fv), a = Math.atan2(fv, fu), pet = 0.24 + 0.08 * Math.cos(a * 6);
    if (r < 0.06) return C.red;
    if (r < pet) return (Math.floor(gu) + Math.floor(gv)) & 1 ? C.ivo : C.sand;
    if (Math.abs(fu) < 0.03 || Math.abs(fv) < 0.03) return C.ind2;
    return C.ind;
  }
  if (v === 2) {
    // garden compartments: 3 x 4 panels on brown, each with a small tree / flower motif
    if (d < 0.04) return C.ivo;
    if (d < 0.12) { const along = (1 - ax < 1 - ay) ? Y : X; return (Math.floor(along * 14 + 20) & 1) ? C.grn : C.och; }
    if (d < 0.14) return C.ivo;
    const gu = (X + 0.86) / 1.72 * 3, gv = (Y + 0.86) / 1.72 * 4;
    const iu = Math.floor(gu), iv = Math.floor(gv), fu = gu - iu - 0.5, fv = gv - iv - 0.5;
    if (Math.abs(fu) > 0.44 || Math.abs(fv) > 0.44) return C.brn;
    const bg = [C.grn2, C.rust, C.teal][(iu + iv) % 3];
    // stylised cypress / flowering tree: stepped crown of three tiers on a short trunk
    const trunk = Math.abs(fu) < 0.03 && fv < -0.12 && fv > -0.36;
    const tier = (cy, hw) => Math.abs(fu) < hw * (1 - Math.abs(fv - cy) / 0.11) && Math.abs(fv - cy) < 0.11;
    const crown = tier(-0.06, 0.26) || tier(0.1, 0.2) || tier(0.25, 0.13);
    if (trunk) return C.brn;
    if (crown) return Math.abs(fu) < 0.03 ? C.brn : ((iu + iv) & 1) ? C.och : C.ivo;
    if (Math.hypot(Math.abs(fu) - 0.26, fv + 0.28) < 0.06) return C.red;
    return bg;
  }
  // v === 3: faded rust field with three lozenge medallions along the length, indigo border
  if (d < 0.05) return C.ind;
  if (d < 0.13) { const along = (1 - ax < 1 - ay) ? Y : X, t = (d - 0.05) / 0.08, m = Math.abs(((along * 5 + 20) % 1) - 0.5); return Math.abs(t - 0.5) + m < 0.35 ? C.och : C.ind2; }
  if (d < 0.15) return C.ivo;
  for (const cy of [-0.55, 0, 0.55]) {
    const lz = Math.abs(X) / 0.5 + Math.abs(Y - cy) / 0.26;
    if (lz < 1) return lz < 0.35 ? C.ind : lz < 0.5 ? C.ivo : lz < 0.88 ? C.red2 : C.och;
  }
  const gu = (X + 1) * 9, gv = (Y + 1) * 9, fu = gu - Math.floor(gu) - 0.5, fv = gv - Math.floor(gv) - 0.5;
  if (Math.abs(fu) + Math.abs(fv) < 0.12) return C.sand;
  return C.rust;
}

/** Rug atlas: 2 x 2 design variants (the cloth shader picks one per rug and varies hue / fade). */
export function rug(q) {
  const n = texSize(1024, q), w = n * 2, h = n * 2;
  const rng = rngFor('rug');
  const fine = fbm(w, h, Math.round(w / 4), rng, { octaves: 2 });
  const pileD = fbm(w, h, Math.round(w / 8), rng, { octaves: 2, ay: 6 });     // pile lay (fibre direction)
  const wearF = fbm(w, h, 8, rng, { octaves: 5, gain: 0.6 });
  const abrash = fbm(w, h, 4, rng, { octaves: 3, ay: 0.15 });
  const dirt = fbm(w, h, 12, rng, { octaves: 4 });
  const fray = fbm(w, h, Math.round(w / 16), rng, { octaves: 2 });
  const s = surface(w, h);
  const knot = Math.max(1, 2 * n / 1024);
  for (let y = 0, o = 0; y < h; y++) {
    const cy = Math.floor(y / n), ly = y - cy * n;
    const Y = (ly + 0.5) / n * 2 - 1;
    for (let x = 0; x < w; x++, o++) {
      const cx = Math.floor(x / n), lx = x - cx * n, v = cy * 2 + cx;
      const X = (lx + 0.5) / n * 2 - 1;
      const ax = Math.abs(X), ay = Math.abs(Y);
      // fringe: warp threads at the short ends (Y = +-1), ragged, unpiled
      const fr = ay > 0.975 + 0.012 * fray[o];
      const d = Math.min(1 - ax, (1 - ay) - 0.025);
      let c = fr ? mix3(RCOL.fringe, RCOL.warp, clamp01(0.5 + fray[o])) : rugDesign(v, X, Y, ax, ay, Math.max(0, d));
      const kx = Math.floor(x / knot), ky = Math.floor(y / knot);
      const kn = hash2(kx, ky, 7);
      const wv = clamp01((wearF[o] * 0.5 + 0.5) * 1.4 - 0.5 + (1 - Math.max(ax, ay)) * 0.25);
      let k = (0.88 + 0.18 * kn) * (1 + 0.06 * abrash[o]) * (1 + 0.08 * fine[o]) * (1 + 0.06 * pileD[o]);
      if (fr) {
        const th = Math.abs(Math.sin((lx + 0.5) * Math.PI / Math.max(1.5, 3 * n / 1024)));
        k = 0.75 + 0.35 * th;
        s.H[o] = 0.0005 * th; s.Ro[o] = 0.95;
      } else {
        if (wv > 0.4) { const t = sstep(0.4, 0.8, wv); c = mix3(c, mix3(c, RCOL.warp, 0.6), t * 0.75); }
        const lum = (c[0] + c[1] + c[2]) / 3, ds = 0.15 + 0.2 * clamp01(abrash[o] + 0.3);
        c = [lerp(c[0], lum, ds), lerp(c[1], lum, ds), lerp(c[2], lum, ds)];
        // grime collects along the edges and in patches; frayed, flattened selvedge
        const edge = 1 - sstep(0.0, 0.09, d);
        k *= 1 - 0.22 * edge * clamp01(0.5 + dirt[o]) - 0.12 * clamp01((dirt[o] - 0.2) * 2);
        s.H[o] = 0.0009 * kn * (1 - wv * 0.6) * (1 - 0.6 * edge) + 0.0004 * fine[o] + 0.0003 * pileD[o];
        s.Ro[o] = clamp(0.88 + 0.06 * fine[o] - 0.05 * wv, 0.6, 1);
      }
      s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k;
    }
  }
  const r = pack(s, { tileX: 4, tileY: 4, aoRadii: [0.004, 0.012], aoWeights: [60, 20], aoAlbedo: 0.4 });
  r.mips = atlasMips(r, n, 2, 2, false);
  return r;
}

// ------------------------------------------------------------------ velvet
export function velvet(q) {
  const N = texSize(512, q), w = N, h = N;
  const rng = rngFor('velvet');
  const crush = fbm(w, h, 4, rng, { octaves: 5, ay: 1.6 });
  const crush2 = fbm(w, h, 9, rng, { octaves: 4 });
  const fine = fbm(w, h, Math.round(N / 3), rng, { octaves: 1 });
  const base = hex('#4a1a3a'), dk = hex('#2c0c22');
  const s = surface(w, h);
  for (let o = 0; o < w * h; o++) {
    const cr = crush[o] * 0.7 + crush2[o] * 0.3;
    const c = mix3(base, dk, clamp01(0.5 + cr * 0.9));
    const k = 1 + 0.05 * fine[o];
    s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k;
    s.H[o] = 0.0015 * cr + 0.00008 * fine[o];
    s.Ro[o] = 0.9 + 0.05 * fine[o];
  }
  return pack(s, { tileX: 0.6, aoRadii: [0.004, 0.02], aoWeights: [30, 10], aoAlbedo: 0.2 });
}

// ---------------------------------------------------------- leather (spine)
export function leather(q) {
  const w = texSize(256, q), h = texSize(512, q);
  const rng = rngFor('leather');
  const W = 0.05, Hm = 0.26, px = W / w;
  const grain = voronoi(w, h, Math.round(w / 3.5), Math.round(h / 3.5), rng, 0.9);
  const wr = fbm(w, h, 6, rng, { octaves: 4 });
  const fine = fbm(w, h, Math.round(w / 4), rng, { octaves: 2 });
  const giltWear = fbm(w, h, 16, rng, { octaves: 3 });
  const leatherC = hex('#8a5a3e'), leatherD = hex('#5e3a26'), gold = hex('#e2b765'), label = hex('#3a2418');
  const bands = [0.17, 0.35, 0.53, 0.71];
  const s = surface(w, h);
  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++, o++) {
      const u = (x + 0.5) / w;
      let H = -0.00015 * (1 - grain.f1[o]) + 0.00025 * wr[o];
      let c = mix3(leatherC, leatherD, clamp01(0.5 + wr[o] * 0.8 + fine[o] * 0.2));
      let me = 0, ro = 0.55 + 0.08 * fine[o];
      // raised bands
      let gilt = 0;
      for (const b of bands) {
        const d = Math.abs(v - b);
        H += 0.0012 * Math.exp(-(d * d) / (2 * 0.012 * 0.012));
        if (Math.abs(d - 0.028) < 0.004) gilt = 1;
      }
      // label panel with gilt border and pseudo-title
      const inLabel = v > 0.76 && v < 0.9;
      if (inLabel) {
        c = mix3(c, label, 0.75);
        if (Math.abs(v - 0.765) < 0.003 || Math.abs(v - 0.895) < 0.003) gilt = 1;
        const row = (v - 0.79) / 0.04;
        if (row > 0 && row < 2.3 && (row % 1) < 0.55) {
          const gi = Math.floor((u - 0.18) / 0.075);
          if (u > 0.18 && u < 0.82 && hash2(gi, Math.floor(row), 3) > 0.25 && ((u - 0.18) / 0.075 % 1) < 0.7) gilt = 1;
        }
      }
      // fleurons in the panels between bands
      for (let i = 0; i < bands.length - 1; i++) {
        const cv = (bands[i] + bands[i + 1]) / 2;
        const dx = (u - 0.5) * W, dy = (v - cv) * Hm;
        const r = Math.abs(dx) + Math.abs(dy) * 0.8;
        if (r < 0.0055 && r > 0.0035) gilt = 1;
        if (Math.hypot(dx, dy) < 0.0012) gilt = 1;
        for (const sgn of [-1, 1]) if (Math.hypot(dx, dy - sgn * 0.009) < 0.0011) gilt = 1;
      }
      // head & tail fillets
      if (Math.abs(v - 0.045) < 0.003 || Math.abs(v - 0.955) < 0.003) gilt = 1;
      if (gilt) {
        const keep = (giltWear[o] * 0.5 + 0.5) < 0.78 ? 1 : 0.2;
        c = mix3(c, gold, keep); me = keep; ro = lerp(ro, 0.32, keep); H -= 0.0002;
      }
      // scuffed head/tail and rubbed spine edges
      const scuff = Math.max(1 - sstep(0.0, 0.035, Math.min(v, 1 - v)), 1 - sstep(0.0, 0.08, Math.min(u, 1 - u)));
      if (scuff > 0 && me < 0.5) { c = mix3(c, mix3(c, hex('#b08a6a'), 0.5), scuff * clamp01(0.5 + fine[o])); ro += 0.2 * scuff; }
      s.H[o] = H; s.R[o] = c[0]; s.G[o] = c[1]; s.B[o] = c[2]; s.Me[o] = me; s.Ro[o] = clamp(ro, 0.2, 1);
    }
  }
  return pack(s, { tileX: W, tileY: Hm, aoRadii: [0.0004, 0.002], aoWeights: [200, 60], aoAlbedo: 0.3 });
}

// --------------------------------------------------------------- parchment
export function parchment(q) {
  const N = texSize(512, q), w = N, h = N;
  const rng = rngFor('parchment');
  const W = 0.3;
  const mott = fbm(w, h, 4, rng, { octaves: 6, gain: 0.6 });
  const fine = fbm(w, h, Math.round(N / 4), rng, { octaves: 2 });
  const cockle = fbm(w, h, 3, rng, { octaves: 3 });
  const fib = new Float32Array(w * h);
  for (let k = 0; k < 900; k++) { const x = rng.next() * w, y = rng.next() * h, a = rng.next() * TAU, L = 4 + rng.next() * 14; stroke(fib, w, h, x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, 0.35, 0.5 + rng.next() * 0.5, 'max'); }
  const fox = dots(w, h, 40, 1, 6 * N / 512, 'fox');
  const ink = new Float32Array(w * h), rub = new Float32Array(w * h);
  const sc = N / 512;
  // two columns of pseudo-script (original glyph strokes)
  for (let col = 0; col < 2; col++) {
    const x0 = (col ? 0.53 : 0.1) * w, x1 = (col ? 0.9 : 0.47) * w;
    let first = true;
    for (let line = 0; line < 22; line++) {
      const yb = h * 0.88 - line * 15.5 * sc;
      if (yb < h * 0.1) break;
      let x = x0 + (first ? 26 * sc : 0);
      const end = x1 - rng.next() * 30 * sc * (line % 6 === 5 ? 4 : 0.3);
      while (x < end) {
        const gw = (4 + rng.next() * 4) * sc;
        const ns = 2 + Math.floor(rng.next() * 3);
        for (let k = 0; k < ns; k++) {
          const ax = x + rng.next() * gw, ay = yb + rng.next() * 7 * sc;
          const bx = ax + (rng.next() - 0.5) * 4 * sc, by = ay + (rng.next() - 0.6) * 9 * sc;
          stroke(ink, w, h, ax, ay, bx, by, 0.55 * sc, 0.9, 'max');
        }
        x += gw + 1.5 * sc + (rng.next() < 0.18 ? 5 * sc : 0);
      }
      if (first) {
        // rubricated initial: a red knot-like glyph
        const cx = x0 + 10 * sc, cy = yb + 2 * sc;
        for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; stroke(rub, w, h, cx + Math.cos(a) * 7 * sc, cy + Math.sin(a) * 9 * sc, cx + Math.cos(a + 2.5) * 7 * sc, cy + Math.sin(a + 2.5) * 9 * sc, 1.1 * sc, 1, 'max'); }
        first = false;
      }
    }
  }
  const base = hex('#d9caa6'), dark = hex('#b49a6c'), inkC = hex('#2e2014'), rubC = hex('#8e2418'), foxC = hex('#9a7046');
  const s = surface(w, h);
  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++, o++) {
      const u = (x + 0.5) / w;
      const edge = Math.min(u, 1 - u, v, 1 - v);
      let c = mix3(base, dark, clamp01(0.35 + mott[o] * 0.7) * 0.7 + (1 - sstep(0, 0.08, edge)) * 0.5);
      c = mix3(c, foxC, fox[o] * 0.45);
      c = mix3(c, mix3(c, [1, 0.97, 0.9], 0.5), fib[o] * 0.25);
      const ik = ink[o] * (0.75 + 0.25 * fine[o]);
      c = mix3(c, inkC, ik * 0.85);
      c = mix3(c, rubC, rub[o] * 0.85);
      const k = 1 + 0.04 * fine[o];
      s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k;
      s.H[o] = 0.0008 * cockle[o] + 0.00004 * fib[o] + 0.00003 * fine[o];
      s.Ro[o] = 0.82 + 0.06 * fine[o] - 0.15 * ik;
    }
  }
  return pack(s, { tileX: W, aoRadii: [0.002, 0.01], aoWeights: [20, 5], aoAlbedo: 0.1 });
}
