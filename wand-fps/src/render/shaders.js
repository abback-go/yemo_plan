// OWNER: post. GLSL for the post pipeline (WebGL2 / GLSL ES 3.0 via three's
// ShaderMaterial prefix). Every pass draws one fullscreen triangle.

export const FS_VERT = /* glsl */`
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}`;

/** Viewmodel phase: re-seeds the MSAA buffer with the resolved world (alpha 0 = world). */
export const COPY_FRAG = /* glsl */`
uniform sampler2D tSrc;
varying vec2 vUv;
void main() {
	gl_FragColor = vec4( texture2D( tSrc, vUv ).rgb, 0.0 );
}`;

/** Denoise the half-resolution GTAO (r = ao, g = view depth): 5×5 depth-aware box. */
export const AO_BLUR_FRAG = /* glsl */`
uniform sampler2D tAO;
varying vec2 vUv;
void main() {
	ivec2 size = textureSize( tAO, 0 );
	ivec2 p = ivec2( gl_FragCoord.xy );
	vec2 c = texelFetch( tAO, p, 0 ).rg;
	// cleared texels (g = 0) are sky / beyond the far plane: no occlusion, far depth
	if ( c.g < 0.01 ) { gl_FragColor = vec4( 1.0, 1.0e4, 0.0, 1.0 ); return; }
	float tol = 0.04 * c.g + 0.06;
	float sum = 0.0, wsum = 0.0;
	for ( int y = -2; y <= 2; y ++ ) {
		for ( int x = -2; x <= 2; x ++ ) {
			ivec2 q = clamp( p + ivec2( x, y ), ivec2( 0 ), size - 1 );
			vec2 s = texelFetch( tAO, q, 0 ).rg;
			float dz = ( s.g - c.g ) / tol;
			float w = s.g < 0.01 ? 0.0 : exp2( - dz * dz );
			sum += s.r * w; wsum += w;
		}
	}
	gl_FragColor = vec4( sum / max( wsum, 1e-4 ), c.g, 0.0, 1.0 );
}`;

