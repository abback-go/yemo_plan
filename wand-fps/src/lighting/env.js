// OWNER: lighting. Procedural night environment -> PMREM (scene.environment).
//
// A radiance-only sky dome evaluated analytically per direction: deep blue
// zenith, lighter blue-grey horizon haze, a forward-scattering glow around
// the moon, the moon disc itself (HDR, so wet cobbles / puddles / metals pick
// up a sharp moon glint), a dark ground with faint distant ridges, and a few
// warm specks low on the horizon (lit windows of the far town). The sky owner
// may replace the content later (envScene is exposed; call refresh()).
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
	vDir = normalize( position );
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

const FRAG = /* glsl */`
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec4 uMoon;      // x disc radiance, y disc cos radius, z glow strength, w halo strength
varying vec3 vDir;
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float vnoise( vec2 p ) {
	vec2 i = floor( p ), f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y );
}
void main() {
	vec3 d = normalize( vDir );
	float y = d.y;
	float az = atan( d.z, d.x );
	vec3 col;
	if ( y >= 0.0 ) {
		col = mix( uHorizon, uZenith, pow( y, 0.45 ) );
		// thin cloud banks catching moonlight
		float c = vnoise( vec2( az * 3.0, y * 9.0 ) ) * vnoise( vec2( az * 7.0 + 3.0, y * 21.0 ) );
		col += uMoonColor * c * 0.035 * smoothstep( 0.0, 0.25, y ) * ( 1.0 - smoothstep( 0.5, 0.9, y ) );
	} else {
		// distant ridges: dark silhouette band, ground below
		float ridge = 0.035 + 0.03 * vnoise( vec2( az * 6.0, 0.0 ) ) + 0.015 * vnoise( vec2( az * 23.0, 1.0 ) );
		col = mix( uGround, uHorizon * 0.55, smoothstep( -0.25, 0.0, y ) );
		col *= 0.6;
	}
	// ridge silhouette cuts the lowest sky
	float ridgeH = 0.02 + 0.035 * vnoise( vec2( az * 5.0, 0.0 ) ) + 0.012 * vnoise( vec2( az * 19.0, 2.0 ) );
	if ( y > -0.02 && y < ridgeH ) {
		col = uGround * 1.4 + uHorizon * 0.12;
		// warm lit windows of the town / outbuildings
		float w = step( 0.985, hash( floor( vec2( az * 140.0, y * 160.0 ) ) ) ) * step( y, ridgeH - 0.006 );
		col += vec3( 1.0, 0.45, 0.14 ) * w * 0.6;
	}
	float m = dot( d, uMoonDir );
	col += uMoonColor * ( pow( max( m, 0.0 ), 12.0 ) * uMoon.z + pow( max( m, 0.0 ), 180.0 ) * uMoon.w ) * step( -0.02, y );
	float disc = smoothstep( uMoon.y - 0.00004, uMoon.y + 0.00004, m );
	col = mix( col, uMoonColor * uMoon.x, disc );
	gl_FragColor = vec4( col, 1.0 );
}
`;

export function createEnvironment(ctx, { moonDir, moonColor }) {
  const { renderer } = ctx.render;
  const envScene = new THREE.Scene();
  const uniforms = {
    uMoonDir: { value: moonDir.clone() },
    uMoonColor: { value: moonColor.clone() },
    uZenith: { value: new THREE.Color().setRGB(0.010, 0.016, 0.034) },
    uHorizon: { value: new THREE.Color().setRGB(0.040, 0.052, 0.078) },
    uGround: { value: new THREE.Color().setRGB(0.010, 0.011, 0.013) },
    uMoon: { value: new THREE.Vector4(60, Math.cos(THREE.MathUtils.degToRad(1.6)), 0.20, 0.9) },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), mat);
  dome.frustumCulled = false;
  envScene.add(dome);

  const pmrem = new THREE.PMREMGenerator(renderer);
  let rt = null;
  const api = {
    envScene, uniforms,
    texture: null,
    /** Re-render the PMREM (moon moved, sky changed). Keeps the same texture size → no new programs. */
    refresh() {
      const prev = rt;
      rt = pmrem.fromScene(envScene, 0, 0.1, 100, { size: 256 });
      api.texture = rt.texture;
      if (prev) prev.dispose();
      return api.texture;
    },
  };
  api.refresh();
  return api;
}
