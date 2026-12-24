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
uniform vec4 tpMacroA;   // x = tint strength, y = roughness variation, z = drip streaks, w = brightness variation
uniform vec3 tpTint;     // macro tint (multiplier)
uniform vec4 tpWet;      // x = puddles, y = wetness, z = puddle frequency (1/m), w = macro frequency (1/m)
uniform vec4 tpGrime;    // x = ground-contact band, y = torch soot, z = edge wear (lighter arrises), w = hand polish
uniform vec4 tpGround;   // up-facing: x = floor/wall junction dirt, y = traffic roughness delta, z = traffic contrast loss, w = traffic albedo delta
uniform vec4 tpMoss;     // x = coverage, y = cavity bias (gaps first), z = frequency (1/m), w = fuzz (grazing sheen)
uniform vec4 tpPOM;      // x = parallax depth (m, 0 = off; T1.a = height instead of metalness), y = course-row shuffle
uniform vec4 tpSpill;    // lawn edges (grime map B.b/B.a): x = grass spill onto this surface, y = lawn thins to soil at its own edge
uniform highp sampler2D tpGrimeMap;
uniform vec4 tpGrimeW;   // level region: minX, minZ, 1/res, enabled
uniform vec4 tpGrimeT;   // 1/texW, 1/texH, nx, nz
uniform vec4 tpGrimeS;   // showcase region: minX, minZ, enabled, row offset
uniform vec4 tpGrimeS2;  // showcase: sx, sz
varying vec3 vTpPos;
#ifdef TP_OBJECT
varying vec3 vTpObjN;
varying mat3 vTpM;
#endif
vec3 tpNW = vec3( 0.0, 1.0, 0.0 );
// world grime map (see grime.js): A = floor y, sky exposure, soot, soot y; B = traffic, wall proximity, lawn coverage, lawn y
void tpGrimeFetch( vec2 xz, out vec4 gA, out vec4 gB ) {
	gA = vec4( -1000.0, 1.0, 0.0, -1000.0 ); gB = vec4( 0.0 );
	vec2 t = ( xz - tpGrimeW.xy ) * tpGrimeW.z;
	vec2 sz = tpGrimeT.zw; float row = 0.0;
	bool ok = tpGrimeW.w > 0.5 && t.x >= 0.0 && t.y >= 0.0 && t.x <= sz.x && t.y <= sz.y;
	if ( ! ok && tpGrimeS.z > 0.5 ) {
		t = ( xz - tpGrimeS.xy ) * tpGrimeW.z; sz = tpGrimeS2.xy; row = tpGrimeS.w;
		ok = t.x >= 0.0 && t.y >= 0.0 && t.x <= sz.x && t.y <= sz.y;
	}
	if ( ok ) {
		t = clamp( t, vec2( 0.5 ), sz - 0.5 );
		gA = textureLod( tpGrimeMap, vec2( t.x, t.y + row ) * tpGrimeT.xy, 0.0 );
		gB = textureLod( tpGrimeMap, vec2( t.x + sz.x + 2.0, t.y + row ) * tpGrimeT.xy, 0.0 );
		gB.rgb = clamp( gB.rgb, 0.0, 1.0 );
	}
}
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
	// gradients first (parallax and branches below must not disturb them)
	vec2 gX1 = dFdx( uvX ), gX2 = dFdy( uvX ), gY1 = dFdx( uvY ), gY2 = dFdy( uvY ), gZ1 = dFdx( uvZ ), gZ2 = dFdy( uvZ );
	float tpUp = smoothstep( 0.55, 0.85, tpNg.y );
	float tpVert = 1.0 - tpUp;
	vec4 gA = vec4( -1000.0, 1.0, 0.0, -1000.0 ), gB = vec4( 0.0 );
	// course-row shuffle: every tile row (bounded by a bed joint) gets its own
	// horizontal offset, so coursed masonry stops repeating in 2D
	if ( tpPOM.y > 0.0 ) {
		uvX.x += fract( sin( floor( uvX.y ) * 91.7 + 3.1 ) * 437.58 ) * tpPOM.y;
		uvY.x += fract( sin( floor( uvY.y ) * 91.7 + 7.3 ) * 437.58 ) * tpPOM.y;
		uvZ.x += fract( sin( floor( uvZ.y ) * 91.7 + 1.9 ) * 437.58 ) * tpPOM.y;
	}
	#ifndef TP_OBJECT
	vec3 tpV = normalize( cameraPosition - tpP );
	// walls read the map half a metre out into the room they face
	tpGrimeFetch( tpP.xz + tpNg.xz * 0.5, gA, gB );
	// parallax occlusion mapping on the top projection (T1.a = height)
	if ( tpPOM.x > 0.0 ) {
		if ( tpUp > 0.0 ) {
			vec2 pd = vec2( tpV.x, - tpV.z ) / max( tpV.y, 0.22 ) * tpScale.xy * tpPOM.x;
			const int TPN = 12;
			float lay = 1.0 / float( TPN );
			vec2 cuv = uvY, puv = uvY;
			float cd = 0.0, pdp = 0.0;
			float h = textureGrad( tpT1, cuv, gY1, gY2 ).a, ph = h;
			for ( int i = 0; i < TPN; i ++ ) {
				if ( cd >= 1.0 - h ) break;
				puv = cuv; ph = h; pdp = cd;
				cuv -= pd * lay; cd += lay;
				h = textureGrad( tpT1, cuv, gY1, gY2 ).a;
			}
			float a0 = ( 1.0 - ph ) - pdp, a1 = cd - ( 1.0 - h );
			vec2 fuv = mix( puv, cuv, clamp( a0 / max( a0 + a1, 1e-4 ), 0.0, 1.0 ) );
			uvY = mix( uvY, fuv, tpUp );
		}
	}
	#endif
