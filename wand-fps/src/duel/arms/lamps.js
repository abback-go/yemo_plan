// OWNER: duel/arms. How the two small lights of the magic fall on gloves and sleeves.
//
// Lamp 0 = the light of the blade (vm:tip), lamp 1 = the light of the left palm (duel:vm:left): the order in
// which three collects the point lights of the viewmodel scene. Every material weighs them for itself
// (uLamp), so the blue of the left palm does not run over the golden right hand. Both stand for something as
// large as a hand, not for a point: close by they grow no brighter without end, and they reach a little
// round the form, toward the eye. Gloves add the shadow of their own fingers (hands.js, vLamp).
import * as THREE from 'three';

export const LAMPS = 4;                               // room for more point lights than the scene has
/** Patches the light loop of a standard / physical material. shadow: GLSL factor per lamp, may use UNROLLED_LOOP_INDEX. */
export function lampLight(fragment, shadow = '1.0') {
  return fragment
    .replace('#include <common>', `#include <common>\nuniform float uLamp[ ${LAMPS} ];`)
    .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getPointLightInfo( pointLight, geometryPosition, directLight );', `getPointLightInfo( pointLight, geometryPosition, directLight );
        { vec3 away = pointLight.position - geometryPosition; float far2 = dot( away, away );
          directLight.color *= uLamp[ UNROLLED_LOOP_INDEX ] * ( far2 / ( far2 + 0.006 ) ) * ( ${shadow} );
          directLight.direction = normalize( directLight.direction + 0.4 * geometryViewDir ); }`));
}
export const lampUniform = (...k) => ({ value: Array.from({ length: LAMPS }, (_, i) => k[i] ?? 0) });

/** Material that only weighs the lamps (sleeves). */
export function weighLamps(material, ...k) {
  const u = material.userData.lamp = lampUniform(...k);
  material.onBeforeCompile = (s) => { s.uniforms.uLamp = u; s.fragmentShader = lampLight(s.fragmentShader); };
  material.customProgramCacheKey = () => 'duel_lamps_1';
  return material;
}
