// OWNER: props. Procedural emissive FX quads for props — ONE shader program,
// usually ONE draw call for the whole castle (InstancedMesh, additive):
//
//   kind 0 candle flame    (axial billboard, blue root, soft flicker)
//   kind 1 torch flame     (axial billboard, turbulent tongues)
//   kind 2 brazier fire    (axial billboard, wide, very turbulent)
//   kind 3 lantern flame   (axial billboard, small, calm)
//   kind 4 ember bed       (oriented quad, crawling hot cracks)
//   kind 5 water stream    (oriented quad, falling streaks)
//   kind 6 water ripples   (oriented quad, expanding rings)
//   kind 7 arcane glow     (screen billboard, soft core + slow rays)
//
// Per instance: instanceMatrix (position + size in scale), aFx (kind, phase,
// gain, seed), aTint (rgb, mode: 0 axial billboard, 1 oriented, 2 screen).
// Phases are per instance (fixes the shared-phase look of the catalogue
// flame material). Time = ctx.time.t only (R1). Fog fades the additive light.
import * as THREE from 'three';

export const FX_KIND = { candle: 0, torch: 1, brazier: 2, lantern: 3, ember: 4, water: 5, ripple: 6, arcane: 7 };
const MODE = [0, 0, 0, 0, 1, 1, 1, 2];

const VERT = /* glsl */`
uniform float uTime;
attribute vec4 aFx;
attribute vec4 aTint;
varying vec2 vUv;
varying vec4 vFx;
varying vec3 vTint;
varying float vFogD;
void main() {
	vUv = uv; vFx = aFx; vTint = aTint.rgb;
	mat4 im = modelMatrix * instanceMatrix;
	vec3 c = im[3].xyz;
	float w = length( im[0].xyz ), h = length( im[1].xyz );
	vec3 wp;
	if ( aTint.w < 0.5 ) {
		vec3 toCam = cameraPosition - c;
		vec3 right = vec3( toCam.z, 0.0, - toCam.x );
		float rl = length( right );
		right = rl > 1e-4 ? right / rl : vec3( 1.0, 0.0, 0.0 );
		float t = uTime * ( 1.1 + aFx.w * 0.7 ) + aFx.y;
		float lean = ( sin( t * 1.3 ) * 0.6 + sin( t * 2.9 + 1.7 ) * 0.4 ) * 0.09 * position.y * position.y;
		// pull toward the camera a little so wall-mounted flames are not clipped by their bracket
		vec3 toC = rl > 1e-4 ? normalize( toCam ) : vec3( 0.0 );
		wp = c + right * ( position.x + lean ) * w + vec3( 0.0, 1.0, 0.0 ) * position.y * h + toC * w * 0.25;
	} else if ( aTint.w < 1.5 ) {
		wp = ( im * vec4( position, 1.0 ) ).xyz;
	} else {
		vec3 camR = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
		vec3 camU = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
		wp = c + camR * position.x * w + camU * ( position.y - 0.5 ) * h;
	}
	vec4 mvPosition = viewMatrix * vec4( wp, 1.0 );
	vFogD = - mvPosition.z;
	gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAG = /* glsl */`
uniform float uTime;
uniform vec4 uGain;      // x fire, y water, z arcane, w embers
uniform vec3 fogColor;
uniform float fogDensity;
varying vec2 vUv;
varying vec4 vFx;
varying vec3 vTint;
varying float vFogD;

