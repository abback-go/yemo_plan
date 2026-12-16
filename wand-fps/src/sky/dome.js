// OWNER: sky. The sky dome: one camera-centred sphere drawn at the far plane
// (z = w, no depth write) AFTER all opaque geometry, so only uncovered pixels
// run the (expensive) sky shader. One draw call, one program family.
//
// Layers, back to front:
//   skyBase gradient (shared with the fog) → stars (3 octahedral cell layers,
//   deterministic twinkle from ctx.time) → Milky Way (band + dust rift) →
//   ritual aurora curtains → moon disc (baked texture) + layered halo + 22°
//   ring → moonlit clouds (fbm, domain-warped, silver linings, occlude stars
//   and dim the moon) + high cirrus → alarm smoke (ember-underlit) →
//   distant ridges (3 layers, moonlit, treeline) → sea of fog (billows,
//   moon path) → distant collegium spires on sea stacks (true parallax,
//   lit windows, same fog model as the geometry).
import * as THREE from 'three';
import { SKY_PARS, SKY_BASE, NOISE } from './glsl.js';
import { SKYU } from './fog.js';

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
	vDir = ( modelMatrix * vec4( position, 0.0 ) ).xyz;
	vec4 p = projectionMatrix * vec4( ( viewMatrix * vec4( vDir, 0.0 ) ).xyz, 1.0 );
	gl_Position = p.xyww;
}
`;

const FRAG = /* glsl */`
${SKY_PARS}
uniform vec4 skyFogB;
uniform sampler2D uMoonTex;
uniform vec4 uMoonA;      // x angular radius (rad), y disc gain, z texture rmax, w 22° ring gain
uniform vec3 uMoonR;      // disc basis (right)
uniform vec3 uMoonU;      // disc basis (up)
uniform vec4 uHalo;       // x tight gain, y tight width (rad), z mid gain, w mid width (rad)
uniform vec4 uStars;      // x gain, y twinkle, z milky way gain, w star sky-washout
uniform vec3 uGalN;       // galactic pole
uniform vec3 uGalE;       // direction of the band's highest point
uniform vec4 uCloud;      // x coverage threshold, y opacity, z scale, w unused
uniform vec4 uCloudW;     // xy wind offset, zw cirrus offset
uniform vec3 uCloudL;     // moonlight on clouds (radiance scale)
uniform vec4 uCloudP;     // x silver gain, y ambient gain, z cirrus gain, w ember underlight
uniform vec4 uAur;        // x gain, y time
uniform vec4 uSmoke;      // x gain, y time, z flicker
uniform vec4 uSea;        // x sea top height, y billow gain, z moon path gain, w detail
uniform vec4 uRidge;      // x gain, y snow, z treeline, w moonlit gain
uniform vec4 uFogS;       // x distance extinction (1/m) (= scene fog density)
uniform vec4 uLm[ 3 ];    // landmarks: x, z, base y (crag top), scale
varying vec3 vDir;

${NOISE}
${SKY_BASE}

float skyLayerTau( float y0, float dy, float dist, float a, float h0, float b ) {
	float e0 = clamp( - b * ( y0 - h0 ), - 80.0, 80.0 );
	float k = b * dy;
	float f = abs( k ) > 1e-3 ? ( 1.0 - exp( clamp( - k, - 80.0, 80.0 ) ) ) / k : 1.0 - 0.5 * k;
	return a * exp( e0 ) * f * dist;
}

vec3 starTint( float h ) {
	return h < 0.12 ? vec3( 1.0, 0.72, 0.48 ) : h < 0.38 ? vec3( 1.0, 0.92, 0.80 ) : h < 0.86 ? vec3( 0.86, 0.91, 1.0 ) : vec3( 0.68, 0.80, 1.0 );
}

