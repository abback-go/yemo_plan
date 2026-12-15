// OWNER: weapons. Private moonlit casting range ("사격장") far from the level
// (around x = -900) for weapon shots and playtests. Built on demand in
// setup() (before prewarm) from catalogue materials, merged per material.
// The lane runs along +Z (player yaw = PI), so the moon (from -Z, upper
// left) lights the targets from behind the shooter. No lights are added.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildEnvironment } from './viewmodel.js';

export const RANGE_ORIGIN = new THREE.Vector3(-900, 0, 0);
const O = RANGE_ORIGIN;
const v3 = (x, y, z) => new THREE.Vector3(O.x + x, O.y + y, O.z + z);

/** Named spots: feet positions + yaw/pitch. */
export const RANGE_SPOTS = {
  lane: { pos: v3(0, 0, 0), yaw: Math.PI, pitch: -0.035 },
  laneLeft: { pos: v3(-2.2, 0, 3), yaw: Math.PI - 0.12, pitch: -0.03 },
  close: { pos: v3(0.6, 0, 8.5), yaw: Math.PI - 0.05, pitch: -0.05 },
};
/** Target facts (world space) used by playtests. */
export const RANGE_FACTS = {
  wallZ: O.z + 44,
  boardZ: O.z + 26,
  dummies: [v3(-2.5, 0, 14), v3(0, 0, 18), v3(2.6, 0, 14)],
};

function boxGeo(cx, cy, cz, sx, sy, sz, uv = 0.5) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  const a = g.getAttribute('uv');
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; a.setXY(i, a.getX(i) * dims[f][0] * uv, a.getY(i) * dims[f][1] * uv); }
  g.translate(O.x + cx, O.y + cy, O.z + cz);
  return g;
}
const strip = (g) => { const x = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(k)) x.deleteAttribute(k); return x; };

