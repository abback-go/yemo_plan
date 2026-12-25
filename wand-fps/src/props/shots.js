// OWNER: props. Critique shots for the props item (ARCHITECTURE §5).
//   props_library_closeup    aisle reading bay: desk, candles, chairs, stacks
//   props_courtyard_closeup  gate-side clutter, brazier, the fountain
//   props_lineup             every catalogue type on a private stage at
//                            x = +700 (5 dolly stops -> contact sheet)
// env_* shots (world) are tagged for props too.
import * as THREE from 'three';
import { beautyMode, lookAt, v3 } from '../debug/helpers.js';

function view(ctx, eye, target, { doors = {} } = {}) {
  beautyMode(ctx);
  for (const [id, v] of Object.entries(doors)) ctx.world.doors[id] && ctx.world.doors[id].setOpen(v, true);
  ctx.player.teleport(new THREE.Vector3(eye.x, eye.y - ctx.player.eyeHeight, eye.z), 0, 0);
  lookAt(ctx, target);
}

function anchorNear(ctx, type, x, z) {
  let best = null, bd = Infinity;
  for (const a of ctx.world.propAnchors) {
    if (a.type !== type) continue;
    const d = Math.hypot(a.position.x - x, a.position.z - z);
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}

// --------------------------------------------------------------- lineup
const STAGE = { x: 700, z: 0 };
const SEG_W = 40;
const SEGMENTS = [
  {
    name: 'stacks',
    items: [
      ['bookshelf_tall', { length: 3.0, height: 3.0 }, -3.6, -2.95, 0],
      ['scroll_rack', { length: 2.4 }, 0.4, -2.98, 0],
      ['bookshelf_low', { length: 2.6 }, 3.9, -3.2, 0],
      ['globe', {}, 3.6, 0.2, -0.5],
      ['book_pile', {}, -1.2, 0.4, 0.4],
      ['book_pile', {}, 1.4, 0.9, -0.8],
    ],
    cam: [0, 1.9, 2.5], look: [0, 1.35, -2.0],
  },
  {
    name: 'reading',
    items: [
      ['reading_desk', { length: 1.8 }, -3.4, -0.6, 0],
      ['chair', {}, -3.4, 0.25, Math.PI],
      ['candles', { style: 0 }, -3.9, -0.6, 0, 0.82],
      ['lectern', {}, -0.2, -1.4, 0.3],
      ['reading_desk', { length: 3.0, width: 1.1, long: true }, 3.2, -0.9, Math.PI / 2],
      ['chair', {}, 2.4, 0.1, Math.PI],
      ['chair', {}, 4.0, -2.0, 0],
      ['book_pile', {}, 4.1, -0.85, 0.4, 0.82],
      ['candles', { style: 1 }, 2.6, -0.9, 0, 0.82],
      ['bookshelf_tall', { length: 2.2, height: 3.4, double: true }, -0.4, -3.6, Math.PI / 2],
    ],
    cam: [0, 2.0, 2.7], look: [0, 0.9, -1.4],
  },
  {
    name: 'scribe',
    items: [
      ['reading_desk', { length: 1.6, slanted: true }, -2.6, -1.2, 0],
      ['chair', {}, -2.6, -0.35, Math.PI],
      ['lectern', { grand: true }, 1.6, -1.6, -0.25],
      ['rug', { width: 2.4, length: 3.4 }, 0.6, -0.4, Math.PI / 2],
      ['candles', { style: 2 }, 3.6, -2.8, 0],
    ],
    cam: [0, 1.8, 2.1], look: [0, 0.9, -1.4],
  },
  {
    name: 'fire',
    items: [
      ['candelabra', { height: 2.2 }, -4.4, -1.0, 0],
      ['chandelier', { chain: 1.0, tiers: 2 }, -0.9, -0.8, 0, 4.4],
      ['chandelier', { size: 'small', chain: 0.9 }, 2.6, -1.4, 0, 3.4, 0.45],
      ['chandelier', { size: 'small', tiers: 1, chain: 0.8, style: 'lantern' }, 4.6, -0.6, 0, 3.0, 0.4],
      ['sconce_torch', {}, -2.6, -3.7, 0, 2.3],
      ['sconce_torch', {}, 1.0, -3.7, 0, 2.3],
    ],
    cam: [0, 2.2, 2.9], look: [0, 2.1, -1.4],
  },
  {
    name: 'hearth',
    items: [
      ['lantern_post', {}, -4.2, -1.4, 0],
      ['brazier', {}, -1.2, -0.8, 0],
      ['bench', {}, 2.6, -1.0, 0],
      ['candles', { style: 0 }, 1.9, -1.0, 0, 0.46],
      ['candles', { style: 1 }, 2.6, -1.0, 0, 0.46],
      ['candles', { style: 2 }, 3.3, -1.0, 0, 0.46],
      ['sconce_torch', {}, 4.6, -3.7, 0, 2.3],
    ],
    cam: [0, 1.7, 2.3], look: [0, 1.0, -1.2],
  },
  {
    name: 'court',
    items: [
      ['fountain', { radius: 3.0 }, -3.4, -1.0, 0],
      ['crate', {}, 2.0, -1.8, 0.15],
      ['crate', { stack: false }, 3.15, -1.6, -0.2],
      ['crate', {}, 2.5, -0.55, 0.4],
      ['barrel', {}, 4.2, -2.4, 0],
      ['barrel', {}, 4.0, 0.2, 0],
      ['rubble', {}, 0.9, 1.4, 0.6],
    ],
    cam: [-0.6, 2.4, 4.1], look: [-0.6, 0.8, -1.0],
  },
  {
    name: 'yard',
    items: [
      ['cart', {}, -2.4, -0.6, -0.5],
      ['well', { radius: 1.2 }, 2.6, -1.0, 0.35],
      ['grass', { width: 3.2, depth: 2.0 }, 2.4, 1.6, 0],
      ['rubble', {}, 5.0, 0.6, 0.2],
    ],
    cam: [0.2, 2.0, 3.1], look: [0.2, 0.9, -0.8],
  },
  {
    name: 'garden',
    items: [
      ['tree_yew', { height: 7.5, radius: 2.8 }, -3.4, -1.0, 0.4],
      ['planter', { kind: 'shrub' }, 2.2, 0.4, 0],
      ['planter', { width: 3.2, depth: 1.8, herbs: true }, 3.2, -2.3, 0],
      ['grass', { width: 3.0, depth: 2.0 }, -0.6, 1.4, 0],
    ],
    cam: [-0.4, 2.4, 5.1], look: [-0.4, 2.6, -1.2],
  },
  {
    name: 'wall',
    items: [
      ['iron_gate', { width: 2.6, height: 3.2 }, 2.6, -3.55, 0],
      ['ivy', { width: 2.6, height: 4.2 }, -1.6, -3.7, 0],
      ['bench', {}, -1.4, -2.4, 0],
      ['cobweb', {}, -8.0, -3.3, Math.PI * 0.25, 3.0],
      ['planter', { kind: 'shrub' }, 5.6, -2.6, 0],
    ],
    cam: [0.6, 1.9, 1.7], look: [0.6, 1.6, -3.0],
  },
  {
    name: 'statues',
    items: [
      ['statue_scholar', { plinth: 1.0 }, -3.4, -1.8, 0.2],
      ['statue_scholar', { pose: 'lantern' }, -0.6, -1.6, -0.15, 0.0],
      ['statue_scholar', { pose: 'book' }, 2.0, -1.8, -0.3, 0.0],
      ['gargoyle', {}, 4.6, -3.7, 0, 3.2],
    ],
    cam: [0.5, 1.8, 2.3], look: [0.5, 1.5, -1.8],
  },
  {
    name: 'hall',
    items: [
      ['banner_lantern', { width: 1.2, length: 3.2 }, -3.6, -3.55, 0, 4.6],
      ['banner_thorn', { width: 1.2, length: 3.2 }, -1.8, -3.55, 0, 4.6],
      ['banner_deep', { width: 1.2, length: 3.2 }, 0.0, -3.55, 0, 4.6],
      ['orrery', { radius: 2.0 }, 3.2, -0.6, 0],
      ['rug', { width: 2.6, length: 3.6 }, -1.8, 0.6, Math.PI / 2],
    ],
    cam: [0, 2.2, 2.9], look: [0, 1.9, -1.4],
  },
];

let LINE = null;
function buildLineup(ctx) {
  if (LINE) return LINE;
  const root = new THREE.Group();
  root.name = 'props:lineup';
  const M = ctx.materials;
  // stage: flagstone floor, a long ashlar backdrop with a buttress return for the cobweb corner
  const floor = new THREE.Mesh(new THREE.BoxGeometry(SEG_W * SEGMENTS.length + 40, 0.4, 24), M.get('stone_floor_flag'));
  floor.position.set(STAGE.x + (SEGMENTS.length - 1) * SEG_W / 2, -0.2, 2);
  floor.receiveShadow = true;
  root.add(floor);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(SEG_W * SEGMENTS.length + 40, 7, 0.6), M.get('stone_ashlar'));
  wall.position.set(STAGE.x + (SEGMENTS.length - 1) * SEG_W / 2, 3.5, STAGE.z - 4.0);
  wall.castShadow = true; wall.receiveShadow = true;
  root.add(wall);
  for (let i = 0; i < SEGMENTS.length; i++) {
    const ret = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 3), M.get('stone_ashlar'));
    ret.position.set(STAGE.x + i * SEG_W - 8.6, 3.5, STAGE.z - 2.4);
    ret.castShadow = true; ret.receiveShadow = true;
    root.add(ret);
  }
  // gargoyle corbel ledge
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 0.7), M.get('stone_trim'));
  ledge.position.set(STAGE.x + 9 * SEG_W + 4.6, 3.05, STAGE.z - 3.4);
  root.add(ledge);
  SEGMENTS.forEach((seg, si) => {
    const cx = STAGE.x + si * SEG_W;
    seg.items.forEach(([type, params, x, z, ry, y = 0, scale = 1], i) => {
      const g = ctx.props.create(type, params, { seed: 'lineup:' + si + ':' + i, scale });
      g.position.set(cx + x, y, STAGE.z + z);
      g.rotation.y = ry;
      g.scale.setScalar(scale);
      root.add(g);
    });
  });
  ctx.render.scene.add(root);
  // the player stands on the stage floor
  if (ctx.physics && ctx.physics.addBox) {
    const fx0 = floor.position.x - (SEG_W * SEGMENTS.length + 40) / 2, fx1 = floor.position.x + (SEG_W * SEGMENTS.length + 40) / 2;
    ctx.physics.addBox(v3(fx0, -0.4, -10), v3(fx1, 0, 14), 'stone');
  }
  LINE = { root, lights: null, t0: 0 };
  return LINE;
}

