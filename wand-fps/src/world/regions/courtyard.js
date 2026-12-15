// OWNER: world. Moonlit courtyard: west range facade, east loggia range,
// north range with the gate-tower portal (rose stage, belfry, spire), NW /
// NE towers, paving, raised beds, statue plinths and furniture anchors.
import { Part, Acc, M } from '../kit/mesher.js';
import { Frame } from '../kit/frame.js';
import { facade } from '../kit/facade.js';
import {
  wallPanel, archivolt, column, ribVault, buttress, pinnacle, spire, balustrade, parapet, course, stringCourse,
  cornice, plinth, traceryWindow, hoodMould, archPts, extrude, circlePts, roseWindow,
} from '../kit/gothic.js';
import { canopyNiche, crocketGable } from '../kit/ornament.js';
import { COURT, FL } from '../layout.js';

const PI = Math.PI;

export function buildCourtyard(W) {
  const { mesh, solids } = W;
  mesh.setRegion('court');
  const Z = 'courtyard';

  // ------------------------------------------------------------------ ground
  {
    const g = mesh.acc('stone_cobble');
    g.box(-24, -0.6, -10.2, 24, 0, 29.6, 1);
    // ground collider (split in two so neither lands in the broadphase "large" list)
    solids.box(-24, -1, -10.8, 24, 0, 10, 'stone', { nav: false });
    solids.box(-24, -1, 10, 24, 0, 29.6, 'stone', { nav: false });
    // flagstone paths (thin slabs) + kerbs
    const F = mesh.acc('stone_floor_flag'), K = mesh.acc('stone_trim');
    const [fx, fz] = COURT.fountain;
    const path = (x0, z0, x1, z1) => { F.box(x0, 0, z0, x1, 0.035, z1, 1); };
    path(-2.6, fz + 6.2, 2.6, 29.6);           // gate → fountain
    path(-2.6, -10.1, 2.6, fz - 6.2);           // fountain → portal
    path(-21.9, fz - 2.1, -6.2, fz + 2.1);      // west cross arm
    path(6.2, fz - 2.1, 17.9, fz + 2.1);        // east cross arm
    // ring around the fountain (16-gon annulus)
    const n = 24, r0 = 3.7, r1 = 6.3;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * PI * 2, a1 = ((i + 1) / n) * PI * 2;
      const P = (r, a, y) => [fx + Math.cos(a) * r, y, fz + Math.sin(a) * r];
      F.quad(P(r0, a0, 0.035), P(r0, a1, 0.035), P(r1, a1, 0.035), P(r1, a0, 0.035), null, [fx, -10, fz]);
      K.hexa([P(r1, a0, 0), P(r1 + 0.22, a0, 0), P(r1 + 0.22, a1, 0), P(r1, a1, 0), P(r1, a0, 0.08), P(r1 + 0.22, a0, 0.06), P(r1 + 0.22, a1, 0.06), P(r1, a1, 0.08)]);
    }
    const kerb = (x0, z0, x1, z1) => K.box(x0, 0, z0, x1, 0.07, z1, 1);
    kerb(-2.8, fz + 6.4, -2.6, 29.5); kerb(2.6, fz + 6.4, 2.8, 29.5);
    kerb(-2.8, -8.6, -2.6, fz - 6.4); kerb(2.6, -8.6, 2.8, fz - 6.4);
    kerb(-21.9, fz + 2.1, -6.4, fz + 2.3); kerb(-21.9, fz - 2.3, -6.4, fz - 2.1);
    kerb(6.4, fz + 2.1, 17.9, fz + 2.3); kerb(6.4, fz - 2.3, 17.9, fz - 2.1);
    // gutter channel along the facades (dark stone)
    const D = mesh.acc('stone_ashlar_dark');
    D.box(-22, -0.02, -6.25, -21.4, 0.02, 29.5, 1);
  }

  // -------------------------------------------------------- raised beds (cover)
  const beds = [[-10.5, 21], [10.5, 21], [-10.5, 3.2], [10.5, 3.2]];
  for (const [bx, bz] of beds) {
    const w = 6.4, d = 3.0, h = 0.78;
    const T = mesh.acc('stone_trim'), A = mesh.acc('stone_ashlar'), G = mesh.acc('grass'), Dt = mesh.acc('dirt');
    A.box(bx - w / 2, 0, bz - d / 2, bx + w / 2, h - 0.1, bz + d / 2, 1);
    T.box(bx - w / 2 - 0.08, h - 0.1, bz - d / 2 - 0.08, bx + w / 2 + 0.08, h, bz + d / 2 + 0.08, 1);
    T.box(bx - w / 2 - 0.1, 0, bz - d / 2 - 0.1, bx + w / 2 + 0.1, 0.22, bz + d / 2 + 0.1, 1);
    Dt.box(bx - w / 2 + 0.25, h - 0.12, bz - d / 2 + 0.25, bx + w / 2 - 0.25, h - 0.06, bz + d / 2 - 0.25, 1);
    G.box(bx - w / 2 + 0.3, h - 0.07, bz - d / 2 + 0.3, bx + w / 2 - 0.3, h - 0.04, bz + d / 2 - 0.3, 1);
    solids.box(bx - w / 2 - 0.08, 0, bz - d / 2 - 0.08, bx + w / 2 + 0.08, h, bz + d / 2 + 0.08, 'stone', { cover: 'low', zone: Z });
    W.prop('planter', bx - w / 2 + 0.9, h - 0.06, bz, 0, Z, { kind: 'shrub' });
    W.prop('planter', bx + w / 2 - 0.9, h - 0.06, bz, 0, Z, { kind: 'shrub' });
  }

  // -------------------------------------------------------- statue plinths
  for (const sx of [-1, 1]) {
    const x = sx * 8.6, z = -6.8;
    const A = mesh.acc('stone_ashlar'), T = mesh.acc('stone_trim');
    T.box(x - 1.0, 0, z - 1.0, x + 1.0, 0.3, z + 1.0, 1);
    A.box(x - 0.8, 0.3, z - 0.8, x + 0.8, 1.55, z + 0.8, 1);
    T.box(x - 0.95, 1.55, z - 0.95, x + 0.95, 1.75, z + 0.95, 1);
    solids.box(x - 1.0, 0, z - 1.0, x + 1.0, 1.75, z + 1.0, 'stone', { cover: 'high', zone: Z });
    W.prop('statue_scholar', x, 1.75, z, sx > 0 ? -0.35 : 0.35, Z, { pose: sx > 0 ? 'book' : 'lantern' });
  }

  // ------------------------------------------------------------ west range
  const fW = new Frame(COURT.xW, 0, COURT.zS, PI / 2);
  const LW = COURT.zS - (-6.25);
  const bw = LW / 7;
  const westBays = [];
  for (let i = 0; i < 7; i++) {
    const b = { x0: i * bw, x1: (i + 1) * bw };
    if (i === 2 || i === 5) b.door = { w: 2.4, hs: 2.9, r: 1.5, orders: 2 };
    westBays.push(b);
  }
  facade(W, fW, {
    L: LW, H: 15, t: 1.1, bays: westBays,
    floors: [{ sill: 1.8, w: 2.3, hs: 3.3, r: 2.0 }, { sill: 8.7, w: 2.1, hs: 2.6, r: 1.8 }],
    courses: [7.8, 13.6], roof: { depth: 9, rh: 6.8, extend: 0.6 },
    buttressSpec: { w: 0.95, stages: [[1.3, 5.6], [1.0, 5.0], [0.66, 4.0]], pinH: 3.6 },
    zone: Z, glass: 'glass_stained',
  });
  // iron torches on the buttress fronts flanking the two doors (and the
  // first bay by the gate): warm pools that pull the west facade out of the
  // moon shadow
  for (const i of [1, 2, 3, 5, 6]) {
    const z = COURT.zS - i * bw, x = COURT.xW + 1.3;
    W.light('torch', null, x + 0.24, 3.3, z, [1, 0, 0], Z);
    W.prop('sconce_torch', x + 0.06, 3.3, z, PI / 2, Z);
  }
  // chimneys on the west roof
  for (const zc of [16.5, 0.5]) chimney(W, -26.5, 20.2, zc);

  // ---------------------------------------------------------- east loggia
  const fE = new Frame(COURT.loggiaX, 0, -6.25, -PI / 2);
  const LE = COURT.zS - (-6.25);
  const eb = LE / 7;
  const eastBays = [];
  for (let i = 0; i < 7; i++) eastBays.push({ x0: i * eb, x1: (i + 1) * eb, door: { w: 3.9, hs: 3.4, r: 2.35, open: true, orders: 2 } });
  facade(W, fE, {
    L: LE, H: 15, t: 1.0, bays: eastBays,
    floors: [{ sill: 8.6, w: 2.1, hs: 2.6, r: 1.8 }],
    courses: [6.95, 13.6], roof: { depth: 10, rh: 7.2, extend: 0.6 },
    buttressSpec: { w: 0.8, stages: [[0.6, 7.0], [0.75, 4.4], [0.5, 3.4]], pinH: 3.4 },
    zone: Z,
  });
  // loggia interior: floor, vaults, back wall with doors/windows
  {
    const x0 = COURT.loggiaX + 1.0, x1 = COURT.xE;
    const F = mesh.acc('stone_floor_flag');
    F.box(COURT.loggiaX - 0.02, 0, -6.25, x1, 0.04, COURT.zS, 1);
    const vp = new Part();
    for (let i = 0; i < 7; i++) {
      const z0 = -6.25 + i * eb, z1 = z0 + eb;
      ribVault(vp, { x0, x1, z0, z1, ys: 3.4, rise: 2.9, webMat: 'plaster_wall~f', ribMat: 'stone_trim~f', bossMat: 'stone_trim~f', ribs: { tz0: true, tz1: i === 6 }, n: 6, ribW: 0.24, ribD: 0.28, boss: 0.36 });
      // wall shafts on the back wall at bay lines
      W.light('lantern', null, (x0 + x1) / 2, 4.6, (z0 + z1) / 2, null, Z);
      W.prop('chandelier', (x0 + x1) / 2, 4.6, (z0 + z1) / 2, 0, Z, { size: 'small', tiers: 1, chain: 1.6, style: 'lantern' }, 0.4);
      if (i % 2 === 0) W.prop('bench', x1 - 0.55, 0, (z0 + z1) / 2, -PI / 2, Z);
    }
    mesh.place(vp);
    // back wall (east range face, inside the loggia)
    const fB = new Frame(x1, 0, -6.25, -PI / 2);
    const back = [];
    for (let i = 0; i < 7; i++) {
      const b = { x0: i * eb, x1: (i + 1) * eb };
      if (i === 1 || i === 4) b.door = { w: 2.0, hs: 2.5, r: 1.2, orders: 1 };
      else b.extraWindows = [{ x: eb / 2, y: 1.7, w: 1.5, hs: 1.8, r: 1.3, lights: 2 }];
      back.push(b);
    }
    facade(W, fB, { L: LE, H: 6.6, t: 0.8, bays: back, floors: [], courses: [], buttressSpec: null, top: null, roof: null, plinthH: 0.5, zone: Z });
    // ceiling above the vaults (closes the loggia from above)
    mesh.acc('stone_ashlar').box(x0, 6.4, -6.25, x1, 6.9, COURT.zS, 0);
    // attached shafts on pier backs (loggia side)
    const col = column({ h: 3.4, r: 0.17, shafts: 0, baseH: 0.4, capH: 0.45, segs: 10 });
    for (let i = 0; i <= 7; i++) {
      const z = -6.25 + i * eb;
      mesh.place(col, new Frame(x0 + 0.17, 0, z, 0).m());
      mesh.place(col, new Frame(x1 - 0.17, 0, z, 0).m());
    }
  }
  for (const zc of [20, 2]) chimney(W, 24.5, 21.0, zc);

  // ------------------------------------------- north range (south of cloister)
  const fN = new Frame(-18.25, 0, COURT.zN, 0);
  const nb = [
    { x0: 0, x1: 7.5, door: { w: 2.4, hs: 2.7, r: 1.3, open: true, orders: 2 } },
    { x0: 7.5, x1: 12.25 },
  ];
  facade(W, fN, {
    L: 12.25, H: 13.5, t: 1.1, bays: nb,
    floors: [{ sill: 1.9, w: 2.0, hs: 2.6, r: 1.7 }, { sill: 7.6, w: 2.0, hs: 2.4, r: 1.7 }],
    courses: [6.9, 12.3], roof: { depth: 4.8, rh: 3.6, dz: -0.4 }, zone: Z,
    buttressSpec: { w: 0.85, stages: [[1.1, 5.0], [0.8, 4.5], [0.55, 3.2]], pinH: 3.2 },
  });
  const fN2 = new Frame(6, 0, COURT.zN, 0);
  facade(W, fN2, {
    L: 12.25, H: 13.5, t: 1.1, bays: [{ x0: 0, x1: 4.75 }, { x0: 4.75, x1: 12.25, door: { w: 2.4, hs: 2.7, r: 1.3, orders: 2 } }],
    floors: [{ sill: 1.9, w: 2.0, hs: 2.6, r: 1.7 }, { sill: 7.6, w: 2.0, hs: 2.4, r: 1.7 }],
    courses: [6.9, 12.3], roof: { depth: 4.8, rh: 3.6, dz: -0.4 }, zone: Z,
    buttressSpec: { w: 0.85, stages: [[1.1, 5.0], [0.8, 4.5], [0.55, 3.2]], pinH: 3.2 },
  });
  // escape door passage through the range (x -14.5): tunnel walls + barrel
  passageTunnel(W, -14.5, 2.4, 2.7, 1.3, COURT.zN - 1.1, -14, FL.court, FL.walk);
  // solid range body around the tunnel (collision only)
  solids.box(-18.25, 0, -14, -15.7, 13.5, -11.1, 'stone');
  solids.box(-13.3, 0, -14, -6, 13.5, -11.1, 'stone');
  solids.box(-15.7, 4.0, -14, -13.3, 13.5, -11.1, 'stone', { nav: false });
  solids.box(6, 0, -14, 18.25, 13.5, -11.1, 'stone');

  gateTower(W);
  squareTower(W, -22, -10, 7.5, 24.5, 'nw');
  squareTower(W, 22, -10, 7.5, 24.5, 'ne');

  // ---------------------------------------------------------- anchors
  // braziers + lantern posts along the axis
  for (const [x, z] of [[-4.6, 23.5], [4.6, 23.5], [-4.6, -1.5], [4.6, -1.5]]) {
    W.prop('brazier', x, 0, z, 0, Z);
    W.light('brazier', null, x, 1.35, z, null, Z);
    solids.box(x - 0.45, 0, z - 0.45, x + 0.45, 1.0, z + 0.45, 'metal', { cover: 'low', zone: Z, noPhysics: true });
  }
  for (const [x, z] of [[-3.4, 27.5], [3.4, 27.5], [-3.4, 4.4], [3.4, 4.4], [-7.5, COURT.fountain[1] + 2.9], [7.5, COURT.fountain[1] - 2.9]]) {
    W.prop('lantern_post', x, 0, z, 0, Z);
    W.light('lantern', null, x, 3.1, z, null, Z);
  }
  W.prop('fountain', COURT.fountain[0], 0, COURT.fountain[1], 0, Z, { radius: 3.4 });
  W.navBlock(COURT.fountain[0] - 3.5, COURT.fountain[1] - 3.5, COURT.fountain[0] + 3.5, COURT.fountain[1] + 3.5, 0, 1.2, { cover: 'low', round: 3.5, zone: Z, physics: false });
  // gate-side clutter (crates / barrels / cart)
  const clutter = [
    ['cart', -13.2, 25.8, 0.45, [3.2, 1.8]], ['crate', -17.0, 27.4, 0.1, [1.1, 1.1]], ['crate', -17.1, 26.1, -0.2, [1.1, 1.1]], ['crate', -15.9, 27.6, 0.3, [1.0, 1.0]],
    ['barrel', -19.8, 25.2, 0, [0.8, 0.8]], ['barrel', -20.0, 24.1, 0, [0.8, 0.8]], ['barrel', -19.1, 24.6, 0, [0.8, 0.8]],
    ['crate', 14.2, 27.3, -0.15, [1.1, 1.1]], ['crate', 15.3, 27.4, 0.2, [1.1, 1.1]], ['crate', 14.7, 26.2, 0.05, [1.1, 1.1]], ['barrel', 16.6, 25.6, 0, [0.8, 0.8]],
    ['barrel', 12.5, 27.6, 0, [0.8, 0.8]], ['crate', -8.5, 15.8, 0.6, [1.0, 1.0]], ['barrel', 9.0, 8.6, 0, [0.8, 0.8]], ['crate', 13.0, -4.2, -0.3, [1.1, 1.1]],
    ['rubble', -19.8, -4.6, 0, [1.6, 1.2]], ['rubble', 16.6, -4.4, 1.2, [1.4, 1.2]], ['rubble', -20.6, 14.0, 0.4, [1.2, 1.0]],
  ];
  for (const [type, x, z, ry, fp] of clutter) {
    W.prop(type, x, 0, z, ry, Z);
    if (type !== 'rubble') W.navBlock(x - fp[0] / 2, z - fp[1] / 2, x + fp[0] / 2, z + fp[1] / 2, 0, type === 'cart' ? 1.4 : 1.1, { cover: 'low', zone: Z });
  }
  // ivy on the courtyard walls, banners of the three oaths on the west range
  for (const [x, z, ry, w, h] of [[-21.4, 22.0, PI / 2, 3.2, 6.5], [-21.4, 4.5, PI / 2, 2.6, 4.8], [17.4, 14.5, -PI / 2, 2.4, 7.5], [-5.6, -8.0, 0, 2.2, 9.0], [21.3, 28.9, PI, 3.0, 5.0], [-12.4, 28.9, PI, 3.4, 6.0]]) {
    W.prop('ivy', x, 0, z, ry, Z, { width: w, height: h });
  }
  const oath = ['banner_lantern', 'banner_thorn', 'banner_deep'];
  [1, 3, 4, 6].forEach((i, k) => W.prop(oath[k % 3], COURT.xW + 0.35, 13.2, COURT.zS - (i + 0.5) * bw, PI / 2, Z, { width: 1.3, length: 4.2 }));
  // cobwebs / rubble in the loggia corners
  W.prop('cobweb', COURT.xE - 0.3, 6.0, -5.8, -PI / 2, Z);
  W.prop('cobweb', COURT.xE - 0.3, 6.0, 29.0, -PI / 2, Z);
}

