// Stone surfaces: coursed ashlar, flagstones, cobbles, marble checker,
// dressed trim / column / statue stone, roof slate, lime plaster.
import {
  rngFor, texSize, fbm, voronoi, dots, stroke, surface, pack, boxBlur,
  clamp01, clamp, lerp, sstep, hex, mix3, wrapi, TAU, hash2,
} from './lib.js';

/** Precomputed lookups for a running-bond layout: courses of blocks. */
function courseLayout(rng, T, hMin, hMax, lMin, lMax, Nrow, Ncol, px) {
  const courses = [];
  let acc = 0;
  while (acc < T - (hMin + hMax) * 0.5) { const ch = lerp(hMin, hMax, rng.next()); courses.push({ y0: acc, h: ch }); acc += ch; }
  const k = T / acc;
  for (const c of courses) {
    c.y0 *= k; c.h *= k;
    c.off = rng.next() * T;
    c.blocks = [];
    let x = 0;
    while (x < T - (lMin + lMax) * 0.5) { const L = lerp(lMin, lMax, rng.next()); c.blocks.push({ x0: x, L }); x += L; }
    if (!c.blocks.length) c.blocks.push({ x0: 0, L: T });
    const kk = T / (x || T);
    for (const b of c.blocks) { b.x0 *= kk; b.L *= kk; }
    c.lut = new Int16Array(Ncol);
    for (let i = 0; i < Ncol; i++) {
      const xr = wrapi(((i + 0.5) * px - c.off) / T, 1) * T;
      let bi = 0; while (bi < c.blocks.length - 1 && xr >= c.blocks[bi].x0 + c.blocks[bi].L) bi++;
      c.lut[i] = bi;
    }
  }
  const rowC = new Int16Array(Nrow);
  for (let j = 0; j < Nrow; j++) {
    const v = (j + 0.5) * px; let ci = 0;
    while (ci < courses.length - 1 && v >= courses[ci].y0 + courses[ci].h) ci++;
    rowC[j] = ci;
  }
  return { courses, rowC };
}

/** Rounded-rectangle interior distance from the 4 edge distances. */
function rrDist(dl, dr, db, dt, rc) {
  const ex = dl < dr ? dl : dr, ey = db < dt ? db : dt;
  if (ex < rc && ey < rc) { const a = rc - ex, b = rc - ey; return rc - Math.sqrt(a * a + b * b); }
  return ex < ey ? ex : ey;
}

// ------------------------------------------------------------------ ashlar
/** Per-edge chip strengths [left, right, bottom, top]: some edges stay crisp. */
function edgeChips(rng, clean) {
  const ce = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) ce[i] = rng.next() < clean ? 0 : lerp(0.3, 1, rng.next());
  return ce;
}

/** Height range -> 0..1 for the POM channel (T1.a). */
function heightToAlpha(s, lo, hi) {
  const k = 1 / (hi - lo);
  for (let o = 0; o < s.H.length; o++) s.Me[o] = clamp01((s.H[o] - lo) * k);
}

