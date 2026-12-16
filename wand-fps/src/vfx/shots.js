// OWNER: vfx. Critique shots for spell effects (item: vfx). Staged on the
// weapons owner's private moonlit range (src/weapons/range.js, x = -900, a dark
// lit spot), HUD hidden, AI frozen. Everything is driven by the engine clock
// and scripted input / spawns (deterministic).
import * as THREE from 'three';
import { lightRange, RANGE_SPOTS, RANGE_ORIGIN } from '../weapons/range.js';

const O = RANGE_ORIGIN;
const V = (x, y, z) => new THREE.Vector3(O.x + x, O.y + y, O.z + z);
const N = (x, y, z) => new THREE.Vector3(x, y, z).normalize();

function stage(ctx, { spot = 'lane', weapon = 'firefly', viewmodel = false, yaw = null, pitch = null } = {}) {
  ctx.flags.hud = false;
  ctx.flags.viewmodel = viewmodel;
  ctx.flags.ai = false;
  lightRange(ctx);
  const s = RANGE_SPOTS[spot];
  ctx.player.teleport(s.pos.clone(), yaw ?? s.yaw, pitch ?? s.pitch);
  if (ctx.weapons) { ctx.weapons.refill(); ctx.weapons.equip(weapon, { instant: true }); }
  return ctx.time.tick;
}

let t0 = 0;
const k = (tick) => tick - t0;

// ------------------------------------------------------------------ projectiles (lookdev flyers)
// Each flyer is a real projectile visual (ctx.vfx.createProjectileVisual) driven
// along a fixed path, so the frame shows every kind mid-flight with full trails.
const FLY_END = 116;
const FLY = [
  { kind: 'starlance_bolt', a: [6.0, 1.0, 1.4], b: [-3.5, 2.9, 9.0], dur: 0.3 },
  { kind: 'firefly_bolt', a: [4.5, 2.2, 2.0], b: [1.2, 2.45, 5.5], dur: 0.25 },
  { kind: 'firefly_bolt', a: [4.8, 2.0, 2.2], b: [1.9, 2.25, 6.3], dur: 0.3, end: 108 },
  { kind: 'hail_shard', a: [3.2, 0.95, 2.0], b: [0.2, 1.05, 4.6], dur: 0.2 },
  { kind: 'hail_shard', a: [3.1, 1.05, 2.1], b: [-0.1, 1.3, 4.9], dur: 0.2 },
  { kind: 'hail_shard', a: [3.3, 0.9, 2.1], b: [0.5, 0.82, 5.0], dur: 0.2 },
  { kind: 'shockwave_orb', a: [-0.2, 1.35, 1.0], b: [-1.4, 0.95, 3.4], dur: 0.45, arc: 0.6 },
  { kind: 'mage_bolt', a: [-5.0, 1.4, 10], b: [-2.4, 1.5, 4.4], dur: 0.4 },
  { kind: 'mage_orb', a: [-5.5, 3.6, 9], b: [-3.6, 3.0, 5.0], dur: 0.45, arc: 0.7 },
  { kind: 'wraith_bolt', a: [-4.5, 3.4, 13], b: [-0.6, 3.1, 6.5], dur: 0.5, wobble: 0.3 },
  { kind: 'sentinel_shard', a: [-6.0, 1.0, 10], b: [2.6, 1.25, 7.5], dur: 0.35, arc: 0.2 },
];
function driveFlyers(ctx, n, state) {
  for (const f of FLY) {
    const nEnd = f.end ?? FLY_END;
    const n0 = nEnd - Math.round(f.dur * 120);
    if (n < n0 || n > nEnd) continue;
    if (!f.vis) f.vis = ctx.vfx.createProjectileVisual(f.kind);
    const u = (n - n0) / (nEnd - n0);
    const a = V(...f.a), b = V(...f.b);
    const pos = a.clone().lerp(b, u);
    pos.y += (f.arc || 0) * 4 * u * (1 - u);
    if (f.wobble) { pos.x += Math.sin(u * 9) * f.wobble * (1 - u); pos.y += Math.cos(u * 7) * f.wobble * 0.4 * (1 - u); }
    const vel = b.clone().sub(a).multiplyScalar(1 / f.dur);
    vel.y += (f.arc || 0) * 4 * (1 - 2 * u) / f.dur;
    f.vis.update(pos, vel, 1 / 120, null);
  }
  state.n = n;
}

