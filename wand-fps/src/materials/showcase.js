// Private material showcase far from the level (x = -600): an open-air
// gallery with a wall (ashlar, trim, columns, stained + clear glass, banners,
// door, slate pent, plaster, ivy), two rows of material balls, a desk still
// life (books, parchment, candles, brass, arcane orb, velvet) and a floor
// sampler (cobble + puddles, water basin, garden bed, planks, flagstone,
// marble, rug). Built lazily by the materials shots, BEFORE prewarm.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rngFor } from '../engine/rng.js';

export const SHOWCASE_ORIGIN = new THREE.Vector3(-600, 0, 0);
const TAU3 = (Math.PI * 2) / 3;

/** Camera rigs (local coords; + origin at use). eye = camera position. */
export const SHOWCASE_CAMERAS = {
  lineup: { eye: [-2.7, 1.65, 0.0], target: [4.2, 1.05, 0.0] },
  wall: { eye: [5.0, 1.65, -2.75], target: [7.5, 1.95, -4.35] },
  floor: { eye: [-0.45, 1.65, -6.05], target: [-0.95, 0.0, -8.2] },
};

const ROW_A = ['stone_ashlar', 'stone_ashlar_dark', 'stone_trim', 'stone_column', 'stone_statue', 'stone_floor_flag',
  'stone_cobble', 'stone_marble_checker', 'stone_roof_slate', 'plaster_wall', 'moss', 'dirt'];
const ROW_B = ['wood_dark', 'wood_oak_carved', 'wood_floor_plank', 'wood_door', 'metal_iron', 'metal_brass',
  'metal_gold_leaf', 'fabric_velvet', 'grass'];

