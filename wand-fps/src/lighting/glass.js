// OWNER: lighting. Stained-glass moonlight:
//
//   buildGlassMap()  renders every stained-glass pane ONCE from the moon
//                    (orthographic, fitted to the library + scriptorium
//                    glass) into a float target: rgb = transmittance
//                    (saturated glass colour, lead cames black), a = depth of
//                    the pane along the moon ray (m). Read back into a
//                    half-float DataTexture shared by every lit material
//                    (chunk.js lgGlassTint) and by the shafts below.
//   buildShafts()    one additive prism per window the moon shines through,
//                    from the pane to where the beam lands. The fragment
//                    shader intersects the view ray with its prism and
//                    ray-marches the glass map (so the beams carry the exact
//                    window colours/tracery), with drifting dust noise.
import * as THREE from 'three';
import { rngFor } from '../engine/rng.js';

const GLASS_VERT = /* glsl */`
uniform mat4 uGM;
uniform float uDepthRange;
varying vec2 vUv;
varying float vDepth;
void main() {
	vec4 wp = modelMatrix * vec4( position, 1.0 );
	vec3 g = ( uGM * wp ).xyz;
	vUv = uv;
	vDepth = g.z;
	gl_Position = vec4( g.xy * 2.0 - 1.0, clamp( g.z / uDepthRange, 0.0, 1.0 ) * 2.0 - 1.0, 1.0 );
}
`;
const GLASS_FRAG = /* glsl */`
uniform sampler2D uT0;
uniform sampler2D uT1;
varying vec2 vUv;
varying float vDepth;
void main() {
	vec3 a = texture2D( uT0, vUv ).rgb;
	float lead = texture2D( uT1, vUv ).a;
	float v = max( a.r, max( a.g, a.b ) );
	vec3 hue = a / max( v, 0.02 );
	float l = dot( hue, vec3( 0.2126, 0.7152, 0.0722 ) );
	hue = max( mix( vec3( l ), hue, 1.35 ), 0.0 );           // richer than the albedo
	vec3 t = mix( vec3( 1.0 ), hue, 0.9 ) * clamp( 0.25 + v * 1.6, 0.0, 1.0 );
	t *= 1.0 - smoothstep( 0.25, 0.6, lead );
	gl_FragColor = vec4( t, max( vDepth, 0.02 ) );
}
`;

/** f32 -> f16 bits (round to nearest even-ish; no NaN handling needed here). */
const _f = new Float32Array(1), _u = new Uint32Array(_f.buffer);
export function toHalf(v) {
  _f[0] = v;
  const x = _u[0];
  const sign = (x >>> 16) & 0x8000;
  let e = ((x >>> 23) & 0xff) - 127 + 15;
  let m = x & 0x7fffff;
  if (e <= 0) {
    if (e < -10) return sign;
    m = (m | 0x800000) >> (1 - e);
    return sign | ((m + 0x1000) >> 13);
  }
  if (e >= 31) return sign | 0x7c00;
  const h = sign | (e << 10) | (m >> 13);
  return (m & 0x1000) ? h + 1 : h;
}

/**
 * meshes: stained-glass meshes (world). Returns { matrix (world -> uv,depth),
 * basis, bounds } and fills `tex` (SharedDataTexture, RGBA half float).
 */
