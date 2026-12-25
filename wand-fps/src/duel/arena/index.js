// OWNER: duel/arena. The fighting floor: invisible walls that stop bodies and nothing else
// (collider.moveOnly: rays, sphere casts and line of sight pass through them), small helpers about
// the play space, and what makes the hall fast (optimize.js) and adjustable (quality.js).
import * as THREE from 'three';
import { ARENA } from './boot.js';
import { createOptimizer } from './optimize.js';
import { createQuality } from './quality.js';
import { createStone } from './stone.js';

const BODY = 0.34;                  // player capsule radius: the limits in ARENA are for the body's axis

export function createArena(ctx) {
  const P = ctx.physics;
  const y0 = ARENA.floorY - 0.5, y1 = ARENA.floorY + 16, T = 1.2;
  const x0 = ARENA.minX - BODY, x1 = ARENA.maxX + BODY, z0 = ARENA.minZ - BODY, z1 = ARENA.maxZ + BODY;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const walls = [
    P.addBox(V(x0 - T, y0, z0 - T), V(x0, y1, z1 + T), 'stone'),      // west arcade
    P.addBox(V(x1, y0, z0 - T), V(x1 + T, y1, z1 + T), 'stone'),      // east arcade
    P.addBox(V(x0 - T, y0, z0 - T), V(x1 + T, y1, z0), 'stone'),      // north: the dais
    P.addBox(V(x0 - T, y0, z1), V(x1 + T, y1, z1 + T), 'stone'),      // south: the doors
  ];
  for (const w of walls) { w.moveOnly = true; w.userData.duelWall = true; }

  const R = ctx.render;
  const optimizer = createOptimizer(ctx), quality = createQuality(ctx, optimizer), stone = createStone(ctx, optimizer);
  // the wands and old hands are switched off for good in this boot: without them in the scene their
  // shaders are never compiled. stop() puts them back.
  const shelved = [];
  function shelve() {
    const W = ctx.weapons, vm = R.viewmodel.scene;
    const out = [...W.viewmodel.rig.children, ...vm.children.filter((o) => o.name === 'vm:sprites'), ...R.scene.children.filter((o) => o.name === 'weapons:ward')];
    for (const o of out) if (!o.visible && !o.isLight) { shelved.push([o.parent, o]); o.parent.remove(o); }
  }
  R.beforePrewarm.push(() => {
    shelve();
    optimizer.build();
    stone.start();
    quality.start();
  });
  const draw = R.render;
  R.render = () => {
    optimizer.before(); quality.beginFrame();
    draw();
    quality.endFrame(); optimizer.after();
  };

  return {
    ...ARENA,
    walls, optimizer, quality, stone,
    stop() { for (const [p, o] of shelved.splice(0)) p.add(o); },
    /** Keep a point inside the play space (margin: extra distance from the edge). */
    clamp(p, margin = 0) {
      p.x = Math.min(ARENA.maxX - margin, Math.max(ARENA.minX + margin, p.x));
      p.z = Math.min(ARENA.maxZ - margin, Math.max(ARENA.minZ + margin, p.z));
      return p;
    },
    contains(p, margin = 0) {
      return p.x >= ARENA.minX + margin && p.x <= ARENA.maxX - margin && p.z >= ARENA.minZ + margin && p.z <= ARENA.maxZ - margin;
    },
    /** Free distance along a flat direction before the edge (Infinity-safe). */
    room(p, dx, dz) {
      const tx = dx > 1e-6 ? (ARENA.maxX - p.x) / dx : dx < -1e-6 ? (ARENA.minX - p.x) / dx : Infinity;
      const tz = dz > 1e-6 ? (ARENA.maxZ - p.z) / dz : dz < -1e-6 ? (ARENA.minZ - p.z) / dz : Infinity;
      return Math.max(0, Math.min(tx, tz));
    },
  };
}
