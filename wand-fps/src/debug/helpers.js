// Shared helpers for shots.js / playtest.js files (owner: harness/core).
import * as THREE from 'three';

/** Put the player at a named world camera (ctx.world.cameras[name]). */
export function useCamera(ctx, name) {
  const c = ctx.world.cameras[name];
  if (!c) throw new Error(`unknown world camera "${name}" (have: ${Object.keys(ctx.world.cameras).join(', ')})`);
  const feet = c.position.clone();
  feet.y -= ctx.player.eyeHeight;
  ctx.player.teleport(feet, c.yaw, c.pitch);
  return c;
}

/** Environment beauty shot: no HUD, no hands, AI frozen. */
export function beautyMode(ctx) {
  ctx.flags.hud = false;
  ctx.flags.viewmodel = false;
  ctx.flags.ai = false;
}

/** Point the player's view at a world position. */
export function lookAt(ctx, target) {
  const eye = ctx.player.eye;
  const d = new THREE.Vector3().subVectors(target, eye);
  const yaw = Math.atan2(-d.x, -d.z);
  const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  ctx.player.setLook(yaw, pitch);
}

export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
