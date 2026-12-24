// Glass (stained, clear quarries), foliage (ivy atlas, grass), ground
// (moss, dirt), water ripples, candle wax, flame sprite, shared detail maps
// and the 3D macro-variation volume.
import { rngFor, texSize, fbm, voronoi, dots, stroke, surface, pack, boxBlur, clamp01, clamp, lerp, sstep, hex, mix3, wrapi, TAU, hash2, gradNoiseAdd, atlasMips } from './lib.js';
import { Canvas, Circle, Ring, Seg, Taper, Box, Poly, Sub, Almond, Place } from './sdf.js';

// ---------------------------------------------------------- stained glass
// Panel atlas (4 x 2 cells). Every cell is one leaded panel, design space
// X,Y in [-1,1] (Y up, v = 0 at the sill). The shader (FRAG_UV, tpAtlas mode 1)
// picks a panel per light and row: row 0 = base inscription (6), odd rows =
// figure medallions (0-2), even rows = ornament (3, 4, 5, 7). All motifs are
// original: a scholar with a lantern, a compass star, an open book with a flame.
const GC = {
  blue: '#17368a', blue2: '#112a6e', blue3: '#21479c', ruby: '#8a0f22', ruby2: '#6a0b1a', ruby3: '#a3192c',
  gold: '#c98b1f', gold2: '#ddb04a', green: '#196532', green2: '#227a40', green3: '#124f27',
  purple: '#4b226c', purple2: '#5c2c80', teal: '#165a69', white: '#c5c2ae', flesh: '#c7a78a', amber: '#e0952a',
};
const GCOL = Object.fromEntries(Object.entries(GC).map(([k, v]) => [k, hex(v)]));

function evalShapes(shapes, X, Y) {
  let d = Infinity;
  for (const s of shapes) {
    const bb = s.bb;
    if (X < bb[0] - 0.05 || X > bb[2] + 0.05 || Y < bb[1] - 0.05 || Y > bb[3] + 0.05) continue;
    const v = s.f(X, Y); if (v < d) d = v;
  }
  return d;
}

/** Motif layers for a cell kind: [{ shapes, col, paint? }] drawn in order (later wins). */
function glassMotif(kind) {
  const L = [];
  if (kind === 0) {
    // scholar raising a lantern, book in the other hand
    L.push({ shapes: [Box(0, -0.66, 0.42, 0.05, 0.02)], col: 'green' });
    L.push({ shapes: [Poly([[-0.13, 0.27], [0.13, 0.27], [0.29, -0.6], [-0.29, -0.6]])], col: 'ruby3', folds: true });
    L.push({ shapes: [Poly([[-0.17, 0.27], [0.17, 0.27], [0.1, 0.05], [-0.1, 0.05]])], col: 'green2' });
    L.push({ shapes: [Circle(0, 0.42, 0.155)], col: 'gold2' });
    L.push({ shapes: [Circle(0, 0.41, 0.09)], col: 'flesh', face: true });
    L.push({ shapes: [Seg(0.1, 0.17, 0.33, 0.33, 0.045)], col: 'ruby3' });
    L.push({ shapes: [Box(0.36, 0.27, 0.065, 0.085, 0.015), Poly([[0.28, 0.36], [0.44, 0.36], [0.36, 0.44]])], col: 'gold' });
    L.push({ shapes: [Taper(0.36, 0.22, 0.36, 0.33, 0.035, 0.0)], col: 'amber' });
    L.push({ shapes: [Box(-0.2, -0.02, 0.1, 0.065, 0.01, -0.25)], col: 'white', book: true });
  } else if (kind === 1) {
    // eight-point compass star
    const star = [];
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + Math.PI / 2, r = i % 2 ? 0.2 : i % 4 === 0 ? 0.56 : 0.38; star.push([Math.cos(a) * r, Math.sin(a) * r]); }
    L.push({ shapes: [Poly(star)], col: 'gold2', split: 16 });
    L.push({ shapes: [Circle(0, 0, 0.16)], col: 'blue3' });
    L.push({ shapes: [Circle(0, 0, 0.06)], col: 'white' });
  } else if (kind === 2) {
    // open book with a flame rising from its pages
    L.push({ shapes: [Poly([[-0.48, -0.3], [-0.02, -0.4], [-0.02, -0.02], [-0.48, 0.06]])], col: 'white', book: true });
    L.push({ shapes: [Poly([[0.02, -0.4], [0.48, -0.3], [0.48, 0.06], [0.02, -0.02]])], col: 'white', book: true });
    L.push({ shapes: [Box(0, -0.43, 0.52, 0.045, 0.01)], col: 'ruby3' });
    L.push({ shapes: [Circle(0, 0.18, 0.15), Taper(0, 0.18, 0.02, 0.58, 0.15, 0.0)], col: 'amber' });
    L.push({ shapes: [Taper(-0.06, 0.15, -0.2, 0.42, 0.08, 0.0), Taper(0.06, 0.15, 0.2, 0.42, 0.08, 0.0)], col: 'ruby3' });
    L.push({ shapes: [Taper(0, 0.14, 0.0, 0.36, 0.07, 0.0)], col: 'gold2' });
  }
  return L;
}

