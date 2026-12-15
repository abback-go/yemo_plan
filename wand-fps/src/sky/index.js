// OWNER: sky (sky dome, moon, stars, clouds, fog/atmosphere). STUB.
import * as THREE from 'three';

export default function createSky(ctx) {
  const { scene } = ctx.render;
  scene.background = new THREE.Color(0x0b1220);
  scene.fog = new THREE.FogExp2(0x0b1220, 0.012);
  const moonDirection = new THREE.Vector3(-0.35, 0.62, -0.7).normalize();
  return { moonDirection, moonColor: new THREE.Color(0xb8c8ff) };
}