export function ashlar(q, p = {}) {
  const P = {
    seed: 'ashlar', size: 1024, tile: 3.2,
    courseMin: 0.34, courseMax: 0.46, blockMin: 0.55, blockMax: 1.25,
    joint: 0.006, relief: 0.014, bevel: 0.03, chipAmt: 0.12,
    palette: ['#a39a88', '#8f887b', '#ab9d86', '#86817a', '#9a9385', '#a8977c'], mortar: '#958d7e',
    grime: 0.45, lichen: 0.35, tool: 1, rough: 0.84, erosion: 0.6, iron: 0.5,
    vary: 0.17, smooth: 0.4, clean: 0.35, spall: 0.22, crack: 0.14, bedding: 0.3, ...p,
  };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('ashlar:' + P.seed);
  const { courses, rowC } = courseLayout(rng, T, P.courseMin, P.courseMax, P.blockMin, P.blockMax, h, w, px);
  const pal = P.palette.map(hex), mortar = hex(P.mortar);
  const warmC = hex('#b39a72'), coolC = hex('#8e8e8a');
  for (const c of courses) for (const b of c.blocks) {
    // per-block stone: triangular value spread + a few distinct families
    let col = mix3(pal[Math.floor(rng.next() * pal.length)], pal[Math.floor(rng.next() * pal.length)], rng.next() * 0.35);
    let v = 1 + P.vary * (rng.next() + rng.next() - 1);
    const fam = rng.next();
    if (fam < 0.1) v *= 0.86; else if (fam < 0.2) v *= 1.08;
    else if (fam < 0.3) col = mix3(col, warmC, 0.3); else if (fam < 0.38) col = mix3(col, coolC, 0.4);
    const hs = (rng.next() - 0.5) * 0.08;
    b.c = [col[0] * (1 + hs), col[1], col[2] * (1 - hs)];
    b.v = v;
    b.ro = lerp(-0.12, 0.12, rng.next());
    // tooling: 40 % rubbed smooth, else horizontal / vertical / diagonal claw work
    b.tool = 0; b.ca = 1; b.sa = 0;
    if (rng.next() >= P.smooth) {
      const dm = rng.next();
      const ang = (dm < 0.35 ? Math.PI / 2 : dm < 0.6 ? 0 : (dm < 0.8 ? 1 : -1) * lerp(0.6, 0.95, rng.next())) + (rng.next() - 0.5) * 0.12;
      b.ca = Math.cos(ang); b.sa = Math.sin(ang);
      b.tool = P.tool * lerp(0.3, 1, rng.next());
    }
    b.pitch = lerp(0.012, 0.024, rng.next());
    b.dish = lerp(-0.5, 1, rng.next());
    b.tx = lerp(-0.007, 0.007, rng.next()) / b.L; b.ty = lerp(-0.006, 0.006, rng.next()) / c.h;
    b.ero = rng.next();
    b.ce = edgeChips(rng, P.clean);
    b.cox = Math.floor(rng.next() * w); b.coy = Math.floor(rng.next() * h);
    b.sp = rng.next() < P.spall ? { k: Math.floor(rng.next() * 4), R: lerp(0.05, 0.13, rng.next()), d: lerp(0.005, 0.011, rng.next()) } : null;
    b.gx = lerp(-0.08, 0.08, rng.next()); b.gy = lerp(-0.07, 0.07, rng.next());
    b.bed = rng.next() < P.bedding ? lerp(0.5, 1, rng.next()) : 0;
  }
  // sparse hairline cracks, each confined to its block
  const crk = new Float32Array(w * h);
  const crR = rngFor('ashlarcrack:' + P.seed);
  for (const c of courses) for (const b of c.blocks) {
    if (crR.next() >= P.crack) continue;
    const bx0 = (c.off + b.x0) / px, bwp = b.L / px, by0 = c.y0 / px, bhp = c.h / px;
    const fromTop = crR.next() < 0.5;
    let x = bx0 + bwp * lerp(0.15, 0.85, crR.next()), y = fromTop ? by0 + bhp - 1 : by0 + 1;
    let a = (fromTop ? -1 : 1) * Math.PI / 2 + (crR.next() - 0.5) * 1.2;
    const steps = Math.max(3, Math.round(bhp * lerp(0.5, 1.3, crR.next()) / 3));
    const wd = (0.55 + 0.4 * crR.next()) * Math.max(0.6, N / 1024);
    for (let i = 0; i < steps; i++) {
      a += (crR.next() - 0.5) * 0.8;
      const nx = x + Math.cos(a) * 3, ny = y + Math.sin(a) * 3;
      if (ny < by0 + 1 || ny > by0 + bhp - 1 || nx < bx0 + 1 || nx > bx0 + bwp - 1) break;
      stroke(crk, w, h, x, y, nx, ny, wd * (1 - 0.5 * i / steps), 1, 'max');
      x = nx; y = ny;
    }
  }
  const s = surface(w, h);
  const cells = Math.max(4, Math.round(T * 2.5));
  const chip = fbm(w, h, cells * 3, rng, { octaves: 4, gain: 0.5 });
  const mid = fbm(w, h, cells * 2, rng, { octaves: 6, gain: 0.55 });
  const ero = fbm(w, h, cells * 3, rng, { octaves: 5, gain: 0.6 });
  const fine = fbm(w, h, cells * 20, rng, { octaves: 2, gain: 0.6 });
  const streak = fbm(w, h, cells * 5, rng, { octaves: 4, ay: 7 });
  const low = fbm(w, h, Math.max(2, Math.round(T * 0.8)), rng, { octaves: 3 });
  const bedF = fbm(w, h, cells, rng, { octaves: 4, ay: 0.06 });
  const pits = dots(w, h, Math.round(N * N * 0.0005), 0.5, 1.7 * N / 1024, 'ashlarpits' + P.seed);
  dots(w, h, Math.round(N * N * 0.00006), 2 * N / 1024, 5.5 * N / 1024, 'ashlarvugs' + P.seed, pits);
  const lichM = P.lichen ? fbm(w, h, cells * 4, rng, { octaves: 4, gain: 0.6 }) : null;
  const lichC = hex('#9a9c7a'), lichC2 = hex('#b3a36c'), ironC = hex('#8a6a48');
  for (let y = 0, o = 0; y < h; y++) {
    const c = courses[rowC[y]];
    const v = (y + 0.5) * px;
    const db = v - c.y0, dt = c.y0 + c.h - v;
    for (let x = 0; x < w; x++, o++) {
      const bi = c.lut[x], b = c.blocks[bi];
      const u = (x + 0.5) * px;
      const xr = wrapi((u - c.off) / T, 1) * T;
      let dl = xr - b.x0, dr = b.x0 + b.L - xr;
      if (dl < 0) dl += T; if (dr < 0) dr += T;
      const d = rrDist(dl, dr, db, dt, 0.012);
      const co = ((y + b.coy) % h) * w + ((x + b.cox) % w);
      // chip depth from the nearest edge's own strength (some edges stay crisp)
      const ex = dl < dr ? dl : dr, ey = db < dt ? db : dt;
      const cs = ex < ey ? (dl < dr ? b.ce[0] : b.ce[1]) : (db < dt ? b.ce[2] : b.ce[3]);
      const chipD = cs > 0 ? Math.max(0, chip[co] * 0.5 + 0.5 - 0.55) * cs * P.chipAmt * (0.5 + Math.max(0, mid[co] + 0.5)) : 0;
      const e0 = d - P.joint - fine[o] * 0.0007;
      if (e0 <= 0) {
        // recessed, cavity-dark mortar
        const g = fine[o] * 0.5 + 0.5;
        s.H[o] = -0.009 + 0.002 * g + 0.0015 * mid[o];
        const k = 0.6 + 0.25 * g + 0.08 * mid[o];
        s.R[o] = mortar[0] * k; s.G[o] = mortar[1] * k; s.B[o] = mortar[2] * k;
        s.Ro[o] = 0.96;
        continue;
      }
      const e = e0 - chipD;
      if (e <= 0) {
        // broken arris: fresh, lighter fracture sloping down to the joint
        const t = clamp01(e0 / Math.max(chipD, 1e-5));
        s.H[o] = -0.0045 + P.relief * 0.75 * t * t + 0.0012 * mid[co] + 0.0006 * fine[o];
        const k = b.v * (1.08 + 0.06 * fine[o] + 0.04 * mid[co]);
        s.R[o] = b.c[0] * k * 1.02; s.G[o] = b.c[1] * k; s.B[o] = b.c[2] * k * 0.97;
        s.Ro[o] = clamp(P.rough + 0.08 + b.ro * 0.5, 0.4, 1);
        continue;
      }
      const bw = P.bevel * (0.6 + 0.9 * (mid[o] * 0.5 + 0.5));
      const prof = Math.min(1, e / bw), bev = 1 - (1 - prof) * (1 - prof) * (1 - prof);
      const cu = dl - b.L * 0.5, cv = db - c.h * 0.5;
      let H = P.relief * bev + 0.004 * sstep(0, 0.3, e) * b.dish + (cu * b.tx + cv * b.ty) * sstep(0, 0.05, e);
      // claw-tool striations (drafted margin left smooth), broken into strokes
      const marg = sstep(0.025, 0.05, e);
      let toolV = 0;
      if (marg > 0 && b.tool > 0) {
        const ph = (u * b.ca + v * b.sa) / b.pitch + mid[o] * 1.6;
        const sv = 0.5 - 0.5 * Math.cos(TAU * ph);
        const along = (-u * b.sa + v * b.ca) / 0.045 + chip[co] * 1.3;
        const dash = sstep(0.15, 0.4, Math.abs(Math.sin(along * 3.14159 + Math.floor(ph) * 1.7)));
        toolV = sv * sv * dash * b.tool * marg * clamp01(0.4 + 0.9 * (chip[co] + 0.3));
        H -= 0.0011 * toolV;
      }
      // weathering erosion: soft pitted hollows
      const er = sstep(0.1, 0.45, ero[o] * 0.5 + 0.5 - 0.35 + 0.3 * b.ero * P.erosion - 0.15) * P.erosion;
      H -= er * (0.0028 + 0.0012 * fine[o]);
      H += 0.0018 * mid[o] + 0.0005 * fine[o] * (1 + 2 * er) - 0.0026 * pits[o];
      // corner spall: a large shell-shaped break taken out of one corner
      let spm = 0;
      if (b.sp) {
        const sp = b.sp, ca = sp.k & 1 ? dr : dl, cb = sp.k & 2 ? dt : db;
        const r = 0.55 * Math.hypot(ca, cb) + 0.34 * (ca + cb) + (chip[co] * 0.35 + mid[co] * 0.25) * sp.R;
        spm = 1 - sstep(sp.R * 0.82, sp.R * 1.02, r);
        if (spm > 0) {
          const Hs = P.relief + 0.002 - sp.d * (0.45 + 0.55 * clamp01(1 - r / sp.R)) + 0.0016 * mid[co] + 0.0008 * fine[o];
          H = lerp(H, Math.min(H, Hs), spm);
        }
      }
      const cr = crk[o] * sstep(0.004, 0.02, e);
      H -= 0.0025 * cr;
      if (b.bed) H += 0.0004 * b.bed * bedF[o];
      s.H[o] = H;
      // albedo
      let k = b.v * (1 + 0.07 * mid[o] + 0.04 * fine[o]) - 0.13 * pits[o] - 0.08 * er;
      k *= 1 + b.gx * (cu / b.L) * 2 + b.gy * (cv / c.h) * 2;
      if (b.bed) k *= 1 + 0.07 * b.bed * bedF[o];
      k += 0.07 * (1 - prof) - toolV * 0.03;          // lighter worn arrises
      k = lerp(k, b.v * (1.1 + 0.05 * fine[o]), spm * 0.8);
      k *= 1 - 0.45 * cr;
      const st = clamp01((streak[o] * 0.5 + 0.5 - 0.5) * 2.2) * clamp01(0.4 + low[o] * 1.2);
      const top = Math.exp(-dt / 0.2);
      const bottom = Math.exp(-db / 0.12);
      const grime = clamp01(st * (0.3 + 0.7 * top) + clamp01(low[o] * 0.9) * 0.55 + bottom * 0.25) * P.grime * (1 - 0.6 * spm);
      k *= 1 - 0.42 * grime;
      let r = b.c[0] * k, g = b.c[1] * k, bb = b.c[2] * k;
      // iron staining (warm) in streaks
      const iron = clamp01((streak[o] * 0.5 + 0.5 - 0.62) * 4) * clamp01(low[o] + 0.3) * P.iron;
      if (iron > 0) { r = lerp(r, ironC[0] * k, iron * 0.5); g = lerp(g, ironC[1] * k, iron * 0.5); bb = lerp(bb, ironC[2] * k, iron * 0.5); }
      if (lichM) {
        const lm = (lichM[o] * 0.5 + 0.5) + 0.25 * fine[o] - (1 - P.lichen) * 0.4;
        const a = sstep(0.66, 0.72, lm) * marg * (1 - spm);
        if (a > 0) {
          const lc = mix3(lichC, lichC2, clamp01(mid[o] + 0.5));
          const rim = 1 + 0.25 * (1 - sstep(0.72, 0.8, lm));
          r = lerp(r, lc[0] * b.v * rim, a * 0.75); g = lerp(g, lc[1] * b.v * rim, a * 0.75); bb = lerp(bb, lc[2] * b.v * rim, a * 0.75);
          s.H[o] += 0.0007 * a;
        }
      }
      s.R[o] = r; s.G[o] = g; s.B[o] = bb;
      s.Ro[o] = clamp(P.rough + b.ro + 0.05 * mid[o] + 0.1 * pits[o] + spm * 0.06 + er * 0.05 - grime * 0.06 + 0.1 * cr, 0.35, 1);
    }
  }
  return pack(s, { tileX: T, aoRadii: [0.008, 0.035], aoWeights: [90, 26], aoAlbedo: 0.5 });
}