// ---------------------------------------------------------------- bloom
// Mip-chain bloom after Jimenez, "Next Generation Post Processing in Call of
// Duty: Advanced Warfare" (SIGGRAPH 2014): 13-tap downsample (Karis average on
// the first one against fireflies), 3×3 tent upsample. The first downsample
// also applies exposure and a soft-knee threshold.
const BLOOM_COMMON = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uTexel;        // 1 / source size
varying vec2 vUv;
vec3 S( vec2 o ) { return texture2D( tSrc, vUv + o * uTexel ).rgb; }
`;

export const BLOOM_DOWN_FRAG = BLOOM_COMMON + /* glsl */`
uniform float uPrefilter;   // 1 = first level (exposure, threshold, Karis)
uniform float uExposure;
uniform vec4 uThreshold;    // threshold, knee, clamp, veil (unthresholded fraction: lens / atmosphere halation)
float lumaK( vec3 c ) { return 1.0 / ( 1.0 + dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ); }
void main() {
	vec3 a = S( vec2( -2.0, -2.0 ) ), b = S( vec2( 0.0, -2.0 ) ), c = S( vec2( 2.0, -2.0 ) );
	vec3 d = S( vec2( -1.0, -1.0 ) ), e = S( vec2( 1.0, -1.0 ) );
	vec3 f = S( vec2( -2.0, 0.0 ) ), g = S( vec2( 0.0, 0.0 ) ), h = S( vec2( 2.0, 0.0 ) );
	vec3 i = S( vec2( -1.0, 1.0 ) ), j = S( vec2( 1.0, 1.0 ) );
	vec3 k = S( vec2( -2.0, 2.0 ) ), l = S( vec2( 0.0, 2.0 ) ), m = S( vec2( 2.0, 2.0 ) );
	vec3 o;
	if ( uPrefilter > 0.5 ) {
		// clamp + NaN guard, exposure, then Karis-weighted groups
		vec3 g0 = ( d + e + i + j ) * 0.25, g1 = ( a + b + f + g ) * 0.25, g2 = ( b + c + g + h ) * 0.25;
		vec3 g3 = ( f + g + k + l ) * 0.25, g4 = ( g + h + l + m ) * 0.25;
		g0 = min( g0 * uExposure, vec3( uThreshold.z ) ); g1 = min( g1 * uExposure, vec3( uThreshold.z ) );
		g2 = min( g2 * uExposure, vec3( uThreshold.z ) ); g3 = min( g3 * uExposure, vec3( uThreshold.z ) );
		g4 = min( g4 * uExposure, vec3( uThreshold.z ) );
		float w0 = lumaK( g0 ) * 0.5, w1 = lumaK( g1 ) * 0.125, w2 = lumaK( g2 ) * 0.125, w3 = lumaK( g3 ) * 0.125, w4 = lumaK( g4 ) * 0.125;
		o = ( g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4 ) / ( w0 + w1 + w2 + w3 + w4 );
		if ( any( isnan( o ) ) || any( isinf( o ) ) ) o = vec3( 0.0 );
		// soft-knee threshold on the brightest channel
		float br = max( o.r, max( o.g, o.b ) );
		float rq = clamp( br - uThreshold.x + uThreshold.y, 0.0, 2.0 * uThreshold.y );
		rq = rq * rq / ( 4.0 * uThreshold.y + 1e-5 );
		o = o * ( max( rq, br - uThreshold.x ) / max( br, 1e-5 ) ) + o * uThreshold.w;
	} else {
		o = ( d + e + i + j ) * 0.125 + ( a + c + k + m ) * 0.03125 + ( b + f + h + l ) * 0.0625 + g * 0.125;
	}
	gl_FragColor = vec4( max( o, vec3( 0.0 ) ), 1.0 );
}`;

export const BLOOM_UP_FRAG = /* glsl */`
uniform sampler2D tSrc;     // smaller (previous up level / last down level)
uniform sampler2D tHigh;    // same-size down level
uniform vec2 uTexel;        // 1 / tSrc size
uniform float uScatter;
varying vec2 vUv;
void main() {
	vec2 t = uTexel;
	vec3 s = texture2D( tSrc, vUv + vec2( -t.x, -t.y ) ).rgb + texture2D( tSrc, vUv + vec2( t.x, -t.y ) ).rgb
	       + texture2D( tSrc, vUv + vec2( -t.x, t.y ) ).rgb + texture2D( tSrc, vUv + vec2( t.x, t.y ) ).rgb;
	vec3 e = texture2D( tSrc, vUv + vec2( -t.x, 0.0 ) ).rgb + texture2D( tSrc, vUv + vec2( t.x, 0.0 ) ).rgb
	       + texture2D( tSrc, vUv + vec2( 0.0, -t.y ) ).rgb + texture2D( tSrc, vUv + vec2( 0.0, t.y ) ).rgb;
	vec3 up = ( s + 2.0 * e + 4.0 * texture2D( tSrc, vUv ).rgb ) / 16.0;
	vec3 hi = texture2D( tHigh, vUv ).rgb;
	gl_FragColor = vec4( mix( hi, up, uScatter ), 1.0 );
}`;

// ---------------------------------------------------------------- composite
export const COMPOSITE_FRAG = /* glsl */`
precision highp float;
precision highp sampler3D;
uniform sampler2D tScene;          // resolved HDR (linear); alpha = viewmodel coverage when uVM = 1
uniform highp sampler2D tDepth;    // world depth (viewmodel never writes it)
uniform sampler2D tAO;             // half res: r = ao, g = view depth
uniform sampler2D tBloom;
uniform sampler3D tLUT;
uniform vec2 uTexel;               // 1 / scene size
uniform vec4 uCam;                 // near, far, aspect, 1/tan(fovY/2)
uniform float uExposure;
uniform vec4 uAO;                  // strength, fade start (m), fade end (m), bright protect
uniform vec4 uBloom;               // intensity, conserve, threshold, knee
uniform float uVeil;               // unthresholded share of the bloom input (see prefilter)
uniform float uVM;
uniform vec4 uLUT;                 // scale, offset, logMin, 1/logRange
uniform vec4 uLook;                // vignette, chromatic aberration, sharpen, grain
uniform vec4 uFxA;                 // damage, lowHealth, blink, ward
uniform vec4 uFxB;                 // ads, flash, hitFlash, shake
uniform float uTime;               // ctx.time.t (pulses, shimmer)
uniform float uFrame;              // ctx.time.frame (grain seed)
uniform int uDistN;
uniform int uDebug;                // 0 off, 1 AO, 2 bloom, 3 view depth
uniform vec4 uDist[ 16 ];          // xy = uv centre, z = radius (uv-y units), w = strength
uniform vec4 uDistZ[ 16 ];         // x = view depth of centre, y = world radius
#ifdef DUEL_FX
uniform vec4 uDuelA;               // radial blur strength, centre u, centre v, sharp radius (uv-y units)
uniform vec4 uDuelB;               // extra chromatic aberration, edge darkening, desaturation, -
uniform vec4 uDuelC;               // focus strength, focus depth (m), scope blur, scope radius (uv-y units)
uniform float uDuelD;              // edge antialiasing for the quality steps without MSAA
#endif
varying vec2 vUv;