function chimney(W, x, y, z) {
  const A = W.mesh.acc('stone_ashlar'), T = W.mesh.acc('stone_trim');
  A.box(x - 0.8, y - 3, z - 0.55, x + 0.8, y + 2.2, z + 0.55);
  T.box(x - 0.95, y + 2.2, z - 0.7, x + 0.95, y + 2.5, z + 0.7);
  for (const dx of [-0.4, 0.4]) {
    const t = W.mesh.acc('stone_ashlar_dark');
    t.lathe([[0.22, y + 2.5], [0.22, y + 3.3], [0.28, y + 3.38], [0.28, y + 3.5], [0, y + 3.5]], 8, { cx: x + dx, cz: z, flat: true });
  }
}

/** Short vaulted tunnel through a thick wall from z0 (south face) to z1 (north face) at x. */
export function passageTunnel(W, x, w, hs, r, z0, z1, y0, y1) {
  const { mesh, solids } = W;
  const len = Math.abs(z1 - z0);
  const A = mesh.acc('stone_ashlar'), F = mesh.acc('stone_floor_flag');
  // floor + step
  F.box(x - w / 2, y0 - 0.2, Math.min(z0, z1), x + w / 2, Math.max(y0, y1), Math.max(z0, z1), 1);
  solids.box(x - w / 2, y0 - 0.5, Math.min(z0, z1), x + w / 2, Math.max(y0, y1), Math.max(z0, z1), 'stone', { nav: false });
  // side walls (visible reveals) + barrel
  A.box(x - w / 2 - 0.3, y0, Math.min(z0, z1), x - w / 2, y0 + hs + 0.02, Math.max(z0, z1));
  A.box(x + w / 2, y0, Math.min(z0, z1), x + w / 2 + 0.3, y0 + hs + 0.02, Math.max(z0, z1));
  const pts = archPts(w, r, 8).map(([px, py]) => [x + px, y0 + hs + py, Math.max(z0, z1)]);
  A.sweep([[0, 0], [0.35, 0], [0.35, -len], [0, -len]].map(([a, b]) => [a, b]), pts, [0, 0, 1]);
}

