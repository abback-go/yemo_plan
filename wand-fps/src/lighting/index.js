// OWNER: lighting. STUB — moon key light, fill, and a FIXED pool of dynamic
// point lights (light count must never change at runtime: it recompiles shaders).
import * as THREE from 'three';

export default function createLighting(ctx) {
  const { scene } = ctx.render;
  const moon = new THREE.DirectionalLight(0xb8c8ff, 1.2);
  moon.position.copy(ctx.sky.moonDirection).multiplyScalar(60);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 160 });
  scene.add(moon, moon.target);
  const hemi = new THREE.HemisphereLight(0x3a4a70, 0x1a1410, 0.5);
  scene.add(hemi);

  const POOL = 8;
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 8, 2);
    l.userData.ttl = 0; l.userData.life = 1; l.userData.peak = 0;
    scene.add(l); pool.push(l);
  }
  let cursor = 0;
  return {
    moon, hemi, pool,
    /** Transient light (spell flash, impact). Reuses the pool; never adds lights. */
    flash(position, color = 0xffffff, intensity = 4, distance = 8, duration = 0.15) {
      const l = pool[cursor]; cursor = (cursor + 1) % POOL;
      l.position.copy(position); l.color.set(color); l.distance = distance;
      l.userData.ttl = duration; l.userData.life = duration; l.userData.peak = intensity;
      l.intensity = intensity;
      return l;
    },
    /** Approximate lighting at a point, for the viewmodel/scene-matching. */
    sampleAt(/* position */) {
      return { ambient: new THREE.Color(0x3a4a70), ambientIntensity: 0.5, key: moon.color, keyIntensity: moon.intensity, keyDirection: ctx.sky.moonDirection };
    },
    update(dt) {
      for (const l of pool) {
        if (l.userData.ttl > 0) {
          l.userData.ttl -= dt;
          l.intensity = Math.max(0, l.userData.peak * (l.userData.ttl / l.userData.life));
        }
      }
    },
  };
}