/** One panel (n x n): returns { id, col: Map, paint, raised } */
function glassPanel(kind, n, key) {
  const rng = rngFor('glasscell:' + key);
  const N = n * n;
  const id = new Int32Array(N), paint = new Float32Array(N);
  const cols = new Map();
  const setCol = (k, c) => { if (!cols.has(k)) cols.set(k, c); };
  const jit = (k, c, a = 0.1) => { const v = 1 + (hash2(k, 3, kind) - 0.5) * 2 * a, hs = (hash2(k, 5, kind) - 0.5) * a; return [c[0] * v * (1 + hs), c[1] * v, c[2] * v * (1 - hs)]; };
  const vor = voronoi(n, n, 5, 5, rng, 0.85);
  const vorS = voronoi(n, n, 9, 9, rng, 0.85);
  const grounds = [
    ['blue', 'ruby'], ['ruby', 'blue'], ['green', 'ruby'], ['blue', 'green'], ['ruby', 'blue'], ['blue', 'ruby'], ['blue', 'purple'], ['blue', 'ruby'],
  ][kind];
  const gIn = GCOL[grounds[0]], gOut = GCOL[grounds[1]];
  const motif = glassMotif(kind);
  const borderCols = ['gold', 'green', 'ruby3', 'gold2', 'purple2', 'green2'].map((k) => GCOL[k]);
  for (let y = 0, o = 0; y < n; y++) {
    const Y = (y + 0.5) / n * 2 - 1, v = (y + 0.5) / n;
    for (let x = 0; x < n; x++, o++) {
      const X = (x + 0.5) / n * 2 - 1, u = (x + 0.5) / n;
      const bu = Math.min(u, 1 - u);
      let k = -1;
      if (bu < 0.075) {
        // side border: alternating jewels with white pearls at each joint
        const seg = Math.floor(v * 6), side = u < 0.5 ? 0 : 1;
        const fv = v * 6 - seg, pc = Math.hypot((bu - 0.0375) / 0.075 * 0.75, (fv - 0.5) * 0.75);
        if (pc < 0.16) { k = 150 + seg * 2 + side; setCol(k, GCOL.white); }
        else { k = 100 + seg * 2 + side; setCol(k, jit(k, borderCols[(seg + side * 3 + kind) % borderCols.length], 0.06)); }
      } else if (bu < 0.09) {
        k = 98 + (u < 0.5 ? 0 : 1); setCol(k, GCOL.white);    // fillet
      } else if (kind <= 2) {
        const r = Math.hypot(X, Y);
        if (r < 0.66) {
          if (r > 0.6) { k = 300 + Math.floor(((Math.atan2(Y, X) / TAU) + 1) * 24) % 24; setCol(k, (k % 2) ? GCOL.white : GCOL.gold); }
          else {
            k = 400 + vorS.id[o]; setCol(k, jit(k, gIn, 0.1));
            for (let m = motif.length - 1; m >= 0; m--) {
              const Lm = motif[m];
              const d = evalShapes(Lm.shapes, X, Y);
              if (d < 0) {
                k = 900 + m * 40;
                if (Lm.split) k += Math.floor(((Math.atan2(Y, X) / TAU) + 1) * Lm.split + 0.5) % Lm.split;
                setCol(k, jit(k, Lm.split && (k % 2) ? GCOL.gold : GCOL[Lm.col], 0.05));
                // grisaille: outline just inside + folds / face / book lines
                if (d > -0.025) paint[o] = Math.max(paint[o], 0.65);
                if (Lm.folds && Math.abs(Math.sin(X * 22 + Y * 4)) < 0.12 && Y < 0.2) paint[o] = Math.max(paint[o], 0.5);
                if (Lm.face && (Math.hypot(X - 0.03, Y - 0.43) < 0.012 || Math.hypot(X + 0.03, Y - 0.43) < 0.012)) paint[o] = 0.8;
                if (Lm.book && Math.abs(((Y + X * 0.2) * 40) % 1) < 0.18 && d < -0.05) paint[o] = Math.max(paint[o], 0.45);
                break;
              }
            }
          }
        } else {
          k = 600 + vor.id[o]; setCol(k, jit(k, gOut, 0.1));
          // painted foliate scrolls in the spandrels
          const a = Math.atan2(Y, X), sc = Math.abs(Math.sin(r * 18 + a * 3)) ;
          if (sc < 0.1 && r < 1.05) paint[o] = Math.max(paint[o], 0.55);
        }
      } else if (kind === 3) {
        // interlaced circles: each lens is its own piece
        let mask = 0;
        for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; if (Math.hypot(X - Math.cos(a) * 0.36, Y - Math.sin(a) * 0.36) < 0.36) mask |= 1 << i; }
        if (Math.hypot(X, Y) < 0.72 && mask) {
          let pc = 0; for (let i = 0; i < 6; i++) if (mask & (1 << i)) pc++;
          k = 1000 + mask; setCol(k, jit(k, pc >= 3 ? GCOL.gold2 : pc === 2 ? GCOL.ruby3 : GCOL.green2, 0.06));
        } else if (Math.hypot(X, Y) < 0.78) { k = 990; setCol(k, GCOL.white); }
        else { k = 600 + vor.id[o]; setCol(k, jit(k, gIn, 0.1)); }
      } else if (kind === 4) {
        // vine scroll: stem with alternating leaves and berry clusters
        const sx = 0.32 * Math.sin(v * TAU), dS = Math.abs(X - sx);
        let done = false;
        for (let i = 0; i < 4 && !done; i++) {
          const ly = -0.75 + i * 0.5, side = i % 2 ? 1 : -1;
          const cx = 0.32 * Math.sin(((ly + 1) / 2) * TAU) + side * 0.28, cy = ly + 0.1;
          const lx = (X - cx) * Math.cos(0.6 * side) + (Y - cy) * Math.sin(0.6 * side), lyy = -(X - cx) * Math.sin(0.6 * side) + (Y - cy) * Math.cos(0.6 * side);
          if ((lx / 0.2) ** 2 + (lyy / 0.1) ** 2 < 1) { k = 1100 + i; setCol(k, jit(k, i % 2 ? GCOL.green2 : GCOL.green, 0.05)); if (Math.abs(lyy) < 0.012) paint[o] = 0.55; done = true; }
          const bx = cx - side * 0.05, by = cy - 0.22;
          for (let j = 0; j < 3 && !done; j++) if (Math.hypot(X - bx - (j - 1) * 0.07, Y - by - (j === 1 ? -0.06 : 0)) < 0.045) { k = 1120 + i * 3 + j; setCol(k, GCOL.purple2); done = true; }
        }
        if (!done) {
          if (dS < 0.035) { k = 1150 + Math.floor(v * 4); setCol(k, GCOL.green3); }
          else { k = 600 + vor.id[o]; setCol(k, jit(k, gIn, 0.1)); }
        }
      } else if (kind === 5) {
        // lozenge lattice with small gold roundels on the crossings
        const a = (X + Y) * 1.6, b = (X - Y) * 1.6;
        const fa = a - Math.round(a), fb = b - Math.round(b);
        if (Math.hypot(fa, fb) < 0.16) { k = 1200 + (Math.round(a) + 8) * 32 + Math.round(b) + 8; setCol(k, GCOL.gold2); }
        else {
          const ia = Math.floor(a), ib = Math.floor(b);
          k = 1300 + (ia + 8) * 32 + ib + 8;
          setCol(k, jit(k, ((ia + ib) & 1) ? gIn : GCOL.ruby3, 0.08));
          const qa = a - ia - 0.5, qb = b - ib - 0.5;
          if (Math.abs(Math.hypot(qa, qb) - 0.18) < 0.025) paint[o] = 0.6;
        }
      } else if (kind === 6) {
        // base panel: inscribed scroll over a plinth of coloured pieces
        const sy = 0.05;
        if (Math.abs(Y - sy) < 0.2 && Math.abs(X) < 0.74) {
          k = 1400; setCol(k, GCOL.white);
          // pseudo lettering (painted strokes, not text)
          const cx = (X + 0.74) / 1.48 * 11, ci = Math.floor(cx), fx = cx - ci;
          const g = hash2(ci, 9, 1);
          const ly = (Y - sy) / 0.2;
          if (Math.abs(ly) < 0.55 && ci > 0 && ci < 10) {
            if (Math.abs(fx - 0.3) < 0.07 || (g > 0.4 && Math.abs(fx - 0.7) < 0.07) || (g > 0.7 && Math.abs(ly - 0.5) < 0.1 && fx > 0.25 && fx < 0.75) || (g < 0.3 && Math.abs(ly + 0.1) < 0.1 && fx > 0.25 && fx < 0.75)) paint[o] = 0.85;
          }
        } else if (Math.abs(Y - sy) < 0.26 && Math.abs(X) < 0.82) { k = 1401 + (X < 0 ? 0 : 1) + (Y > sy ? 2 : 0); setCol(k, GCOL.gold); }
        else if (Y < -0.55) { k = 1450 + Math.floor((X + 1) * 3); setCol(k, jit(k, [GCOL.green, GCOL.ruby, GCOL.purple][Math.floor((X + 1) * 3) % 3], 0.05)); }
        else { k = 600 + vor.id[o]; setCol(k, jit(k, gIn, 0.1)); }
      } else {
        // jewel quarries: diamonds in mixed deep colours with a painted rosette
        const a = (X + Y) * 2.2, b = (X - Y) * 2.2;
        const ia = Math.floor(a), ib = Math.floor(b);
        k = 1500 + (ia + 8) * 32 + ib + 8;
        const pal = [GCOL.blue, GCOL.ruby, GCOL.green, GCOL.purple, GCOL.blue3, GCOL.teal, GCOL.ruby3];
        setCol(k, jit(k, pal[Math.floor(hash2(ia, ib, 77) * pal.length)], 0.06));
        const qa = a - ia - 0.5, qb = b - ib - 0.5, rq = Math.hypot(qa, qb), an = Math.atan2(qb, qa);
        if (Math.abs(rq - (0.13 + 0.05 * Math.cos(an * 4))) < 0.022) paint[o] = 0.7;
      }
      id[o] = k;
    }
  }
  return { id, cols, paint };
}

