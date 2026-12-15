// onBeforeCompile patches. One patch per FAMILY; every material of a family
// injects identical GLSL and differs only in uniform values, so three.js
// shares one program per family (customProgramCacheKey = family key).
//
// Texture packing (see gen/lib.js pack()):
//   T0 rgba = sRGB albedo + AO (or alpha for alpha-tested / transparent)
//   T1 rgba = normal.xy, roughness, metalness
//   detail rgba = normal.xy, roughness offset (0.5 = 0), albedo factor (0.5 = 1)

const PARS_COMMON = /* glsl */`
uniform sampler2D tpDetail;
uniform vec4 tpScale;    // x,y = repeats per metre (u,v) | z = detail repeats / texture repeat | w = triplanar sharpness
uniform vec4 tpStr;      // x = normal strength, y = detail normal, z = detail albedo/rough, w = AO strength (indirect)
uniform vec4 tpPBR;      // x = roughness scale, y = roughness bias, z = metalness scale, w = AO on direct light
uniform vec4 tpEmis;     // rgb = emissive-from-albedo colour, w = vertical gradient start (uv family, <0 = off)
uniform float tpTime;
float tpAO = 1.0; float tpRough = 1.0; float tpMetal = 0.0;
`;

const PARS_TRI_FRAG = /* glsl */`
uniform sampler2D tpT0;
uniform sampler2D tpT1;
uniform highp sampler3D tpMacro;
uniform vec4 tpMacroA;   // x = tint strength, y = roughness variation, z = vertical streaks, w = brightness variation
uniform vec3 tpTint;     // macro tint (multiplier)
uniform vec4 tpWet;      // x = puddles, y = wetness, z = puddle frequency (1/m), w = macro frequency (1/m)
varying vec3 vTpPos;
#ifdef TP_OBJECT
varying vec3 vTpObjN;
varying mat3 vTpM;
#endif
vec3 tpNW = vec3( 0.0, 1.0, 0.0 );
`;

const PARS_TRI_VERT = /* glsl */`
varying vec3 vTpPos;
#ifdef TP_OBJECT
varying vec3 vTpObjN;
varying mat3 vTpM;
#endif
`;

const VERT_TRI = /* glsl */`
#include <project_vertex>
#ifdef TP_OBJECT
	vTpPos = transformed;
	#ifdef USE_INSTANCING
		vTpPos += instanceMatrix[3].xyz;
		vTpM = normalMatrix * mat3( instanceMatrix );
	#else
		vTpM = normalMatrix;
	#endif
	vTpObjN = objectNormal;
#else
	vec4 tpWP = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
		tpWP = batchingMatrix * tpWP;
	#endif
	#ifdef USE_INSTANCING
		tpWP = instanceMatrix * tpWP;
	#endif
	vTpPos = ( modelMatrix * tpWP ).xyz;
#endif
`;

