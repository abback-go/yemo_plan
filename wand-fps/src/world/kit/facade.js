// OWNER: world. Facade composer: a run of bays along a Frame's local +x,
// front face at local z = 0 facing +z, wall body behind (z ∈ [-t, 0]).
// Composes wall panels with lancet openings, tracery inserts, sills, hood
// moulds, buttresses (set-offs + pinnacles), plinth / string courses,
// cornice with corbel table, crenellated or pierced parapet and a roof.
import { Part } from './mesher.js';
import {
  wallPanel, traceryWindow, hoodMould, buttress, parapet, balustrade, gableRoof, doorLeaf, archivolt,
  course, stringCourse, cornice, plinth, archY,
} from './gothic.js';

/**
 * W: world build context { mesh, solids, light(), prop() }.
 * spec: see fields below. Returns { bays } with computed x ranges.
 */
export function facade(W, f, spec) {
  const {
    L, H, t = 1.0, mat = 'stone_ashlar', trim = 'stone_trim', floors = [], courses = [], plinthH = 0.75,
    buttressSpec = { w: 0.9, stages: [[1.2, 5.5], [0.9, 5], [0.62, 4]], pinH: 3.4 }, buttressEnds = false,
    top = { cornice: true, parapet: 'crenel', ph: 1.3 }, roof = null, collide = true, surface = 'stone',
    glass = 'glass_stained', zone = null, sconces = null, yBase = 0,
  } = spec;
  let bays = spec.bays;
  if (!bays) {
    const n = Math.max(1, Math.round(L / (spec.bayW || 5)));
    bays = [];
    for (let i = 0; i < n; i++) bays.push({ x0: (L / n) * i, x1: (L / n) * (i + 1) });
  }
  const mesh = W.mesh;
  for (const b of bays) {
    const bw = b.x1 - b.x0, xc = bw / 2;
    const wins = [], doors = [];
    const kinds = b.floors || floors.map(() => true);
    floors.forEach((fl, i) => { if (kinds[i] && !(b.door && fl.sill < (b.door.hs + b.door.r + 0.4))) wins.push({ x: xc, y: fl.sill, w: fl.w, hs: fl.hs, r: fl.r, lights: fl.lights || 2 }); });
    if (b.extraWindows) for (const w of b.extraWindows) wins.push(w);
    if (b.door) doors.push({ x: xc + (b.door.dx || 0), w: b.door.w, hs: b.door.hs, r: b.door.r });
    const panel = wallPanel({ w: bw, h: H, t, mat, windows: wins.map(({ x, y, w, hs, r }) => ({ x, y, w, hs, r })), doors: doors.map(({ x, w, hs, r }) => ({ x, w, hs, r })) });
    mesh.place(panel, f.m(b.x0, yBase, -t / 2));
    // window dressing
    for (const w of wins) {
      if (w.blind) continue;
      mesh.place(traceryWindow({ w: w.w, hs: w.hs, r: w.r, lights: w.lights, glass }), f.m(b.x0 + w.x, yBase + w.y, -t * 0.55));
      mesh.place(hoodMould({ s: w.w, r: w.r, off: 0.12 }), f.m(b.x0 + w.x, yBase + w.y + w.hs, 0));
      const S = mesh.acc(trim);
      const sill = new Part(); sill.acc(trim).hexa([
        [-w.w / 2 - 0.16, -0.16, -0.05], [w.w / 2 + 0.16, -0.16, -0.05], [w.w / 2 + 0.16, -0.16, 0.12], [-w.w / 2 - 0.16, -0.16, 0.12],
        [-w.w / 2 - 0.16, 0.02, -t * 0.55], [w.w / 2 + 0.16, 0.02, -t * 0.55], [w.w / 2 + 0.16, -0.06, 0.12], [-w.w / 2 - 0.16, -0.06, 0.12]]);
      mesh.place(sill, f.m(b.x0 + w.x, yBase + w.y, 0));
      void S;
      if (W.windowAnchor && glass) W.windowAnchor(f, b.x0 + w.x, yBase + w.y + (w.hs + w.r) * 0.55, -t * 0.55, zone, w);
    }
    if (b.door) {
      const d = b.door, dx = b.x0 + xc + (d.dx || 0);
      mesh.place(archivolt({ s: d.w, r: d.r, orders: d.orders || 2, jamb: d.hs, step: 0.2, roll: 0.22, depth: 0.2 }), f.m(dx, yBase, 0.02));
      if (!d.open) {
        const leaf = doorLeaf({ W: d.w, HS: d.hs, R: d.r });
        mesh.place(leaf, f.m(dx - d.w / 2, yBase, -t * 0.6));
        mesh.place(leaf, f.m(dx + d.w / 2, yBase, -t * 0.6, 0, -1, 1, 1));
      }
      if (d.step !== false) {
        const step = new Part(); step.acc(trim).box(-d.w / 2 - 0.35, 0, -t * 0.6, d.w / 2 + 0.35, 0.16, 0.45);
        mesh.place(step, f.m(dx, yBase, 0));
        if (d.open) W.solids.fbox(f, dx - d.w / 2 - 0.35, yBase, -t * 0.6, dx + d.w / 2 + 0.35, yBase + 0.16, 0.45, surface, { nav: false });
      }
    }
    // colliders: wall body (split around open doors)
    if (collide) {
      if (b.door && d0open(b)) {
        const d = b.door, dx = xc + (d.dx || 0);
        const xl = b.x0 + dx - d.w / 2, xr = b.x0 + dx + d.w / 2;
        W.solids.fbox(f, b.x0, yBase, -t, xl, yBase + H, 0, surface);
        W.solids.fbox(f, xr, yBase, -t, b.x1, yBase + H, 0, surface);
        W.solids.fbox(f, xl, yBase + d.hs + d.r, -t, xr, yBase + H, 0, surface);
        W.solids.fbox(f, xl, yBase + d.hs + d.r * 0.55, -t, xl + d.w * 0.22, yBase + d.hs + d.r, 0, surface, { nav: false });
        W.solids.fbox(f, xr - d.w * 0.22, yBase + d.hs + d.r * 0.55, -t, xr, yBase + d.hs + d.r, 0, surface, { nav: false });
      } else W.solids.fbox(f, b.x0, yBase, -t, b.x1, yBase + H, 0, surface);
    }
    if (sconces && !b.noSconce) W.light('torch', f, b.x0 + bw * (b.door ? 0.12 : 0.5), yBase + sconces, 0.25, zone);
  }
  // buttresses
  if (buttressSpec) {
    const xs = new Set();
    bays.forEach((b, i) => { if (i > 0 || buttressEnds) xs.add(+b.x0.toFixed(3)); if (i === bays.length - 1 && buttressEnds) xs.add(+b.x1.toFixed(3)); });
    if (spec.buttressX) { xs.clear(); for (const x of spec.buttressX) xs.add(x); }
    const bp = buttress({ w: buttressSpec.w, stages: buttressSpec.stages, pinH: buttressSpec.pinH, mat, trim });
    for (const x of xs) {
      mesh.place(bp, f.m(x, yBase, 0));
      if (collide) W.solids.fbox(f, x - buttressSpec.w / 2, yBase, 0, x + buttressSpec.w / 2, yBase + buttressSpec.stages[0][1], buttressSpec.stages[0][0], surface, { cover: 'high', zone });
      if (W.onButtress) W.onButtress(f, x, yBase, buttressSpec, zone);
    }
  }
  // courses
  const C = mesh.acc(trim);
  const tmp = new Part(); const A = tmp.acc(trim);
  if (plinthH > 0) course(A, plinth(plinthH, 0.2), 0, L, 0);
  for (const y of courses) course(A, stringCourse(0.24, 0.17), 0, L, y);
  void C;
  if (top) {
    if (top.cornice) course(A, cornice(0.5, 0.36), 0, L, H - 0.5);
    mesh.place(tmp, f.m(0, yBase, 0));
    if (top.parapet === 'crenel') mesh.place(parapet({ len: L, h: top.ph || 1.3, t: 0.55, mat, trim, corbel: true }), f.m(0, yBase + H, -0.2));
    else if (top.parapet === 'pierced') mesh.place(balustrade({ len: L, h: top.ph || 1.1, t: 0.22, mat: trim }), f.m(0, yBase + H, -0.15));
    else if (top.parapet === 'solid') {
      const p = new Part(); p.acc(mat).box(0, 0, -0.5, L, top.ph || 1.0, 0.05); p.acc(trim).box(-0.02, top.ph || 1.0, -0.56, L + 0.02, (top.ph || 1.0) + 0.12, 0.1);
      mesh.place(p, f.m(0, yBase + H, 0));
    }
  } else mesh.place(tmp, f.m(0, yBase, 0));
  if (roof) mesh.place(gableRoof({ len: L + (roof.extend || 0) * 2, span: roof.depth, rh: roof.rh, over: roof.over ?? 0.2, cresting: roof.cresting !== false }), f.m(-(roof.extend || 0), yBase + H + (roof.dy ?? -0.3), -roof.depth / 2 - (roof.dz || 0)));
  return { bays };
}

function d0open(b) { return b.door && b.door.open; }

export { archY };