/** Random crack polylines drawn into a field (1 = crack). */
function cracks(f, w, h, count, lenPx, rng, width = 0.8) {
  for (let k = 0; k < count; k++) {
    let x = rng.next() * w, y = rng.next() * h, a = rng.next() * TAU;
    const steps = Math.round(lenPx / 4 * (0.5 + rng.next()));
    for (let i = 0; i < steps; i++) {
      a += (rng.next() - 0.5) * 0.9;
      const nx = x + Math.cos(a) * 4, ny = y + Math.sin(a) * 4;
      stroke(f, w, h, x, y, nx, ny, width * (1 - i / steps * 0.6), 1, 'max');
      if (rng.next() < 0.06) { const b = a + (rng.next() < 0.5 ? -1 : 1) * 0.9; stroke(f, w, h, nx, ny, nx + Math.cos(b) * lenPx * 0.15, ny + Math.sin(b) * lenPx * 0.15, width * 0.5, 0.8, 'max'); }
      x = nx; y = ny;
    }
  }
  return f;
}

// --------------------------------------------------------------- flagstone
export function flagstone(q, p = {}) {
  const P = {
    seed: 'flag', size: 1024, tile: 4, hLo: -0.008, hHi: 0.006,
    palette: ['#77736b', '#6c6a65', '#857d6f', '#64666a', '#8a8478', '#7d7466', '#605f5c'], grout: '#463f36', ...p,
  };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('flag:' + P.seed);
  const { courses, rowC } = courseLayout(rng, T, 0.55, 0.95, 0.55, 1.3, h, w, px);
  const pal = P.palette.map(hex);
  for (const c of courses) for (const b of c.blocks) {
    b.split = rng.next() < 0.35 ? lerp(0.35, 0.65, rng.next()) : 0;
    b.sub = [0, 1].map(() => ({
      c: mix3(pal[Math.floor(rng.next() * pal.length)], pal[Math.floor(rng.next() * pal.length)], rng.next() * 0.5),
      v: 1 + 0.17 * (rng.next() + rng.next() - 1), tx: lerp(-0.003, 0.003, rng.next()), ty: lerp(-0.003, 0.003, rng.next()),
      wear: rng.next(), ro: lerp(0.45, 0.8, rng.next()), ce: edgeChips(rng, 0.7),
      jw: lerp(0.003, 0.006, rng.next()), cox: Math.floor(rng.next() * w), coy: Math.floor(rng.next() * h),
    }));
  }
  const s = surface(w, h);
  const cells = Math.max(4, Math.round(T * 2));
  const mid = fbm(w, h, cells * 2, rng, { octaves: 6, gain: 0.55 });
  const fine = fbm(w, h, cells * 18, rng, { octaves: 2 });
  const low = fbm(w, h, Math.max(2, Math.round(T * 0.75)), rng, { octaves: 3 });
  const chip = fbm(w, h, cells * 4, rng, { octaves: 3 });
  const crack = cracks(new Float32Array(w * h), w, h, 4, 0.5 / px, rng, 0.7 * N / 1024 + 0.3);
  const scr = new Float32Array(w * h);
  for (let k = 0; k < 220; k++) { const x = rng.next() * w, y = rng.next() * h, a = rng.next() * TAU, L = (0.03 + rng.next() * 0.12) / px; stroke(scr, w, h, x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, 0.6, 0.5 + rng.next() * 0.5, 'max'); }
  const pits = dots(w, h, Math.round(N * N * 0.0006), 0.5, 1.6 * N / 1024, 'flagpits' + P.seed);
  const grout = hex(P.grout), grout2 = hex('#5a5144');
  for (let y = 0, o = 0; y < h; y++) {
    const c = courses[rowC[y]];
    const v = (y + 0.5) * px;
    for (let x = 0; x < w; x++, o++) {
      const b = c.blocks[c.lut[x]];
      const u = (x + 0.5) * px;
      const xr = wrapi((u - c.off) / T, 1) * T;
      let dl = xr - b.x0, dr = b.x0 + b.L - xr; if (dl < 0) dl += T; if (dr < 0) dr += T;
      let db = v - c.y0, dt = c.y0 + c.h - v, sb = b.sub[0];
      if (b.split) { const sy = c.h * b.split; if (db < sy) dt = sy - db; else { db -= sy; sb = b.sub[1]; } }
      const d = rrDist(dl, dr, db, dt, 0.015);
      const co = ((y + sb.coy) % h) * w + ((x + sb.cox) % w);
      const ex = dl < dr ? dl : dr, ey = db < dt ? db : dt;
      const cs = ex < ey ? (dl < dr ? sb.ce[0] : sb.ce[1]) : (db < dt ? sb.ce[2] : sb.ce[3]);
      const chipD = cs > 0 ? Math.max(0, chip[co] * 0.5 + 0.5 - 0.5) * cs * 0.09 : 0;
      const e0 = d - sb.jw - fine[o] * 0.0006 - 0.0015 * Math.max(0, mid[co]);
      if (e0 <= 0) {
        // 6-12 mm joints packed with dirt and grit, nearly flush
        const g = fine[o] * 0.5 + 0.5;
        s.H[o] = -0.0045 + 0.0015 * g + 0.0008 * mid[o];
        const k = 0.75 + 0.3 * g;
        const gc = mix3(grout, grout2, clamp01(0.5 + mid[o] * 1.2));
        s.R[o] = gc[0] * k; s.G[o] = gc[1] * k; s.B[o] = gc[2] * k;
        s.Ro[o] = 0.92;
        continue;
      }
      const e = e0 - chipD;
      if (e <= 0) {
        const t = clamp01(e0 / Math.max(chipD, 1e-5));
        s.H[o] = -0.004 + 0.0085 * t * t + 0.0008 * mid[co];
        const k = sb.v * (1.06 + 0.05 * fine[o]);
        s.R[o] = sb.c[0] * k; s.G[o] = sb.c[1] * k; s.B[o] = sb.c[2] * k;
        s.Ro[o] = clamp(sb.ro + 0.12, 0.3, 1);
        continue;
      }
      const bev = 1 - Math.pow(1 - Math.min(1, e / 0.022), 2);
      const cu = dl - (dl + dr) * 0.5, cv = db - (db + dt) * 0.5;
      // traffic wear: a soft dish + polish toward stone centres
      const centre = sstep(0.02, 0.25, e);
      const wear = clamp01(centre * (0.45 + 0.55 * sb.wear) * (0.6 + 0.6 * (low[o] * 0.5 + 0.5)));
      const cr = crack[o];
      let H = 0.0055 * bev + cu * sb.tx * 0.6 + cv * sb.ty * 0.6 + 0.0016 * mid[o] + 0.00035 * fine[o] - 0.0012 * wear;
      H -= 0.0018 * cr + 0.0012 * pits[o] + 0.00015 * scr[o];
      s.H[o] = H;
      let k = sb.v * (1 + 0.1 * mid[o] + 0.03 * fine[o]) - 0.15 * pits[o] - 0.16 * cr;
      k *= 1 - 0.2 * (1 - centre) * clamp01(0.5 + mid[o]);   // grime near joints
      k *= 1 - 0.06 * wear;                                    // polished = slightly darker/richer
      k += 0.05 * scr[o] + 0.05 * (1 - Math.min(1, e / 0.012));
      const sat = 1 + 0.15 * wear;
      const lum = (sb.c[0] + sb.c[1] + sb.c[2]) / 3;
      s.R[o] = (lum + (sb.c[0] - lum) * sat) * k; s.G[o] = (lum + (sb.c[1] - lum) * sat) * k; s.B[o] = (lum + (sb.c[2] - lum) * sat) * k;
      s.Ro[o] = clamp(sb.ro - 0.25 * wear + 0.06 * mid[o] + 0.12 * (1 - centre) + 0.2 * cr + 0.15 * pits[o] + 0.15 * scr[o], 0.16, 1);
    }
  }
  heightToAlpha(s, P.hLo, P.hHi);
  return pack(s, { tileX: T, aoRadii: [0.006, 0.03], aoWeights: [120, 30], aoAlbedo: 0.45 });
}

