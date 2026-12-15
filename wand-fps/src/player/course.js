// OWNER: core (player). Private movement test course ("수련장") far from the
// level (around x = +600). Built only by movement shots / playtests in their
// setup(). Geometry is merged per material (few draw calls); colliders use
// every physics primitive type (boxes, oriented boxes, triangle meshes).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const COURSE_ORIGIN = new THREE.Vector3(600, 0, 0);
const O = COURSE_ORIGIN;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** Named spots (feet positions, yaw 0 = facing north/-Z). */
export const SPOTS = {
  slideStart: v3(O.x - 16, 0, 10),
  sprintStart: v3(O.x - 16, 0, -6),
  mantle10: v3(O.x - 8, 0, -3.5),
  mantle18: v3(O.x - 3, 0, -3.5),
  mantle26: v3(O.x + 2, 0, -3.5),
  vault: v3(O.x + 7, 0, -2.5),
  stairs: v3(O.x + 13, 0, -1.5),
  step042: v3(O.x + 18, 0, -3),
  step052: v3(O.x + 22, 0, -3),
  ramp20: v3(O.x + 28, 0, -2),
  ramp50: v3(O.x + 33, 0, -2),
  corridor: v3(O.x + 40, 0, 0),
  thinWall: v3(O.x + 46, 0, -1),
  leanPeek: v3(O.x + 51.9, 0, -3.0),
  leanWall: v3(O.x + 60, 0, -4),
  ragdoll: v3(O.x + 66, 0, -6),
};
/** Geometry facts the playtests assert against. */
export const FACTS = {
  ledge10: 1.0, ledge18: 1.8, ledge26: 2.6, vaultHeight: 0.9, vaultFar: -7.4,
  stairsTop: 1.62, stairsPlatformZ: [-6.7, -10], stairsDownEndZ: -12.3,
  rampTop20: 5 * Math.tan(THREE.MathUtils.degToRad(20)),
  corridorCeiling: 1.4, corridorCeilingZ: [-6, -10], thinWallZ: -6,
  leanWallFaceX: O.x + 60.36, dummy: v3(O.x + 53.6, 0, -11.5),
};

// ---- baked fill ("수련장" lighting). The course sits far outside every
// placed light, so its own materials add a per-vertex baked fill (sky dome +
// a fixed cool key from the south-east + height AO) as emissive radiance on
// top of the live moon/hemisphere lighting. No lights are added (R: fixed
// light count); the bake lives in a 'bake' vec3 attribute.
const BAKE_KEY = new THREE.Vector3(0.5, 0.45, 0.6).normalize();
const BAKE_SKY = new THREE.Color(0.30, 0.38, 0.62);
const BAKE_KEYC = new THREE.Color(0.78, 0.80, 0.92);
const BAKE_BOUNCE = new THREE.Color(0.075, 0.072, 0.075);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function bake(g, gain = 1) {
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    const ao = 0.36 + 0.64 * smooth(-0.2, 3.2, y);
    const sky = 0.5 + 0.5 * ny;
    const key = Math.max(0, nx * BAKE_KEY.x + ny * BAKE_KEY.y + nz * BAKE_KEY.z);
    const down = Math.max(0, -ny);
    for (let c = 0; c < 3; c++) {
      const k = ['r', 'g', 'b'][c];
      out[i * 3 + c] = gain * ao * (BAKE_SKY[k] * 0.55 * sky + BAKE_KEYC[k] * 0.75 * key + BAKE_BOUNCE[k] * (1 + down));
    }
  }
  g.setAttribute('bake', new THREE.BufferAttribute(out, 3));
  return g;
}
function bakeShader(sh) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 bake;\nvarying vec3 vBake;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvBake = bake;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vBake;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * vBake;');
}
/** Course-only copy of a catalogue material (colour/maps/roughness) with the baked fill. */
function courseMaterial(ctx, name) {
  const cache = ctx.__courseMats || (ctx.__courseMats = new Map());
  if (cache.has(name)) return cache.get(name);
  let src = null;
  try { src = ctx.materials.get(name); } catch { src = null; }
  const pick = (k) => (src && src[k] !== undefined ? src[k] : null);
  const m = new THREE.MeshStandardMaterial({
    color: src && src.color ? src.color.clone() : new THREE.Color(0x888888),
    map: pick('map') || (ctx.materials.texture ? ctx.materials.texture(name) : null) || null,
    normalMap: pick('normalMap'), roughnessMap: pick('roughnessMap'), aoMap: null,
    roughness: pick('roughness') ?? 0.85, metalness: pick('metalness') ?? 0,
  });
  if (src && src.normalScale) m.normalScale.copy(src.normalScale);
  m.name = 'course_' + name;
  m.onBeforeCompile = bakeShader;
  cache.set(name, m);
  return m;
}