export function stainedGlass(q) {
  const n = texSize(512, q), CX = 4, CY = 2, w = n * CX, h = n * CY;
  const rng = rngFor('stained');
  const id = new Int32Array(w * h), paint = new Float32Array(w * h);
  const colOf = new Map();
  for (let c = 0; c < CX * CY; c++) {
    const P = glassPanel(c, n, 'p' + c);
    const ox = (c % CX) * n, oy = Math.floor(c / CX) * n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const o = (oy + y) * w + ox + x, i = y * n + x;
      id[o] = P.id[i] + c * 100000; paint[o] = P.paint[i];
    }
    for (const [k, col] of P.cols) colOf.set(k + c * 100000, col);
  }
  const glassA = fbm(w, h, 12, rng, { octaves: 5, ay: 3 });
  const glassB = fbm(w, h, 40, rng, { octaves: 3 });
  const seeds = dots(w, h, Math.round(w * h * 0.0004), 0.4, 1.3 * n / 512, 'seeds');
  // lead came: id boundaries (cell edges are always lead), dilated to ~1.5 cm
  const bnd = new Float32Array(w * h);
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) {
    const r = id[y * w + (x + 1) % w], up = id[((y + 1) % h) * w + x];
    if (r !== id[o] || up !== id[o] || x % n === 0 || y % n === 0) bnd[o] = 1;
  }
  const came = boxBlur(bnd, w, h, Math.max(1, 3.6 * n / 512), 2);
  const matte = boxBlur(bnd, w, h, Math.max(1, 12 * n / 512), 2);   // painted matting darkens toward the leads
  const s = surface(w, h);
  const lead = hex('#36373a'), paintC = hex('#24180f');
  for (let o = 0; o < w * h; o++) {
    const c = colOf.get(id[o]) || GCOL.blue;
    const streak = 0.84 + 0.26 * (glassA[o] * 0.5 + 0.5) + 0.06 * glassB[o];
    const dens = 0.8 + 0.25 * hash2(id[o], 29) - 0.32 * sstep(0.04, 0.3, matte[o]);
    let col = [c[0] * streak * dens, c[1] * streak * dens, c[2] * streak * dens];
    col = mix3(col, [0.85, 0.9, 0.95], seeds[o] * 0.3);
    col = mix3(col, paintC, paint[o] * 0.88);
    const cm = sstep(0.1, 0.26, came[o]);
    s.R[o] = lerp(col[0], lead[0], cm); s.G[o] = lerp(col[1], lead[1], cm); s.B[o] = lerp(col[2], lead[2], cm);
    s.H[o] = 0.0026 * Math.sqrt(clamp01(came[o] * 2.2)) + 0.0002 * glassA[o] + 0.00006 * glassB[o];
    s.Ro[o] = lerp(0.06 + 0.06 * (glassB[o] * 0.5 + 0.5) + 0.3 * paint[o], 0.55, cm);
    s.Me[o] = cm;   // metal channel doubles as "opaque lead" mask for the emissive term
  }
  const r = pack(s, { tileX: 0.9 * CX, tileY: 0.9 * CY, aoRadii: [0.002, 0.006], aoWeights: [100, 30], aoAlbedo: 0.2 });
  r.mips = atlasMips(r, n, CX, CY, true);
  return r;
}