// ------------------------------------------------------------------ impacts
const IMPACTS = [
  { n: 24, kind: 'firefly_bolt', surface: 'stone', p: [1.9, 0, 3.3], nrm: [0, 1, 0] },
  { n: 36, kind: 'hail_shard', surface: 'wood', p: [-1.5, 0, 3.0], nrm: [0, 1, 0] },
  { n: 36, kind: 'hail_shard', surface: 'wood', p: [-1.8, 0, 3.3], nrm: [0, 1, 0] },
  { n: 37, kind: 'hail_shard', surface: 'wood', p: [-1.25, 0, 3.4], nrm: [0, 1, 0] },
  { n: 44, kind: 'mage_bolt', surface: 'metal', p: [0.9, 0, 5.2], nrm: [0, 1, 0] },
  { n: 50, kind: 'firefly_bolt', surface: 'glass', p: [-0.7, 0, 4.6], nrm: [0, 1, 0] },
  { n: 56, kind: 'sentinel_shard', surface: 'stone', p: [2.5, 0, 6.2], nrm: [0, 1, 0] },
  { n: 60, kind: 'starlance_bolt', surface: 'stone', p: [0.1, 0, 3.1], nrm: [0, 1, 0] },
  { n: 62, kind: 'wraith_bolt', surface: 'ethereal', p: [-2.0, 1.3, 4.6], nrm: [0.3, 0.1, -1] },
  { n: 63, kind: 'starlance_bolt', surface: 'flesh', p: [2.1, 1.35, 5.2], nrm: [-0.2, 0.1, -1] },
];

