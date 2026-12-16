// OWNER: world. Escape route west of the cloister and the library: the
// scriptorium passage (pointed barrel vault, x -21.6 … -17.2, z -28 … -66)
// joining the cloister west door to the library west door, and the
// scriptorium room off its west side (scribes' desks, stained windows).
import { Part, Acc, M } from '../kit/mesher.js';
import { Frame } from '../kit/frame.js';
import { facade } from '../kit/facade.js';
import { archPts, gableRoof, leanRoof, column, course, cornice } from '../kit/gothic.js';
import { SCRIPT as S, FL } from '../layout.js';

const PI = Math.PI;

export function buildScriptorium(W) {
  const { mesh, solids } = W;
  mesh.setRegion('script');
  const Z = 'scriptorium';
  const y0 = FL.walk;
  const wT = 1.2;
  const xw = S.x0 - wT;                      // outer face of the passage west wall (-22.8)
  const rx0 = S.roomX0, rz0 = S.roomZ0, rz1 = S.roomZ1;

  // ------------------------------------------------------------ floors
  {
    const F = mesh.acc('stone_floor_flag'), Wf = mesh.acc('wood_floor_plank');
    F.box(S.x0, -0.4, S.z1, S.x1, y0, S.z0, 1);
    solids.box(S.x0, -0.6, S.z1, S.x1, y0, S.z0, 'stone', { nav: false });
    Wf.box(rx0, -0.4, rz1, xw, y0, rz0, 1);
    solids.box(rx0, -0.6, rz1, xw, y0, rz0, 'wood', { nav: false });
    F.box(xw, -0.4, rz1, S.x0, y0, rz0, 1);   // under the arches
    solids.box(xw, -0.6, rz1, S.x0, y0, rz0, 'stone', { nav: false });
  }

  // ------------------------------------------------ passage west wall
  const fPW = new Frame(S.x0, y0, S.z0, PI / 2);      // local x → -z, +z → passage (east)
  const zl = (z) => S.z0 - z;                          // world z → local x
  const archZ = [-47, -53, -59];
  const bays = [{ x0: 0, x1: zl(-44) }];
  for (const z of archZ) bays.push({ x0: zl(z + 3), x1: zl(z - 3), door: { w: 2.4, hs: 2.4, r: 1.3, open: true, orders: 1, step: false } });
  bays.push({ x0: zl(-62), x1: zl(S.z1) });
  facade(W, fPW, {
    L: S.z0 - S.z1, H: 7.0 - y0, t: wT, bays, floors: [], courses: [4.38 - y0], plinthH: 0.5,
    buttressSpec: null, top: null, roof: null, zone: Z, collide: true,
  });
  // end walls of the passage + the solid west range south of it
  {
    const A = mesh.acc('stone_ashlar');
    A.box(xw, 0, S.z1 - wT, S.x1, 9.0, S.z1, 0);
    solids.box(xw, 0, S.z1 - wT, S.x1, 9.0, S.z1, 'stone');
    A.box(xw, 0, S.z0, S.x1 + 1.2, 9.0, S.z0 + wT, 0);
    solids.box(xw, 0, S.z0, S.x1 + 1.2, 9.0, S.z0 + wT, 'stone');
    A.box(xw, 0, -14.0, S.x1, 12.6, S.z0 + wT, 2);
    solids.box(xw, 0, -14.0, S.x1, 12.6, S.z0 + wT, 'stone');
    mesh.place(gableRoof({ len: -14.0 - (S.z0 + wT), span: S.x1 - xw, rh: 3.4, over: 0.3 }), M((xw + S.x1) / 2, 12.3, -14.0, PI / 2));
  }
  // pointed barrel vault with transverse ribs and wall shafts
  {
    const A = mesh.acc('stone_ashlar'), T = mesh.acc('stone_trim');
    const span = S.x1 - S.x0, cx = (S.x0 + S.x1) / 2, spring = 4.6, r = 2.2, len = S.z0 - S.z1;
    const pts = archPts(span, r, 14).map(([px, py]) => [cx + px, spring + py, S.z0]);
    A.sweep([[0, 0], [0.4, 0], [0.4, -len], [0, -len]], pts, [0, 0, 1]);
    const sh = column({ h: spring - y0, r: 0.12, shafts: 0, baseH: 0.3, capH: 0.36, segs: 8, octBase: false });
    for (let z = S.z0 - 2.0; z > S.z1 + 1; z -= 4.0) {
      const rp = archPts(span, r, 14).map(([px, py]) => [cx + px, spring + py - 0.01, z]);
      T.sweep([[0, -0.13], [-0.18, -0.13], [-0.24, 0], [-0.18, 0.13], [0, 0.13]], rp, [0, 0, 1]);
      mesh.place(sh, M(S.x0 + 0.13, y0, z));
      mesh.place(sh, M(S.x1 - 0.13, y0, z));
    }
    const ic = new Acc(256);
    course(ic, cornice(0.22, 0.14), 0, len, spring - y0 - 0.22);
    mesh.acc('stone_trim').stamp(ic, new Frame(S.x1, y0, S.z1, -PI / 2).m());
    // passage roof (lean-to against the library / cloister walls)
    const acc = new Acc(64);
    leanRoof(acc, len + 2 * wT, S.x1 - xw + 0.4, 8.0, 7.05, 0.22, 0.0);
    mesh.acc('stone_roof_slate').stamp(acc, M(S.x1, 0, S.z1 - wT, -PI / 2));
  }

  // ------------------------------------------------- scriptorium room
  {
    const H = 7.4 - y0;
    // west wall: three stained lancets
    const fW = new Frame(rx0, y0, rz0, PI / 2);      // local x → -z from rz0, local +z → +x (room side)
    const wb = [{ x0: 0, x1: 1.8, floors: [false] }, { x0: 1.8, x1: 5.4 }, { x0: 5.4, x1: 12.6 }, { x0: 12.6, x1: 16.2 }, { x0: 16.2, x1: rz0 - rz1, floors: [false] }];
    W.windowAnchor = (f, x, y, z) => { const p = f.p(x, y, z), d = f.d(0, 0, 1); W.light('window', null, p[0], p[1], p[2], [d[0], 0, d[2]], Z); };
    // the facade's front face points into the room here (glass seen from inside)
    facade(W, fW, {
      L: rz0 - rz1, H, t: wT, bays: wb, floors: [{ sill: 1.5, w: 1.5, hs: 2.4, r: 1.25 }], courses: [], plinthH: 0.4,
      buttressSpec: null, top: null, roof: null, zone: Z, collide: false,
    });
    W.windowAnchor = null;
    solids.box(rx0 - wT, 0, rz1, rx0, 9, rz0, 'stone');
    // outside face of the west wall (plain, with buttresses)
    const A = mesh.acc('stone_ashlar'), T = mesh.acc('stone_trim');
    for (const z of [rz0 - 1.8, rz0 - 5.4, rz0 - 12.6, rz0 - 16.2]) {
      A.box(rx0 - wT - 0.9, 0, z - 0.45, rx0 - wT, 5.2, z + 0.45, 0);
      T.hexa([[rx0 - wT - 0.95, 5.2, z - 0.5], [rx0 - wT, 5.2, z - 0.5], [rx0 - wT, 5.2, z + 0.5], [rx0 - wT - 0.95, 5.2, z + 0.5],
        [rx0 - wT - 0.95, 5.3, z - 0.5], [rx0 - wT, 6.2, z - 0.5], [rx0 - wT, 6.2, z + 0.5], [rx0 - wT - 0.95, 5.3, z + 0.5]]);
    }
    // north + south walls
    for (const [za, zb] of [[rz1 - wT, rz1], [rz0, rz0 + wT]]) {
      A.box(rx0 - wT, 0, za, xw, y0 + H, zb, 0);
      solids.box(rx0 - wT, 0, za, xw, 9, zb, 'stone');
    }
    // wall-top cornice inside, timber ceiling + beams, gable roof
    const Wd = mesh.acc('wood_dark'), Wo = mesh.acc('wood_oak_carved');
    const yc = 6.2;
    Wd.box(rx0, yc, rz1, xw, yc + 0.2, rz0, 2);
    for (let z = -46.25; z > rz1 + 0.5; z -= 2.7) {
      Wo.box(rx0, yc - 0.42, z - 0.16, xw, yc, z + 0.16, 3);
      T.box(rx0, yc - 0.8, z - 0.22, rx0 + 0.35, yc - 0.42, z + 0.22);
      T.box(xw - 0.35, yc - 0.8, z - 0.22, xw, yc - 0.42, z + 0.22);
    }
    for (let x = rx0 + 1.2; x < xw - 0.5; x += 1.2) Wd.box(x - 0.07, yc - 0.18, rz1, x + 0.07, yc, rz0, 3);
    mesh.place(gableRoof({ len: rz0 - rz1 + 2 * wT + 0.4, span: S.x0 - (rx0 - wT), rh: 3.6, over: 0.35 }), M((rx0 - wT + S.x0) / 2, y0 + H - 0.1, rz0 + wT + 0.2, PI / 2));
    // gable end walls (triangles) north + south
    for (const zz of [rz1 - wT, rz0]) {
      const acc = new Acc(32);
      const xl = rx0 - wT, xr = S.x0, xm = (xl + xr) / 2, yb = y0 + H - 0.1, yt = yb + 3.6;
      acc.hexa([[xl, yb, zz], [xr, yb, zz], [xr, yb, zz + wT], [xl, yb, zz + wT], [xm, yt, zz], [xm, yt, zz], [xm, yt, zz + wT], [xm, yt, zz + wT]]);
      mesh.acc('stone_ashlar').stamp(acc, null);
    }
  }

  // ------------------------------------------------------- anchors
  // passage torches (between the arches and along the cloister stretch)
  for (const z of [-33.0, -40.5, -56.0, -63.5]) {
    W.light('torch', null, S.x0 + 0.3, 2.9, z, [1, 0, 0], Z);
    W.prop('sconce_torch', S.x0 + 0.08, 2.9, z, -PI / 2 + PI, Z);
  }
  for (const z of [-36.5, -50.0]) {
    W.light('torch', null, S.x1 - 0.3, 2.9, z, [-1, 0, 0], Z);
    W.prop('sconce_torch', S.x1 - 0.08, 2.9, z, -PI / 2, Z);
  }
  W.prop('cobweb', S.x0 + 0.3, 5.6, S.z1 + 0.3, PI / 4, Z);
  W.prop('rubble', -20.6, y0, -45.0, 0.7, Z);
  W.prop('barrel', -17.8, y0, -42.8, 0, Z);
  W.navBlock(-18.25, -43.25, -17.35, -42.35, y0, y0 + 1.0, { cover: 'low', zone: Z });
  W.prop('crate', -21.0, y0, -64.6, 0.2, Z);
  W.navBlock(-21.55, -65.15, -20.45, -64.05, y0, y0 + 1.0, { cover: 'low', zone: Z });
  // scriptorium room: scribes' desks under the windows, lecterns, racks, shelves
  const rxc = (rx0 + xw) / 2;
  for (const z of [-47.6, -53, -58.4]) {
    W.prop('reading_desk', rx0 + 1.0, y0, z, PI / 2, Z, { length: 1.6, slanted: true });
    W.prop('chair', rx0 + 1.9, y0, z, -PI / 2, Z);
    W.prop('candles', rx0 + 0.9, y0 + 0.85, z + 0.6, 0, Z);
    W.light('candles', null, rx0 + 0.9, y0 + 1.1, z + 0.6, null, Z);
    W.navBlock(rx0, z - 0.9, rx0 + 1.6, z + 0.9, y0, y0 + 1.0, { cover: 'low', zone: Z });
  }
  for (const z of [-50.2, -55.8]) {
    W.prop('reading_desk', rxc + 1.0, y0, z, 0, Z, { length: 1.8 });
    W.prop('book_pile', rxc + 1.2, y0 + 0.82, z, 0.3, Z);
    W.navBlock(rxc + 0.35, z - 0.55, rxc + 1.65, z + 0.55, y0, y0 + 0.9, { cover: 'low', zone: Z });
  }
  W.prop('lectern', rxc, y0, rz1 + 1.6, 0, Z);
  W.navBlock(rxc - 0.45, rz1 + 1.15, rxc + 0.45, rz1 + 2.05, y0, y0 + 1.3, { cover: 'low', zone: Z });
  W.prop('scroll_rack', rxc - 1.3, y0, rz0 - 0.45, PI, Z, { length: 2.6 });
  W.navBlock(rxc - 2.6, rz0 - 0.9, rxc, rz0, y0, y0 + 2.2, { cover: 'high', zone: Z });
  W.prop('bookshelf_tall', rxc + 0.4, y0, rz1 + 0.45, 0, Z, { length: 3.0, height: 3.0 });
  W.navBlock(rxc - 1.1, rz1, rxc + 1.9, rz1 + 0.9, y0, y0 + 3.0, { cover: 'high', zone: Z });
  W.prop('rug', rxc, y0 + 0.005, -53, 0, Z, { width: 2.4, length: 6.0 });
  W.prop('chandelier', rxc, 4.6, -53, 0, Z, { chain: 1.4, tiers: 1 }, 0.6);
  W.light('chandelier', null, rxc, 4.6, -53, null, Z);
  W.prop('cobweb', rx0 + 0.3, 5.8, rz1 + 0.3, PI / 4, Z);
}
