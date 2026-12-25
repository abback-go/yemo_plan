// OWNER: duel/foe. Stills of the duellist in the real hall: how he looks at sword's length, and the
// moment each tell is read.
import * as THREE from 'three';

let t0 = 0;
const at = (z, yaw) => ({ position: new THREE.Vector3(0, 0.6, z), yaw });
const begin = (ctx, d) => { ctx.duel.start({ ready: 999, playerAt: at(-52, 0), foeAt: at(-52 - d, Math.PI) }); t0 = ctx.time.tick; };
const force = (id) => ({ script(tick, s, ctx) { s.clear(); ctx.player.health = ctx.player.maxHealth || 100; if (tick - t0 === 41) ctx.duel.foe.force(id); } });

export default [
  { name: 'duel_foe_portrait', items: ['duel', 'foe'], desc: '3 m 앞의 파수병: 돌검, 왼손, 관절과 균열의 밝기', frames: 40, captureFrames: [38], setup(ctx) { begin(ctx, 2.9); }, script(t, s) { s.clear(); } },
  { name: 'duel_foe_combo', items: ['duel', 'foe'], desc: '3연격: 예고(칼을 어깨 위로), 1타, 2타, 늦은 3타의 정점과 내리찍음', frames: 215, captureFrames: [38, 46, 54, 70, 95, 101, 110], setup(ctx) { begin(ctx, 3.6); }, ...force('combo') },
  { name: 'duel_foe_dash', items: ['duel', 'foe'], desc: '돌진 베기: 낮은 예고, 달려듦, 가로베기, 빈틈', frames: 110, captureFrames: [40, 50, 62, 74, 79, 90], setup(ctx) { begin(ctx, 9); }, ...force('dash') },
  { name: 'duel_foe_shards', items: ['duel', 'foe'], desc: '파편 투척: 바닥을 움켜쥠, 떠오른 돌, 던짐', frames: 110, captureFrames: [31, 38, 50, 58, 68], setup(ctx) { begin(ctx, 8); }, ...force('shards') },
  { name: 'duel_foe_beam', items: ['duel', 'foe'], desc: '광선: 바닥의 겨누는 선, 모이는 빛, 발사, 그을린 바닥', frames: 230, captureFrames: [50, 72, 80, 120, 170], setup(ctx) { begin(ctx, 10); }, script(tick, s, ctx) { const n = tick - t0; s.clear(); ctx.player.health = ctx.player.maxHealth || 100; if (n === 41) ctx.duel.foe.force('beam'); s.hold('right', n > 130 && n < 220); } },
];
