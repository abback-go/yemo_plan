// OWNER: sky. Critique shots for the sky item (ARCHITECTURE §5). env_* shots
// (world) are tagged for sky as well.
import * as THREE from 'three';
import { beautyMode } from '../debug/helpers.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** Stand the player at an eye position looking along yaw/pitch (radians). */
function stand(ctx, eye, yaw, pitch, { mood = 'night' } = {}) {
  beautyMode(ctx);
  ctx.player.teleport(v3(eye[0], eye[1] - ctx.player.eyeHeight, eye[2]), yaw, pitch);
  if (ctx.lighting) { ctx.lighting.setMood(mood); ctx.lighting.snapMood(); }
  ctx.sky.setMood(mood);
  ctx.sky.snapMood();
}

/** yaw that looks toward a horizontal direction (dx, dz). */
const yawOf = (dx, dz) => Math.atan2(-dx, -dz);

function freeCam(ctx, pos, target, fov = 72) {
  beautyMode(ctx);
  ctx.player.disabled = true;
  const cam = ctx.render.camera;
  cam.position.copy(pos);
  cam.up.set(0, 1, 0);
  cam.lookAt(target);
  cam.fov = fov; cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
}

export default [
  {
    name: 'sky_moon_up',
    items: ['sky'],
    desc: '안뜰 동쪽에서 서쪽 하늘을 올려다본 시점: 달(바다·크레이터·명암 경계), 겹겹의 달무리와 22° 무리, 은빛 테두리의 구름, 별과 서쪽 동 지붕·굴뚝·첨탑 실루엣',
    frames: 30,
    renderFrames: 1,
    setup(ctx) {
      const m = ctx.sky.moonDirection;
      stand(ctx, [14.5, 1.65, 12.5], yawOf(m.x, m.z) + 0.12, 0.5);
    },
  },
  {
    name: 'sky_horizon',
    items: ['sky'],
    desc: '협곡 위 상공(다리 서쪽)에서 남남서로 본 원경: 침엽수 숲이 덮인 고원과 절벽 가장자리, 안개바다, 겹겹의 산맥 능선, 바위 기둥 위의 먼 학원 첨탑',
    frames: 30,
    renderFrames: 1,
    setup(ctx) {
      const p = v3(-24, 30, 44);
      freeCam(ctx, p, p.clone().add(v3(-0.42, -0.16, 1)));
      ctx.sky.setMood('night'); ctx.sky.snapMood();
      if (ctx.lighting) { ctx.lighting.setMood('night'); ctx.lighting.snapMood(); }
    },
  },
];
