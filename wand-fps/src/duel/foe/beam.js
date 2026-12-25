// OWNER: duel/foe. The furnace beam: a shaft of molten light from the visor, the line on the floor
// that says where it will come, and the trench it burns into the paving. One mesh, one material, one
// draw call, made at boot; nothing is allocated while it burns.
import * as THREE from 'three';

const TRAIL = 120, GLINTS = 4, TOP = 3 + GLINTS, QUADS = TOP + TRAIL;      // shaft, aim line, pool of light at the end, glints (blade, three stones), scorch
const TRAIL_LIFE = 6;                                        // s until the char has faded

const VERT = /* glsl */`
attribute vec4 aK;     // kind, across (-1..1), along (m), strength
attribute vec4 aB;     // shaft: its direction + half width; end glow: w = half size (both turn to whatever eye looks)
attribute float aAge;
varying vec4 vK;
varying float vAge;
void main() {
	vK = aK; vAge = aAge;
	vec3 p = position;
	if ( aK.x < 0.5 ) p += normalize( cross( aB.xyz, p - cameraPosition ) ) * aB.w * aK.y;
	else if ( aK.x > 1.5 && aK.x < 2.5 ) {
		vec3 d = normalize( cameraPosition - p ), r = normalize( cross( vec3( 0.0, 1.0, 0.0 ), d ) );
		if ( aK.x > 2.1 ) vK.w *= smoothstep( 1.8, 4.5, distance( cameraPosition, p ) );      // read from afar; at arm's length the blade speaks for itself
		p += d * 0.16 + r * aB.w * aK.y + cross( d, r ) * aB.w * aK.z;
	}
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`;
const FRAG = /* glsl */`
precision highp float;
varying vec4 vK;
varying float vAge;
uniform float uTime;
float h1( float x ) { return fract( sin( x * 127.1 ) * 43758.5453 ); }
float n1( float x ) { float i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f ); return mix( h1( i ), h1( i + 1.0 ), f ); }
void main() {
	float v = vK.y, s = vK.z, k = vK.w;
	vec3 c = vec3( 0.0 ); float a = 0.0;
	if ( vK.x < 0.5 ) {                                     // shaft: white-hot thread, ropes of fire racing round it, soft sleeve
		float w1 = 0.20 * ( n1( s * 1.7 - uTime * 34.0 ) - 0.5 ) + 0.10 * ( n1( s * 5.0 - uTime * 61.0 ) - 0.5 );
		float w2 = 0.34 * ( n1( s * 1.1 - uTime * 23.0 + 40.0 ) - 0.5 );
		float core = exp( - pow( ( v - w1 * 0.35 ) * 9.0, 2.0 ) );
		float rope = exp( - pow( ( v - w1 * 1.6 ) * 7.0, 2.0 ) ) + exp( - pow( ( v + w2 * 1.3 ) * 6.0, 2.0 ) );
		float sleeve = exp( - v * v * 7.0 ) * ( 0.55 + 0.6 * n1( s * 2.3 - uTime * 40.0 ) );
		float foot = smoothstep( 0.0, 0.35, s );
		c = vec3( 1.0, 0.80, 0.50 ) * core * 8.0 + vec3( 1.0, 0.36, 0.07 ) * rope * 2.4 * foot + vec3( 1.0, 0.24, 0.04 ) * sleeve * 0.75 * foot;
		c *= k * smoothstep( 1.0, 0.72, abs( v ) );
	} else if ( vK.x < 1.5 ) {                              // aim line: embers crawling toward the target
		float dash = 0.45 + 0.55 * smoothstep( 0.25, 0.6, n1( s * 3.2 - uTime * 7.0 ) );
		float w = exp( - v * v * 26.0 ) + 0.20 * exp( - v * v * 4.0 );
		c = mix( vec3( 1.0, 0.16, 0.03 ), vec3( 1.0, 0.46, 0.12 ), k ) * w * dash * k * 2.6 * smoothstep( 0.0, 1.2, s );
	} else if ( vK.x > 2.1 && vK.x < 2.5 ) {                // the head of the heat running up the blade: seen across the hall
		float r = length( vec2( v, s ) ), ray = exp( - s * s * 900.0 - v * v * 7.0 ) + 0.6 * exp( - v * v * 900.0 - s * s * 16.0 );
		c = ( vec3( 1.0, 0.70, 0.36 ) * ( exp( - r * r * 90.0 ) * 5.0 + ray * 1.3 ) + vec3( 1.0, 0.30, 0.06 ) * exp( - r * r * 11.0 ) * 0.5 ) * k * smoothstep( 1.0, 0.6, r );
	} else if ( vK.x < 2.5 ) {                              // where it lands
		float r = length( vec2( v, s ) );
		float spikes = 0.75 + 0.5 * n1( atan( s, v ) * 5.0 + uTime * 30.0 );
		c = ( vec3( 1.0, 0.72, 0.4 ) * exp( - r * r * 26.0 ) * 6.0 + vec3( 1.0, 0.34, 0.07 ) * exp( - r * r * 6.0 * spikes ) * 1.6 ) * k * smoothstep( 1.0, 0.6, r );
	} else {                                                // trench: lava, then char
		float edge = abs( v ) + 0.35 * ( n1( s * 9.0 ) - 0.5 ) + 0.15 * ( n1( s * 31.0 ) - 0.5 );
		float in1 = 1.0 - smoothstep( 0.18, 0.34, edge ), in2 = 1.0 - smoothstep( 0.35, 0.95, edge );
		float hot = exp( - vAge * 2.1 ), ember = exp( - vAge * 0.8 ) * smoothstep( 0.55, 0.8, n1( s * 21.0 + v * 6.0 ) );
		c = ( mix( vec3( 1.0, 0.18, 0.03 ), vec3( 1.0, 0.55, 0.18 ), hot ) * in1 * ( hot * 3.6 + ember * 0.9 ) + vec3( 1.0, 0.22, 0.04 ) * in2 * hot * 0.5 ) * k;
		a = in2 * 0.82 * k * ( 1.0 - smoothstep( ${(TRAIL_LIFE * 0.55).toFixed(2)}, ${TRAIL_LIFE.toFixed(2)}, vAge ) );
	}
	if ( a < 0.002 && dot( c, vec3( 1.0 ) ) < 0.002 ) discard;
	gl_FragColor = vec4( c, a );
}`;

