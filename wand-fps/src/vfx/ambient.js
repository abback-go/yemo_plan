// OWNER: vfx. Ambient particles, built once at start() from world/lighting
// data and then evaluated entirely on the GPU (LOOP flag: every particle
// respawns forever with a per-cycle jitter; no CPU work per frame):
//   - dust motes drifting inside the library moon shafts (lighting.shafts prisms)
//   - embers rising from the courtyard braziers (+ a few from torches/sconces)
//   - faint wisps and pale motes over the cloister garth
// One static pool (= one draw call, frustum culled by a manual bounding
// sphere) per group, all on the shared particle program.
import * as THREE from 'three';
import { CELL, CURVES } from './atlas.js';
import { F, Pool, quadGeometry } from './pool.js';

const CAP = { shafts: 900, fires: 520, garth: 260 };

export function createAmbient(ctx, core) {
  const R = ctx.rng('vfx:ambient');
  const scene = ctx.render.scene;
  const groups = {};
  for (const [name, cap] of Object.entries(CAP)) {
    const p = new Pool('amb:' + name, cap, quadGeometry(), core.particleMaterial('vfx:ambient:' + name, 0), 'static');
    p.mesh.renderOrder = 3;
    p.mesh.onBeforeRender = (renderer, sc, camera) => core.setOut(renderer, camera);
    p.mesh.frustumCulled = true;
    p.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -4000, 0), 1);
    scene.add(p.mesh);
    groups[name] = p;
  }
  const stats = { shafts: 0, fires: 0, garth: 0, shaftPrisms: 0, braziers: 0 };
  const _o = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _e = new THREE.Vector3(), _p = new THREE.Vector3();

  function bound(p, pts) {
    const box = new THREE.Box3();
    for (const v of pts) box.expandByPoint(v);
    if (box.isEmpty()) return;
    box.getBoundingSphere(p.geometry.boundingSphere);
    p.geometry.boundingSphere.radius += 2;
  }

  function buildShafts() {
    const P = groups.shafts;
    const L = ctx.lighting;
    const mesh = L && L.shafts;
    const pts = [];
    if (mesh && mesh.geometry && mesh.geometry.getAttribute('position')) {
      const pos = mesh.geometry.getAttribute('position');
      const prisms = Math.floor(pos.count / 8);
      stats.shaftPrisms = prisms;
      const per = Math.max(4, Math.min(40, Math.floor(P.cap / Math.max(1, prisms))));
      for (let i = 0; i < prisms; i++) {
        const b0 = i * 8;
        _o.fromBufferAttribute(pos, b0);
        _a.fromBufferAttribute(pos, b0 + 1).sub(_o);
        _b.fromBufferAttribute(pos, b0 + 2).sub(_o);
        _e.fromBufferAttribute(pos, b0 + 4).sub(_o);
        // shafts in the library / gallery only (dust in the moonbeams)
        _p.copy(_o).addScaledVector(_a, 0.5).addScaledVector(_b, 0.5).addScaledVector(_e, 0.5);
        const zone = ctx.world && ctx.world.getZone ? ctx.world.getZone(_p) : null;
        if (zone && zone !== 'library' && zone !== 'gallery' && zone !== 'scriptorium') continue;
        const len = _e.length();
        const n = Math.round(per * Math.min(1.6, Math.max(0.5, len / 8)));
        for (let k = 0; k < n; k++) {
          const w = P.begin(0);
          if (!w) break;
          // bias toward the lit far part of the beam (sqrt spreads along length)
          _p.copy(_o).addScaledVector(_a, R.float(0.08, 0.92)).addScaledVector(_b, R.float(0.08, 0.92)).addScaledVector(_e, Math.sqrt(R.float(0.02, 0.95)));
          pts.push(_p.clone());
          const life = R.float(6, 11);
          const s = R.float(0.012, 0.026);
          const br = R.float(1.0, 2.2);
          w.posV(_p).vel(R.float(-0.03, 0.03), R.float(-0.025, 0.02), R.float(-0.03, 0.03)).life(life).phys(0, 0, 0.035, 0.6)
            .size(s, s, 0, 0).col(0.55 * br, 0.66 * br, 0.9 * br, 0.9)
            .tex(CELL.mote, CURVES.loop, F.BILL | F.LOOP | F.TWINKLE, R.next()).axis(0.35, 0.35, 0.35, 0).extra(0, 1, 0, 0.4);
          // stagger the cycles
          P.arr[0][P.i * 4 + 3] = -R.float(0, life);
        }
      }
    }
    P.flush();
    bound(P, pts);
    stats.shafts = P.n;
  }

  function buildFires() {
    const P = groups.fires;
    const anchors = (ctx.world && ctx.world.lightAnchors) || [];
    const pts = [];
    const braziers = anchors.filter((a) => a.type === 'brazier');
    const small = anchors.filter((a) => a.type === 'torch' || a.type === 'sconce');
    stats.braziers = braziers.length;
    const emit = (a, count, o) => {
      for (let k = 0; k < count; k++) {
        const w = P.begin(0);
        if (!w) return;
        _p.copy(a.position); _p.y += o.y;
        pts.push(_p.clone());
        const life = R.float(o.life[0], o.life[1]);
        const s = R.float(o.size[0], o.size[1]);
        w.posV(_p).vel(R.float(-0.15, 0.15), R.float(o.up[0], o.up[1]), R.float(-0.15, 0.15)).life(life).phys(-0.35, 0.9, o.flow, 1.3)
          .size(s, s * 0.4, 0, 0).col(5.5, 1.9, 0.42, 1)
          .tex(CELL.ember, CURVES.emberLoop, F.BILL | F.LOOP | F.TWINKLE, R.next()).axis(o.box, 0.06, o.box, 0).extra(0, 1, 0, 0.3);
        P.arr[0][P.i * 4 + 3] = -R.float(0, life);
      }
    };
    for (const a of braziers) emit(a, 70, { y: 0.25, life: [1.6, 2.8], size: [0.012, 0.026], up: [0.5, 1.2], flow: 0.45, box: 0.4 });
    let budget = P.cap - P.n;
    const per = small.length ? Math.max(0, Math.min(8, Math.floor(budget / small.length))) : 0;
    for (const a of small) emit(a, per, { y: 0.12, life: [1.0, 1.8], size: [0.006, 0.013], up: [0.25, 0.6], flow: 0.3, box: 0.12 });
    P.flush();
    bound(P, pts);
    stats.fires = P.n;
  }

  function buildGarth() {
    const P = groups.garth;
    const zones = (ctx.world && ctx.world.zones) || [];
    const z = zones.find((q) => q.id === 'garth');
    if (!z || !z.min || !z.max) { P.flush(); return; }
    const pts = [];
    const ph = ctx.physics;
    const floorY = (x, zz) => {
      if (!ph || !ph.raycast) return 0;
      let h = null;
      try { h = ph.raycast(_p.set(x, 8, zz), _a.set(0, -1, 0), 20, { hitboxes: false }); } catch (e) { h = null; }
      return h ? h.point.y : 0;
    };
    const nW = 34, nM = 150;
    for (let k = 0; k < nW + nM; k++) {
      const w = P.begin(0);
      if (!w) break;
      const x = R.float(z.min.x + 0.8, z.max.x - 0.8), zz = R.float(z.min.z + 0.8, z.max.z - 0.8);
      const wisp = k < nW;
      const y = floorY(x, zz) + (wisp ? R.float(0.15, 0.9) : R.float(0.3, 2.2));
      _p.set(x, y, zz);
      pts.push(_p.clone());
      const life = wisp ? R.float(7, 12) : R.float(4, 8);
      if (wisp) {
        const s = R.float(0.35, 0.7);
        w.posV(_p).vel(R.float(-0.08, 0.08), R.float(0, 0.04), R.float(-0.08, 0.08)).life(life).phys(0, 0.2, 0.18, 0.35)
          .size(s, s * 1.4, R.float(0, 6), R.float(-0.15, 0.15)).col(0.11, 0.17, 0.2, 0.8)
          .tex(CELL.wisp, CURVES.loop, F.BILL | F.LOOP, R.next()).axis(1.2, 0.3, 1.2, 0).extra(0, 1, 0, 0.8);
      } else {
        const s = R.float(0.006, 0.012);
        w.posV(_p).vel(R.float(-0.1, 0.1), R.float(-0.03, 0.06), R.float(-0.1, 0.1)).life(life).phys(0, 0.3, 0.12, 0.5)
          .size(s, s, 0, 0).col(0.9, 1.4, 0.75, 1)
          .tex(CELL.mote, CURVES.loop, F.BILL | F.LOOP | F.TWINKLE, R.next()).axis(1.0, 0.6, 1.0, 0).extra(0, 1, 0, 0.4);
      }
      P.arr[0][P.i * 4 + 3] = -R.float(0, life);
    }
    P.flush();
    bound(P, pts);
    stats.garth = P.n;
  }

  function start() {
    for (const p of Object.values(groups)) { p.clear(); p.n = 0; }
    try { buildShafts(); } catch (e) { console.error('[vfx] ambient shafts', e); }
    try { buildFires(); } catch (e) { console.error('[vfx] ambient fires', e); }
    try { buildGarth(); } catch (e) { console.error('[vfx] ambient garth', e); }
    for (const p of Object.values(groups)) p.mesh.visible = p.n > 0;
  }
  function setEnabled(on) { for (const p of Object.values(groups)) p.mesh.visible = on && p.n > 0; }

  return { start, setEnabled, groups, stats };
}