const float PI = 3.14159265359;
float luma( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }

uint hashU( uvec3 v ) {
	v = v * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	return v.x ^ v.y ^ v.z;
}
float hash01( uvec3 v ) { return float( hashU( v ) & 0x00ffffffu ) / 16777215.0; }

float viewDepthAt( vec2 uv ) {
	float d = texture2D( tDepth, uv ).r;
	float z = d * 2.0 - 1.0;
	float n = uCam.x, f = uCam.y;
	return ( 2.0 * n * f ) / ( f + n - z * ( f - n ) );
}

// depth-aware 2×2 upsample of the half-resolution AO
float aoAt( vec2 uv, float zFull ) {
	vec2 sz = vec2( textureSize( tAO, 0 ) );
	vec2 p = uv * sz - 0.5;
	vec2 f = fract( p );
	ivec2 i0 = ivec2( floor( p ) );
	ivec2 mx = ivec2( sz ) - 1;
	vec2 a = texelFetch( tAO, clamp( i0, ivec2( 0 ), mx ), 0 ).rg;
	vec2 b = texelFetch( tAO, clamp( i0 + ivec2( 1, 0 ), ivec2( 0 ), mx ), 0 ).rg;
	vec2 c = texelFetch( tAO, clamp( i0 + ivec2( 0, 1 ), ivec2( 0 ), mx ), 0 ).rg;
	vec2 d = texelFetch( tAO, clamp( i0 + ivec2( 1, 1 ), ivec2( 0 ), mx ), 0 ).rg;
	float tol = 0.05 * zFull + 0.05;
	vec4 w = vec4( ( 1.0 - f.x ) * ( 1.0 - f.y ), f.x * ( 1.0 - f.y ), ( 1.0 - f.x ) * f.y, f.x * f.y );
	vec4 dz = abs( vec4( a.g, b.g, c.g, d.g ) - zFull ) / tol;
	w *= exp2( - dz * dz ) + 1e-4;
	return dot( vec4( a.r, b.r, c.r, d.r ), w ) / dot( w, vec4( 1.0 ) );
}

vec3 softThreshold( vec3 c ) {
	float br = max( c.r, max( c.g, c.b ) );
	float rq = clamp( br - uBloom.z + uBloom.w, 0.0, 2.0 * uBloom.w );
	rq = rq * rq / ( 4.0 * uBloom.w + 1e-5 );
	return c * ( max( rq, br - uBloom.z ) / max( br, 1e-5 ) );
}

