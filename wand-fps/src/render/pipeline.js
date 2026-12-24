// OWNER: post. HDR render pipeline (see NOTES.md for the frame graph).
//
//  world  ─► sceneRT (RGBA16F, MSAA×4, depth texture)          [resolve]
//              └─ transparent sentinel: depth blit → depthRT     (vfx soft particles)
//  GTAO (half res, depth-only normals) ─► aoRT ─► 5×5 bilateral ─► aoBlurRT
//  viewmodel ─► sceneRT again: copy-quad re-seeds the MSAA colour with the
//              resolved world (alpha 0), depth cleared, hands drawn (alpha 1);
//              resolve colour only (depth texture keeps the WORLD depth)
//  bloom: 13-tap prefilter (exposure, soft knee, Karis) + 5 more downsamples,
//         5 tent upsamples (scatter lerp → normalised energy)
//  composite (→ canvas): refraction ripples, CA, sharpen, ADS/blink blur, AO,
//         exposure, energy-conserving bloom, gameplay grading, vignette,
//         3D-LUT tone curve + grade, damage / ward overlays, grain, dither.
import * as THREE from 'three';
import { GTAOShader, generateMagicSquareNoise } from 'three/addons/shaders/GTAOShader.js';
import { FS_VERT, COPY_FRAG, AO_BLUR_FRAG, BLOOM_DOWN_FRAG, BLOOM_UP_FRAG, COMPOSITE_FRAG } from './shaders.js';
import { bakeGradeLUT, LUT_SIZE, LOG_MIN, LOG_RANGE } from './lut.js';

export const BLOOM_LEVELS = 6;
export const MAX_DISTORTIONS = 16;

/** Look constants (tuned on env_* / post_* shots). Mutable through api.settings. */
export const DEFAULTS = {
  exposure: 1.4,           // linear multiplier before the tone curve
  aoStrength: 1.0,
  aoRadius: 1.0,           // view-space metres
  aoPower: 1.5,            // GTAO 'scale' exponent
  aoFade: [26, 60],        // metres: AO fades out (aerial perspective / fog takes over)
  aoProtect: 1.6,          // exposed luminance above which AO is mostly ignored (lit / emissive)
  bloomIntensity: 0.45,
  bloomConserve: 0.5,      // fraction of the thresholded energy removed at the source
  bloomThreshold: 0.8,
  bloomKnee: 0.6,
  bloomClamp: 48,
  bloomScatter: 0.72,
  bloomVeil: 0.06,         // share of the UNthresholded image fed to the chain (halation / haze glow)
  vignette: 0.26,
  chroma: 0.0042,          // uv offset at the corners
  sharpen: 0.32,
  grain: 0.028,
};

function passMaterial(name, fragmentShader, uniforms, extra = {}) {
  return new THREE.ShaderMaterial({
    name, vertexShader: FS_VERT, fragmentShader, uniforms,
    depthTest: false, depthWrite: false, toneMapped: false, fog: false, lights: false,
    blending: THREE.NoBlending, ...extra,
  });
}