// Triplanar sample (replaces <map_fragment>). Produces diffuseColor, tpNW
// (perturbed normal in mapping space), tpRough, tpMetal, tpAO.
const FRAG_TRI = /* glsl */`
{
	float tpFace = gl_FrontFacing ? 1.0 : -1.0;
	#ifdef TP_OBJECT
		vec3 tpNg = normalize( vTpObjN );
		#ifdef DOUBLE_SIDED
			tpNg *= tpFace;
		#endif
	#else
		#ifdef FLAT_SHADED
			vec3 tpNv = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
		#else
			vec3 tpNv = normalize( vNormal );
		#endif
		#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
			tpNv *= tpFace;
		#endif
		vec3 tpNg = normalize( ( vec4( tpNv, 0.0 ) * viewMatrix ).xyz );
	#endif
	vec3 tpP = vTpPos;
	vec3 tpW = pow( abs( tpNg ), vec3( tpScale.w ) );
	tpW /= ( tpW.x + tpW.y + tpW.z );
	vec3 tpS = vec3( tpNg.x < 0.0 ? -1.0 : 1.0, tpNg.y < 0.0 ? -1.0 : 1.0, tpNg.z < 0.0 ? -1.0 : 1.0 );
	vec3 TX = vec3( 0.0, 0.0, -tpS.x ), BX = vec3( 0.0, 1.0, 0.0 );
	vec3 TY = vec3( 1.0, 0.0, 0.0 ), BY = vec3( 0.0, 0.0, -tpS.y );
	vec3 TZ = vec3( tpS.z, 0.0, 0.0 ), BZ = vec3( 0.0, 1.0, 0.0 );
	vec2 uvX = vec2( dot( tpP, TX ), tpP.y ) * tpScale.xy;
	vec2 uvY = vec2( tpP.x, dot( tpP, BY ) ) * tpScale.xy;
	vec2 uvZ = vec2( dot( tpP, TZ ), tpP.y ) * tpScale.xy;
#ifdef TP_WATER
	vec2 wuv = vec2( tpP.x, -tpP.z ) * tpScale.xy;
	vec4 a0 = texture2D( tpT0, wuv );
	vec4 n1 = texture2D( tpT1, wuv + vec2( tpTime * 0.021, tpTime * 0.009 ) );
	vec4 n2 = texture2D( tpT1, wuv * 1.73 + vec2( -tpTime * 0.017, tpTime * 0.026 ) + 0.37 );
	vec2 tw = ( n1.xy + n2.xy - 1.0 ) * tpStr.x;
	tpNW = normalize( tpNg + TY * tw.x + BY * tw.y );
	vec3 tpAlb = a0.rgb;
	tpRough = 0.5 * ( n1.z + n2.z ); tpMetal = 0.0; tpAO = 1.0;
#else
	vec4 aX = texture2D( tpT0, uvX ), aY = texture2D( tpT0, uvY ), aZ = texture2D( tpT0, uvZ );
	vec4 nX = texture2D( tpT1, uvX ), nY = texture2D( tpT1, uvY ), nZ = texture2D( tpT1, uvZ );
	vec4 tpA = aX * tpW.x + aY * tpW.y + aZ * tpW.z;
	vec3 tpAlb = tpA.rgb;
	tpAO = tpA.a;
	tpRough = nX.z * tpW.x + nY.z * tpW.y + nZ.z * tpW.z;
	tpMetal = nX.w * tpW.x + nY.w * tpW.y + nZ.w * tpW.z;
	vec2 tX = ( nX.xy * 2.0 - 1.0 ) * tpStr.x, tY = ( nY.xy * 2.0 - 1.0 ) * tpStr.x, tZ = ( nZ.xy * 2.0 - 1.0 ) * tpStr.x;
	vec3 tpPert = tpW.x * ( TX * tX.x + BX * tX.y ) + tpW.y * ( TY * tY.x + BY * tY.y ) + tpW.z * ( TZ * tZ.x + BZ * tZ.y );
	// fine detail on the dominant projection (gradients taken before the switch: no seams)
	vec2 dX = uvX * tpScale.z, dY = uvY * tpScale.z, dZ = uvZ * tpScale.z;
	vec2 gX1 = dFdx( dX ), gX2 = dFdy( dX ), gY1 = dFdx( dY ), gY2 = dFdy( dY ), gZ1 = dFdx( dZ ), gZ2 = dFdy( dZ );
	vec2 dUV = dZ, g1 = gZ1, g2 = gZ2; vec3 TD = TZ, BD = BZ;
	if ( tpW.x > tpW.y && tpW.x > tpW.z ) { dUV = dX; g1 = gX1; g2 = gX2; TD = TX; BD = BX; }
	else if ( tpW.y > tpW.z ) { dUV = dY; g1 = gY1; g2 = gY2; TD = TY; BD = BY; }
	vec4 dt = textureGrad( tpDetail, dUV, g1, g2 );
	tpPert += ( TD * ( dt.x * 2.0 - 1.0 ) + BD * ( dt.y * 2.0 - 1.0 ) ) * tpStr.y;
	tpAlb *= 1.0 + ( dt.w - 0.5 ) * 2.0 * tpStr.z;
	tpRough += ( dt.z - 0.5 ) * 2.0 * tpStr.z;
	// macro variation from a tileable 3D noise volume (no projection seams, kills tiling)
	vec3 mp = tpP * tpWet.w;
	vec4 m1 = texture( tpMacro, mp );
	vec4 m2 = texture( tpMacro, mp * vec3( 2.3, 0.21, 2.3 ) + vec3( 0.37, 0.11, 0.73 ) );
	float tint = smoothstep( 0.3, 0.75, m1.r );
	tpAlb = mix( tpAlb, tpAlb * tpTint, tint * tpMacroA.x );
	tpAlb *= 1.0 + ( m1.g - 0.5 ) * 2.0 * tpMacroA.w;
	tpRough += ( m1.b - 0.5 ) * 2.0 * tpMacroA.y;
	float vert = 1.0 - abs( tpNg.y );
	float streak = smoothstep( 0.5, 0.78, m2.a ) * smoothstep( 0.35, 0.65, m1.a ) * vert * tpMacroA.z;
	tpAlb = mix( tpAlb, tpAlb * tpTint * 0.55, streak );
	tpRough -= streak * 0.08;
	// rain: wet darkening and puddles that fill cavities first (up-facing only)
	#ifndef TP_OBJECT
	if ( tpWet.x + tpWet.y > 0.0 ) {
		float up = smoothstep( 0.6, 0.92, tpNg.y );
		float pz = texture( tpMacro, vec3( tpP.x * tpWet.z, 0.27, tpP.z * tpWet.z ) ).b;
		float puddle = smoothstep( 0.62, 0.72, pz * 0.9 + ( 1.0 - tpAO ) * 0.55 + tpWet.x * 0.35 ) * up * step( 0.001, tpWet.x );
		float wet = clamp( tpWet.y * up + puddle, 0.0, 1.0 );
		tpAlb *= mix( 1.0, 0.6, wet * ( 1.0 - tpMetal ) );
		tpRough = mix( tpRough, tpRough * 0.45, wet );
		tpRough = mix( tpRough, 0.03, puddle );
		tpPert *= 1.0 - puddle * 0.92;
		tpAO = mix( tpAO, 1.0, puddle * 0.7 );
	}
	#endif
	tpNW = normalize( tpNg + tpPert );
#endif
	diffuseColor.rgb *= tpAlb;
	// geometric specular anti-aliasing (normal-map variance widens the lobe)
	vec3 dnx = dFdx( tpNW ), dny = dFdy( tpNW );
	float tpVar = 0.25 * ( dot( dnx, dnx ) + dot( dny, dny ) );
	tpRough = clamp( tpRough * tpPBR.x + tpPBR.y, 0.0, 1.0 );
	tpRough = sqrt( clamp( tpRough * tpRough + min( 2.0 * tpVar, 0.2 ), 0.0, 1.0 ) );
	tpMetal = clamp( tpMetal * tpPBR.z, 0.0, 1.0 );
	tpAO = mix( 1.0, tpAO, tpStr.w );
}
`;