// ------------------------------------------------------------------ cobble
export function cobble(q, p = {}) {
  const P = { seed: 'cobble', size: 1024, tile: 3, cells: 12, hLo: -0.012, hHi: 0.024, ...p };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('cobble:' + P.seed);
  const C = P.cells, cellM = T / C;
  const wx = fbm(w, h, 5, rng, { octaves: 3 }), wy = fbm(w, h, 5, rng, { octaves: 3 });
  const vor = voronoi(w, h, C, C, rng, 0.75, wx, wy, 0.25);
  const mid = fbm(w, h, 12, rng, { octaves: 5 });
  const fine = fbm(w, h, Math.round(N / 8), rng, { octaves: 2 });
  const low = fbm(w, h, 3, rng, { octaves: 3 });
  const grain = fbm(w, h, Math.round(N / 4), rng, { octaves: 1 });
  const dirtM = fbm(w, h, 16, rng, { octaves: 4 });
  // desaturated grey-brown river stones (chroma kept low), no blue cast
  const pal = ['#74716b', '#6b6863', '#7b766d', '#64615c', '#837f77', '#6e6a64', '#78736b', '#67635d', '#8a857c', '#5e5b57'].map(hex);
  const n = vor.n;
  const st = Array.from({ length: n }, () => ({
    c: pal[Math.floor(rng.next() * pal.length)], v: 1 + 0.17 * (rng.next() + rng.next() - 1),
    top: lerp(0.012, 0.03, rng.next()) * (rng.next() < 0.15 ? 0.45 : 1), tx: lerp(-0.3, 0.3, rng.next()), ty: lerp(-0.3, 0.3, rng.next()),
    flat: lerp(0.55, 0.95, rng.next()), pw: lerp(1.4, 3.6, rng.next()), speck: rng.next(), ro: lerp(-0.1, 0.1, rng.next()),
    R: lerp(0.56, 0.7, rng.next()), sx: lerp(0.82, 1.22, rng.next()),
  }));
  const sand = hex('#665c4f'), sand2 = hex('#5a5246'), mud = hex('#463e34');
  const s = surface(w, h);
  for (let o = 0; o < w * h; o++) {
    const sd = st[vor.id[o]];
    // stone = voronoi cell intersected with an ellipse -> rounded river stones
    const ex = vor.ox[o] * sd.sx, ey = vor.oy[o] / sd.sx;
    const rad = sd.R - Math.sqrt(ex * ex + ey * ey);
    const ea = vor.edge[o], eb = rad + 0.04 * mid[o], kk = 0.05;
    const inner = ea < eb - 0.15 ? ea : eb < ea - 0.15 ? eb : -kk * Math.log(Math.exp(-ea / kk) + Math.exp(-eb / kk));
    const e = inner * cellM - 0.006;
    if (e <= 0) {
      // sand / grit bedding, darker in the 1-2 cm next to each stone
      const g = fine[o] * 0.5 + 0.5;
      const contact = sstep(0.0, 0.016, -e);
      s.H[o] = -0.009 + 0.004 * g + 0.002 * Math.max(0, mid[o]) - 0.002 * (1 - contact);
      const dm = clamp01((dirtM[o] * 0.5 + 0.5 - 0.5) * 3);
      let c = mix3(sand, sand2, clamp01(0.5 + 0.8 * mid[o]));
      c = mix3(c, mud, dm * 0.7);
      const k = (0.85 + 0.3 * g + (grain[o] > 0.55 ? 0.12 : 0)) * lerp(0.8, 1, contact);
      s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k;
      s.Ro[o] = lerp(0.95, 0.7, dm * 0.6);
      continue;
    }
    const r = Math.min(1, e / (cellM * 0.38));
    const prof = 1 - Math.pow(1 - r, sd.pw);
    const top = Math.min(prof, sd.flat + (prof - sd.flat) * 0.3);
    s.H[o] = -0.009 + sd.top * top + 0.004 * (vor.ox[o] * sd.tx + vor.oy[o] * sd.ty) * prof + 0.0014 * mid[o] + 0.0005 * fine[o] + 0.00025 * grain[o];
    const sp = grain[o];
    let k = sd.v * (1 + 0.06 * mid[o]) + (sp > 0.5 ? 0.08 * sd.speck : sp < -0.5 ? -0.08 * sd.speck : 0);
    k *= lerp(0.86, 1.0, prof);
    const worn = prof > sd.flat + 0.02 ? 1 : 0;
    k += 0.05 * worn * clamp01(low[o] + 0.5);
    s.R[o] = sd.c[0] * k; s.G[o] = sd.c[1] * k; s.B[o] = sd.c[2] * k;
    s.Ro[o] = clamp(0.7 + sd.ro + 0.1 * mid[o] - 0.12 * worn + 0.08 * (1 - prof), 0.35, 0.95);
  }
  heightToAlpha(s, P.hLo, P.hHi);
  return pack(s, { tileX: T, aoRadii: [0.008, 0.03], aoWeights: [40, 12], aoAlbedo: 0.2 });
}