/** Gate tower over the portal between courtyard and cloister. */
function gateTower(W) {
  const { mesh, solids } = W;
  const Z = 'courtyard';
  const zF = COURT.towerFront, zB = -14, x0 = -6, x1 = 6, H = 30;
  // front wall with the great portal, clock and belfry openings
  const fF = new Frame(x0, 0, zF, 0);
  const portal = { w: 7.2, hs: 6.0, r: 4.6 };
  const front = wallPanel({
    w: 12, h: H, t: 1.4, doors: [{ x: 6, ...portal }],
    windows: [{ x: 3.9, y: 23.8, w: 1.3, hs: 3.0, r: 1.15 }, { x: 8.1, y: 23.8, w: 1.3, hs: 3.0, r: 1.15 }],
    circles: [{ x: 6, y: 17.6, r: 1.85, n: 40 }],
  });
  mesh.place(front, fF.m(0, 0, -0.7));
  // portal orders (stepped recess) + archivolts
  for (let k = 0; k < 3; k++) {
    const wk = portal.w - 0.9 * (k + 1), rk = portal.r - 0.55 * (k + 1), hk = portal.hs - 0.0;
    const panel = wallPanel({ w: portal.w + 0.4, h: portal.hs + portal.r + 0.4, t: 0.47, doors: [{ x: (portal.w + 0.4) / 2, w: wk, hs: hk, r: rk }] });
    mesh.place(panel, fF.m(6 - (portal.w + 0.4) / 2, 0, -0.24 - 0.47 * k));
    mesh.place(archivolt({ s: wk, r: rk, orders: 1, jamb: hk, roll: 0.26, depth: 0.24 }), fF.m(6, 0, -0.47 * (k + 1) + 0.02));
  }
  mesh.place(archivolt({ s: portal.w, r: portal.r, orders: 2, jamb: portal.hs, roll: 0.3, depth: 0.26, step: 0.3 }), fF.m(6, 0, 0.04));
  // crocketed gable over the portal: solid field, crocketed raking copings,
  // blind trefoil roundel, finial and flanking pinnacles on shafts
  {
    const p = new Part(); const T = p.acc('stone_trim');
    const y0 = portal.hs + 1.0, top = portal.hs + portal.r + 2.6;
    T.hexa([[-4.6, y0, 0], [4.6, y0, 0], [4.6, y0, 0.5], [-4.6, y0, 0.5],
      [0, top, 0], [0, top, 0], [0, top, 0.5], [0, top, 0.5]]);
    p.add(crocketGable({ w: 9.2, h: top - y0, crockets: 7 }), M(0, y0, 0.5));
    p.add(pinnacle({ w: 0.5, h: 2.2 }), M(0, top - 0.1, 0.3));
    for (const s of [-1, 1]) {
      p.add(pinnacle({ w: 0.55, h: 3.0 }), M(s * 4.75, portal.hs + 0.6, 0.35));
      p.acc('stone_trim~f').box(s * 4.75 - 0.16, 0.6, 0.2, s * 4.75 + 0.16, portal.hs + 0.6, 0.52, 1);
    }
    mesh.place(p, fF.m(6, 0, 0.02));
  }
  // statue niches on the fronts of the two clasping buttresses beside the portal
  {
    const niche = canopyNiche({ w: 0.85, h: 2.4, depth: 0.62 });
    for (const [lx, pose] of [[0.55, 'book'], [11.45, 'lantern']]) {
      mesh.place(niche, fF.m(lx, 3.1, 1.5));
      const sp = fF.p(lx, 3.1, 1.82);
      W.prop('statue_scholar', sp[0], sp[1], sp[2], 0, Z, { pose }, 0.9);
    }
  }
  // rose window in the former clock stage (tracery plate + stone ring)
  {
    mesh.place(roseWindow({ R: 1.85, N: 8, d: 0.26 }), fF.m(6, 17.6, -0.4, 0));
    const ring = new Part(); ring.acc('stone_trim').lathe([[1.86, -0.1], [2.25, -0.1], [2.3, 0.12], [1.9, 0.18]], 40, { flat: false });
    mesh.place(ring, fF.m(6, 17.6, 0.0, 0, 1, 1, 1, PI / 2));
  }
  // louvres in the belfry openings
  for (const xw of [3.9, 8.1]) {
    const p = new Part(); const Wd = p.acc('wood_dark');
    for (let k = 0; k < 7; k++) Wd.obox(0, 24.3 + k * 0.42, -0.7, 1.25, 0.06, 0.3, 0);
    mesh.place(p, fF.m(xw, 0, 0, 0, 1, 1, 1));
    mesh.place(hoodMould({ s: 1.3, r: 1.15, off: 0.1 }), fF.m(xw, 23.8 + 3.0, 0));
  }
  // sides + back above the range roof
  const side = wallPanel({ w: Math.abs(zB - zF), h: H, t: 1.2, windows: [{ x: Math.abs(zB - zF) / 2, y: 23.8, w: 1.3, hs: 3.0, r: 1.15 }] });
  mesh.place(side, new Frame(x0, 0, zB, -PI / 2).m(0, 0, -0.6));
  mesh.place(side, new Frame(x1, 0, zF, PI / 2).m(0, 0, -0.6));
  const backW = wallPanel({ w: 12, h: H - 10, t: 1.2, windows: [{ x: 3.9, y: 13.8, w: 1.3, hs: 3.0, r: 1.15 }, { x: 8.1, y: 13.8, w: 1.3, hs: 3.0, r: 1.15 }] });
  mesh.place(backW, new Frame(x1, 10, zB, PI).m(0, 0, -0.6));
  // courses around the tower
  {
    const p = new Part(); const T = p.acc('stone_trim');
    const ring = [[x0, zF], [x1, zF], [x1, zB], [x0, zB]];
    for (const y of [14.0, 22.6]) for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      const f = new Frame(a[0], 0, a[1], ry);
      const tmp = new Acc(64); course(tmp, stringCourse(0.26, 0.2), -0.2, len + 0.2, y);
      T.stamp(tmp, f.m(0, 0, 0, 0, 1, 1, -1));
    }
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      const f = new Frame(a[0], 0, a[1], ry);
      const tmp = new Acc(64); course(tmp, cornice(0.55, 0.42), -0.3, len + 0.3, H - 0.55);
      T.stamp(tmp, f.m(0, 0, 0, 0, 1, 1, -1));
      p.add(balustrade({ len: len - 0.4, h: 1.15, t: 0.24 }), f.m(0.2, H, 0.15));
    }
    mesh.place(p);
  }
  // clasping corner buttresses with pinnacles
  const bsp = { w: 1.1, stages: [[1.5, 9.0], [1.15, 8.0], [0.85, 7.0], [0.6, 5.2]], pinH: 4.4 };
  const bt = buttress({ ...bsp, mat: 'stone_ashlar', trim: 'stone_trim' });
  mesh.place(bt, new Frame(x0 + 0.55, 0, zF, 0).m());
  mesh.place(bt, new Frame(x1 - 0.55, 0, zF, 0).m());
  mesh.place(bt, new Frame(x0, 0, zF - 0.55, -PI / 2).m());
  mesh.place(bt, new Frame(x1, 0, zF - 0.55, PI / 2).m());
  const bt2 = buttress({ w: 1.0, stages: [[1.0, 6], [0.7, 5.5]], pinH: 4.0, mat: 'stone_ashlar', trim: 'stone_trim' });
  mesh.place(bt2, new Frame(x0 + 0.5, 15.6, zB, PI).m());
  mesh.place(bt2, new Frame(x1 - 0.5, 15.6, zB, PI).m());
  for (const s of [-1, 1]) for (const zz of [zF, zB]) {
    const p = pinnacle({ w: 0.9, h: 5.4 });
    mesh.place(p, new Frame(s * 5.45, H + 0.2, zz + (zz === zF ? -0.55 : 0.55), 0).m());
  }
  solids.box(x0 - 0.2, 0, zF - 0.5, x0 + 2.3 + 0.2, H, zF + 1.5, 'stone', { cover: 'high', zone: Z });
  solids.box(x1 - 2.3 - 0.2, 0, zF - 0.5, x1 + 0.2, H, zF + 1.5, 'stone', { cover: 'high', zone: Z });
  // spire
  mesh.place(spire({ r: 4.2, h: 16.5 }), new Frame(0, H + 0.15, (zF + zB) / 2, 0).m());
  // the portal passage: floor, side walls, pointed barrel to the cloister
  const A = mesh.acc('stone_ashlar'), F = mesh.acc('stone_floor_flag'), T = mesh.acc('stone_trim');
  F.box(-3.6, -0.2, -10.6, 3.6, 0.035, zF + 0.02, 1);
  F.box(-2.2, -0.2, -14.02, 2.2, FL.walk, -11.2, 1);
  T.box(-2.2, 0, -11.2, 2.2, 0.15, -10.6, 1);
  A.box(-2.5, 0, -14, -2.2, 3.95, -10);
  A.box(2.2, 0, -14, 2.5, 3.95, -10);
  const pts = archPts(4.4, 2.3, 10).map(([px, py]) => [px, 3.9 + py, -10]);
  A.sweep([[0, 0], [0.4, 0], [0.4, -4.0], [0, -4.0]], pts, [0, 0, 1]);
  // transverse ribs in the passage
  for (const z of [-10.2, -12, -13.8]) {
    const rp = archPts(4.4, 2.3, 10).map(([px, py]) => [px, 3.9 + py, z]);
    T.sweep([[-0.05, -0.12], [0.16, -0.12], [0.2, 0], [0.16, 0.12], [-0.05, 0.12]].map(([a, b]) => [-a, b]), rp, [0, 0, 1]);
  }
  solids.box(-2.2, 0, -14, 2.2, FL.walk, -11.2, 'stone', { nav: false });
  solids.box(-2.2, 0, -11.2, 2.2, 0.15, -10.6, 'stone', { nav: false });
  // passage side colliders
  solids.box(-6, 0, -14, -2.2, 14, zF, 'stone');
  solids.box(2.2, 0, -14, 6, 14, zF, 'stone');
  solids.box(-6, 6.2, -14, 6, 14, -10, 'stone', { nav: false });
  W.light('torch', null, -2.15, 2.9, -11.8, [1, 0, 0], 'cloister');
  W.light('torch', null, 2.15, 2.9, -11.8, [-1, 0, 0], 'cloister');
  W.light('torch', null, -4.3, 3.6, zF + 0.4, [0, 0, 1], Z);
  W.light('torch', null, 4.3, 3.6, zF + 0.4, [0, 0, 1], Z);
  W.prop('sconce_torch', -4.3, 3.6, zF + 0.1, 0, Z); W.prop('sconce_torch', 4.3, 3.6, zF + 0.1, 0, Z);
  for (const s of [-1, 1]) W.prop('gargoyle', s * 6.3, 22.4, zF + 0.2, 0, Z);
  for (const s of [-1, 1]) W.prop('banner_lantern', s * 4.15, 13.5, zF + 0.15, 0, Z, { width: 1.4, length: 5.0 });
}