vec3 starField( vec3 d, vec2 o, float fpx, float t, float mwDens ) {
	vec3 acc = vec3( 0.0 );
	for ( int L = 0; L < 3; L ++ ) {
		// ~300 bright, ~2.5k medium, faint dust concentrated in the galactic band
		float N = L == 0 ? 40.0 : L == 1 ? 104.0 : 230.0;
		float prob = L == 0 ? 0.075 : L == 1 ? 0.11 : 0.012 + 0.16 * mwDens;
		float ex = L == 0 ? 3.0 : L == 1 ? 2.2 : 1.4;
		float gain = L == 0 ? 2.4 : L == 1 ? 0.42 : 0.16;
		vec2 g = o * N;
		vec2 c0 = floor( g );
		float pxc = N * fpx;            // cells per pixel
		for ( int y = - 1; y <= 1; y ++ ) {
			for ( int x = - 1; x <= 1; x ++ ) {
				vec2 c = c0 + vec2( float( x ), float( y ) ) + float( L ) * 117.0;
				vec3 h = skH32( c );
				if ( h.x > prob ) continue;
				vec3 h2 = skH32( c * 1.37 + 11.1 );
				vec2 sp = c - float( L ) * 117.0 + 0.15 + 0.7 * h2.xy;
				float dpx = length( g - sp ) / pxc;
				float mag = pow( h.y, ex );
				float r = 0.5 + 0.55 * mag;
				float k = exp( - dpx * dpx / ( r * r ) );
				// deterministic scintillation (stronger low in the sky)
				float tw = 1.0 + uStars.y * ( 0.35 + 0.65 * ( 1.0 - d.y ) ) * sin( t * ( 2.3 + 8.0 * h2.z ) + 37.0 * h.z ) * sin( t * ( 0.9 + 3.1 * h.y ) + 11.0 * h2.x );
				acc += starTint( h.z ) * ( k * mag * gain * max( tw, 0.0 ) );
			}
		}
	}
	return acc;
}

float milkyWay( vec3 d, out vec3 tint, out float dens ) {
	float b = dot( d, uGalN );
	vec3 e2 = cross( uGalN, uGalE );
	float l = atan( dot( d, e2 ), dot( d, uGalE ) );
	float wide = exp( - b * b / ( 0.17 * 0.17 ) );
	float inner = exp( - b * b / ( 0.065 * 0.065 ) );
	dens = wide;
	if ( wide < 0.01 ) { tint = vec3( 0.0 ); return 0.0; }
	float n = skFbm5( vec2( l * 2.6, b * 8.0 ) + 3.0 );
	float n2 = skFbm3( vec2( l * 9.0, b * 26.0 ) + 17.0 );
	float bulge = exp( - ( l - 0.55 ) * ( l - 0.55 ) / 0.7 );
	float dust = smoothstep( 0.40, 0.72, skFbm5( vec2( l * 4.2 + 2.0, b * 20.0 - 1.0 ) ) ) * exp( - b * b / ( 0.05 * 0.05 ) );
	float mw = ( wide * ( 0.2 + 0.9 * n * n ) + inner * ( 0.45 * n + 0.5 * n2 * n2 ) ) * ( 0.5 + 1.1 * bulge ) * ( 1.0 - 0.85 * dust );
	tint = mix( vec3( 0.55, 0.66, 1.0 ), vec3( 1.0, 0.85, 0.66 ), clamp( inner * 0.6 + bulge * 0.4, 0.0, 1.0 ) );
	dens = wide * ( 1.0 - 0.7 * dust );
	return max( mw, 0.0 );
}