// ------------------------------------------------------------------ marble
export function marble(q, p = {}) {
  const P = { seed: 'marble', size: 1024, tile: 2, n: 4, ...p };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N, n = P.n, sq = T / n;
  const rng = rngFor('marble:' + P.seed);
  // vein carriers are smooth low-octave fields (no lightning zig-zag); they are
  // read through rotated, domain-warped lookups and turned into lines of a
  // controlled width with |f| / |grad f| (distance to the zero isoline).
  const w2 = Math.max(16, w >> 1), h2 = Math.max(16, h >> 1);
  const vA = fbm(w2, h2, 3, rng, { octaves: 4, gain: 0.5, ay: 2.2 });
  const vB = fbm(w2, h2, 6, rng, { octaves: 4, gain: 0.5, ay: 1.6 });
  const vC = fbm(w2, h2, 9, rng, { octaves: 3, gain: 0.5, ay: 2.4 });
  const wa = fbm(w2, h2, 3, rng, { octaves: 5, gain: 0.5 }), wb = fbm(w2, h2, 3, rng, { octaves: 5, gain: 0.5 });
  const widN = fbm(w2, h2, 3, rng, { octaves: 3 });
  const presB = fbm(w2, h2, 3, rng, { octaves: 3 });
  const cloud = fbm(w2, h2, 6, rng, { octaves: 6 });
  const hs = w2 / w, mpx = px / hs;      // metres per half-res pixel
  const fine = fbm(w, h, Math.round(N / 6), rng, { octaves: 2 });
  const scuff = new Float32Array(w * h);
  for (let k = 0; k < 160; k++) {
    let x = rng.next() * w, y = rng.next() * h, a = rng.next() * TAU; const L = 8 + rng.next() * 30, rr = 0.5 + rng.next() * 1.2;
    for (let i = 0; i < 5; i++) { a += (rng.next() - 0.5) * 0.6; const nx = x + Math.cos(a) * L / 5, ny = y + Math.sin(a) * L / 5; stroke(scuff, w, h, x, y, nx, ny, rr, 0.6, 'max'); x = nx; y = ny; }
  }
  const scuffB = boxBlur(scuff, w, h, 2, 1);
  const light = { base: hex('#ddd7cc'), b2: hex('#cbc4b8'), vein: hex('#6f6c6a'), halo: hex('#b3aca2'), vein2: hex('#9d978e') };
  const dark = { base: hex('#26302d'), b2: hex('#1d2321'), vein: hex('#c9cdc4'), halo: hex('#4a5a52'), vein2: hex('#6f8478') };
  const slabs = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI;
    slabs.push({ ca: Math.cos(a), sa: Math.sin(a), ox: rng.next() * w, oy: rng.next() * h, tx: lerp(-0.002, 0.002, rng.next()), ty: lerp(-0.002, 0.002, rng.next()), v: 0.94 + rng.next() * 0.1, warp: lerp(30, 70, rng.next()) });
  }
  const grout = hex('#4c4741');
  const s = surface(w, h);
  // vein line from a smooth field: core of half-width hw (m) plus a soft halo
  const line = (f, gx, gy, hw) => {
    const g = Math.sqrt(gx * gx + gy * gy) / mpx + 1e-6;   // field units per metre
    const dist = Math.abs(f) / g;
    return [1 - sstep(hw * 0.55, hw, dist), Math.exp(-dist / (hw * 3.5 + 0.004))];
  };
  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) * px, j = Math.min(n - 1, Math.floor(v / sq)), lv = v - j * sq;
    for (let x = 0; x < w; x++, o++) {
      const u = (x + 0.5) * px, i = Math.min(n - 1, Math.floor(u / sq)), lu = u - i * sq;
      const sl = slabs[j * n + i];
      const d = rrDist(lu, sq - lu, lv, sq - lv, 0.002);
      const e = d - 0.0012 + fine[o] * 0.0002;
      if (e <= 0) {
        s.H[o] = -0.0035; s.R[o] = grout[0]; s.G[o] = grout[1]; s.B[o] = grout[2]; s.Ro[o] = 0.85; continue;
      }
      const isDark = (i + j) % 2 === 1;
      const M = isDark ? dark : light;
      // rotated lookup into the vein fields gives every slab its own cut
      const rx = ((x - w / 2) * sl.ca - (y - h / 2) * sl.sa + sl.ox) * hs, ry = ((x - w / 2) * sl.sa + (y - h / 2) * sl.ca + sl.oy) * hs;
      const qx = rx + sample(wa, w2, h2, rx, ry) * sl.warp * hs, qy = ry + sample(wb, w2, h2, rx, ry) * sl.warp * hs;
      const fa = sample(vA, w2, h2, qx, qy), fax = sample(vA, w2, h2, qx + 1, qy) - sample(vA, w2, h2, qx - 1, qy), fay = sample(vA, w2, h2, qx, qy + 1) - sample(vA, w2, h2, qx, qy - 1);
      const wn = clamp01(sample(widN, w2, h2, rx, ry) * 0.9 + 0.5);
      const [coreA, haloA] = line(fa, fax * 0.5, fay * 0.5, lerp(0.001, 0.0075, wn * wn));
      const fb = sample(vB, w2, h2, qx * 1.3 + 40 * hs, qy * 1.3), fbx = sample(vB, w2, h2, qx * 1.3 + 40 * hs + 1, qy * 1.3) - sample(vB, w2, h2, qx * 1.3 + 40 * hs - 1, qy * 1.3), fby = sample(vB, w2, h2, qx * 1.3 + 40 * hs, qy * 1.3 + 1) - sample(vB, w2, h2, qx * 1.3 + 40 * hs, qy * 1.3 - 1);
      const pv = sample(presB, w2, h2, rx, ry), pb = sstep(-0.2, 0.2, pv), pc = sstep(-0.05, 0.3, -pv);   // secondary veins fade in and out
      const [coreB, haloB] = line(fb, fbx * 0.5 * 1.3, fby * 0.5 * 1.3, 0.0011 + 0.0012 * pb);
      const fc = sample(vC, w2, h2, qx, qy), fcx = sample(vC, w2, h2, qx + 1, qy) - sample(vC, w2, h2, qx - 1, qy), fcy = sample(vC, w2, h2, qx, qy + 1) - sample(vC, w2, h2, qx, qy - 1);
      const [coreC] = line(fc, fcx * 0.5, fcy * 0.5, 0.0008);
      const cl = sample(cloud, w2, h2, rx, ry);
      let c = mix3(M.base, M.b2, clamp01(cl * 0.8 + 0.5));
      c = mix3(c, M.halo, haloA * 0.45 + haloB * 0.2 * pb);
      c = mix3(c, M.vein2, coreC * pc * (isDark ? 0.4 : 0.25));
      c = mix3(c, M.vein2, coreB * pb * 0.75);
      c = mix3(c, M.vein, coreA * (isDark ? 0.8 : 0.7));
      const veinA = coreA;
      const k = sl.v * (1 + 0.02 * fine[o]) + 0.04 * scuffB[o] * (isDark ? 1.5 : 0.3);
      const bev = 1 - Math.pow(1 - Math.min(1, e / 0.004), 2);
      const kb = lerp(0.78, 1, bev);
      s.R[o] = c[0] * k * kb; s.G[o] = c[1] * k * kb; s.B[o] = c[2] * k * kb;
      s.H[o] = 0.0015 * bev + (lu - sq / 2) * sl.tx + (lv - sq / 2) * sl.ty - 0.0002 * veinA - 0.00008 * scuff[o];
      s.Ro[o] = clamp(0.08 + 0.05 * (cl * 0.5 + 0.5) + 0.28 * scuffB[o] + 0.08 * veinA + 0.15 * (1 - bev), 0.05, 0.6);
    }
  }
  return pack(s, { tileX: T, aoRadii: [0.004, 0.02], aoWeights: [60, 10], aoAlbedo: 0.25 });
}