/** Clear leaded quarry glass: alpha in albedo.a (glass ~0.2, lead 1). */
export function clearGlass(q) {
  const N = texSize(512, q), w = N, h = N;
  const rng = rngFor('clearglass');
  const wob = fbm(w, h, 10, rng, { octaves: 4 });
  const grime = fbm(w, h, 4, rng, { octaves: 5 });
  const seeds = dots(w, h, Math.round(N * N * 0.0006), 0.4, 1.2 * N / 512, 'cseeds');
  const bnd = new Float32Array(w * h);
  const n = 4;
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) {
    const u = (x + 0.5) / w, v = (y + 0.5) / h;
    const a = (u + v) * n, b = (u - v) * n;
    const fa = Math.abs(a - Math.round(a)), fb = Math.abs(b - Math.round(b));
    bnd[o] = Math.min(fa, fb) * w / n;
  }
  const s = surface(w, h);
  s.A = new Float32Array(w * h);
  const tint = hex('#b9cbc2'), lead = hex('#3a3b3d'), dirt = hex('#7d7a6e');
  for (let o = 0; o < w * h; o++) {
    const cm = 1 - sstep(2.2 * w / 512, 3.6 * w / 512, bnd[o]);
    const gm = clamp01((grime[o] * 0.5 + 0.5 - 0.45) * 1.5) * (1 - sstep(3, 18 * w / 512, bnd[o]) * 0.6);
    let c = mix3(tint, dirt, gm * 0.6);
    c = mix3(c, [1, 1, 1], seeds[o] * 0.4);
    s.R[o] = lerp(c[0], lead[0], cm); s.G[o] = lerp(c[1], lead[1], cm); s.B[o] = lerp(c[2], lead[2], cm);
    s.A[o] = lerp(0.14 + 0.35 * gm + 0.2 * seeds[o], 1, cm);
    s.H[o] = 0.0022 * Math.sqrt(cm) + 0.0004 * wob[o];
    s.Ro[o] = lerp(0.05 + 0.4 * gm, 0.55, cm);
    s.Me[o] = cm * 0.6;
  }
  return pack(s, { tileX: 0.5, aoRadii: [0.002], aoWeights: [10], aoAlbedo: 0 });
}

