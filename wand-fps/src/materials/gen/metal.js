// Metals: hammered wrought iron with rust, aged brass with patina, gold leaf.
import { rngFor, texSize, fbm, voronoi, dots, stroke, surface, pack, boxBlur, clamp01, clamp, lerp, sstep, hex, mix3, TAU } from './lib.js';

function scratches(w, h, count, rng, lenPx) {
  const f = new Float32Array(w * h);
  for (let k = 0; k < count; k++) {
    const x = rng.next() * w, y = rng.next() * h, a = rng.next() * TAU, L = lenPx * (0.3 + rng.next());
    stroke(f, w, h, x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, 0.45 + rng.next() * 0.4, 0.4 + 0.6 * rng.next(), 'max');
  }
  return f;
}

export function iron(q, p = {}) {
  const P = { seed: 'iron', size: 512, tile: 1.2, ...p };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('iron:' + P.seed);
  const vor = voronoi(w, h, Math.round(T / 0.028), Math.round(T / 0.028), rng, 0.9);
  const mid = fbm(w, h, 6, rng, { octaves: 6, gain: 0.55 });
  const fine = fbm(w, h, Math.round(N / 5), rng, { octaves: 2 });
  const rustM = fbm(w, h, 5, rng, { octaves: 6, gain: 0.6 });
  const scr = scratches(w, h, 90, rng, 0.05 / px);
  const metal = hex('#76767a'), metalHi = hex('#a2a2a5'), scale = hex('#38373a');
  const rust = hex('#7a3f1f'), rustD = hex('#4a2614'), rustL = hex('#9b5a2c');
  const s = surface(w, h);
  for (let o = 0; o < w * h; o++) {
    const dimple = vor.f1[o];
    let H = -0.0017 * (1 - dimple * dimple) + 0.0006 * mid[o] + 0.0001 * fine[o];
    const ridge = 1 - sstep(0.0, 0.08, vor.edge[o]);     // hammer facet ridges catch light
    let c = mix3(scale, metal, clamp01(0.45 + 0.5 * mid[o] + 0.4 * ridge));
    c = mix3(c, metalHi, clamp01(scr[o] * 0.8 + ridge * 0.2));
    let me = 0.85, ro = 0.48 + 0.12 * (1 - ridge) + 0.08 * fine[o] - 0.15 * scr[o];
    // rust in hollows and blotches
    const rv = rustM[o] * 0.5 + 0.5 + (1 - ridge) * 0.08 - dimple * 0.05;
    const ra = sstep(0.56, 0.66, rv);
    if (ra > 0) {
      const rc = mix3(mix3(rustD, rust, clamp01(fine[o] + 0.5)), rustL, clamp01(mid[o] * 1.5));
      c = mix3(c, rc, ra); me = lerp(me, 0, ra); ro = lerp(ro, 0.88, ra);
      H += 0.0004 * ra * (fine[o] + 0.5);
    }
    s.H[o] = H; s.R[o] = c[0]; s.G[o] = c[1]; s.B[o] = c[2]; s.Me[o] = me; s.Ro[o] = clamp(ro, 0.25, 1);
  }
  return pack(s, { tileX: T, aoRadii: [0.003, 0.012], aoWeights: [60, 15], aoAlbedo: 0.3 });
}

