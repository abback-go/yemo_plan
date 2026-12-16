// OWNER: sky. Shared GLSL: hashing / noise, the sky-base radiance function and
// the uniform declarations shared by the sky dome and the global fog chunk.
//
// skyBase(dir) is THE horizon/zenith model of the night sky without discrete
// features (stars, moon disc, clouds, silhouettes). The fog chunk fogs every
// surface toward skyBase(viewDir), the dome paints skyBase(viewDir) behind its
// features — a fully fogged surface therefore dissolves exactly into the sky
// behind it (no seams, no "grey cards" in the distance).

export const SKY_PARS = /* glsl */`
uniform vec3 skyZen;      // zenith radiance (linear)
uniform vec3 skyHor;      // horizon radiance
uniform vec3 skyGlow;     // moon aureole colour
uniform vec4 skyGlowP;    // x inner gain, y inner sharpness, z wide gain, w wide sharpness
uniform vec4 skyMoonD;    // xyz unit direction toward the moon, w horizon band gain
uniform vec4 skyMood;     // x alarm, y ritual, z time (s), w horizon ember gain
`;

export const SKY_BASE = /* glsl */`
vec3 skyBase( vec3 d ) {
	float y = d.y;
	float yu = max( y, 0.0 );
	vec3 c = mix( skyHor, skyZen, pow( yu, 0.45 ) );
	// luminous band hugging the horizon (moonlit fog sea + airglow)
	c += skyHor * skyMoonD.w * exp( - abs( y ) * 14.0 );
	float m = dot( d, skyMoonD.xyz );
	c += skyGlow * ( skyGlowP.x * exp( ( m - 1.0 ) * skyGlowP.y ) + skyGlowP.z * exp( ( m - 1.0 ) * skyGlowP.w ) );
	// alarm: ember glow low in the sky (the burning castle under the smoke)
	c += vec3( 1.0, 0.36, 0.1 ) * skyMood.w * exp( - yu * 6.0 );
	return c;
}
`;

export const NOISE = /* glsl */`
float skH12( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
vec3 skH32( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
	p3 += dot( p3, p3.yxz + 33.33 );
	return fract( ( p3.xxy + p3.yzz ) * p3.zyx );
}
float skN2( vec2 p ) {
	vec2 i = floor( p ), f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	float a = skH12( i ), b = skH12( i + vec2( 1.0, 0.0 ) ), c = skH12( i + vec2( 0.0, 1.0 ) ), e = skH12( i + vec2( 1.0, 1.0 ) );
	return mix( mix( a, b, u.x ), mix( c, e, u.x ), u.y );
}
const mat2 skRot = mat2( 1.6, 1.2, - 1.2, 1.6 );
float skFbm5( vec2 p ) {
	float s = 0.0, a = 0.5;
	for ( int i = 0; i < 5; i ++ ) { s += a * skN2( p ); p = skRot * p + 7.3; a *= 0.5; }
	return s / 0.96875;
}
float skFbm3( vec2 p ) {
	float s = 0.0, a = 0.5;
	for ( int i = 0; i < 3; i ++ ) { s += a * skN2( p ); p = skRot * p + 3.1; a *= 0.5; }
	return s / 0.875;
}
// ridged, for mountain crests
float skRidge( vec2 p ) {
	float s = 0.0, a = 0.5, w = 1.0;
	for ( int i = 0; i < 5; i ++ ) {
		float n = 1.0 - abs( skN2( p ) * 2.0 - 1.0 );
		n *= n;
		s += a * n * w;
		w = clamp( n * 1.6, 0.0, 1.0 );
		p = skRot * p + 5.7; a *= 0.5;
	}
	return s;
}
`;