function boxGeo(min, max, uvScale = 0.5) {
  const sx = max.x - min.x, sy = max.y - min.y, sz = max.z - min.z;
  const g = new THREE.BoxGeometry(sx, sy, sz);
  // UVs in metres (BoxGeometry face order: px nx py ny pz nz, 4 verts each)
  const uv = g.getAttribute('uv');
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] * uvScale, uv.getY(i) * dims[f][1] * uvScale);
  }
  g.translate((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  return g;
}

/** Extrude a (north-distance, height) profile along world X. */
function profileGeo(points, x0, width, z0) {
  const shape = new THREE.Shape(points.map(([d, h]) => new THREE.Vector2(d, h)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, steps: 1 });
  // shape (x=d north, y=h, z=extrude) -> world (x = x0 + z, y = h, z = z0 - d)
  g.rotateY(Math.PI / 2);   // (x,y,z) -> (z, y, -x)
  g.translate(x0, 0, z0);
  return g;
}

function labelAtlas() {
  const W = 2048, H = 1024, CW = 512, CH = 128;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, W, H);
  const cells = [];
  const put = (text, opts = {}) => {
    const idx = cells.length, col = idx % 4, row = Math.floor(idx / 4);
    const x = col * CW, y = row * CH;
    g.save();
    g.translate(x, y);
    if (opts.plate) {
      g.fillStyle = 'rgba(14,18,30,0.72)';
      g.fillRect(8, 14, CW - 16, CH - 28);
      g.strokeStyle = 'rgba(214,180,106,0.9)'; g.lineWidth = 3;
      g.strokeRect(14, 20, CW - 28, CH - 40);
    }
    g.font = `${opts.weight || 700} ${opts.size || 62}px "Noto Serif CJK KR", "Noto Serif KR", "Batang", serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = 'rgba(8,10,18,0.85)';
    g.strokeText(text, CW / 2, CH / 2 + 3);
    g.fillStyle = opts.color || '#e9cf8e';
    g.fillText(text, CW / 2, CH / 2 + 3);
    g.restore();
    cells.push({ u0: x / W, v0: 1 - (y + CH) / H, u1: (x + CW) / W, v1: 1 - y / H, aspect: CW / CH });
    return idx;
  };
  // target disc cell (concentric rings) at the last cell
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { canvas: cv, g, put, cells, tex };
}

function gridTexture() {
  const S = 512;
  const cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  // 4 m tile: minor lines each metre, quarter ticks, major border
  for (let i = 0; i <= 4; i++) {
    const p = (i * S) / 4;
    const major = i === 0 || i === 4;
    g.fillStyle = major ? 'rgba(120,170,255,0.95)' : 'rgba(110,150,230,0.55)';
    const w = major ? 4 : 2;
    g.fillRect(p - w / 2, 0, w, S); g.fillRect(0, p - w / 2, S, w);
  }
  g.fillStyle = 'rgba(110,150,230,0.35)';
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
    const x = (i * S) / 16, y = (j * S) / 16;
    g.fillRect(x - 1, y - 6, 2, 12); g.fillRect(x - 6, y - 1, 12, 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * buildCourse(ctx) -> { root, spots, facts, colliders }
 * Idempotent per page (re-calls return the same course).
 */
export function buildCourse(ctx) {
  if (ctx.__moveCourse) return ctx.__moveCourse;
  const phys = ctx.physics;
  const M = (name) => courseMaterial(ctx, name);
  const root = new THREE.Group(); root.name = 'move-course';
  ctx.render.scene.add(root);
  const buckets = new Map();      // material name -> geometries
  const add = (mat, geo) => { if (!buckets.has(mat)) buckets.set(mat, []); buckets.get(mat).push(geo); };
  const colliders = [];
  const solid = (min, max, mat = 'stone_ashlar', surface = 'stone') => {
    add(mat, boxGeo(min, max));
    colliders.push(phys.addBox(min, max, surface));
  };
  const deco = (min, max, mat) => add(mat, boxGeo(min, max));
  const glow = [];                // emissive rune strips (no collision)
  const strip = (min, max) => glow.push(boxGeo(min, max));
  const gold = [];
  const goldStrip = (min, max) => gold.push(boxGeo(min, max));

  // ---- ground + perimeter
  solid(v3(O.x - 24, -1, -56), v3(O.x + 76, 0, 18), 'stone_floor_flag', 'stone');
  const wallH = 6.5;
  const perim = [
    [v3(O.x - 25.2, 0, -57.2), v3(O.x - 24, wallH, 19.2)],
    [v3(O.x + 76, 0, -57.2), v3(O.x + 77.2, wallH, 19.2)],
    [v3(O.x - 25.2, 0, -57.2), v3(O.x + 77.2, wallH, -56)],
    [v3(O.x - 25.2, 0, 18), v3(O.x + 77.2, wallH, 19.2)],
  ];
  for (const [a, b] of perim) solid(a, b, 'stone_ashlar_dark');
  // buttresses + copings along the perimeter
  for (let z = -52; z <= 16; z += 6) {
    deco(v3(O.x - 24, 0, z - 0.6), v3(O.x - 23.2, wallH - 0.4, z + 0.6), 'stone_trim');
    deco(v3(O.x + 75.2, 0, z - 0.6), v3(O.x + 76, wallH - 0.4, z + 0.6), 'stone_trim');
  }
  for (let x = -20; x <= 72; x += 6) deco(v3(O.x + x - 0.6, 0, -56), v3(O.x + x + 0.6, wallH - 0.4, -55.2), 'stone_trim');
  deco(v3(O.x - 25.4, wallH, -57.4), v3(O.x + 77.4, wallH + 0.35, -55.8), 'stone_trim');
  deco(v3(O.x - 25.4, wallH, -57.4), v3(O.x - 23.8, wallH + 0.35, 19.4), 'stone_trim');
  deco(v3(O.x + 75.8, wallH, -57.4), v3(O.x + 77.4, wallH + 0.35, 19.4), 'stone_trim');

  // ---- slide / sprint lane (x = O-16): pillar colonnade + slide-under lintel
  const lx = O.x - 16;
  for (let z = 6; z >= -46; z -= 5) {
    for (const sx of [-3.4, 3.4]) {
      solid(v3(lx + sx - 0.45, 0, z - 0.45), v3(lx + sx + 0.45, 4.6, z + 0.45), 'stone_column');
      deco(v3(lx + sx - 0.6, 0, z - 0.6), v3(lx + sx + 0.6, 0.35, z + 0.6), 'stone_trim');
      deco(v3(lx + sx - 0.6, 4.6, z - 0.6), v3(lx + sx + 0.6, 4.9, z + 0.6), 'stone_trim');
      const fx = lx + sx - Math.sign(sx) * 0.45;          // lane-facing face
      strip(v3(Math.min(fx, fx - Math.sign(sx) * 0.02), 3.3, z - 0.3), v3(Math.max(fx, fx - Math.sign(sx) * 0.02), 3.36, z + 0.3));
      strip(v3(Math.min(fx, fx - Math.sign(sx) * 0.02), 0.36, z - 0.3), v3(Math.max(fx, fx - Math.sign(sx) * 0.02), 0.38, z + 0.3));
    }
  }
  // lintel to slide under (gap 1.32 m) at z = +1
  solid(v3(lx - 3.85, 1.32, 0.55), v3(lx + 3.85, 1.85, 1.45), 'stone_trim');
  strip(v3(lx - 2.95, 1.3, 1.44), v3(lx + 2.95, 1.335, 1.47));
  // lane centre line + metre ticks (gold) from the slide start
  for (let d = 0; d <= 56; d += 1) {
    const z = 10 - d;
    const major = d % 5 === 0;
    goldStrip(v3(lx - (major ? 0.5 : 0.18), 0.004, z - 0.025), v3(lx + (major ? 0.5 : 0.18), 0.012, z + 0.025));
  }

  // ---- mantle ledges 1.0 / 1.8 / 2.6 m (south faces at z = -6)
  const ledge = (cx, h) => {
    solid(v3(cx - 1.5, 0, -9), v3(cx + 1.5, h - 0.1, -6), 'stone_ashlar');
    solid(v3(cx - 1.58, h - 0.1, -9.08), v3(cx + 1.58, h, -5.92), 'stone_trim');
    strip(v3(cx - 1.5, h - 0.13, -6.0), v3(cx + 1.5, h - 0.1, -5.97));
  };
  ledge(O.x - 8, 1.0); ledge(O.x - 3, 1.8); ledge(O.x + 2, 2.6);
  // vault wall 0.9 m x 0.3 m
  solid(v3(O.x + 5.5, 0, -6.3), v3(O.x + 8.5, 0.82, -6), 'stone_ashlar');
  solid(v3(O.x + 5.45, 0.82, -6.35), v3(O.x + 8.55, 0.9, -5.95), 'stone_trim');
  strip(v3(O.x + 5.5, 0.79, -6.0), v3(O.x + 8.5, 0.82, -5.97));

  // ---- stairs (triangle mesh up, AABB steps down)
  {
    const x0 = O.x + 11.5, w = 3, n = 9, rise = 0.18, run = 0.3, z0 = -4;
    const pts = [[0, 0]];
    for (let i = 0; i < n; i++) { pts.push([i * run, (i + 1) * rise]); pts.push([(i + 1) * run, (i + 1) * rise]); }
    const top = n * rise;                                // 1.62
    pts.push([n * run + 3.3, top]); pts.push([n * run + 3.3, 0]);
    const g = profileGeo(pts, x0, w, z0);
    add('wood_floor_plank', g);
    g.computeBoundingBox();
    colliders.push(phys.addMesh(g, new THREE.Matrix4(), 'wood'));
    // down flight: 6 box steps north of the platform (z = -10 ...)
    const zTop = z0 - (n * run + 3.3);                   // -10
    const dn = 6, drise = top / dn, drun = 0.38;
    for (let i = 0; i < dn; i++) {
      const h = top - (i + 1) * drise;
      if (h <= 0.001) break;
      solid(v3(x0, 0, zTop - (i + 1) * drun), v3(x0 + w, h, zTop - i * drun), 'stone_ashlar', 'stone');
    }
    // side rails (decor)
    deco(v3(x0 - 0.12, 0, -4), v3(x0, 2.6, -10), 'stone_trim');
  }
  // single tall steps 0.42 (step-up) / 0.52 (blocked)
  solid(v3(O.x + 16.5, 0, -7), v3(O.x + 19.5, 0.42, -5), 'stone_ashlar');
  solid(v3(O.x + 20.5, 0, -7), v3(O.x + 23.5, 0.52, -5), 'stone_ashlar');

  // ---- ramps 20° (walkable) and 50° (too steep): triangle meshes
  {
    const L20 = 5, h20 = L20 * Math.tan(THREE.MathUtils.degToRad(20));
    const g = profileGeo([[0, 0], [L20, h20], [L20 + 2.5, h20], [L20 + 2.5, 0]], O.x + 26.5, 3, -4);
    add('stone_floor_flag', g);
    colliders.push(phys.addMesh(g, new THREE.Matrix4(), 'stone'));
    const L50 = 2.2, h50 = L50 * Math.tan(THREE.MathUtils.degToRad(50));
    const g2 = profileGeo([[0, 0], [L50, h50], [L50 + 1.5, h50], [L50 + 1.5, 0]], O.x + 31.5, 3, -4);
    add('stone_ashlar', g2);
    colliders.push(phys.addMesh(g2, new THREE.Matrix4(), 'stone'));
  }

  // ---- narrow corridor with thin walls and a 1.4 m ceiling
  {
    const cx = O.x + 40, half = 0.6, t = 0.06;
    solid(v3(cx - half - t, 0, -16), v3(cx - half, 2.8, -2), 'plaster_wall');
    solid(v3(cx + half, 0, -16), v3(cx + half + t, 2.8, -2), 'plaster_wall');
    solid(v3(cx - half - t, 1.4, -10), v3(cx + half + t, 1.62, -6), 'wood_dark', 'wood');
    strip(v3(cx - half, 1.385, -6.02), v3(cx + half, 1.4, -5.98));
  }
  // thin wall (5 cm) across a lane, as an oriented box rotated 90° (still axis aligned) + a 30° OBB baffle
  solid(v3(O.x + 44.5, 0, -6.05), v3(O.x + 47.5, 3, -6.0), 'plaster_wall');
  {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(30));
    const c = v3(O.x + 49.5, 1.25, -9), h = v3(1.4, 1.25, 0.1);
    colliders.push(phys.addOrientedBox(c, h, q, 'stone'));
    const g = new THREE.BoxGeometry(h.x * 2, h.y * 2, h.z * 2);
    g.applyQuaternion(q); g.translate(c.x, c.y, c.z);
    add('stone_ashlar', g);
  }

  // ---- lean pillar + training dummy, lean wall
  solid(v3(O.x + 51.4, 0, -6.6), v3(O.x + 52.6, 4.5, -5.4), 'stone_column');
  deco(v3(O.x + 51.25, 0, -6.75), v3(O.x + 52.75, 0.4, -5.25), 'stone_trim');
  deco(v3(O.x + 51.25, 4.5, -6.75), v3(O.x + 52.75, 4.8, -5.25), 'stone_trim');
  for (const y of [1.25, 2.35]) deco(v3(O.x + 51.34, y, -6.66), v3(O.x + 52.66, y + 0.12, -5.34), 'stone_trim');
  strip(v3(O.x + 51.6, 1.8, -5.4), v3(O.x + 52.4, 1.83, -5.38));
  solid(v3(O.x + 60.36, 0, -8), v3(O.x + 60.6, 3, 0), 'plaster_wall');
  const dummy = buildDummy(M, FACTS.dummy);
  root.add(dummy);

  // ---- merge + add meshes
  for (const [mat, geos] of buckets) {
    const g = mergeGeometries(geos.map((x) => bake(x.index ? x.toNonIndexed() : x)), false);
    const mesh = new THREE.Mesh(g, M(mat));
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.name = 'course:' + mat;
    root.add(mesh);
  }
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x8fc4ff).multiplyScalar(2.2), toneMapped: false });
  const glowMesh = new THREE.Mesh(mergeGeometries(glow.map((x) => x.toNonIndexed()), false), glowMat);
  glowMesh.name = 'course:glow';
  root.add(glowMesh);
  const goldMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe8c070).multiplyScalar(1.3), toneMapped: false });
  const goldMesh = new THREE.Mesh(mergeGeometries(gold.map((x) => x.toNonIndexed()), false), goldMat);
  goldMesh.name = 'course:gold';
  root.add(goldMesh);

  // floor rune grid (additive overlay)
  const gridTex = gridTexture();
  const gridGeo = new THREE.PlaneGeometry(100, 74);
  gridGeo.rotateX(-Math.PI / 2);
  gridGeo.translate(O.x + 26, 0.006, -19);
  const uv = gridGeo.getAttribute('uv'), gp = gridGeo.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, gp.getX(i) / 4, -gp.getZ(i) / 4);
  const gridMat = new THREE.MeshBasicMaterial({ map: gridTex, color: 0x5d86c8, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const grid = new THREE.Mesh(gridGeo, gridMat);
  grid.name = 'course:grid';
  grid.renderOrder = 1;
  root.add(grid);

  // labels (one atlas, one draw call)
  const atlas = labelAtlas();
  const labels = [];
  const label = (text, pos, w, opts = {}) => {
    const i = atlas.put(text, opts);
    labels.push({ i, pos, w, yaw: opts.yaw || 0, floor: !!opts.floor });
  };
  label('1.0 m', v3(O.x - 8, 0.55, -5.98), 1.5);
  label('1.8 m', v3(O.x - 3, 0.8, -5.98), 1.5);
  label('2.6 m', v3(O.x + 2, 1.5, -5.98), 1.5);
  label('맨틀', v3(O.x - 3, 1.42, -5.98), 1.3, { plate: true });
  label('뛰어넘기 0.9 m', v3(O.x + 7, 0.45, -5.98), 2.0);
  label('계단 0.18 m', v3(O.x + 13, 2.5, -3.98), 2.0, { plate: true });
  label('단차 0.42 m', v3(O.x + 18, 0.8, -4.98), 1.8);
  label('단차 0.52 m', v3(O.x + 22, 0.9, -4.98), 1.8);
  label('경사 20°', v3(O.x + 28, 0.6, -3.5), 1.6, { floor: true });
  label('경사 50°', v3(O.x + 33, 0.6, -3.5), 1.6, { floor: true });
  label('천장 1.4 m', v3(O.x + 40, 1.75, -5.95), 1.2);
  label('얇은 벽 5 cm', v3(O.x + 46, 2.2, -5.98), 2.0);
  label('기울이기', v3(O.x + 52, 3.0, -5.38), 1.4, { plate: true });
  label('슬라이드', v3(lx, 2.2, 1.48), 1.6, { plate: true });
  for (let d = 5; d <= 55; d += 5) label(`${d} m`, v3(lx + 0.95, 0.02, 10 - d), 0.9, { floor: true, color: '#f0d896', size: 70 });
  const lgeos = [];
  for (const l of labels) {
    const c = atlas.cells[l.i];
    const h = l.w / c.aspect;
    const g = new THREE.PlaneGeometry(l.w, h);
    const u = g.getAttribute('uv');
    for (let k = 0; k < u.count; k++) u.setXY(k, c.u0 + (c.u1 - c.u0) * u.getX(k), c.v0 + (c.v1 - c.v0) * u.getY(k));
    if (l.floor) g.rotateX(-Math.PI / 2);
    g.translate(l.pos.x, l.pos.y + (l.floor ? 0.012 : 0), l.pos.z + (l.floor ? 0 : 0.012));
    lgeos.push(g);
  }
  const labelMat = new THREE.MeshBasicMaterial({ map: atlas.tex, transparent: true, depthWrite: false, toneMapped: false, color: new THREE.Color(1.15, 1.15, 1.15) });
  const labelMesh = new THREE.Mesh(mergeGeometries(lgeos, false), labelMat);
  labelMesh.name = 'course:labels';
  labelMesh.renderOrder = 2;
  root.add(labelMesh);

  root.updateMatrixWorld(true);
  const course = { root, spots: SPOTS, facts: FACTS, colliders, dummy };
  ctx.__moveCourse = course;
  return course;
}

/** Straw training dummy on a post with a painted target (Ashcrail sigil colours). */
function buildDummy(M, at) {
  const g = new THREE.Group(); g.name = 'course:dummy';
  const wood = M('wood_dark'), cloth = M('fabric_banner_lantern'), rope = M('wood_oak_carved'), brass = M('metal_brass');
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.9, 10), wood);
  post.position.set(0, 0.95, 0);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.16, 16), wood); base.position.y = 0.08;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.85, 14), cloth); body.position.y = 1.25;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), cloth); head.position.y = 1.86;
  const arms = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.2, 8), wood); arms.rotation.z = Math.PI / 2; arms.position.y = 1.5;
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.025, 6, 20), rope); belt.rotation.x = Math.PI / 2; belt.position.y = 1.0;
  const disc = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 6, 24), brass); disc.position.set(0, 1.32, 0.255);
  for (const m of [post, base, body, head, arms, belt, disc]) {
    // bake the local transform into the geometry so the baked fill sees real heights/normals
    m.updateMatrix(); m.geometry.applyMatrix4(m.matrix);
    m.position.set(0, 0, 0); m.rotation.set(0, 0, 0);
    bake(m.geometry, 1.25);
    m.castShadow = true; m.receiveShadow = true; g.add(m);
  }
  g.position.copy(at);
  g.rotation.y = 0.25;
  return g;
}
