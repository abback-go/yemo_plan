// Materials critique shots (owner: materials). Self-contained: the showcase
// gallery at x = -600 is built in setup (before prewarm) and lit by the moon
// plus pooled warm lights from ctx.lighting.flash (no new lights).
import * as THREE from 'three';
import { beautyMode, lookAt } from '../debug/helpers.js';
import { buildShowcase, SHOWCASE_CAMERAS } from './showcase.js';

/** Night look-dev environment, only when nobody provides scene.environment. */
function lookdevEnvironment(ctx) {
  const { renderer, scene } = ctx.render;
  if (scene.environment) return;
  const env = new THREE.Scene();
  const geo = new THREE.SphereGeometry(50, 48, 24);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const zen = new THREE.Color(0.035, 0.05, 0.09), hor = new THREE.Color(0.075, 0.085, 0.115), gnd = new THREE.Color(0.022, 0.02, 0.018);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 50;
    if (y >= 0) c.copy(hor).lerp(zen, Math.pow(y, 0.55));
    else c.copy(hor).lerp(gnd, Math.min(1, -y * 6));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));
  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 15, 18), fog: false }));
  moon.position.copy(ctx.sky?.moonDirection || new THREE.Vector3(-0.35, 0.62, -0.7).normalize()).multiplyScalar(40);
  env.add(moon);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0, 0.1, 100);
  pm.dispose();
  scene.environment = rt.texture;
}

function stage(ctx, camName) {
  beautyMode(ctx);
  const sc = buildShowcase(ctx);
  const L = ctx.lighting;
  if (!sc.lit) {
    sc.lit = true;
    for (const k of Object.keys(sc.lights)) {
      const l = sc.lights[k];
      L.flash(l.pos, l.color, l.intensity, l.distance, 1e9);
    }
    const moon = L.moon;
    if (moon) {
      // keep the moon's shadow frustum on the gallery (it is 600 m from the level)
      moon.target.position.copy(sc.center);
      moon.position.copy(sc.center).addScaledVector(ctx.sky.moonDirection, 60);
      moon.target.updateMatrixWorld(true);
      moon.updateMatrixWorld(true);
      if (moon.shadow) {
        Object.assign(moon.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 20, far: 110 });
        moon.shadow.camera.updateProjectionMatrix();
        if (!moon.shadow.bias && !moon.shadow.normalBias) { moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.025; }
      }
    }
    lookdevEnvironment(ctx);
  }
  const c = SHOWCASE_CAMERAS[camName];
  const eye = sc.world(...c.eye);
  ctx.player.teleport(new THREE.Vector3(eye.x, eye.y - ctx.player.eyeHeight, eye.z), 0, 0);
  lookAt(ctx, sc.world(...c.target));
  return sc;
}

export default [
  {
    name: 'mat_lineup',
    items: ['materials'],
    desc: '머티리얼 쇼케이스 전경: 재질 구슬 두 줄(석재·목재·금속·지면), 배너·스테인드글라스·문·담쟁이 벽, 책상 정물, 러그',
    frames: 24,
    renderFrames: 1,
    setup(ctx) { stage(ctx, 'lineup'); },
  },
  {
    name: 'mat_closeup_wall',
    items: ['materials'],
    desc: '벽 근접: 달빛이 비스듬히 스치는 마름돌 벽, 몰딩·기둥, 스테인드글라스 창, 책상 위 가죽책·양피지·촛불·비전 구슬, 횃불',
    frames: 24,
    renderFrames: 1,
    setup(ctx) { stage(ctx, 'wall'); },
  },
  {
    name: 'mat_closeup_floor',
    items: ['materials'],
    desc: '바닥 근접(달을 향한 역광): 젖은 자갈과 물웅덩이, 수반의 물, 흙·풀·이끼 화단, 판석, 마루판',
    frames: 24,
    renderFrames: 1,
    setup(ctx) { stage(ctx, 'floor'); },
  },
];