// UV family (replaces <map_fragment>): map = T0, normalMap = T1.
const FRAG_UV = /* glsl */`
vec4 tpT1s = texture2D( normalMap, vNormalMapUv );
{
	vec4 tpT0s = texture2D( map, vMapUv );
	vec3 tpAlb = tpT0s.rgb;
	#if defined( USE_ALPHATEST ) || ! defined( OPAQUE )
		diffuseColor.a *= tpT0s.a;
		tpAO = 1.0;
	#else
		tpAO = mix( 1.0, tpT0s.a, tpStr.w );
	#endif
	tpRough = clamp( tpT1s.z * tpPBR.x + tpPBR.y, 0.0, 1.0 );
	tpMetal = clamp( tpT1s.w * tpPBR.z, 0.0, 1.0 );
	if ( tpStr.y > 0.0 ) {
		vec4 dt = texture2D( tpDetail, vMapUv * tpScale.z );
		tpT1s.xy += ( dt.xy - 0.5 ) * tpStr.y;
		tpAlb *= 1.0 + ( dt.w - 0.5 ) * 2.0 * tpStr.z;
		tpRough = clamp( tpRough + ( dt.z - 0.5 ) * 2.0 * tpStr.z, 0.0, 1.0 );
	}
	diffuseColor.rgb *= tpAlb;
}
`;