/** Square corner tower with clasping buttresses, crenellations and corner turrets. */
function squareTower(W, cx, cz, size, H, id) {
  const { mesh, solids } = W;
  const h = size / 2;
  const corners = [[cx - h, cz + h], [cx + h, cz + h], [cx + h, cz - h], [cx - h, cz - h]];
  // faces: south (+z), east (+x), north, west — frame at left corner looking outward
  const faces = [
    new Frame(cx - h, 0, cz + h, 0), new Frame(cx + h, 0, cz + h, PI / 2), new Frame(cx + h, 0, cz - h, PI), new Frame(cx - h, 0, cz - h, -PI / 2),
  ];
  for (let i = 0; i < 4; i++) {
    facade(W, faces[i], {
      L: size, H, t: 1.2, bays: [{ x0: 0, x1: size }],
      floors: [{ sill: 4.6, w: 1.05, hs: 2.3, r: 0.95, lights: 1 }, { sill: 10.4, w: 1.05, hs: 2.3, r: 0.95, lights: 1 }, { sill: 16.4, w: 1.6, hs: 2.6, r: 1.4 }],
      courses: [9.2, 15.2, 21.6], buttressSpec: { w: 1.0, stages: [[1.3, 8], [1.0, 7], [0.7, 6.0]], pinH: 0 }, buttressX: [0.5, size - 0.5],
      top: { cornice: true, parapet: 'crenel', ph: 1.4 }, roof: null, zone: null, collide: true,
    });
  }
  // roof platform + corner turrets
  mesh.acc('stone_roof_slate').box(cx - h + 0.4, H - 0.6, cz - h + 0.4, cx + h - 0.4, H - 0.3, cz + h - 0.4, 1);
  for (const [x, z] of corners) {
    const A = mesh.acc('stone_ashlar'), T = mesh.acc('stone_trim');
    const tx = x + Math.sign(x - cx) * 0.2, tz = z + Math.sign(z - cz) * 0.2;
    T.lathe([[0.3, H - 2.6], [1.35, H - 0.2], [1.35, H]], 8, { cx: tx, cz: tz, flat: true, phase: PI / 8 });
    A.lathe([[1.25, H], [1.25, H + 4.2]], 8, { cx: tx, cz: tz, flat: true, phase: PI / 8 });
    T.lathe([[1.25, H + 4.2], [1.5, H + 4.45], [1.5, H + 4.7], [0, H + 4.7]], 8, { cx: tx, cz: tz, flat: true, phase: PI / 8 });
    const s = W.mesh;
    s.place(spire({ r: 1.25, h: 5.2, segs: 8 }), new Frame(tx, H + 4.7, tz, 0).m());
    for (let k = 0; k < 8; k += 2) {
      const a = (k / 8) * PI * 2 + PI / 8 + PI / 8;
      W.mesh.acc('metal_iron').obox(tx + Math.cos(a) * 1.22, H + 2.2, tz + Math.sin(a) * 1.22, 0.14, 1.0, 0.14, -a);
    }
  }
  solids.box(cx - h, 0, cz - h, cx + h, H, cz + h, 'stone', { tag: 'tower:' + id });
  W.prop('gargoyle', cx + h * Math.sign(-cx) * 0.0 - Math.sign(cx) * (h + 0.2), H - 1.2, cz + h + 0.2, 0, 'courtyard');
}
