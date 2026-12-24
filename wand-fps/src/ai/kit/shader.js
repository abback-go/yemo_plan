// OWNER: ai. Enemy shading (three built-ins patched with onBeforeCompile so
// lighting's global grid chunk, shadows, fog and skinning all keep working).
//
// ONE program family ('ai-surf') for every enemy surface. Program budget: each
// family costs one program per renderer state the render pipeline warms (today
// three: boot compile, warm RT, screen), so surface and ghost share the shader
// and pick their path with the `aiGhost.x` uniform:
//
//   surface   aiGhost.x == 0. Triplanar detail in BIND-POSE space (the
//             `position` attribute of the skinned mesh), so textures never swim
//             when bones move; the perturbed normal is carried to view space
//             through normalMatrix * mat3(skinMatrix). Per-vertex aMat drives
//             roughness / metalness / emissive; a mask texture adds molten cracks
//             and glowing runes; `aiDissolve` burns the surface away (ember edge).
//             transparent=false but CustomBlending(ONE, ZERO): same result as an
//             opaque draw, and the program key no longer carries OPAQUE, so the
//             transparent ghost can reuse it.
//   ghost     aiGhost.x > 0 (wraith): transparent, fresnel opacity, rim glow
//             scaled by the vertex colour, tattered alpha, cloth flutter.
//   glow      no separate material: glowing parts (eyes, cores, wand gem, vials)
//             are surface vertices tagged with aCloth.x = channel + 1. Their
//             albedo is zeroed and the vertex colour (HDR) becomes emission x
//             aiGlowCh[channel]; a zero channel gain collapses those vertices
//             (e.g. the off-hand casting glow).
//
// r1 additions (same program, uniforms only):
//   rim       aiRim (rgb, power): view-dependent fresnel rim on every surface,
//             masked by vertex-colour brightness (hood voids / eye sockets stay
//             black) and boosted with distance so mid-range enemies separate
//             from the night background.
//   distance  glow vertices and molten cracks scale 1x (5 m) -> 2.5x / 1.6x (25 m).
//   aCloth    surface (non-glow) vertices: y = along (0 root .. 1 hem), z = crack
//             mask scale (0 = 1x), w = hem tatter (noise discard near y = 1).
//   ghost     per-vertex mode in aMat.w: 0 plain, 1 tattered robe (scrolling hem
//             erosion), 2 hood void (inverse-fresnel black), 3 mist wisp (soft
//             ribbon, scrolling noise alpha). Whole robe sways (aiTime).
//
// Both are DoubleSide (key bit must match; open hems / hood openings need it).
// Each pooled enemy owns its own material instances, and the per-enemy uniforms
// (dissolve, flash, glow channels, drift) are shared objects between that
// enemy's materials. All instances are created at boot (R4).
import * as THREE from 'three';

function rep(src, chunk, code) {
  const key = `#include <${chunk}>`;
  if (!src.includes(key)) throw new Error(`ai/shader: chunk ${chunk} not found`);
  return src.replace(key, code);
}

/** Shared animated time uniform (updated by the ai system with ctx.time.t). */
export const AI_TIME = { value: 0 };

const VERT_PARS = /* glsl */`
attribute vec4 aMat;
attribute vec4 aCloth;
varying vec3 vAiP;
varying vec3 vAiN;
varying vec4 vAiMat;
varying vec4 vAiCloth;
varying mat3 vAiM;
uniform float aiTime;
uniform vec4 aiGlowCh;
uniform vec4 aiGhost;    // x opacity (0 = surface path), y rim, z tatter, w inner darkness
uniform vec4 aiDrift;    // xyz = trailing offset (rest space, m) w = flutter gain
varying float vAiGlow;
`;