// --------------------------------------------------------------- ivy atlas
export function ivy(q) {
  const N = texSize(512, q), w = N, h = N;
  const rng = rngFor('ivy');
  const s = surface(w, h);
  s.A = new Float32Array(w * h);
  const zb = new Float32Array(w * h).fill(-1);
  const fine = fbm(w, h, Math.round(N / 8), rng, { octaves: 2 });
  const blot = fbm(w, h, 8, rng, { octaves: 3 });
  const stemC = hex('#4a3d26');
  // stem: a meandering vine bottom->top with side branches
  const stems = [];
  let x = w * 0.5, y = 0, a = Math.PI / 2;
  while (y < h) { a += (rng.next() - 0.5) * 0.5; a = clamp(a, 1.1, 2.0); const nx = x + Math.cos(a) * 18, ny = y + Math.sin(a) * 18; stems.push([x, y, nx, ny, 3.2]); x = nx; y = ny; }
  const leaves = [];
  const mainCount = stems.length;
  for (let i = 0; i < mainCount; i += 1) {
    const [sx, sy] = stems[i];
    for (const side of [-1, 1]) {
      if (rng.next() < 0.45) continue;
      const ang = Math.PI / 2 + side * lerp(0.5, 1.4, rng.next());
      const L = lerp(20, 50, rng.next()) * N / 512;
      const ex = sx + Math.cos(ang) * L, ey = sy + Math.sin(ang) * L;
      stems.push([sx, sy, ex, ey, 1.6]);
      leaves.push({ x: ex, y: ey, ang: ang + (rng.next() - 0.5) * 0.8, size: lerp(60, 105, rng.next()) * N / 512, tone: rng.next(), yel: rng.next() < 0.15 ? rng.next() : 0 });
    }
  }
  for (const [ax, ay, bx, by, r] of stems) {
    const minx = Math.floor(Math.min(ax, bx) - r - 1), maxx = Math.ceil(Math.max(ax, bx) + r + 1), miny = Math.floor(Math.min(ay, by) - r - 1), maxy = Math.ceil(Math.max(ay, by) + r + 1);
    const dx = bx - ax, dy = by - ay, ll = dx * dx + dy * dy || 1;
    for (let yy = Math.max(0, miny); yy <= Math.min(h - 1, maxy); yy++) for (let xx = Math.max(0, minx); xx <= Math.min(w - 1, maxx); xx++) {
      const px = xx + 0.5 - ax, py = yy + 0.5 - ay; let t = clamp01((px * dx + py * dy) / ll);
      const d = Math.hypot(px - dx * t, py - dy * t);
      const cov = clamp01(r - d + 0.5);
      if (cov <= 0) continue;
      const o = yy * w + xx; const z = 0.1 + (1 - d / r) * 0.05;
      if (z > zb[o]) { zb[o] = z; s.A[o] = Math.max(s.A[o], cov); s.R[o] = stemC[0]; s.G[o] = stemC[1]; s.B[o] = stemC[2]; s.H[o] = 0.001 * (1 - d / r); s.Ro[o] = 0.7; }
    }
  }
  // leaves: 5-lobed palmate shapes, drawn in order (later on top)
  leaves.forEach((L, li) => {
    const R = L.size;
    const ca = Math.cos(L.ang), sa = Math.sin(L.ang);
    const lobes = [[0, 1.0], [1.15, 0.72], [-1.15, 0.72], [2.2, 0.5], [-2.2, 0.5]];
    const dark = mix3(hex('#16300f'), hex('#24461a'), L.tone), light = mix3(hex('#3d6a2a'), hex('#5a7d35'), L.tone);
    const yel = hex('#8a8a32');
    for (let yy = Math.max(0, Math.floor(L.y - R * 1.2)); yy <= Math.min(h - 1, Math.ceil(L.y + R * 1.2)); yy++) {
      for (let xx = Math.max(0, Math.floor(L.x - R * 1.2)); xx <= Math.min(w - 1, Math.ceil(L.x + R * 1.2)); xx++) {
        const px = xx + 0.5 - L.x, py = yy + 0.5 - L.y;
        // leaf frame: +Y_leaf points from petiole to tip
        const lx = px * sa - py * ca, ly = px * ca + py * sa;
        const lyy = ly + R * 0.15;  // petiole sits slightly inside the base notch
        const th = Math.atan2(lx, lyy), rr = Math.hypot(lx, lyy);
        let Rt = 0.5;
        for (const [la, amp] of lobes) { const d = th - la; Rt = Math.max(Rt, amp * Math.exp(-(d * d) / (2 * 0.42 * 0.42)) + 0.25); }
        if (Math.abs(th) > 2.75) Rt *= 0.6 + 0.4 * (Math.PI - Math.abs(th)) / (Math.PI - 2.75);
        Rt *= R * 0.55;
        const edge = Rt - rr;
        const cov = clamp01(edge + 0.5);
        if (cov <= 0) continue;
        const o = yy * w + xx;
        const z = 1 + li * 0.01 + (edge / R) * 0.002;
        if (z < zb[o]) continue;
        zb[o] = z;
        // veins along lobe directions
        let vein = 0;
        for (const [la] of lobes) { const vx = Math.sin(la), vy = Math.cos(la); const along = lx * vx + lyy * vy; const acr = Math.abs(lx * vy - lyy * vx); if (along > 0) vein = Math.max(vein, 1 - sstep(0.4, 1.4 * N / 512, acr)); }
        const dome = Math.sqrt(clamp01(edge / (R * 0.4)));
        let c = mix3(dark, light, clamp01(0.25 + 0.5 * (1 - rr / Rt) + 0.15 * fine[o]));
        if (L.yel) c = mix3(c, yel, L.yel * 0.6 * clamp01(blot[o] + 0.6));
        c = mix3(c, mix3(light, [0.75, 0.8, 0.5], 0.3), vein * 0.55);
        c = mix3(c, mix3(dark, [0.35, 0.3, 0.1], 0.3), (1 - sstep(0, 2.5, edge)) * 0.5);
        s.R[o] = c[0]; s.G[o] = c[1]; s.B[o] = c[2];
        s.A[o] = Math.max(s.A[o], cov);
        s.H[o] = 0.0025 * dome - 0.0006 * vein + 0.00015 * fine[o];
        s.Ro[o] = 0.38 + 0.1 * vein + 0.05 * fine[o];
      }
    }
  });
  // dilate colour into transparent texels so mip-mapped edges don't go black
  const s2 = { R: Float32Array.from(s.R), G: Float32Array.from(s.G), B: Float32Array.from(s.B) };
  for (let it = 0; it < 4; it++) for (let o = 0; o < w * h; o++) {
    if (s.A[o] > 0.01) continue;
    const yy = Math.floor(o / w), xx = o % w;
    let n = 0, r = 0, g = 0, b = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = wrapi(yy + dy, h) * w + wrapi(xx + dx, w); if (s.A[p] > 0.01 || (s2.R[p] + s2.G[p] + s2.B[p]) > 0) { n++; r += s2.R[p]; g += s2.G[p]; b += s2.B[p]; } }
    if (n) { s2.R[o] = r / n; s2.G[o] = g / n; s2.B[o] = b / n; }
  }
  s.R = s2.R; s.G = s2.G; s.B = s2.B;
  return pack(s, { tileX: 0.5, aoRadii: [0.003], aoWeights: [10], aoAlbedo: 0 });
}

