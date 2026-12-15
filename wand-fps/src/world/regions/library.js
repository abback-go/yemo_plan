// OWNER: world. The Great Library: 16 m nave with clustered piers, aisles of
// book stacks under rib vaults, upper galleries (timber ceilings, stairs at
// the north end), clerestory with stained glass, 26 m quadripartite nave
// vault with gilded bosses, rose window over the great doors, a polygonal
// apse with tall lancets and a raised dais for the orrery. Outside: buttresses,
// flying buttresses, lean-to gallery roofs, slate nave roof and a flèche.
import { Part, Acc, M, fine } from '../kit/mesher.js';
import { Frame } from '../kit/frame.js';
import { facade } from '../kit/facade.js';
import {
  wallPanel, traceryWindow, hoodMould, archivolt, ribVault, column, buttress, balustrade, stairFlight, gableRoof, leanRoof,
  pinnacle, spire, roseWindow, flyingButtress, course, stringCourse, cornice, surface, vaultG, rib,
} from '../kit/gothic.js';
import { canopyNiche, blindArcade, floorMedallion, ledgerStone } from '../kit/ornament.js';
import { LIB as L, FL } from '../layout.js';

const PI = Math.PI;

export function buildLibrary(W) {
  const { mesh, solids } = W;
  mesh.setRegion('library');
  const Z = 'library', ZG = 'gallery';
  const yL = FL.lib, yG = FL.gal, yW = FL.walk;
  const xi = L.x, xo = L.x + L.wallT;          // outer walls: inner / outer face
  const zS = L.z0, zN = L.z1;                   // nave bays z -44 … -92
  const zp = (k) => zS - k * L.bay;             // pier lines k = 0..8
  const zc = (k) => zS - (k + 0.5) * L.bay;     // bay centres k = 0..7
  const px = L.pierX, aT = 0.9, xa = px + aT / 2, xn = px - aT / 2;   // arcade wall: 7.75 … 8.65
  const STAIR = [4, 5];
  const ys = L.vaultSpring, rise = L.vaultRise;

  W.windowAnchor = (f, x, y, z) => {
    const p = f.p(x, y, z), d = f.d(0, 0, 1);
    W.light('window', null, p[0], p[1], p[2], [-d[0], 0, -d[2]], p[1] > 6.8 ? ZG : Z);
  };

  // ============================================================== floors
  {
    const Mc = mesh.acc('stone_marble_checker~f'), F = mesh.acc('stone_floor_flag'), T = mesh.acc('stone_trim~f');
    // nave: flagstone field; each bay carries a framed marble panel (inlaid
    // 6 mm proud) between transverse trim bands at the pier lines; the door
    // bay holds a compass medallion, the dais bay concentric rings
    F.box(-xn, -0.4, zN, xn, yL, zS, 1);
    F.box(xn, -0.4, zN, xi, yL, zS, 1); F.box(-xi, -0.4, zN, -xn, yL, zS, 1);
    T.box(xn - 0.3, yL, zN, xn, yL + 0.012, zS, 1); T.box(-xn, yL, zN, -xn + 0.3, yL + 0.012, zS, 1);
    T.box(xn - 0.62, yL, zN, xn - 0.5, yL + 0.01, zS, 1); T.box(-xn + 0.5, yL, zN, -xn + 0.62, yL + 0.01, zS, 1);
    for (let k = 0; k <= 8; k++) { const z = zp(k); T.box(-xn + 0.3, yL, z - 0.22, xn - 0.3, yL + 0.011, z + 0.22, 1); }
    // bay panels: trim frame + dark marble border around a flagstone field
    // with an inlaid marble lozenge (trim-edged) and a dark roundel ringed in
    // brass at its centre — the checker reads as an inlay, not a chessboard
    const PX = 5.2, Br = mesh.acc('metal_brass~f'), Dk = mesh.acc('stone_ashlar_dark~f');
    for (let k = 1; k <= 6; k++) {
      const za = zp(k) - 0.75, zb = zp(k + 1) + 0.75, zm = (za + zb) / 2, hz = (za - zb) / 2;
      T.box(-PX - 0.24, yL, zb - 0.24, PX + 0.24, yL + 0.009, zb, 1); T.box(-PX - 0.24, yL, za, PX + 0.24, yL + 0.009, za + 0.24, 1);
      T.box(-PX - 0.24, yL, zb, -PX, yL + 0.009, za, 1); T.box(PX, yL, zb, PX + 0.24, yL + 0.009, za, 1);
      Dk.box(-PX, yL, zb, PX, yL + 0.007, zb + 0.3, 1); Dk.box(-PX, yL, za - 0.3, PX, yL + 0.007, za, 1);
      Dk.box(-PX, yL, zb + 0.3, -PX + 0.3, yL + 0.007, za - 0.3, 1); Dk.box(PX - 0.3, yL, zb + 0.3, PX, yL + 0.007, za - 0.3, 1);
      Br.box(-PX - 0.36, yL, zb - 0.36, PX + 0.36, yL + 0.007, zb - 0.32, 1);
      Br.box(-PX - 0.36, yL, za + 0.32, PX + 0.36, yL + 0.007, za + 0.36, 1);
      const lx = PX - 0.75, lz = hz - 0.62;
      const loz = [[lx, yL + 0.006, zm], [0, yL + 0.006, zm + lz], [-lx, yL + 0.006, zm], [0, yL + 0.006, zm - lz]];
      Mc.poly(loz, [0, yL - 10, zm]);
      for (let i = 0; i < 4; i++) {
        const a = loz[i], b = loz[(i + 1) % 4], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
        T.obox((a[0] + b[0]) / 2, yL + 0.0045, (a[2] + b[2]) / 2, l + 0.2, 0.009, 0.16, Math.atan2(-(b[2] - a[2]), b[0] - a[0]));
      }
      Dk.lathe([[0.72, yL + 0.008], [0, yL + 0.008]], 24, { cx: 0, cz: zm, flat: false });
      Br.lathe([[0.8, yL + 0.009], [0.72, yL + 0.009]], 24, { cx: 0, cz: zm, flat: false });
    }
    mesh.place(floorMedallion({ r: 2.5 }), M(0, yL, zc(0)));
    // brass ledger stones along the arcade margins near the dais
    for (const s of [-1, 1]) for (const z of [-81.6, -84.6, -88.4]) mesh.place(ledgerStone({}), M(s * 6.55, yL, z));
    const apse = [[0, yL, L.apseZ]];
    for (let k = 0; k <= 5; k++) { const th = (k * PI) / 5; apse.push([Math.cos(th) * L.apseR, yL, L.apseZ - Math.sin(th) * L.apseR]); }
    mesh.acc('stone_floor_flag').poly(apse, [0, -10, L.apseZ]);
    // rings around the dais: stone band, brass lines, rune dashes
    {
      const d = L.dais, Br = mesh.acc('metal_brass~f'), D = mesh.acc('stone_ashlar_dark~f');
      T.lathe([[6.05, yL + 0.01], [5.55, yL + 0.01]], 64, { cx: 0, cz: d.z, a0: 0, a1: PI, flat: false });
      for (const rr of [6.12, 5.48, 4.95]) Br.lathe([[rr + 0.022, yL + 0.012], [rr - 0.022, yL + 0.012]], 64, { cx: 0, cz: d.z, a0: 0, a1: PI, flat: false });
      for (let i = 0; i < 26; i++) {
        const a = (i + 0.5) / 26 * PI, rr = 5.2;
        D.obox(Math.cos(a) * rr, yL + 0.004, d.z + Math.sin(a) * rr, 0.09, 0.01, i % 3 === 0 ? 0.32 : 0.2, PI / 2 - a);
      }
    }
    solids.box(-xi, -0.5, zN, 0, yL, zS, 'stone', { nav: false });
    solids.box(0, -0.5, zN, xi, yL, zS, 'stone', { nav: false });
    solids.box(-L.apseR, -0.5, L.apseZ - L.apseR, L.apseR, yL, zN, 'stone', { nav: false });
    // great door threshold + steps down to the cloister walk
    T.box(-1.75, -0.2, zS, 1.75, yL, -42, 1);
    solids.box(-1.75, -0.5, zS, 1.75, yL, -42, 'stone', { nav: false });
    T.box(-2.4, 0, -42, 2.4, yW + 0.15, -41.55, 1);
    solids.box(-2.4, 0, -42, 2.4, yW + 0.15, -41.55, 'stone', { nav: false });
    // west door threshold (passage floor 0.3 → library 0.6)
    T.box(-xo, -0.2, L.westDoorZ - 1.25, -xi, yL, L.westDoorZ + 1.25, 1);
    solids.box(-xo, -0.5, L.westDoorZ - 1.25, -xi, yL, L.westDoorZ + 1.25, 'stone', { nav: false });
    T.box(-xo - 0.45, 0, L.westDoorZ - 1.4, -xo, yW + 0.15, L.westDoorZ + 1.4, 1);
    solids.box(-xo - 0.45, 0, L.westDoorZ - 1.4, -xo, yW + 0.15, L.westDoorZ + 1.4, 'stone', { nav: false });
    // exterior ground around the library (seen past the buttresses)
    mesh.acc('grass').box(-60, -0.6, -125, 60, -0.02, -42, 1);
  }

  // ========================================================== south wall
  {
    const gH = 8.6, nw = 2 * xa, nh = L.wallTop - yW;
    const fS = new Frame(-xa, yW, -43, 0);       // local x from -8.65; +z = cloister face
    mesh.place(wallPanel({
      w: nw, h: nh, t: 2.0, doors: [{ x: xa, w: 3.4, hs: 3.4 + (yL - yW), r: 1.9 }],
      circles: [{ x: xa, y: 17.2 - yW, r: 4.2, n: 48 }], top: [[nw, nh], [xa, nh + gH], [0, nh]],
    }), fS.m());
    mesh.place(roseWindow({ R: 4.2, N: 12, d: 0.3 }), M(0, 17.2, -43));
    W.light('window', null, 0, 17.2, -43.8, [0, 0, -1], Z);
    // canopied founders' statues flanking the rose, above the cloister roof
    {
      const niche = canopyNiche({ w: 1.15, h: 2.9, depth: 0.72 });
      for (const [x, pose] of [[-6.4, 'book'], [6.4, 'lantern']]) {
        mesh.place(niche, M(x, 13.7, -42.0));
        W.prop('statue_scholar', x, 13.7, -42.0 + 0.38, 0, 'cloister', { pose }, 1.2);
      }
    }
    // portal (cloister side) and inner arch
    mesh.place(archivolt({ s: 3.4, r: 1.9, orders: 3, jamb: 3.4 + (yL - yW), step: 0.2, roll: 0.22, depth: 0.22 }), fS.m(xa, 0, 1.02));
    mesh.place(archivolt({ s: 3.4, r: 1.9, orders: 2, jamb: 3.4, step: 0.2, roll: 0.22, depth: 0.2 }), M(0, yL, zS - 0.02, PI));
    // exterior courses above the cloister roof, gable coping + finial
    const ex = new Acc(512);
    course(ex, stringCourse(0.24, 0.17), 0, nw, 10.45 - yW);
    course(ex, stringCourse(0.24, 0.17), 0, nw, 22.4 - yW);
    course(ex, cornice(0.45, 0.32), 0, nw, nh - 0.45);
    mesh.acc('stone_trim').stamp(ex, fS.m(0, 0, 1.0));
    const inn = new Acc(512);
    course(inn, stringCourse(0.24, 0.16), 0, nw, 7.0 - yW);
    course(inn, stringCourse(0.24, 0.16), 0, nw, 12.6 - yW);
    mesh.acc('stone_trim').stamp(inn, fS.m(0, 0, -1.0, 0, 1, 1, -1));
    const Tg = mesh.acc('stone_trim');
    const gy0 = L.wallTop, gy1 = L.wallTop + gH;
    for (const s of [-1, 1]) {
      Tg.hexa([[s * (xa + 0.15), gy0 - 0.05, -44.1], [0, gy1 - 0.05, -44.1], [0, gy1 - 0.05, -41.9], [s * (xa + 0.15), gy0 - 0.05, -41.9],
        [s * (xa + 0.15), gy0 + 0.3, -44.1], [0, gy1 + 0.3, -44.1], [0, gy1 + 0.3, -41.9], [s * (xa + 0.15), gy0 + 0.3, -41.9]]);
    }
    mesh.place(pinnacle({ w: 0.9, h: 4.2 }), M(0, gy1 + 0.2, -43));
    // flanking octagonal turrets with spirelets (rise above the cloister roof)
    for (const s of [-1, 1]) {
      const cx = s * (xa + 0.35), cz = -42.3;
      const A = mesh.acc('stone_ashlar'), T = mesh.acc('stone_trim');
      T.lathe([[0.2, 9.6], [1.15, 10.7], [1.15, 10.9]], 8, { cx, cz, flat: true, phase: PI / 8 });
      A.lathe([[1.05, 10.9], [1.05, 31.2]], 8, { cx, cz, flat: true, phase: PI / 8 });
      for (const y of [17.0, 24.5]) T.lathe([[1.05, y], [1.18, y + 0.1], [1.18, y + 0.25], [1.05, y + 0.35]], 8, { cx, cz, flat: true, phase: PI / 8 });
      T.lathe([[1.05, 31.2], [1.3, 31.45], [1.3, 31.75], [0, 31.75]], 8, { cx, cz, flat: true, phase: PI / 8 });
      mesh.place(spire({ r: 1.1, h: 6.5, segs: 8 }), M(cx, 31.75, cz));
      mesh.acc('stone_ashlar_dark').box(cx - 0.12, 26.0, cz + 0.98, cx + 0.12, 27.6, cz + 1.07);
    }
    // aisle south walls (gallery windows above the cloister roof)
    for (const s of [-1, 1]) {
      const f = new Frame(s > 0 ? xa : -xo, yW, -43, 0);
      const w = xo - xa, h = 15.0 - yW, wx = s > 0 ? 12.0 - xa : xo - 12.0;
      const win = { x: wx, y: 10.8 - yW, w: 2.0, hs: 1.6, r: 1.4 };
      mesh.place(wallPanel({ w, h, t: 2.0, windows: [win] }), f.m());
      mesh.place(traceryWindow({ w: win.w, hs: win.hs, r: win.r, lights: 2 }), f.m(win.x, win.y, -0.2));
      mesh.place(hoodMould({ s: win.w, r: win.r, off: 0.12 }), f.m(win.x, win.y + win.hs, 1.0));
      W.light('window', null, s * 12.0, 12.2, -43.6, [0, 0, -1], ZG);
      const e2 = new Acc(256);
      course(e2, stringCourse(0.24, 0.17), 0, w, 10.45 - yW);
      course(e2, cornice(0.45, 0.32), 0, w, h - 0.45);
      mesh.acc('stone_trim').stamp(e2, f.m(0, 0, 1.0));
      mesh.place(balustrade({ len: w, h: 1.0, t: 0.22 }), f.m(0, h, 0.85));
      solids.box(s > 0 ? xa : -xo, 0, zS, s > 0 ? xo : -xa, 15.0, -42, 'stone');
    }
    solids.box(-xa, 0, zS, -1.7, L.wallTop, -42, 'stone');
    solids.box(1.7, 0, zS, xa, L.wallTop, -42, 'stone');
    solids.box(-1.7, yL + 3.4 + 1.9 * 0.55, zS, 1.7, L.wallTop, -42, 'stone', { nav: false });
  }

  // ========================================================= outer walls
  const floorsW = [{ sill: 2.4, w: 2.0, hs: 2.0, r: 1.6 }, { sill: 8.6, w: 2.2, hs: 3.0, r: 1.6 }];
  const bspec = { w: 1.3, stages: [[2.4, 6.0], [1.9, 5.0], [1.4, 3.6]], pinH: 4.2 };
  const wallSpec = { L: 50, H: 15, t: L.wallT, floors: floorsW, courses: [7.2], plinthH: 0.75, buttressSpec: bspec, top: { cornice: true, parapet: 'pierced', ph: 1.0 }, zone: Z, collide: true };
  // east: local x runs north from z -42 (bay 0 = 2 m return, then 8 bays)
  {
    const bays = [{ x0: 0, x1: 2, floors: [false, false] }];
    for (let k = 0; k < 8; k++) bays.push({ x0: 2 + 6 * k, x1: 8 + 6 * k, floors: [!STAIR.includes(k), true] });
    facade(W, new Frame(xo, 0, -42, PI / 2), { ...wallSpec, bays, buttressX: [0.65, 8, 14, 20, 26, 32, 38, 44, 49.35] });
  }
  // west: local x runs south from z -92; passage (z > -66) hides the lower wall
  const fWo = new Frame(-xo, 0, zN, -PI / 2);
  {
    const bays = [];
    for (let k = 7; k >= 0; k--) {
      const x0 = 6 * (7 - k);
      const b = { x0, x1: x0 + 6, floors: [k >= 6, true] };
      if (k === 2) b.door = { w: 2.4, hs: 3.2, r: 1.3, open: true, orders: 1 };
      bays.push(b);
    }
    bays.push({ x0: 48, x1: 50, floors: [false, false] });
    facade(W, fWo, { ...wallSpec, bays, buttressX: [0.65, 6, 12, 18, 24] });
    const ub = buttress({ w: 1.3, stages: [[1.4, 6.6]], pinH: 4.2, mat: 'stone_ashlar', trim: 'stone_trim' });
    for (const x of [30, 36, 42]) mesh.place(ub, fWo.m(x, 8.0, 0));
  }
  // north walls of the aisles
  for (const s of [-1, 1]) {
    facade(W, new Frame(s > 0 ? xo : -xa, 0, zN - L.wallT, PI), {
      L: xo - xa, H: 15, t: L.wallT, bays: [{ x0: 0, x1: xo - xa }], floors: [{ sill: 2.4, w: 2.0, hs: 2.0, r: 1.6 }, { sill: 8.6, w: 2.2, hs: 3.0, r: 1.6 }],
      courses: [7.2], plinthH: 0.75, buttressSpec: null, top: { cornice: true, parapet: 'pierced', ph: 1.0 }, zone: Z, collide: true,
    });
  }
  // interior: aisle wall shafts, gallery corbels
  {
    const sh = column({ h: L.aisleSpring - yL, r: 0.14, shafts: 0, baseH: 0.4, capH: 0.42, segs: 7, octBase: false, foliate: false });
    const T = mesh.acc('stone_trim');
    for (let k = 0; k <= 8; k++) for (const s of [-1, 1]) {
      const z = zp(k);
      if (!(STAIR.includes(k) || STAIR.includes(k - 1))) mesh.place(sh, M(s * (xi - 0.14), yL, z === zS ? z - 0.14 : z === zN ? z + 0.14 : z));
      T.box(s > 0 ? xi - 0.5 : -xi, 13.3, z - 0.3, s > 0 ? xi : -xi + 0.5, 13.95, z + 0.3);
      T.box(s > 0 ? xa : -xa - 0.4, 13.3, z - 0.3, s > 0 ? xa + 0.4 : -xa, 13.95, z + 0.3);
    }
  }

  // ===================================================== nave arcade walls
  {
    const arches = [], wins = [];
    for (let k = 0; k < 8; k++) {
      const x = 3 + 6 * k;
      arches.push({ x, w: 5.1, hs: 0.01, r: L.arcRise });
      wins.push({ x, y: yG - L.arcSpring, w: 4.2, hs: L.galSpring - yG, r: L.galRise });
      wins.push({ x, y: 16.2 - L.arcSpring, w: 3.0, hs: 4.8, r: 1.9 });
    }
    const panel = wallPanel({ w: 48, h: L.wallTop - L.arcSpring, t: aT, doors: arches, windows: wins });
    const pier = column({ h: L.arcSpring - yL, r: 0.46, shafts: 8, shaftR: 0.36, baseH: 0.6, capH: 0.62 });
    const vshaft = column({ h: ys - L.arcSpring, r: 0.13, shafts: 0, baseH: 0.28, capH: 0.5, octBase: false, segs: 6, foliate: false });
    const bal = balustrade({ len: 4.2, h: 1.05, t: 0.22 });
    const avG = archivolt({ s: 5.1, r: L.arcRise, orders: 2, roll: 0.24, depth: 0.2, step: 0.2 });
    const avGal = archivolt({ s: 4.2, r: L.galRise, orders: 1, jamb: L.galSpring - yG, roll: 0.2, depth: 0.18 });
    const clere = traceryWindow({ w: 3.0, hs: 4.8, r: 1.9, lights: 3 });
    const hoodC = hoodMould({ s: 3.0, r: 1.9, off: 0.12 });
    // paired colonettes with foliate capitals in every gallery-opening reveal
    const revealSh = column({ h: L.galSpring - yG, r: 0.085, shafts: 0, baseH: 0.28, capH: 0.32, segs: 6, octBase: false, foliate: true });
    const oath = ['banner_lantern', 'banner_thorn', 'banner_deep'];
    for (const s of [-1, 1]) {
      const f = s > 0 ? new Frame(px, L.arcSpring, zS, PI / 2) : new Frame(-px, L.arcSpring, zN, -PI / 2);   // local +z = aisle side
      mesh.place(panel, f.m());
      const zOf = (x) => (s > 0 ? zS - x : zN + x);
      for (let k = 0; k < 8; k++) {
        const x = 3 + 6 * k;
        mesh.place(avG, f.m(x, 0, -aT / 2 - 0.01, PI));
        mesh.place(avG, f.m(x, 0, aT / 2 + 0.01));
        mesh.place(avGal, f.m(x, yG - L.arcSpring, -aT / 2 - 0.01, PI));
        mesh.place(avGal, f.m(x, yG - L.arcSpring, aT / 2 + 0.01));
        mesh.place(bal, f.m(x - 2.1, yG - L.arcSpring, 0));
        for (const t of [-1, 1]) for (const q of [-0.2, 0.2]) mesh.place(revealSh, f.m(x + t * (2.1 - 0.095), yG - L.arcSpring, q));
        mesh.place(clere, f.m(x, 16.2 - L.arcSpring, 0));
        mesh.place(hoodC, f.m(x, 21.0 - L.arcSpring, -aT / 2, PI));
        mesh.place(hoodC, f.m(x, 21.0 - L.arcSpring, aT / 2));
        const z = zOf(x);
        W.light('window', null, s * (xn - 0.1), 18.6, z, [-s, 0, 0], Z);
        solids.box(s * px - 0.15, yG, z - 2.1, s * px + 0.15, yG + 1.05, z + 2.1, 'stone', { cover: 'low', zone: ZG });
        if (k % 2 === 1) W.prop(oath[((k - 1) / 2 + (s > 0 ? 1 : 0)) % 3], s * (xn - 0.08), yG + 1.0, z, s > 0 ? -PI / 2 : PI / 2, Z, { width: 1.5, length: 4.6, drape: 'balustrade' });
      }
      for (let k = 0; k <= 8; k++) {
        const x = 6 * k, z = zOf(x);
        if (k > 0 && k < 8) {
          mesh.place(pier, M(s * px, yL, z));
          solids.box(s * px - 0.62, yL, z - 0.62, s * px + 0.62, L.arcSpring, z + 0.62, 'stone', { cover: 'high', zone: Z });
        } else {
          mesh.place(pier, M(s * px, yL, z + (k === 0 ? -0.0 : 0.0)));
        }
        for (const [dx, dz] of [[-0.3, -0.1], [0, -0.17], [0.3, -0.1]]) mesh.place(vshaft, f.m(x + dx, 0, -aT / 2 + dz));
        // gallery piers between openings
        solids.box(s * px - aT / 2, yG, z - 0.9, s * px + aT / 2, L.galSpring + L.galRise, z + 0.9, 'stone', { nav: k > 0 && k < 8 });
      }
      // interior string courses on the nave face; band colliders
      const sc = new Acc(512);
      course(sc, stringCourse(0.26, 0.16), 0, 48, yG - L.arcSpring - 0.3);
      course(sc, stringCourse(0.24, 0.15), 0, 48, 16.2 - L.arcSpring - 0.35);
      mesh.acc('stone_trim').stamp(sc, f.m(0, 0, -aT / 2, 0, 1, 1, -1));
      solids.box(s * px - aT / 2, L.arcSpring, zN, s * px + aT / 2, yG, zS, 'stone', { nav: false });
      solids.box(s * px - aT / 2, L.galSpring + L.galRise, zN, s * px + aT / 2, L.wallTop, zS, 'stone', { nav: false });
    }
  }

  // ============================================================= vaults
  {
    const vp = new Part();
    for (let k = 0; k < 8; k++) {
      ribVault(vp, { x0: -xn, x1: xn, z0: zp(k + 1), z1: zp(k), ys, rise, webMat: 'plaster_wall~f', ribMat: 'stone_trim~f', bossMat: 'metal_gold_leaf~f', n: 6, ribs: { tz0: true, tz1: k === 0, wx0: true, wx1: true }, ribW: 0.3, ribD: 0.32, boss: 0.55 });
      for (const s of [-1, 1]) {
        if (STAIR.includes(k)) continue;
        ribVault(vp, {
          x0: s > 0 ? xa : -xi, x1: s > 0 ? xi : -xa, z0: zp(k + 1), z1: zp(k), ys: L.aisleSpring, rise: L.aisleRise, webMat: 'plaster_wall~f', ribMat: 'stone_trim~f', bossMat: 'stone_trim~f',
          n: 5, ribs: { tz0: true, tz1: k === 0 || STAIR.includes(k - 1), wx0: true, wx1: true }, ribW: 0.22, ribD: 0.22, boss: 0.3,
        });
      }
    }
    // ridge rib along the crown (vaults sit under the slate roof, which casts
    // the moon shadow, so the vault surfaces themselves go in fine buckets)
    vp.acc('stone_trim~f').sweep(rib(0.26, 0.26), [[0, ys + rise - 0.02, zS], [0, ys + rise - 0.02, zN]], [1, 0, 0], { nDown: true, capStart: true, capEnd: true });
    // apse half-vault: five cells + ribs to a gilded boss
    const R = xn, cz = L.apseZ;
    const V = (k) => { const th = PI - (k * PI) / 5; return [Math.cos(th) * R, cz - Math.sin(th) * R]; };
    const web = vp.acc('plaster_wall~f'), Rb = vp.acc('stone_trim~f');
    for (let k = 0; k < 5; k++) {
      const [ax, az] = V(k), [bx, bz] = V(k + 1);
      const P = (u, v) => {
        const ex = ax + (bx - ax) * u, ez = az + (bz - az) * u;
        const rho = (1 - v) * (1 - 0.28 * Math.sin(PI * u));
        return [ex * (1 - v), ys + rise * vaultG(rho), cz + (ez - cz) * (1 - v)];
      };
      webDown(web, P, 8, 7);
      if (k > 0) {
        const pts = [];
        for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push([ax * (1 - t), ys + rise * vaultG(1 - t) - 0.02, cz + (az - cz) * (1 - t)]); }
        const dx = -ax, dz = cz - az, l = Math.hypot(dx, dz);
        Rb.sweep(rib(0.3, 0.32), pts, [-dz / l, 0, dx / l], { nDown: true, capStart: true, capEnd: true });
      }
    }
    const B = vp.acc('metal_gold_leaf~f'), yb = ys + rise, b = 0.6;
    B.lathe([[0, yb - b * 0.9], [b * 0.55, yb - b * 0.75], [b * 0.85, yb - b * 0.4], [b, yb - b * 0.1], [b * 0.7, yb + 0.02], [0, yb + 0.02]], 12, { cx: 0, cz, flat: false });
    mesh.place(vp);
  }

  // ================================================ galleries + stairs
  {
    const Wf = mesh.acc('wood_floor_plank'), Wd = mesh.acc('wood_dark');
    for (const s of [-1, 1]) {
      const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
      const slabs = [[xa, zS, xi, L.stairZ0], [xa, L.stairZ0, L.stairX0, L.stairZ1], [xa, L.stairZ1, xi, zN]];
      for (const [x0, z0, x1, z1] of slabs) {
        const [a, b] = X(x0, x1);
        Wf.box(a, yG - 0.4, z1, b, yG, z0);
        solids.box(a, yG - 0.4, z1, b, yG, z0, 'wood', { nav: false });
      }
      // timber ceiling + beams
      const [c0, c1] = X(xa, xi);
      Wd.box(c0, 14.2, zN, c1, 14.45, zS, 2);
      for (let z = zS - 0.75; z > zN; z -= 1.5) Wd.box(c0, 13.92, z - 0.11, c1, 14.2, z + 0.11, 3);
      for (let k = 0; k <= 8; k++) Wd.box(c0, 13.75, zp(k) - 0.22, c1, 14.2, zp(k) + 0.22, 3);
      // flat timber ceiling under the slab in the stair bays
      for (let z = zp(4) - 0.75; z > zp(6); z -= 1.5) {
        const inHole = z < L.stairZ0 + 0.2 && z > L.stairZ1 - 0.2;
        const [b0, b1] = X(xa, inHole ? L.stairX0 - 0.05 : xi);
        Wd.box(b0, yG - 0.7, z - 0.12, b1, yG - 0.4, z + 0.12, 3);
      }
      // stairs (climb along -z), side wall with coping, ramp collider
      const sx = s * (L.stairX0 + (xi - L.stairX0) / 2), xe = s * L.stairX0, xw = s * (L.stairX0 - 0.22);
      mesh.place(stairFlight({ w: xi - L.stairX0, rise: yG - yL, run: L.stairZ0 - L.stairZ1, steps: 32 }), M(sx, yL, L.stairZ0));
      const A = mesh.acc('stone_ashlar'), T = mesh.acc('stone_trim');
      const r0 = yL + 1.0, r1 = yG + 1.1, z0 = L.stairZ0, z1 = L.stairZ1;
      A.hexa([[xw, yL, z0], [xe, yL, z0], [xe, yL, z1], [xw, yL, z1], [xw, r0, z0], [xe, r0, z0], [xe, r1, z1], [xw, r1, z1]]);
      T.hexa([[xw - s * 0.05, r0, z0], [xe + s * 0.05, r0, z0], [xe + s * 0.05, r1, z1], [xw - s * 0.05, r1, z1],
        [xw - s * 0.05, r0 + 0.12, z0], [xe + s * 0.05, r0 + 0.12, z0], [xe + s * 0.05, r1 + 0.12, z1], [xw - s * 0.05, r1 + 0.12, z1]]);
      const xA = s * L.stairX0, xB = s * xi;
      const pa = [xA, yL + 0.1, z0], pb = [xB, yL + 0.1, z0], pc = [xB, yG + 0.1, z1], pd = [xA, yG + 0.1, z1];
      solids.tris([[pa, pb, pc], [pa, pc, pd]], 'stone');
      const xr = s * (L.stairX0 - 0.11);
      solids.tris([[[xr, yL, z0], [xr, r0 + 0.12, z0], [xr, r1 + 0.12, z1]], [[xr, yL, z0], [xr, r1 + 0.12, z1], [xr, yL, z1]]], 'stone');
      // stair mass below the ramp (blocks ground-level nav, never touches the ramp surface)
      for (let j = 0; j < 8; j++) {
        const za = z0 - ((z0 - z1) * j) / 8, zb = z0 - ((z0 - z1) * (j + 1)) / 8;
        const top = yL + ((yG - yL) * j) / 8 - 0.06;
        if (top > yL + 0.05) solids.box(Math.min(xA, xB), yL, zb, Math.max(xA, xB), top, za, 'stone', { nav: true, noPhysics: false });
      }
      solids.box(Math.min(xA, xB) - 0.2, yL, z1, Math.max(xA, xB), yG - 0.45, z0 - 1.0, 'stone', { nav: true, noPhysics: true });
      // gallery rails around the stair well
      mesh.place(balustrade({ len: z0 - z1, h: 1.05, t: 0.2 }), M(s * (L.stairX0 - 0.1), yG, z0, PI / 2));
      mesh.place(balustrade({ len: xi - L.stairX0, h: 1.05, t: 0.2 }), M(s > 0 ? L.stairX0 : -xi, yG, z0 + 0.1, 0));
      solids.box(s * (L.stairX0 - 0.22), yG, z1 + 0.6, s * L.stairX0, yG + 1.05, z0, 'stone', { cover: 'low', zone: ZG });
      solids.box(Math.min(xA, xB), yG, z0 - 0.02, Math.max(xA, xB), yG + 1.05, z0 + 0.2, 'stone', { cover: 'low', zone: ZG });
    }
  }

  // ================================================================ apse
  {
    const R = L.apseR, cz = L.apseZ, t = L.wallT, H = L.wallTop;
    const chord = 2 * R * Math.sin(PI / 10), ext = t * Math.tan(PI / 10);
    const win = { x: ext + chord / 2, y: 4.0, w: 2.4, hs: 13.5, r: 2.2 };
    const panel = wallPanel({ w: chord + 2 * ext, h: H, t, windows: [win] });
    const tr = traceryWindow({ w: win.w, hs: win.hs, r: win.r, lights: 2 });
    const hood = hoodMould({ s: win.w, r: win.r, off: 0.14 });
    const sh = column({ h: ys - yL, r: 0.13, shafts: 0, baseH: 0.3, capH: 0.5, octBase: false, segs: 6, foliate: false });
    const bt = buttress({ w: 1.5, stages: [[2.6, 9], [2.0, 8], [1.4, 6.5]], pinH: 4.6, mat: 'stone_ashlar', trim: 'stone_trim' });
    const V = (k, r = R) => { const th = PI - (k * PI) / 5; return [Math.cos(th) * r, cz - Math.sin(th) * r]; };
    for (let k = 0; k < 5; k++) {
      const [ax, az] = V(k), [bx, bz] = V(k + 1);
      const ry = Math.atan2(-(bz - az), bx - ax);
      const f = new Frame(ax, 0, az, ry);       // local +z toward the apse centre
      mesh.place(panel, f.m(-ext, 0, -t / 2));
      mesh.place(tr, f.m(chord / 2, win.y, -t * 0.45));
      mesh.place(hood, f.m(chord / 2, win.y + win.hs, -t, PI));
      { const p = f.p(chord / 2, win.y + win.hs * 0.6, -t * 0.45), dn = f.d(0, 0, 1); W.light('window', null, p[0], p[1], p[2], [dn[0], 0, dn[2]], Z); }
      // blind arcade with a stone bench (sedilia) below the sills
      mesh.place(blindArcade({ len: chord - 0.3, h: 2.72, n: 3 }), f.m(0.15, yL, 0));
      { const p = f.p(chord / 2, yL, 0.25); solids.obox(p[0], yL + 0.23, p[2], chord - 0.3, 0.46, 0.5, ry, 'stone', { cover: 'low', zone: Z }); }
      const c = f.p(chord / 2, H / 2, -t / 2);
      solids.obox(c[0], H / 2, c[2], chord + 0.6, H, t, ry, 'stone');
      if (k > 0) {
        const [vx, vz] = V(k, R - 0.16);
        mesh.place(sh, M(vx, yL, vz));
        // canopied statue niche on the shaft between two lancets, facing the dais
        const [nx, nz] = V(k, R - 0.3), th = PI - (k * PI) / 5;
        const fy = Math.atan2(-Math.cos(th), Math.sin(th));
        mesh.place(canopyNiche({ w: 1.0, h: 2.45, depth: 0.6, back: false }), M(nx, 5.2, nz, fy));
        const [sx2, sz2] = V(k, R - 0.64);
        W.prop('statue_scholar', sx2, 5.2, sz2, fy, Z, { pose: k % 2 ? 'book' : 'lantern' }, 0.95);
        // iron torch on the shaft below each niche: warm light on the blind
        // arcade and the statues above
        const [tx, tz] = V(k, R - 0.32), [lx2, lz2] = V(k, R - 0.56);
        W.prop('sconce_torch', tx, 3.0, tz, fy, Z);
        W.light('sconce', null, lx2, 3.0, lz2, [Math.sin(fy), 0, Math.cos(fy)], Z);
        const [ox, oz] = V(k, R + t / Math.cos(PI / 10) - 0.05);
        mesh.place(bt, M(ox, 0, oz, Math.atan2(Math.cos(th), -Math.sin(th))));
      }
    }
    // dais: four concentric steps (addMesh colliders) — polished marble
    // risers ruled by brass fillets under bull-nosed treads, brass rings and
    // rune dashes on the treads, a compass medallion on the top under the orrery
    const d = L.dais;
    const Tr = mesh.acc('stone_trim'), Dk = mesh.acc('stone_column'), Fl = mesh.acc('stone_floor_flag');
    const Bf = mesh.acc('metal_brass~f'), Df = mesh.acc('stone_ashlar_dark~f');
    for (let i = 0; i < 4; i++) {
      const r = d.r[i], y0 = yL + d.step * i, top = yL + d.step * (i + 1), rn = i < 3 ? d.r[i + 1] : 0;
      Tr.lathe([[r + 0.03, y0], [r + 0.03, y0 + 0.05], [r, y0 + 0.06]], 64, { cx: 0, cz: d.z, flat: false });
      Dk.lathe([[r, y0 + 0.06], [r, top - 0.07]], 64, { cx: 0, cz: d.z, flat: false });
      Tr.lathe([[r, top - 0.07], [r + 0.045, top - 0.055], [r + 0.06, top - 0.03], [r + 0.045, top - 0.006], [r - 0.02, top]], 64, { cx: 0, cz: d.z, flat: false });
      Fl.lathe([[r - 0.02, top], [rn, top]], 64, { cx: 0, cz: d.z, flat: false });
      const nP = Math.round((2 * PI * r) / 0.62);
      for (let j = 0; j < nP; j++) {
        const a = (j / nP) * PI * 2;
        Bf.obox(Math.cos(a) * (r + 0.008), (y0 + top) / 2, d.z + Math.sin(a) * (r + 0.008), 0.04, top - y0 - 0.14, 0.03, PI / 2 - a);
      }
      if (i < 3) {
        Bf.lathe([[rn + 0.2, top + 0.006], [rn + 0.16, top + 0.006]], 64, { cx: 0, cz: d.z, flat: false });
        if (i === 1) for (let j = 0; j < 40; j++) {
          const a = (j / 40) * PI * 2, rr = rn + 0.34;
          Df.obox(Math.cos(a) * rr, top + 0.002, d.z + Math.sin(a) * rr, j % 4 === 0 ? 0.04 : 0.025, 0.008, j % 4 === 0 ? 0.2 : 0.12, PI / 2 - a + (j % 2 ? 0.3 : -0.3));
        }
      }
      const col = new Acc(256);
      col.lathe([[d.r[i], yL - 0.05], [d.r[i], top], [0, top]], 32, { cx: 0, cz: d.z, flat: true });
      solids.mesh(col, 'stone');
    }
    const top = yL + d.step * 4;
    mesh.acc('stone_column').lathe([[d.r[3] - 0.02, top], [0, top]], 64, { cx: 0, cz: d.z, flat: false });
    mesh.place(floorMedallion({ r: 2.7, star: 'metal_gold_leaf' }), M(0, top, d.z));
  }

  // ======================================================= exterior roofs
  {
    const S = mesh.acc('stone_roof_slate');
    mesh.place(gableRoof({ len: 50.4, span: 2 * xa + 0.4, rh: 8.6, t: 0.3, over: 0.5 }), M(0, L.wallTop - 0.25, -41.6, PI / 2));
    const slope = 8.6 / (xa + 0.2), yE = L.wallTop - 0.25 - 0.5 * slope;
    S.lathe([[10.0, yE], [0.05, L.wallTop - 0.25 + 8.6]], 5, { cx: 0, cz: L.apseZ, a0: PI, a1: 2 * PI, flat: true });
    S.lathe([[10.0, yE - 0.3], [10.0, yE]], 5, { cx: 0, cz: L.apseZ, a0: PI, a1: 2 * PI, flat: true });
    for (const s of [-1, 1]) {
      const acc = new Acc(64);
      leanRoof(acc, 51.8, 8.2, 15.5, 15.0, 0.22, 0.0);
      S.stamp(acc, s > 0 ? M(xa, 0, -42, PI / 2) : M(-xa, 0, zN - L.wallT, -PI / 2));
    }
    // flying buttresses at every interior pier line
    const fl = flyingButtress({ L: 18.0 - xa, H: 7.0, depth: 1.5, foot: 2.4, t: 0.6 });
    for (let k = 1; k < 8; k++) for (const s of [-1, 1]) mesh.place(fl, M(s * 18.0, 14.6, zp(k), s > 0 ? 0 : PI));
    // flèche over the mid nave
    const A = mesh.acc('stone_trim'), Ld = mesh.acc('metal_iron');
    const fz = zp(4), y0 = L.wallTop - 0.25 + 8.6 - 0.6;
    A.lathe([[1.6, y0], [1.6, y0 + 3.4]], 8, { cx: 0, cz: fz, flat: true, phase: PI / 8 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2 + PI / 8 + PI / 8;
      Ld.obox(Math.cos(a) * 1.5, y0 + 1.9, fz + Math.sin(a) * 1.5, 0.5, 2.2, 0.08, -a + PI / 2);
    }
    A.lathe([[1.6, y0 + 3.4], [1.85, y0 + 3.6], [1.85, y0 + 3.8], [0, y0 + 3.8]], 8, { cx: 0, cz: fz, flat: true, phase: PI / 8 });
    mesh.place(spire({ r: 1.6, h: 13.5, segs: 8 }), M(0, y0 + 3.8, fz));
  }

  // ===================================================== props + lights
  {
    // chandeliers down the nave
    for (let k = 0; k < 7; k++) {
      W.light('chandelier', null, 0, 12.6, zc(k), null, Z);
      W.prop('chandelier', 0, 12.6, zc(k), 0, Z, { chain: ys + rise - 12.6 - 0.6, tiers: 2 });
    }
    // sconces on the piers (nave faces)
    for (let k = 1; k < 8; k++) for (const s of [-1, 1]) {
      W.light('sconce', null, s * (xn - 0.45), yL + 2.7, zp(k), [-s, 0, 0], Z);
      W.prop('sconce_torch', s * (xn - 0.25), yL + 2.7, zp(k), s > 0 ? -PI / 2 : PI / 2, Z);
    }
    // gallery sconces on the arcade wall (aisle face)
    for (const k of [1, 3, 5, 7]) for (const s of [-1, 1]) {
      W.light('sconce', null, s * (xa + 0.3), yG + 2.6, zp(k), [s, 0, 0], ZG);
      W.prop('sconce_torch', s * (xa + 0.1), yG + 2.6, zp(k), s > 0 ? PI / 2 : -PI / 2, ZG);
    }
    // aisle book stacks (perpendicular to the outer walls, at the pier lines)
    for (const s of [-1, 1]) {
      for (let k = 1; k <= 7; k++) {
        if (k === 4 || k === 5) continue;
        const z = zp(k), x0 = s * xi, x1 = s * 11.5;
        W.prop('bookshelf_tall', (x0 + x1) / 2, yL, z, PI / 2, Z, { length: 3.8, height: 3.1, double: true });
        W.navBlock(x0, z - 0.4, x1, z + 0.4, yL, yL + 3.1, { cover: 'high', zone: Z });
      }
      // reading desks + low shelves under the ground windows
      for (let k = 0; k < 8; k++) {
        if (STAIR.includes(k) || (s < 0 && k === 2)) continue;
        const z = zc(k);
        W.prop('reading_desk', s * 12.9, yL, z, s > 0 ? -PI / 2 : PI / 2, Z, { length: 2.0 });
        W.prop('chair', s * 12.0, yL, z - 0.5, s > 0 ? -PI / 2 : PI / 2, Z);
        W.prop('candles', s * 12.9, yL + 0.82, z + 0.6, 0, Z);
        W.light('candles', null, s * 12.9, yL + 1.05, z + 0.6, null, Z);
        W.navBlock(s * 12.4, z - 1.1, s * 13.4, z + 1.1, yL, yL + 0.85, { cover: 'low', zone: Z });
        if (s > 0 || k >= 6) {
          W.prop('bookshelf_low', s * (xi - 0.3), yL, z, s > 0 ? -PI / 2 : PI / 2, Z, { length: 3.6 });
          W.navBlock(s * (xi - 0.55), z - 1.8, s * xi, z + 1.8, yL, yL + 1.2, { cover: 'low', zone: Z });
        }
      }
      // gallery stacks + desks
      for (let k = 1; k <= 7; k++) {
        if (k === 5 || k === 6) continue;
        const z = zp(k), x0 = s * xi, x1 = s * 12.6;
        W.prop('bookshelf_tall', (x0 + x1) / 2, yG, z, PI / 2, ZG, { length: 2.8, height: 3.6, double: true });
        W.navBlock(x0, z - 0.4, x1, z + 0.4, yG, yG + 3.6, { cover: 'high', zone: ZG });
      }
      for (const k of [0, 2, 3]) {
        const z = zc(k);
        W.prop('lectern', s * 13.8, yG, z, s > 0 ? -PI / 2 : PI / 2, ZG);
        W.prop('candles', s * 13.8, yG + 1.25, z, 0, ZG);
        W.light('candles', null, s * 13.8, yG + 1.45, z, null, ZG);
        W.navBlock(s * 13.4, z - 0.45, s * 14.2, z + 0.45, yG, yG + 1.2, { cover: 'low', zone: ZG });
      }
      W.prop('globe', s * 12.6, yL, zc(7) - 1.2, 0, Z);
      W.navBlock(s * 12.1, zc(7) - 1.7, s * 13.1, zc(7) - 0.7, yL, yL + 1.3, { cover: 'low', zone: Z });
      W.prop('scroll_rack', s * 14.8, yG, zc(7), s > 0 ? -PI / 2 : PI / 2, ZG, { length: 2.4 });
      W.navBlock(s * 14.4, zc(7) - 1.2, s * xi, zc(7) + 1.2, yG, yG + 2.0, { cover: 'high', zone: ZG });
    }
    // nave: long reading tables with chairs, rugs, book piles
    for (let k = 1; k <= 5; k++) {
      const z = zc(k);
      W.prop('rug', 0, yL + 0.005, z, 0, Z, { width: 3.0, length: 5.0 });
      for (const s of [-1, 1]) {
        W.prop('reading_desk', s * 3.8, yL, z, 0, Z, { length: 4.0, width: 1.1, long: true });
        for (const dz of [-1.2, 1.2]) { W.prop('chair', s * 3.8 - 0.95, yL, z + dz, PI / 2, Z); W.prop('chair', s * 3.8 + 0.95, yL, z + dz, -PI / 2, Z); }
        W.prop('candles', s * 3.8, yL + 0.82, z, 0, Z);
        W.light('candles', null, s * 3.8, yL + 1.05, z, null, Z);
        if ((k + (s > 0 ? 1 : 0)) % 2) W.prop('book_pile', s * 3.6, yL + 0.82, z - 1.3, 0.4 * s, Z);
        W.navBlock(s * 3.8 - 0.6, z - 2.05, s * 3.8 + 0.6, z + 2.05, yL, yL + 0.85, { cover: 'low', zone: Z });
      }
    }
    // the great lectern before the dais, candelabra, statues, the orrery
    W.prop('lectern', 0, yL, zp(7) + 1.2, PI, Z, { grand: true });
    W.navBlock(-0.5, zp(7) + 0.7, 0.5, zp(7) + 1.7, yL, yL + 1.3, { cover: 'low', zone: Z });
    const d = L.dais;
    for (const [x, z] of [[-3.1, d.z + 4.6], [3.1, d.z + 4.6], [-5.4, d.z + 0.6], [5.4, d.z + 0.6]]) {
      W.prop('candelabra', x, yL, z, 0, Z, { height: 2.2 });
      W.light('candles', null, x, yL + 2.25, z, null, Z);
      W.navBlock(x - 0.35, z - 0.35, x + 0.35, z + 0.35, yL, yL + 2.2, { round: 0.35, zone: Z });
    }
    W.prop('orrery', 0, yL + d.step * 4, d.z, 0, Z, { radius: 2.2 });
    W.navBlock(-1.7, d.z - 1.7, 1.7, d.z + 1.7, yL + d.step * 4, yL + d.step * 4 + 3, { round: 1.6, cover: 'high', zone: Z });
    for (const [x, y, z, ry] of [[xn - 0.2, 19.5, zS - 0.3, -PI / 4], [-xn + 0.2, 19.5, zS - 0.3, PI / 4], [xi - 0.3, 13.6, zN + 0.3, -PI * 0.75], [-xi + 0.3, 13.6, zS - 0.3, PI * 0.25], [xi - 0.3, 3.6, zS - 0.3, -PI / 4]]) {
      W.prop('cobweb', x, y, z, ry, y > 6.8 && Math.abs(x) > xa ? ZG : Z);
    }
  }
  W.windowAnchor = null;
}

/** Parametric web patch whose faces point downward (vault soffit). */
function webDown(acc, P, nu, nv) {
  const b0 = acc.nv, i0 = acc.ni;
  surface(acc, P, nu, nv, 1);
  const mid = b0 + Math.floor((acc.nv - b0) / 2);
  if (acc.nrm[mid * 3 + 1] > 0) {
    for (let i = b0; i < acc.nv; i++) { acc.nrm[i * 3] *= -1; acc.nrm[i * 3 + 1] *= -1; acc.nrm[i * 3 + 2] *= -1; }
    for (let k = i0; k < acc.ni; k += 3) { const t = acc.idx[k + 1]; acc.idx[k + 1] = acc.idx[k + 2]; acc.idx[k + 2] = t; }
  }
}
