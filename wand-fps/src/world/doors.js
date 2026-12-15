// OWNER: world. Moving doors: library_main (great double doors), library_west
// (escape door to the scriptorium passage) and gate_portcullis. Leaves use
// object-space material variants (materials.variant(name,{space:'object'}))
// so textures do not slide while they swing. Each door owns one static
// collider that is enabled while the door blocks the opening.
//
//   doors[id] = { id, open01, target, setOpen(v, instant=false), toggle(),
//                 position, normal, width, height, navRect, collider }
//   ('update' and 'all' are non-enumerable helpers)
// Event: 'world:door' { id, open:boolean, position } when a door starts moving.
import * as THREE from 'three';
import { Part } from './kit/mesher.js';
import { doorLeaf } from './kit/gothic.js';
import { FL, LIB, GATE } from './layout.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

function partToGroup(ctx, part, name) {
  const g = new THREE.Group(); g.name = name;
  for (const [mat, acc] of part.m) {
    if (!acc.ni) continue;
    const m = new THREE.Mesh(acc.toGeometry(), ctx.materials.variant(mat, { space: 'object' }));
    m.castShadow = true; m.receiveShadow = true; m.name = name + ':' + mat;
    g.add(m);
  }
  return g;
}

export function createDoors(W) {
  const { ctx, root } = W;
  const physics = ctx.physics;
  const doors = {};
  const list = [];

  function make({ id, position, normal, width, height, collider, navRect, apply, speed = 0.9, initial = 0 }) {
    const d = {
      id, open01: initial, target: initial, speed, position, normal, width, height, collider, navRect,
      setOpen(v, instant = false) {
        const t = Math.max(0, Math.min(1, +v));
        if (t !== d.target) ctx.events.emit('world:door', { id, open: t > 0.5, position: d.position.clone() });
        d.target = t;
        if (instant) { d.open01 = t; apply(d.open01); syncCollider(); }
      },
      toggle() { d.setOpen(d.target > 0.5 ? 0 : 1); },
      get isOpen() { return d.open01 >= 0.6; },
    };
    const syncCollider = () => physics.setEnabled(d.collider, d.open01 < (d.blockBelow ?? 0.85));
    d._apply = apply; d._sync = syncCollider;
    apply(initial); syncCollider();
    doors[id] = d; list.push(d);
    return d;
  }

  // ---------------------------------------------- library main doors (double)
  {
    const Wd = 3.4, HS = 3.4, R = 1.9, y0 = FL.lib, zh = -43.25;
    const leaf = doorLeaf({ W: Wd, HS, R, t: 0.14 });
    const L = partToGroup(ctx, leaf, 'door:library_main:L');
    const Rr = partToGroup(ctx, leaf, 'door:library_main:R');
    const pivL = new THREE.Group(), pivR = new THREE.Group();
    pivL.position.set(-Wd / 2, y0, zh); pivR.position.set(Wd / 2, y0, zh);
    pivL.add(L); pivR.add(Rr); Rr.scale.x = -1;
    root.add(pivL, pivR);
    const col = physics.addBox(v3(-Wd / 2, y0, zh - 0.12), v3(Wd / 2, y0 + HS + R, zh + 0.12), 'wood');
    make({
      id: 'library_main', position: v3(0, y0, -43), normal: v3(0, 0, 1), width: Wd, height: HS + R, collider: col,
      navRect: { min: [-Wd / 2, -44.0], max: [Wd / 2, -42.0] }, speed: 0.55,
      apply(o) {
        const a = o * 1.72;   // swing into the library (−z)
        pivL.rotation.y = a; pivR.rotation.y = -a;
        pivL.updateMatrixWorld(true); pivR.updateMatrixWorld(true);
      },
    });
  }
  // --------------------------------------------- library west door (double)
  {
    const Wd = 2.4, HS = 2.6, R = 1.3, y0 = FL.lib, xh = -16.15, zc = LIB.westDoorZ;
    const leaf = doorLeaf({ W: Wd, HS, R, t: 0.12 });
    const L = partToGroup(ctx, leaf, 'door:library_west:L');
    const Rr = partToGroup(ctx, leaf, 'door:library_west:R');
    const pivL = new THREE.Group(), pivR = new THREE.Group();
    // opening runs along z; leaf local +x must map to world +z (south→north handled by yaw)
    pivL.position.set(xh, y0, zc + Wd / 2); pivR.position.set(xh, y0, zc - Wd / 2);
    pivL.add(L); pivR.add(Rr); Rr.scale.x = -1;
    root.add(pivL, pivR);
    const col = physics.addBox(v3(xh - 0.1, y0, zc - Wd / 2), v3(xh + 0.1, y0 + HS + R, zc + Wd / 2), 'wood');
    make({
      id: 'library_west', position: v3(-16.3, y0, zc), normal: v3(-1, 0, 0), width: Wd, height: HS + R, collider: col,
      navRect: { min: [-17.2, zc - Wd / 2], max: [-15.4, zc + Wd / 2] }, speed: 0.8,
      apply(o) {
        const a = o * 1.6;   // swing into the library (+x)
        pivL.rotation.y = Math.PI / 2 - a; pivR.rotation.y = Math.PI / 2 + a;
        pivL.updateMatrixWorld(true); pivR.updateMatrixWorld(true);
      },
    });
  }
  // ------------------------------------------------------ gate portcullis
  {
    const gx = GATE.x, pz = GATE.z0 + 2.0, top = GATE.spring + GATE.rise + 1.0;
    const p = new Part();
    const Wd = p.acc('wood_dark'), I = p.acc('metal_iron');
    const H = 6.4;
    for (let x = -gx + 0.25; x <= gx - 0.2; x += 0.42) {
      Wd.box(x - 0.06, 0.42, -0.06, x + 0.06, H, 0.06);
      I.lathe([[0.065, 0], [0.065, 0.12], [0, 0.42]], 4, { cx: x, cy: 0, cz: 0, flat: true, phase: Math.PI / 4 });
    }
    for (let y = 0.7; y < H; y += 0.42) I.box(-gx + 0.05, y - 0.05, -0.08, gx - 0.05, y + 0.05, 0.08);
    const g = partToGroup(ctx, p, 'door:gate_portcullis');
    root.add(g);
    const raised = top - H + 0.3;   // bottom of the grid when open
    const col = physics.addBox(v3(-gx, 0, pz - 0.15), v3(gx, top, pz + 0.15), 'metal');
    const d = make({
      id: 'gate_portcullis', position: v3(0, 0, pz), normal: v3(0, 0, 1), width: gx * 2, height: top, collider: col,
      navRect: { min: [-gx, pz - 0.3], max: [gx, pz + 0.3] }, speed: 0.35, initial: 1,
      apply(o) { g.position.set(0, raised * o, pz); g.updateMatrixWorld(true); },
    });
    d.blockBelow = 0.35;
    d._sync();
  }

  function update(dt) {
    for (const d of list) {
      if (d.open01 === d.target) continue;
      const s = d.speed * dt;
      d.open01 = d.target > d.open01 ? Math.min(d.target, d.open01 + s) : Math.max(d.target, d.open01 - s);
      // ease the visual swing (smoothstep) but keep open01 linear for logic
      const e = d.open01 * d.open01 * (3 - 2 * d.open01);
      d._apply(e);
      d._sync();
    }
  }
  Object.defineProperty(doors, 'update', { value: update, enumerable: false });
  Object.defineProperty(doors, 'all', { value: doors, enumerable: false });
  return doors;
}
