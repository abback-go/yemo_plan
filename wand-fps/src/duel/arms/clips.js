// OWNER: duel/arms. Lookdev clips: close-ups of the hilt, the blade, the hands and the unfolding sight.
// tools/strip.mjs --clips 'arms_*' --vm --no-fast --texq 1 --size 1280x720 --every N
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** Attitudes from directions (see motion): sword from tip + knuckle side, hand from fingers + back. */
export function swordQ(tip, knuckles) {
  const z = V(...tip).normalize().negate(), x = V(...knuckles).negate();
  x.addScaledVector(z, -x.dot(z)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V(0, 0, 0).crossVectors(z, x), z));
}
export function handQ(fingers, back) {
  const z = V(...fingers).normalize().negate(), y = V(...back);
  y.addScaledVector(z, -y.dot(z)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 0).crossVectors(y, z), y, z));
}
/** A list of views, `hold` frames each: { eye, target, space, fov, up, R, L, scope, lit, color } */
export function views(list, hold = 2) {
  return (ctx) => {
    const A = ctx.duel.arms, t0 = ctx.time.tick;
    A.lookdev = (pose) => {
      const v = list[Math.min(list.length - 1, Math.max(0, Math.floor((ctx.time.tick - t0 - 1) / (2 * hold))))];
      const P = { ...pose, R: { ...pose.R }, L: { ...pose.L }, sword: { free: 0 }, scope01: v.scope ?? 0, vmFov: v.vmFov || 56 };
      P.R.p = V(...(v.Rp || [0.12, -0.12, -0.42])); P.R.q = swordQ(v.tip || [-0.2, 0.55, -0.8], v.knuckles || [-0.9, -0.35, 0]);
      P.R.fingers = A.POSES[v.fingers || 'grip']; P.R.flip = v.flip || 0;
      P.R.elbow = V(...(v.elbowR || [0.33, -0.5, 0.08])); P.L.elbow = V(...(v.elbowL || [-0.34, -0.52, 0.1]));
      P.L.p = V(...(v.Lp || [-0.2, -0.2, -0.42])); P.L.q = handQ(v.Lf || [0.3, 0.5, -0.8], v.Lb || [-0.8, 0.5, 0.1]);
      P.L.fingers = A.POSES[v.left || 'relaxed'];
      P.runes = { lit: v.lit ?? 0, color: new THREE.Color(...(v.color || [0.75, 0.88, 1])), power: v.power ?? 1 };
      A.debugView = v.eye ? { eye: v.eye, target: v.target || [0, 0, 0], space: v.space, fov: v.fov, up: v.up } : null;
      return P;
    };
  };
}
const len = (list, hold = 2) => (list.length * hold * 1000) / 60 - 9;
const clip = (name, desc, list, hold = 2) => ({ name, desc, pressTick: 1, pre: 0, ms: len(list, hold), setup: views(list, hold) });

const HILT = [
  { space: 'sword', eye: [-0.22, 0.2, 0.12], target: [0, 0, -0.06], fov: 34 },
  { space: 'sword', eye: [0.05, 0.3, -0.26], target: [0, 0, -0.07], fov: 34, up: [0, 0, -1] },
  { space: 'sword', eye: [0.2, -0.12, -0.3], target: [0, -0.01, -0.07], fov: 34 },
  { space: 'sword', eye: [-0.3, 0.02, -0.12], target: [0, 0, -0.05], fov: 34 },
  { space: 'sword', eye: [-0.1, -0.22, -0.28], target: [0, -0.02, -0.07], fov: 34 },
  { space: 'sword', eye: [0, 0.12, -0.42], target: [0, -0.01, -0.08], fov: 28 },
];
const UNFOLD = Array.from({ length: 13 }, (_, i) => ({ space: 'sword', eye: [-0.2, 0.2, 0.22], target: [0, 0.035, -0.09], fov: 38, scope: i / 12, lit: 0.1, color: [0.45, 0.72, 1] }));

export default [
  clip('arms_hilt', '칼자루와 고리 가드 여섯 방향', HILT),
  clip('arms_unfold', '고리 조준경이 펼쳐지는 과정(비스듬히)', UNFOLD, 1),
];
