// OWNER: post (render pipeline, post-processing, tonemapping).
// STUB — replace with the full pipeline. Contract in ARCHITECTURE.md §3.render.
import * as THREE from 'three';

export default function createRender(ctx) {
  const capture = ctx.deterministic;
  const renderer = new THREE.WebGLRenderer({
    antialias: false, powerPreference: 'high-performance',
    preserveDrawingBuffer: capture, stencil: false,
  });
  const scale = parseFloat(ctx.params.get('scale') || '1');
  renderer.setPixelRatio(capture ? 1 : Math.min(window.devicePixelRatio || 1, 2) * scale);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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

  const api = {
    renderer, scene, camera, fx,
    viewmodel: { scene: vmScene, camera: vmCamera },
    width: 1, height: 1,
    resize() {
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
      api.width = w; api.height = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      vmCamera.aspect = w / h; vmCamera.updateProjectionMatrix();
    },
    render() {
      renderer.autoClear = true;
      renderer.render(scene, camera);
      if (ctx.flags.viewmodel) {
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(vmScene, vmCamera);
        renderer.autoClear = true;
      }
    },
    async prewarm() {
      await renderer.compileAsync(scene, camera);
      await renderer.compileAsync(vmScene, vmCamera);
      // compileAsync does not cover shadow-depth programs: draw once offscreen.
      const rt = api._warmRT || (api._warmRT = new THREE.WebGLRenderTarget(64, 36));
      renderer.setRenderTarget(rt);
      api.render();
      renderer.setRenderTarget(null);
    },
  };
  api.resize();
  window.addEventListener('resize', () => api.resize());
  return api;
}
