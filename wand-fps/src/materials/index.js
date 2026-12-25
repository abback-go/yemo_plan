// OWNER: materials. Procedural PBR material library (ARCHITECTURE §3.materials).
//
//   get(name)            shared, cached THREE.Material for every catalogue name
//   names                catalogue names
//   texture(name)        albedo/AO (T0) texture of a material's texture set, or null
//   textureSet(name)     { t0, t1, w, h } (T1 = normal.xy, roughness, metalness)
//   variant(name, {space:'object'})  object-space triplanar twin for MOVING meshes
//                        (doors, debris, enemies, viewmodel). Call at create/start only.
//   params(name)         live uniforms ({ tpWet, tpEmis, tpMacroA, ... }) for mood tweaks
//   bookTints            THREE.Color[] for leather_book instanceColor variety
//   programFamilies      family -> customProgramCacheKey (one shader program each)
//   stats                { q, workers, sets, families }
//
// All textures are generated at boot (workers), all programs compile in the
// engine prewarm (a hidden warm-up group holds one mesh per material/variant).
import * as THREE from 'three';
import { CATALOGUE, SPECS, TEXSET, BOOK_TINTS } from './catalogue.js';
import { patchTri, patchUV, patchEmissive } from './shaders.js';
import { buildTextures } from './textures.js';
import { createGrimeMap } from './grime.js';
import { duelSetQuality, INDOOR_PARAMS } from '../duel/arena/boot.js';
import { stage, step } from '../duel/arena/loading.js';

export { CATALOGUE };

const FAMILY_KEY = {
  tri: 'tp-tri', triCC: 'tp-tri-cc', water: 'tp-water',
  uv: 'tp-uv', uvAlpha: 'tp-uv-at', glass: 'tp-glass',
  fabric: 'tp-fabric', cloth: 'tp-cloth', glow: 'tp-glow',
};
const TRI_FAMS = new Set(['tri', 'triCC']);

const v4 = (a, d = [0, 0, 0, 0]) => new THREE.Vector4(...(a || d).concat(d).slice(0, 4));