const SHOTS = [
  {
    name: 'vfx_projectiles',
    items: ['vfx'],
    desc: '모든 투사체 종류를 비행 중 정지 장면으로: 별창(청백 긴 궤적+이온 잔광), 반딧불(금빛), 우박(얼음 파편+서리 안개), 충격파 구슬(룬 구체), 마법사 볼트(병든 초록), 마법사 구슬(잿불), 망령 볼트(창백한 나선), 파수병 파편(용암 암석)',
    frames: 60,
    captureFrames: [50, 57],
    setup(ctx) { t0 = stage(ctx, { spot: 'lane', pitch: 0.06 }); for (const f of FLY) f.vis = null; },
    script(tick, s, ctx) { s.clear(); driveFlyers(ctx, k(tick), {}); },
  },
  {
    name: 'vfx_impacts',
    items: ['vfx'],
    desc: '표면별 착탄: 돌(파편+먼지), 나무(파편), 금속(불꽃), 유리(반짝임), 영체(혼령), 살(비전 폭발), 원소별 섬광·고리·불꽃과 탄흔 데칼. 착탄 직후→흩어짐→먼지 잔류',
    frames: 100,
    captureFrames: [32, 36, 46, 99],
    setup(ctx) { t0 = stage(ctx, { spot: 'lane', pitch: -0.3 }); },
    script(tick, s, ctx) {
      s.clear();
      const n = k(tick);
      for (const im of IMPACTS) {
        if (im.n !== n) continue;
        ctx.vfx.spawn('impact', { position: V(...im.p), normal: N(...im.nrm), surface: im.surface, kind: im.kind });
      }
    },
  },
  {
    name: 'vfx_shockwave_seq',
    items: ['vfx'],
    desc: '비전 충격파: 투척 구슬(룬 구체) → 폭발 섬광·폭발 돔·지면 충격 고리·방사 먼지 파도·파편·연기 기둥 → 잔류 먼지와 균열/그을음 데칼, 화면 왜곡 공급',
    frames: 130,
    captureFrames: [30, 40, 43, 48, 60, 129],
    setup(ctx) { t0 = stage(ctx, { spot: 'lane', viewmodel: true, pitch: -0.12 }); },
    script(tick, s) { s.clear(); if (k(tick) === 20) s.tap('shockwave'); },
  },
  {
    name: 'vfx_ward',
    items: ['vfx'],
    desc: '수호 결계: 중앙에서 펼쳐지는 육각 격자 반구(프레넬 테두리, 룬 띠, 바닥 룬 원), 적 탄(초록 볼트·망령·용암 파편) 피격 시 파문과 불꽃, 해제 시 육각 셀 붕괴',
    frames: 130,
    captureFrames: [12, 40, 50, 80, 112],
    setup(ctx) { t0 = stage(ctx, { spot: 'lane', viewmodel: true, pitch: -0.05 }); },
    script(tick, s, ctx) {
      s.clear();
      const n = k(tick);
      if (n === 6) s.tap('ward');
      const eye = ctx.player.eye;
      const shoot = (kind, from) => {
        const o = V(...from);
        const d = eye.clone().add(new THREE.Vector3(0, -0.25, 0)).sub(o).normalize();
        ctx.spells.cast({ kind, origin: o, direction: d, team: 'enemy' });
      };
      if (n === 40) shoot('mage_bolt', [1.6, 1.5, 14]);
      if (n === 50) shoot('sentinel_shard', [-2.0, 1.2, 15]);
      if (n === 58) shoot('wraith_bolt', [0.4, 2.2, 13]);
      if (n === 200) { const w = ctx.spells.wards[0]; if (w) { w.active = false; ctx.spells.removeWard(w); } }
    },
  },
  {
    name: 'vfx_blink_seq',
    items: ['vfx'],
    desc: '순보(점멸): 뒤로 6m 돌진 — 출발점의 잔상(빛 입자 실루엣)·바닥 인장·먼지, 돌진 중 카메라를 스치는 속도선, 도착 파문',
    frames: 70,
    captureFrames: [18, 22, 28, 40],
    setup(ctx) { t0 = stage(ctx, { spot: 'lane', viewmodel: true, pitch: -0.12 }); },
    script(tick, s) { s.clear(); const n = k(tick); s.hold('back', n >= 28 && n < 60); if (n === 30) s.tap('blink'); },
  },
  {
    name: 'vfx_decals',
    items: ['vfx'],
    desc: '투영 데칼: 그을음(반딧불), 룬 화상(별창), 서리(우박), 용암 흔적(파수병), 폭발 그을음+비전 화상, 균열(지면 강타), 유리 크레이터 — 갓 생긴 것은 달아오름, 오래된 것은 식어 그을음만 남음',
    frames: 90,
    captureFrames: [89],
    setup(ctx) { t0 = stage(ctx, { spot: 'close', pitch: -0.62 }); },
    script(tick, s, ctx) {
      s.clear();
      const n = k(tick);
      const up = N(0, 1, 0);
      const D = (x, z, kind, o = {}) => ctx.vfx.decal(V(x, 0, z), up, kind, 'stone', o);
      if (n === 4) {
        // older decals (short life so they have cooled to soot by the capture)
        D(-0.9, 11.6, 'blast', { size: 1.25, life: 5 });
        D(-0.9, 11.6, 'arcaneBurn', { size: 0.7, life: 5 });
        for (let i = 0; i < 6; i++) D(1.3 + Math.cos(i * 1.7) * 0.5, 10.6 + Math.sin(i * 2.3) * 0.4, 'scorch', { size: 0.12, life: 4 });
      }
      if (n === 120) {
        D(1.2, 12.8, 'cracks', { size: 1.0, life: 30, glow: [3.0, 1.1, 0.3] });
        D(-1.5, 10.0, 'frost', { size: 0.32 });
        D(0.4, 10.0, 'runeBurn', { size: 0.3 });
        D(-0.2, 9.6, 'molten', { size: 0.26 });
        D(2.0, 9.9, 'crater', { size: 0.16 });
        D(-2.3, 11.2, 'scorch', { size: 0.18 });
      }
      if (n === 150) {
        D(0.9, 10.5, 'scorch', { size: 0.14 });
        D(-2.0, 12.4, 'runeBurn', { size: 0.26 });
      }
    },
  },
];

export default SHOTS;