// instance / vertex colour tints dielectric parts only (gilt stays gold)
const FRAG_COLOR = /* glsl */`
#if defined( USE_COLOR_ALPHA )
	diffuseColor *= vec4( mix( vColor.rgb, vec3( 1.0 ), tpMetal ), vColor.a );
#elif defined( USE_COLOR )
	diffuseColor.rgb *= mix( vColor.rgb, vec3( 1.0 ), tpMetal );
#endif
`;

const FRAG_ROUGH = /* glsl */`float roughnessFactor = roughness * tpRough;`;
const FRAG_METAL = /* glsl */`float metalnessFactor = metalness * tpMetal;`;

const FRAG_NORMAL_TRI = /* glsl */`
#ifdef TP_OBJECT
	normal = normalize( vTpM * tpNW );
#else
	normal = normalize( ( viewMatrix * vec4( tpNW, 0.0 ) ).xyz );
#endif
`;

const FRAG_NORMAL_UV = /* glsl */`
{
	vec3 mapN = vec3( ( tpT1s.xy * 2.0 - 1.0 ) * tpStr.x * normalScale, 1.0 );
	normal = normalize( tbn * mapN );
	vec3 dnx = dFdx( normal ), dny = dFdy( normal );
	float tpVar = 0.25 * ( dot( dnx, dnx ) + dot( dny, dny ) );
	roughnessFactor = sqrt( clamp( roughnessFactor * roughnessFactor + min( 2.0 * tpVar, 0.2 ), 0.0, 1.0 ) );
}
`;

const FRAG_EMISSIVE = /* glsl */`
#include <emissivemap_fragment>
{
	float tpG = 1.0;
	#ifdef TP_UV
		if ( tpEmis.w >= 0.0 ) tpG = smoothstep( tpEmis.w, 1.0, vMapUv.y );
	#endif
	totalEmissiveRadiance += tpEmis.rgb * diffuseColor.rgb * ( 1.0 - tpMetal ) * tpG;
	#ifdef TP_WATER
		float fr = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 5.0 );
		totalEmissiveRadiance += tpEmis.rgb * fr * 8.0;
	#endif
}
`;

const FRAG_AO = /* glsl */`
{
	reflectedLight.indirectDiffuse *= tpAO;
	#if defined( USE_CLEARCOAT )
		clearcoatSpecularIndirect *= tpAO;
	#endif
	#if defined( USE_SHEEN )
		sheenSpecularIndirect *= tpAO;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD )
		float tpDotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		reflectedLight.indirectSpecular *= computeSpecularOcclusion( tpDotNV, tpAO, material.roughness );
	#endif
	float tpAOd = mix( 1.0, tpAO, tpPBR.w );
	reflectedLight.directDiffuse *= tpAOd;
	reflectedLight.directSpecular *= mix( 1.0, tpAOd, 0.5 );
}
`;

// Transparent glass: reflections must not fade with coverage. Straight-alpha
// blending gives C*a + dst*(1-a); output C' = (diffuse*a + spec) / a' with
// a' = a + (1-a)*spec so the specular survives and dims what lies behind.
const FRAG_OPAQUE_UV = /* glsl */`
#include <opaque_fragment>
#if ! defined( OPAQUE ) && ! defined( USE_ALPHATEST )
{
	vec3 tpSpec = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
	float tpA = diffuseColor.a;
	float tpSl = clamp( max( max( tpSpec.r, tpSpec.g ), tpSpec.b ), 0.0, 1.0 );
	float tpA2 = tpA + ( 1.0 - tpA ) * tpSl;
	gl_FragColor = vec4( ( ( outgoingLight - tpSpec ) * tpA + tpSpec ) / max( tpA2, 1e-3 ), tpA2 );
}
#endif
`;

