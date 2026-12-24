// Wood: boards / planks with grain along V (texture up). Used triplanar, so
// vertical faces get vertical grain and floors get grain along world Z.
import { rngFor, texSize, fbm, voronoi, dots, surface, pack, clamp01, clamp, lerp, sstep, hex, mix3, wrapi, TAU } from './lib.js';

export function boards(q, p = {}) {
  const P = {
    seed: 'wood', size: 512, tileX: 1, tileY: 2,
    early: '#5a3d26', late: '#2e1d12', pore: '#1c120b', ray: 0,
    plankW: [0.16, 0.24], plankL: null,   // null = planks run the full tile height
    gap: 0.0025, groove: 0, ringPx: 0.012, ringWarp: 2.2, knots: 2,
    rough: 0.55, wear: 0, gouge: 0, nails: 0, weather: 0, ...p,
  };
  const w = texSize(P.size, q), h = texSize(P.size * (P.tileY / P.tileX), q);
  const TX = P.tileX, TY = P.tileY, pxX = TX / w, pxY = TY / h;
  const rng = rngFor('wood:' + P.seed);
  // plank columns
  const cols = []; let x = 0;
  while (x < TX - (P.plankW[0] + P.plankW[1]) * 0.5) { const W = lerp(P.plankW[0], P.plankW[1], rng.next()); cols.push({ x0: x, W }); x += W; }
  if (!cols.length) cols.push({ x0: 0, W: TX });
  const kx = TX / x; for (const c of cols) { c.x0 *= kx; c.W *= kx; }
  for (const c of cols) {
    c.segs = [];
    if (P.plankL) {
      let y = rng.next() * TY; const start = y; let acc = 0;
      while (acc < TY - (P.plankL[0] + P.plankL[1]) * 0.5) { const L = lerp(P.plankL[0], P.plankL[1], rng.next()); c.segs.push({ y0: wrapi((y - start) / TY, 1) * TY, L }); y += L; acc += L; }
      const kk = TY / acc; let yy = 0; for (const sg of c.segs) { sg.L *= kk; sg.y0 = yy; yy += sg.L; }
      c.yoff = rng.next() * TY;
    } else { c.segs.push({ y0: 0, L: TY }); c.yoff = 0; }
    for (const sg of c.segs) {
      sg.tone = lerp(0.82, 1.12, rng.next()); sg.hue = lerp(-0.04, 0.04, rng.next());
      sg.goff = rng.next() * 50; sg.ring = P.ringPx * lerp(0.7, 1.4, rng.next());
      sg.cup = lerp(0.0005, 0.0015, rng.next()); sg.ro = lerp(-0.06, 0.06, rng.next());
      // flat-sawn boards show cathedral arches: ring radius from a pith axis
      // that drifts in depth along the board (periodic so the tile wraps)
      sg.flat = rng.next() < 0.82; sg.cx = lerp(-0.25, 1.25, rng.next()) * c.W;
      sg.d0 = lerp(0.015, 0.06, rng.next()); sg.dA = lerp(0.012, 0.035, rng.next()); sg.ph = rng.next() * TAU;
      // 0-2 knots that belong to this board (rings bend around them)
      sg.kn = [];
      const nk = P.knots ? Math.floor(rng.next() * 2.6) : 0;
      for (let k = 0; k < nk; k++) sg.kn.push({ x: lerp(0.2, 0.8, rng.next()) * c.W, y: rng.next() * sg.L, r: lerp(0.008, 0.022, rng.next()) * (P.knots > 1 ? 1.2 : 1) });
    }
  }
  const colLut = new Int16Array(w);
  for (let i = 0; i < w; i++) { const u = (i + 0.5) * pxX; let k = 0; while (k < cols.length - 1 && u >= cols[k].x0 + cols[k].W) k++; colLut[i] = k; }
  const n1 = fbm(w, h, 3, rng, { octaves: 5, ay: 6 });
  const n2 = fbm(w, h, 6, rng, { octaves: 4, ay: 10 });
  const pores = fbm(w, h, Math.round(w / 6), rng, { octaves: 2, ay: 9 });
  const fine = fbm(w, h, Math.round(w / 5), rng, { octaves: 2 });
  const low = fbm(w, h, 2, rng, { octaves: 3 });
  const rays = P.ray ? fbm(w, h, Math.round(w / 12), rng, { octaves: 2, ay: 0.3 }) : null;
  const gv = P.gouge ? voronoi(w, h, Math.max(2, Math.round(TX / 0.05)), Math.max(2, Math.round(TY / 0.11)), rng, 0.8) : null;
  const E = hex(P.early), L = hex(P.late), PO = hex(P.pore), grey = hex('#6f6a62');
  const s = surface(w, h);
  for (let yy = 0, o = 0; yy < h; yy++) {
    const v = (yy + 0.5) * pxY;
    for (let xx = 0; xx < w; xx++, o++) {
      const c = cols[colLut[xx]];
      const u = (xx + 0.5) * pxX;
      const lu = u - c.x0;
      const vv = wrapi((v - c.yoff) / TY, 1) * TY;
      let si = 0; while (si < c.segs.length - 1 && vv >= c.segs[si].y0 + c.segs[si].L) si++;
      const sg = c.segs[si];
      const lv = vv - sg.y0;
      const edgeU = Math.min(lu, c.W - lu), edgeV = P.plankL ? Math.min(lv, sg.L - lv) : 1e9;
      const edge = Math.min(edgeU, edgeV);
      // growth rings: warped stripes along V; knots bend them
      let rc;
      if (sg.flat) {
        const dd = sg.d0 + sg.dA * (1 + Math.sin(TAU * lv / (P.plankL ? sg.L * 1.3 : TY) + sg.ph)) + n1[o] * 0.006;
        const ex = lu - sg.cx + n1[o] * 0.012;
        rc = Math.sqrt(dd * dd + ex * ex) / sg.ring + n2[o] * P.ringWarp * 0.35 + sg.goff;
      } else rc = (lu + n1[o] * 0.03 + sg.goff) / sg.ring + n2[o] * P.ringWarp;
      let knotCore = 0;
      for (const kn of sg.kn) {
        const dx = lu - kn.x; let dy = lv - kn.y;
        if (!P.plankL) { if (dy > TY / 2) dy -= TY; if (dy < -TY / 2) dy += TY; }
        const d2 = (dx * dx + dy * dy * 0.22) / (kn.r * kn.r);
        if (d2 < 40) rc += 4 / (1 + d2) * (dx > 0 ? 1 : -1) + (d2 < 1 ? Math.sqrt(dx * dx + dy * dy) / kn.r * 2.5 : 0);
        knotCore = Math.max(knotCore, 1 - sstep(0.5, 1.1, d2));
      }
      const f = rc - Math.floor(rc);
      const late = sstep(0.3, 0.82, f) * (1 - sstep(0.88, 1.0, f));
      let col = mix3(E, L, late * 0.72 + 0.12 * (low[o] * 0.5 + 0.5));
      const po = clamp01((pores[o] - 0.35) * 3);
      col = mix3(col, PO, po * 0.32);
      col = mix3(col, PO, knotCore * 0.75);
      let k = sg.tone * (1 + 0.05 * fine[o]);
      // rubbed, lighter arrises along the board edges; darker end grain at board ends
      k *= 1 + 0.1 * (1 - sstep(0.002, 0.012, edgeU));
      if (P.plankL) k *= 1 - 0.14 * (1 - sstep(0.0, 0.03, edgeV));
      let H = 0.0003 * late - 0.0004 * po + 0.00015 * fine[o];
      if (rays) { const ry = clamp01((rays[o] - 0.45) * 4); col = mix3(col, mix3(E, [1, 0.9, 0.75], 0.25), ry * 0.6); }
      // cupping & edge bevel
      const cu = (lu / c.W - 0.5) * 2;
      H += sg.cup * (1 - cu * cu);
      H -= 0.0012 * (1 - sstep(0, 0.004, edge));
      let ro = P.rough + sg.ro + 0.08 * po + 0.04 * fine[o];
      if (gv) {
        const g = 1 - gv.f1[o] * gv.f1[o] * 1.6;
        H -= 0.0012 * clamp01(g); k *= 1 - 0.06 * clamp01(-g + 0.6);
      }
      if (P.wear) {
        const wr = clamp01((low[o] * 0.5 + 0.5) * 1.2 - 0.25) * P.wear * sstep(0.01, 0.05, edgeU);
        k *= 1 + 0.12 * wr; ro += 0.18 * wr;
      }
      if (P.weather) {
        const wt = clamp01(0.4 + 0.6 * low[o] + 0.3 * po) * P.weather;
        col = mix3(col, grey, wt * 0.35); ro += 0.15 * wt; H += 0.0003 * late * wt;
      }
      // board gaps / V grooves
      const gw = P.gap + (P.groove ? 0.003 : 0);
      if (edge < gw) { H -= P.groove ? 0.004 * (1 - edge / gw) : 0.003; k *= 0.35; ro = 0.85; }
      // nail heads near plank ends
      if (P.nails && P.plankL) {
        const nd1 = Math.hypot(lu - c.W * 0.25, Math.min(lv, sg.L - lv) - 0.035), nd2 = Math.hypot(lu - c.W * 0.75, Math.min(lv, sg.L - lv) - 0.035);
        const nd = Math.min(nd1, nd2);
        if (nd < 0.006) { col = hex('#2a2826'); k = 1; H = 0.0002; ro = 0.6; s.Me[o] = 0.6; }
        else if (nd < 0.012) { k *= 0.75; }
      }
      s.H[o] = H;
      s.R[o] = col[0] * k * (1 + sg.hue); s.G[o] = col[1] * k; s.B[o] = col[2] * k * (1 - sg.hue);
      s.Ro[o] = clamp(ro, 0.2, 1);
    }
  }
  return pack(s, { tileX: TX, tileY: TY, aoRadii: [0.004, 0.02], aoWeights: [120, 30], aoAlbedo: 0.4 });
}
