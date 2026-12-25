// OWNER: post. Critique shots for the render pipeline (item: post). Staged in
// the real level at night (the env_* shots, tagged 'post' by world, cover the
// beauty side). Everything runs on the engine clock; screen effects that other
// systems drive in play are pinned with ctx.render.fxOverride.
import * as THREE from 'three';
import { useCamera } from '../debug/helpers.js';

function stage(ctx, cam, weapon, { pitch = null, yaw = null } = {}) {
  ctx.flags.hud = false;
  ctx.flags.viewmodel = true;
  ctx.flags.ai = false;
  const c = useCamera(ctx, cam);
  if (pitch !== null || yaw !== null) ctx.player.setLook(yaw ?? c.yaw, pitch ?? c.pitch);
  if (ctx.weapons) { ctx.weapons.refill(); ctx.weapons.equip(weapon, { instant: true }); }
  return ctx.time.tick;
}

/** Emissive probes for the bloom: one shared geometry, one material per radiance level. */
function glowProbes(ctx, cam, list) {
  const c = ctx.world.cameras[cam];
  const fwd = new THREE.Vector3(-Math.sin(c.yaw), 0, -Math.cos(c.yaw));
  const right = new THREE.Vector3(Math.cos(c.yaw), 0, -Math.sin(c.yaw));
  const geo = new THREE.IcosahedronGeometry(1, 4);
  const group = new THREE.Group();
  group.name = 'post:glowProbes';
  for (const p of list) {
    const m = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.4, metalness: 0, emissive: new THREE.Color().setRGB(...p.color), emissiveIntensity: p.intensity });
    m.name = 'post:probe';
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.copy(c.position).addScaledVector(fwd, p.d).addScaledVector(right, p.x);
    mesh.position.y = p.y;
    mesh.scale.setScalar(p.r);
    mesh.castShadow = false;
    group.add(mesh);
  }
  ctx.render.scene.add(group);
  return group;
}

let t0 = 0;
const k = (tick) => tick - t0;

export default [
  {
    name: 'post_combat_glow',
    items: ['post'],
    desc: '달빛 안뜰 교전: 반딧불 연사(금빛 탄·총구 섬광), 비전 폭발(굴절 파문), 발광 구체 5단(방사휘도 2~40)으로 블룸 임계·에너지 보존·톤 커브 어깨 확인. 석재·창은 번지지 않아야 함',
    frames: 60,
    setup(ctx) {
      t0 = stage(ctx, 'hud_combat', 'firefly', { pitch: 0.02 });
      glowProbes(ctx, 'hud_combat', [
        { d: 7.5, x: -2.6, y: 1.1, r: 0.16, color: [1.0, 0.55, 0.18], intensity: 2 },
        { d: 9.0, x: -1.2, y: 1.5, r: 0.16, color: [1.0, 0.75, 0.35], intensity: 6 },
        { d: 10.5, x: 0.4, y: 1.9, r: 0.18, color: [0.45, 0.7, 1.0], intensity: 12 },
        { d: 12.0, x: 2.2, y: 1.4, r: 0.2, color: [0.55, 1.0, 0.45], intensity: 22 },
        { d: 13.5, x: 3.9, y: 1.0, r: 0.22, color: [1.0, 0.35, 0.9], intensity: 40 },
      ]);
    },
    script(tick, s, ctx) {
      s.clear();
      const n = k(tick);
      s.hold('fire', n >= 64 && n < 112);
      if (n === 100 && ctx.vfx) {
        const c = ctx.world.cameras.hud_combat;
        const p = c.position.clone().add(new THREE.Vector3(-Math.sin(c.yaw) * 11 + 3.0, -0.6, -Math.cos(c.yaw) * 11));
        ctx.vfx.spawn('explosion', { position: p, radius: 3.5, kind: 'shockwave_orb' });
      }
    },
  },
  {
    name: 'post_ads',
    items: ['post'],
    desc: '별창 조준(fx.ads = 1): 주변부 블러·조준 비네트, 수정 조준경 렌즈와 손에도 블룸·그레이딩 적용, 신랑 샹들리에 역광',
    frames: 56,
    setup(ctx) {
      t0 = stage(ctx, 'library_nave', 'starlance', { pitch: 0.1 });
      ctx.world.doors.library_main && ctx.world.doors.library_main.setOpen(1, true);
    },
    script(tick, s) { s.clear(); s.hold('ads', k(tick) >= 8); },
  },
  {
    name: 'post_screen_fx_seq',
    items: ['post'],
    desc: '화면 효과 4단: ① 피격+저체력(붉은 가장자리 맥동·채도 저하·비네트) ② 수호 결계(차가운 틴트·림) ③ 순보(방사 줄무늬·색수차) ④ 적중 섬광+비전 폭발 굴절 파문',
    frames: 48,
    captureFrames: [11, 23, 35, 47],
    setup(ctx) {
      t0 = stage(ctx, 'courtyard_gate', 'firefly', { pitch: 0.05 });
      ctx.render.fxOverride = { damage: 0.85, lowHealth: 0.8 };
    },
    script(tick, s, ctx) {
      s.clear();
      const n = k(tick);
      const R = ctx.render;
      if (n <= 24) R.fxOverride = { damage: 0.85, lowHealth: 0.8 };
      else if (n <= 48) R.fxOverride = { ward: 0.6 };
      else if (n <= 72) R.fxOverride = { blink: 0.9, shake: 0.4 };
      else R.fxOverride = { hitFlash: n >= 92 ? 0.35 : 0 };
      if (n === 88 && ctx.vfx) {
        const c = ctx.world.cameras.courtyard_gate;
        const p = c.position.clone().add(new THREE.Vector3(-Math.sin(c.yaw) * 9, -0.4, -Math.cos(c.yaw) * 9));
        ctx.vfx.spawn('explosion', { position: p, radius: 3.2, kind: 'shockwave_orb' });
      }
    },
  },
];
