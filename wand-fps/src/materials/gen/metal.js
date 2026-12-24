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
  const mid = fbm(w, h, 6, rng, { octaves: 6, gain: 0.55 });
  const fine = fbm(w, h, Math.round(N / 5), rng, { octaves: 2 });
  const expo = fbm(w, h, 3, rng, { octaves: 5, gain: 0.55 });                        // weathering exposure
  const pitN = fbm(w, h, Math.max(8, Math.round(N / 10)), rng, { octaves: 3, gain: 0.6 }); // pitting
  const streak = fbm(w, h, 10, rng, { octaves: 4, ay: 9 });                          // vertical rust runs
  // hammer work: sparse soft dents (no cell pattern)
  const dent = boxBlur(dots(w, h, Math.round(T * T * 260), 2 * N / 512, 6 * N / 512, 'irondent' + P.seed), w, h, Math.max(1, 2 * N / 512), 1);
  const scr = scratches(w, h, 90, rng, 0.05 / px);
  const pitD = dots(w, h, Math.round(N * N * 0.004), 0.5, 1.4 * N / 512, 'ironpits' + P.seed);
  const s = surface(w, h);
  for (let o = 0; o < w * h; o++) s.H[o] = 0.0012 * mid[o] + 0.0002 * fine[o] - 0.0009 * dent[o];
  const blurH = boxBlur(s.H, w, h, Math.max(1, 0.008 / px), 2);
  const bare = hex('#77777b'), bareHi = hex('#9a9a9e'), scale = hex('#3b3a3d');
  const rustD = hex('#3f2416'), rust = hex('#6e381b'), rustM = hex('#7f4421'), rustL = hex('#94592b');
  for (let o = 0; o < w * h; o++) {
    const cav = clamp01((blurH[o] - s.H[o]) * 900);          // hollows (0..1)
    const prou = clamp01((s.H[o] - blurH[o]) * 900);         // proud high points / edges
    const ex = expo[o] * 0.5 + 0.5, pt = pitN[o] * 0.5 + 0.5;
    // mill scale and bare metal: high points rubbed bright
    let c = mix3(scale, bare, clamp01(0.4 + 0.6 * mid[o] + 0.6 * prou));
    c = mix3(c, bareHi, clamp01(scr[o] * 0.8 + prou * 0.35));
    let me = lerp(0.6, 0.95, clamp01(0.4 + 0.6 * mid[o] + prou)), ro = 0.5 - 0.12 * prou + 0.08 * fine[o] - 0.12 * scr[o];
    // rust = exposure x pitting x cavity (never on rubbed high points)
    const rv = 0.55 * ex + 0.28 * pt + 0.35 * cav + 0.08 * mid[o] - 0.45 * prou - 0.25 * scr[o];
    const ra = sstep(0.42, 0.55, rv);
    const st = sstep(0.6, 0.8, streak[o] * 0.5 + 0.5) * sstep(0.35, 0.6, ex) * (1 - ra);
    let H = s.H[o];
    if (ra > 0 || st > 0) {
      let rc = mix3(rust, rustM, clamp01(fine[o] + 0.5));
      rc = mix3(rc, rustL, clamp01((pt - 0.55) * 3));
      rc = mix3(rc, rustD, clamp01(cav * 1.4 + pitD[o] * 0.8));
      const a = clamp01(ra + st * 0.55);
      c = mix3(c, rc, a); me = lerp(me, 0, a); ro = lerp(ro, 0.85 + 0.1 * clamp01(fine[o] + 0.5), a);
      H += ra * (0.00025 * (fine[o] + 0.6) - 0.0004 * pitD[o]);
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
