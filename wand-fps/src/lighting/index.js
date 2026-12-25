// OWNER: lighting. Night lighting of the castle (ARCHITECTURE §3.lighting).
//
//   moon        DirectionalLight, cool blue-silver key; ONE 4096-class shadow
//               map fitted to the whole castle in light space (stable, no
//               shimmer, covers courtyard -> library apse), PCF, tuned bias.
//   heroes      fixed real lights on the most important fixtures (braziers,
//               key chandeliers, altar candles, scriptorium) + 2 shadow spots
//               (centre nave chandelier, escape-passage torch) + a mood light
//               (ritual) + the flash pool. Count fixed at boot (R3).
//   lgrid       every other fixture (candles, torches, sconces, lanterns,
//               windows…) baked at boot into a 3D irradiance grid with
//               occlusion, sky visibility and bounce; applied to ALL lit
//               materials by a global shader chunk (chunk.js, bake.js).
//   glass       stained-glass moon filter + volumetric moon shafts (glass.js).
//   env         procedural night sky PMREM → scene.environment (env.js);
//               interiors are occluded by the grid's sky visibility.
//   halos       glow sprites on every flame fixture (halos.js).
//
// Public API (beyond the contract): see NOTES.md.
import * as THREE from 'three';
import { LG, SharedData3DTexture, SharedDataTexture, installLightingChunks, installDuelChunks } from './chunk.js';
import { Occupancy, makeGrid, bakeFixtures, bakeCoarse, diffuse, sampleVec, sampleScalar, insideGrid } from './bake.js';
import { createEnvironment } from './env.js';
import { buildGlassMap, buildShafts, noiseVolume, toHalf } from './glass.js';
import { createHalos } from './halos.js';
import { FIX, HERO_POINTS as ALL_POINTS, HERO_SPOTS as ALL_SPOTS, RITUAL, FLASH_POOL, MOODS, chandelierScale } from './fixtures.js';
import { inDuelBoot, DUEL_GRID, DUEL_FILLS } from '../duel/arena/boot.js';
import { stage } from '../duel/arena/loading.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// grid domain (m): the whole castle incl. bridge; y covers floors to vault springing
const CASTLE_GRID = { min: [-34, -1, -104], fineN: [136, 28, 328], coarseN: [68, 14, 164], occMax: [34, 39, 60] };
const FINE_CELL = [0.5, 1.0, 0.5];
const GLASS_SIZE = 2048;

// look constants (tuned on the env_* shots; post may rebalance exposure)
const MOON_COLOR = [0.58, 0.70, 1.0];
const MOON_I = 1.7;
const SKY_AMB = [0.22, 0.30, 0.55];
const BOUNCE_COL = [1.0, 0.58, 0.32];
const HALO_GAIN = 0.18;
const ZONE_FLOOR = { library: 0.012, gallery: 0.011, scriptorium: 0.012, cloister: 0.006, gatehouse: 0.004 };