export function createPipeline(renderer, { settings = DEFAULTS, duelFx = false } = {}) {
  const S = settings;
  const gl = renderer.getContext();
  const maxSamples = Math.max(0, Math.min(4, renderer.capabilities.maxSamples || 0));
  const HF = THREE.HalfFloatType;
  const rtOpts = { type: HF, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false };

  const sceneRT = new THREE.WebGLRenderTarget(1, 1, {
    ...rtOpts, depthBuffer: true, samples: maxSamples,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  sceneRT.texture.name = 'post.scene';
  // always use the explicit multisample-FBO + blit path (we sample the resolved texture while
  // drawing into the multisample buffer in the viewmodel phase, and blit its depth mid-pass)
  renderer.properties.get(sceneRT).__useRenderToTexture = false;
  const depthRT = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.UnsignedByteType, depthBuffer: true, generateMipmaps: false,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  const aoRT = new THREE.WebGLRenderTarget(1, 1, { ...rtOpts, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const aoBlurRT = aoRT.clone();
  const down = [], up = [];
  for (let i = 0; i < BLOOM_LEVELS; i++) down.push(new THREE.WebGLRenderTarget(1, 1, rtOpts));
  for (let i = 0; i < BLOOM_LEVELS - 1; i++) up.push(new THREE.WebGLRenderTarget(1, 1, rtOpts));

  // ---- fullscreen triangle
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fs = new THREE.Mesh(tri);
  fs.frustumCulled = false;

  // ---- materials (all created at boot; runtime only changes uniforms)
  const copyMat = passMaterial('post.copy', COPY_FRAG, { tSrc: { value: sceneRT.texture } });
  // same program, transparent → lands first in the transparent list (depth-copy hook)
  const sentinelMat = passMaterial('post.copy', COPY_FRAG, { tSrc: { value: null } }, { transparent: true, colorWrite: false });

  // without a multisample buffer the resolved world cannot be read while the hands are drawn into it:
  // it stays in place and this quad (same program again) only zeroes its alpha
  const alphaMat = passMaterial('post.copy', COPY_FRAG, { tSrc: { value: null } }, {
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.ZeroFactor,
  });

  const aoMat = new THREE.ShaderMaterial({
    name: 'post.gtao',
    defines: { ...GTAOShader.defines, NORMAL_VECTOR_TYPE: 0, SAMPLES: 12, FRAGMENT_OUTPUT: 'vec4(ao, -viewPos.z, 0.0, 1.0)' },
    uniforms: THREE.UniformsUtils.clone(GTAOShader.uniforms),
    vertexShader: FS_VERT, fragmentShader: GTAOShader.fragmentShader,
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
  });
  aoMat.uniforms.tDepth.value = sceneRT.depthTexture;
  aoMat.uniforms.tNoise.value = generateMagicSquareNoise();
  aoMat.uniforms.distanceExponent.value = 1.6;
  aoMat.uniforms.thickness.value = 1.4;
  aoMat.uniforms.distanceFallOff.value = 1.0;
  aoMat.uniforms.scale.value = 1.0;
  const aoBlurMat = passMaterial('post.aoBlur', AO_BLUR_FRAG, { tAO: { value: aoRT.texture } });

  const downMat = passMaterial('post.bloomDown', BLOOM_DOWN_FRAG, {
    tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uPrefilter: { value: 0 },
    uExposure: { value: 1 }, uThreshold: { value: new THREE.Vector4() },
  });
  const upMat = passMaterial('post.bloomUp', BLOOM_UP_FRAG, {
    tSrc: { value: null }, tHigh: { value: null }, uTexel: { value: new THREE.Vector2() }, uScatter: { value: 0.7 },
  });

  const lut = bakeGradeLUT();
  const distU = [], distZ = [];
  for (let i = 0; i < MAX_DISTORTIONS; i++) { distU.push(new THREE.Vector4()); distZ.push(new THREE.Vector4()); }
  const compMat = passMaterial('post.composite', COMPOSITE_FRAG, {
    tScene: { value: sceneRT.texture }, tDepth: { value: sceneRT.depthTexture },
    tAO: { value: aoBlurRT.texture }, tBloom: { value: up[0].texture }, tLUT: { value: lut },
    uTexel: { value: new THREE.Vector2() }, uCam: { value: new THREE.Vector4(0.05, 800, 16 / 9, 1) },
    uExposure: { value: 1 }, uAO: { value: new THREE.Vector4() }, uBloom: { value: new THREE.Vector4() },
    uVM: { value: 0 }, uVeil: { value: 0 },
    uLUT: { value: new THREE.Vector4((LUT_SIZE - 1) / LUT_SIZE, 0.5 / LUT_SIZE, LOG_MIN, 1 / LOG_RANGE) },
    uLook: { value: new THREE.Vector4() }, uFxA: { value: new THREE.Vector4() }, uFxB: { value: new THREE.Vector4() },
    uTime: { value: 0 }, uFrame: { value: 0 },
    uDistN: { value: 0 }, uDist: { value: distU }, uDistZ: { value: distZ }, uDebug: { value: 0 },
    ...(duelFx ? { uDuelA: { value: new THREE.Vector4() }, uDuelB: { value: new THREE.Vector4() }, uDuelC: { value: new THREE.Vector4() }, uDuelD: { value: 0 } } : null),
  }, duelFx ? { defines: { DUEL_FX: 1 } } : {});     // (ordinary boots compile the unchanged shader)

  // viewmodel copy quad + world depth sentinel (added to the scenes only while we render them)
  const copyQuad = new THREE.Mesh(tri, copyMat);
  copyQuad.frustumCulled = false; copyQuad.renderOrder = -1e9; copyQuad.name = 'post:vmCopy';
  const sentGeo = new THREE.BufferGeometry();
  sentGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
  sentGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2));
  sentGeo.setDrawRange(0, 0);
  const sentinel = new THREE.Mesh(sentGeo, sentinelMat);
  sentinel.frustumCulled = false; sentinel.renderOrder = -1e9; sentinel.name = 'post:depthCopy';
  let W = 1, H = 1;
  sentinel.onBeforeRender = (r) => {
    if (r.getRenderTarget() !== sceneRT) return;
    const p = r.properties.get(sceneRT);
    const src = p.__webglMultisampledFramebuffer || p.__webglFramebuffer;
    const dst = r.properties.get(depthRT).__webglFramebuffer;
    if (!src || !dst) return;
    const st = r.state;
    st.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
    st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    st.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, src);
  };

  function pass(mat, target) {
    fs.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(fs, fsCam);
  }

  function setSize(w, h) {
    W = Math.max(1, w | 0); H = Math.max(1, h | 0);
    sceneRT.setSize(W, H);
    renderer.properties.get(sceneRT).__useRenderToTexture = false;     // (a new size drops the flag)
    depthRT.setSize(W, H);
    const hw = Math.max(1, Math.ceil(W / 2)), hh = Math.max(1, Math.ceil(H / 2));
    aoRT.setSize(hw, hh); aoBlurRT.setSize(hw, hh);
    aoMat.uniforms.resolution.value.set(hw, hh);
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      const dw = Math.max(1, Math.round(W / 2 ** (i + 1))), dh = Math.max(1, Math.round(H / 2 ** (i + 1)));
      down[i].setSize(dw, dh);
      if (i < BLOOM_LEVELS - 1) up[i].setSize(dw, dh);
    }
    compMat.uniforms.uTexel.value.set(1 / W, 1 / H);
  }

  /** MSAA samples of the scene target (0 = none). Reallocates; true when it changed. */
  function setSamples(n) {
    n = Math.max(0, Math.min(maxSamples, n | 0));
    if (n === sceneRT.samples) return false;
    sceneRT.samples = n;
    sceneRT.dispose();
    renderer.properties.get(sceneRT).__useRenderToTexture = false;
    return true;
  }

  const _v = new THREE.Vector3();
  /** Project fx.distortions (world spheres) into composite uniforms. */
  function setDistortions(list, camera) {
    let n = 0;
    const P = camera.projectionMatrix.elements;
    if (list) {
      for (let i = 0; i < list.length && n < MAX_DISTORTIONS; i++) {
        const d = list[i];
        if (!d || !d.position || !(d.strength > 0) || !(d.radius > 0)) continue;
        _v.copy(d.position).applyMatrix4(camera.matrixWorldInverse);
        const z = -_v.z;
        if (z < camera.near + 0.1 || z < d.radius * 0.6) continue;
        _v.applyMatrix4(camera.projectionMatrix);
        const r = (d.radius * P[5]) / z * 0.5;
        const u = _v.x * 0.5 + 0.5, v = _v.y * 0.5 + 0.5;
        if (u < -r || u > 1 + r || v < -r || v > 1 + r) continue;
        distU[n].set(u, v, r, Math.min(2, d.strength));
        distZ[n].set(z, d.radius, 0, 0);
        n++;
      }
    }
    compMat.uniforms.uDistN.value = n;
  }

  /**
   * Render one frame. o = { scene, camera, vmScene, vmCamera, viewmodel(bool), fx, time, frame,
   * exposure, ao(bool), bloom(bool), softDepth(bool) }
   */
  function render(o) {
    const { scene, camera, vmScene, vmCamera } = o;
    const prevAuto = renderer.autoClear;
    // ---- 1. world
    renderer.setClearColor(0x000000, 1);
    sceneRT.resolveDepthBuffer = true;
    renderer.setRenderTarget(sceneRT);
    renderer.autoClear = true;
    if (o.softDepth) { renderer.initRenderTarget(depthRT); scene.add(sentinel); }
    renderer.render(scene, camera);
    if (o.softDepth) scene.remove(sentinel);
    renderer.autoClear = false;

    // ---- 2. ambient occlusion (world depth only, half resolution)
    const aoOn = o.ao !== false && S.aoStrength > 0;
    if (aoOn) {
      const U = aoMat.uniforms;
      U.cameraNear.value = camera.near; U.cameraFar.value = camera.far;
      U.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
      U.cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);
      U.cameraWorldMatrix.value.copy(camera.matrixWorld);
      U.radius.value = S.aoRadius;
      U.scale.value = S.aoPower;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(aoRT);
      renderer.clear(true, false, false);
      pass(aoMat, aoRT);
      pass(aoBlurMat, aoBlurRT);
    }

    // ---- 3. viewmodel over the resolved world, depth cleared, inside the same MSAA buffer
    const vmOn = !!(o.viewmodel && vmScene);
    if (vmOn) {
      sceneRT.resolveDepthBuffer = false;
      renderer.setRenderTarget(sceneRT);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = true;
      const single = sceneRT.samples === 0;                // no MSAA: draw over the world, clear depth only
      renderer.autoClearColor = !single;
      copyQuad.material = single ? alphaMat : copyMat;
      vmScene.add(copyQuad);
      renderer.render(vmScene, vmCamera);
      vmScene.remove(copyQuad);
      renderer.autoClear = false;
      renderer.autoClearColor = true;
      sceneRT.resolveDepthBuffer = true;
    }

    // ---- 4. bloom
    const bloomOn = o.bloom !== false && S.bloomIntensity > 0;
    const expo = o.exposure;
    if (bloomOn) {
      const D = downMat.uniforms;
      D.uExposure.value = expo;
      D.uThreshold.value.set(S.bloomThreshold, S.bloomKnee, S.bloomClamp, S.bloomVeil);
      let src = sceneRT.texture, sw = W, sh = H;
      for (let i = 0; i < BLOOM_LEVELS; i++) {
        D.tSrc.value = src; D.uTexel.value.set(1 / sw, 1 / sh); D.uPrefilter.value = i === 0 ? 1 : 0;
        pass(downMat, down[i]);
        src = down[i].texture; sw = down[i].width; sh = down[i].height;
      }
      const Uu = upMat.uniforms;
      Uu.uScatter.value = S.bloomScatter;
      let low = down[BLOOM_LEVELS - 1];
      for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
        Uu.tSrc.value = low.texture; Uu.tHigh.value = down[i].texture;
        Uu.uTexel.value.set(1 / low.width, 1 / low.height);
        pass(upMat, up[i]);
        low = up[i];
      }
    }

    // ---- 5. composite → canvas
    const C = compMat.uniforms, fx = o.fx || {};
    const P = camera.projectionMatrix.elements;
    C.uCam.value.set(camera.near, camera.far, W / H, P[5]);
    C.uExposure.value = expo;
    C.uAO.value.set(aoOn ? S.aoStrength : 0, S.aoFade[0], S.aoFade[1], S.aoProtect);
    C.uBloom.value.set(bloomOn ? S.bloomIntensity : 0, S.bloomConserve, S.bloomThreshold, S.bloomKnee);
    C.uVeil.value = S.bloomVeil;
    C.uVM.value = vmOn ? 1 : 0;
    // without MSAA the hands have just overwritten the scene's own depth: use the opaque copy
    C.tDepth.value = sceneRT.samples === 0 && o.softDepth ? depthRT.depthTexture : sceneRT.depthTexture;
    C.uLook.value.set(S.vignette, S.chroma, S.sharpen, S.grain);
    const c01 = (x) => (x > 0 ? (x < 1 ? x : 1) : 0);
    C.uFxA.value.set(c01(fx.damage), c01(fx.lowHealth), c01(fx.blink), c01(fx.ward));
    C.uFxB.value.set(c01(fx.ads), c01(fx.flash), c01(fx.hitFlash), c01(fx.shake));
    C.uTime.value = o.time || 0;
    C.uFrame.value = o.frame || 0;
    setDistortions(fx.distortions, camera);
    if (duelFx) {
      C.uDuelA.value.set(c01(fx.radial), fx.centerX, fx.centerY, Math.max(0, fx.radialInner));
      C.uDuelB.value.set(c01(fx.chroma), c01(fx.edgeDark), c01(fx.desat), 0);
      C.uDuelC.value.set(c01(fx.focus), Math.max(0.1, fx.focusDepth), c01(fx.scopeBlur), Math.max(0.01, fx.scopeRadius));
      C.uDuelD.value = o.fxaa || 0;
    }
    pass(compMat, null);
    renderer.autoClear = prevAuto;
  }

  return {
    sceneRT, depthRT, aoRT, aoBlurRT, down, up, lut, settings: S,
    get samples() { return sceneRT.samples; }, maxSamples, setSamples,
    materials: { copyMat, sentinelMat, aoMat, aoBlurMat, downMat, upMat, compMat },
    copyQuad, sentinel,
    setSize, render,
    get width() { return W; }, get height() { return H; },
    /** Draw calls the pipeline itself adds per frame (excl. world / viewmodel geometry). */
    passCalls(vm, ao = true, bloom = true) {
      return (ao && S.aoStrength > 0 ? 2 : 0) + (bloom && S.bloomIntensity > 0 ? BLOOM_LEVELS * 2 - 1 : 0) + 1 + (vm ? 1 : 0);
    },
  };
}
