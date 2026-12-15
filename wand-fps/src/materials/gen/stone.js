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
export function ashlar(q, p = {}) {
  const P = {
    seed: 'ashlar', size: 1024, tile: 3.2,
    courseMin: 0.34, courseMax: 0.46, blockMin: 0.55, blockMax: 1.25,
    joint: 0.006, relief: 0.014, bevel: 0.03, chipThr: 0.56, chipAmt: 0.16,
    palette: ['#a39a88', '#8f887b', '#ab9d86', '#86817a', '#9a9385', '#a8977c'], mortar: '#958d7e',
    grime: 0.6, lichen: 0.35, tool: 1, rough: 0.84, erosion: 0.6, iron: 0.5, ...p,
  };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('ashlar:' + P.seed);
  const { courses, rowC } = courseLayout(rng, T, P.courseMin, P.courseMax, P.blockMin, P.blockMax, h, w, px);
  const pal = P.palette.map(hex), mortar = hex(P.mortar);
  for (const c of courses) for (const b of c.blocks) {
    b.c = mix3(pal[Math.floor(rng.next() * pal.length)], pal[Math.floor(rng.next() * pal.length)], rng.next());
    b.v = 0.8 + rng.next() * 0.3;
    const ang = (rng.next() < 0.5 ? -1 : 1) * lerp(0.5, 1.05, rng.next());
    b.ca = Math.cos(ang); b.sa = Math.sin(ang);
    b.tool = P.tool * lerp(0.2, 1, rng.next());
    b.pitch = lerp(0.014, 0.022, rng.next());
    b.dish = lerp(-0.5, 1, rng.next());
    b.tx = lerp(-0.007, 0.007, rng.next()) / b.L; b.ty = lerp(-0.006, 0.006, rng.next()) / c.h;
    b.ro = lerp(-0.05, 0.05, rng.next());
    b.ero = rng.next();
    b.band = lerp(9, 30, rng.next()); b.bandPh = rng.next() * 10;
  }
  const s = surface(w, h);
  const cells = Math.max(4, Math.round(T * 2.5));
  const chip = fbm(w, h, cells * 3, rng, { octaves: 4, gain: 0.5 });
  const mid = fbm(w, h, cells * 2, rng, { octaves: 6, gain: 0.55 });
  const ero = fbm(w, h, cells * 3, rng, { octaves: 5, gain: 0.6 });
  const fine = fbm(w, h, cells * 20, rng, { octaves: 2, gain: 0.6 });
  const streak = fbm(w, h, cells * 5, rng, { octaves: 4, ay: 7 });
  const low = fbm(w, h, Math.max(2, Math.round(T * 0.8)), rng, { octaves: 3 });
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
      const d = rrDist(dl, dr, db, dt, 0.03);
      const ch = chip[o] * 0.5 + 0.5;
      const chipD = Math.max(0, ch - P.chipThr) * P.chipAmt * (0.5 + Math.max(0, mid[o] + 0.5));
      const e = d - P.joint - chipD - fine[o] * 0.0007;
      if (e <= 0) {
        const g = fine[o] * 0.5 + 0.5;
        s.H[o] = -0.006 + 0.0015 * g + 0.001 * mid[o];
        const k = 0.72 + 0.25 * g + 0.06 * mid[o];
        s.R[o] = mortar[0] * k; s.G[o] = mortar[1] * k; s.B[o] = mortar[2] * k;
        s.Ro[o] = 0.96;
      } else {
        const bw = P.bevel * (0.6 + 0.9 * (mid[o] * 0.5 + 0.5));
        const prof = Math.min(1, e / bw), bev = 1 - (1 - prof) * (1 - prof) * (1 - prof);
        const cu = dl - b.L * 0.5, cv = db - c.h * 0.5;
        let H = P.relief * bev + 0.004 * sstep(0, 0.3, e) * b.dish + (cu * b.tx + cv * b.ty) * sstep(0, 0.05, e);
        // claw-tool striations (drafted margin left smooth), broken into strokes
        const marg = sstep(0.025, 0.05, e);
        let toolV = 0;
        if (marg > 0) {
          const ph = (u * b.ca + v * b.sa) / b.pitch + mid[o] * 1.6;
          const sv = 0.5 - 0.5 * Math.cos(TAU * ph);
          const along = (-u * b.sa + v * b.ca) / 0.045 + chip[o] * 1.3;
          const dash = sstep(0.15, 0.4, Math.abs(Math.sin(along * 3.14159 + Math.floor(ph) * 1.7)));
          toolV = sv * sv * dash * b.tool * marg * clamp01(0.4 + 0.9 * (chip[o] + 0.3));
          H -= 0.0011 * toolV;
        }
        // weathering erosion: soft pitted hollows
        const er = sstep(0.1, 0.45, ero[o] * 0.5 + 0.5 - 0.35 + 0.3 * b.ero * P.erosion - 0.15) * P.erosion;
        H -= er * (0.0028 + 0.0012 * fine[o]);
        H += 0.0018 * mid[o] + 0.0005 * fine[o] * (1 + 2 * er) - 0.0026 * pits[o];
        s.H[o] = H;
        // albedo
        const band = 1 + 0.02 * Math.sin(v * b.band + b.bandPh + mid[o] * 2);
        let k = b.v * band * (1 + 0.07 * mid[o] + 0.04 * fine[o]) - 0.13 * pits[o] - 0.08 * er;
        const fresh = (1 - sstep(0.0, 0.025, e)) * sstep(0.001, 0.008, chipD);
        k += fresh * 0.12 - toolV * 0.03;
        const st = clamp01((streak[o] * 0.5 + 0.5 - 0.5) * 2.2) * clamp01(0.4 + low[o] * 1.2);
        const top = Math.exp(-dt / 0.2);
        const bottom = Math.exp(-db / 0.12);
        const grime = clamp01(st * (0.3 + 0.7 * top) + clamp01(low[o] * 0.9) * 0.55 + bottom * 0.25) * P.grime;
        k *= 1 - 0.42 * grime;
        let r = b.c[0] * k, g = b.c[1] * k, bb = b.c[2] * k;
        // iron staining (warm) in streaks
        const iron = clamp01((streak[o] * 0.5 + 0.5 - 0.62) * 4) * clamp01(low[o] + 0.3) * P.iron;
        if (iron > 0) { r = lerp(r, ironC[0] * k, iron * 0.5); g = lerp(g, ironC[1] * k, iron * 0.5); bb = lerp(bb, ironC[2] * k, iron * 0.5); }
        if (lichM) {
          const lm = (lichM[o] * 0.5 + 0.5) + 0.25 * fine[o] - (1 - P.lichen) * 0.4;
          const a = sstep(0.66, 0.72, lm) * marg;
          if (a > 0) {
            const lc = mix3(lichC, lichC2, clamp01(mid[o] + 0.5));
            const rim = 1 + 0.25 * (1 - sstep(0.72, 0.8, lm));
            r = lerp(r, lc[0] * b.v * rim, a * 0.75); g = lerp(g, lc[1] * b.v * rim, a * 0.75); bb = lerp(bb, lc[2] * b.v * rim, a * 0.75);
            s.H[o] += 0.0007 * a;
          }
        }
        s.R[o] = r; s.G[o] = g; s.B[o] = bb;
        s.Ro[o] = clamp(P.rough + b.ro + 0.05 * mid[o] + 0.1 * pits[o] + fresh * 0.06 + er * 0.05 - grime * 0.06, 0.35, 1);
      }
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
    seed: 'flag', size: 1024, tile: 4,
    palette: ['#77736b', '#6a6862', '#857d6f', '#5f6264', '#8a8478', '#7d7466', '#5c5b58'], grout: '#3d3934', ...p,
  };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('flag:' + P.seed);
  const { courses, rowC } = courseLayout(rng, T, 0.55, 0.95, 0.55, 1.3, h, w, px);
  const pal = P.palette.map(hex);
  for (const c of courses) for (const b of c.blocks) {
    b.split = rng.next() < 0.35 ? lerp(0.35, 0.65, rng.next()) : 0;
    b.sub = [0, 1].map(() => ({
      c: mix3(pal[Math.floor(rng.next() * pal.length)], pal[Math.floor(rng.next() * pal.length)], rng.next() * 0.6),
      v: 0.76 + rng.next() * 0.36, tx: lerp(-0.003, 0.003, rng.next()), ty: lerp(-0.003, 0.003, rng.next()),
      wear: rng.next(), ro: lerp(-0.06, 0.08, rng.next()),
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
  const grout = hex(P.grout);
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
      const d = rrDist(dl, dr, db, dt, 0.02);
      const chipD = Math.max(0, chip[o] * 0.5 + 0.5 - 0.62) * 0.05;
      const e = d - 0.003 - chipD - fine[o] * 0.0006;
      if (e <= 0) {
        const g = fine[o] * 0.5 + 0.5;
        s.H[o] = -0.005 + 0.001 * g;
        const k = 0.75 + 0.3 * g;
        s.R[o] = grout[0] * k; s.G[o] = grout[1] * k; s.B[o] = grout[2] * k;
        s.Ro[o] = 0.9;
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
      k *= 1 - 0.18 * (1 - centre) * clamp01(0.5 + mid[o]);   // grime near joints
      k *= 1 - 0.06 * wear;                                    // polished = slightly darker/richer
      k += 0.05 * scr[o];
      const sat = 1 + 0.15 * wear;
      const lum = (sb.c[0] + sb.c[1] + sb.c[2]) / 3;
      s.R[o] = (lum + (sb.c[0] - lum) * sat) * k; s.G[o] = (lum + (sb.c[1] - lum) * sat) * k; s.B[o] = (lum + (sb.c[2] - lum) * sat) * k;
      s.Ro[o] = clamp(0.62 + sb.ro - 0.34 * wear + 0.06 * mid[o] + 0.25 * (1 - centre) * 0.5 + 0.2 * cr + 0.15 * pits[o] + 0.18 * scr[o], 0.16, 1);
    }
  }
  return pack(s, { tileX: T, aoRadii: [0.006, 0.03], aoWeights: [120, 30], aoAlbedo: 0.45 });
}

// ------------------------------------------------------------------ cobble
export function cobble(q, p = {}) {
  const P = { seed: 'cobble', size: 1024, tile: 3, cells: 12, ...p };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N;
  const rng = rngFor('cobble:' + P.seed);
  const C = P.cells, cellM = T / C;
  const wx = fbm(w, h, 5, rng, { octaves: 3 }), wy = fbm(w, h, 5, rng, { octaves: 3 });
  const vor = voronoi(w, h, C, C, rng, 0.75, wx, wy, 0.25);
  const mid = fbm(w, h, 12, rng, { octaves: 5 });
  const fine = fbm(w, h, Math.round(N / 8), rng, { octaves: 2 });
  const low = fbm(w, h, 3, rng, { octaves: 3 });
  const grain = fbm(w, h, Math.round(N / 4), rng, { octaves: 1 });
  const moss = fbm(w, h, 24, rng, { octaves: 4 });
  const pal = ['#6d6a66', '#62656a', '#736a60', '#57585a', '#7c7770', '#66625d', '#7a6e5e', '#5d5650', '#8a8274'].map(hex);
  const n = vor.n;
  const st = Array.from({ length: n }, () => ({
    c: pal[Math.floor(rng.next() * pal.length)], v: 0.78 + rng.next() * 0.32,
    hgt: lerp(0.75, 1.2, rng.next()), tx: lerp(-0.3, 0.3, rng.next()), ty: lerp(-0.3, 0.3, rng.next()),
    flat: lerp(0.6, 0.9, rng.next()), speck: rng.next(), ro: lerp(-0.08, 0.08, rng.next()),
    R: lerp(0.58, 0.7, rng.next()), sx: lerp(0.85, 1.2, rng.next()),
  }));
  const mud = hex('#3a342b'), sand = hex('#5a5245'), mossC = hex('#384422');
  const s = surface(w, h);
  for (let o = 0; o < w * h; o++) {
    const sd = st[vor.id[o]];
    // stone = voronoi cell intersected with an ellipse -> rounded river stones
    const ex = vor.ox[o] * sd.sx, ey = vor.oy[o] / sd.sx;  // (R ~0.6-0.7 of a cell)
    const rad = sd.R - Math.sqrt(ex * ex + ey * ey);
    // soft-min of polygon edge and ellipse rounds the corners off
    const ea = vor.edge[o], eb = rad + 0.04 * mid[o], kk = 0.05;
    const inner = ea < eb - 0.15 ? ea : eb < ea - 0.15 ? eb : -kk * Math.log(Math.exp(-ea / kk) + Math.exp(-eb / kk));
    const e = inner * cellM - 0.006;
    if (e <= 0) {
      const g = fine[o] * 0.5 + 0.5;
      s.H[o] = -0.022 + 0.005 * g + 0.004 * Math.max(0, mid[o]);
      const mo = clamp01((moss[o] * 0.5 + 0.5 - 0.55) * 4);
      const k = 0.65 + 0.5 * g;
      const sa = clamp01(0.5 + 0.8 * mid[o]);
      const base = mix3(mud, sand, sa * 0.6);
      s.R[o] = lerp(base[0], mossC[0], mo) * k; s.G[o] = lerp(base[1], mossC[1], mo) * k; s.B[o] = lerp(base[2], mossC[2], mo) * k;
      s.Ro[o] = lerp(0.1, 0.85, sstep(0.25, 0.9, g + mo * 0.6)); // standing water between stones
      continue;
    }
    const r = Math.min(1, e / (cellM * 0.36));
    const dome = Math.sqrt(1 - (1 - r) * (1 - r));
    const top = Math.min(dome, sd.flat + (dome - sd.flat) * 0.3);
    s.H[o] = 0.017 * sd.hgt * top + 0.004 * (vor.ox[o] * sd.tx + vor.oy[o] * sd.ty) * dome + 0.0014 * mid[o] + 0.0005 * fine[o] + 0.00025 * grain[o];
    const sp = grain[o];
    let k = sd.v * (1 + 0.06 * mid[o]) + (sp > 0.5 ? 0.1 * sd.speck : sp < -0.5 ? -0.1 * sd.speck : 0);
    k *= lerp(0.7, 1.0, dome);
    const worn = dome > sd.flat + 0.02 ? 1 : 0;
    k += 0.05 * worn * clamp01(low[o] + 0.5);
    s.R[o] = sd.c[0] * k; s.G[o] = sd.c[1] * k; s.B[o] = sd.c[2] * k;
    s.Ro[o] = clamp(0.58 + sd.ro + 0.1 * mid[o] - 0.12 * worn + 0.12 * (1 - dome), 0.3, 0.95);
  }
  return pack(s, { tileX: T, aoRadii: [0.01, 0.04], aoWeights: [40, 12], aoAlbedo: 0.5 });
}

// ------------------------------------------------------------------ marble
export function marble(q, p = {}) {
  const P = { seed: 'marble', size: 1024, tile: 2, n: 4, ...p };
  const N = texSize(P.size, q), w = N, h = N, T = P.tile, px = T / N, n = P.n, sq = T / n;
  const rng = rngFor('marble:' + P.seed);
  // vein/cloud fields are only read through rotated bilinear lookups: half resolution is enough
  const w2 = Math.max(16, w >> 1), h2 = Math.max(16, h >> 1);
  const vA = fbm(w2, h2, 3, rng, { octaves: 7, gain: 0.55 });
  const vB = fbm(w2, h2, 5, rng, { octaves: 6, gain: 0.6 });
  const wa = fbm(w2, h2, 4, rng, { octaves: 4 }), wb = fbm(w2, h2, 4, rng, { octaves: 4 });
  const cloud = fbm(w2, h2, 6, rng, { octaves: 6 });
  const hs = w2 / w;
  const fine = fbm(w, h, Math.round(N / 6), rng, { octaves: 2 });
  const scuff = new Float32Array(w * h);
  for (let k = 0; k < 160; k++) {
    let x = rng.next() * w, y = rng.next() * h, a = rng.next() * TAU; const L = 8 + rng.next() * 30, rr = 0.5 + rng.next() * 1.2;
    for (let i = 0; i < 5; i++) { a += (rng.next() - 0.5) * 0.6; const nx = x + Math.cos(a) * L / 5, ny = y + Math.sin(a) * L / 5; stroke(scuff, w, h, x, y, nx, ny, rr, 0.6, 'max'); x = nx; y = ny; }
  }
  const scuffB = boxBlur(scuff, w, h, 2, 1);
  const light = { base: hex('#ddd7cc'), b2: hex('#c9c2b6'), vein: hex('#7d7a78'), vein2: hex('#a9a39a') };
  const dark = { base: hex('#26302d'), b2: hex('#1c2220'), vein: hex('#c7ccc2'), vein2: hex('#3f5a4c') };
  const slabs = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI;
    slabs.push({ ca: Math.cos(a), sa: Math.sin(a), ox: rng.next() * w, oy: rng.next() * h, tx: lerp(-0.002, 0.002, rng.next()), ty: lerp(-0.002, 0.002, rng.next()), v: 0.94 + rng.next() * 0.1 });
  }
  const grout = hex('#57524c');
  const s = surface(w, h);
  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) * px, j = Math.min(n - 1, Math.floor(v / sq)), lv = v - j * sq;
    for (let x = 0; x < w; x++, o++) {
      const u = (x + 0.5) * px, i = Math.min(n - 1, Math.floor(u / sq)), lu = u - i * sq;
      const sl = slabs[j * n + i];
      const d = rrDist(lu, sq - lu, lv, sq - lv, 0.004);
      const e = d - 0.0016 + fine[o] * 0.0002;
      if (e <= 0) {
        s.H[o] = -0.003; s.R[o] = grout[0]; s.G[o] = grout[1]; s.B[o] = grout[2]; s.Ro[o] = 0.8; continue;
      }
      const isDark = (i + j) % 2 === 1;
      const M = isDark ? dark : light;
      // rotated lookup into the vein fields gives every slab its own cut
      const rx = ((x - w / 2) * sl.ca - (y - h / 2) * sl.sa + sl.ox) * hs, ry = ((x - w / 2) * sl.sa + (y - h / 2) * sl.ca + sl.oy) * hs;
      const ww = sample(wa, w2, h2, rx, ry), wb2 = sample(wb, w2, h2, rx, ry);
      const va = sample(vA, w2, h2, rx + ww * 60 * hs, ry + wb2 * 60 * hs);
      const vb = sample(vB, w2, h2, rx * 1.3 + 40 * hs, ry * 1.3 + wb2 * 40 * hs);
      const veinA = Math.pow(clamp01(1 - Math.abs(va) * 6), 4) * 0.85 + Math.pow(clamp01(1 - Math.abs(va) * 2.2), 3) * 0.25;
      const veinB = Math.pow(clamp01(1 - Math.abs(vb) * 14), 4) * 0.7;
      const cl = sample(cloud, w2, h2, rx, ry);
      let c = mix3(M.base, M.b2, clamp01(cl * 0.8 + 0.5));
      c = mix3(c, M.vein2, veinB * (isDark ? 0.8 : 0.6));
      c = mix3(c, M.vein, clamp01(veinA) * (isDark ? 0.7 : 0.6));
      const k = sl.v * (1 + 0.02 * fine[o]) + 0.04 * scuffB[o] * (isDark ? 1.5 : 0.3);
      s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k;
      const bev = 1 - Math.pow(1 - Math.min(1, e / 0.006), 2);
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
    tool: 0.6, rough: 0.66, pits: 1, ...p,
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
    let jd = 1e9, jdist = 0;
    if (P.joints) { const jv = v / P.joints; jd = Math.abs(jv - Math.round(jv)) * P.joints; jdist = jd; }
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
        const jw = 0.0025;
        if (jdist < jw) { H -= 0.004; k *= 0.55; }
        else H -= 0.003 * (1 - sstep(jw, jw + 0.006, jdist));
      }
      let ro = P.rough + 0.05 * mid[o] + 0.12 * pits[o] - 0.08 * st + 0.06 * pat;
      if (lichM) {
        const lm = lichM[o] * 0.5 + 0.5 + 0.2 * fine[o] - (1 - P.lichen) * 0.35;
        const a = sstep(0.68, 0.73, lm);
        if (a > 0) { c = mix3(c, lichC, a * 0.7); H += 0.0005 * a; ro += 0.15 * a; }
      }
      s.H[o] = H;
      s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k;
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
