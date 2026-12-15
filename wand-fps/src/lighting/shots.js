// OWNER: lighting. Critique shots for the lighting item (ARCHITECTURE §5).
// env_* shots (owned by world) are tagged for lighting too.
import * as THREE from 'three';
import { beautyMode, lookAt, v3 } from '../debug/helpers.js';

function place(ctx, eye, target, { mood = 'night', doors = {} } = {}) {
  beautyMode(ctx);
  for (const [id, v] of Object.entries(doors)) ctx.world.doors[id] && ctx.world.doors[id].setOpen(v, true);
  ctx.player.teleport(new THREE.Vector3(eye[0], eye[1] - ctx.player.eyeHeight, eye[2]), 0, 0);
  lookAt(ctx, v3(...target));
  ctx.lighting.setMood(mood);
  ctx.lighting.snapMood();
}

export default [
  {
    name: 'light_torch_pool',
    items: ['lighting'],
    desc: '필사실 탈출 통로: 그림자 스포트 횃불의 따뜻한 빛 웅덩이와 아치 리브 그림자, 통로를 따라 이어지는 구운 횃불 웅덩이와 그 사이의 어둠',
    frames: 30,
    renderFrames: 1,
    setup(ctx) { place(ctx, [-18.3, 1.6, -35.8], [-20.6, 1.7, -41.2]); },
  },
  {
    name: 'light_stained_glass',
    items: ['lighting'],
    desc: '대도서관 앱스: 랜싯 스테인드글라스를 지난 차가운 달빛 기둥이 제단과 대리석 바닥에 색 무늬를 떨어뜨림, 따뜻한 촛불·샹들리에와 대비',
    frames: 30,
    renderFrames: 1,
    setup(ctx) { place(ctx, [6.5, 1.7, -74.0], [-2.0, 3.8, -88.0]); },
  },
  {
    name: 'light_mood_ritual',
    items: ['lighting'],
    desc: '의식 분위기: 제단의 비전 청색 빛, 스테인드글라스 청보라 발광, 촛불은 조금 낮춤',
    frames: 30,
    renderFrames: 1,
    setup(ctx) { place(ctx, [3.6, 1.55, -81.8], [-0.4, 2.2, -92.6], { mood: 'ritual' }); },
  },
  {
    name: 'light_mood_alarm',
    items: ['lighting'],
    desc: '경보 분위기: 안뜰 화로가 붉게 타오르고 달빛은 낮춤(탈출 단계)',
    frames: 30,
    renderFrames: 1,
    setup(ctx) { place(ctx, [5.5, 1.65, 3.0], [-1.0, 2.5, 20.0], { mood: 'alarm' }); },
  },
];