#ifdef TP_FAST
	// a projection that adds less than 1.5 % is dropped (continuously): flat walls and floors need one, not three
	tpW = max( tpW - 0.015, 0.0 ); tpW /= ( tpW.x + tpW.y + tpW.z );
	vec4 aX = vec4( 0.0 ), aY = vec4( 0.0 ), aZ = vec4( 0.0 ), nX = vec4( 0.5 ), nY = vec4( 0.5 ), nZ = vec4( 0.5 );
	if ( tpW.x > 0.0 ) { aX = textureGrad( tpT0, uvX, gX1, gX2 ); nX = textureGrad( tpT1, uvX, gX1, gX2 ); }
	if ( tpW.y > 0.0 ) { aY = textureGrad( tpT0, uvY, gY1, gY2 ); nY = textureGrad( tpT1, uvY, gY1, gY2 ); }
	if ( tpW.z > 0.0 ) { aZ = textureGrad( tpT0, uvZ, gZ1, gZ2 ); nZ = textureGrad( tpT1, uvZ, gZ1, gZ2 ); }
#else
	vec4 aX = textureGrad( tpT0, uvX, gX1, gX2 ), aY = textureGrad( tpT0, uvY, gY1, gY2 ), aZ = textureGrad( tpT0, uvZ, gZ1, gZ2 );
	vec4 nX = textureGrad( tpT1, uvX, gX1, gX2 ), nY = textureGrad( tpT1, uvY, gY1, gY2 ), nZ = textureGrad( tpT1, uvZ, gZ1, gZ2 );