/** Smooth 1D value noise in [-1, 1]. */
function vnoise(x) {
  const i = Math.floor(x), f = x - i;
  const h = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

export default function createLighting(ctx) {
  installLightingChunks();
  if (ctx.duelBoot) installDuelChunks();
  // (a duel boot bakes the one hall that exists, on the same lattice)
  const { min: GRID_MIN, fineN: FINE_N, coarseN: COARSE_N, occMax: OCC_MAX } = ctx.duelBoot ? DUEL_GRID : CASTLE_GRID;
  const { scene, renderer } = ctx.render;
  const gl = renderer.getContext();
  const max3D = gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) || 256;
  // fine grid along z needs 328 slices; fall back to 1 m cells if the device can't
  const fineN = FINE_N.slice(), fineCell = FINE_CELL.slice();
  if (max3D < fineN[2]) { fineN[2] = COARSE_N[2]; fineCell[2] = 1.0; }
  const fine = makeGrid(GRID_MIN, fineCell, fineN);
  const coarse = makeGrid(GRID_MIN, [1, 2, 1], COARSE_N);

  const mk3D = () => {
    const t = new SharedData3DTexture(new Uint16Array(fine.count * 4), fine.n[0], fine.n[1], fine.n[2]);
    t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
    t.unpackAlignment = 1; t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  };
  const gridA = mk3D(), gridB = mk3D();
  // outside-of-castle default for A.a (sky visibility) = 1
  for (let i = 3; i < gridA.image.data.length; i += 4) gridA.image.data[i] = toHalf(1);
  const glassTex = new SharedDataTexture(new Uint16Array(GLASS_SIZE * GLASS_SIZE * 4), GLASS_SIZE, GLASS_SIZE, THREE.RGBAFormat, THREE.HalfFloatType);
  glassTex.minFilter = glassTex.magFilter = THREE.LinearFilter;
  glassTex.wrapS = glassTex.wrapT = THREE.ClampToEdgeWrapping;
  glassTex.generateMipmaps = false;
  glassTex.needsUpdate = true;
  LG.lgGridA.value = gridA;
  LG.lgGridB.value = gridB;
  LG.lgGlass.value = glassTex;
  LG.lgMin.value.set(...GRID_MIN);
  LG.lgInv.value.set(1 / fine.size[0], 1 / fine.size[1], 1 / fine.size[2]);
  LG.lgSky.value.set(...SKY_AMB);
  LG.lgBounce.value.set(...BOUNCE_COL);
  LG.lgP1.value.set(0, 0.25, 1.0, 1.0);   // glass filter off until the map exists

  // ------------------------------------------------------------- moon
  const moonDir = (ctx.sky && ctx.sky.moonDirection) ? ctx.sky.moonDirection : v3(-0.35, 0.62, -0.7).normalize();
  const moonBase = new THREE.Color().setRGB(...MOON_COLOR);
  const moon = new THREE.DirectionalLight(moonBase.clone(), MOON_I);
  moon.name = 'lighting:moon';
  moon.castShadow = true;
  moon.shadow.mapSize.set(4096, 4096);
  moon.shadow.bias = -0.00012;
  moon.shadow.normalBias = 0.035;
  moon.shadow.radius = 2.2;
  scene.add(moon, moon.target);

  // ------------------------------------------------------------- fixed real lights
  // (a duel boot leaves out the lights of the regions it does not build)
  const HERO_POINTS = ctx.duelBoot ? ALL_POINTS.filter((h) => inDuelBoot(h.key)) : ALL_POINTS;
  const HERO_SPOTS = ctx.duelBoot ? ALL_SPOTS.filter((h) => inDuelBoot(h.key)) : ALL_SPOTS;
  const heroes = [];
  for (const h of HERO_POINTS) {
    const l = new THREE.PointLight(0xffffff, 0, 10, 2);
    l.name = 'lighting:' + h.key;
    scene.add(l);
    heroes.push({ def: h, light: l, kind: 'point', base: null, pos: v3(0, -500, 0), phase: [0, 0, 0] });
  }
  for (const h of HERO_SPOTS) {
    const l = new THREE.SpotLight(0xffffff, 0, 20, THREE.MathUtils.degToRad(h.angle), h.penumbra, 2);
    l.name = 'lighting:' + h.key;
    l.castShadow = true;
    l.shadow.mapSize.set(1024, 1024);
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.025;
    l.shadow.radius = 2.5;
    l.shadow.camera.near = 0.25;
    scene.add(l, l.target);
    heroes.push({ def: h, light: l, kind: 'spot', base: null, pos: v3(0, -500, 0), phase: [0, 0, 0] });
  }
  const ritual = new THREE.PointLight(new THREE.Color().setRGB(...RITUAL.color), 0, RITUAL.range, 2);
  ritual.name = 'lighting:ritual';
  ritual.position.set(...RITUAL.near);
  if (!ctx.duelBoot) scene.add(ritual);      // (always dark in a duel: not worth a light in every shader)

  const pool = [];
  for (let i = 0; i < FLASH_POOL; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 8, 2);
    l.name = 'lighting:flash' + i;
    l.position.set(0, -500, 0);
    l.userData.ttl = 0; l.userData.life = 1; l.userData.peak = 0; l.userData.age = 0;
    scene.add(l); pool.push(l);
  }

  // ------------------------------------------------------------- state
  const moodNow = { fire: [1, 1, 1], fireGain: 1, moon: 1, amb: 1, ritual: 0, alarm: 0, glass: [1, 1, 1], flick: 1 };
  let moodName = 'night';
  let moodTarget = MOODS.night;
  const halosState = { items: [], colors: null, api: null };
  const cpu = { E: null, D: null, sky: null, bounce: null, moon: null, occ1: null };
  let glassInfo = null, shafts = null, env = null, glassEmisBase = null;
  let vmGrid = false;
  const stats = { heroLights: 0, bakedFixtures: 0, haloCount: 0, shafts: 0, rays: 0, glassCovered: 0, occupied: 0, grid: fine.n.slice() };

  // ------------------------------------------------------------- helpers
  function nearestAnchor(anchors, type, near, maxD = 3) {
    let best = null, bd = maxD;
    for (const a of anchors) {
      if (a.type !== type) continue;
      const d = Math.hypot(a.position.x - near[0], a.position.y - near[1], a.position.z - near[2]);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  function flamePos(a, def) {
    const p = a.position.clone();
    p.y += def.lift || 0;
    if (a.normal && def.out) p.addScaledVector(a.normal, def.out);
    return p;
  }

  function fixtureOf(a) {
    const base = FIX[a.type];
    if (!base) return null;
    const def = { ...base };
    if (a.type === 'chandelier') {
      const g = ctx.physics && ctx.physics.groundAt ? ctx.physics.groundAt(a.position.clone().add(v3(0, -0.5, 0)), 40) : null;
      const h = g ? a.position.y - g.point.y : 4.5;
      Object.assign(def, chandelierScale(h));
    }
    return def;
  }

  function staticMeshes() {
    const out = [];
    ctx.world.root.updateMatrixWorld(true);
    ctx.world.root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      if (o.name.startsWith('door:')) return;
      const mn = o.material && o.material.name;
      if (mn === 'glass_stained' || mn === 'glass_clear') return;
      out.push(o);
    });
    return out;
  }

  function buildOccupancy() {
    const occ = new Occupancy(GRID_MIN, OCC_MAX, 0.5);
    const p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3();
    const I = new THREE.Matrix4();
    for (const m of staticMeshes()) {
      const pos = m.geometry.attributes.position;
      const idx = m.geometry.index;
      const mw = m.matrixWorld;
      const identity = mw.equals(I);
      const n = idx ? idx.count : pos.count;
      const a = pos.array;
      for (let i = 0; i < n; i += 3) {
        const i0 = idx ? idx.array[i] : i, i1 = idx ? idx.array[i + 1] : i + 1, i2 = idx ? idx.array[i + 2] : i + 2;
        p.set(a[i0 * 3], a[i0 * 3 + 1], a[i0 * 3 + 2]); q.set(a[i1 * 3], a[i1 * 3 + 1], a[i1 * 3 + 2]); r.set(a[i2 * 3], a[i2 * 3 + 1], a[i2 * 3 + 2]);
        if (!identity) { p.applyMatrix4(mw); q.applyMatrix4(mw); r.applyMatrix4(mw); }
        occ.triangle(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
      }
    }
    return occ;
  }

  /** March along dir until the first occupied voxel after leaving the start (m). */
  function marchHit(occ, o, dir, maxLen) {
    let left = false;
    for (let t = 0; t < maxLen; t += 0.2) {
      const s = occ.solidAt(o.x + dir.x * t, o.y + dir.y * t, o.z + dir.z * t);
      if (!s) left = true;
      else if (left) return t;
    }
    return maxLen;
  }

  // ------------------------------------------------------------- boot work
  function setupFixtures() {
    const anchors = ctx.world ? ctx.world.lightAnchors : [];
    const used = new Set();
    const realBake = [];      // real lights for the bounce source
    const bake = [];
    const flick = ctx.rng('lighting:flicker');
    for (const h of heroes) {
      const d = h.def;
      const a = nearestAnchor(anchors, d.type, d.near, d.merge || 3);
      let pos, def;
      if (!a) { h.light.intensity = 0; h.base = null; continue; }
      def = fixtureOf(a);
      if (d.merge) {
        const group = anchors.filter((b) => b.type === d.type && Math.hypot(b.position.x - d.near[0], b.position.y - d.near[1], b.position.z - d.near[2]) < d.merge);
        pos = v3(0, 0, 0);
        for (const b of group) { pos.add(flamePos(b, def)); used.add(b); }
        pos.multiplyScalar(1 / group.length);
        def = { ...def, cd: def.cd * group.length * 0.75, range: def.range * 1.6 };
      } else {
        pos = flamePos(a, def);
        used.add(a);
      }
      h.anchor = a;
      if (h.kind === 'spot') {
        pos.y -= d.drop || 0;
        if (a.normal && d.out) pos.addScaledVector(a.normal, d.out - (def.out || 0));
        let dir;
        if (d.dir) dir = v3(...d.dir);
        else dir = a.normal.clone().multiplyScalar(d.dirOut).add(v3(0, d.dirDown, 0));
        dir.normalize();
        h.light.position.copy(pos);
        h.light.target.position.copy(pos).add(dir);
        h.light.target.updateMatrixWorld(true);
        h.light.distance = def.range * 1.25;
        h.light.shadow.camera.far = h.light.distance;
        h.base = { cd: def.cd * (d.cdScale || 1), color: def.color, flick: def.flick, rate: def.rate };
        // complementary fill outside the cone (vault / wall above) stays baked, lobed away from the cone
        if (d.upFill) bake.push({ p: pos.toArray(), c: def.color.map((c) => c * def.cd * d.upFill), range: def.range, lobe: [-dir.x, -dir.y, -dir.z], skipEnd: 0.6 });
      } else {
        h.light.position.copy(pos);
        h.light.distance = def.range;
        h.base = { cd: def.cd, color: def.color, flick: def.flick, rate: def.rate };
      }
      h.pos.copy(pos);
      h.phase = [flick.float(0, 100), flick.float(0, 100), flick.float(0, 6.28)];
      realBake.push({ p: pos.toArray(), c: def.color.map((c) => c * h.base.cd), range: h.light.distance });
      stats.heroLights++;
    }
    // halos for every flame fixture; baked list for the rest
    const items = [];
    for (const a of anchors) {
      const def = fixtureOf(a);
      if (!def) continue;
      if (a.type === 'window') {
        if (!a.normal) continue;
        const p = a.position.clone().addScaledVector(a.normal, def.out);
        bake.push({ p: p.toArray(), c: def.color.map((c) => c * def.cd), range: def.range, lobe: a.normal.toArray(), skipEnd: 0.6 });
        continue;
      }
      const p = flamePos(a, def);
      items.push({ p: p.toArray(), size: def.halo, color: def.color, cd: def.cd, flick: def.flick, rate: def.rate, phase: [flick.float(0, 100), flick.float(0, 100)] });
      if (used.has(a)) continue;
      bake.push({ p: p.toArray(), c: def.color.map((c) => c * def.cd), range: def.range, skipEnd: a.normal ? 0.5 : 0.45 });
    }
    if (ctx.duelBoot) bake.push(...DUEL_FILLS);
    // ritual glow over the dais (dark at night; the instance count never changes)
    items.push({ p: RITUAL.near.slice(), size: RITUAL.halo, color: RITUAL.color, cd: RITUAL.cd, flick: 0, rate: 0, phase: [0, 0], ritual: true });
    stats.bakedFixtures = bake.length;
    stats.haloCount = items.length;
    halosState.items = items;
    halosState.colors = new Float32Array(Math.max(1, items.length) * 3);
    halosState.api = createHalos(items);
    scene.add(halosState.api.mesh);
    return { bake, realBake };
  }

  function bakeGrid({ bake, realBake }) {
    const occ = buildOccupancy();
    const occ1 = occ.pooled(2);
    cpu.occ1 = occ1;
    let occN = 0; for (let i = 0; i < occ.data.length; i++) occN += occ.data[i];
    stats.occupied = occN;
    const fx = bakeFixtures(occ, fine, bake);
    stats.rays = fx.rays;
    const md = [moonDir.x, moonDir.y, moonDir.z];
    const co = bakeCoarse(occ1, coarse, { moonDir: md, realLights: realBake, fineE: fx.E, fine });
    // solid coarse cells (both 1 m voxels of the 2 m cell occupied) block the diffusion
    const solid = new Uint8Array(coarse.count);
    for (let k = 0; k < coarse.n[2]; k++) for (let j = 0; j < coarse.n[1]; j++) for (let i = 0; i < coarse.n[0]; i++) {
      const o = i + coarse.n[0] * (j + coarse.n[1] * k);
      solid[o] = occ1.at(i, j * 2, k) && occ1.at(i, j * 2 + 1, k) ? 1 : 0;
    }
    const src = new Float32Array(coarse.count);
    for (let i = 0; i < coarse.count; i++) src[i] = solid[i] ? 0 : co.src[i] * 0.2;
    const bounce = diffuse(src, coarse, solid, 8);
    // upsample coarse -> fine, zone floors, pack
    const N = fine.count;
    const sky = new Float32Array(N), bnc = new Float32Array(N);
    const A = gridA.image.data, B = gridB.image.data;
    const E = fx.E, D = fx.D;
    const zp = v3(0, 0, 0);
    for (let k = 0; k < fine.n[2]; k++) {
      const z = fine.min[2] + (k + 0.5) * fine.cell[2];
      for (let j = 0; j < fine.n[1]; j++) {
        const y = fine.min[1] + (j + 0.5) * fine.cell[1];
        for (let i = 0; i < fine.n[0]; i++) {
          const x = fine.min[0] + (i + 0.5) * fine.cell[0];
          const o = i + fine.n[0] * (j + fine.n[1] * k);
          const s = sampleScalar(co.sky, coarse, x, y, z);
          zp.set(x, y, z);
          const zone = ctx.world ? ctx.world.getZone(zp) : null;
          const b = sampleScalar(bounce, coarse, x, y, z) + (ZONE_FLOOR[zone] || 0);
          sky[o] = s; bnc[o] = b;
          A[o * 4] = toHalf(E[o * 3]); A[o * 4 + 1] = toHalf(E[o * 3 + 1]); A[o * 4 + 2] = toHalf(E[o * 3 + 2]); A[o * 4 + 3] = toHalf(s);
          B[o * 4] = toHalf(D[o * 3]); B[o * 4 + 1] = toHalf(D[o * 3 + 1]); B[o * 4 + 2] = toHalf(D[o * 3 + 2]); B[o * 4 + 3] = toHalf(b);
        }
      }
    }
    gridA.needsUpdate = true; gridB.needsUpdate = true;
    cpu.E = E; cpu.D = D; cpu.sky = sky; cpu.bounce = bnc; cpu.moon = co.moon;
    return occ;
  }

  function setupGlass(occ) {
    const meshes = [];
    ctx.world.root.traverse((o) => {
      if (o.isMesh && o.material && o.material.name === 'glass_stained' && /\|(library|script)/.test(o.name)) meshes.push(o);
    });
    if (!meshes.length || !ctx.materials || !ctx.materials.textureSet) return;
    glassInfo = buildGlassMap(ctx, { moonDir, meshes, tex: glassTex, textureSet: ctx.materials.textureSet('glass_stained') });
    stats.glassCovered = glassInfo.covered;
    stats.glassExtent = glassInfo.extent.map((x) => +x.toFixed(1));
    LG.lgGlassMat.value.copy(glassInfo.matrix);
    LG.lgP1.value.x = 1;
    // window rectangles from the glass triangles nearest to each interior window anchor
    const f = glassInfo.f;
    const wins = ctx.world.lightAnchors.filter((a) => a.type === 'window' && a.normal && (a.zone === 'library' || a.zone === 'gallery' || a.zone === 'scriptorium'));
    const acc = new Map();
    const pa = new THREE.Vector3(), pb = new THREE.Vector3(), pc = new THREE.Vector3(), cen = new THREE.Vector3(), tmp = new THREE.Vector3();
    for (const m of meshes) {
      const pos = m.geometry.attributes.position.array, idx = m.geometry.index ? m.geometry.index.array : null;
      const n = idx ? idx.length : pos.length / 3;
      for (let i = 0; i < n; i += 3) {
        const i0 = idx ? idx[i] : i, i1 = idx ? idx[i + 1] : i + 1, i2 = idx ? idx[i + 2] : i + 2;
        pa.fromArray(pos, i0 * 3).applyMatrix4(m.matrixWorld); pb.fromArray(pos, i1 * 3).applyMatrix4(m.matrixWorld); pc.fromArray(pos, i2 * 3).applyMatrix4(m.matrixWorld);
        cen.copy(pa).add(pb).add(pc).multiplyScalar(1 / 3);
        let best = null, bd = 4.5;
        for (const w of wins) {
          const off = Math.abs(tmp.copy(cen).sub(w.position).dot(w.normal));
          if (off > 1.0) continue;
          const d = cen.distanceTo(w.position);
          if (d < bd) { bd = d; best = w; }
        }
        if (!best) continue;
        if (!acc.has(best)) acc.set(best, []);
        acc.get(best).push(pa.clone(), pb.clone(), pc.clone());
      }
    }
    const list = [];
    const Y = v3(0, 1, 0);
    for (const [w, pts] of acc) {
      const n = w.normal.clone().normalize();
      const enter = n.dot(f);
      if (enter < 0.12) continue;
      const rt = new THREE.Vector3().crossVectors(Y, n).normalize();
      let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity, dp = 0;
      for (const p of pts) {
        const d = p.clone().sub(w.position);
        const s = d.dot(rt), t = d.y;
        s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); dp += d.dot(n);
      }
      dp /= pts.length;
      if (s1 - s0 < 0.3 || t1 - t0 < 0.3) continue;
      const plane = w.position.clone().addScaledVector(n, dp + 0.12);
      const o = plane.clone().addScaledVector(rt, s0).addScaledVector(Y, t0);
      const a = rt.clone().multiplyScalar(s1 - s0), b = Y.clone().multiplyScalar(t1 - t0);
      const centre = plane.clone().addScaledVector(rt, (s0 + s1) / 2).addScaledVector(Y, (t0 + t1) / 2);
      const L = marchHit(occ, centre.clone().addScaledVector(f, 0.3), f, 48) + 0.6;
      list.push({ o, a, b, L, id: w.id });
    }
    if (list.length) {
      const noise = noiseVolume(32);
      const color = new THREE.Color();
      shafts = buildShafts({ windows: list, f, glassTex, glassMatrix: LG.lgGlassMat.value, noise, color });
      scene.add(shafts);
      stats.shafts = list.length;
      stats.shaftWindows = list.map((w) => `${w.id}:${w.L.toFixed(1)}`);
    }
  }

  function fitMoon() {
    // whole castle (minimap bounds + spires) in light space; pick the camera up that wastes least
    const mm = ctx.world && ctx.world.minimap ? ctx.world.minimap.bounds : { minX: -34, maxX: 34, minZ: -102, maxZ: 58 };
    const lo = v3(mm.minX - 2, -1.5, mm.minZ - 3), hi = v3(mm.maxX + 2, 56, mm.maxZ + 2);
    const centre = lo.clone().add(hi).multiplyScalar(0.5);
    const dist = 150;
    moon.position.copy(centre).addScaledVector(moonDir, dist);
    moon.target.position.copy(centre);
    moon.updateMatrixWorld(true); moon.target.updateMatrixWorld(true);
    const cam = moon.shadow.camera;
    let best = null;
    for (const up of [v3(0, 1, 0), v3(0, 0, -1), v3(1, 0, 0)]) {
      const c = new THREE.OrthographicCamera();
      c.up.copy(up); c.position.copy(moon.position); c.lookAt(centre); c.updateMatrixWorld(true);
      const inv = c.matrixWorldInverse;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < 8; i++) {
        const p = v3(i & 1 ? hi.x : lo.x, i & 2 ? hi.y : lo.y, i & 4 ? hi.z : lo.z).applyMatrix4(inv);
        x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
      }
      const area = Math.max(x1 - x0, y1 - y0);
      if (!best || area < best.area - 1e-3) best = { up, x0, x1, y0, y1, z0, z1, area };
    }
    cam.up.copy(best.up);
    Object.assign(cam, { left: best.x0, right: best.x1, bottom: best.y0, top: best.y1, near: Math.max(0.5, -best.z1 - 2), far: -best.z0 + 2 });
    cam.updateProjectionMatrix();
    const w = best.x1 - best.x0, h = best.y1 - best.y0;
    const big = 4096;
    const ms = w >= h ? [big, Math.max(1024, Math.ceil(big * h / w / 256) * 256)] : [Math.max(1024, Math.ceil(big * w / h / 256) * 256), big];
    moon.shadow.mapSize.set(ms[0], ms[1]);
    stats.moonShadow = { extent: [+w.toFixed(1), +h.toFixed(1)], map: ms, texelCm: [+(w / ms[0] * 100).toFixed(2), +(h / ms[1] * 100).toFixed(2)], depth: +(cam.far - cam.near).toFixed(1) };
  }

  // per-scene state for the global chunk (world vs viewmodel)
  const _remap = new THREE.Matrix4(), _inv = new THREE.Matrix4();
  function hookScenes() {
    const world = scene;
    const prevW = world.onBeforeRender;
    world.onBeforeRender = function (...args) {
      if (prevW) prevW.apply(this, args);
      LG.lgRemap.value.identity();
      LG.lgP0.value.w = 1;
      LG.lgP1.value.x = glassInfo ? 1 : 0;
    };
    const vm = ctx.render.viewmodel && ctx.render.viewmodel.scene;
    if (vm) {
      const prevV = vm.onBeforeRender;
      vm.onBeforeRender = function (r, s, camera, ...rest) {
        if (prevV) prevV.call(this, r, s, camera, ...rest);
        LG.lgP1.value.x = 0;
        if (vmGrid && camera) {
          camera.updateMatrixWorld();
          _inv.copy(camera.matrixWorld).invert();
          _remap.multiplyMatrices(ctx.render.camera.matrixWorld, _inv);
          LG.lgRemap.value.copy(_remap);
          LG.lgP0.value.w = 1;
        } else {
          LG.lgP0.value.w = 0;
        }
      };
    }
  }

  // ------------------------------------------------------------- runtime
  const _c = new THREE.Color();
  function flickerOf(base, phase, t, amp) {
    const r = base.rate || 1;
    const n = 0.55 * vnoise(t * 7.0 * r + phase[0]) + 0.3 * vnoise(t * 17.0 * r + phase[1]) + 0.15 * Math.sin(t * 31.0 * r + (phase[2] || 0));
    return Math.max(0.2, 1 + base.flick * amp * n);
  }

  function blendMood(dt) {
    const k = 1 - Math.exp(-dt / 0.9);
    const T = moodTarget;
    for (let i = 0; i < 3; i++) { moodNow.fire[i] += (T.fire[i] - moodNow.fire[i]) * k; moodNow.glass[i] += (T.glass[i] - moodNow.glass[i]) * k; }
    for (const key of ['fireGain', 'moon', 'amb', 'ritual', 'alarm', 'flick']) moodNow[key] += (T[key] - moodNow[key]) * k;
  }

  const api = {
    moon,
    hemi: null,
    pool,
    heroes,
    ritual,
    stats,
    fine, coarse,
    /** world shots: lighting consumes ctx.world.lightAnchors itself → no staging */
    usesWorldAnchors: true,
    get mood() { return moodName; },
    get moodState() { return moodNow; },
    get envMap() { return env ? env.texture : null; },
    get shafts() { return shafts; },
    get halos() { return halosState.api ? halosState.api.mesh : null; },

    /** Transient light (spell flash, impact). Reuses the fixed pool; never adds lights. */
    flash(position, color = 0xffffff, intensity = 4, distance = 8, duration = 0.15) {
      let l = null;
      for (const p of pool) if (p.userData.ttl <= 0) { l = p; break; }
      if (!l) {
        // steal the dimmest finite flash
        let bi = Infinity;
        for (const p of pool) { if (p.userData.life >= 1e8) continue; if (p.intensity < bi) { bi = p.intensity; l = p; } }
        if (!l) l = pool[0];
      }
      l.position.copy(position); l.color.set(color); l.distance = distance;
      l.userData.ttl = duration; l.userData.life = Math.max(duration, 1e-3); l.userData.peak = intensity; l.userData.age = 0;
      l.intensity = intensity;
      return l;
    },

    /**
     * Approximate lighting at a world point (viewmodel / FX matching).
     * keyDirection points TOWARD the key light. Fresh objects each call.
     */
    sampleAt(position) {
      const p = position;
      const fireC = [0, 0, 0], dir = [0, 0, 0];
      let sky = 1, bounce = 0, moonVis = 1;
      if (cpu.E && insideGrid(fine, p.x, p.y, p.z)) {
        sampleVec(cpu.E, 3, fine, p.x, p.y, p.z, fireC);
        const d = [0, 0, 0]; sampleVec(cpu.D, 3, fine, p.x, p.y, p.z, d);
        const w = lum(fireC[0], fireC[1], fireC[2]);
        dir[0] = d[0] * w; dir[1] = d[1] * w; dir[2] = d[2] * w;
        sky = sampleScalar(cpu.sky, fine, p.x, p.y, p.z);
        bounce = sampleScalar(cpu.bounce, fine, p.x, p.y, p.z);
        moonVis = sampleScalar(cpu.moon, coarse, p.x, p.y, p.z);
      }
      for (let i = 0; i < 3; i++) fireC[i] *= LG.lgFire.value.getComponent(i);
      const addLight = (l) => {
        if (!(l.intensity > 0)) return;
        const dx = l.position.x - p.x, dy = l.position.y - p.y, dz = l.position.z - p.z;
        const d = Math.hypot(dx, dy, dz);
        if (l.distance > 0 && d >= l.distance) return;
        const r = l.distance > 0 ? d / l.distance : 0;
        const w = (1 - r ** 4) ** 2 / Math.max(d * d, 0.25);
        if (cpu.occ1 && !cpu.occ1.clear(p.x, p.y, p.z, l.position.x, l.position.y, l.position.z, 0.4, 0.6)) return;
        const e = l.intensity * w;
        fireC[0] += l.color.r * e; fireC[1] += l.color.g * e; fireC[2] += l.color.b * e;
        const L = lum(l.color.r, l.color.g, l.color.b) * e / Math.max(d, 1e-3);
        dir[0] += dx * L; dir[1] += dy * L; dir[2] += dz * L;
      };
      for (const h of heroes) addLight(h.light);
      addLight(ritual);
      for (const l of pool) addLight(l);
      const skyF = Math.pow(Math.max(sky, 0), 0.6);   // same shaping as chunk.js
      const ambient = new THREE.Color(
        SKY_AMB[0] * skyF + BOUNCE_COL[0] * bounce,
        SKY_AMB[1] * skyF + BOUNCE_COL[1] * bounce,
        SKY_AMB[2] * skyF + BOUNCE_COL[2] * bounce,
      ).multiplyScalar(moodNow.amb);
      const ambI = Math.max(ambient.r, ambient.g, ambient.b);
      if (ambI > 0) ambient.multiplyScalar(1 / ambI);
      const moonLum = lum(moon.color.r, moon.color.g, moon.color.b) * moon.intensity * moonVis;
      const fireLum = lum(fireC[0], fireC[1], fireC[2]);
      let key, keyI, keyDir;
      if (fireLum > moonLum && fireLum > 1e-4) {
        const m = Math.max(fireC[0], fireC[1], fireC[2]);
        key = new THREE.Color(fireC[0] / m, fireC[1] / m, fireC[2] / m);
        keyI = m;
        keyDir = v3(dir[0], dir[1], dir[2]);
        if (keyDir.lengthSq() < 1e-8) keyDir.set(0, 1, 0);
        keyDir.normalize();
      } else {
        key = moon.color.clone();
        keyI = moon.intensity * moonVis;
        keyDir = moonDir.clone();
      }
      return { ambient, ambientIntensity: ambI, key, keyIntensity: keyI, keyDirection: keyDir, fire: new THREE.Color(fireC[0], fireC[1], fireC[2]), skyVisibility: sky, moonVisibility: moonVis };
    },

    /** 'night' | 'alarm' | 'ritual' — blends over ~2 s (sim time). */
    setMood(name) {
      if (!MOODS[name]) { console.warn(`lighting: unknown mood "${name}"`); return; }
      moodName = name; moodTarget = MOODS[name];
    },
    /** Jump to the current mood target (shots/tests). */
    snapMood() { blendMood(1e6); },

    /** Viewmodel scene samples the grid at the player's position (off by default). */
    setViewmodelGrid(on) { vmGrid = !!on; },

    /** Re-render the environment PMREM (e.g. after the sky changes the moon). */
    refreshEnvironment() {
      if (!env) return null;
      env.uniforms.uMoonDir.value.copy(moonDir);
      const t = env.refresh();
      scene.environment = t;
      return t;
    },

    async start() {
      await stage('light');
      const t = setupFixtures();
      const occ = bakeGrid(t);
      setupGlass(occ);
      fitMoon();
      const mc = (ctx.sky && ctx.sky.moonColor) ? ctx.sky.moonColor : moonBase;
      env = createEnvironment(ctx, { moonDir, moonColor: mc });
      scene.environment = env.texture;
      if (ctx.materials && ctx.materials.params) {
        const gp = ctx.materials.params('glass_stained');
        if (gp && gp.tpEmis) glassEmisBase = gp.tpEmis.value.clone();
      }
      hookScenes();
      ctx.events.on(ctx.EV.MISSION_STAGE, (e) => {
        const map = { infiltrate: 'night', defend: 'ritual', escape: 'alarm' };
        if (e && map[e.id]) api.setMood(map[e.id]);
      });
      api.preRender(0);
    },

    update(dt) {
      blendMood(dt);
      for (const l of pool) {
        const u = l.userData;
        if (u.ttl > 0) {
          u.ttl -= dt; u.age += dt;
          if (u.life >= 1e8) { l.intensity = u.peak; continue; }
          const x = Math.min(1, u.age / u.life);
          const attack = Math.min(1, u.age / Math.min(0.03, u.life * 0.2) + 0.35);
          l.intensity = u.ttl > 0 ? u.peak * attack * (1 - x) * (1 - x) : 0;
        } else if (l.intensity !== 0) l.intensity = 0;
      }
    },

    preRender() {
      const t = ctx.time.t;
      const M = moodNow;
      const alarmPulse = 1 + 0.14 * M.alarm * Math.sin(t * Math.PI * 2 * 0.7);
      const fg = M.fireGain * alarmPulse;
      for (const h of heroes) {
        if (!h.base) continue;
        const f = flickerOf(h.base, h.phase, t, M.flick);
        h.light.intensity = h.base.cd * f * fg;
        h.light.color.setRGB(h.base.color[0] * M.fire[0], h.base.color[1] * M.fire[1], h.base.color[2] * M.fire[2]);
        if (h.kind === 'spot' && !ctx.duelBoot) {     // (a duel keeps its lamp still: the shadows of the hall are drawn once)
          // flame wander: the cone origin drifts a centimetre or two
          h.light.position.set(h.pos.x + 0.015 * vnoise(t * 3.1 + h.phase[0]), h.pos.y + 0.01 * vnoise(t * 2.3 + h.phase[1]), h.pos.z + 0.015 * vnoise(t * 2.7 + h.phase[0] * 0.5));
        }
      }
      const rp = M.ritual * (0.82 + 0.18 * Math.sin(t * 2.4) + 0.06 * vnoise(t * 5.0));
      ritual.intensity = RITUAL.cd * rp;
      moon.intensity = MOON_I * M.moon;
      LG.lgFire.value.set(M.fire[0] * fg, M.fire[1] * fg, M.fire[2] * fg);
      LG.lgP0.value.y = M.amb;
      if (halosState.api && halosState.items.length) {
        const cols = halosState.colors;
        const items = halosState.items;
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (it.ritual) {
            const k = 0.045 * Math.sqrt(it.cd) * rp;
            cols[i * 3] = it.color[0] * k; cols[i * 3 + 1] = it.color[1] * k; cols[i * 3 + 2] = it.color[2] * k;
            continue;
          }
          const f = flickerOf(it, it.phase, t, M.flick) * fg;
          const k = HALO_GAIN * Math.sqrt(it.cd) * f;
          cols[i * 3] = it.color[0] * M.fire[0] * k; cols[i * 3 + 1] = it.color[1] * M.fire[1] * k; cols[i * 3 + 2] = it.color[2] * M.fire[2] * k;
        }
        halosState.api.setColors(cols);
      }
      if (shafts) {
        shafts.material.uniforms.uTime.value = t;
        _c.copy(moon.color).multiplyScalar(moon.intensity);
        shafts.material.uniforms.uColor.value.copy(_c);
      }
      if (glassEmisBase && ctx.materials) {
        const gp = ctx.materials.params('glass_stained');
        gp.tpEmis.value.set(glassEmisBase.x * M.glass[0], glassEmisBase.y * M.glass[1], glassEmisBase.z * M.glass[2], glassEmisBase.w);
      }
    },
  };
  return api;
}
