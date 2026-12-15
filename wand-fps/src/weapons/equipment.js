// OWNER: weapons. Built-in look for the ward (수호 결계): a frontal
// hemispherical shell with a rune lattice, fresnel rim, base ring, grow-in /
// fade-out and expanding ripples where hostile spells strike. Used until vfx
// declares features.ward === true. One ShaderMaterial created at boot.
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vLocal;
void main() {
  vLocal = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */`
uniform float uTime;
uniform float uGrow;      // 0..1 reveal from the centre
uniform float uAlpha;     // global fade
uniform float uRadius;
uniform vec3 uColA;       // lattice (warm gold)
uniform vec3 uColB;       // rim (pale arcane blue)
uniform vec4 uHit0;       // xyz world, w = age (s)
uniform vec4 uHit1;
uniform vec4 uHit2;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vLocal;

// distance to the nearest edge of a regular hex grid (cells of unit width)
float hexEdge(vec2 uv) {
  const vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(uv, r) - h;
  vec2 b = mod(uv - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  gv = abs(gv);
  float d = max(dot(gv, normalize(r)), gv.x);
  return 0.5 - d;
}
float ripple(vec4 h) {
  if (h.w < 0.0 || h.w > 0.9) return 0.0;
  float d = distance(vWorld, h.xyz);
  float r = h.w * 3.2;
  float ring = exp(-pow((d - r) * 9.0, 2.0)) * (1.0 - h.w / 0.9);
  float core = exp(-d * d * 30.0) * exp(-h.w * 9.0) * 2.5;
  return ring + core;
}
void main() {
  vec3 n = normalize(vNormalW);
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - abs(dot(n, v)), 4.0);
  vec3 dir = normalize(vLocal);
  // spherical coords on the shell (z = forward axis)
  float lat = acos(clamp(dir.z, -1.0, 1.0));
  // lattice in a planar projection (no pole pinching), fades toward the centre of view
  vec2 uv = dir.xy / (1.0 + dir.z) * 3.4;
  uv.y += uTime * 0.06;
  float hx = hexEdge(uv * 1.6);
  float lattice = smoothstep(0.03, 0.0, hx) * 0.16;
  lattice *= 0.15 + 0.85 * smoothstep(0.2, 0.95, 1.0 - dir.z);
  // slow flowing bands
  float bands = 0.5 + 0.5 * sin(lat * 14.0 - uTime * 2.0);
  bands = pow(bands, 12.0) * 0.06;
  // base ring where the shell meets its rim (dir.z == 0)
  float rim = exp(-pow(dir.z * 16.0, 2.0)) * 0.9;
  // grow-in front: reveal from the centre (dir.z = 1) outward
  float front = 1.0 - (1.0 - dir.z);
  float reveal = smoothstep(1.0 - uGrow * 1.05 - 0.04, 1.0 - uGrow * 1.05, front);
  float edge = exp(-pow((front - (1.0 - uGrow * 1.05)) * 24.0, 2.0)) * step(uGrow, 0.995) * 2.0;
  float hit = ripple(uHit0) + ripple(uHit1) + ripple(uHit2);
  vec3 col = uColA * (lattice + bands) * (0.35 + 0.9 * fres) + uColB * (fres * 0.8 + rim + edge) + mix(uColA, vec3(1.0), 0.4) * hit * 2.2;
  float a = reveal * uAlpha;
  gl_FragColor = vec4(col * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createEquipmentVisuals(ctx) {
  let enabled = true;
  const mat = new THREE.ShaderMaterial({
    name: 'weapons:ward',
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: {
      uTime: { value: 0 }, uGrow: { value: 0 }, uAlpha: { value: 0 }, uRadius: { value: 1.25 },
      uColA: { value: new THREE.Color(1.15, 0.78, 0.36) }, uColB: { value: new THREE.Color(0.55, 0.85, 1.6) },
      uHit0: { value: new THREE.Vector4(0, 0, 0, -1) }, uHit1: { value: new THREE.Vector4(0, 0, 0, -1) }, uHit2: { value: new THREE.Vector4(0, 0, 0, -1) },
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  // half sphere around +Z (phi 0..PI) -> rotated so +Z = ward axis
  const geo = new THREE.SphereGeometry(1, 56, 28, 0, Math.PI, 0, Math.PI);
  const dome = new THREE.Mesh(geo, mat);
  dome.name = 'weapons:ward';
  dome.frustumCulled = false;
  dome.renderOrder = 8;
  dome.visible = false;
  let ward = null, born = 0, ending = -1, lastHits = 0;
  const hits = [];
  const _q = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, 1);

  return {
    start() {
      const feat = ctx.vfx && ctx.vfx.features;
      enabled = !(feat && feat.ward === true);
      // keep the mesh in the scene from boot (program compiled in prewarm); hidden until used
      ctx.render.scene.add(dome);
      dome.position.set(0, -4000, 0);
    },
    wardStart(w) {
      ward = w; born = ctx.time.t; ending = -1; lastHits = w.hits; hits.length = 0;
      if (!enabled) return;
      dome.visible = true;
      dome.position.copy(w.center);
      dome.scale.setScalar(w.radius);
      _q.setFromUnitVectors(_z, w.axis);
      dome.quaternion.copy(_q);
      mat.uniforms.uRadius.value = w.radius;
    },
    wardEnd() { ending = ctx.time.t; },
    tick() {
      if (ward && ward.hits !== lastHits) {
        lastHits = ward.hits;
        hits.unshift({ p: ward.lastHit.clone(), t: ward.lastHitT });
        if (hits.length > 3) hits.length = 3;
      }
    },
    frame() {
      if (!enabled || !ward) { dome.visible = false; return; }
      const t = ctx.time.t;
      const age = t - born;
      const U = mat.uniforms;
      U.uTime.value = t;
      U.uGrow.value = Math.min(1, age / 0.28);
      let a = Math.min(1, age / 0.12);
      if (ending >= 0) {
        const k = (t - ending) / 0.35;
        a *= Math.max(0, 1 - k);
        if (k >= 1) { dome.visible = false; ward = null; return; }
      }
      U.uAlpha.value = a * (0.9 + 0.1 * Math.sin(t * 23.0));
      const hv = [U.uHit0.value, U.uHit1.value, U.uHit2.value];
      for (let i = 0; i < 3; i++) {
        const h = hits[i];
        if (h) hv[i].set(h.p.x, h.p.y, h.p.z, t - h.t); else hv[i].set(0, 0, 0, -1);
      }
      dome.visible = true;
    },
  };
}