#endif
	vec4 tpA = aX * tpW.x + aY * tpW.y + aZ * tpW.z;
	vec3 tpAlb = tpA.rgb;
	tpAO = tpA.a;
	tpRough = nX.z * tpW.x + nY.z * tpW.y + nZ.z * tpW.z;
	float tpT1a = nX.w * tpW.x + nY.w * tpW.y + nZ.w * tpW.z;
	tpMetal = tpPOM.x > 0.0 ? 0.0 : tpT1a;
	// 0 = deep (gaps / joints), 1 = proud surface
	float tpHgt = tpPOM.x > 0.0 ? tpT1a : clamp( tpAO * 1.2 - 0.1, 0.0, 1.0 );
	vec2 tX = ( nX.xy * 2.0 - 1.0 ) * tpStr.x, tY = ( nY.xy * 2.0 - 1.0 ) * tpStr.x, tZ = ( nZ.xy * 2.0 - 1.0 ) * tpStr.x;
	vec3 tpPert = tpW.x * ( TX * tX.x + BX * tX.y ) + tpW.y * ( TY * tY.x + BY * tY.y ) + tpW.z * ( TZ * tZ.x + BZ * tZ.y );
	// fine detail on the dominant projection (gradients taken before the switch: no seams)
	vec2 dX = uvX * tpScale.z, dY = uvY * tpScale.z, dZ = uvZ * tpScale.z;
	vec2 dUV = dZ, g1 = gZ1 * tpScale.z, g2 = gZ2 * tpScale.z; vec3 TD = TZ, BD = BZ;
	if ( tpW.x > tpW.y && tpW.x > tpW.z ) { dUV = dX; g1 = gX1 * tpScale.z; g2 = gX2 * tpScale.z; TD = TX; BD = BX; }
	else if ( tpW.y > tpW.z ) { dUV = dY; g1 = gY1 * tpScale.z; g2 = gY2 * tpScale.z; TD = TY; BD = BY; }
	vec4 dt = textureGrad( tpDetail, dUV, g1, g2 );
	tpPert += ( TD * ( dt.x * 2.0 - 1.0 ) + BD * ( dt.y * 2.0 - 1.0 ) ) * tpStr.y;
	tpAlb *= 1.0 + ( dt.w - 0.5 ) * 2.0 * tpStr.z;
	tpRough += ( dt.z - 0.5 ) * 2.0 * tpStr.z;
	// macro variation from a tileable 3D noise volume (no projection seams, kills tiling)
	vec3 mp = tpP * tpWet.w;
	vec4 m1 = texture( tpMacro, mp );
	vec4 m3 = texture( tpMacro, tpP * vec3( 0.61, 0.83, 0.61 ) + vec3( 0.13, 0.41, 0.77 ) );
	float tint = smoothstep( 0.3, 0.75, m1.r );
	tpAlb = mix( tpAlb, tpAlb * tpTint, tint * tpMacroA.x );
	tpAlb *= 1.0 + ( m1.g - 0.5 ) * 2.0 * tpMacroA.w;
	tpRough += ( m1.b - 0.5 ) * 2.0 * tpMacroA.y;
	float hAbove = vTpPos.y - gA.r;
	float tpExpo = gA.g;
	#ifdef TP_OBJECT
		hAbove = 1000.0; tpExpo = 0.5;
	#endif
	// drip streaks: thin vertical runs of dirty water, stronger outdoors, never at the very base
	if ( tpMacroA.z > 0.0 ) {
		float dn = texture( tpMacro, vec3( tpP.x * 1.35, tpP.y * 0.075, tpP.z * 1.35 ) + vec3( 0.21, 0.5, 0.63 ) ).a;
		float ds = texture( tpMacro, tpP * vec3( 0.23, 0.05, 0.23 ) + vec3( 0.47, 0.19, 0.05 ) ).r;
		float drip = smoothstep( 0.55, 0.78, dn ) * smoothstep( 0.42, 0.68, ds ) * tpVert;
		drip *= tpMacroA.z * ( 0.35 + 0.65 * tpExpo ) * smoothstep( 0.5, 1.4, hAbove );
		drip = clamp( drip * 1.6, 0.0, 1.0 );
		tpAlb = mix( tpAlb, tpAlb * mix( vec3( 0.62, 0.62, 0.58 ), tpTint * 0.6, 0.5 ), drip );
		tpRough -= 0.07 * drip;
	}
	// lighter worn arrises (cavity-inverse: the proud rims of blocks / stones)
	if ( tpGrime.z > 0.0 ) {
		float rim = clamp( ( tpAO - 0.82 ) * 5.0, 0.0, 1.0 ) * clamp( length( tpPert ) * 2.5, 0.0, 1.0 );
		tpAlb *= 1.0 + tpGrime.z * rim * ( 0.6 + 0.8 * m3.g );
	}
	#ifndef TP_OBJECT
	{
		// ground-contact grime on walls, risers and prop sides (fades out ~0.9 m above the floor)
		float gn = m3.r;
		float band = 1.0 - smoothstep( 0.0, 0.95, hAbove - 0.08 + ( gn - 0.5 ) * 0.55 );
		band *= smoothstep( -0.45, -0.05, hAbove ) * tpVert * tpGrime.x;
		float splash = ( 1.0 - smoothstep( 0.0, 0.28, hAbove + ( m3.g - 0.5 ) * 0.22 ) ) * band;
		tpAlb = mix( tpAlb, tpAlb * vec3( 0.58, 0.54, 0.47 ), band );
		tpAlb *= 1.0 - 0.28 * splash;
		tpRough = min( tpRough + 0.08 * band, 1.0 );
		// soot plume above wall torches (widens as it rises)
		float sdy = vTpPos.y - gA.a;
		float sw = pow( clamp( gA.b, 0.0, 1.0 ), 1.0 / ( 1.0 + 1.5 * max( sdy, 0.0 ) ) );
		float soot = sw * smoothstep( -0.3, 0.15, sdy ) * ( 1.0 - smoothstep( 0.4, 2.7, sdy ) ) * tpGrime.y;
		soot = clamp( soot * ( 0.7 + 0.6 * m3.b ) * ( 1.0 - 0.85 * tpUp ), 0.0, 1.0 );
		tpAlb = mix( tpAlb, tpAlb * vec3( 0.13, 0.115, 0.1 ), soot );
		tpRough = mix( tpRough, 0.93, soot * 0.6 );
		// floor/wall junction grime (gaps first)
		float edge = clamp( gB.g * tpUp * tpGround.x * ( 0.55 + 0.9 * gn ) * ( 0.45 + 0.75 * ( 1.0 - tpHgt ) ), 0.0, 1.0 );
		tpAlb *= 1.0 - 0.5 * edge;
		tpRough = min( tpRough + 0.1 * edge, 1.0 );
		// foot traffic: flattened contrast + gloss change along the main routes
		float trf = gB.r * tpUp * ( 0.7 + 0.6 * gn );
		if ( tpGround.z > 0.0 ) {
			vec3 bl = texture( tpT0, uvY, 4.5 ).rgb;
			vec3 fac = tpAlb / max( tpA.rgb, vec3( 0.002 ) );
			tpAlb = mix( tpAlb, bl * fac, clamp( trf * tpGround.z, 0.0, 1.0 ) );
		}
		tpRough += trf * tpGround.y;
		tpAlb *= 1.0 + trf * tpGround.w;
		// hand polish on piers / columns / doors at 0.8-1.7 m
		float hand = smoothstep( 0.7, 1.0, hAbove ) * ( 1.0 - smoothstep( 1.45, 1.85, hAbove ) ) * tpVert * tpGrime.w;
		tpRough -= 0.2 * hand; tpAlb *= 1.0 - 0.1 * hand;
	}
	#endif
	// moss: fills gaps first, creeps onto tops, broken edges; floors and the foot of walls
	float tpMossA = 0.0;
	if ( tpMoss.x > 0.0 ) {
		vec3 mq = tpP * tpMoss.z;
		float mn = texture( tpMacro, mq + vec3( 0.71, 0.29, 0.53 ) ).g * 0.72 + texture( tpMacro, mq * 4.3 + vec3( 0.17, 0.61, 0.3 ) ).b * 0.28;
		float where = max( tpUp, ( 1.0 - smoothstep( 0.0, 1.1, hAbove ) ) * 0.85 );
		float mm = mn + ( 1.0 - tpHgt ) * tpMoss.y + ( tpMoss.x - 1.0 ) + ( tpExpo - 1.0 ) * 0.3;
		tpMossA = smoothstep( 0.4, 0.55, mm ) * where;
		vec3 mc = mix( vec3( 0.018, 0.03, 0.007 ), vec3( 0.085, 0.105, 0.022 ), clamp( mn * 1.6 - 0.35 + ( dt.w - 0.5 ) * 3.0, 0.0, 1.0 ) );
		tpAlb = mix( tpAlb, mc, tpMossA );
		tpRough = mix( tpRough, 0.95, tpMossA );
		tpPert *= 1.0 - 0.6 * tpMossA;
		tpAO = mix( tpAO, 1.0, tpMossA * 0.35 );
	}
	#ifndef TP_OBJECT
	// lawn edges: grass creeps into the joints of neighbouring paving, and the
	// lawn itself thins to bare soil along a noise-broken edge (10-25 cm)
	if ( tpSpill.x + tpSpill.y > 0.0 ) {
		float cov = gB.b * step( abs( vTpPos.y - gB.a ), 0.35 ) * tpUp;
		if ( cov > 0.0 ) {
			float ln = texture( tpMacro, tpP * vec3( 0.9, 0.0, 0.9 ) + vec3( 0.33, 0.71, 0.12 ) ).g * 0.6 + texture( tpMacro, tpP * vec3( 2.7, 0.0, 2.7 ) + vec3( 0.58, 0.2, 0.9 ) ).b * 0.4;
			if ( tpSpill.x > 0.0 ) {
				float sp = smoothstep( 0.42, 0.7, cov + ( ln - 0.5 ) * 0.9 + ( 1.0 - tpHgt ) * 0.3 ) * tpSpill.x;
				vec3 gc = mix( vec3( 0.03, 0.062, 0.012 ), vec3( 0.075, 0.095, 0.026 ), clamp( ln * 1.8 - 0.4 + ( dt.w - 0.5 ) * 2.0, 0.0, 1.0 ) );
				tpAlb = mix( tpAlb, gc, sp );
				tpRough = mix( tpRough, 0.92, sp );
				tpPert *= 1.0 - 0.5 * sp;
				tpMossA = max( tpMossA, sp );
			}
			if ( tpSpill.y > 0.0 ) {
				float thin = ( 1.0 - smoothstep( 0.5, 0.88, cov + ( ln - 0.5 ) * 0.8 ) ) * tpSpill.y;
				float soil = thin * ( 0.55 + 0.45 * ( 1.0 - tpHgt ) );
				tpAlb = mix( tpAlb, vec3( 0.032, 0.024, 0.014 ) * ( 0.8 + 0.4 * dt.w ), clamp( soil, 0.0, 1.0 ) );
				tpRough = mix( tpRough, 0.95, soil );
			}
		}
	}
	#endif
	// rain: wet darkening and puddles that fill cavities first (up-facing, open sky only)
	#ifndef TP_OBJECT
	if ( tpWet.x + tpWet.y > 0.0 ) {
		float up = smoothstep( 0.6, 0.92, tpNg.y ) * tpExpo;
		float pz = texture( tpMacro, vec3( tpP.x * tpWet.z, 0.27, tpP.z * tpWet.z ) ).b;
		float pz2 = texture( tpMacro, vec3( tpP.x * tpWet.z * 3.3, 0.61, tpP.z * tpWet.z * 3.3 ) ).g;
		float pv = pz * 0.85 + pz2 * 0.14 + ( 1.0 - tpHgt ) * 0.42 + tpWet.x * 0.3;
		float puddle = smoothstep( 0.6, 0.67, pv ) * up * step( 0.001, tpWet.x );
		float damp = smoothstep( 0.5, 0.6, pv ) * up * step( 0.001, tpWet.x ) * 0.6;
		float wet = clamp( tpWet.y * up + damp + puddle, 0.0, 1.0 );
		tpAlb *= mix( 1.0, 0.62, wet * ( 1.0 - tpMetal ) );
		tpRough = mix( tpRough, tpRough * 0.45, wet );
		tpRough = mix( tpRough, 0.04, puddle );
		tpPert *= 1.0 - puddle * 0.94;
		tpAO = mix( tpAO, 1.0, puddle * 0.7 );
	}
	// fuzz: soft grazing sheen for grass / moss (cheap stand-in for a sheen lobe)
	{
		float fz = max( tpMoss.w, tpMossA * 0.7 );
		if ( fz > 0.0 ) tpAlb *= 1.0 + fz * pow( 1.0 - clamp( dot( tpNg, tpV ), 0.0, 1.0 ), 3.0 ) * 1.6;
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
// tpAtlas.x: 0 = plain UV; 1 = panel atlas (stained glass: every UV cell =
// one panel, design picked per light (world centre of the cell column) and
// per row); 2 = whole-UV variants (rug: one design per instance, picked from
// the world centre of its UV square). Keys come from the world position of the
// cell centre, solved from screen derivatives (exact: P and UV are affine on a
// flat pane), so every panel / rug picks one design and never splits.
const PARS_UV = /* glsl */`
uniform vec4 tpAtlas;    // x = mode, y = columns, z = rows, w = cells used
uniform vec4 tpVary;     // per-instance: x = hue range (rad), y = fade range, z = value range, w = row design mode
float tpHash( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
vec3 tpHueRot( vec3 c, float a ) { const vec3 k = vec3( 0.57735 ); float ca = cos( a ), sa = sin( a ); return c * ca + cross( k, c ) * sa + k * dot( k, c ) * ( 1.0 - ca ); }
`;

const FRAG_UV = /* glsl */`
vec2 tpUV = vMapUv, tpG1 = dFdx( vMapUv ), tpG2 = dFdy( vMapUv );
float tpKey = 0.0;
if ( tpAtlas.x > 0.5 ) {
	// camera-relative position: its screen derivatives keep full float precision
	// (differencing absolute world positions hundreds of metres out loses ~5 %)
	vec3 tpRel = ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
	vec3 dpx = dFdx( tpRel ), dpy = dFdy( tpRel );
	float det = tpG1.x * tpG2.y - tpG1.y * tpG2.x;
	float sdet = abs( det ) > 1e-14 ? det : 1e-14;
	vec3 dPdu = ( dpx * tpG2.y - dpy * tpG1.y ) / sdet;
	vec3 dPdv = ( dpy * tpG1.x - dpx * tpG2.x ) / sdet;
	vec2 cell = tpAtlas.x > 1.5 ? vec2( 0.0 ) : floor( vMapUv );
	vec3 tpOff = dPdu * ( cell.x + 0.5 - vMapUv.x ) + dPdv * ( cell.y + 0.5 - vMapUv.y );
	// keep the offset in the pane's plane: the plane offset then comes from this pixel alone
	vec3 tpNp = cross( dpx, dpy ); float tpNl = length( tpNp );
	if ( tpNl > 1e-12 ) { tpNp /= tpNl; tpOff -= tpNp * dot( tpOff, tpNp ); }
	vec3 Pc = cameraPosition + tpRel + ( abs( det ) > 1e-14 ? tpOff : vec3( 0.0 ) );
	// quantisation lattice offset off the round coordinates the level is built on
	tpKey = tpHash( floor( vec3( Pc.x, 0.0, Pc.z ) * ( tpAtlas.x > 1.5 ? 0.5 : 2.0 ) + 0.377 ) + vec3( 0.0, 17.0, 0.0 ) );
	float idx;
	float nCells = tpAtlas.y * tpAtlas.z;
	if ( tpAtlas.x > 1.5 ) {
		idx = floor( tpKey * tpAtlas.w );
	} else {
		// glass: base row, then alternating figure medallions (0-2) and ornament panels (3-5, 7)
		float r = cell.y;
		float k3 = floor( tpKey * 3.0 ), k4 = floor( fract( tpKey * 7.13 ) * 4.0 );
		if ( r < 0.5 ) idx = 6.0;
		else if ( mod( r, 2.0 ) > 0.5 ) idx = mod( k3 + floor( r * 0.5 ), 3.0 );
		else { float g = mod( k4 + floor( r * 0.5 ), 4.0 ); idx = g > 2.5 ? 7.0 : 3.0 + g; }
	}
	idx = min( idx, nCells - 1.0 );
	vec2 org = vec2( mod( idx, tpAtlas.y ), floor( idx / tpAtlas.y ) );
	vec2 f = tpAtlas.x > 1.5 ? clamp( vMapUv, 0.0, 1.0 ) : fract( vMapUv );
	vec2 sc = 1.0 / tpAtlas.yz;
	tpUV = ( org + f ) * sc;
	tpG1 *= sc; tpG2 *= sc;
}
vec4 tpT1s = textureGrad( normalMap, tpUV, tpG1, tpG2 );
{
	vec4 tpT0s = textureGrad( map, tpUV, tpG1, tpG2 );
	vec3 tpAlb = tpT0s.rgb;
	if ( tpAtlas.x > 0.5 ) {
		float h1 = fract( tpKey * 13.37 ) * 2.0 - 1.0, h2 = fract( tpKey * 29.1 ), h3 = fract( tpKey * 47.7 ) * 2.0 - 1.0;
		tpAlb = max( tpHueRot( tpAlb, h1 * tpVary.x ), 0.0 );
		float l = dot( tpAlb, vec3( 0.2126, 0.7152, 0.0722 ) );
		tpAlb = mix( tpAlb, vec3( l ), h2 * tpVary.y );
		tpAlb *= 1.0 + h3 * tpVary.z;
	}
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
export function patchTri(shader, uniforms, { object = false, water = false, fast = false } = {}) {
  Object.assign(shader.uniforms, uniforms);
  const defs = (object ? '#define TP_OBJECT\n' : '') + (fast ? '#define TP_FAST\n' : '') + (water ? '#define TP_WATER\n' : '') + '#define TP_TRI\n';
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
  f = rep(f, 'common', '#include <common>\n' + PARS_COMMON + PARS_UV);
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
