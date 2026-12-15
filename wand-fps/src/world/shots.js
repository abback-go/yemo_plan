// OWNER: world. Environment hero shots of the castle (eye 1.65 m unless on
// the gallery). Tagged for every look-dev owner so lighting / sky / post /
// props / materials reviews all see the real level.
//
// Staging: while the lighting system does not consume ctx.world.lightAnchors
// itself (it sets `ctx.lighting.usesWorldAnchors = true` when it does), the
// shot borrows the existing pooled point lights (never adds lights) and puts
// them on the anchors nearest to the view, and re-centres the moon's shadow
// frustum on the framed area (the stub's frustum only covers ±40 m).
import * as THREE from 'three';
import { beautyMode, useCamera } from '../debug/helpers.js';

const ITEMS = ['architecture', 'materials', 'lighting', 'sky', 'post', 'props'];
const LOOK = {
  torch: [0xff9a4a, 7.5, 14], sconce: [0xff9a4a, 6.5, 12], brazier: [0xff9548, 9, 15], lantern: [0xffa860, 5, 11],
  chandelier: [0xffb070, 70, 30], candles: [0xffb066, 1.4, 5],
};
// selection bias (m): big fixtures win over small ones at similar distance
const BIAS = { chandelier: 9, brazier: 3, lantern: 1, torch: 0, sconce: 0, candles: -5 };

function stage(ctx, cam, { doors = {}, focusDist = 16, shadowHalf = 34 } = {}) {
  beautyMode(ctx);
  for (const [id, v] of Object.entries(doors)) ctx.world.doors[id].setOpen(v, true);
  const c = useCamera(ctx, cam);
  const L = ctx.lighting;
  if (!L || L.usesWorldAnchors) return;
  const fwd = new THREE.Vector3(-Math.sin(c.yaw), 0, -Math.cos(c.yaw));
  const focus = c.position.clone().addScaledVector(fwd, focusDist);
  // pooled lights on the nearest flame anchors in front of the camera
  const pool = L.pool || [];
  const cand = ctx.world.lightAnchors.filter((a) => LOOK[a.type]).map((a) => {
    const d = a.position.clone().sub(c.position);
    const ahead = d.dot(fwd);
    const flat = Math.hypot(a.position.x - focus.x, a.position.z - focus.z) + Math.abs(a.position.y - focus.y) * 0.35;
    return { a, score: flat - (BIAS[a.type] || 0) + (ahead < -2 ? 40 : 0) };
  }).sort((p, q) => p.score - q.score || (p.a.id < q.a.id ? -1 : 1));
  for (let i = 0; i < Math.min(pool.length, cand.length); i++) {
    const a = cand[i].a, [col, I0, dist0] = LOOK[a.type];
    const p = a.position.clone();
    if (a.normal) p.addScaledVector(a.normal, 0.25);
    let I = I0, dist = dist0;
    if (a.type === 'chandelier') {
      // nave chandeliers hang ~12 m up; small walk/room ones ~4 m: scale by height²
      const g = ctx.physics.groundAt(p, 40);
      const h = g ? p.y - g.point.y : 12;
      const k = Math.min(1, Math.max(0.1, (h / 12) ** 2));
      I = I0 * k; dist = Math.max(12, dist0 * Math.sqrt(k));
    }
    L.flash(p, col, I, dist, 1e9);
  }
  const moon = L.moon;
  if (moon && ctx.sky && ctx.sky.moonDirection) {
    moon.target.position.copy(focus);
    moon.position.copy(focus).addScaledVector(ctx.sky.moonDirection, 80);
    moon.target.updateMatrixWorld(true);
    moon.updateMatrixWorld(true);
    if (moon.shadow) {
      Object.assign(moon.shadow.camera, { left: -shadowHalf, right: shadowHalf, top: shadowHalf, bottom: -shadowHalf, near: 20, far: 170 });
      moon.shadow.camera.updateProjectionMatrix();
    }
  }
}

const shot = (name, cam, desc, opts) => ({
  name, items: ITEMS, desc, frames: 24, renderFrames: 1,
  setup(ctx) { stage(ctx, cam, opts); },
});

export default [
  shot('env_courtyard_hero', 'courtyard_hero', '성문 안쪽에서 본 달빛 안뜰: 분수, 화단, 서쪽 동(버트레스 횃불), 동쪽 로지아, 정면 장미창 관문(크로켓 박공·석상 벽감)과 첨탑', { focusDist: 20 }),
  shot('env_courtyard_gate', 'courtyard_gate', '안뜰 북쪽에서 남쪽 성문을 돌아본 시점: 성문루(돌출 총안·등불 문장·석상 벽감)·원탑(십자 총안·도머 원뿔 지붕)·커튼월·화로', { focusDist: 18 }),
  shot('env_cloister_walk', 'cloister_walk', '회랑 동쪽 보랑: 리브 볼트 천장과 보스, 베이마다 걸린 등롱, 트레이서리 아케이드, 모서리 다발 기둥, 벽감 아래 석관', { focusDist: 10, shadowHalf: 26 }),
  shot('env_cloister_garth', 'cloister_garth', '회랑 정원 남동쪽에서 북서쪽: 우물과 등주, 북·서쪽 아케이드(보랑 등롱), 주목, 도서관 박공의 장미창과 설립자 석상', { focusDist: 14 }),
  shot('env_library_nave', 'library_nave', '대도서관 신랑: 다발 기둥 아케이드, 회랑층, 클리어스토리 스테인드글라스, 20 m 리브 볼트, 샹들리에, 제단', { focusDist: 22, doors: { library_main: 1 } }),
  shot('env_library_gallery', 'library_gallery', '서쪽 회랑층에서 신랑 너머 동쪽 회랑층과 볼트를 본 시점', { focusDist: 16 }),
  shot('env_library_dais', 'library_dais', '천구의 제단과 앱스: 대리석 4단 원형 단, 블라인드 아케이드 좌석과 석상 벽감, 높은 랜싯 창, 반원 볼트와 금박 보스', { focusDist: 12 }),
];
