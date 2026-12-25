// OWNER: duel/arms. Lookdev clips: close-ups of the hilt, the blade, the hands and the unfolding sight.
// tools/strip.mjs --clips 'arms_*' --vm --no-fast --texq 1 --size 1280x720 --every N
import * as THREE from 'three';
import { TINT } from '../moves.js';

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
/** A list of views, `hold` frames each: { eye, target, space, fov, up, scope, lit, color, aim, at: [x, z, yaw, pitch] } */
export function views(list, hold = 2) {
  return (ctx) => {
    const A = ctx.duel.arms, t0 = ctx.time.tick;
    let stood = null;
    A.lookdev = (pose) => {
      const v = list[Math.min(list.length - 1, Math.max(0, Math.floor((ctx.time.tick - t0 - 1) / (2 * hold))))];
      const P = { ...pose, R: { ...pose.R }, L: { ...pose.L }, sword: { free: 0 }, scope01: v.scope ?? 0, vmFov: v.vmFov || 56 };
      P.R.p = V(...(v.Rp || [0.12, -0.12, -0.42])); P.R.q = swordQ(v.tip || [-0.2, 0.55, -0.8], v.knuckles || [-0.9, -0.35, 0]);
      P.R.fingers = A.POSES[v.fingers || 'grip']; P.R.flip = v.flip || 0;
      P.R.elbow = V(...(v.elbowR || [0.33, -0.5, 0.08])); P.L.elbow = V(...(v.elbowL || [-0.34, -0.52, 0.1]));
      P.L.p = V(...(v.Lp || [-0.2, -0.2, -0.42])); P.L.q = handQ(v.Lf || [0.3, 0.5, -0.8], v.Lb || [-0.8, 0.5, 0.1]);
      P.L.fingers = A.POSES[v.left || 'relaxed'];
      P.runes = { lit: v.lit ?? 0, color: new THREE.Color(...(v.color || [0.75, 0.88, 1])), power: v.power ?? 1 };
      if (v.aim) { P.R.p.copy(A.AIM.p); P.R.q.copy(A.AIM.q); P.vmFov = v.vmFov || 52; }
      A.debugView = v.eye ? { eye: v.eye, target: v.target || [0, 0, 0], space: v.space, fov: v.fov, up: v.up } : null;
      if (v.at && v.at !== stood) { stood = v.at; ctx.player.teleport(V(v.at[0], ctx.duel.arena.floorY, v.at[1]), v.at[2], v.at[3] || 0); }
      return P;
    };
  };
}
const len = (list, hold = 2) => (list.length * hold * 1000) / 60 - 9;
const clip = (name, desc, list, hold = 2) => ({ name, desc, pressTick: 1, pre: 0, ms: len(list, hold), setup: views(list, hold) });

const AWAY = [-0.7, -0.9, 0.1];                // the left hand out of the picture
const HILT = [
  { space: 'sword', eye: [-0.22, 0.2, 0.12], target: [0, 0, -0.06], fov: 34 },
  { space: 'sword', eye: [0.05, 0.3, -0.26], target: [0, 0, -0.07], fov: 34, up: [0, 0, -1] },
  { space: 'sword', eye: [0.2, -0.12, -0.3], target: [0, -0.01, -0.07], fov: 34 },
  { space: 'sword', eye: [-0.3, 0.02, -0.12], target: [0, 0, -0.05], fov: 34 },
  { space: 'sword', eye: [-0.1, -0.22, -0.28], target: [0, -0.02, -0.07], fov: 34 },
  { space: 'sword', eye: [0, 0.12, -0.42], target: [0, -0.01, -0.08], fov: 28 },
].map((v) => ({ ...v, Lp: AWAY }));
const UNFOLD = Array.from({ length: 13 }, (_, i) => ({ Lp: AWAY, space: 'sword', eye: [-0.2, 0.2, 0.22], target: [0, 0.035, -0.09], fov: 38, scope: i / 12, lit: 0.1, color: [0.45, 0.72, 1] }));