const VERT_BEGIN = /* glsl */`
#include <begin_vertex>
vAiGlow = 0.0;
if ( aiGhost.x <= 0.0 ) {
	if ( aCloth.x > 0.5 ) {
		int ch = int( aCloth.x - 0.5 );
		float g = ch == 0 ? aiGlowCh.x : ch == 1 ? aiGlowCh.y : ch == 2 ? aiGlowCh.z : aiGlowCh.w;
		g *= 1.0 + aCloth.y * sin( aiTime * 7.0 + position.y * 11.0 + position.x * 5.0 );
		vAiGlow = g;
		if ( g <= 0.0001 ) transformed *= 0.0;
	}
} else {
	float av = aCloth.y;
	float amp = aCloth.w * av * av;
	float ph = aCloth.z;
	vec3 fl = vec3(
		sin( aiTime * 2.3 + ph + position.y * 3.1 ) + 0.5 * sin( aiTime * 4.1 + ph * 2.0 + position.x * 5.0 ),
		0.5 * sin( aiTime * 1.7 + ph * 1.3 + position.x * 2.0 ),
		cos( aiTime * 2.9 + ph * 0.7 + position.y * 2.3 ) + 0.5 * sin( aiTime * 5.3 + ph + position.z * 4.0 ) );
	transformed += fl * ( 0.09 * amp * aiDrift.w ) + aiDrift.xyz * amp;
	// slow whole-body sway, strongest toward the hem
	float swK = 1.0 - clamp( ( position.y - 0.2 ) / 1.5, 0.0, 1.0 );
	transformed.x += sin( aiTime * 1.3 + position.y * 2.0 ) * 0.05 * swK;
	transformed.z += cos( aiTime * 1.05 + position.y * 1.6 + 0.7 ) * 0.035 * swK;
}
`;

const VERT_PROJECT = /* glsl */`
#include <project_vertex>
vAiP = position;
vAiN = normal;
vAiMat = aMat;
vAiCloth = aCloth;
#if defined( USE_SKINNING )
	vAiM = normalMatrix * mat3( skinMatrix );
#elif defined( USE_INSTANCING )
	vAiM = normalMatrix * mat3( instanceMatrix );
#else
	vAiM = normalMatrix;
#endif
`;

const FRAG_PARS = /* glsl */`
uniform sampler2D aiT0;
uniform sampler2D aiT1;
uniform sampler2D aiMask;
uniform vec4 aiTile;      // x base repeats/m, y mask repeats/m, z normal strength, w albedo gain
uniform vec3 aiEmis;      // emissive colour (molten / arcane)
uniform vec4 aiGlow;      // x emissive gain, y rune gain, z crack darkening, w pulse amount
uniform vec4 aiDissolve;  // x amount 0..1, y edge width, z char width, w flash
uniform vec3 aiDissolveCol;
uniform vec3 aiFlashCol;
uniform float aiTime;
uniform vec4 aiGhost;     // x opacity (0 = surface), y rim strength, z tatter, w inner darkness
uniform vec3 aiGhostRim;
uniform vec4 aiRim;       // rgb rim colour (HDR), w fresnel power
varying vec3 vAiP;
varying vec3 vAiN;
varying vec4 vAiMat;
varying vec4 vAiCloth;
varying mat3 vAiM;
varying float vAiGlow;
vec3 aiNW = vec3( 0.0, 1.0, 0.0 );
float aiR = 0.6;
float aiAO = 1.0;
float aiCrack = 0.0;
float aiRune = 0.0;
float aiNoise = 0.5;
float aiEdge = 0.0;
float aiFar = 0.0;
`;