export default async function createMaterials(ctx) {
  const names = Object.keys(CATALOGUE);
  const setNames = [...new Set(names.map((n) => TEXSET[n]).filter(Boolean))];
  const maxAniso = ctx.render?.renderer?.capabilities?.getMaxAnisotropy?.() || 8;
  const aniso = Math.min(8, maxAniso);
  // sets with authored mip chains (stained glass) also get the hardware maximum anisotropy
  // (a duel builds the hall while the workers paint the textures, and waits for them in start())
  await stage(ctx.duelBoot ? 'world' : 'textures', ctx.duelBoot);
  let painted = 0;
  const tex = await buildTextures(ctx, setNames, {
    aniso, anisoMax: Math.max(aniso, Math.min(16, maxAniso)),
    onProgress: (n, of) => { painted = n / of; step('textures', painted); },
    ...(ctx.duelBoot ? { qualityOf: duelSetQuality, deferred: true } : {}),
  });

  const uTime = { value: 0 };
  const grime = createGrimeMap();
  const cache = new Map();
  const uniformsOf = new Map();
  const variants = new Map();
  const warmList = [];
  let warmGroup = null;

  function uniformsFor(name) {
    let u = uniformsOf.get(name);
    if (u) return u;
    const s = SPECS[name];
    const set = tex.sets.get(TEXSET[name]);
    const tile = s.tile || [1, 1];
    const detailZ = s.detailUV ?? (s.detailRep ? tile[0] / s.detailRep : 1);
    u = {
      tpT0: { value: set ? set.t0 : null },
      tpT1: { value: set ? set.t1 : null },
      tpDetail: { value: tex.detail[s.detail || 'stone'] },
      tpMacro: { value: tex.macro },
      tpScale: { value: new THREE.Vector4(1 / tile[0], 1 / tile[1], detailZ, s.sharp ?? 6) },
      tpStr: { value: v4(s.str, [1, 0, 0, 1]) },
      tpPBR: { value: v4(s.pbr, [1, 0, 1, 0.5]) },
      tpEmis: { value: new THREE.Vector4(...(s.emis || [0, 0, 0]), s.emisGrad ?? -1) },
      tpMacroA: { value: v4(s.macro) },
      tpTint: { value: new THREE.Vector3(...(s.tint || [1, 1, 1])) },
      tpWet: { value: new THREE.Vector4(...(s.wet || [0, 0, 0.1]), s.macroFreq ?? 0.1) },
      tpGrime: { value: v4(s.grime) },
      tpGround: { value: v4(s.ground) },
      tpMoss: { value: v4(s.moss) },
      tpPOM: { value: v4(s.pom) },
      tpAtlas: { value: v4(s.atlas) },
      tpVary: { value: v4(s.vary) },
      tpSpill: { value: v4(s.spill) },
      ...grime.uniforms,
      tpTime: uTime,
    };
    if (ctx.duelBoot) for (const k in INDOOR_PARAMS) INDOOR_PARAMS[k].forEach((x, i) => { if (x !== null) u[k].value.setComponent(i, x); });
    if (s.fam === 'glow') u.tpFlame = { value: v4(s.flame) };
    uniformsOf.set(name, u);
    return u;
  }

  function build(name, { object = false } = {}) {
    const s = SPECS[name];
    const fam = s.fam;
    const set = tex.sets.get(TEXSET[name]);
    const u = uniformsFor(name);
    let m;
    const uvMaps = () => ({ map: set.t0, normalMap: set.t1, roughness: 1, metalness: 1 });
    switch (fam) {
      case 'tri':
        m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
        break;
      case 'triCC':
        m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 1, clearcoat: s.cc[0], clearcoatRoughness: s.cc[1] });
        break;
      case 'water':
        m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
        break;
      case 'uv':
        m = new THREE.MeshStandardMaterial(uvMaps());
        break;
      case 'uvAlpha':
        m = new THREE.MeshStandardMaterial({ ...uvMaps(), alphaTest: 0.5, side: THREE.DoubleSide });
        break;
      case 'glass':
        m = new THREE.MeshStandardMaterial({ ...uvMaps(), transparent: true, depthWrite: false, side: THREE.DoubleSide });
        m.forceSinglePass = true;
        break;
      case 'fabric':
      case 'cloth':
        m = new THREE.MeshPhysicalMaterial({
          ...uvMaps(), sheen: s.sheen[0], sheenRoughness: s.sheen[1], sheenColor: new THREE.Color(s.sheen[2]),
          ...(fam === 'fabric' ? { alphaTest: 0.5, side: THREE.DoubleSide } : {}),
        });
        break;
      case 'glow':
        m = new THREE.MeshBasicMaterial({
          color: new THREE.Color().setRGB(...s.color), map: set.t0, transparent: true,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        });
        m.forceSinglePass = true;
        break;
      default:
        throw new Error(`materials: unknown family ${fam} (${name})`);
    }
    const key = FAMILY_KEY[fam] + (object ? '-obj' : '');
    if (fam === 'glow') m.onBeforeCompile = (sh) => patchEmissive(sh, u);
    else if (TRI_FAMS.has(fam) || fam === 'water') m.onBeforeCompile = (sh) => patchTri(sh, u, { object, water: fam === 'water', fast: ctx.duelBoot });
    else m.onBeforeCompile = (sh) => patchUV(sh, u);
    m.customProgramCacheKey = () => key;
    m.name = name + (object ? '#object' : '');
    m.userData.family = key;
    return m;
  }

  // ---------------------------------------------------------- warm-up group
  const warmGeo = new THREE.BoxGeometry(0.01, 0.01, 0.01);
  function addWarm(mat, instanced = false, color = false) {
    let mesh;
    if (instanced) {
      mesh = new THREE.InstancedMesh(warmGeo, mat, 1);
      mesh.setMatrixAt(0, new THREE.Matrix4());
      if (color) mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    } else mesh = new THREE.Mesh(warmGeo, mat);
    mesh.position.set(warmList.length * 0.02, 0, 0);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.name = 'materials:warm:' + mat.name;
    warmList.push(mesh);
    if (warmGroup) warmGroup.add(mesh);
  }

  function get(name) {
    let m = cache.get(name);
    if (m) return m;
    if (!SPECS[name]) {
      console.warn(`materials: unknown material "${name}"`);
      m = new THREE.MeshStandardMaterial({ color: 0xff00ff });
      m.name = 'missing:' + name;
    } else m = build(name);
    cache.set(name, m);
    return m;
  }

  for (const n of names) get(n);

  const api = {
    names,
    get,
    texture(name) { const s = tex.sets.get(TEXSET[name]); return s ? s.t0 : null; },
    textureSet(name) { return tex.sets.get(TEXSET[name]) || null; },
    params(name) { get(name); return uniformsOf.get(name) || null; },
    variant(name, { space = 'world' } = {}) {
      const s = SPECS[name];
      if (!s || space !== 'object' || !TRI_FAMS.has(s.fam)) return get(name);
      let m = variants.get(name);
      if (!m) {
        m = build(name, { object: true });
        variants.set(name, m);
        addWarm(m);
        if (!ctx.duelBoot) addWarm(m, true);
      }
      return m;
    },
    bookTints: BOOK_TINTS.map((c) => new THREE.Color(...c)),
    programFamilies: { ...FAMILY_KEY },
    stats: { q: tex.q, get workers() { return tex.workers; }, sets: tex.sets.size, families: Object.keys(FAMILY_KEY).length, grime: grime.stats },
    /** World grime map (floor height, exposure, soot, traffic, wall proximity). */
    grime: { get texture() { return grime.texture; }, stats: grime.stats, fillShowcase: (spec) => grime.fillShowcase(spec) },
    async start() {
      if (tex.ready) { await stage('textures'); step('textures', painted); await tex.ready; }
      grime.build(ctx, { lawn: [get('grass'), get('moss')] });
      const famSeen = new Set();
      for (const n of names) {
        if (ctx.duelBoot && duelSetQuality(TEXSET[n]) < 1) continue;       // (not in this boot's world: no program for it)
        const m = get(n);
        addWarm(m);
        const fam = SPECS[n].fam;
        if (!famSeen.has(fam)) {
          famSeen.add(fam);
          // instanced twins: props instance stones/wood/metal, ivy cards, books (with colour) and flames
          // (the hall of a duel instances only books: no second program for its stones, woods and metals)
          const twin = fam !== 'water' && fam !== 'glass' && fam !== 'cloth' && fam !== 'fabric' && !(ctx.duelBoot && TRI_FAMS.has(fam));
          if (twin) addWarm(m, true, fam === 'uv');
        }
      }
      warmGroup = new THREE.Group();
      warmGroup.name = 'materials:prewarm';
      warmGroup.position.set(0, -5000, 0);
      for (const w of warmList) warmGroup.add(w);
      ctx.render.scene.add(warmGroup);
    },
    preRender() { uTime.value = ctx.time.t; },
  };
  return api;
}