export function buildGlassMap(ctx, { moonDir, meshes, tex, textureSet }) {
  const { renderer } = ctx.render;
  const size = tex.image.width;
  const f = moonDir.clone().negate().normalize();
  let right = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0));
  if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
  right.normalize();
  const up = new THREE.Vector3().crossVectors(right, f).normalize();
  const bb = new THREE.Box3();
  const tmp = new THREE.Box3();
  for (const m of meshes) {
    m.geometry.computeBoundingBox();
    tmp.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
    bb.union(tmp);
  }
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity, w0 = Infinity, w1 = -Infinity;
  const c = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    c.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z);
    const s = c.dot(right), t = c.dot(up), w = c.dot(f);
    s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); w0 = Math.min(w0, w); w1 = Math.max(w1, w);
  }
  const pad = 0.5;
  s0 -= pad; s1 += pad; t0 -= pad; t1 += pad; w0 -= 2;
  const sx = s1 - s0, sy = t1 - t0;
  const M = new THREE.Matrix4().set(
    right.x / sx, right.y / sx, right.z / sx, -s0 / sx,
    up.x / sy, up.y / sy, up.z / sy, -t0 / sy,
    f.x, f.y, f.z, -w0,
    0, 0, 0, 1,
  );
  const depthRange = (w1 - w0) + 2;

  // render
  const set = textureSet;
  const mat = new THREE.ShaderMaterial({
    vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG, side: THREE.DoubleSide,
    uniforms: { uGM: { value: M }, uDepthRange: { value: depthRange }, uT0: { value: set ? set.t0 : null }, uT1: { value: set ? set.t1 : null } },
  });
  const scene = new THREE.Scene();
  for (const m of meshes) {
    const g = new THREE.Mesh(m.geometry, mat);
    g.matrixAutoUpdate = false; g.matrix.copy(m.matrixWorld); g.matrixWorld.copy(m.matrixWorld);
    g.frustumCulled = false;
    scene.add(g);
  }
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prevRT = renderer.getRenderTarget();
  const prevColor = new THREE.Color(); renderer.getClearColor(prevColor);
  const prevAlpha = renderer.getClearAlpha();
  const prevAuto = renderer.autoClear;
  const prevShadow = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  renderer.clear(true, true, true);
  renderer.render(scene, cam);
  const px = new Float32Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
  renderer.setRenderTarget(prevRT);
  renderer.setClearColor(prevColor, prevAlpha);
  renderer.autoClear = prevAuto;
  renderer.shadowMap.autoUpdate = prevShadow;
  rt.dispose(); mat.dispose();

  const data = tex.image.data;
  let covered = 0;
  for (let i = 0; i < px.length; i++) data[i] = toHalf(px[i]);
  for (let i = 3; i < px.length; i += 4) if (px[i] > 0) covered++;
  tex.needsUpdate = true;
  return { matrix: M, right, up, f, depthRange, covered, size, extent: [sx, sy] };
}

// ------------------------------------------------------------------ shafts

