// OWNER: post (renderer, render pipeline, post-processing, tone mapping, viewmodel pass).
// Contract: ARCHITECTURE.md §3.render. Design / tuning / API additions: NOTES.md.
//
// Every scene draw goes into a linear HalfFloat MSAA target (renderer.toneMapping
// = NoToneMapping, outputColorSpace = Linear), so ONE program variant per
// material serves both prewarm and the real frame; the tone curve, grade and
// sRGB encode live in the final composite pass only.
import * as THREE from 'three';
import { createPipeline, DEFAULTS, BLOOM_LEVELS, MAX_DISTORTIONS } from './pipeline.js';
import { GRADE, LUT_SIZE, bakeGradeLUT } from './lut.js';
import { linearizeDisplayReferred } from './compat.js';
import { stage, watchPrograms } from '../duel/arena/loading.js';

export default function createRender(ctx) {
  const capture = ctx.deterministic;
  const renderer = new THREE.WebGLRenderer({
    antialias: false, powerPreference: 'high-performance',
    preserveDrawingBuffer: capture, stencil: false, depth: false, alpha: false,
  });
  const scaleParam = parseFloat(ctx.params.get('scale') || '1');
  const renderScale = capture ? 1 : THREE.MathUtils.clamp(Number.isFinite(scaleParam) ? scaleParam : 1, 0.25, 2);
  // quality (duel boots change it through setQuality; otherwise it stays as set here)
  const Q = { scale: renderScale, maxPixels: Infinity, fxaa: 0 };
  function pixelRatio() {
    const d = capture ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    return Math.min(d, Math.sqrt(Q.maxPixels / Math.max(1, window.innerWidth * window.innerHeight)));
  }
  renderer.setPixelRatio(pixelRatio());
  // scene passes render linear HDR into our targets; the composite encodes for display itself
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  // r187 removed PCFSoftShadowMap (it is swapped for PCF at the first shadow render, which
  // recompiled every lit program once): ask for PCF up front.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  ctx.container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 800);
  const vmScene = new THREE.Scene();
  const vmCamera = new THREE.PerspectiveCamera(58, 16 / 9, 0.01, 20);

  /** Screen-effect inputs other systems write every frame (ARCHITECTURE §3.render.fx). */
  const fx = {
    damage: 0, lowHealth: 0, blink: 0, ward: 0, ads: 0, flash: 0,
    hitFlash: 0, exposureBias: 0, distortions: [], shake: 0,
  };
  /**
   * Duel boots only (0 = off; the shader branch does not exist elsewhere): radial blur toward
   * (centerX, centerY) in uv outside radialInner, chroma fringes along the same rays, edgeDark
   * vignette, desat, focus blur around focusDepth (m), scopeBlur outside scopeRadius (uv-y units).
   */
  if (ctx.duelBoot) {
    Object.assign(fx, {
      radial: 0, centerX: 0.5, centerY: 0.5, radialInner: 0.08, chroma: 0, edgeDark: 0, desat: 0,
      focus: 0, focusDepth: 12, scopeBlur: 0, scopeRadius: 0.3,
    });
  }

  const settings = { ...DEFAULTS, aoFade: DEFAULTS.aoFade.slice() };
  const pipe = createPipeline(renderer, { settings, duelFx: !!ctx.duelBoot });
  const _size = new THREE.Vector2();

  const sceneDepth = { texture: pipe.depthRT.depthTexture, near: camera.near, far: camera.far, width: 1, height: 1 };

  function exposureNow() {
    // ±EV from gameplay (exposureBias) + a small punch from the implement's cast flash
    const ev = (Number.isFinite(fx.exposureBias) ? fx.exposureBias : 0) + 0.18 * Math.min(1, Math.max(0, fx.flash || 0));
    return settings.exposure * Math.pow(2, ev);
  }

  function frameOpts(forceVM = false) {
    return {
      scene, camera, vmScene, vmCamera,
      viewmodel: forceVM || !!ctx.flags.viewmodel,
      fx, time: ctx.time.t, frame: ctx.time.frame,
      exposure: exposureNow(),
      ao: api.enabled.ao, bloom: api.enabled.bloom, softDepth: api.enabled.softDepth,
      fxaa: Q.fxaa,
    };
  }

  const api = {
    renderer, scene, camera, fx,
    viewmodel: { scene: vmScene, camera: vmCamera },
    /** Render-target pixel size (gl_FragCoord space of every scene pass). */
    width: 1, height: 1,
    /** CSS size of the canvas. */
    cssWidth: 1, cssHeight: 1,
    renderScale,
    /** HUD reads this: post draws the damage / low-health vignette natively. */
    features: { damageVignette: true, softParticleDepth: true, distortions: true },
    /** World depth copied before transparents ({texture, near, far, width, height}); vfx soft particles. */
    sceneDepth,
    /** Live look constants (exposure, bloom, AO, vignette, chroma, sharpen, grain). */
    settings,
    grade: GRADE,
    /**
     * Re-bake the grading LUT with overrides merged over GRADE (shallow per key; zone objects
     * merged one level deep). ~0.1 s on the CPU — for moods / tuning, never per frame.
     */
    setGrade(over = {}) {
      const g = { ...api.grade };
      for (const [k, v] of Object.entries(over)) g[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...g[k], ...v } : v;
      const old = pipe.materials.compMat.uniforms.tLUT.value;
      pipe.materials.compMat.uniforms.tLUT.value = bakeGradeLUT(g);
      if (old && old !== pipe.lut) old.dispose();
      api.grade = g;
      return g;
    },
    enabled: { ao: true, bloom: true, softDepth: true },
    /** Shots / debug: fields merged over fx right before each render (after every writer). */
    fxOverride: null,
    /** Debug output of the composite: 0 off, 1 AO, 2 bloom, 3 view depth bands. */
    debugView: 0,
    pipeline: pipe,
    /** Functions run at the start of every prewarm (scene complete, nothing compiled yet). */
    beforePrewarm: [],
    stats: { samples: pipe.samples, lutSize: LUT_SIZE, bloomLevels: BLOOM_LEVELS, maxDistortions: MAX_DISTORTIONS, passCalls: 0 },

    /** canvas = false: only the internal targets change (touching the canvas would blank it for a frame). */
    resize(canvas = true) {
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
      api.cssWidth = w; api.cssHeight = h;
      if (canvas) {
        const pr = pixelRatio();
        if (pr !== renderer.getPixelRatio()) renderer.setPixelRatio(pr);
        renderer.setSize(w, h, false);
      }
      renderer.getDrawingBufferSize(_size);
      const W = Math.max(1, Math.round(_size.x * Q.scale)), H = Math.max(1, Math.round(_size.y * Q.scale));
      api.width = W; api.height = H;
      sceneDepth.width = W; sceneDepth.height = H;
      pipe.setSize(W, H);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      vmCamera.aspect = w / h; vmCamera.updateProjectionMatrix();
    },

    /**
     * Change resolution and antialiasing at runtime (duel quality settings). Reallocates render
     * targets, never compiles: scale (of the canvas pixels), samples (MSAA, 0 = off), maxPixels
     * (upper bound of the canvas itself on dense screens), fxaa 0..1 (only the duel composite has it).
     */
    setQuality(q) {
      if (q.samples !== undefined && pipe.setSamples(q.samples)) api.stats.samples = pipe.samples;
      if (q.fxaa !== undefined) Q.fxaa = q.fxaa;
      const scale = q.scale !== undefined && q.scale !== Q.scale, canvas = q.maxPixels !== undefined && q.maxPixels !== Q.maxPixels;
      if (scale) api.renderScale = Q.scale = q.scale;
      if (canvas) Q.maxPixels = q.maxPixels;
      if (scale || canvas) api.resize(canvas);
    },

    render() {
      if (api.fxOverride) Object.assign(fx, api.fxOverride);
      sceneDepth.near = camera.near; sceneDepth.far = camera.far;
      const o = frameOpts(false);
      pipe.materials.compMat.uniforms.uDebug.value = api.debugView | 0;
      pipe.render(o);
      api.stats.passCalls = pipe.passCalls(o.viewmodel, o.ao, o.bloom);
    },

    /**
     * Compile every program the frame can use: world + viewmodel materials against the HDR
     * target (same variant as the real frame), the copy / depth-sentinel helpers, then one
     * full pipeline frame (shadow-depth programs, AO, bloom, composite, viewmodel phase).
     */
    async prewarm() {
      await stage('shaders');
      for (const f of api.beforePrewarm) await f();
      watchPrograms(renderer, () => ctx.game.status === 'booting');
      const shim = linearizeDisplayReferred(scene);
      if (shim.length) api.stats.linearized = (api.stats.linearized || []).concat(shim);
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(pipe.sceneRT);
      scene.add(pipe.sentinel);
      vmScene.add(pipe.copyQuad);
      try {
        await renderer.compileAsync(scene, camera);
        await renderer.compileAsync(vmScene, vmCamera);
      } finally {
        scene.remove(pipe.sentinel);
        vmScene.remove(pipe.copyQuad);
        renderer.setRenderTarget(prev);
      }
      const o = frameOpts(true);
      o.ao = true; o.bloom = true; o.softDepth = true;
      pipe.render(o);
    },
  };
  api.resize();
  window.addEventListener('resize', () => api.resize());
  return api;
}