function sample(f, w, h, x, y) {
  const fx = Math.floor(x), fy = Math.floor(y), tx = x - fx, ty = y - fy;
  const x0 = wrapi(fx, w), x1 = (x0 + 1) % w, y0 = wrapi(fy, h), y1 = (y0 + 1) % h;
  const a = f[y0 * w + x0], b = f[y0 * w + x1], c = f[y1 * w + x0], d = f[y1 * w + x1];
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

// --------------------------------------------- dressed stone (trim/column/statue)
export function dressed(q, p = {}) {
  const P = {
    seed: 'trim', size: 1024, tile: 2, base: '#a9a191', b2: '#968e7f', streak: 0.5, lichen: 0, joints: 0,
    tool: 0.6, rough: 0.66, pits: 1, drumVar: 0.1, ...p,
  };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('dressed:' + P.seed);
  const cells = Math.max(3, Math.round(T * 2));
  const mid = fbm(w, h, cells * 2, rng, { octaves: 6, gain: 0.55 });
  const fine = fbm(w, h, Math.round(N / 8), rng, { octaves: 2 });
  const streak = fbm(w, h, cells * 4, rng, { octaves: 4, ay: 8 });
  const low = fbm(w, h, Math.max(2, Math.round(T)), rng, { octaves: 3 });
  const bed = fbm(w, h, 2, rng, { octaves: 4, ay: 0.08 });
  const pits = dots(w, h, Math.round(N * N * 0.0008 * P.pits), 0.5, 1.8 * N / 1024, 'dpits' + P.seed);
  const lichM = P.lichen ? fbm(w, h, cells * 4, rng, { octaves: 4, gain: 0.6 }) : null;
  const c1 = hex(P.base), c2 = hex(P.b2), grime = hex('#4f4a42'), lichC = hex('#a8a57e');
  const s = surface(w, h);
  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) * px;
    let jd = 1e9, jdist = 0, drum = 1, dh = [1, 1, 1];
    if (P.joints) {
      const jv = v / P.joints; jd = Math.abs(jv - Math.round(jv)) * P.joints; jdist = jd;
      // each drum is its own block of stone: value +-10 %, slight hue shift
      const di = Math.floor(jv), hz = hash2(di, 7, 31) * 2 - 1, hh = (hash2(di, 11, 31) - 0.5) * 0.05;
      drum = 1 + P.drumVar * hz; dh = [1 + hh, 1, 1 - hh];
    }
    for (let x = 0; x < w; x++, o++) {
      const u = (x + 0.5) * px;
      const tool = P.tool ? (0.5 - 0.5 * Math.cos(TAU * (v / 0.0045 + mid[o] * 0.8))) * clamp01(0.3 + fine[o]) * P.tool : 0;
      let H = 0.0022 * mid[o] + 0.0004 * fine[o] - 0.0018 * pits[o] - 0.00015 * tool;
      let c = mix3(c1, c2, clamp01(0.5 + bed[o] * 0.25 + 0.9 * mid[o]));
      // weathering crust: broad darker patches, cleaner where rain washes
      const pat = clamp01((low[o] * 0.5 + 0.5) * 1.4 - 0.45 + 0.35 * mid[o]);
      c = mix3(c, mix3(c, grime, 0.6), pat * 0.45);
      let k = 1 + 0.05 * mid[o] + 0.025 * fine[o] - 0.28 * pits[o];
      const st = clamp01((streak[o] * 0.5 + 0.5 - 0.5) * 2.5) * clamp01(0.45 + low[o]) * P.streak;
      c = mix3(c, grime, st * 0.55);
      if (P.joints) {
        k *= drum;
        const jw = 0.001;
        if (jdist < jw) { H -= 0.0035; k *= 0.5; }
        else { const ch = 1 - sstep(jw, jw + 0.004, jdist); H -= 0.002 * ch; k *= 1 - 0.18 * ch; }
      }
      let ro = P.rough + 0.05 * mid[o] + 0.12 * pits[o] - 0.08 * st + 0.06 * pat;
      if (lichM) {
        const lm = lichM[o] * 0.5 + 0.5 + 0.2 * fine[o] - (1 - P.lichen) * 0.35;
        const a = sstep(0.68, 0.73, lm);
        if (a > 0) { c = mix3(c, lichC, a * 0.7); H += 0.0005 * a; ro += 0.15 * a; }
      }
      s.H[o] = H;
      s.R[o] = c[0] * k * dh[0]; s.G[o] = c[1] * k * dh[1]; s.B[o] = c[2] * k * dh[2];
      s.Ro[o] = clamp(ro, 0.2, 1);
    }
  }
  return pack(s, { tileX: T, aoRadii: [0.006, 0.03], aoWeights: [70, 15], aoAlbedo: 0.35 });
}

