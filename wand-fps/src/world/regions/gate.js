// OWNER: world. South gate: gatehouse with portcullis and twin round towers,
// curtain walls, corner towers, the bridge over the ravine and the barbican.
import { Part, M } from '../kit/mesher.js';
import { Frame } from '../kit/frame.js';
import { facade } from '../kit/facade.js';
import { wallPanel, archivolt, roundTower, archPts, doorIron, hoodMould, course, stringCourse, crossLoop } from '../kit/gothic.js';
import { breteche, lanternEmblem, canopyNiche } from '../kit/ornament.js';
import { COURT, GATE } from '../layout.js';

const PI = Math.PI;

export function buildGate(W) {
  const { mesh, solids } = W;
  mesh.setRegion('gate');
  const Z = 'gatehouse';
  const gx = GATE.x, gz0 = GATE.z0, gz1 = GATE.z1, gw = gx * 2;
  const HS = GATE.spring, R = GATE.rise;

  // ---------------------------------------------------- gatehouse faces
  const inner = new Frame(6, 0, gz0, PI);       // courtyard face (faces north)
  const outer = new Frame(-6, 0, gz1, 0);       // outer face (faces south)
  for (const [f, isOuter] of [[inner, false], [outer, true]]) {
    facade(W, f, {
      L: 12, H: 16.5, t: 1.5,
      bays: [{ x0: 0, x1: 12, door: { w: gw, hs: HS, r: R, open: true, orders: 3 }, extraWindows: [
        { x: 3.3, y: 9.4, w: 1.6, hs: 2.4, r: 1.4, lights: 2 }, { x: 8.7, y: 9.4, w: 1.6, hs: 2.4, r: 1.4, lights: 2 }] }],
      floors: [], courses: [8.6, 14.4], buttressSpec: null,
      top: { cornice: true, parapet: 'crenel', ph: 1.5 }, roof: null, zone: Z, collide: false,
    });
    // machicolation brattice over the gate on the outer face
    if (isOuter) {
      const p = new Part(); const A = p.acc('stone_ashlar'), T = p.acc('stone_trim'), D = p.acc('stone_ashlar_dark');
      A.box(1.5, 11.6, 0, 10.5, 13.8, 1.2);
      for (let x = 1.8; x <= 10.3; x += 0.85) T.hexa([[x - 0.16, 10.4, -0.02], [x + 0.16, 10.4, -0.02], [x + 0.16, 10.4, 0.1], [x - 0.16, 10.4, 0.1], [x - 0.16, 11.6, -0.02], [x + 0.16, 11.6, -0.02], [x + 0.16, 11.6, 1.2], [x - 0.16, 11.6, 1.2]]);
      for (let x = 2.2; x <= 10; x += 0.85) D.box(x - 0.2, 11.55, 0.3, x + 0.2, 11.62, 1.0);
      for (const x of [3.0, 6.0, 9.0]) T.box(x - 0.5, 13.8, -0.2, x + 0.5, 15.0, 1.25);
      T.box(1.4, 13.8, 0.9, 10.6, 14.0, 1.35);
      mesh.place(p, f.m());
    } else {
      // courtyard face: a corbelled bretèche over the gate carrying the
      // collegium's lantern emblem, hood moulds over the two windows, cross
      // loops in the outer bays and canopied statue niches beside the arch
      mesh.place(breteche({ w: 3.2, h: 2.2, d: 1.1 }), f.m(6, 10.6, 0));
      mesh.place(lanternEmblem({ s: 0.95 }), f.m(6, 11.7, 1.1));
      const hood = hoodMould({ s: 1.6, r: 1.4, off: 0.12 });
      for (const x of [3.3, 8.7]) mesh.place(hood, f.m(x, 9.4 + 2.4, 0));
      const loop = crossLoop({ h: 1.6 });
      for (const x of [1.15, 10.85]) mesh.place(loop, f.m(x, 10.0, 0));
      const niche = canopyNiche({ w: 0.95, h: 2.4, depth: 0.62 });
      for (const [x, pose] of [[1.25, 'lantern'], [10.75, 'book']]) {
        mesh.place(niche, f.m(x, 2.3, 0));
        const sp = f.p(x, 2.3, 0.32);
        W.prop('statue_scholar', sp[0], sp[1], sp[2], PI, Z, { pose }, 0.9);
      }
    }
  }
  // sides of the gatehouse block (mostly hidden by towers; close the box)
  mesh.acc('stone_ashlar').box(-6, 0, gz0, -5.2, 16.5, gz1, 0);
  mesh.acc('stone_ashlar').box(5.2, 0, gz0, 6, 16.5, gz1, 0);
  mesh.acc('stone_roof_slate').box(-5.4, 15.8, gz0 + 1.2, 5.4, 16.1, gz1 - 1.2, 1);

  // passage: floor, walls, pointed barrel, transverse ribs, portcullis, leaves
  {
    const A = mesh.acc('stone_ashlar'), T = mesh.acc('stone_trim'), F = mesh.acc('stone_floor_flag'), C = mesh.acc('stone_cobble');
    C.box(-gx, -0.4, gz0 - 0.02, gx, 0.0, gz1 + 0.02, 1);
    F.box(-0.9, 0, gz0, 0.9, 0.03, gz1, 1);
    A.box(-gx - 0.5, 0, gz0 + 1.4, -gx, HS + 0.02, gz1 - 1.4);
    A.box(gx, 0, gz0 + 1.4, gx + 0.5, HS + 0.02, gz1 - 1.4);
    const pts = archPts(gw, R, 12).map(([px, py]) => [px, HS + py, gz1 - 1.4]);
    A.sweep([[0, 0], [0.5, 0], [0.5, -(gz1 - gz0 - 2.8)], [0, -(gz1 - gz0 - 2.8)]], pts, [0, 0, 1]);
    for (const z of [gz0 + 1.6, gz0 + 4.0, gz1 - 1.6]) {
      const rp = archPts(gw, R, 12).map(([px, py]) => [px, HS + py, z]);
      T.sweep([[0, -0.16], [-0.2, -0.16], [-0.26, 0], [-0.2, 0.16], [0, 0.16]], rp, [0, 0, 1]);
      T.box(-gx - 0.05, 0, z - 0.18, -gx + 0.18, HS, z + 0.18);
      T.box(gx - 0.18, 0, z - 0.18, gx + 0.05, HS, z + 0.18);
    }
    // murder holes
    for (const z of [gz0 + 2.8, gz0 + 5.2]) mesh.acc('metal_iron').box(-0.35, HS + R - 0.05, z - 0.35, 0.35, HS + R + 0.02, z + 0.35);
    // portcullis slot (the moving portcullis itself lives in doors.js)
    const pz = gz0 + 2.0;
    mesh.acc('stone_ashlar_dark').box(-gx - 0.05, 0, pz - 0.12, -gx + 0.02, HS, pz + 0.12);
    mesh.acc('stone_ashlar_dark').box(gx - 0.02, 0, pz - 0.12, gx + 0.05, HS, pz + 0.12);
    // open gate leaves against the passage walls (inward = toward the courtyard)
    for (const s of [-1, 1]) {
      const lw = gx - 0.05, lh = 4.6, hz = gz1 - 2.2;
      const p = new Part(); const Wd2 = p.acc('wood_door'), I2 = p.acc('metal_iron');
      Wd2.box(0, 0.05, -0.09, lw, lh, 0.09);
      for (let k = 0; k < 6; k++) Wd2.box(0.05 + k * (lw / 6), 0.05, 0.09, (k + 1) * (lw / 6) - 0.03, lh, 0.12);
      for (const y of [0.5, 2.3, 4.1]) Wd2.box(0.08, y - 0.12, -0.15, lw - 0.08, y + 0.12, -0.09);
      const ir = p.acc('metal_iron'); doorIron(ir, lw, lh, 1, 0.12); void I2;
      mesh.place(p, M(s * (gx - 0.2), 0, hz, s > 0 ? PI / 2 : -PI / 2, s > 0 ? 1 : -1, 1, 1));
    }
  }
  // gatehouse colliders (two solid blocks either side of the passage + lintel)
  solids.box(-6, 0, gz0, -gx, 16.5, gz1, 'stone');
  solids.box(gx, 0, gz0, 6, 16.5, gz1, 'stone');
  solids.box(-gx, HS + R * 0.55, gz0, gx, 16.5, gz1, 'stone', { nav: false });
  solids.box(-gx - 0.5, -1, gz0 - 0.5, gx + 0.5, 0, gz1 + 0.2, 'stone', { nav: false });

  // flanking round towers
  const rt = roundTower({ r: GATE.towerR, h: 21, segs: 28, merlons: 14, roofH: 10.5 });
  for (const s of [-1, 1]) {
    mesh.place(rt, M(s * GATE.towerX, 0, GATE.towerZ));
    const r = GATE.towerR * 0.92;
    solids.box(s * GATE.towerX - r, 0, GATE.towerZ - r, s * GATE.towerX + r, 21, GATE.towerZ + r, 'stone');
  }
  // corner towers
  const ct = roundTower({ r: 4.2, h: 19, segs: 28, merlons: 14, roofH: 11 });
  for (const s of [-1, 1]) {
    mesh.place(ct, M(s * 24.5, 0, 33));
    solids.box(s * 24.5 - 3.9, 0, 29.5, s * 24.5 + 3.9, 19, 36.9, 'stone');
  }

  // curtain walls (courtyard face with buttresses, outer face plain + battered base)
  for (const s of [-1, 1]) {
    const x0 = s * 6, x1 = s * 20.6;
    const fIn = s < 0 ? new Frame(x0, 0, COURT.zS, PI) : new Frame(x1, 0, COURT.zS, PI);
    facade(W, fIn, {
      L: 14.6, H: 12, t: 2.0, bayW: 4.9, floors: [], courses: [7.5],
      buttressSpec: { w: 0.9, stages: [[1.0, 5.0], [0.7, 4.2]], pinH: 3.2 }, top: { cornice: true, parapet: 'crenel', ph: 1.4 },
      roof: null, zone: 'courtyard',
    });
    const fOut = s < 0 ? new Frame(x1, 0, COURT.zS + 2.0, 0) : new Frame(x0, 0, COURT.zS + 2.0, 0);
    facade(W, fOut, { L: 14.6, H: 12, t: 0.2, bayW: 7.3, floors: [], courses: [6.5], buttressSpec: null, top: { cornice: false, parapet: 'crenel', ph: 1.4 }, roof: null, collide: false, plinthH: 1.2 });
  }

  // --------------------------------------------------- ravine + bridge
  {
    const D = mesh.acc('stone_ashlar_dark'), A = mesh.acc('stone_ashlar'), T = mesh.acc('stone_trim');
    // battered foundations of the south front dropping into the ravine
    const base = (x0, x1, z) => D.hexa([[x0, -34, z], [x1, -34, z], [x1, -34, z + 5], [x0, -34, z + 5], [x0, 0.01, z], [x1, 0.01, z], [x1, 0.01, z + 0.4], [x0, 0.01, z + 0.4]]);
    base(-34, -3.4, gz1); base(3.4, 34, gz1);
    D.hexa([[-3.4, -34, gz1], [3.4, -34, gz1], [3.4, -34, gz1 + 2], [-3.4, -34, gz1 + 2], [-3.4, -0.8, gz1], [3.4, -0.8, gz1], [3.4, -0.8, gz1 + 0.4], [-3.4, -0.8, gz1 + 0.4]]);
    // far cliff with the barbican
    const zc = GATE.bridgeZ1;
    D.hexa([[-40, -34, zc - 5], [40, -34, zc - 5], [40, -34, zc + 18], [-40, -34, zc + 18], [-40, 0, zc], [40, 0, zc], [40, 0, zc + 18], [-40, 0, zc + 18]], 1);
    mesh.acc('stone_cobble').box(-12, -0.3, zc, 12, 0, zc + 4.5, 1);
    mesh.acc('moss').box(-40, -0.05, zc + 4.5, 40, 0.0, zc + 18, 1);
    mesh.acc('moss').box(-40, -0.05, zc, -12, 0.0, zc + 4.5, 1);
    mesh.acc('moss').box(12, -0.05, zc, 40, 0.0, zc + 4.5, 1);
    // bridge deck on two pointed arches + central pier
    const len = zc - gz1;
    A.box(-3.4, -0.9, gz1, 3.4, 0, zc, 0);
    mesh.acc('stone_cobble').box(-2.95, 0, gz1, 2.95, 0.02, zc, 1);
    const pierZ = gz1 + len / 2;
    A.hexa([[-3.6, -34, pierZ - 2.2], [3.6, -34, pierZ - 2.2], [3.6, -34, pierZ + 2.2], [-3.6, -34, pierZ + 2.2], [-3.2, -6.5, pierZ - 1.2], [3.2, -6.5, pierZ - 1.2], [3.2, -6.5, pierZ + 1.2], [-3.2, -6.5, pierZ + 1.2]]);
    for (const [za, zb] of [[gz1, pierZ - 1.2], [pierZ + 1.2, zc]]) {
      const span = zb - za, rise = span * 0.62;
      // spandrel walls on both faces: wall panel with an arch "door" from the bottom
      const sp = wallPanel({ w: span, h: rise + 0.5, t: 6.8, doors: [{ x: span / 2, w: span - 0.04, hs: 0.01, r: rise }] });
      mesh.place(sp, new Frame(0, -0.9 - rise - 0.5, za, -PI / 2).m());
      const ab = new Part(); ab.add(archivolt({ s: span - 0.04, r: rise, orders: 1, roll: 0.3, depth: 0.25 }));
      mesh.place(ab, new Frame(3.4, -0.9 - rise - 0.5 + 0.01, za + span / 2, PI / 2).m());
      mesh.place(ab, new Frame(-3.4, -0.9 - rise - 0.5 + 0.01, za + span / 2, -PI / 2).m());
    }
    // parapets
    for (const s of [-1, 1]) {
      A.box(s * 2.95, 0, gz1, s * 3.4, 0.95, zc);
      T.box(s * 2.9, 0.95, gz1, s * 3.45, 1.1, zc);
      for (let z = gz1 + 2; z < zc - 1; z += 4.2) T.box(s * 2.9 - 0.12, 0, z - 0.35, s * 3.45 + 0.12, 1.25, z + 0.35);
      solids.box(Math.min(s * 2.95, s * 3.4), 0, gz1, Math.max(s * 2.95, s * 3.4), 4.0, zc, 'stone', { cover: 'low', zone: 'bridge' });
    }
    solids.box(-3.4, -1.0, gz1, 3.4, 0, zc, 'stone');
    solids.box(-40, -1, zc, 40, 0, zc + 18, 'stone');
    // invisible walls along the ravine edges of the far cliff
    solids.box(-40, 0, zc, -12, 4, zc + 0.4, 'stone', { nav: true });
    solids.box(12, 0, zc, 40, 4, zc + 0.4, 'stone', { nav: true });
  }
  // barbican: wall + closed gate + turrets
  {
    const zc = GATE.bridgeZ1;
    const f = new Frame(-9, 0, zc + 3.0, 0);
    facade(W, f, {
      L: 18, H: 9, t: 1.4, bays: [{ x0: 0, x1: 18, door: { w: 4.2, hs: 3.8, r: 2.2, orders: 2 } }],
      floors: [], courses: [5.6], buttressSpec: null, top: { cornice: true, parapet: 'crenel', ph: 1.4 }, roof: null, zone: 'bridge', collide: false,
    });
    // facade faces south (+z) — we look at it from the bridge (north side): mirror a face toward the bridge
    const fBack = new Frame(9, 0, zc + 1.6, PI);
    facade(W, fBack, {
      L: 18, H: 9, t: 0.2, bays: [{ x0: 0, x1: 18, door: { w: 4.2, hs: 3.8, r: 2.2, orders: 2 } }],
      floors: [], courses: [5.6], buttressSpec: null, top: { cornice: true, parapet: 'crenel', ph: 1.4 }, roof: null, zone: 'bridge', collide: false,
    });
    solids.box(-9, 0, zc + 1.4, 9, 9, zc + 3.0, 'stone');
    const tr = roundTower({ r: 2.3, h: 12, segs: 20, merlons: 10, roofH: 6.5, slits: true });
    for (const s of [-1, 1]) { mesh.place(tr, M(s * 9.6, 0, zc + 2.2)); solids.box(s * 9.6 - 2.2, 0, zc, s * 9.6 + 2.2, 12, zc + 4.4, 'stone'); }
    W.light('torch', null, -2.9, 3.2, zc + 1.35, [0, 0, -1], 'bridge');
    W.light('torch', null, 2.9, 3.2, zc + 1.35, [0, 0, -1], 'bridge');
    W.prop('sconce_torch', -2.9, 3.2, zc + 1.5, PI, 'bridge'); W.prop('sconce_torch', 2.9, 3.2, zc + 1.5, PI, 'bridge');
  }
  // lights / props at the gate
  W.light('torch', null, -3.9, 3.4, gz0 - 0.25, [0, 0, -1], 'courtyard');
  W.light('torch', null, 3.9, 3.4, gz0 - 0.25, [0, 0, -1], 'courtyard');
  W.prop('sconce_torch', -3.9, 3.4, gz0 - 0.15, PI, 'courtyard'); W.prop('sconce_torch', 3.9, 3.4, gz0 - 0.15, PI, 'courtyard');
  W.light('torch', null, -gx + 0.15, 3.0, gz0 + 5.0, [1, 0, 0], Z);
  W.light('torch', null, gx - 0.15, 3.0, gz0 + 5.0, [-1, 0, 0], Z);
  W.light('torch', null, -3.9, 3.4, gz1 + 0.25, [0, 0, 1], 'bridge');
  W.light('torch', null, 3.9, 3.4, gz1 + 0.25, [0, 0, 1], 'bridge');
  for (const s of [-1, 1]) W.prop('banner_lantern', s * 3.6, 14.4, gz0 - 0.2, PI, 'courtyard', { width: 1.4, length: 4.6 });
}