const FRAG_MAP = /* glsl */`
{
	aiFar = smoothstep( 5.0, 25.0, length( vViewPosition ) );
	vec3 n0 = normalize( vAiN );
	vec3 w = pow( abs( n0 ), vec3( 4.0 ) );
	w /= ( w.x + w.y + w.z );
	vec3 sg = vec3( n0.x < 0.0 ? -1.0 : 1.0, n0.y < 0.0 ? -1.0 : 1.0, n0.z < 0.0 ? -1.0 : 1.0 );
	vec3 TX = vec3( 0.0, 0.0, -sg.x ), BX = vec3( 0.0, 1.0, 0.0 );
	vec3 TY = vec3( 1.0, 0.0, 0.0 ), BY = vec3( 0.0, 0.0, -sg.y );
	vec3 TZ = vec3( sg.z, 0.0, 0.0 ), BZ = vec3( 0.0, 1.0, 0.0 );
	vec3 P = vAiP;
	vec2 uX = vec2( dot( P, TX ), P.y ), uY = vec2( P.x, dot( P, BY ) ), uZ = vec2( dot( P, TZ ), P.y );
	vec2 bX = uX * aiTile.x, bY = uY * aiTile.x, bZ = uZ * aiTile.x;
	vec4 aX = texture2D( aiT0, bX ), aY = texture2D( aiT0, bY ), aZ = texture2D( aiT0, bZ );
	vec4 nX = texture2D( aiT1, bX ), nY = texture2D( aiT1, bY ), nZ = texture2D( aiT1, bZ );
	bool surf = aiGhost.x <= 0.0 && vAiCloth.x < 0.5;
	float msc = aiTile.y * ( surf && vAiCloth.z > 0.0 ? vAiCloth.z : 1.0 );
	vec2 mXc = uX * msc, mYc = uY * msc, mZc = uZ * msc;
	vec4 mk = texture2D( aiMask, mXc ) * w.x + texture2D( aiMask, mYc ) * w.y + texture2D( aiMask, mZc ) * w.z;
	vec4 A = aX * w.x + aY * w.y + aZ * w.z;
	aiAO = A.a;
	aiR = nX.z * w.x + nY.z * w.y + nZ.z * w.z;
	vec2 tX = ( nX.xy * 2.0 - 1.0 ) * aiTile.z, tY = ( nY.xy * 2.0 - 1.0 ) * aiTile.z, tZ = ( nZ.xy * 2.0 - 1.0 ) * aiTile.z;
	vec3 pert = w.x * ( TX * tX.x + BX * tX.y ) + w.y * ( TY * tY.x + BY * tY.y ) + w.z * ( TZ * tZ.x + BZ * tZ.y );
	aiNW = normalize( n0 + pert );
	aiCrack = mk.r * vAiMat.w;
	aiRune = mk.b * vAiMat.w;
	aiNoise = mk.a;
	vec3 alb = A.rgb * aiTile.w;
	alb *= 1.0 - aiGlow.z * mk.g * vAiMat.w;
	diffuseColor.rgb *= alb;
	// singed, tattered hems (battle-mage cloak): noise eats the last few cm
	if ( surf && vAiCloth.w > 0.0 ) {
		float hem = smoothstep( 0.82, 1.0, vAiCloth.y );
		if ( mk.a < hem * vAiCloth.w * 0.9 ) discard;
		diffuseColor.rgb *= 1.0 - 0.55 * hem * vAiCloth.w;
	}
	// dissolve (burn away with an ember edge)
	if ( aiDissolve.x > 0.0 ) {
		float t = aiNoise * 0.85 + 0.15 * mk.g - aiDissolve.x * 1.08 + 0.04;
		if ( t < 0.0 ) discard;
		aiEdge = 1.0 - smoothstep( 0.0, aiDissolve.y, t );
		diffuseColor.rgb *= mix( 1.0, 0.12, 1.0 - smoothstep( 0.0, aiDissolve.z, t ) );
	}
	if ( aiGhost.x > 0.0 ) {
		vec3 vd = normalize( vViewPosition );
		vec3 vn = normalize( vAiM * n0 );
		float ndv = abs( dot( vn, vd ) );
		float fr = 1.0 - ndv;
		float fres = fr * fr;
		float mode = vAiMat.w;
		float lumC = clamp( dot( vColor.rgb, vec3( 1.0 ) ), 0.0, 1.0 );
		if ( mode > 2.5 ) {
			// mist wisp: soft across the ribbon, fading toward its tip, scrolling noise
			float across = 1.0 - abs( vAiCloth.x * 2.0 - 1.0 );
			float nz = texture2D( aiMask, vec2( vAiCloth.x * 0.45 + vAiCloth.z * 0.137, vAiCloth.y * 0.7 - aiTime * 0.11 + vAiCloth.z * 0.071 ) ).a;
			float a = smoothstep( 0.0, 0.8, across ) * smoothstep( 0.0, 0.15, vAiCloth.y ) * ( 1.0 - vAiCloth.y ) * smoothstep( 0.18, 0.75, nz );
			diffuseColor.a *= clamp( vAiMat.y * aiGhost.x * a, 0.0, 1.0 );
			aiCrack = a * lumC * 0.8;
		} else if ( mode > 1.5 ) {
			// hood void: black at the centre, melting into the cowl at grazing angles.
			// Only the side facing the viewer counts (an inward-facing lining is
			// invisible from outside the cowl, so it never darkens the hood).
			if ( !gl_FrontFacing ) discard;
			diffuseColor.a *= clamp( vAiMat.y * ndv * ndv, 0.0, 1.0 );
			diffuseColor.rgb *= 0.0;
			aiCrack = 0.0;
		} else {
			// robe / hood / spectral hands; mode 1 = tattered, eroding hem
			float tat = texture2D( aiMask, vec2( vAiCloth.x * 1.7 + vAiCloth.z * 0.31, vAiCloth.y * 0.9 + vAiCloth.z * 0.17 - aiTime * 0.3 * 0.18 ) ).a;
			float hem = smoothstep( 0.45, 1.0, vAiCloth.y ) * mode;
			if ( tat < hem * aiGhost.z * 0.95 ) discard;
			float wn = texture2D( aiMask, mYc * 0.7 + vec2( 0.0, aiTime * 0.07 ) ).a;
			float wisp = 0.55 + 0.9 * wn;
			float hemFade = 1.0 - 0.55 * hem;
			diffuseColor.a *= clamp( vAiMat.y * aiGhost.x * ( 0.14 + 1.3 * fres ) * wisp * hemFade, 0.0, 1.0 );
			diffuseColor.rgb *= mix( 1.0, 0.25, aiGhost.w * ( 1.0 - fres ) * mode );
			// rim follows the cloth's own brightness: dark void / face stay dark
			aiCrack = fres * lumC * ( 0.75 + 0.5 * wn );
		}
	}
}
`;

