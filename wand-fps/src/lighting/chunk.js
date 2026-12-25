// OWNER: lighting. Global lighting shader injection (installed once, at module
// load — before any system creates or compiles a material).
//
// Every lit built-in material (Standard / Physical / Lambert / Phong / Toon —
// including the materials system's onBeforeCompile families, props, enemies)
// gets, with NO per-material setup and NO extra shader programs:
//
//   1. the baked light grid ("lgrid"): two RGBA16F 3D textures covering the
//      castle (0.5 x 1 x 0.5 m cells) holding the irradiance of every fixture
//      that is not a real light (candles, torches, sconces, lanterns, windows,
//      far chandeliers) with occlusion, a dominant direction, sky visibility
//      and diffused bounce. Sampled at P + N*offset (leak guard), shaded with a
//      wrapped-L1 lobe. See bake.js.
//   2. sky-visibility occlusion of image-based lighting: interiors stop being
//      lit by the moonlit-sky environment map; their reflections fall back to
//      a local probe built from the grid (warm candle-lit halls reflect warm).
//   3. the stained-glass moon filter: the moon (directional light 0) is tinted
//      by a "glass transmittance map" rendered from the moon at boot, so the
//      library floor receives the coloured tracery pattern of its windows.
//
// Uniform values are shared by reference: three clones ShaderLib uniforms per
// material at compile time, so every value here is an object whose clone()
// returns itself. Values are only ever MUTATED, never replaced.
import * as THREE from 'three';

class SharedVector3 extends THREE.Vector3 { clone() { return this; } }
class SharedVector4 extends THREE.Vector4 { clone() { return this; } }
class SharedMatrix4 extends THREE.Matrix4 { clone() { return this; } }
export class SharedData3DTexture extends THREE.Data3DTexture { clone() { return this; } }
export class SharedDataTexture extends THREE.DataTexture { clone() { return this; } }

/** The shared uniforms (values filled by createLighting). */
export const LG = {
  lgGridA: { value: null },                        // rgb fire irradiance, a sky visibility
  lgGridB: { value: null },                        // xyz dominant fire direction (|v| = directionality), w bounce
  lgGlass: { value: null },                        // rgb glass transmittance, a glass depth along the moon ray (0 = none)
  lgMin: { value: new SharedVector3() },           // grid min corner (m)
  lgInv: { value: new SharedVector3(1, 1, 1) },    // 1 / grid size (m)
  lgOff: { value: new SharedVector3(0.3, 0.45, 0.3) }, // normal offset of the sample point (m)
  lgP0: { value: new SharedVector4(1, 1, 1, 1) },  // x fire, y ambient, z IBL diffuse (x sky vis), w enabled
  lgP1: { value: new SharedVector4(1, 0.15, 1, 1) }, // x glass filter on, y glass depth bias (m), z local reflection gain, w sky vis outside the grid
  lgFire: { value: new SharedVector3(1, 1, 1) },   // mood tint/scale of the baked fixtures
  lgSky: { value: new SharedVector3(0.02, 0.03, 0.05) },   // sky ambient irradiance at sky vis 1
  lgBounce: { value: new SharedVector3(1, 0.6, 0.35) },    // colour of the bounce term (grid B.w)
  lgRemap: { value: new SharedMatrix4() },         // view-space world -> grid world (identity for the world scene)
  lgGlassMat: { value: new SharedMatrix4() },      // world -> (glass uv, depth m)
};

const PARS = /* glsl */`
#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) || defined( TOON )
#define LG_LIT
uniform highp sampler3D lgGridA;
uniform highp sampler3D lgGridB;
uniform sampler2D lgGlass;
uniform vec3 lgMin;
uniform vec3 lgInv;
uniform vec3 lgOff;
uniform vec4 lgP0;
uniform vec4 lgP1;
uniform vec3 lgFire;
uniform vec3 lgSky;
uniform vec3 lgBounce;
uniform mat4 lgRemap;
uniform mat4 lgGlassMat;
vec3 lgGlassTint( vec3 p ) {
	vec3 g = ( lgGlassMat * vec4( p, 1.0 ) ).xyz;
	if ( g.x < 0.0 || g.y < 0.0 || g.x > 1.0 || g.y > 1.0 ) return vec3( 1.0 );
	vec4 t = texture2D( lgGlass, g.xy );
	float behind = step( 0.01, t.a ) * step( t.a + lgP1.y, g.z );
	return mix( vec3( 1.0 ), t.rgb, behind * lgP1.x );
}
#endif
`;

const BEGIN_WORLD = /* glsl */`
#ifdef LG_LIT
	vec3 lgPw = ( lgRemap * vec4( ( vec4( geometryPosition - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz, 1.0 ) ).xyz;
	vec3 lgNw = normalize( mat3( lgRemap ) * ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz );
#endif
`;

