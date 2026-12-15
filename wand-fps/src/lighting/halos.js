// OWNER: lighting. Atmospheric glow around every flame fixture: one
// InstancedMesh of camera-facing quads (1 draw call), additive, fogged.
// Colour/intensity per instance is rewritten each frame from the same
// flicker as the light it belongs to. The glow is pulled toward the camera
// by its radius so wall-mounted fixtures are not cut in half by the wall.
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec2 vUv;
varying vec3 vCol;
#include <fog_pars_vertex>
void main() {
	vec3 centre = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
	float size = length( instanceMatrix[ 0 ].xyz );
	vec4 mvPosition = viewMatrix * vec4( centre, 1.0 );
	float d = length( mvPosition.xyz );
	mvPosition.xyz += ( - mvPosition.xyz / max( d, 1e-3 ) ) * min( size * 0.7, d * 0.5 );
	mvPosition.xy += position.xy * size;
	gl_Position = projectionMatrix * mvPosition;
	vUv = uv;
	#ifdef USE_INSTANCING_COLOR
		vCol = instanceColor;
	#else
		vCol = vec3( 1.0 );
	#endif
	#include <fog_vertex>
}
`;
const FRAG = /* glsl */`
uniform float uGain;
varying vec2 vUv;
varying vec3 vCol;
#include <fog_pars_fragment>
void main() {
	vec2 q = vUv * 2.0 - 1.0;
	float r2 = dot( q, q );
	if ( r2 >= 1.0 ) discard;
	float core = exp( - r2 * 22.0 );
	float glow = exp( - r2 * 4.5 ) * ( 1.0 - r2 );
	// hot core reads whiter than the coloured haze around it
	vec3 col = ( vCol * vec3( 1.0, 1.5, 2.3 ) * core * 0.8 + vCol * glow * 0.2 ) * uGain;
	#ifdef USE_FOG
		#ifdef FOG_EXP2
			float fogF = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			float fogF = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		col *= 1.0 - fogF * 0.7;
	#endif
	gl_FragColor = vec4( col, 1.0 );
}
`;

export function createHalos(items) {
  const geo = new THREE.PlaneGeometry(2, 2);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uGain: { value: 1 } }]);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms, fog: true,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  mat.name = 'lighting:halos';
  const n = Math.max(1, items.length);
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.name = 'lighting:halos';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const it = items[i];
    if (it) m4.makeScale(it.size, it.size, it.size).setPosition(it.p[0], it.p[1], it.p[2]);
    else m4.makeScale(0.001, 0.001, 0.001).setPosition(0, -9999, 0);
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, col);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor.needsUpdate = true;
  mesh.count = items.length;
  return {
    mesh, uniforms,
    /** colours: Float32Array rgb per item (already flicker-scaled). */
    setColors(arr) {
      mesh.instanceColor.array.set(arr.subarray(0, mesh.instanceColor.array.length));
      mesh.instanceColor.needsUpdate = true;
    },
  };
}