const FRAG_ROUGH = /* glsl */`float roughnessFactor = clamp( vAiMat.x + ( aiR - 0.6 ) * 0.55, 0.04, 1.0 );`;
const FRAG_METAL = /* glsl */`float metalnessFactor = aiGhost.x > 0.0 ? 0.0 : clamp( vAiMat.y, 0.0, 1.0 );`;

const FRAG_NORMAL = /* glsl */`
normal = normalize( vAiM * aiNW );
#ifdef DOUBLE_SIDED
	normal *= faceDirection;
#endif
`;

const FRAG_EMIS = /* glsl */`
#include <emissivemap_fragment>
{
	float pulse = 1.0 + aiGlow.w * ( 0.55 * sin( aiTime * 2.1 + vAiP.y * 4.0 + vAiP.x * 2.0 ) + 0.45 * sin( aiTime * 5.3 - vAiP.y * 9.0 ) );
	if ( aiGhost.x > 0.0 ) {
		totalEmissiveRadiance += aiGhostRim * ( aiCrack * aiGhost.y + vAiMat.z ) * pulse * aiGlow.x * ( 1.0 + 0.6 * aiFar );
	} else {
		float e = vAiMat.z * mix( 1.0, aiCrack * 1.6 + aiRune * aiGlow.y, step( 0.5, vAiMat.w ) );
		totalEmissiveRadiance += aiEmis * e * aiGlow.x * pulse * ( 1.0 + 0.6 * aiFar );
		// readability rim: cold/ember fresnel, masked by the albedo tint (voids stay black)
		// geometric normal (not the knit/stone detail normal) so the rim traces the silhouette only
		vec3 gN = normalize( vAiM * normalize( vAiN ) );
		#ifdef DOUBLE_SIDED
			gN *= faceDirection;
		#endif
		float ndv = clamp( dot( gN, normalize( vViewPosition ) ), 0.0, 1.0 );
		float lum = max( vColor.r, max( vColor.g, vColor.b ) );
		float rm = pow( 1.0 - ndv, aiRim.w ) * smoothstep( 0.012, 0.06, lum ) * ( 0.45 + 1.65 * aiFar );
		totalEmissiveRadiance += aiRim.rgb * rm * ( 1.0 - aiEdge );
		if ( vAiCloth.x > 0.5 ) {
			totalEmissiveRadiance = vColor.rgb * vAiGlow * aiGlow.x * ( 1.0 + 1.5 * aiFar );
			diffuseColor.rgb = vec3( 0.0 );
		}
	}
	totalEmissiveRadiance += aiDissolveCol * aiEdge * 6.0;
	totalEmissiveRadiance += aiFlashCol * aiDissolve.w;
}
`;

const FRAG_AO = /* glsl */`
{
	reflectedLight.indirectDiffuse *= aiAO;
	reflectedLight.directDiffuse *= mix( 1.0, aiAO, 0.5 );
}
`;