function rep(src, chunk, code) {
  const key = `#include <${chunk}>`;
  if (!src.includes(key)) throw new Error(`materials: shader chunk ${chunk} not found`);
  return src.replace(key, code);
}

/** Patch for the triplanar families (world or object space; optional water). */
export function patchTri(shader, uniforms, { object = false, water = false } = {}) {
  Object.assign(shader.uniforms, uniforms);
  const defs = (object ? '#define TP_OBJECT\n' : '') + (water ? '#define TP_WATER\n' : '') + '#define TP_TRI\n';
  shader.vertexShader = defs + rep(rep(shader.vertexShader, 'common', '#include <common>\n' + PARS_TRI_VERT), 'project_vertex', VERT_TRI);
  let f = defs + shader.fragmentShader;
  f = rep(f, 'common', '#include <common>\n' + PARS_COMMON + PARS_TRI_FRAG);
  f = rep(f, 'map_fragment', FRAG_TRI);
  f = rep(f, 'color_fragment', FRAG_COLOR);
  f = rep(f, 'roughnessmap_fragment', FRAG_ROUGH);
  f = rep(f, 'metalnessmap_fragment', FRAG_METAL);
  f = rep(f, 'normal_fragment_maps', FRAG_NORMAL_TRI);
  f = rep(f, 'emissivemap_fragment', FRAG_EMISSIVE);
  f = rep(f, 'aomap_fragment', FRAG_AO);
  shader.fragmentShader = f;
}

/** Patch for the UV families (standard / physical; opaque, alpha-test, transparent). */
export function patchUV(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  let f = '#define TP_UV\n' + shader.fragmentShader;
  f = rep(f, 'common', '#include <common>\n' + PARS_COMMON);
  f = rep(f, 'map_fragment', FRAG_UV);
  f = rep(f, 'color_fragment', FRAG_COLOR);
  f = rep(f, 'roughnessmap_fragment', FRAG_ROUGH);
  f = rep(f, 'metalnessmap_fragment', FRAG_METAL);
  f = rep(f, 'normal_fragment_maps', FRAG_NORMAL_UV);
  f = rep(f, 'emissivemap_fragment', FRAG_EMISSIVE);
  f = rep(f, 'aomap_fragment', FRAG_AO);
  f = rep(f, 'opaque_fragment', FRAG_OPAQUE_UV);
  shader.fragmentShader = f;
}

/** Flame / arcane glow on MeshBasicMaterial (additive). */
export function patchEmissive(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  let f = shader.fragmentShader;
  f = rep(f, 'common', '#include <common>\nuniform float tpTime;\nuniform vec4 tpFlame; // x = flicker warp, y = use sprite shape, z = intensity flicker, w = phase\n');
  f = rep(f, 'map_fragment', /* glsl */`
#ifdef USE_MAP
{
	float tt = tpTime * 3.0 + tpFlame.w;
	vec2 fuv = vMapUv;
	float wv = ( sin( fuv.y * 9.0 + tt * 2.3 ) * 0.045 + sin( fuv.y * 17.0 - tt * 3.7 ) * 0.022 ) * fuv.y * fuv.y * tpFlame.x;
	fuv.x += wv;
	fuv.y = fuv.y * ( 1.0 + 0.06 * tpFlame.x * sin( tt * 1.3 ) ) ;
	vec4 sp = texture2D( map, fuv );
	diffuseColor.rgb *= mix( vec3( 1.0 ), sp.rgb, tpFlame.y );
	diffuseColor.a *= mix( 1.0, sp.a, tpFlame.y );
	diffuseColor.rgb *= 1.0 + tpFlame.z * ( sin( tt * 1.7 ) * 0.07 + sin( tt * 4.3 + 1.0 ) * 0.05 + sin( tt * 9.1 ) * 0.025 );
}
#endif
`);
  shader.fragmentShader = f;
}
