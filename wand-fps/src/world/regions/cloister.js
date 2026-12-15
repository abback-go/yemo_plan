// OWNER: world. Cloister: four arcaded walks with quadripartite rib vaults
// around a square garth. Arcade bays carry two-light open tracery on a dwarf
// wall; the axial bays open to the garth with a step. Hipped lean-to roofs,
// outer walls with wall shafts, the gateway from the gate tower, the escape
// door to the courtyard tunnel and the door to the scriptorium passage.
import { Part, Acc, M } from '../kit/mesher.js';
import { Frame } from '../kit/frame.js';
import { facade } from '../kit/facade.js';
import { wallPanel, traceryWindow, ribVault, column, buttress, course, cornice, archivolt, pinnacle } from '../kit/gothic.js';
import { wallPlaque, tombChest, ledgerStone } from '../kit/ornament.js';
import { CLOISTER as C, FL } from '../layout.js';

const PI = Math.PI;

export function buildCloister(W) {
  const { mesh, solids } = W;
  mesh.setRegion('cloister');
  const Z = 'cloister', G = 'garth';
  const yw = FL.walk;
  const ax = C.ax, az0 = C.az0, az1 = C.az1, aT = C.arcadeT, aH = C.arcadeH;
  const zc = (az0 + az1) / 2;
  const gx0 = -ax + aT / 2, gx1 = ax - aT / 2, gz0 = az0 - aT / 2, gz1 = az1 + aT / 2;   // garth (inside arcade faces)

  // ------------------------------------------------------------- floors
  {
    const F = mesh.acc('stone_floor_flag'), T = mesh.acc('stone_trim');
    const slabs = [
      [C.x0, gz0, C.x1, C.z0],          // south walk
      [C.x0, C.z1, C.x1, gz1],          // north walk
      [C.x0, gz1, gx0, gz0],            // west walk
      [gx1, gz1, C.x1, gz0],            // east walk
    ];
    for (const [x0, z0, x1, z1] of slabs) {
      F.box(x0, -0.4, z0, x1, yw, z1, 1);
      solids.box(x0, -0.6, z0, x1, yw, z1, 'stone', { nav: false });
    }
    // garth: lawn, cross paths with kerbs, round plaza around the well
    mesh.acc('grass').box(gx0, -0.5, gz1, gx1, 0, gz0, 1);
    solids.box(gx0, -0.8, gz1, gx1, 0, gz0, 'grass', { nav: false });
    F.box(-1.3, 0, gz1, 1.3, 0.03, gz0, 1);
    F.box(gx0, 0, zc - 1.3, gx1, 0.03, zc + 1.3, 1);
    for (const [x0, z0, x1, z1] of [[-1.42, gz1, -1.3, gz0], [1.3, gz1, 1.42, gz0], [gx0, zc - 1.42, gx1, zc - 1.3], [gx0, zc + 1.3, gx1, zc + 1.42]]) T.box(x0, 0, z0, x1, 0.06, z1, 1);
    const n = 20;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * PI * 2, a1 = ((i + 1) / n) * PI * 2;
      const Q = (r, a, y) => [Math.cos(a) * r, y, zc + Math.sin(a) * r];
      F.quad(Q(0.01, a0, 0.035), Q(0.01, a1, 0.035), Q(3.4, a1, 0.035), Q(3.4, a0, 0.035), null, [0, -10, zc]);
      T.hexa([Q(3.4, a0, 0), Q(3.62, a0, 0), Q(3.62, a1, 0), Q(3.4, a1, 0), Q(3.4, a0, 0.07), Q(3.62, a0, 0.06), Q(3.62, a1, 0.06), Q(3.4, a1, 0.07)]);
    }
    // herb beds in three quadrants (low kerbed beds; the yew stands in the fourth)
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1]]) {
      const cx = sx * 6.0, cz = zc + sz * 5.0;
      T.box(cx - 2.3, 0, cz - 1.5, cx + 2.3, 0.34, cz + 1.5, 1);
      mesh.acc('dirt').box(cx - 2.15, 0.3, cz - 1.35, cx + 2.15, 0.36, cz + 1.35, 1);
      solids.box(cx - 2.3, 0, cz - 1.5, cx + 2.3, 0.34, cz + 1.5, 'stone', { cover: 'low', zone: G });
      W.prop('planter', cx, 0.36, cz, 0, G, { width: 4.2, depth: 2.6, herbs: true });
    }
  }

  // ------------------------------------------------------------- arcades
  // Run frames: local x along the run (0..L), local +z toward the garth,
  // panel centred on the arcade centre line.
  const sill = 1.05, hsA = 3.9, rA = 2.4;
  const bt = buttress({ w: 0.7, stages: [[0.7, 3.6], [0.5, 2.3]], pinH: 2.0, mat: 'stone_ashlar', trim: 'stone_trim', gable: true });
  const shaftA = column({ h: C.spring - yw, r: 0.13, shafts: 0, baseH: 0.32, capH: 0.38, segs: 7, octBase: false, foliate: false });
  const arcade = (f, L, nb, openIdx) => {
    const bw = L / nb, span = bw - 0.9;
    for (let i = 0; i < nb; i++) {
      const open = openIdx === i, x0 = i * bw, xm = x0 + bw / 2;
      mesh.place(wallPanel({
        w: bw, h: aH, t: aT, mat: 'stone_ashlar',
        doors: open ? [{ x: bw / 2, w: span, hs: hsA, r: rA }] : [],
        windows: open ? [] : [{ x: bw / 2, y: sill, w: span, hs: hsA - sill, r: rA }],
      }), f.m(x0, 0, 0));
      const av = archivolt({ s: span, r: rA, orders: 1, roll: 0.2, depth: 0.16, jamb: open ? hsA : 0 });
      mesh.place(av, f.m(xm, open ? 0 : hsA, aT / 2 + 0.01));
      mesh.place(av, f.m(xm, open ? 0 : hsA, -aT / 2 - 0.01, PI));
      if (!open) {
        mesh.place(traceryWindow({ w: span, hs: hsA - sill, r: rA, lights: 2, d: 0.22, glass: null }), f.m(xm, sill, 0));
        const s = new Part(); const hw = span / 2 + 0.05, hz = aT / 2;
        s.acc('stone_trim').hexa([[-hw, sill - 0.1, -hz - 0.07], [hw, sill - 0.1, -hz - 0.07], [hw, sill - 0.1, hz + 0.07], [-hw, sill - 0.1, hz + 0.07],
          [-hw, sill + 0.03, -hz - 0.05], [hw, sill + 0.03, -hz - 0.05], [hw, sill + 0.03, hz + 0.05], [-hw, sill + 0.03, hz + 0.05]]);
        mesh.place(s, f.m(xm, 0, 0));
        solids.fbox(f, x0 + 0.45, 0, -aT / 2, x0 + bw - 0.45, sill + 0.03, aT / 2, 'stone', { cover: 'low', zone: Z });
        solids.fbox(f, xm - 0.07, sill, -0.11, xm + 0.07, hsA + rA, 0.11, 'stone', { nav: false });
      } else {
        const st = new Part();
        st.acc('stone_trim').box(-span / 2, 0, aT / 2, span / 2, 0.15, aT / 2 + 0.45, 1);
        mesh.place(st, f.m(xm, 0, 0));
        solids.fbox(f, xm - span / 2, 0, aT / 2, xm + span / 2, 0.15, aT / 2 + 0.45, 'stone', { nav: false });
      }
      solids.fbox(f, x0 + 0.45, hsA + rA * 0.55, -aT / 2, x0 + bw - 0.45, aH, aT / 2, 'stone', { nav: false });
      solids.fbox(f, x0 - 0.45, 0, -aT / 2, x0 + 0.45, aH, aT / 2, 'stone', { cover: 'high', zone: Z });
    }
    solids.fbox(f, L - 0.45, 0, -aT / 2, L + 0.45, aH, aT / 2, 'stone', { cover: 'high', zone: Z });
    for (let i = 0; i <= nb; i++) {
      if (i > 0 && i < nb) mesh.place(bt, f.m(i * bw, 0, aT / 2));
      mesh.place(shaftA, f.m(i * bw, yw, -aT / 2 - 0.1));
    }
    const tmp = new Acc(256);
    course(tmp, cornice(0.42, 0.3), -0.35, L + 0.35, aH - 0.42);
    mesh.acc('stone_trim').stamp(tmp, f.m(0, 0, aT / 2));
    const tmp2 = new Acc(64);
    tmp2.box(-0.35, aH, -aT / 2 - 0.05, L + 0.35, aH + 0.14, aT / 2 + 0.08);
    mesh.acc('stone_trim').stamp(tmp2, f.m(0, 0, 0));
  };
  const L_SN = 2 * ax, L_WE = az0 - az1;
  arcade(new Frame(ax, 0, az0, PI), L_SN, 5, 2);           // south run
  arcade(new Frame(-ax, 0, az1, 0), L_SN, 5, 2);           // north run
  arcade(new Frame(-ax, 0, az0, PI / 2), L_WE, 4, 1);      // west run (local x → -z)
  arcade(new Frame(ax, 0, az1, -PI / 2), L_WE, 4, 2);      // east run (local x → +z)
  // corner piers: engaged shafts with foliate capitals on the two walk faces,
  // a moulded impost band at the vault springing
  const shaftC = column({ h: C.spring - yw, r: 0.16, shafts: 0, baseH: 0.34, capH: 0.4, segs: 7, octBase: false, foliate: true });
  for (const [x, z] of [[-ax, az0], [ax, az0], [-ax, az1], [ax, az1]]) {
    const A = mesh.acc('stone_ashlar');
    A.box(x - 0.6, 0, z - 0.6, x + 0.6, aH, z + 0.6);
    const sx = Math.sign(x), sz = Math.sign(z - zc);
    for (const d of [-0.32, 0.32]) {
      mesh.place(shaftC, M(x + sx * 0.66, yw, z + d));
      mesh.place(shaftC, M(x + d, yw, z + sz * 0.66));
    }
    mesh.acc('stone_trim~f').box(x - 0.68, C.spring - 0.02, z - 0.68, x + 0.68, C.spring + 0.2, z + 0.68);
    mesh.acc('stone_trim').box(x - 0.68, aH, z - 0.68, x + 0.68, aH + 0.2, z + 0.68);
    mesh.place(pinnacle({ w: 0.7, h: 3.2 }), M(x, aH + 0.2, z));
    solids.box(Math.min(x - 0.6, x + sx * 0.84), 0, Math.min(z - 0.6, z + sz * 0.84), Math.max(x + 0.6, x + sx * 0.84), aH, Math.max(z + 0.6, z + sz * 0.84), 'stone', { cover: 'high', zone: Z });
  }

  // --------------------------------------------------------- walk vaults
  // Vaults sit under the lean-to slate roofs (which cast the moon shadow),
  // so webs, ribs and bosses go to the fine (non-casting) buckets. Heavier
  // ribs, big foliate bosses; corner and axial bays get gilded bosses.
  const vp = new Part();
  const vault = (x0, x1, z0, z1, ribs, gilt = false) => ribVault(vp, {
    x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1),
    ys: C.spring, rise: C.rise, webMat: 'stone_ashlar~f', ribMat: 'stone_trim~f', bossMat: gilt ? 'metal_gold_leaf~f' : 'stone_trim~f', n: 5, ribs, ribW: 0.26, ribD: 0.34, boss: 0.42,
  });
  const sxs = [C.x0, -ax, -ax + 4.6, -ax + 9.2, ax - 9.2, ax - 4.6, ax, C.x1];
  for (const [za, zb] of [[az0, C.z0], [C.z1, az1]]) {
    for (let i = 0; i + 1 < sxs.length; i++) vault(sxs[i], sxs[i + 1], za, zb, { tz0: true, tz1: true, wx0: i > 0 }, i === 0 || i === 3 || i === 6);
  }
  const wzs = [az0, az0 - 4.75, az0 - 9.5, az0 - 14.25, az1];
  for (let i = 0; i < 4; i++) {
    vault(C.x0, -ax, wzs[i + 1], wzs[i], { wx0: true, wx1: true, tz0: true, tz1: i === 0 }, i === 1);
    vault(ax, C.x1, wzs[i + 1], wzs[i], { wx0: true, wx1: true, tz0: true, tz1: i === 0 }, i === 2);
  }
  mesh.place(vp);

  // ------------------------------------------------------- outer walls
  const upper = { sill: 10.75 - yw, w: 1.25, hs: 1.0, r: 0.95 };
  const courses = [10.3 - yw];
  // south wall = back of the courtyard north range (its body collides already)
  const sb = [0, 4.5, 9.1, 13.7, 18.3, 22.9, 27.5, 32];
  const southBays = sb.slice(0, -1).map((x0, i) => ({ x0, x1: sb[i + 1] }));
  southBays[3].door = { w: 4.4, hs: 3.6, r: 2.3, open: true, orders: 2 };                  // gateway (x 0)
  southBays[6].door = { w: 2.4, hs: 2.4, r: 1.3, open: true, orders: 1, dx: 0.75 };        // escape door (x -14.5)
  facade(W, new Frame(C.x1, yw, C.z0, PI), {
    L: 32, H: 13.5 - yw, t: 1.0, bays: southBays, floors: [upper], courses, plinthH: 0.4,
    buttressSpec: null, top: { cornice: true }, roof: null, zone: Z, collide: false,
  });
  // west wall (scriptorium passage behind it) with the passage door
  const wb = [0, 4.5, 9.25, 14.0, 18.75, 23.5, 28];
  const westBays = wb.slice(0, -1).map((x0, i) => ({ x0, x1: wb[i + 1] }));
  const eastBays = westBays.map((b) => ({ ...b }));
  westBays[3].door = { w: 2.2, hs: 2.4, r: 1.2, open: true, orders: 1, dx: (C.z0 - C.westDoorZ) - (wb[3] + wb[4]) / 2 };
  facade(W, new Frame(C.x0, yw, C.z0, PI / 2), {
    L: 28, H: 13.5 - yw, t: 1.2, bays: westBays, floors: [upper], courses, plinthH: 0.4,
    buttressSpec: null, top: { cornice: true }, roof: null, zone: Z, collide: true,
  });
  // east wall: blind doors into the (unbuilt) east range
  eastBays[1].door = { w: 2.0, hs: 2.3, r: 1.1, orders: 1 };
  eastBays[4].door = { w: 2.0, hs: 2.3, r: 1.1, orders: 1 };
  facade(W, new Frame(C.x1, yw, C.z1, -PI / 2), {
    L: 28, H: 13.5 - yw, t: 1.2, bays: eastBays, floors: [upper], courses, plinthH: 0.4,
    buttressSpec: null, top: { cornice: true }, roof: { depth: 6.6, rh: 4.4, dz: -2.1, extend: 0.6, dy: -0.25 }, zone: Z, collide: true,
  });
  // east range body (outside, seen from the galleries / courtyard towers)
  {
    const A = mesh.acc('stone_ashlar');
    A.box(C.x1 + 1.2, 0, C.z1 - 0.2, C.x1 + 5.6, 13.2, C.z0, 2);
    solids.box(C.x1 + 1.2, 0, C.z1 - 0.2, C.x1 + 5.6, 13.2, C.z0, 'stone');
  }
  // wall shafts on the outer walls opposite every arcade pier
  const shaftW = column({ h: C.spring - yw, r: 0.13, shafts: 0, baseH: 0.32, capH: 0.38, segs: 7, octBase: false, foliate: false });
  for (const x of sxs.slice(1, -1)) { mesh.place(shaftW, M(x, yw, C.z0 - 0.12)); mesh.place(shaftW, M(x, yw, C.z1 + 0.12)); }
  for (const z of wzs) { mesh.place(shaftW, M(C.x0 + 0.12, yw, z)); mesh.place(shaftW, M(C.x1 - 0.12, yw, z)); }
  for (const [x, z] of [[C.x0, C.z0], [C.x1, C.z0], [C.x0, C.z1], [C.x1, C.z1]]) mesh.place(shaftW, M(x - Math.sign(x) * 0.12, yw, z - Math.sign(z - zc) * 0.12));

  // ------------------------------------------------- hipped lean-to roofs
  {
    const S = mesh.acc('stone_roof_slate'), T = mesh.acc('stone_trim'), L = mesh.acc('metal_iron');
    const hi = 10.0, lo = aH + 0.3, t = 0.22, o = 0.4;
    const gx = ax + aT / 2 + o, gS = az0 - aT / 2 - o, gN = az1 + aT / 2 + o;
    const slab = (a, b, c, d) => S.hexa([a, b, c, d].concat([a, b, c, d].map((p) => [p[0], p[1] + t, p[2]])));
    const oSW = [C.x0, hi, C.z0], oSE = [C.x1, hi, C.z0], oNW = [C.x0, hi, C.z1], oNE = [C.x1, hi, C.z1];
    const gSW = [-gx, lo, gS], gSE = [gx, lo, gS], gNW = [-gx, lo, gN], gNE = [gx, lo, gN];
    slab(oSW, oSE, gSE, gSW);
    slab(oNE, oNW, gNW, gNE);
    slab(oNW, oSW, gSW, gNW);
    slab(oSE, oNE, gNE, gSE);
    // lead hip rolls + flashing along the walls, eaves gutter
    const bar = (A, p, q, w, h) => {
      const dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1;
      const nx = (-dz / l) * w / 2, nz = (dx / l) * w / 2;
      A.hexa([[p[0] - nx, p[1], p[2] - nz], [p[0] + nx, p[1], p[2] + nz], [q[0] + nx, q[1], q[2] + nz], [q[0] - nx, q[1], q[2] - nz],
        [p[0] - nx, p[1] + h, p[2] - nz], [p[0] + nx, p[1] + h, p[2] + nz], [q[0] + nx, q[1] + h, q[2] + nz], [q[0] - nx, q[1] + h, q[2] - nz]]);
    };
    for (const [a, g] of [[oSW, gSW], [oSE, gSE], [oNW, gNW], [oNE, gNE]]) bar(L, [a[0], a[1] + t - 0.02, a[2]], [g[0], g[1] + t - 0.02, g[2]], 0.2, 0.12);
    const e = 0.12;
    T.box(-gx - e, lo - 0.12, gS - e, gx + e, lo + 0.02, gS + 0.1);
    T.box(-gx - e, lo - 0.12, gN - 0.1, gx + e, lo + 0.02, gN + e);
    T.box(-gx - e, lo - 0.12, gN, -gx + 0.1, lo + 0.02, gS);
    T.box(gx - 0.1, lo - 0.12, gN, gx + e, lo + 0.02, gS);
    L.box(C.x0, hi + t - 0.04, C.z0 - 0.25, C.x1, hi + t + 0.06, C.z0, 1);
    L.box(C.x0, hi + t - 0.04, C.z1, C.x1, hi + t + 0.06, C.z1 + 0.25, 1);
    L.box(C.x0, hi + t - 0.04, C.z1, C.x0 + 0.25, hi + t + 0.06, C.z0, 1);
    L.box(C.x1 - 0.25, hi + t - 0.04, C.z1, C.x1, hi + t + 0.06, C.z0, 1);
  }

  // --------------------------------------------------------- anchors
  W.prop('well', 0, 0.035, zc, 0, G, { radius: 1.3 });
  W.navBlock(-1.5, zc - 1.5, 1.5, zc + 1.5, 0, 1.2, { cover: 'low', round: 1.4, zone: G });
  W.prop('tree_yew', -6.0, 0, zc + 5.0, 0.6, G, { height: 9.0, radius: 3.2 });
  W.navBlock(-6.6, zc + 4.4, -5.4, zc + 5.6, 0, 3, { cover: 'high', round: 0.6, zone: G });
  // benches against the outer walls
  for (const [x, z, ry] of [[C.x0 + 0.5, -22.0, PI / 2], [C.x1 - 0.5, -34.0, -PI / 2], [-6.0, C.z0 - 0.5, PI], [6.0, C.z1 + 0.5, 0], [8.0, C.z0 - 0.5, PI]]) {
    W.prop('bench', x, yw, z, ry, Z);
    const alongZ = Math.abs(Math.sin(ry)) > 0.5;
    W.navBlock(x - (alongZ ? 0.35 : 1.0), z - (alongZ ? 1.0 : 0.35), x + (alongZ ? 0.35 : 1.0), z + (alongZ ? 1.0 : 0.35), yw, yw + 0.5, { cover: 'low', zone: Z });
  }
  // sconces on the outer walls, small iron chandeliers in the corner bays
  for (const x of [-ax + 6.9, ax - 6.9]) {
    W.light('sconce', null, x, yw + 2.8, C.z0 - 0.3, [0, 0, -1], Z); W.prop('sconce_torch', x, yw + 2.8, C.z0 - 0.08, PI, Z);
    W.light('sconce', null, x, yw + 2.8, C.z1 + 0.3, [0, 0, 1], Z); W.prop('sconce_torch', x, yw + 2.8, C.z1 + 0.08, 0, Z);
  }
  for (const z of [(wzs[0] + wzs[1]) / 2, (wzs[2] + wzs[3]) / 2]) {
    W.light('sconce', null, C.x0 + 0.3, yw + 2.8, z - 1.2, [1, 0, 0], Z); W.prop('sconce_torch', C.x0 + 0.08, yw + 2.8, z - 1.2, PI / 2, Z);
    W.light('sconce', null, C.x1 - 0.3, yw + 2.8, z, [-1, 0, 0], Z); W.prop('sconce_torch', C.x1 - 0.08, yw + 2.8, z, -PI / 2, Z);
  }
  for (const [x, z] of [[(C.x0 - ax) / 2, (C.z0 + az0) / 2], [(C.x1 + ax) / 2, (C.z0 + az0) / 2], [(C.x0 - ax) / 2, (C.z1 + az1) / 2], [(C.x1 + ax) / 2, (C.z1 + az1) / 2]]) {
    W.light('chandelier', null, x, 4.7, z, null, Z);
    W.prop('chandelier', x, 4.7, z, 0, Z, { size: 'small', chain: C.spring + C.rise - 4.7 }, 0.45);
  }
  // a hanging lantern in every walk bay between the corner chandeliers: warm
  // pools along the walks that also read through the arcade from the garth
  const lantern = (x, z) => {
    W.light('lantern', null, x, 4.35, z, null, Z);
    W.prop('chandelier', x, 4.35, z, 0, Z, { size: 'small', tiers: 1, chain: C.spring + C.rise - 4.35 - 0.1, style: 'lantern' }, 0.42);
  };
  for (let i = 1; i < sxs.length - 2; i++) { const x = (sxs[i] + sxs[i + 1]) / 2; lantern(x, (C.z0 + az0) / 2); lantern(x, (C.z1 + az1) / 2); }
  for (let i = 0; i < 4; i++) { const z = (wzs[i] + wzs[i + 1]) / 2; lantern((C.x0 - ax) / 2, z); lantern((C.x1 + ax) / 2, z); }
  // garth: four lantern posts on the diagonals just outside the well plaza
  // kerb (clear of the cross paths); navBlocks keep routes off them
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = sx * 2.85, z = zc + sz * 2.85;
    W.prop('lantern_post', x, 0, z, 0, G);
    W.light('lantern', null, x, 3.1, z, null, G);
    W.navBlock(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 0, 3.0, { zone: G });
  }
  // per-bay memorials: tablets on the outer walls, a tomb chest under a wall
  // arch on the east walk, ledger stones in the walk paving
  const plaque = wallPlaque({ w: 0.9, h: 1.15 });
  for (const [x, z, ry] of [[-9.2, C.z1 + 0.02, 0], [9.2, C.z1 + 0.02, 0], [-9.2, C.z0 - 0.02, PI], [C.x0 + 0.02, -25.6, PI / 2], [C.x0 + 0.02, -35.2, PI / 2]]) {
    mesh.place(plaque, M(x, yw + 1.35, z, ry));
  }
  {
    const zt = -25.6, xw = C.x1;
    mesh.place(tombChest({ len: 2.3, w: 0.95, h: 0.9 }), M(xw, yw, zt, -PI / 2));
    mesh.place(archivolt({ s: 3.0, r: 1.5, orders: 2, roll: 0.16, depth: 0.14, step: 0.18, jamb: 1.55 }), M(xw - 0.01, yw, zt, -PI / 2));
    mesh.acc('stone_ashlar_dark~f').box(xw - 0.03, yw + 0.9, zt - 1.45, xw - 0.005, yw + 2.4, zt + 1.45, 1);
    solids.box(xw - 1.05, yw, zt - 1.25, xw, yw + 0.92, zt + 1.25, 'stone', { cover: 'low', zone: Z });
    W.navBlock(xw - 1.1, zt - 1.3, xw, zt + 1.3, yw, yw + 0.92, { cover: 'low', zone: Z });
  }
  {
    const ledger = ledgerStone({ w: 0.9, l: 1.9 });
    for (const [x, z, ry] of [[-4.6, -16.25, PI / 2], [4.6, -39.75, PI / 2], [-13.75, -27.4, 0], [13.75, -33.6, 0]]) mesh.place(ledger, M(x, yw, z, ry));
  }
  W.prop('cobweb', C.x0 + 0.4, 5.4, C.z0 - 0.4, PI * 0.75, Z);
  W.prop('cobweb', C.x1 - 0.4, 5.4, C.z1 + 0.4, -PI * 0.25, Z);
  const oath = ['banner_lantern', 'banner_thorn', 'banner_deep'];
  [[C.x1 - 0.12, -39.9, -PI / 2], [C.x1 - 0.12, -35.1, -PI / 2], [C.x0 + 0.12, -20.9, PI / 2]].forEach(([x, z, ry], i) => W.prop(oath[i], x, 4.2, z, ry, Z, { width: 1.1, length: 2.6 }));
  for (const [x, z, ry, w, h] of [[-ax + 2.3, gz0 - 0.02, PI, 2.6, 5.5], [ax - 6.9, gz1 + 0.02, 0, 2.4, 4.6], [gx1 + 0.02, zc + 4.2, -PI / 2, 2.2, 5.0], [gx0 - 0.02, zc - 6.5, PI / 2, 2.6, 6.0]]) {
    W.prop('ivy', x, 0, z, ry, G, { width: w, height: h });
  }
  for (const [x, z] of [[-ax, az0], [ax, az0], [-ax, az1], [ax, az1]]) W.prop('gargoyle', x - Math.sign(x) * 0.7, aH - 0.3, z - Math.sign(z - zc) * 0.7, Math.atan2(-x, -(z - zc)), G);
}