// -------------------------------------------------------------------- grass
/** Clumped turf: tussocks of blades radiating from clump centres, three hue families. */
export function grass(q) {
  const N = texSize(512, q), w = N, h = N, T = 1.4, px = T / N;
  const rng = rngFor('grass');
  const s = surface(w, h);
  const soil = hex('#2a2418'), soil2 = hex('#3a3022');
  const low = fbm(w, h, 4, rng, { octaves: 4 });
  const fine = fbm(w, h, Math.round(N / 4), rng, { octaves: 2 });
  const fam = fbm(w, h, 3, rng, { octaves: 3 });
  for (let o = 0; o < w * h; o++) { const k = 0.8 + 0.3 * fine[o]; const c = mix3(soil, soil2, clamp01(0.5 + low[o])); s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k; s.H[o] = -0.004; s.Ro[o] = 0.95; }
  const zb = new Float32Array(w * h).fill(-1);
  // three families: fresh green, olive / straw, dark blue-green
  const FAM = [
    ['#2f4c1b', '#3b5c21', '#4a6b29', '#56742f', '#43632a'],
    ['#5a6430', '#6b6d38', '#7d7a44', '#6e6a38', '#857a45'],
    ['#22391a', '#2a4320', '#2f4a28', '#1f3418', '#355230'],
  ].map((f) => f.map(hex));
  const clumps = [];
  const nC = Math.round((T / 0.065) * (T / 0.065));
  for (let i = 0; i < nC; i++) {
    const x = rng.next() * w, y = rng.next() * h;
    const fv = fam[Math.floor(y) * w + Math.floor(x)] + (rng.next() - 0.5) * 0.5;
    clumps.push({ x, y, f: fv < -0.18 ? 2 : fv > 0.22 ? 1 : 0, r: lerp(0.025, 0.06, rng.next()) / px, tone: lerp(0.85, 1.12, rng.next()) });
  }
  const count = Math.round(N * N * 0.21);
  for (let i = 0; i < count; i++) {
    const cl = clumps[Math.floor(rng.next() * clumps.length)];
    const loose = rng.next() < 0.35;
    const ra = rng.next() * TAU, rr = (loose ? 3 : 1) * cl.r * Math.sqrt(rng.next());
    const x0 = cl.x + Math.cos(ra) * rr * 0.4, y0 = cl.y + Math.sin(ra) * rr * 0.4;
    // blades lean outward from the clump centre
    const a = ra + (rng.next() - 0.5) * 2.2;
    const L = (0.014 + rng.next() * 0.032) / px * (0.7 + 0.6 * (1 - rr / (cl.r * 2.5 + 1e-6))), wd = 0.5 + rng.next() * 0.7;
    const z = rng.next() * 0.6 + (1 - Math.min(1, rr / (cl.r * 2))) * 0.4;
    const pal = FAM[loose && rng.next() < 0.5 ? 1 : cl.f];
    const c = pal[Math.floor(rng.next() * pal.length)];
    const x1 = x0 + Math.cos(a) * L, y1 = y0 + Math.sin(a) * L;
    const minx = Math.floor(Math.min(x0, x1) - wd - 1), maxx = Math.ceil(Math.max(x0, x1) + wd + 1), miny = Math.floor(Math.min(y0, y1) - wd - 1), maxy = Math.ceil(Math.max(y0, y1) + wd + 1);
    const dx = x1 - x0, dy = y1 - y0, ll = dx * dx + dy * dy || 1;
    for (let yy = miny; yy <= maxy; yy++) for (let xx = minx; xx <= maxx; xx++) {
      const ppx = xx + 0.5 - x0, ppy = yy + 0.5 - y0; const t = clamp01((ppx * dx + ppy * dy) / ll);
      const d = Math.hypot(ppx - dx * t, ppy - dy * t);
      const r = wd * (1 - t * 0.7);
      if (d > r + 0.3) continue;
      const o = wrapi(yy, h) * w + wrapi(xx, w);
      const zz = z + t * 0.3;  // tips stand higher
      if (zz <= zb[o]) continue;
      zb[o] = zz;
      const k = (0.7 + 0.5 * t + 0.1 * fine[o]) * cl.tone;
      s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k;
      s.H[o] = 0.007 * zz + 0.0006 * (1 - d / Math.max(r, 0.3));
      s.Ro[o] = 0.7 + 0.12 * (1 - t);
    }
  }
  return pack(s, { tileX: T, aoRadii: [0.004, 0.015], aoWeights: [60, 20], aoAlbedo: 0.5 });
}

// --------------------------------------------------------------------- moss
export function moss(q) {
  const N = texSize(512, q), w = N, h = N, T = 1.0;
  const rng = rngFor('moss');
  const cush = voronoi(w, h, 9, 9, rng, 0.9);
  const mid = fbm(w, h, 8, rng, { octaves: 5 });
  const fuzz = fbm(w, h, Math.round(N / 3), rng, { octaves: 2 });
  const tips = fbm(w, h, Math.round(N / 10), rng, { octaves: 3 });
  const d1 = hex('#1d2f0e'), d2 = hex('#3a5216'), d3 = hex('#6d7d2a'), crev = hex('#2a2214');
  const s = surface(w, h);
  for (let o = 0; o < w * h; o++) {
    const dome = Math.sqrt(clamp01(cush.edge[o] / 0.25 + 0.25 * fuzz[o]));
    const hgt = dome * 0.45 + 0.55 * (mid[o] * 0.5 + 0.5);
    let c = mix3(d1, d2, clamp01(hgt + 0.2 * fuzz[o]));
    c = mix3(c, d3, clamp01((tips[o] - 0.2) * 2) * hgt * 0.7);
    c = mix3(crev, c, sstep(0.0, 0.22, hgt));
    const k = 0.85 + 0.3 * (fuzz[o] * 0.5 + 0.5);
    s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k;
    s.H[o] = 0.008 * hgt + 0.0018 * fuzz[o] + 0.0012 * tips[o];
    s.Ro[o] = 0.92 + 0.05 * fuzz[o];
  }
  return pack(s, { tileX: T, aoRadii: [0.005, 0.02], aoWeights: [40, 15], aoAlbedo: 0.5 });
}