const _a = new THREE.Vector3(), _b = new THREE.Vector3();

export function createBeam(ctx) {
  const pos = new Float32Array(QUADS * 12), k = new Float32Array(QUADS * 16), age = new Float32Array(QUADS * 4), bb = new Float32Array(QUADS * 16), idx = [];
  for (let q = 0; q < QUADS; q++) idx.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 1, q * 4 + 3, q * 4 + 2);
  const g = new THREE.BufferGeometry(), dyn = (a, n) => { const b = new THREE.BufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); return b; };
  g.setAttribute('position', dyn(pos, 3)); g.setAttribute('aK', dyn(k, 4)); g.setAttribute('aAge', dyn(age, 1)); g.setAttribute('aB', dyn(bb, 4)); g.setIndex(idx);
  const uTime = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    name: 'duel:foe-beam', vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'duel:foe-beam'; mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.castShadow = mesh.receiveShadow = false;
  ctx.render.scene.add(mesh);
  ctx.events.on(ctx.EV.GAME_READY, () => { mesh.visible = false; });

  const S = { on: 0, aim: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), foot: new THREE.Vector3(), wall: false, floorY: 0, seg: [], n: 0, glints: Array.from({ length: GLINTS }, () => ({ p: new THREE.Vector3(), k: 0, r: 0.2 })) };
  for (let i = 0; i < TRAIL; i++) S.seg.push({ t: 1e9, a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), s0: 0, s1: 0 });
  let last = null, run = 0;
  const lastL = new THREE.Vector3(), lastR = new THREE.Vector3();

  const quad = (q, p0, p1, p2, p3, kind, s0, s1, str, ag = 0, vA = -1, vB = 1) => {
    const P = [p0, p1, p2, p3];
    for (let i = 0; i < 4; i++) {
      pos[q * 12 + i * 3] = P[i].x; pos[q * 12 + i * 3 + 1] = P[i].y; pos[q * 12 + i * 3 + 2] = P[i].z;
      k[q * 16 + i * 4] = kind; k[q * 16 + i * 4 + 1] = i & 1 ? vB : vA; k[q * 16 + i * 4 + 2] = i < 2 ? s0 : s1; k[q * 16 + i * 4 + 3] = str;
      age[q * 4 + i] = ag;
    }
  };
  const none = (q) => { for (let i = 0; i < 12; i++) pos[q * 12 + i] = 0; };
  const q0 = new THREE.Vector3(), q1 = new THREE.Vector3(), q2 = new THREE.Vector3(), q3 = new THREE.Vector3();

  const api = {
    mesh, state: S,
    /** Aim line on the floor. k 0..1 */
    aim(foot, to, strength) { S.aim = strength; S.foot.copy(foot); S.to.copy(to); },
    /** Glint that can be read across the hall. slot 0: the head of the heat on the blade, 1..3: a flying stone (p null: gone). */
    spark(p, radius = 0.2, strength = 1, slot = 0) { const g = S.glints[slot]; g.k = p ? strength : 0; if (p) { g.p.copy(p); g.r = radius; } },
    /** The shaft itself, from -> to. onFloor: burn the paving at the end of it. */
    fire(from, to, strength, onFloor, floorY) {
      S.on = strength; S.from.copy(from); S.to.copy(to); S.wall = !onFloor; S.floorY = floorY;
      if (strength <= 0 || !onFloor) { last = null; return; }
      if (last && last.distanceToSquared(to) < 0.0016) return;
      if (!last) { last = to.clone(); lastL.copy(to); lastR.copy(to); return; }
      _a.subVectors(to, last).setY(0);
      const len = _a.length();
      if (len > 2.5) { last.copy(to); lastL.copy(to); lastR.copy(to); return; }
      _b.set(-_a.z, 0, _a.x).normalize().multiplyScalar(0.3);
      const s = S.seg[S.n % TRAIL]; S.n++;
      s.t = 0; s.a.copy(lastL); s.b.copy(lastR); s.c.copy(to).sub(_b); s.d.copy(to).add(_b); s.s0 = run; run += len; s.s1 = run;
      for (const p of [s.a, s.b, s.c, s.d]) p.y = floorY + 0.004;
      lastL.copy(s.c); lastR.copy(s.d); last.copy(to);
    },
    stop() { S.on = 0; S.aim = 0; S.glints[0].k = 0; last = null; },
    clear() { api.stop(); for (const g of S.glints) g.k = 0; for (const s of S.seg) s.t = 1e9; mesh.visible = false; },
    tick(dt) { let live = false; for (const s of S.seg) { s.t += dt; if (s.t < TRAIL_LIFE) live = true; } S.live = live; },
    /** Refill the quads. */
    frame(time) {
      uTime.value = time;
      mesh.visible = S.on > 0 || S.aim > 0 || S.glints.some((g) => g.k > 0) || S.live;
      if (!mesh.visible) return;
      if (S.on > 0) {
        _a.subVectors(S.to, S.from); const len = _a.length(); _a.normalize();
        quad(0, S.from, S.from, S.to, S.to, 0, 0, len, S.on);
        for (let i = 0; i < 4; i++) { bb[i * 4] = _a.x; bb[i * 4 + 1] = _a.y; bb[i * 4 + 2] = _a.z; bb[i * 4 + 3] = (i < 2 ? 0.2 : 0.34) * S.on; }
        quad(2, S.to, S.to, S.to, S.to, 2, -1, 1, S.on);
        for (let i = 0; i < 4; i++) bb[32 + i * 4 + 3] = 1.15 * S.on;
      } else { none(0); none(2); }
      S.glints.forEach((g, n) => { const q = 3 + n; if (g.k > 0) { quad(q, g.p, g.p, g.p, g.p, 2.3, -1, 1, g.k); for (let i = 0; i < 4; i++) bb[q * 16 + i * 4 + 3] = g.r; } else none(q); });
      if (S.aim > 0) {
        _a.subVectors(S.to, S.foot).setY(0); const len = _a.length(); _a.normalize(); _b.set(-_a.z, 0, _a.x).multiplyScalar(0.17);
        const y = S.foot.y + 0.012;
        q0.copy(S.foot).sub(_b).setY(y); q1.copy(S.foot).add(_b).setY(y); q2.copy(S.to).sub(_b).setY(y); q3.copy(S.to).add(_b).setY(y);
        quad(1, q0, q1, q2, q3, 1, 0, len, S.aim);
      } else none(1);
      S.seg.forEach((s, i) => { if (s.t < TRAIL_LIFE) quad(TOP + i, s.a, s.b, s.c, s.d, 3, s.s0, s.s1, 1, s.t); else none(TOP + i); });
      g.attributes.position.needsUpdate = g.attributes.aK.needsUpdate = g.attributes.aAge.needsUpdate = g.attributes.aB.needsUpdate = true;
    },
    dispose() { ctx.render.scene.remove(mesh); g.dispose(); mat.dispose(); },
  };
  return api;
}