export function brass(q, p = {}) {
  const P = { seed: 'brass', size: 512, tile: 1, ...p };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('brass:' + P.seed);
  const mid = fbm(w, h, 5, rng, { octaves: 6, gain: 0.55 });
  const fine = fbm(w, h, Math.round(N / 5), rng, { octaves: 2 });
  const tarn = fbm(w, h, 4, rng, { octaves: 6, gain: 0.6 });
  const verd = fbm(w, h, 9, rng, { octaves: 5, gain: 0.6 });
  const vor = voronoi(w, h, Math.round(T / 0.06), Math.round(T / 0.06), rng, 0.9);
  const scr = scratches(w, h, 140, rng, 0.04 / px);
  const pol = hex('#d9b878'), aged = hex('#9c7a45'), dark = hex('#4a3820'), vg = hex('#5d8a74'), vgl = hex('#86ab92');
  const s = surface(w, h);
  for (let o = 0; o < w * h; o++) {
    const tv = tarn[o] * 0.5 + 0.5;
    let c = mix3(pol, aged, sstep(0.25, 0.75, tv) * 0.75);
    c = mix3(c, dark, sstep(0.68, 0.95, tv) * 0.45);
    let ro = lerp(0.22, 0.48, sstep(0.3, 0.8, tv)) + 0.05 * fine[o] - 0.1 * scr[o];
    c = mix3(c, pol, scr[o] * 0.5);
    let me = 1;
    let H = -0.0005 * (1 - vor.f1[o] * vor.f1[o]) + 0.0002 * mid[o] + 0.00005 * fine[o] - 0.00004 * scr[o];
    const va = sstep(0.7, 0.8, verd[o] * 0.5 + 0.5 + 0.15 * (tv - 0.5));
    if (va > 0) { c = mix3(c, mix3(vg, vgl, clamp01(fine[o] + 0.5)), va); me = lerp(1, 0, va); ro = lerp(ro, 0.85, va); H += 0.0003 * va; }
    s.H[o] = H; s.R[o] = c[0]; s.G[o] = c[1]; s.B[o] = c[2]; s.Me[o] = me; s.Ro[o] = clamp(ro, 0.15, 1);
  }
  return pack(s, { tileX: T, aoRadii: [0.003, 0.012], aoWeights: [40, 10], aoAlbedo: 0.2 });
}

export function goldLeaf(q, p = {}) {
  const P = { seed: 'gold', size: 512, tile: 0.8, leaf: 0.085, ...p };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('gold:' + P.seed);
  const mid = fbm(w, h, 5, rng, { octaves: 5 });
  const fine = fbm(w, h, Math.round(N / 4), rng, { octaves: 2 });
  const wear = fbm(w, h, 6, rng, { octaves: 6, gain: 0.6 });
  const crk = voronoi(w, h, Math.round(T / 0.012), Math.round(T / 0.012), rng, 0.9);
  const gold = hex('#f0c870'), goldD = hex('#c79a48'), bole = hex('#7a2e1c'), gesso = hex('#d8cfbb');
  const nL = Math.max(1, Math.round(T / P.leaf));
  const s = surface(w, h);
  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) / h * nL;
    const row = Math.floor(v), off = (row % 2) * 0.37;
    for (let x = 0; x < w; x++, o++) {
      const u = (x + 0.5) / w * nL + off;
      const fu = u - Math.floor(u), fv = v - row;
      const seam = Math.min(fu, 1 - fu, fv, 1 - fv) * T / nL;
      const sm = 1 - sstep(0.0005, 0.0018, seam);
      const cr = 1 - sstep(0.0, 0.035, crk.edge[o]);
      let c = mix3(gold, goldD, clamp01(0.4 + 0.6 * mid[o] + sm * 0.4));
      let ro = 0.2 + 0.06 * fine[o] + 0.1 * sm + 0.2 * cr;
      let me = 1, H = 0.0001 * mid[o] + 0.00012 * sm - 0.0002 * cr;
      c = mix3(c, goldD, cr * 0.6);
      const wv = wear[o] * 0.5 + 0.5 + 0.05 * fine[o];
      const wa = sstep(0.68, 0.72, wv);
      if (wa > 0) {
        const deep = sstep(0.8, 0.86, wv);
        c = mix3(bole, gesso, deep); c = mix3(gold, c, wa); me = 1 - wa; ro = lerp(ro, 0.7, wa); H -= 0.00025 * wa;
      }
      s.H[o] = H; s.R[o] = c[0]; s.G[o] = c[1]; s.B[o] = c[2]; s.Me[o] = me; s.Ro[o] = clamp(ro, 0.12, 1);
    }
  }
  return pack(s, { tileX: T, aoRadii: [0.002, 0.008], aoWeights: [40, 10], aoAlbedo: 0.2 });
}
