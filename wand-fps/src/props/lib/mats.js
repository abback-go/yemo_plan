// OWNER: props. Props-only material variants built ON TOP of the shared
// catalogue materials (ctx.materials) so they reuse the same shader programs:
//
//   * texture swaps (same family, same customProgramCacheKey => same program):
//       foliage  <- foliage_ivy (uvAlpha) with the props foliage atlas
//       cobweb   <- glass_clear (transparent UV) with the cobweb sheet
//       bark     <- wood_door   (world triplanar) with yew bark
//       coals    <- metal_iron  (world triplanar) with hot coals + emissive
//   * banner sway: fabric_banner_* + a vertex wind patch (ONE extra program
//     shared by the three banners). Weight = (1 - uv.v)^1.6 (top hem fixed),
//     displacement along the cloth normal, phase from world position.
//
// Every material here is created at create() time and lives in the scene
// before the engine prewarm, so lateProgramCompiles stays 0 (R4).
import * as THREE from 'three';
import { foliageAtlas, cobweb, bark, coals, toTextures } from './textures.js';
import { pickQuality } from '../../materials/textures.js';

export const BANNERS = ['fabric_banner_lantern', 'fabric_banner_thorn', 'fabric_banner_deep'];

/** Clone a UV-family material and swap its map / normalMap (program shared). */
function uvSwap(base, set, name) {
  const m = base.clone();
  m.map = set.t0; m.normalMap = set.t1;
  m.onBeforeCompile = base.onBeforeCompile;
  m.customProgramCacheKey = base.customProgramCacheKey;
  m.name = name;
  m.userData = { ...base.userData, props: true };
  return m;
}

/** Clone a triplanar-family material and override its texture uniforms (program shared). */
function triSwap(base, baseUniforms, set, name, { tile = [1, 1], emis = null, tint = null, macroA = null } = {}) {
  const m = base.clone();
  const u = baseUniforms;
  const scale = new THREE.Vector4(1 / tile[0], 1 / tile[1], u.tpScale.value.z, u.tpScale.value.w);
  const own = {
    tpT0: { value: set.t0 }, tpT1: { value: set.t1 }, tpScale: { value: scale },
    tpEmis: { value: emis ? new THREE.Vector4(emis[0], emis[1], emis[2], -1) : u.tpEmis.value.clone() },
    tpTint: { value: tint ? new THREE.Vector3(...tint) : u.tpTint.value.clone() },
    tpMacroA: { value: macroA ? new THREE.Vector4(...macroA) : u.tpMacroA.value.clone() },
  };
  m.onBeforeCompile = (sh, r) => {
    base.onBeforeCompile(sh, r);
    Object.assign(sh.uniforms, own);
  };
  m.customProgramCacheKey = base.customProgramCacheKey;
  m.name = name;
  m.userData = { ...base.userData, props: true, uniforms: own };
  return m;
}

const SWAY_VERT = /* glsl */`
#include <begin_vertex>
{
	float pwW = pow( clamp( 1.0 - uv.y, 0.0, 1.0 ), 1.6 );
	vec4 pwP = modelMatrix * vec4( transformed, 1.0 );
	float pwPh = dot( pwP.xyz, vec3( 0.71, 0.23, 0.53 ) );
	float pwT = uPropTime;
	float pwS = sin( pwT * 0.83 + pwPh + uv.x * 1.9 ) * 0.62 + sin( pwT * 1.61 + pwPh * 1.7 - uv.y * 4.1 ) * 0.38;
	transformed += objectNormal * pwS * pwW * uPropSway;
	transformed.y += abs( pwS ) * pwW * uPropSway * 0.25;
}
`;

/** Banner material with a gentle wind sway (one shared program for the three oaths). */
function swayClone(base, propU) {
  const m = base.clone();
  m.onBeforeCompile = (sh, r) => {
    base.onBeforeCompile(sh, r);
    sh.uniforms.uPropTime = propU.uPropTime;
    sh.uniforms.uPropSway = propU.uPropSway;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uPropTime;\nuniform float uPropSway;')
      .replace('#include <begin_vertex>', SWAY_VERT);
  };
  const key = base.customProgramCacheKey() + '+props-sway';
  m.customProgramCacheKey = () => key;
  m.name = base.name + '#sway';
  m.userData = { ...base.userData, props: true };
  return m;
}

export function createPropMaterials(ctx) {
  const M = ctx.materials;
  const q = pickQuality(ctx);
  const aniso = Math.min(8, ctx.render?.renderer?.capabilities?.getMaxAnisotropy?.() || 8);
  const propU = { uPropTime: { value: 0 }, uPropSway: { value: 0.055 } };
  const tex = {
    // (no leaf is ever seen from the hall of a duel)
    foliage: toTextures(foliageAtlas(ctx.duelBoot ? Math.min(q, 0.125) : q), 'props:foliage', aniso, false, [[0, 0, 0.5, 0.5], [0.5, 0, 1, 0.5], [0, 0.5, 0.5, 1], [0.5, 0.5, 1, 1]]),
    cobweb: toTextures(cobweb(q), 'props:cobweb', aniso, true),
    bark: toTextures(bark(q), 'props:bark', aniso),
    coals: toTextures(coals(q), 'props:coals', aniso),
  };
  const own = new Map();
  own.set('foliage', uvSwap(M.get('foliage_ivy'), tex.foliage, 'props:foliage'));
  own.set('cobweb', uvSwap(M.get('glass_clear'), tex.cobweb, 'props:cobweb'));
  own.set('bark', triSwap(M.get('wood_door'), M.params('wood_door'), tex.bark, 'props:bark', { tile: [0.8, 1.6], tint: [0.8, 0.85, 0.7], macroA: [0.3, 0.1, 0.2, 0.12] }));
  own.set('coals', triSwap(M.get('metal_iron'), M.params('metal_iron'), tex.coals, 'props:coals', { tile: [0.6, 0.6], emis: [2.4, 1.1, 0.4], tint: [1, 1, 1], macroA: [0, 0.05, 0, 0.05] }));
  for (const n of BANNERS) own.set('sway:' + n, swayClone(M.get(n), propU));
  const coalEmis = own.get('coals').userData.uniforms.tpEmis.value;
  const coalBase = coalEmis.clone();
  return {
    q, tex, propU,
    /** catalogue name or props-own key -> material */
    get(name) { return own.get(name) || M.get(name); },
    has(name) { return own.has(name); },
    keys: [...own.keys()],
    /** per-frame animation (deterministic: ctx.time only) */
    update(t) {
      propU.uPropTime.value = t;
      const f = 0.85 + 0.1 * Math.sin(t * 2.3) + 0.05 * Math.sin(t * 5.7 + 1.3);
      coalEmis.set(coalBase.x * f, coalBase.y * f, coalBase.z * f, coalBase.w);
    },
  };
}