export function buildShowcase(ctx) {
  if (ctx._matShowcase) return ctx._matShowcase;
  const M = ctx.materials;
  const O = SHOWCASE_ORIGIN;
  const root = new THREE.Group();
  root.name = 'materials:showcase';
  root.position.copy(O);
  const rng = rngFor('materials:showcase');

  // ---------------------------------------------------- merged static parts
  const parts = new Map();           // material name -> BufferGeometry[]
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3(), tmpE = new THREE.Euler();
  function put(name, geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = geo.clone();
    tmpM.compose(tmpP.set(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz)), tmpS.set(sx, sy, sz));
    g.applyMatrix4(tmpM);
    if (!parts.has(name)) parts.set(name, []);
    parts.get(name).push(g);
  }
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  /** axis-aligned box from min/max corners */
  function box(name, x0, y0, z0, x1, y1, z1) {
    put(name, unitBox, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, x1 - x0, y1 - y0, z1 - z0);
  }
  function single(name, geo, x, y, z, { rx = 0, ry = 0, rz = 0, cast = true, receive = true, material = null } = {}) {
    const m = new THREE.Mesh(geo, material || M.get(name));
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = cast; m.receiveShadow = receive;
    root.add(m);
    return m;
  }

  // ------------------------------------------------------------- the floor
  box('stone_floor_flag', -7, -0.3, -10, 10, 0, 10);
  box('stone_marble_checker', 3.0, -0.3, -6.0, 6.4, 0.008, 6.0);
  // balustrade (low, south side) and side wall (north side, full height)
  box('stone_trim', -7, 0, -10.4, 7.5, 0.18, -10.0);
  for (let x = -6.6; x < 7.3; x += 0.55) put('stone_column', new THREE.CylinderGeometry(0.07, 0.09, 0.62, 12), x, 0.49, -10.2);
  box('stone_trim', -7, 0.8, -10.45, 7.5, 0.95, -9.95);
  box('stone_ashlar_dark', -7, 0, 10, 8.3, 4.2, 10.8);
  box('stone_trim', -7, 4.2, 9.85, 8.3, 4.5, 10.8);

  // ------------------------------------------------------------- back wall
  const WX = 7.5, WT = 0.8;
  function wallWithOpenings(name, z0, z1, y0, y1, openings) {
    let z = z0;
    for (const o of openings.slice().sort((a, b) => a.z0 - b.z0)) {
      if (o.z0 > z) box(name, WX, y0, z, WX + WT, y1, o.z0);
      if (o.y0 > y0) box(name, WX, y0, o.z0, WX + WT, o.y0, o.z1);
      if (o.y1 < y1) box(name, WX, o.y1, o.z0, WX + WT, y1, o.z1);
      z = o.z1;
    }
    if (z < z1) box(name, WX, y0, z, WX + WT, y1, z1);
  }
  const winSG = { z0: -4.75, z1: -3.75, y0: 1.55, y1: 3.55 };
  const door = { z0: 4.55, z1: 5.85, y0: 0.45, y1: 2.95 };
  const winCL = { z0: 7.55, z1: 8.45, y0: 1.55, y1: 3.35 };
  wallWithOpenings('stone_ashlar', -10, 3.0, 0.45, 4.6, [winSG]);
  wallWithOpenings('plaster_wall', 3.0, 10, 0.45, 4.6, [door, winCL]);
  box('stone_trim', WX - 0.16, 0, -10, WX + WT, 0.45, 10);                 // plinth
  box('stone_trim', WX - 0.28, 4.6, -10, WX + WT, 4.95, 10);               // cornice
  box('stone_trim', WX - 0.12, 4.45, -10, WX + WT, 4.6, 10);
  box('stone_ashlar_dark', WX, 4.95, -10, WX + WT, 6.1, 10);               // parapet
  for (let z = -9.6; z < 10; z += 1.2) box('stone_trim', WX - 0.05, 6.1, z, WX + WT + 0.05, 6.4, z + 0.7);
  // window surrounds (sill, jambs, lintel) + mullion
  for (const w of [winSG, winCL]) {
    box('stone_trim', WX - 0.14, w.y0 - 0.14, w.z0 - 0.2, WX + 0.25, w.y0, w.z1 + 0.2);
    box('stone_trim', WX - 0.06, w.y0, w.z0 - 0.18, WX + 0.25, w.y1, w.z0);
    box('stone_trim', WX - 0.06, w.y0, w.z1, WX + 0.25, w.y1, w.z1 + 0.18);
    box('stone_trim', WX - 0.08, w.y1, w.z0 - 0.22, WX + 0.25, w.y1 + 0.22, w.z1 + 0.22);
  }
  // engaged columns with bases and capitals
  for (const z of [-6.6, -1.95, 3.0]) {
    put('stone_column', new THREE.CylinderGeometry(0.27, 0.29, 3.9, 32), WX - 0.05, 0.45 + 1.95, z);
    box('stone_trim', WX - 0.4, 0.45, z - 0.36, WX, 0.68, z + 0.36);
    box('stone_trim', WX - 0.42, 4.2, z - 0.38, WX, 4.45, z + 0.38);
  }

  // stained glass (one panel per metre, UV 0..1 per panel) and clear quarries
  const glassGeo = (w, h, rv) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * rv);
    return g;
  };
  const sg = single('glass_stained', glassGeo(1.0, 2.0, 2), WX + 0.32, (winSG.y0 + winSG.y1) / 2, (winSG.z0 + winSG.z1) / 2, { ry: -Math.PI / 2, cast: false });
  sg.name = 'showcase:stained';
  single('glass_clear', glassGeo(0.9, 1.8, 2), WX + 0.32, (winCL.y0 + winCL.y1) / 2, (winCL.z0 + winCL.z1) / 2, { ry: -Math.PI / 2, cast: false, receive: false });
  // lead saddle bars across the lancet
  for (const y of [2.05, 2.55, 3.05]) box('metal_iron', WX + 0.3, y - 0.012, winSG.z0, WX + 0.34, y + 0.012, winSG.z1);

  // door: planks + iron straps + studs + brass ring; slate pent roof above
  box('wood_door', WX + 0.12, door.y0, door.z0, WX + 0.24, door.y1, door.z1);
  box('stone_trim', WX - 0.04, door.y0 - 0.02, door.z0 - 0.2, WX + 0.12, door.y1 + 0.25, door.z0);
  box('stone_trim', WX - 0.04, door.y0 - 0.02, door.z1, WX + 0.12, door.y1 + 0.25, door.z1 + 0.2);
  box('stone_trim', WX - 0.06, door.y1, door.z0 - 0.2, WX + 0.12, door.y1 + 0.25, door.z1 + 0.2);
  for (const y of [0.8, 1.7, 2.6]) {
    box('metal_iron', WX + 0.095, y - 0.035, door.z0 + 0.06, WX + 0.125, y + 0.035, door.z1 - 0.06);
    for (let z = door.z0 + 0.12; z < door.z1 - 0.08; z += 0.18) put('metal_iron', new THREE.SphereGeometry(0.014, 8, 6), WX + 0.093, y, z);
  }
  put('metal_brass', new THREE.TorusGeometry(0.075, 0.012, 10, 28), WX + 0.075, 1.38, door.z0 + 0.3, 0, Math.PI / 2, 0);
  put('metal_brass', new THREE.CylinderGeometry(0.03, 0.03, 0.04, 16), WX + 0.1, 1.46, door.z0 + 0.3, 0, 0, Math.PI / 2);
  put('stone_roof_slate', unitBox, WX - 0.55, 3.62, (door.z0 + door.z1) / 2, 0, 0, -0.42, 1.35, 0.09, 2.3);
  for (const z of [door.z0 - 0.15, door.z1 + 0.15]) put('wood_dark', unitBox, WX - 0.5, 3.35, z, 0, 0, 0.7, 0.9, 0.09, 0.09);

  // ----------------------------------------------------------- banners
  const bannerGeo = (seed) => {
    const g = new THREE.PlaneGeometry(0.9, 1.8, 12, 28);
    const p = g.attributes.position;
    const r = rngFor('banner-folds:' + seed);
    const ph = [r.next() * 6.28, r.next() * 6.28];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const t = (0.9 - y) / 1.8;                       // 0 at top, 1 at bottom
      const fold = Math.sin(x * 13 + ph[0]) * 0.018 + Math.sin(x * 23 + ph[1]) * 0.008;
      p.setZ(i, fold * (0.35 + t) + t * t * 0.05);
    }
    g.computeVertexNormals();
    return g;
  };
  const bz = [-0.75, 0.5, 1.75];
  ['fabric_banner_lantern', 'fabric_banner_thorn', 'fabric_banner_deep'].forEach((n, i) => {
    single(n, bannerGeo(n), WX - 0.2, 4.08 - 0.9, bz[i], { ry: -Math.PI / 2 });
  });
  put('metal_iron', new THREE.CylinderGeometry(0.018, 0.018, 4.3, 12), WX - 0.2, 4.1, 0.5, Math.PI / 2, 0, 0);
  for (const z of [-1.65, 2.65]) put('metal_gold_leaf', new THREE.SphereGeometry(0.045, 16, 12), WX - 0.2, 4.1, z);
  for (const z of [-1.2, 0.5, 2.2]) box('metal_iron', WX - 0.22, 4.06, z - 0.02, WX, 4.14, z + 0.02);

  // ------------------------------------------------------------- ivy
  const ivyGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const ivyCards = [[-8.6, 0.9, 1.6], [-8.0, 1.9, 1.3], [-7.6, 0.6, 1.1], [-9.3, 2.4, 1.4], [-7.4, 2.9, 1.0],
    [9.3, 1.0, 1.4], [9.0, 2.2, 1.2], [9.6, 3.1, 1.3]];
  ivyCards.forEach(([z, y, s], i) => {
    const m = single('foliage_ivy', ivyGeo, WX - 0.03 - i * 0.004, y, z, { ry: -Math.PI / 2, rz: (rng.next() - 0.5) * 0.8 });
    m.scale.setScalar(s);
  });

  // ------------------------------------------------------- material balls
  const sphere = new THREE.SphereGeometry(1, 64, 40);
  const pedA = new THREE.BoxGeometry(0.46, 1.0, 0.46), pedB = new THREE.BoxGeometry(0.4, 0.66, 0.4);
  ROW_A.forEach((n, i) => {
    const z = -5.5 + i;
    put('stone_trim', pedA, 3.7, 0.5, z);
    box('stone_trim', 3.7 - 0.27, 1.0, z - 0.27, 3.7 + 0.27, 1.05, z + 0.27);
    single(n, sphere, 3.7, 1.05 + 0.29, z).scale.setScalar(0.29);
  });
  ROW_B.forEach((n, i) => {
    const z = -3.2 + i * 0.8;
    put('wood_dark', pedB, 2.1, 0.33, z);
    box('wood_dark', 2.1 - 0.24, 0.66, z - 0.24, 2.1 + 0.24, 0.7, z + 0.24);
    single(n, sphere, 2.1, 0.7 + 0.25, z).scale.setScalar(0.25);
  });
  // rug in the foreground
  single('fabric_rug', new THREE.PlaneGeometry(1.9, 1.9), 0.4, 0.012, 0, { rx: -Math.PI / 2, rz: 0.04, cast: false });

  // ------------------------------------------------------ desk still life
  const DX = 6.95, DZ = -4.25, DY = 0.82;
  box('wood_floor_plank', 6.1, 0, -6.4, 7.5, 0.06, -2.3);                  // plank dais
  box('wood_oak_carved', DX - 0.42, DY - 0.07, DZ - 1.05, DX + 0.42, DY, DZ + 1.05);
  for (const [dx, dz] of [[-0.35, -0.95], [0.35, -0.95], [-0.35, 0.95], [0.35, 0.95]]) box('wood_oak_carved', DX + dx - 0.04, 0.06, DZ + dz - 0.04, DX + dx + 0.04, DY - 0.07, DZ + dz + 0.04);
  box('wood_oak_carved', DX - 0.38, DY - 0.2, DZ - 1.0, DX - 0.34, DY - 0.07, DZ + 1.0);  // apron

  // books: one instanced mesh, spine (-x face) shows the generated spine, other faces plain leather
  const bookGeo = new THREE.BoxGeometry(0.19, 0.26, 0.05);
  const buv = bookGeo.attributes.uv;
  for (let i = 0; i < buv.count; i++) {
    if (i >= 4 && i < 8) continue;               // nx = spine
    buv.setXY(i, 0.05 + buv.getX(i) * 0.25, 0.41 + buv.getY(i) * 0.06);
  }
  const NB = 11;
  const books = new THREE.InstancedMesh(bookGeo, M.get('leather_book'), NB);
  books.castShadow = true; books.receiveShadow = true;
  let bz0 = DZ - 0.98;
  const tints = M.bookTints;
  for (let i = 0; i < NB; i++) {
    const th = 0.032 + rng.next() * 0.03, hs = 0.82 + rng.next() * 0.3, ds = 0.9 + rng.next() * 0.2;
    const lean = i === NB - 1 ? -0.32 : (rng.next() - 0.5) * 0.03;
    tmpM.compose(tmpP.set(DX + 0.2 - (1 - ds) * 0.095, DY + 0.13 * hs * Math.cos(lean) + 0.002, bz0 + th / 2 + (i === NB - 1 ? 0.05 : 0)),
      tmpQ.setFromEuler(tmpE.set(lean, 0, 0)), tmpS.set(ds, hs, th / 0.05));
    books.setMatrixAt(i, tmpM);
    books.setColorAt(i, tints[i % tints.length]);
    bz0 += th + 0.002;
  }
  root.add(books);
  // parchment sheets
  single('paper_parchment', new THREE.PlaneGeometry(0.3, 0.3), DX - 0.05, DY + 0.003, DZ + 0.12, { rx: -Math.PI / 2, rz: 0.18 });
  single('paper_parchment', new THREE.PlaneGeometry(0.3, 0.3), DX + 0.04, DY + 0.006, DZ + 0.3, { rx: -Math.PI / 2, rz: -0.32 });
  // brass candle dish + candles + flames
  put('metal_brass', new THREE.CylinderGeometry(0.11, 0.09, 0.018, 32), DX + 0.05, DY + 0.009, DZ + 0.75);
  put('metal_brass', new THREE.CylinderGeometry(0.014, 0.02, 0.05, 16), DX + 0.05, DY + 0.035, DZ + 0.75);
  const flames = [];
  const flameGeo = (w, h) => { const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2, 0); return g; };
  const candle = (x, y, z, h, r = 0.022) => {
    const g = new THREE.CylinderGeometry(r, r * 1.06, h, 20, 1);
    g.translate(0, h / 2, 0);
    single('candle_wax', g, x, y, z);
    put('metal_iron', new THREE.CylinderGeometry(0.0015, 0.0015, 0.014, 4), x, y + h + 0.006, z);
    flames.push(single('emissive_flame', flameGeo(0.032, 0.085), x, y + h + 0.004, z, { cast: false, receive: false }));
  };
  candle(DX + 0.0, DY + 0.018, DZ + 0.7, 0.17);
  candle(DX + 0.09, DY + 0.018, DZ + 0.74, 0.23);
  candle(DX + 0.03, DY + 0.018, DZ + 0.82, 0.12);
  // iron candlestick at the far end
  put('metal_iron', new THREE.CylinderGeometry(0.05, 0.07, 0.02, 20), DX + 0.1, DY + 0.01, DZ - 0.25);
  put('metal_iron', new THREE.CylinderGeometry(0.012, 0.016, 0.3, 12), DX + 0.1, DY + 0.17, DZ - 0.25);
  put('metal_iron', new THREE.CylinderGeometry(0.035, 0.02, 0.03, 16), DX + 0.1, DY + 0.335, DZ - 0.25);
  candle(DX + 0.1, DY + 0.35, DZ - 0.25, 0.14, 0.02);
  // arcane orb over a gilt dish
  put('metal_gold_leaf', new THREE.CylinderGeometry(0.09, 0.06, 0.03, 32), DX - 0.12, DY + 0.015, DZ + 0.52);
  const orb = single('emissive_arcane', new THREE.SphereGeometry(0.055, 24, 16), DX - 0.12, DY + 0.16, DZ + 0.52, { cast: false, receive: false });
  orb.name = 'showcase:arcane';
  // velvet stool
  for (const [dx, dz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) put('wood_dark', new THREE.CylinderGeometry(0.02, 0.025, 0.42, 10), 6.0 + dx, 0.27, -5.9 + dz);
  box('wood_dark', 6.0 - 0.21, 0.46, -5.9 - 0.21, 6.0 + 0.21, 0.5, -5.9 + 0.21);
  const cushion = single('fabric_velvet', new THREE.SphereGeometry(1, 40, 24), 6.0, 0.53, -5.9);
  cushion.scale.set(0.25, 0.07, 0.25);

  // torch on the middle column: wood shaft, iron cup + bracket, big flame
  const TZ = -1.95, TX = WX - 0.42;
  put('wood_dark', new THREE.CylinderGeometry(0.028, 0.02, 0.5, 10), TX, 2.35, TZ, 0, 0, -0.25);
  put('metal_iron', new THREE.CylinderGeometry(0.07, 0.04, 0.12, 16), TX - 0.06, 2.62, TZ);
  box('metal_iron', TX, 2.2, TZ - 0.02, WX - 0.25, 2.24, TZ + 0.02);
  flames.push(single('emissive_flame', flameGeo(0.2, 0.42), TX - 0.06, 2.64, TZ, { cast: false, receive: false }));
  // iron brazier (warm key for the material balls)
  const BX = 0.6, BZ = -3.3;
  for (let k = 0; k < 3; k++) {
    const a = k * TAU3 + 0.4;
    put('metal_iron', new THREE.CylinderGeometry(0.018, 0.022, 0.95, 8), BX + Math.cos(a) * 0.17, 0.46, BZ + Math.sin(a) * 0.17, Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18);
  }
  put('metal_iron', new THREE.CylinderGeometry(0.26, 0.15, 0.16, 24, 1, true), BX, 0.98, BZ);
  put('metal_iron', new THREE.CylinderGeometry(0.15, 0.15, 0.02, 24), BX, 0.9, BZ);
  put('metal_iron', new THREE.TorusGeometry(0.26, 0.018, 8, 32), BX, 1.06, BZ, Math.PI / 2, 0, 0);
  put('dirt', new THREE.CylinderGeometry(0.23, 0.2, 0.05, 20), BX, 1.0, BZ);
  for (const [dx, dz, fw, fh] of [[0, 0, 0.3, 0.52], [0.1, 0.06, 0.22, 0.4], [-0.1, -0.04, 0.2, 0.36], [0.03, -0.11, 0.17, 0.3], [-0.06, 0.1, 0.16, 0.27]]) {
    flames.push(single('emissive_flame', flameGeo(fw, fh), BX + dx, 1.0, BZ + dz, { cast: false, receive: false }));
  }

  // small statue urn at the north end (curved triplanar)
  const urnPts = [[0, 0], [0.2, 0], [0.22, 0.05], [0.15, 0.12], [0.14, 0.2], [0.24, 0.42], [0.27, 0.62], [0.2, 0.82], [0.13, 0.9], [0.17, 0.97], [0.0, 0.99]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  put('stone_trim', new THREE.BoxGeometry(0.7, 0.9, 0.7), 6.6, 0.45, 8.9);
  put('stone_statue', new THREE.LatheGeometry(urnPts, 40), 6.6, 0.9, 8.9, 0, 0, 0, 1.3, 1.3, 1.3);

  // ------------------------------------------------------- floor sampler
  box('stone_cobble', -2.2, -0.3, -9.4, 0.5, 0.006, -6.8);
  box('stone_trim', 0.5, -0.3, -9.4, 0.62, 0.08, -4.5);                       // kerb between beds
  box('dirt', 0.62, -0.3, -9.4, 3.0, 0.03, -6.8);
  const blob = (cx, cz, r, seed, n = 120) => {
    const sh = new THREE.Shape();
    const br = rngFor('blob:' + seed);
    const a = [br.next() * 6.28, br.next() * 6.28, br.next() * 6.28, br.next() * 6.28, br.next() * 6.28];
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      // ragged outline (the shader breaks the edge up further from the grime map)
      const rr = r * (1 + 0.16 * Math.sin(t * 3 + a[0]) + 0.09 * Math.sin(t * 5 + a[1]) + 0.06 * Math.sin(t * 9 + a[2]) + 0.04 * Math.sin(t * 17 + a[3]) + 0.025 * Math.sin(t * 31 + a[4]));
      const x = cx + Math.cos(t) * rr, y = -(cz + Math.sin(t) * rr);
      if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
    }
    const g = new THREE.ShapeGeometry(sh, 2);
    g.rotateX(-Math.PI / 2);
    return g;
  };
  put('grass', blob(1.75, -8.1, 0.95, 'g1'), 0, 0.036, 0);
  put('grass', blob(2.55, -7.35, 0.45, 'g2'), 0, 0.037, 0);
  put('moss', blob(1.0, -7.3, 0.38, 'm1'), 0, 0.034, 0);
  // water basin
  box('stone_trim', -2.2, 0, -6.8, 0.5, 0.26, -6.6);
  box('stone_trim', -2.2, 0, -4.7, 0.5, 0.26, -4.5);
  box('stone_trim', -2.2, 0, -6.6, -2.0, 0.26, -4.7);
  box('stone_trim', 0.3, 0, -6.6, 0.5, 0.26, -4.7);
  single('water', new THREE.PlaneGeometry(2.3, 1.9), -0.85, 0.19, -5.65, { rx: -Math.PI / 2, cast: false });
  // plank platform
  box('wood_floor_plank', 0.62, -0.3, -6.8, 3.0, 0.05, -4.5);

  // ---------------------------------------------------------- merge + add
  for (const [name, geos] of parts) {
    const g = mergeGeometries(geos, false);
    for (const x of geos) x.dispose();
    const m = new THREE.Mesh(g, M.get(name));
    m.name = 'showcase:' + name;
    m.castShadow = true; m.receiveShadow = true;
    root.add(m);
  }
  root.updateMatrixWorld(true);
  ctx.render.scene.add(root);

  // flames face the camera (yaw only)
  const camPos = new THREE.Vector3(), fp = new THREE.Vector3();
  for (const f of flames) {
    f.onBeforeRender = (renderer, scene, camera) => {
      camera.getWorldPosition(camPos);
      f.getWorldPosition(fp);
      f.rotation.set(0, Math.atan2(camPos.x - fp.x, camPos.z - fp.z), 0);
      f.updateMatrixWorld(true);
      f.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, f.matrixWorld);
      f.normalMatrix.getNormalMatrix(f.modelViewMatrix);
    };
  }

  // world grime map for the gallery: soot over the torch, junction dirt along
  // the walls / pedestals / kerbs, a worn path from the lookout to the desk
  M.grime?.fillShowcase?.({
    origin: O,
    torches: [{ x: TX - 0.06, y: 2.64, z: TZ }],
    walls: [[WX, -10, WX + WT, 10], [-7, 10, 8.3, 10.8], [-7, -10.45, 7.5, -9.95], [3.47, -5.75, 3.93, 5.75], [1.88, -3.45, 2.32, 3.45],
      [6.1, -6.4, 7.5, -2.3], [0.5, -9.4, 0.62, -4.5], [6.25, 8.55, 6.95, 9.25]],
    paths: [[-6.5, 0.6, 3.2, 0.2, 0.75], [3.2, 0.2, 6.2, -4.0, 0.6], [-2.0, 0.4, -1.2, -6.4, 0.55]],
    lawn: root.children.filter((o) => o.name === 'showcase:grass' || o.name === 'showcase:moss'),
  });

  // floor collider so the player can stand anywhere in the gallery
  ctx.physics?.addBox?.(new THREE.Vector3(O.x - 7, -0.3, O.z - 10), new THREE.Vector3(O.x + 10, 0, O.z + 10), 'stone');

  const w = (x, y, z) => new THREE.Vector3(O.x + x, O.y + y, O.z + z);
  const sc = {
    root, origin: O.clone(), flames,
    center: w(3.2, 0, -1.5),
    lights: {
      torch: { pos: w(TX - 0.2, 2.75, TZ), color: 0xff9a4a, intensity: 7.5, distance: 14 },
      candles: { pos: w(DX - 0.15, DY + 0.32, DZ + 0.74), color: 0xffb066, intensity: 0.9, distance: 4 },
      arcane: { pos: w(DX - 0.12, DY + 0.18, DZ + 0.52), color: 0x7fb6ff, intensity: 0.5, distance: 3 },
      brazier: { pos: w(0.6, 1.45, -3.3), color: 0xff9548, intensity: 7, distance: 13 },
    },
    world: w,
  };
  ctx._matShowcase = sc;
  return sc;
}