const SHAFT_VERT = /* glsl */`
attribute vec3 aO;
attribute vec3 aIx;
attribute vec3 aIy;
attribute vec3 aIz;
varying vec3 vW;
varying vec3 vO;
varying vec3 vIx;
varying vec3 vIy;
varying vec3 vIz;
#include <fog_pars_vertex>
void main() {
	vec4 wp = modelMatrix * vec4( position, 1.0 );
	vW = wp.xyz; vO = aO; vIx = aIx; vIy = aIy; vIz = aIz;
	vec4 mvPosition = viewMatrix * wp;
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}
`;
const SHAFT_FRAG = /* glsl */`
uniform sampler2D uGlass;
uniform mat4 uGM;
uniform highp sampler3D uNoise;
uniform vec3 uColor;
uniform float uTime;
uniform vec4 uP;        // x intensity, y depth bias, z noise scale, w fade along the beam
varying vec3 vW;
varying vec3 vO;
varying vec3 vIx;
varying vec3 vIy;
varying vec3 vIz;
#include <fog_pars_fragment>
vec3 toQ( vec3 p ) { vec3 d = p - vO; return vec3( dot( vIx, d ), dot( vIy, d ), dot( vIz, d ) ); }
void main() {
	vec3 rd = normalize( vW - cameraPosition );
	vec3 qo = toQ( cameraPosition );
	vec3 qd = vec3( dot( vIx, rd ), dot( vIy, rd ), dot( vIz, rd ) );
	vec3 inv = 1.0 / ( qd + sign( qd ) * 1e-6 + vec3( equal( qd, vec3( 0.0 ) ) ) * 1e-6 );
	vec3 ta = ( vec3( 0.0 ) - qo ) * inv, tb = ( vec3( 1.0 ) - qo ) * inv;
	vec3 tlo = min( ta, tb ), thi = max( ta, tb );
	float tEnter = max( max( tlo.x, tlo.y ), tlo.z );
	float tExit = min( min( thi.x, thi.y ), thi.z );
	if ( gl_FrontFacing ) { if ( tEnter < 0.0 ) discard; } else { if ( tEnter >= 0.0 ) discard; }
	float t0 = max( tEnter, 0.0 ), t1 = tExit;
	if ( t1 <= t0 ) discard;
	const int N = 14;
	float dt = ( t1 - t0 ) / float( N );
	vec3 acc = vec3( 0.0 );
	for ( int i = 0; i < N; i ++ ) {
		float t = t0 + ( float( i ) + 0.5 ) * dt;
		vec3 p = cameraPosition + rd * t;
		vec3 g = ( uGM * vec4( p, 1.0 ) ).xyz;
		vec4 gl = texture2D( uGlass, g.xy );
		float behind = step( 0.01, gl.a ) * step( gl.a + uP.y, g.z );
		vec3 q = toQ( p );
		float edge = smoothstep( 0.0, 0.07, q.x ) * smoothstep( 1.0, 0.93, q.x ) * smoothstep( 0.0, 0.05, q.y ) * smoothstep( 1.0, 0.95, q.y );
		float along = exp( - q.z * uP.w ) * smoothstep( 0.0, 0.04, q.z ) * smoothstep( 1.0, 0.85, q.z );
		float n1 = texture( uNoise, p * uP.z + vec3( 0.0, - uTime * 0.012, uTime * 0.008 ) ).r;
		float n2 = texture( uNoise, p * uP.z * 2.7 + vec3( uTime * 0.02, 0.0, 0.0 ) ).r;
		float dust = 0.35 + 1.1 * n1 * ( 0.6 + 0.8 * n2 );
		acc += gl.rgb * ( behind * edge * along * dust );
	}
	// optical-depth style saturation: end-on views along a 30 m beam stay below ~0.6 x moon
	vec3 col = uColor * 0.6 * ( 1.0 - exp( - acc * dt * uP.x / 0.6 ) );
	#ifdef USE_FOG
		#ifdef FOG_EXP2
			float fogF = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			float fogF = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		col *= 1.0 - fogF * 0.85;
	#endif
	gl_FragColor = vec4( col, 1.0 );
}
`;

/** Tileable value-noise volume (R8). */
export function noiseVolume(n = 32, key = 'lighting:dust') {
  const rng = rngFor(key);
  const lat = 8;
  const g = new Float32Array(lat * lat * lat);
  for (let i = 0; i < g.length; i++) g[i] = rng.float();
  const data = new Uint8Array(n * n * n);
  const sm = (t) => t * t * (3 - 2 * t);
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0, amp = 0.6, fq = 1, norm = 0;
    for (let o = 0; o < 2; o++) {
      const fx = x / n * lat * fq, fy = y / n * lat * fq, fz = z / n * lat * fq;
      const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
      const tx = sm(fx - ix), ty = sm(fy - iy), tz = sm(fz - iz);
      const L = (a, b, c) => g[((a % lat + lat) % lat) + lat * (((b % lat + lat) % lat) + lat * ((c % lat + lat) % lat))];
      const lerp = (a, b, t) => a + (b - a) * t;
      const c00 = lerp(L(ix, iy, iz), L(ix + 1, iy, iz), tx), c10 = lerp(L(ix, iy + 1, iz), L(ix + 1, iy + 1, iz), tx);
      const c01 = lerp(L(ix, iy, iz + 1), L(ix + 1, iy, iz + 1), tx), c11 = lerp(L(ix, iy + 1, iz + 1), L(ix + 1, iy + 1, iz + 1), tx);
      v += lerp(lerp(c00, c10, ty), lerp(c01, c11, ty), tz) * amp; norm += amp;
      amp *= 0.5; fq *= 2;
    }
    data[x + n * (y + n * z)] = Math.round(Math.min(1, Math.max(0, v / norm)) * 255);
  }
  const t = new THREE.Data3DTexture(data, n, n, n);
  t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/**
 * windows: [{ anchor, corners:[Vector3 x4] (window plane rect: o, o+a, o+a+b, o+b), length }]
 * Builds one merged prism mesh (one draw call).
 */