// -------------------------------------------------------------- roof slate
export function slate(q, p = {}) {
  const P = { seed: 'slate', size: 1024, tile: 3, rows: 16, ...p };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('slate:' + P.seed);
  const R = P.rows, ex = T / R;
  const rows = [];
  for (let r = 0; r < R; r++) {
    const row = { off: rng.next() * T, sl: [] };
    let x = 0;
    while (x < T - 0.27) { const L = lerp(0.2, 0.34, rng.next()); row.sl.push({ x0: x, L }); x += L; }
    const k = T / x; for (const s of row.sl) { s.x0 *= k; s.L *= k; }
    row.lut = new Int16Array(w);
    for (let i = 0; i < w; i++) {
      const xr = wrapi(((i + 0.5) * px - row.off) / T, 1) * T;
      let bi = 0; while (bi < row.sl.length - 1 && xr >= row.sl[bi].x0 + row.sl[bi].L) bi++;
      row.lut[i] = bi;
    }
    for (const s of row.sl) {
      s.v = 0.8 + rng.next() * 0.35; s.t = rng.next(); s.tilt = lerp(-0.004, 0.004, rng.next()); s.ro = lerp(-0.08, 0.08, rng.next());
      s.cut = rng.next() < 0.3 ? lerp(0.01, 0.04, rng.next()) : 0;
    }
    rows.push(row);
  }
  const pal = ['#40444b', '#3a3c44', '#474550', '#3d4441', '#4b4a4a'].map(hex);
  const mid = fbm(w, h, 8, rng, { octaves: 6 });
  const fine = fbm(w, h, Math.round(N / 8), rng, { octaves: 2 });
  const edgeN = fbm(w, h, 48, rng, { octaves: 3 });
  const lichM = fbm(w, h, 20, rng, { octaves: 4, gain: 0.6 });
  const lam = fbm(w, h, 64, rng, { octaves: 2, ay: 0.15 });
  const lichA = hex('#8a7a4c'), lichB = hex('#6c7360'), moss = hex('#3c4a25');
  const s = surface(w, h);
  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) * px;
    for (let x = 0; x < w; x++, o++) {
      const u = (x + 0.5) * px;
      // bottom edge of each row is ragged: shift row lookup by noise
      const vv = v - (0.006 + 0.006 * edgeN[o]);
      let r = Math.floor(vv / ex); const t = (vv - r * ex) / ex; r = wrapi(r, R);
      const row = rows[r], sl = row.sl[row.lut[x]];
      const xr = wrapi((u - row.off) / T, 1) * T;
      let dl = xr - sl.x0, dr = sl.x0 + sl.L - xr; if (dl < 0) dl += T; if (dr < 0) dr += T;
      const side = Math.min(dl, dr);
      // clipped bottom corners
      const corner = sl.cut ? Math.max(0, sl.cut - Math.min(dl, dr)) - t * ex : -1;
      const gapW = 0.0035 + 0.0015 * fine[o];
      const c = mix3(pal[Math.floor(sl.t * pal.length)], pal[Math.floor(sl.t * 7) % pal.length], 0.5);
      let H = 0.009 * (1 - t) + sl.tilt * (dl - sl.L / 2) / sl.L + 0.0008 * mid[o] + 0.00025 * fine[o] + 0.00025 * lam[o];
      let k = sl.v * (1 + 0.08 * mid[o] + 0.04 * lam[o]);
      let ro = 0.62 + sl.ro + 0.06 * mid[o];
      let col = c;
      if (side < gapW || corner > 0) { H = 0.009 * (1 - t) - 0.006; k *= 0.35; ro = 0.9; col = mix3(c, moss, 0.4); }
      // shadowed underlap just above the next row's edge
      k *= lerp(0.7, 1, sstep(0.0, 0.18, t));
      const lm = lichM[o] * 0.5 + 0.5 + 0.2 * fine[o];
      const la = sstep(0.69, 0.72, lm);
      if (la > 0) { col = mix3(col, lm > 0.76 ? lichA : lichB, la * 0.8); H += 0.0005 * la; ro = lerp(ro, 0.9, la); }
      s.H[o] = H; s.R[o] = col[0] * k; s.G[o] = col[1] * k; s.B[o] = col[2] * k; s.Ro[o] = clamp(ro, 0.3, 1);
    }
  }
  return pack(s, { tileX: T, aoRadii: [0.006, 0.03], aoWeights: [80, 20], aoAlbedo: 0.45 });
}