function stageSegment(ctx, si) {
  const seg = SEGMENTS[si];
  const cx = STAGE.x + si * SEG_W;
  const L = ctx.lighting;
  if (!LINE.lights) {
    LINE.lights = [];
    for (let i = 0; i < 6; i++) LINE.lights.push(L.flash(v3(cx, 3, 4), 0xffb070, 1, 10, 1e9));
  }
  // warm key lights in front, two cool rims behind
  const rig = [
    [-5.5, 3.2, 4.5, 0xffa860, 16, 16], [0.5, 3.6, 5.5, 0xffb070, 18, 16], [6.0, 3.2, 4.2, 0xffa860, 16, 16],
    [-3.0, 5.5, -1.5, 0xffc890, 8, 12], [3.5, 5.5, -1.5, 0xffc890, 8, 12], [0, 2.0, 9.0, 0x9fb4ff, 5, 14],
  ];
  rig.forEach(([x, y, z, col, I, d], i) => {
    const l = LINE.lights[i];
    l.position.set(cx + x, y, STAGE.z + z); l.color.set(col); l.intensity = I; l.distance = d;
    l.userData.peak = I;
  });
  const moon = L.moon;
  if (moon && ctx.sky && ctx.sky.moonDirection) {
    const c = v3(cx, 0, STAGE.z);
    moon.target.position.copy(c);
    moon.position.copy(c).addScaledVector(ctx.sky.moonDirection, 60);
    moon.target.updateMatrixWorld(true);
    moon.updateMatrixWorld(true);
    if (moon.shadow) {
      Object.assign(moon.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 20, far: 110 });
      moon.shadow.camera.updateProjectionMatrix();
      moon.shadow.needsUpdate = true;
    }
  }
  view(ctx, v3(cx + seg.cam[0], seg.cam[1], STAGE.z + seg.cam[2]), v3(cx + seg.look[0], seg.look[1], STAGE.z + seg.look[2]));
}