// --------------------------------------------------------------------- dirt
export function dirt(q) {
  const N = texSize(512, q), w = N, h = N, T = 2.0, px = T / N;
  const rng = rngFor('dirt');
  const mid = fbm(w, h, 6, rng, { octaves: 6, gain: 0.55 });
  const fine = fbm(w, h, Math.round(N / 5), rng, { octaves: 2 });
  const damp = fbm(w, h, 3, rng, { octaves: 4 });
  const peb = voronoi(w, h, Math.round(T / 0.05), Math.round(T / 0.05), rng, 0.95);
  const twig = new Float32Array(w * h);
  for (let k = 0; k < 40; k++) { const x = rng.next() * w, y = rng.next() * h, a = rng.next() * TAU, L = (0.03 + rng.next() * 0.08) / px; stroke(twig, w, h, x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, 0.9, 1, 'max'); }
  const e1 = hex('#4a3b2b'), e2 = hex('#33281e'), pc = ['#5a534b', '#4d453d', '#625a50', '#43403c'].map(hex), tc = hex('#3b2a1a');
  const s = surface(w, h);
  for (let o = 0; o < w * h; o++) {
    let c = mix3(e1, e2, clamp01(0.5 + mid[o]));
    let H = 0.003 * mid[o] + 0.0006 * fine[o];
    let ro = 0.92;
    const pid = peb.id[o];
    const hasPeb = hash2(pid, 5) < 0.12;
    const pr = hash2(pid, 9) * 0.25 + 0.25;
    if (hasPeb && peb.f1[o] < pr) {
      const t = 1 - peb.f1[o] / pr;
      c = pc[Math.floor(hash2(pid, 2) * pc.length)]; H += 0.004 * Math.sqrt(t); ro = 0.75;
    }
    if (twig[o] > 0.3) { c = mix3(c, tc, twig[o]); H += 0.001 * twig[o]; }
    const dm = sstep(0.55, 0.75, damp[o] * 0.5 + 0.5);
    c = mix3(c, mix3(c, [0, 0, 0], 0.4), dm); ro = lerp(ro, 0.45, dm);
    const k = 1 + 0.06 * fine[o];
    s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k; s.H[o] = H; s.Ro[o] = ro;
  }
  return pack(s, { tileX: T, aoRadii: [0.004, 0.02], aoWeights: [60, 20], aoAlbedo: 0.5 });
}

// -------------------------------------------------------------------- water
export function water(q) {
  const N = texSize(512, q), w = N, h = N;
  const rng = rngFor('water');
  const a = fbm(w, h, 6, rng, { octaves: 6, gain: 0.5 });
  const b = fbm(w, h, 14, rng, { octaves: 4, gain: 0.55 });
  const s = surface(w, h);
  const c = hex('#0b1115');
  for (let o = 0; o < w * h; o++) { s.H[o] = 0.012 * a[o] + 0.004 * b[o]; s.R[o] = c[0]; s.G[o] = c[1]; s.B[o] = c[2]; s.Ro[o] = 0.04; }
  s.AO = new Float32Array(w * h).fill(1);
  return pack(s, { tileX: 3 });
}

// ------------------------------------------------------------------ candles
export function wax(q) {
  const w = texSize(128, q), h = texSize(256, q);
  const rng = rngFor('wax');
  const fine = fbm(w, h, 8, rng, { octaves: 3 });
  const drip = new Float32Array(w * h);
  for (let k = 0; k < 9; k++) {
    const x = rng.next() * w, L = h * lerp(0.1, 0.55, rng.next()), r = lerp(2, 5, rng.next()) * w / 128;
    stroke(drip, w, h, x, h - 2, x + (rng.next() - 0.5) * 4, h - L, r, 1, 'max');
    stroke(drip, w, h, x, h - L, x, h - L - r * 0.6, r * 1.35, 1, 'max');
  }
  const db = boxBlur(drip, w, h, 2, 1);
  const c1 = hex('#e8dcc0'), c2 = hex('#d6c49b');
  const s = surface(w, h);
  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++, o++) {
      const c = mix3(c1, c2, clamp01(0.5 + fine[o] * 0.8 - 0.25 * db[o]));
      const k = 1 + 0.05 * db[o] + 0.015 * Math.sin(v * 70 + fine[o] * 3) * (1 - db[o]);
      s.R[o] = c[0] * k; s.G[o] = c[1] * k; s.B[o] = c[2] * k;
      s.H[o] = 0.0012 * db[o] + 0.0002 * fine[o];
      s.Ro[o] = 0.38 + 0.1 * fine[o] - 0.08 * db[o];
    }
  }
  return pack(s, { tileX: 0.08, tileY: 0.16, aoRadii: [0.001], aoWeights: [30], aoAlbedo: 0.2 });
}

/** Flame sprite: rgb = colour (sRGB), a = alpha. UV: v=0 base, v=1 tip. */
export function flame(q) {
  const w = texSize(128, q), h = texSize(256, q);
  const rng = rngFor('flame');
  const turb = fbm(w, h, 4, rng, { octaves: 3, ay: 2 });
  const s = surface(w, h);
  s.A = new Float32Array(w * h);
  const core = hex('#fff2d0'), mid = hex('#ffb347'), edge = hex('#e0501a'), blue = hex('#4a6dff');
  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++, o++) {
      const u = (x + 0.5) / w * 2 - 1;
      const width = 0.62 * Math.pow(Math.sin(Math.PI * Math.pow(clamp01(v * 1.05), 0.62)), 1.1) * Math.pow(1 - v, 0.25);
      const d = Math.abs(u + turb[o] * 0.08 * v) / Math.max(width, 1e-3);
      const inside = clamp01(1 - d);
      const t = clamp01(1 - d * 0.9) * (1 - v * 0.6);
      let c = mix3(edge, mid, sstep(0.0, 0.5, t));
      c = mix3(c, core, sstep(0.5, 0.9, t));
      c = mix3(c, blue, (1 - sstep(0.04, 0.16, v)) * 0.6 * inside);
      s.R[o] = c[0]; s.G[o] = c[1]; s.B[o] = c[2];
      s.A[o] = Math.pow(inside, 0.7) * (1 - sstep(0.85, 1, v));
      s.Ro[o] = 1;
    }
  }
  return pack(s, { tileX: 0.05, aoRadii: [0.001], aoWeights: [0], aoAlbedo: 0 });
}

// ---------------------------------------------------------- detail maps
/**
 * Shared high-frequency detail (tiled densely in the triplanar shader):
 * rg = normal xy, b = roughness offset (0.5 = none), a = albedo factor (0.5 = none).
 */