// ------------------------------------------------------------------ plaster
export function plaster(q, p = {}) {
  const P = { seed: 'plaster', size: 1024, tile: 3, base: '#c3b79f', b2: '#ad9f86', ...p };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('plaster:' + P.seed);
  const low = fbm(w, h, 3, rng, { octaves: 4 });
  const mid = fbm(w, h, 10, rng, { octaves: 6, gain: 0.55 });
  const fine = fbm(w, h, Math.round(N / 6), rng, { octaves: 2 });
  const tw = fbm(w, h, 14, rng, { octaves: 3, ay: 0.4 });
  const stain = fbm(w, h, 4, rng, { octaves: 5, gain: 0.6 });
  const patch = fbm(w, h, 3, rng, { octaves: 5, gain: 0.6 });
  const crack = cracks(new Float32Array(w * h), w, h, 6, 0.9 / px, rng, 0.6);
  const brickV = voronoi(w, h, 12, 24, rng, 0.3);
  const c1 = hex(P.base), c2 = hex(P.b2), stC = hex('#8a7a60'), brick = hex('#7b5a46');
  const s = surface(w, h);
  for (let o = 0; o < w * h; o++) {
    // trowel ridges: thresholded warped bands
    const tr = sstep(0.1, 0.5, Math.abs(tw[o])) * 0.5;
    let H = 0.005 * low[o] + 0.0018 * mid[o] + 0.0004 * fine[o] + 0.0008 * tr - 0.0012 * crack[o];
    let c = mix3(c1, c2, clamp01(0.5 + mid[o] * 1.2 + low[o] * 0.5));
    let k = 1 + 0.03 * fine[o] - 0.35 * crack[o];
    // water stain with darker tide line
    const sv = stain[o] * 0.5 + 0.5;
    const sa = sstep(0.62, 0.7, sv);
    const rim = sstep(0.6, 0.62, sv) * (1 - sstep(0.62, 0.66, sv));
    c = mix3(c, stC, sa * 0.35 + rim * 0.4);
    let ro = 0.88 + 0.05 * mid[o];
    // fallen plaster revealing rubble brick
    const pa = patch[o] * 0.5 + 0.5 + 0.06 * mid[o];
    if (pa > 0.78) {
      const ed = sstep(0.78, 0.8, pa);
      const bw = brickV.edge[o];
      const mort = bw < 0.06 ? 1 : 0;
      const bc = mort ? hex('#8f8676') : mix3(brick, hex('#6e5f55'), hash2(brickV.id[o], 3));
      H = lerp(H, -0.008 + (mort ? -0.004 : 0.002 * sstep(0, 0.3, bw)) + 0.001 * fine[o], ed);
      c = mix3(c, bc, ed); ro = lerp(ro, 0.93, ed);
      k *= lerp(1, 0.9 + 0.1 * fine[o], ed);
    } else if (pa > 0.74) {
      // broken plaster lip
      H += 0.0015 * sstep(0.74, 0.78, pa);
      k *= 1.04;
    }
    s.H[o] = H; s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k; s.Ro[o] = clamp(ro, 0.5, 1);
  }
  return pack(s, { tileX: T, aoRadii: [0.006, 0.03], aoWeights: [80, 25], aoAlbedo: 0.4 });
}