const PER = 6;   // frames per dolly stop

export default [
  {
    name: 'props_library_closeup',
    items: ['props'],
    desc: '대도서관 중앙 열람대: 촛불이 켜진 긴 열람 책상(펼친 책·잉크병·깃펜·모래시계), 의자, 융단, 뒤로 측랑 서가의 수백 권 책과 샹들리에',
    frames: 24,
    renderFrames: 1,
    setup(ctx) {
      const d = anchorNear(ctx, 'reading_desk', -3.8, -65);
      const p = d.position;
      view(ctx, v3(p.x + 1.75, p.y + 1.2, p.z + 2.0), v3(p.x - 1.2, p.y + 0.6, p.z - 1.0), { doors: { library_main: 1 } });
    },
  },
  {
    name: 'props_courtyard_closeup',
    items: ['props'],
    desc: '안뜰 성문 벽 쪽: 나무 상자·통 더미, 등주와 타오르는 화로, 멀리 수레와 상자 더미',
    frames: 24,
    renderFrames: 1,
    setup(ctx) {
      view(ctx, v3(10.6, 2.25, 16.4), v3(8.2, 0.7, 26.5));
    },
  },
  {
    name: 'props_lineup',
    items: ['props'],
    desc: '소품 카탈로그 전체(x=+700 전용 무대, 11구간): 서가·두루마리 / 열람 가구 / 필사대·대형 독서대 / 불 기구 / 등주·화로 / 분수·상자·통 / 수레·우물 / 주목·화단 / 철문·담쟁이·거미줄 / 석상·가고일 / 깃발·천구의·러그',
    frames: SEGMENTS.length * PER,
    captureFrames: SEGMENTS.map((_, i) => i * PER + PER - 1),
    renderFrames: 1,
    setup(ctx) {
      beautyMode(ctx);
      buildLineup(ctx);
      LINE.t0 = ctx.time.tick;
      stageSegment(ctx, 0);
    },
    script(tick, s, ctx) {
      if (!LINE) return;
      const rel = tick - LINE.t0 - 1;
      const si = Math.floor(rel / (PER * 2));
      if (rel % (PER * 2) === 0 && si > 0 && si < SEGMENTS.length) stageSegment(ctx, si);
    },
  },
];