export function detail(q, kind) {
  const N = texSize(256, q), w = N, h = N;
  const rng = rngFor('detail:' + kind);
  const H = new Float32Array(w * h), A = new Float32Array(w * h).fill(0.5), Rr = new Float32Array(w * h).fill(0.5);
  if (kind === 'stone') {
    const g = fbm(w, h, 32, rng, { octaves: 3, gain: 0.6 }), g2 = fbm(w, h, 8, rng, { octaves: 3 });
    const p = dots(w, h, Math.round(N * N * 0.004), 0.4, 1.3, 'dstone');
    for (let o = 0; o < w * h; o++) { H[o] = 0.6 * g[o] + 0.3 * g2[o] - 1.2 * p[o]; A[o] = 0.5 + 0.1 * g[o] - 0.18 * p[o]; Rr[o] = 0.5 + 0.08 * g2[o] + 0.1 * p[o]; }
  } else if (kind === 'wood') {
    const g = fbm(w, h, 24, rng, { octaves: 3, ay: 10 }), g2 = fbm(w, h, 64, rng, { octaves: 2, ay: 6 });
    for (let o = 0; o < w * h; o++) { const pore = clamp01((g2[o] - 0.3) * 3); H[o] = 0.4 * g[o] - 0.9 * pore; A[o] = 0.5 + 0.06 * g[o] - 0.12 * pore; Rr[o] = 0.5 + 0.08 * pore; }
  } else if (kind === 'metal') {
    const sc = new Float32Array(w * h);
    for (let k = 0; k < 260; k++) { const x = rng.next() * w, y = rng.next() * h, a = rng.next() * TAU, L = 6 + rng.next() * 40; stroke(sc, w, h, x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, 0.45, 0.4 + 0.6 * rng.next(), 'max'); }
    const g = fbm(w, h, 16, rng, { octaves: 3 });
    for (let o = 0; o < w * h; o++) { H[o] = 0.35 * g[o] - 0.6 * sc[o]; A[o] = 0.5 + 0.05 * g[o] + 0.08 * sc[o]; Rr[o] = 0.5 + 0.06 * g[o] - 0.12 * sc[o]; }
  } else {
    const g = fbm(w, h, 24, rng, { octaves: 4, gain: 0.6 }), g2 = fbm(w, h, 64, rng, { octaves: 2 });
    for (let o = 0; o < w * h; o++) { H[o] = 0.6 * g[o] + 0.4 * g2[o]; A[o] = 0.5 + 0.12 * g[o]; Rr[o] = 0.5 + 0.06 * g2[o]; }
  }
  const nrm = new Uint8Array(w * h * 4);
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) {
    const dx = (H[y * w + (x + 1) % w] - H[y * w + (x - 1 + w) % w]) * 0.5 * 1.6;
    const dy = (H[((y + 1) % h) * w + x] - H[((y - 1 + h) % h) * w + x]) * 0.5 * 1.6;
    const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    nrm[o * 4] = Math.round(clamp01(-dx * inv * 0.5 + 0.5) * 255);
    nrm[o * 4 + 1] = Math.round(clamp01(-dy * inv * 0.5 + 0.5) * 255);
    nrm[o * 4 + 2] = Math.round(clamp01(Rr[o]) * 255);
    nrm[o * 4 + 3] = Math.round(clamp01(A[o]) * 255);
  }
  return { w, h, nrm };
}

/** Tileable 3D macro-variation volume (64^3 RGBA8): four independent fBm fields. */
export function macro3d(q) {
  const N = q < 0.5 ? 16 : 64;
  const out = new Uint8Array(N * N * N * 4);
  for (let ch = 0; ch < 4; ch++) {
    const rng = rngFor('macro3d:' + ch);
    const acc = new Float32Array(N * N * N);
    let amp = 1, sum = 0;
    for (let oct = 0, P = 4; oct < 4 && P <= N / 2; oct++, P *= 2) {
      const lat = new Float32Array(P * P * P);
      for (let i = 0; i < lat.length; i++) lat[i] = rng.next() * 2 - 1;
      const k = P / N;
      for (let z = 0; z < N; z++) {
        const fz = z * k, iz = Math.floor(fz), tz = fz - iz, sz = tz * tz * (3 - 2 * tz), z0 = (iz % P) * P * P, z1 = ((iz + 1) % P) * P * P;
        for (let y = 0; y < N; y++) {
          const fy = y * k, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty), y0 = (iy % P) * P, y1 = ((iy + 1) % P) * P;
          for (let x = 0; x < N; x++) {
            const fx = x * k, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx), x0 = ix % P, x1 = (ix + 1) % P;
            const c00 = lat[z0 + y0 + x0] + (lat[z0 + y0 + x1] - lat[z0 + y0 + x0]) * sx;
            const c01 = lat[z0 + y1 + x0] + (lat[z0 + y1 + x1] - lat[z0 + y1 + x0]) * sx;
            const c10 = lat[z1 + y0 + x0] + (lat[z1 + y0 + x1] - lat[z1 + y0 + x0]) * sx;
            const c11 = lat[z1 + y1 + x0] + (lat[z1 + y1 + x1] - lat[z1 + y1 + x0]) * sx;
            const c0 = c00 + (c01 - c00) * sy, c1 = c10 + (c11 - c10) * sy;
            acc[(z * N + y) * N + x] += (c0 + (c1 - c0) * sz) * amp;
          }
        }
      }
      sum += amp; amp *= 0.5;
    }
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < acc.length; i++) { if (acc[i] < mn) mn = acc[i]; if (acc[i] > mx) mx = acc[i]; }
    for (let i = 0; i < acc.length; i++) out[i * 4 + ch] = Math.round((acc[i] - mn) / (mx - mn) * 255);
  }
  return { size: N, data: out };
}