void main() {
	float aspect = uCam.z;
	vec2 uv = vUv;
	vec2 dc = uv - 0.5;
	vec2 dcA = vec2( dc.x * aspect, dc.y );              // aspect-correct
	float rr = length( dcA ) / length( vec2( 0.5 * aspect, 0.5 ) );   // 0 centre … 1 corner
	float damage = uFxA.x, low = uFxA.y, blink = uFxA.z, ward = uFxA.w;
	float ads = uFxB.x, flash = uFxB.y, hitFlash = uFxB.z, shake = uFxB.w;

	// ---- screen-space refraction (vfx heat / shock distortions)
	float zPix = viewDepthAt( uv );
	vec2 off = vec2( 0.0 );
	for ( int k = 0; k < 16; k ++ ) {
		if ( k >= uDistN ) break;
		vec4 D = uDist[ k ];
		vec2 dv = vec2( ( uv.x - D.x ) * aspect, uv.y - D.y );
		float len = length( dv );
		float r = len / max( D.z, 1e-4 );
		if ( r < 1.0 && zPix > uDistZ[ k ].x - uDistZ[ k ].y ) {
			vec2 dir = dv / max( len, 1e-5 );
			float band = exp( - pow( ( r - 0.78 ) / 0.16, 2.0 ) );       // shock front
			float body = sin( r * PI ) * ( 1.0 - r );                    // lens bulge
			float sh = sin( 40.0 * r - uTime * 18.0 ) * ( 1.0 - r ) * 0.35;  // shimmer rings
			float a = D.w * D.z * ( 0.24 * band + 0.08 * body + 0.035 * sh );
			off -= vec2( dir.x / aspect, dir.y ) * a;
		}
	}
#ifdef DUEL_FX
	// the hands and the sword stand in front of every shock wave: it bends neither them nor their outline into the world behind
	if ( uDistN > 0 && uVM > 0.0 )
		off *= 1.0 - clamp( max( texture2D( tScene, uv ).a, texture2D( tScene, clamp( uv + off, vec2( 0.0005 ), vec2( 0.9995 ) ) ).a ), 0.0, 1.0 );
#endif
	uv = clamp( uv + off, vec2( 0.0005 ), vec2( 0.9995 ) );
	vec2 offCA = off * 0.22;                               // dispersion on the refracted front

	// ---- scene fetch: chromatic aberration (edge-weighted), sharpen, blur variants
#ifdef DUEL_FX
	// a duel is fought with the blade at the edge of the picture: the lens stays quiet until something hits
	float ca = uLook.y * ( 0.4 + 3.0 * shake + 6.0 * blink + 1.5 * damage ) * rr * rr;
#else
	float ca = uLook.y * ( 1.0 + 3.0 * shake + 6.0 * blink + 1.5 * damage ) * rr * rr;
#endif
	vec2 caOff = dc * ca;
	vec4 c0 = texture2D( tScene, uv );
	vec3 col = c0.rgb;
	float vmMask = uVM * clamp( c0.a, 0.0, 1.0 );
#ifdef DUEL_FX
	// and its fringes belong to the world alone: silver thread a pixel wide would turn into a rainbow. A tap that
	// starts on the hands or lands on them is not split (the pulse of a full lance, uDuelB.x below, still takes everything)
	vec4 tapR = texture2D( tScene, uv + caOff + offCA ), tapB = texture2D( tScene, uv - caOff - offCA );
	col.r = mix( tapR.r, c0.r, max( vmMask, uVM * clamp( tapR.a, 0.0, 1.0 ) ) );
	col.b = mix( tapB.b, c0.b, max( vmMask, uVM * clamp( tapB.a, 0.0, 1.0 ) ) );
#else
	col.r = texture2D( tScene, uv + caOff + offCA ).r;
	col.b = texture2D( tScene, uv - caOff - offCA ).b;
#endif

#ifdef DUEL_FX
	// post antialiasing (quality steps without a multisample buffer): blur along the edge direction,
	// weighted in a compressed range so that a bright blade does not fatten
	if ( uDuelD > 0.0 ) {
		vec3 A = texture2D( tScene, uv + vec2( -0.5, -0.5 ) * uTexel ).rgb, B = texture2D( tScene, uv + vec2( 0.5, -0.5 ) * uTexel ).rgb;
		vec3 C = texture2D( tScene, uv + vec2( -0.5, 0.5 ) * uTexel ).rgb, D = texture2D( tScene, uv + vec2( 0.5, 0.5 ) * uTexel ).rgb;
		float la = luma( A ), lb = luma( B ), lc = luma( C ), ld = luma( D ), lm = luma( c0.rgb );
		la /= 1.0 + la; lb /= 1.0 + lb; lc /= 1.0 + lc; ld /= 1.0 + ld; lm /= 1.0 + lm;
		float mn = min( lm, min( min( la, lb ), min( lc, ld ) ) ), mx = max( lm, max( max( la, lb ), max( lc, ld ) ) );
		if ( mx - mn > max( 0.012, mx * 0.1 ) ) {
			vec2 dir = vec2( ( lc + ld ) - ( la + lb ), ( la + lc ) - ( lb + ld ) );
			float inv = 1.0 / ( min( abs( dir.x ), abs( dir.y ) ) + max( ( la + lb + lc + ld ) * 0.03, 0.002 ) );
			dir = clamp( dir * inv, vec2( -6.0 ), vec2( 6.0 ) ) * uTexel;
			vec3 p0 = texture2D( tScene, uv + dir * ( 1.0 / 3.0 - 0.5 ) ).rgb, p1 = texture2D( tScene, uv + dir * ( 2.0 / 3.0 - 0.5 ) ).rgb;
			vec3 p2 = texture2D( tScene, uv - dir * 0.5 ).rgb, p3 = texture2D( tScene, uv + dir * 0.5 ).rgb;
			p0 /= 1.0 + luma( p0 ); p1 /= 1.0 + luma( p1 ); p2 /= 1.0 + luma( p2 ); p3 /= 1.0 + luma( p3 );
			vec3 near = 0.5 * ( p0 + p1 ), far = 0.5 * near + 0.25 * ( p2 + p3 );
			float lf = luma( far );
			vec3 r = lf < mn || lf > mx ? near : far;
			r /= max( 1.0 - luma( r ), 1e-3 );
			col = mix( col, r, uDuelD );
			c0.rgb = mix( c0.rgb, r, uDuelD );
		}
	}
#endif

	// mild adaptive sharpening on a compressed luminance proxy (no halos around lights)
	if ( uLook.z > 0.0 ) {
		float lc = luma( c0.rgb ); lc = lc / ( 1.0 + lc );
		float ln = luma( texture2D( tScene, uv + vec2( 0.0, uTexel.y ) ).rgb ); ln = ln / ( 1.0 + ln );
		float ls = luma( texture2D( tScene, uv - vec2( 0.0, uTexel.y ) ).rgb ); ls = ls / ( 1.0 + ls );
		float le = luma( texture2D( tScene, uv + vec2( uTexel.x, 0.0 ) ).rgb ); le = le / ( 1.0 + le );
		float lw = luma( texture2D( tScene, uv - vec2( uTexel.x, 0.0 ) ).rgb ); lw = lw / ( 1.0 + lw );
		float mn = min( lc, min( min( ln, ls ), min( le, lw ) ) ), mxv = max( lc, max( max( ln, ls ), max( le, lw ) ) );
		float amp = sqrt( clamp( min( mn, 1.0 - mxv ) / max( mxv, 1e-4 ), 0.0, 1.0 ) );   // CAS-style limiter
		float k = uLook.z * amp;
		float lsh = clamp( lc + k * ( 4.0 * lc - ln - ls - le - lw ) * 0.25, 0.0, 0.995 );
		float lin0 = lc / max( 1.0 - lc, 1e-3 ), lin1 = lsh / ( 1.0 - lsh );
		col *= lin1 / max( lin0, 1e-6 );
	}

	// peripheral blur (ADS) and radial streak (blink)
	float blurR = ads * 7.0 * smoothstep( 0.28, 0.95, rr );
	if ( blink > 0.001 ) {
		vec3 acc = col; float wsum = 1.0;
		vec2 step = -dc * blink * 0.085 / 8.0;
		for ( int s = 1; s <= 8; s ++ ) {
			float w = 1.0 - float( s ) / 9.0;
			acc += texture2D( tScene, uv + step * float( s ) ).rgb * w; wsum += w;
		}
		col = mix( col, acc / wsum, smoothstep( 0.0, 0.5, rr + 0.15 ) );
	} else if ( blurR > 0.05 ) {
		vec3 acc = col; float wsum = 1.0;
		for ( int s = 0; s < 12; s ++ ) {
			float a = float( s ) * 2.39996323 + 0.5;
			float rad = blurR * sqrt( ( float( s ) + 0.5 ) / 12.0 );
			acc += texture2D( tScene, uv + vec2( cos( a ), sin( a ) ) * rad * uTexel ).rgb; wsum += 1.0;
		}
		col = acc / wsum;
	}

#ifdef DUEL_FX
	{
		// duel screen fx: everything below is skipped while its strength is 0
		vec2 fc = uDuelA.yz;
		vec2 fv = uv - fc;
		float fl = length( vec2( fv.x * aspect, fv.y ) );
		// focus: world pixels blur by dioptric distance from the focus depth; the scope blur
		// hits everything outside the ring (viewmodel stays sharp either way)
		float coc = 0.0;
		if ( uDuelC.x > 0.0 ) coc = uDuelC.x * 7.0 * clamp( abs( 1.0 / zPix - 1.0 / uDuelC.y ) * uDuelC.y, 0.0, 1.0 );
		if ( uDuelC.z > 0.0 ) coc = max( coc, uDuelC.z * 9.0 * smoothstep( uDuelC.w, uDuelC.w * 1.5 + 0.05, fl ) );
		coc *= 1.0 - vmMask;
		if ( coc > 0.3 ) {
			vec3 acc = col; float wsum = 1.0;
			for ( int s = 0; s < 14; s ++ ) {
				float a = float( s ) * 2.39996323 + 0.5;
				float rad = coc * sqrt( ( float( s ) + 0.5 ) / 14.0 );
				acc += texture2D( tScene, uv + vec2( cos( a ), sin( a ) ) * rad * uTexel ).rgb; wsum += 1.0;
			}
			col = mix( col, acc / wsum, smoothstep( 0.3, 1.2, coc ) );
		}
		// radial blur toward a given centre; the inner disc keeps its sharpness
		float rk = uDuelA.x * smoothstep( uDuelA.w, uDuelA.w + 0.4, fl );
		if ( rk > 0.001 ) {
			float jit = hash01( uvec3( uvec2( gl_FragCoord.xy ), uint( uFrame ) ) );
			vec3 acc = col; float wsum = 1.0;
			for ( int s = 0; s < 12; s ++ ) {
				float u = ( float( s ) + jit ) / 12.0;
				float w = 1.0 - 0.7 * u;
				acc += texture2D( tScene, uv - fv * u * uDuelA.x * 0.16 ).rgb * w; wsum += w;
			}
			col = mix( col, acc / wsum, clamp( rk * 1.6, 0.0, 1.0 ) );
		}
		// colour fringes along the same rays
		if ( uDuelB.x > 0.001 ) {
			vec2 co = fv * uDuelB.x * 0.035 * smoothstep( 0.03, 0.5, fl );
			col.r = max( 0.0, col.r + texture2D( tScene, uv + co ).r - c0.r );
			col.b = max( 0.0, col.b + texture2D( tScene, uv - co ).b - c0.b );
		}
		col = mix( col, vec3( luma( col ) ), uDuelB.z );
		col *= mix( 1.0, smoothstep( 1.12, 0.18, rr ), uDuelB.y );
	}
#endif

	// ---- ambient occlusion (world pixels only, faded with distance and on bright pixels)
	if ( uAO.x > 0.0 && vmMask < 0.999 ) {
		float ao = aoAt( uv, zPix );
		float fade = 1.0 - smoothstep( uAO.y, uAO.z, zPix );
		float protect = 1.0 - smoothstep( 0.0, uAO.w, luma( col ) * uExposure );
		float k = uAO.x * fade * mix( 1.0, 0.35, 1.0 - protect ) * ( 1.0 - vmMask );
		col *= mix( 1.0, ao, k );
	}

	// ---- exposure + energy-conserving bloom
	col *= uExposure;
	vec3 bloom = texture2D( tBloom, uv ).rgb;
	col += uBloom.x * ( bloom - uBloom.y * ( softThreshold( col ) + uVeil * min( col, vec3( 48.0 ) ) ) );
	col = max( col, vec3( 0.0 ) );
	col *= 1.0 + 2.2 * hitFlash;                           // hit flash = brief over-exposure

	// ---- gameplay grading (scene-linear)
	float Y = luma( col );
	col = mix( col, vec3( Y ), 0.62 * low + 0.25 * blink );
	col *= mix( vec3( 1.0 ), vec3( 0.84, 0.96, 1.2 ), ward * 0.55 );
	float vig = uLook.x + 0.22 * ads + 0.38 * low;
	col *= mix( 1.0, smoothstep( 1.25, 0.15, rr ), clamp( vig, 0.0, 0.95 ) );

	// ---- tone curve + grade (baked 3D LUT, log2 encoded)
	vec3 enc = clamp( ( log2( max( col, vec3( 1e-7 ) ) ) - uLUT.z ) * uLUT.w, 0.0, 1.0 );
	vec3 g = texture( tLUT, enc * uLUT.x + uLUT.y ).rgb;

	// ---- display-space overlays
	float edge = smoothstep( 0.42, 1.18, rr );
	float ang = atan( dcA.y, dcA.x );
	float pulse = 0.7 + 0.3 * sin( uTime * 7.4 );
	// organic, slowly crawling edge mask (no flat band): angular lobes + radial wobble
	float lobes = 0.62 + 0.38 * sin( ang * 5.0 + uTime * 1.3 ) * sin( ang * 3.0 - uTime * 0.7 + rr * 7.0 );
	float dEdge = smoothstep( 0.55, 1.2, rr + 0.12 * ( lobes - 0.62 ) );
	float dm = clamp( damage * dEdge * ( 0.55 + 0.45 * lobes ) + low * dEdge * dEdge * 0.75 * pulse, 0.0, 1.0 );
	vec3 blood = g * vec3( 0.95, 0.16, 0.12 ) * 0.7 + vec3( 0.20, 0.006, 0.004 );
	g = mix( g, blood, dm * 0.85 );
	float rim = smoothstep( 0.5, 1.15, rr ) * ( 0.7 + 0.3 * sin( ang * 9.0 + uTime * 2.3 ) * sin( ang * 4.0 - uTime * 1.1 ) );
	g += vec3( 0.16, 0.44, 0.95 ) * ward * rim * 0.85;
	g += vec3( 0.45, 0.62, 1.0 ) * blink * edge * 0.22;
	g = mix( g, vec3( 1.0, 0.97, 0.93 ), clamp( hitFlash * 0.12, 0.0, 1.0 ) );

	// ---- film grain (deterministic: seeded by ctx.time) + triangular dither
	uvec3 seed = uvec3( uvec2( gl_FragCoord.xy ), uint( uFrame ) );
	float n = hash01( seed ) + hash01( seed + uvec3( 7u, 113u, 5u ) ) - 1.0;
	float lg = luma( g );
	g += n * uLook.w * ( 1.0 - lg * 0.7 ) * smoothstep( 0.0, 0.08, lg );
	g += ( hash01( seed + uvec3( 31u, 17u, 3u ) ) + hash01( seed + uvec3( 3u, 59u, 11u ) ) - 1.0 ) / 255.0;
	gl_FragColor = vec4( clamp( g, 0.0, 1.0 ), 1.0 );
	if ( uDebug == 1 ) gl_FragColor = vec4( vec3( aoAt( vUv, viewDepthAt( vUv ) ) ), 1.0 );
	else if ( uDebug == 2 ) gl_FragColor = vec4( pow( texture2D( tBloom, vUv ).rgb, vec3( 1.0 / 2.2 ) ), 1.0 );
	else if ( uDebug == 3 ) gl_FragColor = vec4( vec3( fract( viewDepthAt( vUv ) / 10.0 ) ), 1.0 );
}`;