export function buildShafts({ windows, f, glassTex, glassMatrix, noise, color }) {
  const pos = [], aO = [], aIx = [], aIy = [], aIz = [], idx = [];
  const m = new THREE.Matrix3();
  for (const w of windows) {
    const { o, a, b, L } = w;
    const e = f.clone().multiplyScalar(L);
    m.set(a.x, b.x, e.x, a.y, b.y, e.y, a.z, b.z, e.z);
    const det = m.determinant();
    if (Math.abs(det) < 1e-6) continue;
    m.invert();
    const el = m.elements; // column-major
    const rx = [el[0], el[3], el[6]], ry = [el[1], el[4], el[7]], rz = [el[2], el[5], el[8]];
    const base = pos.length / 3;
    for (let k = 0; k < 8; k++) {
      const s = k & 1, t = (k >> 1) & 1, u = (k >> 2) & 1;
      const p = o.clone().addScaledVector(a, s).addScaledVector(b, t).addScaledVector(e, u);
      pos.push(p.x, p.y, p.z);
      aO.push(o.x, o.y, o.z); aIx.push(...rx); aIy.push(...ry); aIz.push(...rz);
    }
    // 12 triangles (winding fixed below by DoubleSide + gl_FrontFacing test via outward orientation)
    const F = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
    // orient faces outward: test against prism centre
    const ctr = o.clone().addScaledVector(a, 0.5).addScaledVector(b, 0.5).addScaledVector(e, 0.5);
    const P = (i) => new THREE.Vector3(pos[(base + i) * 3], pos[(base + i) * 3 + 1], pos[(base + i) * 3 + 2]);
    for (const q of F) {
      const p0 = P(q[0]), p1 = P(q[1]), p2 = P(q[2]);
      const n = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0));
      const fc = p0.clone().add(p2).multiplyScalar(0.5);
      const out = n.dot(fc.sub(ctr)) > 0;
      const [i0, i1, i2, i3] = out ? q : [q[0], q[3], q[2], q[1]];
      idx.push(base + i0, base + i1, base + i2, base + i0, base + i2, base + i3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aO', new THREE.Float32BufferAttribute(aO, 3));
  geo.setAttribute('aIx', new THREE.Float32BufferAttribute(aIx, 3));
  geo.setAttribute('aIy', new THREE.Float32BufferAttribute(aIy, 3));
  geo.setAttribute('aIz', new THREE.Float32BufferAttribute(aIz, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uGlass: { value: null }, uGM: { value: null }, uNoise: { value: null },
    uColor: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 }, uP: { value: new THREE.Vector4(0.11, 0.25, 0.22, 0.6) },
  }]);
  // merge() clones textures/matrices: assign shared references afterwards
  uniforms.uGlass.value = glassTex; uniforms.uGM.value = glassMatrix; uniforms.uNoise.value = noise; uniforms.uColor.value = color;
  const mat = new THREE.ShaderMaterial({
    vertexShader: SHAFT_VERT, fragmentShader: SHAFT_FRAG, uniforms, fog: true,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  mat.name = 'lighting:shafts';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'lighting:shafts';
  mesh.frustumCulled = true;
  mesh.renderOrder = 5;
  mesh.castShadow = false; mesh.receiveShadow = false;
  return mesh;
}