function patch(shader, u) {
  Object.assign(shader.uniforms, u);
  let v = shader.vertexShader;
  v = rep(v, 'common', '#include <common>\n' + VERT_PARS);
  v = rep(v, 'begin_vertex', VERT_BEGIN);
  v = rep(v, 'project_vertex', VERT_PROJECT);
  shader.vertexShader = v;
  let f = shader.fragmentShader;
  f = rep(f, 'common', '#include <common>\n' + FRAG_PARS);
  f = rep(f, 'map_fragment', FRAG_MAP);
  f = rep(f, 'roughnessmap_fragment', FRAG_ROUGH);
  f = rep(f, 'metalnessmap_fragment', FRAG_METAL);
  f = rep(f, 'normal_fragment_maps', FRAG_NORMAL);
  f = rep(f, 'emissivemap_fragment', FRAG_EMIS);
  f = rep(f, 'aomap_fragment', FRAG_AO);
  shader.fragmentShader = f;
}

/**
 * Surface material (opaque). spec: { set:{t0,t1}, mask, tile, maskTile, normal=1, gain=2,
 *   emis:[r,g,b], glow:[gain, rune, darken, pulse], dissolveCol, flashCol }
 */
export function makeSurf(spec, shared = {}) {
  const u = {
    aiT0: { value: spec.set.t0 }, aiT1: { value: spec.set.t1 }, aiMask: { value: spec.mask },
    aiTile: { value: new THREE.Vector4(1 / (spec.tile || 1), 1 / (spec.maskTile || 1.5), spec.normal ?? 1, spec.gain ?? 2) },
    aiEmis: { value: new THREE.Color(...(spec.emis || [0, 0, 0])) },
    aiGlow: { value: new THREE.Vector4(...(spec.glow || [1, 0.6, 0.5, 0.25])) },
    aiDissolve: { value: new THREE.Vector4(0, 0.06, 0.16, 0) },
    aiDissolveCol: { value: new THREE.Color(...(spec.dissolveCol || [2.4, 0.9, 0.25])) },
    aiFlashCol: { value: new THREE.Color(...(spec.flashCol || [0.9, 0.45, 0.2])) },
    aiGlowCh: { value: new THREE.Vector4(1, 1, 1, 1) },
    aiDrift: { value: new THREE.Vector4(0, 0, 0, 1) },
    aiGhost: { value: new THREE.Vector4(0, 0, 0, 0) },
    aiGhostRim: { value: new THREE.Color(0, 0, 0) },
    aiRim: { value: new THREE.Vector4(...(spec.rim || [0, 0, 0, 3])) },
    aiTime: AI_TIME,
    ...shared,
  };
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: spec.env ?? 1, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
  });
  m.onBeforeCompile = (sh) => patch(sh, u);
  m.customProgramCacheKey = () => 'ai-surf';
  m.name = 'ai-surf:' + (spec.name || '');
  m.userData.ai = u;
  return m;
}

/** Ghost material (wraith). spec: { mask, set, tile, maskTile, rim:[r,g,b], ghost:[opacity, rim, tatter, inner] } */
export function makeGhost(spec, shared = {}) {
  const u = {
    aiT0: { value: spec.set.t0 }, aiT1: { value: spec.set.t1 }, aiMask: { value: spec.mask },
    aiTile: { value: new THREE.Vector4(1 / (spec.tile || 1), 1 / (spec.maskTile || 1.2), spec.normal ?? 0.6, spec.gain ?? 2) },
    aiEmis: { value: new THREE.Color(0, 0, 0) },
    aiGlow: { value: new THREE.Vector4(1, 0, 0, 0.18) },
    aiDissolve: { value: new THREE.Vector4(0, 0.1, 0.05, 0) },
    aiDissolveCol: { value: new THREE.Color(...(spec.dissolveCol || [0.6, 0.9, 1.6])) },
    aiFlashCol: { value: new THREE.Color(0.5, 0.7, 1.0) },
    aiGhost: { value: new THREE.Vector4(...(spec.ghost || [0.85, 1.6, 0.9, 0.7])) },
    aiGhostRim: { value: new THREE.Color(...(spec.rim || [0.45, 0.7, 1.1])) },
    aiDrift: { value: new THREE.Vector4(0, 0, 0, 1) },
    aiGlowCh: { value: new THREE.Vector4(1, 1, 1, 1) },
    aiRim: { value: new THREE.Vector4(0, 0, 0, 3) },
    aiTime: AI_TIME,
    ...shared,
  };
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  m.forceSinglePass = true;     // one draw (unsorted faces are fine for a translucent spectre)
  m.onBeforeCompile = (sh) => patch(sh, u);
  m.customProgramCacheKey = () => 'ai-surf';
  m.name = 'ai-surf:ghost';
  m.userData.ai = u;
  return m;
}
