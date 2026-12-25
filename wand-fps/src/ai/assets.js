// OWNER: ai. Boot-time assets: textures, model templates, per-instance
// materials and the pooled skinned meshes (R4: everything is created and
// prewarmed at boot; spawning only re-uses pooled instances).
import * as THREE from 'three';
import { buildEnemyTextures } from './kit/textures.js';
import { makeSurf, makeGhost } from './kit/shader.js';
import { Rig } from './kit/rig.js';
import { buildBattlemage } from './models/battlemage.js';
import { buildSentinel } from './models/sentinel.js';
import { buildWraith } from './models/wraith.js';
import { TYPES } from './tuning.js';
import { DUEL_POOLS } from '../duel/arena/boot.js';

function quality(ctx) {
  const p = ctx.params && ctx.params.get && ctx.params.get('texq');
  if (p != null && p !== '' && Number.isFinite(+p) && +p > 0) return Math.min(1, +p);
  return ctx.mode === 'playtest' ? 0.125 : 1;
}

/** Material specs per type and slot. */
function materialSpecs(ctx, tex) {
  const stone = ctx.materials && ctx.materials.textureSet && ctx.materials.textureSet('stone_statue');
  const stoneSet = stone ? { t0: stone.t0, t1: stone.t1 } : tex.metal;
  return {
    battlemage: {
      cloth: { name: 'mage-cloth', set: tex.cloth, mask: tex.mask, tile: 0.24, maskTile: 1.4, normal: 0.6, gain: 2, emis: [1.2, 3.2, 0.6], glow: [1, 0.6, 0.4, 0.2], dissolveCol: [3.2, 1.1, 0.3], flashCol: [0.5, 0.25, 0.12] },
      leather: { name: 'mage-leather', set: tex.leather, mask: tex.mask, tile: 0.35, maskTile: 1.4, normal: 1, gain: 2, dissolveCol: [3.2, 1.1, 0.3], flashCol: [0.5, 0.25, 0.12] },
      metal: { name: 'mage-metal', set: tex.metal, mask: tex.mask, tile: 0.4, maskTile: 1.4, normal: 0.8, gain: 2, dissolveCol: [3.2, 1.1, 0.3], flashCol: [0.5, 0.25, 0.12] },
    },
    sentinel: {
      stone: { name: 'sentinel-stone', set: stoneSet, mask: tex.mask, tile: 1.1, maskTile: 1.25, normal: 1.25, gain: 1, emis: [3.6, 1.05, 0.22], glow: [1, 0.85, 0.65, 0.35], dissolveCol: [4.5, 1.5, 0.3], flashCol: [0.6, 0.25, 0.08] },
    },
    wraith: {
      bone: { name: 'wraith-bone', set: tex.metal, mask: tex.mask, tile: 0.3, maskTile: 1.2, normal: 0.6, gain: 2, dissolveCol: [0.8, 1.3, 2.6], flashCol: [0.3, 0.45, 0.8] },
      ghost: { name: 'wraith-ghost', ghost: true, set: tex.cloth, mask: tex.mask, tile: 0.7, maskTile: 1.1, normal: 0.5, gain: 2, rim: [0.26, 0.48, 1.0], ghostParams: [0.6, 1.1, 0.85, 0.75], dissolveCol: [0.8, 1.3, 2.6] },
    },
  };
}

/** Build everything. Returns { templates, pools, textures }. */
export function createAssets(ctx) {
  const tex = buildEnemyTextures(quality(ctx));
  // a duel boot only builds the duelist's body (src/duel/arena/boot.js)
  const only = ctx.duelBoot ? DUEL_POOLS : null;
  const builders = { battlemage: buildBattlemage, sentinel: buildSentinel, wraith: buildWraith };
  const templates = {};
  for (const type of Object.keys(builders)) if (!only || only[type]) templates[type] = builders[type]();
  const specs = materialSpecs(ctx, tex);
  const pools = {};
  for (const type of Object.keys(TYPES)) {
    if (!templates[type]) continue;
    const tpl = templates[type];
    pools[type] = [];
    const n = only ? only[type] : TYPES[type].pool;
    for (let i = 0; i < n; i++) pools[type].push(createInstance(ctx, type, tpl, specs[type], i));
  }
  return { templates, pools, textures: tex };
}

/** One pooled enemy body: group + rig + skinned meshes + private materials. */
function createInstance(ctx, type, tpl, spec, index) {
  const group = new THREE.Group();
  group.name = `ai:${type}:${index}`;
  const rig = new Rig(tpl.tpl);
  if (tpl.chunks) rig.collapsed = new Set(tpl.chunks.map((c) => tpl.tpl.index.get(c.bone)));
  group.add(rig.root);
  // per-enemy uniforms shared by all its materials
  const shared = {
    aiDissolve: { value: new THREE.Vector4(0, 0.06, 0.16, 0) },
    aiGlowCh: { value: new THREE.Vector4(1, 1, 1, 0) },
    aiDrift: { value: new THREE.Vector4(0, 0, 0, 1) },
  };
  const mats = [];
  const meshes = [];
  let ghost = null;
  for (const part of tpl.meshes) {
    const list = part.slots.map((slot) => {
      const s = spec[slot];
      const m = s.ghost
        ? makeGhost({ set: s.set, mask: s.mask, tile: s.tile, maskTile: s.maskTile, normal: s.normal, gain: s.gain, rim: s.rim, ghost: s.ghostParams, dissolveCol: s.dissolveCol }, { aiDissolve: shared.aiDissolve, aiDrift: shared.aiDrift, aiGlowCh: shared.aiGlowCh })
        : makeSurf(s, { aiDissolve: shared.aiDissolve, aiDrift: shared.aiDrift, aiGlowCh: shared.aiGlowCh });
      if (s.ghost) ghost = m;
      mats.push(m);
      return m;
    });
    const mesh = new THREE.SkinnedMesh(part.geometry, list);
    mesh.name = `${group.name}:${part.slots.join('+')}`;
    mesh.bind(rig.skeleton, new THREE.Matrix4());
    mesh.castShadow = !!part.shadow;
    mesh.receiveShadow = true;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, tpl.height * 0.5, 0), tpl.height * 0.75 + 0.4);
    group.add(mesh);
    meshes.push(mesh);
  }
  group.visible = false;
  ctx.render.scene.add(group);
  return { type, tpl, group, rig, meshes, mats, ghost, shared, index, enemy: null };
}