// the left hand fills the picture: every pose from the back and from the thumb side
const LEFT = ['relaxed', 'open', 'cast', 'point', 'guide', 'claw', 'compress', 'balance', 'clench', 'steady'].flatMap((left) => [
  { left, space: 'handL', eye: [0.12, 0.3, 0.02], target: [0, -0.005, -0.075], fov: 28 },
  { left, space: 'handL', eye: [0.3, -0.06, -0.16], target: [0.005, -0.01, -0.075], fov: 28 },
]);
// the blade across the picture, rolled a little further every frame: the highlight runs along the flats
const ROLL = Array.from({ length: 12 }, (_, i) => { const a = -0.7 + (i / 11) * 1.4; return { Rp: [0.42, -0.12, -0.62], tip: [-0.94, 0.3, -0.12], knuckles: [-0.3 * Math.cos(a), -0.94 * Math.cos(a), Math.sin(a)], lit: i / 11, color: [0.45, 0.72, 1], vmFov: 60 }; });
const AIM = [0.08, 0.3, 0.55, 0.8, 1].map((lit) => ({ aim: true, scope: 1, lit, color: [0.45, 0.72, 1], Lp: [-0.3, -0.27, -0.36] }));
// the same three stances in the darkest bay, under a chandelier and at the doors looking up the nave
const STANCE = [{}, { Rp: [0.06, -0.12, -0.44], tip: [-0.75, 0.55, -0.35], knuckles: [-0.5, -0.8, 0], Lp: [-0.13, -0.13, -0.4], Lf: [0.35, 0.8, -0.45], Lb: [-0.35, 0.2, 0.9], left: 'cast', lit: 0.4 }, { aim: true, scope: 1, lit: 0.6, Lp: [-0.3, -0.27, -0.36] }];
const PLACES = [[-6.9, -57, 1.45, 0.05], [0, -64, 0, 0.12], [0, -46, 0, 0]].flatMap((at) => STANCE.map((v) => ({ ...v, at, color: [0.45, 0.72, 1] })));
// one stance, every rune alight, one spell after the other: the colours must tell them apart without anything else in the picture
const SPELLS = ['steel', 'lance', 'parry', 'dash', 'tetherR'].map((k) => ({ lit: 1, color: TINT[k], Rp: [0.2, -0.16, -0.42], tip: [-0.75, 0.42, -0.5], knuckles: [-0.5, -0.85, 0.1] }));

export default [
  clip('arms_hilt', '칼자루와 고리 가드 여섯 방향', HILT),
  clip('arms_unfold', '고리 조준경이 펼쳐지는 과정(비스듬히)', UNFOLD, 1),
  clip('arms_left', '왼손 자세 열 가지, 등 쪽과 엄지 쪽', LEFT),
  clip('arms_blade', '검을 조금씩 굴리며 룬이 차례로 켜진다', ROLL),
  clip('arms_aim', '조준 시야: 룬이 차오르는 동안', AIM),
  clip('arms_spells', '같은 자세에서 주문 다섯의 룬 색: 검무, 별창, 쳐내기, 순보, 속박의 칼끝', SPELLS),
  { name: 'arms_aim_dash', desc: '조준 중 순보: 십자선은 같은 프레임에, 고리는 50 ms 안에 접힌다', foe: false, pressTick: 111, ms: 200, script(t, s) { s.hold('d_aim', t >= 61 && t < 111); if (t === 111) s.tap('d_dash'); } },
  { name: 'arms_charge_dash', desc: '충전 중 순보: 켜진 룬까지 함께 접힌다', foe: false, pressTick: 171, ms: 200, script(t, s) { s.hold('d_aim', t >= 61 && t < 171); s.hold('d_attack', t >= 95 && t < 171); if (t === 171) s.tap('d_dash'); } },
  clip('arms_places', '어두운 서가 칸, 샹들리에 아래, 문 앞에서 세 자세', PLACES),
];
