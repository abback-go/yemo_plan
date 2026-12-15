// OWNER: vfx (particles, trails, impacts, decals, distortion). STUB.
export default function createVfx(ctx) {
  const noopVisual = { update() {}, impact() {}, dispose() {} };
  return { spawn() {}, decal() {}, createProjectileVisual() { return noopVisual; } };
}