float hsh( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float vn( vec2 p ) {
	vec2 i = floor( p ), f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( hsh( i ), hsh( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hsh( i + vec2( 0.0, 1.0 ) ), hsh( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
float fbm3( vec2 p ) { return vn( p ) * 0.55 + vn( p * 2.07 + 13.7 ) * 0.3 + vn( p * 4.31 + 31.1 ) * 0.15; }
vec3 ramp( float k ) {
	vec3 c1 = vec3( 0.45, 0.05, 0.008 ), c2 = vec3( 1.0, 0.3, 0.045 ), c3 = vec3( 1.0, 0.62, 0.2 ), c4 = vec3( 1.0, 0.9, 0.7 );
	return k < 0.34 ? mix( c1, c2, k / 0.34 ) : k < 0.68 ? mix( c2, c3, ( k - 0.34 ) / 0.34 ) : mix( c3, c4, ( k - 0.68 ) / 0.32 );
}

vec3 flame( vec2 uv, float kind, float ph, float sd ) {
	float t = uTime;
	float y = uv.y, x = uv.x * 2.0 - 1.0;
	float turb = kind < 0.5 ? 0.22 : kind < 1.5 ? 0.9 : kind < 2.5 ? 1.15 : 0.15;
	float spd = kind < 0.5 ? 1.0 : kind < 2.5 ? 2.0 : 0.8;
	float n1 = fbm3( vec2( x * 1.6 + sd * 11.0, y * 2.0 - t * spd * 1.7 + ph ) );
	float n2 = fbm3( vec2( x * 3.3 - sd * 5.0, y * 3.6 - t * spd * 2.9 + ph * 1.3 ) );
	x += ( n1 - 0.5 ) * 0.6 * turb * y;
	float yy = clamp( y, 0.0, 1.0 );
	float prof = pow( yy * 1.02, 0.42 ) * pow( 1.0 - yy, 0.7 ) * 1.9;
	float d = abs( x ) / max( prof, 1e-3 );
	float edge = 1.0 - smoothstep( 0.5, 1.0, d + ( n2 - 0.5 ) * 0.7 * turb );
	float tongue = smoothstep( 0.3, 1.0, y ) * smoothstep( 0.35, 0.75, n2 ) * turb;
	float body = clamp( edge * ( 1.0 - tongue * 0.9 ), 0.0, 1.0 );
	float core = ( 1.0 - smoothstep( 0.0, 0.62, d ) ) * smoothstep( 0.02, 0.2, y ) * ( 1.0 - smoothstep( 0.2, 0.72, y ) );
	float temp = clamp( body * 0.5 + core * 0.62 - y * 0.18 + ( n1 - 0.5 ) * 0.2 * turb, 0.0, 1.0 );
	vec3 col = ramp( temp );
	float a = body * ( 0.55 + 0.45 * core );
	float blue = ( kind < 0.5 || ( kind > 2.5 && kind < 3.5 ) ) ? 1.0 : 0.0;
	col = mix( col, vec3( 0.18, 0.32, 1.0 ), blue * smoothstep( 0.2, 0.0, y ) * ( 1.0 - core * 0.7 ) * 0.85 );
	float fl = 0.86 + 0.14 * vn( vec2( t * ( 6.0 + sd * 3.0 ) + ph * 4.0, sd * 37.0 ) );
	return col * a * fl;
}

void main() {
	float kind = vFx.x, ph = vFx.y, g = vFx.z, sd = vFx.w;
	vec3 col;
	if ( kind < 3.5 ) {
		col = flame( vUv, kind, ph, sd ) * uGain.x;
	} else if ( kind < 4.5 ) {
		vec2 p = vUv * 2.0 - 1.0;
		float r = length( p );
		float n = fbm3( vUv * 7.0 + vec2( uTime * 0.12, - uTime * 0.09 ) + sd * 9.0 );
		float m = fbm3( vUv * 15.0 - vec2( uTime * 0.31, uTime * 0.2 ) + ph );
		float k = smoothstep( 0.45, 0.85, n * 0.7 + m * 0.5 ) * ( 1.0 - smoothstep( 0.55, 1.0, r ) );
		col = ramp( 0.25 + k * 0.55 ) * k * ( 0.8 + 0.2 * sin( uTime * 2.1 + ph ) ) * uGain.w;
	} else if ( kind < 5.5 ) {
		float x = vUv.x * 2.0 - 1.0;
		float s = vn( vec2( vUv.x * 9.0 + sd * 17.0, vUv.y * 5.0 - uTime * 4.2 + ph ) );
		float s2 = vn( vec2( vUv.x * 21.0, vUv.y * 11.0 - uTime * 6.0 ) );
		float a = smoothstep( 0.35, 0.95, s * 0.7 + s2 * 0.45 ) * ( 1.0 - x * x ) * smoothstep( 0.0, 0.08, vUv.y ) * smoothstep( 1.0, 0.85, vUv.y );
		col = vec3( 0.55, 0.66, 0.78 ) * a * uGain.y;
	} else if ( kind < 6.5 ) {
		vec2 p = vUv * 2.0 - 1.0;
		float r = length( p );
		float w = fract( r * 2.2 - uTime * 0.45 + ph );
		float ring = smoothstep( 0.0, 0.06, w ) * ( 1.0 - smoothstep( 0.06, 0.22, w ) );
		col = vec3( 0.5, 0.6, 0.72 ) * ring * ( 1.0 - smoothstep( 0.4, 1.0, r ) ) * 0.6 * uGain.y;
	} else {
		vec2 p = vUv * 2.0 - 1.0;
		float r2 = dot( p, p );
		float a = atan( p.y, p.x );
		float rays = 0.65 + 0.35 * sin( a * 7.0 + uTime * 0.35 + ph ) * sin( a * 3.0 - uTime * 0.21 );
		float glow = exp( - r2 * 9.0 ) * 1.2 + exp( - r2 * 2.6 ) * 0.35 * rays;
		col = vTint * glow * ( 1.0 - smoothstep( 0.8, 1.0, r2 ) ) * uGain.z;
		g = 1.0;
	}
	col *= g * ( kind < 6.5 ? vTint : vec3( 1.0 ) );
	float fogF = 1.0 - exp( - fogDensity * fogDensity * vFogD * vFogD );
	col *= 1.0 - fogF;
	gl_FragColor = vec4( col, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

export function createFxMaterial() {
  const uniforms = {
    uTime: { value: 0 },
    uGain: { value: new THREE.Vector4(1, 1, 1, 1) },
    fogColor: { value: new THREE.Color(0, 0, 0) },
    fogNear: { value: 1 }, fogFar: { value: 1000 }, fogDensity: { value: 0 },
  };
  const m = new THREE.ShaderMaterial({
    name: 'props:fx', uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
  });
  m.forceSinglePass = true;
  return m;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
let QUAD = null;
function quadGeo() {
  if (QUAD) return QUAD;
  const g = new THREE.PlaneGeometry(1, 1, 1, 1);
  g.translate(0, 0.5, 0);
  QUAD = g;
  return g;
}

/**
 * Build an InstancedMesh from flame/fx records (world or local space).
 * flames: [{p, w, h, kind, gain}]  fx: [{m: Matrix4, kind, gain, tint}]
 */
export function buildFxMesh(material, flames, fx, rng, { name = 'props:fx' } = {}) {
  const n = flames.length + fx.length;
  if (!n) return null;
  const g = quadGeo().clone();
  const aFx = new Float32Array(n * 4), aTint = new Float32Array(n * 4);
  const mesh = new THREE.InstancedMesh(g, material, n);
  let i = 0;
  for (const f of flames) {
    const kind = FX_KIND[f.kind] ?? 0;
    _m.compose(_p.set(f.p[0], f.p[1], f.p[2]), _q.identity(), _s.set(f.w, f.h, 1));
    mesh.setMatrixAt(i, _m);
    aFx.set([kind, rng.float(0, 100), f.gain ?? 1, rng.next()], i * 4);
    const tint = f.tint || [1, 1, 1];
    aTint.set([tint[0], tint[1], tint[2], MODE[kind]], i * 4);
    i++;
  }
  for (const f of fx) {
    const kind = FX_KIND[f.kind] ?? 4;
    mesh.setMatrixAt(i, f.m);
    aFx.set([kind, rng.float(0, 100), f.gain ?? 1, rng.next()], i * 4);
    const tint = f.tint || [1, 1, 1];
    aTint.set([tint[0], tint[1], tint[2], MODE[kind]], i * 4);
    i++;
  }
  g.setAttribute('aFx', new THREE.InstancedBufferAttribute(aFx, 4));
  g.setAttribute('aTint', new THREE.InstancedBufferAttribute(aTint, 4));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.renderOrder = 20;
  mesh.name = name;
  return mesh;
}