vec3 aurora( vec3 d, float t ) {
	if ( d.y < 0.03 ) return vec3( 0.0 );
	vec3 acc = vec3( 0.0 );
	// curtains are vertical sheets: each step is a slice of the sheet at a greater
	// height, projected on the sky plane (lower edge brightest, rays fading upward)
	for ( int i = 0; i < 16; i ++ ) {
		float fi = float( i );
		float h = 1.0 + fi * 0.09;
		vec2 q = d.xz / d.y * h * 0.5;
		// arc across the northern sky (~30-45° up) and a fainter one passing near the zenith
		float c1 = 0.32 * sin( q.x * 0.9 + t * 0.05 ) + 0.16 * sin( q.x * 2.1 - t * 0.08 + 1.3 ) + ( skFbm3( vec2( q.x * 0.7, t * 0.02 ) ) - 0.5 ) * 0.5;
		float d1 = q.y + 0.62 - c1;
		float c2 = 0.25 * sin( q.y * 1.3 - t * 0.04 + 2.0 ) + ( skFbm3( vec2( q.y * 0.8 + 9.0, t * 0.017 ) ) - 0.5 ) * 0.4;
		float d2 = q.x - 0.15 - c2;
		float band = exp( - d1 * d1 * 90.0 ) + 0.45 * exp( - d2 * d2 * 120.0 );
		float rays = skN2( vec2( q.x * 38.0 + c1 * 6.0, t * 0.4 ) ) * 0.6 + skN2( vec2( q.y * 38.0 + c2 * 6.0, t * 0.37 + 4.0 ) ) * 0.4;
		rays *= rays;
		rays = 0.12 + 3.2 * rays * rays;
		float fade = exp( - fi * 0.15 ) * ( 1.0 - exp( - ( fi + 1.0 ) * 0.9 ) );
		vec3 c = mix( vec3( 0.85, 0.28, 1.0 ), vec3( 0.30, 0.16, 1.0 ), fi / 15.0 );
		acc += c * band * rays * fade;
	}
	return acc * ( 1.0 / 3.0 ) * smoothstep( 0.03, 0.25, d.y );
}

// moonlit cloud layer -> rgb, alpha
vec4 cloudLayer( vec3 d, vec3 base ) {
	if ( d.y < 0.012 ) return vec4( 0.0 );
	vec2 q = d.xz / ( d.y + 0.07 ) * uCloud.z + uCloudW.xy;
	vec2 w = vec2( skFbm3( q * 0.6 + 1.7 ), skFbm3( q * 0.6 + 9.2 ) );
	vec2 qw = q + ( w - 0.5 ) * 0.9;
	float n = skFbm5( qw );
	float cov = uCloud.x + ( skFbm3( q * 0.16 + 5.3 ) - 0.5 ) * 0.42;     // cloud banks vs clear lanes
	float dens = smoothstep( cov, cov + 0.17, n );
	if ( dens <= 0.001 ) return vec4( 0.0 );
	vec2 mh = normalize( skyMoonD.xz + vec2( 1e-4 ) );
	float nl = skFbm3( qw + mh * 0.28 );
	float dl = smoothstep( cov - 0.05, cov + 0.3, nl );
	float trans = exp( - dl * 2.8 );
	float m = dot( d, skyMoonD.xyz );
	float g = 0.78;
	float hg = ( 1.0 - g * g ) / pow( 1.0 + g * g - 2.0 * g * m, 1.5 ) * 0.08;
	float edge = 1.0 - dens;
	float thick = smoothstep( cov + 0.05, cov + 0.4, n );                  // dense cores shadow their own base
	vec3 c = base * uCloudP.y * ( 1.0 - 0.45 * thick ) + uCloudL * ( 0.018 + 0.16 * trans ) * ( 1.0 - 0.6 * thick );
	c += uCloudL * uCloudP.x * hg * ( 0.2 + 2.2 * edge * edge ) * ( 0.3 + 0.7 * trans );
	// alarm: fires below light the cloud bases (thicker = more scattering)
	float fl = 0.82 + 0.18 * sin( skyMood.z * 2.3 + q.x * 3.0 ) * sin( skyMood.z * 1.7 + q.y * 2.0 );
	c += vec3( 1.0, 0.34, 0.09 ) * uCloudP.w * ( 0.012 + 0.05 * dens ) * fl * ( 0.5 + 0.5 * d.y );
	float a = dens * uCloud.y * smoothstep( 0.012, 0.14, d.y );
	return vec4( c, a );
}

vec4 cirrusLayer( vec3 d ) {
	if ( d.y < 0.03 || uCloudP.z <= 0.0 ) return vec4( 0.0 );
	vec2 q = d.xz / ( d.y + 0.12 ) * 0.42 + uCloudW.zw;
	q = mat2( 0.8, 0.6, - 0.6, 0.8 ) * q;
	float n = skFbm5( q * vec2( 0.55, 3.2 ) + vec2( skFbm3( q * 0.8 ) * 1.2, 0.0 ) );
	float dens = smoothstep( 0.5, 0.95, n );
	float m = dot( d, skyMoonD.xyz );
	vec3 c = uCloudL * ( 0.03 + 0.35 * exp( ( m - 1.0 ) * 6.0 ) );
	return vec4( c, dens * uCloudP.z * smoothstep( 0.03, 0.2, d.y ) );
}