/** Build (once) and return { root, center }. */
export function buildRange(ctx) {
  if (ctx.__weaponsRange) return ctx.__weaponsRange;
  const phys = ctx.physics;
  const parts = new Map();
  const add = (mat, g) => { if (!parts.has(mat)) parts.set(mat, []); parts.get(mat).push(strip(g)); };
  const solid = (mat, surface, cx, cy, cz, sx, sy, sz) => {
    add(mat, boxGeo(cx, cy, cz, sx, sy, sz));
    phys.addBox(v3(cx - sx / 2, cy - sy / 2, cz - sz / 2), v3(cx + sx / 2, cy + sy / 2, cz + sz / 2), surface);
  };
  // floor + side walls + back wall
  solid('stone_floor_flag', 'stone', 0, -0.25, 18, 18, 0.5, 56);
  solid('stone_ashlar', 'stone', -8.3, 2.2, 18, 0.6, 4.4, 56);
  solid('stone_ashlar', 'stone', 8.3, 2.2, 18, 0.6, 4.4, 56);
  solid('stone_ashlar_dark', 'stone', 0, 3.0, 45, 17.2, 6, 1.2);
  solid('stone_ashlar_dark', 'stone', 0, 2.5, -9.5, 17.2, 5, 1);
  add('stone_trim', boxGeo(-8.0, 4.5, 18, 1.2, 0.3, 56));
  add('stone_trim', boxGeo(8.0, 4.5, 18, 1.2, 0.3, 56));
  add('stone_trim', boxGeo(0, 6.1, 44.3, 17.6, 0.4, 0.6));
  // lane edging (low kerbs) and a firing line plinth
  add('stone_trim', boxGeo(-3.6, 0.06, 20, 0.25, 0.12, 44));
  add('stone_trim', boxGeo(3.6, 0.06, 20, 0.25, 0.12, 44));
  add('stone_trim', boxGeo(0, 0.04, 1.6, 7, 0.08, 0.3));
  // colonnades: columns with plinths and capitals
  for (let i = 0; i < 9; i++) {
    const z = -4 + i * 5.5;
    for (const sx of [-1, 1]) {
      const x = sx * 7.2;
      const c = new THREE.CylinderGeometry(0.28, 0.32, 3.6, 20, 1);
      c.translate(O.x + x, 0.15 + 1.8, O.z + z);
      add('stone_column', c);
      add('stone_trim', boxGeo(x, 0.08, z, 0.9, 0.16, 0.9));
      add('stone_trim', boxGeo(x, 3.85, z, 0.86, 0.22, 0.86));
      phys.addBox(v3(x - 0.33, 0, z - 0.33), v3(x + 0.33, 3.9, z + 0.33), 'stone');
    }
  }
  // practice dummies (post + crossbar + padded torso + head)
  for (const p of RANGE_FACTS.dummies) {
    const x = p.x - O.x, z = p.z - O.z;
    solid('wood_dark', 'wood', x, 0.8, z, 0.12, 1.6, 0.12);
    add('wood_dark', boxGeo(x, 1.38, z, 0.9, 0.09, 0.09));
    const t = new THREE.CylinderGeometry(0.22, 0.26, 0.62, 18, 1); t.translate(p.x, 1.22, p.z); add('fabric_banner_lantern', t);
    const h = new THREE.SphereGeometry(0.14, 18, 12); h.translate(p.x, 1.72, p.z); add('leather_book', h);
    phys.addBox(v3(x - 0.26, 0.9, z - 0.26), v3(x + 0.26, 1.86, z + 0.26), 'cloth');
  }
  // round target boards on trestles
  for (const [x, z, r] of [[-4.6, 26, 0.7], [0, 30, 0.85], [4.6, 26, 0.7], [-1.8, 38, 0.6], [2.2, 38, 0.6]]) {
    const d = new THREE.CylinderGeometry(r, r, 0.1, 40, 1); d.rotateX(Math.PI / 2); d.translate(O.x + x, 1.35, O.z + z); add('wood_oak_carved', d);
    for (const k of [0.92, 0.6, 0.3]) { const ring = new THREE.TorusGeometry(r * k, 0.022, 6, 40); ring.translate(O.x + x, 1.35, O.z + z - 0.06); add('metal_brass', ring); }
    const eye = new THREE.CircleGeometry(r * 0.12, 24); eye.rotateY(Math.PI); eye.translate(O.x + x, 1.35, O.z + z - 0.061); add('emissive_arcane', eye);
    add('wood_dark', boxGeo(x - r * 0.6, 0.6, z + 0.12, 0.08, 1.2, 0.08));
    add('wood_dark', boxGeo(x + r * 0.6, 0.6, z + 0.12, 0.08, 1.2, 0.08));
    phys.addBox(v3(x - r, 1.35 - r, z - 0.05), v3(x + r, 1.35 + r, z + 0.05), 'wood');
  }
  // braziers along the lane (emissive coals + flame tongues; light comes from the moon)
  for (const [x, z] of [[-5.4, 5], [5.4, 5], [-5.4, 21], [5.4, 21], [-5.4, 36], [5.4, 36]]) {
    const bowl = new THREE.LatheGeometry([new THREE.Vector2(0.05, 0), new THREE.Vector2(0.34, 0.05), new THREE.Vector2(0.42, 0.28), new THREE.Vector2(0.38, 0.3), new THREE.Vector2(0.3, 0.1), new THREE.Vector2(0.0, 0.08)], 20);
    bowl.translate(O.x + x, 0.95, O.z + z); add('metal_iron', bowl);
    const leg = new THREE.CylinderGeometry(0.05, 0.09, 0.95, 10); leg.translate(O.x + x, 0.475, O.z + z); add('metal_iron', leg);
    const coal = new THREE.SphereGeometry(0.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2); coal.scale(1, 0.4, 1); coal.translate(O.x + x, 1.16, O.z + z); add('emissive_flame', coal);
    for (let k = 0; k < 3; k++) {
      const f = new THREE.ConeGeometry(0.13 - k * 0.025, 0.55 - k * 0.1, 8, 1); f.translate(O.x + x + (k - 1) * 0.1, 1.42 - k * 0.04, O.z + z + ((k * 7) % 3 - 1) * 0.08); add('emissive_flame', f);
    }
    phys.addBox(v3(x - 0.42, 0, z - 0.42), v3(x + 0.42, 1.25, z + 0.42), 'metal');
  }
  // banners on the back wall
  for (const [x, mat] of [[-5.2, 'fabric_banner_lantern'], [5.2, 'fabric_banner_thorn'], [0, 'fabric_banner_deep']]) {
    add(mat, boxGeo(x, 3.7, 44.32, 1.5, 3.2, 0.04));
    add('metal_brass', boxGeo(x, 5.36, 44.3, 1.8, 0.07, 0.07));
  }
  const root = new THREE.Group(); root.name = 'weapons:range';
  for (const [mat, list] of parts) {
    const g = mergeGeometries(list, false);
    const m = new THREE.Mesh(g, ctx.materials.get(mat));
    m.name = 'range:' + mat;
    m.castShadow = true; m.receiveShadow = true;
    root.add(m);
  }
  ctx.render.scene.add(root);
  const center = v3(0, 0, 18);
  ctx.__weaponsRange = { root, center };
  return ctx.__weaponsRange;
}

/** Light the range: moon shadow frustum on the lane + night environment when none exists. */
export function lightRange(ctx) {
  const R = buildRange(ctx);
  if (R.lit) return R;
  R.lit = true;
  const moon = ctx.lighting && ctx.lighting.moon;
  if (moon) {
    moon.target.position.copy(R.center);
    moon.position.copy(R.center).addScaledVector(ctx.sky.moonDirection, 70);
    moon.target.updateMatrixWorld(true); moon.updateMatrixWorld(true);
    if (moon.shadow) {
      Object.assign(moon.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 20, far: 140 });
      moon.shadow.camera.updateProjectionMatrix();
      if (!moon.shadow.bias && !moon.shadow.normalBias) { moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.03; }
    }
  }
  const scene = ctx.render.scene;
  if (!scene.environment) {
    scene.environment = buildEnvironment(ctx.render.renderer, ctx.sky.moonDirection);
    scene.environmentIntensity = 0.6;
  }
  return R;
}
