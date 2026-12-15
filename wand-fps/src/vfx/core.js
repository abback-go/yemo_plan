// OWNER: vfx. Boot-time construction of every VFX GPU resource: the atlas and
// curve textures, the two raw shader programs (particles, shells), all
// particle pools (fixed capacities) and the shell meshes. Also per-frame
// uniform plumbing (time, camera axes, fog, output transform), lighting
// helpers (sampleAt -> lit colours, pooled flashes, held projectile lights)
// and the render.fx.distortions feed.
import * as THREE from 'three';
import { PARTICLE_VERT, PARTICLE_FRAG, SHELL_VERT, SHELL_FRAG } from './shaders.js';
import { buildAtlas, buildCurves } from './atlas.js';
import { Pool, quadGeometry, chunkGeometry } from './pool.js';

export const CAPS = {
  add: 3072,      // additive / mixed GPU particles (unsorted)
  smoke: 640,     // alpha-blended lit smoke & dust (sorted back-to-front)
  dyn: 3072,      // rebuilt every frame: projectile cores, ribbons, ward glints
  decal: 96,      // ring buffer, oldest overwritten
  chunk: 64,      // CPU-simulated 3D debris chunks
  shells: 8,      // ward bubbles, orb rune spheres, blast domes
  heldLights: 3,  // flash-pool lights a projectile may hold at once
  distortions: 16,
};

const TONE = { [THREE.NoToneMapping]: 0, [THREE.ACESFilmicToneMapping]: 1, [THREE.AgXToneMapping]: 2, [THREE.NeutralToneMapping]: 3, [THREE.LinearToneMapping]: 4, [THREE.ReinhardToneMapping]: 5, [THREE.CineonToneMapping]: 6 };