// distant ridge layer: elevation profile (sin elevation) on the azimuth circle
float ridgeH( vec2 cs, float freq, float seed, float base, float amp ) {
	return base + amp * skRidge( cs * freq + seed );
}

void main() {
	vec3 d = normalize( vDir );
	float t = skyMood.z;
	// ---- every screen-space derivative is taken here, in uniform control flow
	float pixAng = max( length( fwidth( d ) ), 1e-6 );
	vec2 oct = d.xz / ( abs( d.x ) + abs( d.y ) + abs( d.z ) );
	vec2 fo = fwidth( oct );
	float fpx = max( max( fo.x, fo.y ), 1e-6 );
	float mdc = max( dot( d, skyMoonD.xyz ), 0.05 );
	vec3 mpr = d / mdc - skyMoonD.xyz;
	vec2 mu = vec2( dot( mpr, uMoonR ), dot( mpr, uMoonU ) ) / tan( uMoonA.x );
	float mr = length( mu );
	float mre = max( fwidth( mr ), 1e-4 );
	vec2 muv = clamp( mu * 0.5 + 0.5, 0.0, 1.0 );
	vec4 mt = textureGrad( uMoonTex, muv, dFdx( muv ), dFdy( muv ) );
	float fe = max( fwidth( d.y ), 1e-5 );
	float tS = ( cameraPosition.y - uSea.x ) / max( - d.y, 2e-4 );
	vec2 seaP = cameraPosition.xz + d.xz * tS;
	float seaFp = length( fwidth( seaP ) );
	vec3 base = skyBase( d );
	vec3 col = base;
	float sw = 1.0 / ( 1.0 + dot( base, vec3( 0.3, 0.6, 0.1 ) ) * uStars.w );   // sky-brightness washout of faint lights

	// ---------------------------------------------------------- clouds (evaluated first: they occlude stars / moon)
	vec4 cl = cloudLayer( d, base );
	vec4 ci = cirrusLayer( d );

	// ---------------------------------------------------------- stars + milky way
	if ( d.y > - 0.02 ) {
		vec3 mwT; float mwD;
		float mw = milkyWay( d, mwT, mwD );
		float ext = smoothstep( - 0.02, 0.25, d.y );
		vec3 sky = mwT * mw * uStars.z + starField( d, oct, fpx, t, mwD ) * uStars.x;
		col += sky * sw * ext * ( 1.0 - cl.a ) * ( 1.0 - ci.a * 0.6 );
		if ( uAur.x > 0.001 ) col += aurora( d, uAur.y ) * uAur.x * ( 1.0 - cl.a * 0.85 );
	}

	// ---------------------------------------------------------- moon
	float md = dot( d, skyMoonD.xyz );
	float th = acos( clamp( md, - 1.0, 1.0 ) );
	float R = uMoonA.x;
	float xo = max( th - R, 0.0 );
	vec3 halo = skyGlow * ( uHalo.x * exp( - xo / uHalo.y ) + uHalo.z * exp( - xo / uHalo.w ) );
	vec3 ring = uMoonA.w * ( vec3( 1.0, 0.78, 0.62 ) * exp( - pow( ( th - 0.378 ) / 0.009, 2.0 ) ) + vec3( 0.62, 0.78, 1.0 ) * exp( - pow( ( th - 0.392 ) / 0.014, 2.0 ) ) );
	col += halo * ( 1.0 - cl.a * 0.55 ) + ring * skyGlow * ( 0.25 + 0.75 * ci.a );
	if ( md > 0.98 ) {
		float disc = 1.0 - smoothstep( 1.0 - mre, 1.0 + mre, mr );
		if ( disc > 0.0 ) {
			float rad = mt.r * mt.r * uMoonA.z;
			vec3 tint = mix( vec3( 1.0, 0.97, 0.93 ), vec3( 0.90, 0.93, 1.0 ), mt.g );
			col = mix( col, base * 0.5 + tint * rad * uMoonA.y, disc * ( 1.0 - cl.a * 0.9 ) );
		}
	}

	// ---------------------------------------------------------- cloud composite
	col = mix( col, ci.rgb, ci.a );
	col = mix( col, cl.rgb, cl.a );

	// ---------------------------------------------------------- alarm smoke (low, fast, ember-underlit)
	if ( uSmoke.x > 0.001 && d.y > 0.0 ) {
		vec2 qs = d.xz / ( d.y + 0.15 ) * 0.75 + vec2( uSmoke.y * 0.02, - uSmoke.y * 0.035 );
		float sn = skFbm5( qs * 1.3 + vec2( skFbm3( qs * 0.9 + uSmoke.y * 0.01 ), 0.0 ) );
		float sd = smoothstep( 0.38, 0.82, sn ) * uSmoke.x * ( 0.35 + 0.65 * smoothstep( 0.5, 0.0, d.y ) );
		float fl = 0.75 + 0.25 * uSmoke.z;
		vec3 sc = vec3( 0.012, 0.009, 0.008 ) + vec3( 1.0, 0.33, 0.08 ) * ( 0.05 + 0.10 * sn ) * fl * ( 1.15 - d.y );
		col = mix( col, sc, clamp( sd * 0.9, 0.0, 0.92 ) );
	}

	// ---------------------------------------------------------- horizon: ridges, sea of fog, spires
	if ( d.y < 0.22 ) {
		vec3 hd = normalize( vec3( d.x, 0.0, d.z ) + vec3( 1e-5 ) );
		vec3 hc = skyBase( hd );
		float az = atan( d.z, d.x );
		vec2 cs = vec2( cos( az ), sin( az ) );
		float el = d.y;
		vec2 tg = vec2( - cs.y, cs.x );                   // direction of increasing azimuth
		vec2 mh = normalize( skyMoonD.xz + vec2( 1e-4 ) );
		float side = dot( mh, tg );                       // moon toward increasing azimuth?
		float front = max( 0.0, - dot( mh, cs ) );        // moon behind the viewer → faces lit
		float eps = 0.004;
		vec2 cs2 = vec2( cos( az + eps ), sin( az + eps ) );
		// far snowy range -> mid range -> near forested crags
		for ( int i = 0; i < 3; i ++ ) {
			float fi = float( i );
			float freq = i == 0 ? 2.6 : i == 1 ? 4.6 : 8.5;
			float seed = 13.7 + fi * 31.1;
			float baseH = i == 0 ? 0.004 : i == 1 ? 0.0015 : - 0.002;
			float amp = i == 0 ? 0.085 : i == 1 ? 0.05 : 0.028;
			float haze = i == 0 ? 0.55 : i == 1 ? 0.36 : 0.2;
			float hgt = ridgeH( cs, freq, seed, baseH, amp );
			if ( i == 2 ) {
				// conifer treeline serration on the near crags
				float tk = az * 260.0;
				float tf = fract( tk );
				float th2 = skH12( vec2( floor( tk ), 7.0 ) );
				float tri = 1.0 - abs( tf * 2.0 - 1.0 );
				hgt += uRidge.z * 0.0045 * pow( tri, 2.2 ) * ( 0.4 + 0.6 * th2 ) * smoothstep( 0.008, 0.016, hgt );
			}
			float cov = 1.0 - smoothstep( hgt - fe, hgt + fe, el );
			if ( cov <= 0.0 ) continue;
			float h2 = ridgeH( cs2, freq, seed, baseH, amp );
			float slope = ( h2 - hgt ) / eps;                  // d elevation / d azimuth
			float lit = clamp( 0.35 * front + side * ( - slope ) * 2.5 + 0.15, 0.0, 1.0 ) * ( 0.55 + 0.45 * skN2( vec2( az * 140.0, el * 700.0 + fi * 9.0 ) ) );
			float rel = clamp( ( el - baseH ) / max( hgt - baseH, 1e-4 ), 0.0, 1.0 );
			float snow = i == 0 ? smoothstep( 0.62, 0.85, rel + ( skN2( vec2( az * 60.0, el * 900.0 ) ) - 0.5 ) * 0.35 ) * uRidge.y : 0.0;
			vec3 rock = hc * ( 0.26 - 0.07 * fi ) + uCloudL * uRidge.w * lit * ( 0.03 + 0.2 * snow );
			// mist pooling in the valleys at the foot of every range
			float mist = exp( - max( el - baseH, 0.0 ) / ( 0.006 + 0.004 * fi ) );
			vec3 mc = mix( rock, hc, clamp( haze + mist * 0.85, 0.0, 1.0 ) );
			col = mix( col, mc, cov * uRidge.x );
		}
		// ------------------------------------------------------ sea of fog
		float sea = 1.0 - smoothstep( - 2.0 * fe, 0.0, el );
		if ( sea > 0.0 ) {
			vec2 P = seaP;
			vec2 drift = vec2( t * 0.6, t * 0.25 );
			float fp = seaFp;
			float w1 = 1.0 - smoothstep( 120.0, 420.0, fp );
			float w2 = 1.0 - smoothstep( 25.0, 90.0, fp );
			float b1 = mix( 0.5, skFbm5( ( P + drift ) * 0.0032 ), w1 );
			float b1m = mix( 0.5, skFbm5( ( P + drift + mh * 70.0 ) * 0.0032 ), w1 );
			float b2 = mix( 0.5, skFbm3( ( P - drift * 1.7 ) * 0.02 ), w2 );
			float lit = clamp( 0.5 + ( b1 - b1m ) * 9.0, 0.0, 1.0 );
			vec2 dh = normalize( d.xz + vec2( 1e-5 ) );
			float path = pow( max( dot( dh, mh ), 0.0 ), 6.0 ) * exp( el * 18.0 );
			vec3 sc = hc * ( 0.9 + uSea.y * ( b1 - 0.5 ) * 1.6 + uSea.w * ( b2 - 0.5 ) ) + uCloudL * lit * ( 0.025 + uSea.z * path ) * ( 0.6 + 0.8 * b1 );
			sc = mix( sc, hc, 1.0 - exp( - tS / 5000.0 ) );
			col = mix( col, sc, sea );
		}
		// ------------------------------------------------------ distant spires of the collegium on sea stacks
		for ( int k = 0; k < 3; k ++ ) {
			vec4 L = uLm[ k ];
			if ( L.w <= 0.0 ) continue;
			vec2 to = L.xy - cameraPosition.xz;
			float dist = length( to );
			vec2 f = to / dist;
			float fd = dot( d.xz, f );
			if ( fd <= 0.05 ) continue;
			float s = dist / fd;
			if ( d.y < 0.0 && tS < s ) continue;                    // the sea of fog is in front
			float x = dot( d.xz, vec2( - f.y, f.x ) ) * s / L.w;   // lateral metres (scaled)
			if ( abs( x ) > 40.0 ) continue;
			float y = ( cameraPosition.y + d.y * s - L.z ) / L.w;   // metres above the crag top (scaled)
			float pm = max( s * pixAng / L.w, 1e-3 );
			// crag: jagged pinnacle rising out of the fog
			float jag = ( skN2( vec2( y * 0.11, float( k ) * 7.0 ) ) - 0.5 ) * 8.0 + ( skN2( vec2( y * 0.5, float( k ) * 3.0 + 1.0 ) ) - 0.5 ) * 2.5;
			float cw = mix( 13.0, 30.0, clamp( - y / 70.0, 0.0, 1.0 ) ) + jag;
			float crag = y < 1.0 ? cw - abs( x + jag * 0.25 ) : - 1.0;
			// keep: main tower, belfry, spire, two pinnacle turrets, lower annexe with its own spire
			float tower = min( 4.0 - abs( x ), min( y, 40.0 - y ) );
			float belf = min( 4.7 - abs( x ), min( y - 38.0, 42.0 - y ) );
			float spire = min( ( 1.0 - ( y - 42.0 ) / 34.0 ) * 4.4 - abs( x ), y - 42.0 );
			float tur = min( 1.1 - abs( abs( x ) - 4.9 ), min( y - 26.0, 47.0 - y ) );
			tur = max( tur, min( ( 1.0 - ( y - 47.0 ) / 9.0 ) * 1.3 - abs( abs( x ) - 4.9 ), y - 47.0 ) );
			float ann = min( 2.6 - abs( x - 9.5 ), min( y, 22.0 - y ) );
			ann = max( ann, min( ( 1.0 - ( y - 22.0 ) / 16.0 ) * 3.0 - abs( x - 9.5 ), y - 22.0 ) );
			float sdf = max( max( max( crag, tower ), max( belf, spire ) ), max( tur, ann ) );
			float cov = smoothstep( - pm, pm, sdf );
			if ( cov <= 0.0 ) continue;
			// shading: moonlit flank vs shadow flank, lit windows
			float lf = dot( vec2( - f.y, f.x ), mh ) * sign( x ) * 0.5 + 0.5;
			vec3 c = hc * 0.12 + uCloudL * ( 0.010 + 0.035 * lf );
			float isB = step( 0.0, max( max( tower, belf ), max( tur, ann ) ) );
			vec2 wc = floor( vec2( x / 1.6, y / 4.2 ) );
			float wn = step( 0.62, skH12( wc + float( k ) * 19.0 ) ) * step( abs( fract( x / 1.6 ) - 0.5 ), 0.22 ) * step( abs( fract( y / 4.2 ) - 0.5 ), 0.2 );
			c += vec3( 1.0, 0.55, 0.22 ) * 0.9 * wn * isB * step( 2.0, y ) * step( y, 36.0 ) * step( abs( x ), 3.2 );
			// same aerial perspective as the fogged geometry
			float tau = uFogS.x * s + skyLayerTau( cameraPosition.y, d.y * s, s, skyFogB.x, skyFogB.y, skyFogB.z );
			c = mix( c, hc, 1.0 - exp( - tau ) );
			col = mix( col, c, cov );
		}
	}

	gl_FragColor = vec4( col, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#ifdef TONE_MAPPING
		gl_FragColor.rgb += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
	#endif
}
`;

export function createDome({ moonTex }) {
  const U = {
    ...SKYU,
    uMoonTex: { value: moonTex.texture },
    uMoonA: { value: new THREE.Vector4(THREE.MathUtils.degToRad(2.6), 1.35, moonTex.rmax, 0.10) },
    uMoonR: { value: new THREE.Vector3(1, 0, 0) },
    uMoonU: { value: new THREE.Vector3(0, 1, 0) },
    uHalo: { value: new THREE.Vector4(0.55, 0.012, 0.22, 0.07) },
    uStars: { value: new THREE.Vector4(1.0, 0.45, 0.055, 9.0) },
    uGalN: { value: new THREE.Vector3(0, 0, 1) },
    uGalE: { value: new THREE.Vector3(0, 1, 0) },
    uCloud: { value: new THREE.Vector4(0.52, 0.92, 0.55, 0) },
    uCloudW: { value: new THREE.Vector4(0, 0, 0, 0) },
    uCloudL: { value: new THREE.Vector3(0.30, 0.36, 0.48) },
    uCloudP: { value: new THREE.Vector4(1.0, 0.9, 0.35, 0) },
    uAur: { value: new THREE.Vector4(0, 0, 0, 0) },
    uSmoke: { value: new THREE.Vector4(0, 0, 0, 0) },
    uSea: { value: new THREE.Vector4(-24, 0.35, 0.6, 0.12) },
    uRidge: { value: new THREE.Vector4(1, 0.8, 1, 1) },
    uFogS: { value: new THREE.Vector4(0.0016, 0, 0, 0) },
    uLm: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
  };
  const mat = new THREE.ShaderMaterial({
    name: 'sky:dome',
    vertexShader: VERT, fragmentShader: FRAG, uniforms: U,
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
  });
  const geo = new THREE.SphereGeometry(1, 96, 48);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky:dome';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1e6;          // last of the opaque list: only uncovered pixels shade the sky
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.matrixAutoUpdate = false;
  return { mesh, material: mat, uniforms: U };
}