const DIR_TINT = /* glsl */`
		#if defined( LG_LIT ) && ( UNROLLED_LOOP_INDEX == 0 )
		directLight.color *= lgGlassTint( lgPw );
		#endif
`;

const MAPS_PRE = /* glsl */`
#ifdef LG_LIT
	vec3 lgUVW = ( lgPw + lgNw * lgOff - lgMin ) * lgInv;
	float lgIn = step( 0.0, min( min( lgUVW.x, lgUVW.y ), lgUVW.z ) ) * step( max( max( lgUVW.x, lgUVW.y ), lgUVW.z ), 1.0 );
	vec4 lgA = texture( lgGridA, lgUVW );
	vec4 lgB = texture( lgGridB, lgUVW );
	float lgSkyVis = mix( lgP1.w, lgA.a, lgIn );
	vec3 lgFireIrr = lgA.rgb * ( lgIn * max( 0.0, 0.4 + 0.6 * dot( lgNw, lgB.xyz ) ) ) * lgFire;
	// pow 0.6: half-enclosed spaces (garth, arcades) keep a readable cool sky fill
	vec3 lgAmb = ( lgSky * pow( lgSkyVis, 0.6 ) + lgBounce * ( lgB.w * lgIn ) ) * ( 0.85 + 0.15 * lgNw.y );
	vec3 lgIrr = ( lgFireIrr * lgP0.x + lgAmb * lgP0.y ) * lgP0.w;
#endif
`;

const MAPS_POST = /* glsl */`
#ifdef LG_LIT
	#if defined( RE_IndirectDiffuse )
		irradiance += lgIrr;
		iblIrradiance *= mix( 1.0, lgSkyVis * lgP0.z, lgP0.w );
	#endif
	#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	{
		float lgSpecOcc = mix( 1.0, smoothstep( 0.03, 0.75, lgSkyVis ), lgP0.w );
		vec3 lgLocal = ( lgFireIrr * ( 0.3 * lgP0.x ) + lgAmb * lgP0.y ) * ( RECIPROCAL_PI * lgP1.z );
		radiance = mix( lgLocal, radiance, lgSpecOcc );
		#ifdef USE_CLEARCOAT
			clearcoatRadiance = mix( lgLocal, clearcoatRadiance, lgSpecOcc );
		#endif
	}
	#endif
#endif
`;

function inject(src, anchor, code, { before = false } = {}) {
  const i = src.indexOf(anchor);
  if (i < 0) throw new Error(`lighting: shader anchor not found: ${anchor.slice(0, 60)}`);
  return before ? src.slice(0, i) + code + src.slice(i) : src.slice(0, i + anchor.length) + code + src.slice(i + anchor.length);
}

let installed = false;
/** Patch ShaderChunk / ShaderLib once. Idempotent. */
export function installLightingChunks() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  C.lights_pars_begin = C.lights_pars_begin + PARS;
  let b = C.lights_fragment_begin;
  b = inject(b, 'vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );', BEGIN_WORLD);
  // stained-glass filter on directional light 0 (= the moon; lighting owns the only directional light of the world scene)
  const dirStart = b.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  if (dirStart < 0) throw new Error('lighting: directional light block not found');
  const key = 'getDirectionalLightInfo( directionalLight, directLight );';
  const k = b.indexOf(key, dirStart);
  if (k < 0) throw new Error('lighting: getDirectionalLightInfo not found');
  b = b.slice(0, k + key.length) + DIR_TINT + b.slice(k + key.length);
  C.lights_fragment_begin = b;
  C.lights_fragment_maps = MAPS_PRE + C.lights_fragment_maps + MAPS_POST;
  for (const lib of ['lambert', 'phong', 'standard', 'physical', 'toon']) {
    const sl = THREE.ShaderLib[lib];
    if (sl) Object.assign(sl.uniforms, LG);
  }
}

installLightingChunks();

let duelInstalled = false;
/**
 * Duel boots only, before any material compiles: a light that adds nothing to a pixel (black flash
 * pool entry, out of range, outside the cone, in shadow) skips its BRDF. Same picture, much less work.
 */
export function installDuelChunks() {
  if (duelInstalled) return;
  duelInstalled = true;
  const C = THREE.ShaderChunk;
  const call = /\bRE_Direct\( directLight,/g;
  if (!call.test(C.lights_fragment_begin)) throw new Error('lighting: RE_Direct call not found');
  C.lights_fragment_begin = C.lights_fragment_begin.replace(call, 'if ( directLight.color.r + directLight.color.g + directLight.color.b > 0.0 ) RE_Direct( directLight,');
}
