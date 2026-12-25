// OWNER: duel/arena. Clips for tools/strip.mjs: blows at the rim of a pier, where a box-shaped collider would answer from thin air.
import * as THREE from 'three';

const DEG = Math.PI / 180, PIER = [-8.2, -56];
/** Stand at `x`, `dz` metres past the pier's line, looking `off` degrees to the right of its axis. */
const stand = (x, dz, off, pitch = 0) => (ctx) => {
  const z = PIER[1] + dz, yaw = Math.atan2(x - PIER[0], z - PIER[1]);
  ctx.player.teleport(new THREE.Vector3(x, ctx.duel.arena.floorY, z), yaw - off * DEG, pitch * DEG);
};
const three = (t, s) => { if (t === 61 || t === 82 || t === 103) s.tap('d_attack'); };

export default [
  { name: 'arena_rim_right', desc: '접점: 기둥의 오른쪽 가장자리를 벰, 찌름', foe: false, setup: stand(-6.6, 0.4, 20), script: three, ms: 560 },
  { name: 'arena_rim_left', desc: '접점: 기둥의 왼쪽 가장자리를 벰, 찌름', foe: false, setup: stand(-6.7, -0.7, -21), script: three, ms: 560 },
  { name: 'arena_rim_past', desc: '접점: 기둥 바로 옆의 허공을 찌름(옛 충돌 상자의 모서리였던 곳)', foe: false, setup: stand(-6.7, 0.9, 28), script: three, ms: 560 },
  { name: 'arena_rim_plinth', desc: '접점: 기둥의 받침돌을 벰, 찌름', foe: false, setup: stand(-6.9, 0.5, 0, -48), script: three, ms: 560 },
  { name: 'arena_rim_far', desc: '접점: 검기가 멀리 있는 기둥의 가장자리에 닿음', foe: false, setup: stand(-1.5, 3, 4.2), script: three, ms: 700 },
];