export function createCore(ctx) {
  const scene = ctx.render.scene;
  const atlas = buildAtlas();
  const curves = buildCurves();
  const U = {
    uTime: { value: 0 },
    uCurves: { value: curves.texture },
    uCurveSize: { value: new THREE.Vector2(curves.samples, curves.rows) },
    uCamRight: { value: new THREE.Vector3(1, 0, 0) },
    uCamUp: { value: new THREE.Vector3(0, 1, 0) },
    uFlow: { value: 1 },
    uAtlas: { value: atlas },
    uOutMode: { value: 1 },
    uSRGB: { value: 1 },
    uFogMode: { value: 0 },
    uFogColor: { value: new THREE.Color(0, 0, 0) },
    uFogParams: { value: new THREE.Vector2(0, 1) },
    uSoft: { value: 0 },
    uDepth: { value: null },
    uDepthInfo: { value: new THREE.Vector4(0.05, 800, 1, 1) },
    uSoftDist: { value: 0.35 },
    toneMappingExposure: { value: 1 },
  };
  // 1×1 stand-in so the optional depth sampler is always bound
  const dummyDepth = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  dummyDepth.needsUpdate = true;
  U.uDepth.value = dummyDepth;

  const premul = {
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  };
  function setOut(renderer, camera) {
    const rt = renderer.getRenderTarget();
    U.uOutMode.value = rt ? 0 : (TONE[renderer.toneMapping] ?? 1);
    U.uSRGB.value = !rt && renderer.outputColorSpace === THREE.SRGBColorSpace ? 1 : 0;
    U.toneMappingExposure.value = renderer.toneMappingExposure;
    if (camera && camera.matrixWorld) {
      const m = camera.matrixWorld.elements;
      U.uCamRight.value.set(m[0], m[1], m[2]).normalize();
      U.uCamUp.value.set(m[4], m[5], m[6]).normalize();
      if (camera.isPerspectiveCamera) U.uDepthInfo.value.x = camera.near, U.uDepthInfo.value.y = camera.far;
    }
  }
  function particleMaterial(name, geom, opts = premul) {
    const m = new THREE.RawShaderMaterial(Object.assign({
      name, glslVersion: THREE.GLSL3, vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG,
      uniforms: Object.assign({}, U, { uGeom: { value: geom } }),
    }, opts));
    m.toneMapped = false;
    return m;
  }

  const quad = (n) => quadGeometry();
  const pools = {
    decal: new Pool('decals', CAPS.decal, quad(), particleMaterial('vfx:decals', 0), 'ring'),
    smoke: new Pool('smoke', CAPS.smoke, quad(), particleMaterial('vfx:smoke', 0), 'sorted'),
    add: new Pool('particles', CAPS.add, quad(), particleMaterial('vfx:particles', 0), 'gpu'),
    dyn: new Pool('dynamic', CAPS.dyn, quad(), particleMaterial('vfx:dynamic', 0), 'dynamic'),
    chunk: new Pool('chunks', CAPS.chunk, chunkGeometry(ctx.rng('vfx:boot')), particleMaterial('vfx:chunks', 1, {
      transparent: false, depthWrite: true, depthTest: true, side: THREE.FrontSide, blending: THREE.NormalBlending,
    }), 'dynamic'),
  };
  // draw order among transparents: decals, smoke, chunks (opaque pass anyway), particles, dynamic
  pools.decal.mesh.renderOrder = 1;
  pools.smoke.mesh.renderOrder = 2;
  pools.add.mesh.renderOrder = 4;
  pools.dyn.mesh.renderOrder = 5;
  for (const p of Object.values(pools)) {
    p.mesh.onBeforeRender = (renderer, sc, camera) => setOut(renderer, camera);
    scene.add(p.mesh);
  }

  // ---------------------------------------------------------------- shells
  const shellGeo = new THREE.SphereGeometry(1, 64, 32);
  const shells = [];
  for (let i = 0; i < CAPS.shells; i++) {
    const mat = new THREE.RawShaderMaterial(Object.assign({
      name: 'vfx:shell', glslVersion: THREE.GLSL3, vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG,
      uniforms: Object.assign({}, U, {
        uMode: { value: 0 }, uGrow: { value: 1 }, uAlpha: { value: 0 }, uDissolve: { value: 0 }, uSpin: { value: 0 },
        uColA: { value: new THREE.Color(1, 0.8, 0.4) }, uColB: { value: new THREE.Color(0.5, 0.8, 1.5) },
        uHits: { value: [new THREE.Vector4(0, 0, 0, -1), new THREE.Vector4(0, 0, 0, -1), new THREE.Vector4(0, 0, 0, -1), new THREE.Vector4(0, 0, 0, -1)] },
      }),
    }, premul));
    mat.toneMapped = false;
    const mesh = new THREE.Mesh(shellGeo, mat);
    mesh.name = 'vfx:shell' + i;
    mesh.renderOrder = 6;
    mesh.position.set(0, -4000, 0);
    mesh.onBeforeRender = (renderer, sc, camera) => setOut(renderer, camera);
    scene.add(mesh);
    shells.push({ mesh, mat, U: mat.uniforms, owner: null, busy: false });
  }
  function acquireShell(owner) {
    for (const s of shells) if (!s.busy) { s.busy = true; s.owner = owner; s.mesh.visible = true; return s; }
    return null;
  }
  function releaseShell(s) { if (!s) return; s.busy = false; s.owner = null; s.mesh.visible = false; s.mesh.position.set(0, -4000, 0); s.U.uAlpha.value = 0; }

  // ---------------------------------------------------------------- lighting helpers
  const _c = new THREE.Color();
  const AMB_K = 0.55, KEY_K = 0.22;
  /** Lit colours for a material of albedo (r,g,b) at p: { amb:[3], key:[3], dir:Vector3 } */
  function lightAt(p, albedo, out = { amb: [0, 0, 0], key: [0, 0, 0], dir: new THREE.Vector3(0, 1, 0) }) {
    const L = ctx.lighting;
    let s = null;
    try { s = L && L.sampleAt ? L.sampleAt(p) : null; } catch (e) { s = null; }
    if (!s) { out.amb[0] = albedo[0] * 0.05; out.amb[1] = albedo[1] * 0.06; out.amb[2] = albedo[2] * 0.09; out.key[0] = albedo[0] * 0.3; out.key[1] = albedo[1] * 0.34; out.key[2] = albedo[2] * 0.42; out.dir.set(-0.35, 0.62, -0.7).normalize(); return out; }
    const ai = s.ambientIntensity * AMB_K, ki = s.keyIntensity * KEY_K;
    out.amb[0] = albedo[0] * s.ambient.r * ai; out.amb[1] = albedo[1] * s.ambient.g * ai; out.amb[2] = albedo[2] * s.ambient.b * ai;
    out.key[0] = albedo[0] * s.key.r * ki; out.key[1] = albedo[1] * s.key.g * ki; out.key[2] = albedo[2] * s.key.b * ki;
    out.dir.copy(s.keyDirection);
    return out;
  }
  function flash(pos, c, intensity, distance, duration) {
    const L = ctx.lighting;
    if (!L || !L.flash) return null;
    _c.setRGB(c[0], c[1], c[2]);
    return L.flash(pos, _c, intensity, distance, duration);
  }
  // held lights: flash(…, 1e9) from the fixed pool, moved every frame, released by zeroing ttl
  let held = 0;
  function holdLight(pos, c, intensity, distance) {
    if (held >= CAPS.heldLights) return null;
    const l = flash(pos, c, intensity, distance, 1e9);
    if (!l) return null;
    held++;
    l.userData.vfxHeld = true;
    return l;
  }
  function moveLight(l, pos, intensity) {
    if (!l || !l.userData.vfxHeld || !(l.userData.life >= 1e8)) return false;
    l.position.copy(pos);
    if (intensity !== undefined) l.userData.peak = intensity;
    return true;
  }
  function releaseLight(l) {
    if (!l || !l.userData.vfxHeld) return;
    l.userData.vfxHeld = false;
    l.userData.ttl = 0; l.userData.life = 1; l.intensity = 0;
    held = Math.max(0, held - 1);
  }

  // ---------------------------------------------------------------- distortions
  const dist = [];
  for (let i = 0; i < CAPS.distortions; i++) dist.push({ position: new THREE.Vector3(), radius: 0, strength: 0 });
  let distN = 0;
  function distortion(pos, radius, strength) {
    if (distN >= dist.length || strength <= 0.001) return;
    const d = dist[distN++];
    d.position.copy(pos); d.radius = radius; d.strength = strength;
  }

  // ---------------------------------------------------------------- per frame
  function beginFrame(renderTime) {
    U.uTime.value = renderTime;
    const fog = scene.fog;
    if (fog && fog.isFogExp2) { U.uFogMode.value = 1; U.uFogColor.value.copy(fog.color); U.uFogParams.value.set(fog.density, 0); }
    else if (fog && fog.isFog) { U.uFogMode.value = 2; U.uFogColor.value.copy(fog.color); U.uFogParams.value.set(fog.near, fog.far); }
    else U.uFogMode.value = 0;
    const r = ctx.render;
    const sd = r.sceneDepth || null;            // optional: { texture, near, far } (see NOTES)
    if (sd && sd.texture) {
      U.uSoft.value = 1; U.uDepth.value = sd.texture;
      U.uDepthInfo.value.z = 1 / Math.max(1, r.width); U.uDepthInfo.value.w = 1 / Math.max(1, r.height);
    } else { U.uSoft.value = 0; U.uDepth.value = dummyDepth; }
    distN = 0;
    pools.dyn.reset();
    pools.chunk.reset();
  }
  function endFrame(camPos, camFwd) {
    const t = U.uTime.value;
    pools.add.cull(t);
    pools.smoke.cull(t);
    pools.smoke.sort(t, camPos, camFwd);
    for (const p of Object.values(pools)) { p.flush(); p.mesh.visible = p.geometry.instanceCount > 0; }
    const fx = ctx.render.fx;
    if (fx) {
      if (!Array.isArray(fx.distortions)) fx.distortions = [];
      fx.distortions.length = 0;
      for (let i = 0; i < distN; i++) fx.distortions.push(dist[i]);
    }
  }

  return {
    U, atlas, curves, pools, shells, acquireShell, releaseShell, particleMaterial, setOut, premul,
    lightAt, flash, holdLight, moveLight, releaseLight, distortion,
    beginFrame, endFrame,
    get heldLights() { return held; },
    materials: [...Object.values(pools).map((p) => p.mesh.material), ...shells.map((s) => s.mat)],
  };
}
