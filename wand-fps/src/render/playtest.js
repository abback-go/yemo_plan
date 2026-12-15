// OWNER: post. Render-pipeline contract playtest on the real castle (renders every frame).
//  - post_pipeline: §3.render fields + features, HDR target format (HalfFloat MSAA + depth
//    texture, linear output, PCF shadows), no program compiles while fx / toggles / debug
//    views / LUT re-bakes change, LUT tone curve shape, distortion projection, pass draw
//    calls, and per-pixel screen-fx response read back from the canvas.
import * as THREE from 'three';
import { useCamera } from '../debug/helpers.js';
import { makeTransform } from './lut.js';

const f3 = (x) => (typeof x === 'number' ? x.toFixed(3) : String(x));

const FX_ZERO = { damage: 0, lowHealth: 0, blink: 0, ward: 0, ads: 0, flash: 0, hitFlash: 0, exposureBias: 0, shake: 0, distortions: [] };

/** Render once with fx overridden and read the canvas back (same task → no preserveDrawingBuffer needed). */
function grab(R, over) {
  R.fxOverride = { ...FX_ZERO, ...over };
  R.render();
  R.fxOverride = null;
  const gl = R.renderer.getContext();
  const size = R.renderer.getDrawingBufferSize(new THREE.Vector2());
  const W = size.x, H = size.y;
  const buf = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  // region stats: centre disc and outer edge ring (aspect-corrected radius, 0 centre … 1 corner)
  const acc = { c: [0, 0, 0, 0], e: [0, 0, 0, 0], sat: 0, n: 0 };
  const asp = W / H, rMax = Math.hypot(0.5 * asp, 0.5);
  for (let y = 0; y < H; y += 4) {
    for (let x = 0; x < W; x += 4) {
      const i = (y * W + x) * 4;
      const r = buf[i] / 255, g = buf[i + 1] / 255, b = buf[i + 2] / 255;
      const rr = Math.hypot((x / W - 0.5) * asp, y / H - 0.5) / rMax;
      const t = rr < 0.35 ? acc.c : rr > 0.8 ? acc.e : null;
      if (t) { t[0] += r; t[1] += g; t[2] += b; t[3]++; }
      acc.sat += Math.max(r, g, b) - Math.min(r, g, b);
      acc.n++;
    }
  }
  const m = (t) => [t[0] / t[3], t[1] / t[3], t[2] / t[3]];
  const c = m(acc.c), e = m(acc.e);
  const lum = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  return { c, e, lumC: lum(c), lumE: lum(e), sat: acc.sat / acc.n, finite: [...c, ...e].every(Number.isFinite) };
}

export default [{
  name: 'post_pipeline',
  desc: '렌더 파이프라인: §3.render 필드·features, HDR 타깃(HalfFloat MSAA+깊이 텍스처, 선형 출력, PCF 그림자), fx·토글·디버그 뷰·LUT 재베이크 중 프로그램 컴파일 없음, LUT 톤 곡선, 왜곡 투영, 패스 드로우 콜, 화면 효과 픽셀 반응',
  maxTicks: 96,
  renderEvery: 2,
  setup(ctx) {
    ctx.flags.ai = false;
    useCamera(ctx, 'courtyard_gate');
    ctx.__postTest = { programs0: ctx.render.renderer.info.programs.length, passCalls: new Set(), grade: { ...ctx.render.grade } };
  },
  script(tick, s, ctx) {
    s.clear();
    const R = ctx.render, st = ctx.__postTest;
    const phase = Math.floor(tick / 8);
    // cycle every gameplay fx, the pass toggles and the debug views through real game frames
    const seq = [
      {}, { damage: 0.9 }, { lowHealth: 1 }, { blink: 1, shake: 0.6 }, { ward: 0.6 },
      { ads: 1 }, { hitFlash: 0.5, flash: 1, exposureBias: 0.7 }, { distortions: [{ position: R.camera.position.clone().add(R.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(5)), radius: 1.2, strength: 1 }] },
    ];
    R.fxOverride = phase < seq.length ? seq[phase] : null;
    R.enabled.ao = phase !== 8;
    R.enabled.bloom = phase !== 8;
    R.enabled.softDepth = phase !== 8;
    R.debugView = phase === 9 || phase === 10 ? 1 + (Math.floor(tick / 4) % 3) : 0;
    if (tick === 88) R.setGrade({ highlights: { gain: [1.1, 1.0, 0.85] } });
    st.passCalls.add(R.stats.passCalls);
  },
  until(ctx, t) { return t >= 95; },
  assert(ctx) {
    const R = ctx.render, st = ctx.__postTest;
    const checks = [];
    R.fxOverride = null; R.debugView = 0;
    Object.assign(R.enabled, { ao: true, bloom: true, softDepth: true });
    const progsTicks = R.renderer.info.programs.length;

    // 1. contract fields
    const fxKeys = ['damage', 'lowHealth', 'blink', 'ward', 'ads', 'flash', 'hitFlash', 'exposureBias', 'distortions', 'shake'];
    const sd = R.sceneDepth;
    const okFields = !!R.renderer && R.scene && R.scene.isScene && R.camera && R.camera.isPerspectiveCamera && R.viewmodel && R.viewmodel.scene && R.viewmodel.camera
      && fxKeys.every((k) => k in R.fx) && Array.isArray(R.fx.distortions) && typeof R.resize === 'function' && typeof R.render === 'function' && typeof R.prewarm === 'function'
      && R.width > 0 && R.height > 0;
    checks.push({ name: '계약: §3.render 필드·fx 키·features.damageVignette·sceneDepth(DepthTexture, RT 픽셀 크기)', pass: okFields && R.features && R.features.damageVignette === true && sd && sd.texture && sd.texture.isDepthTexture && sd.width === R.width && sd.height === R.height, detail: `${R.width}×${R.height}, depth ${sd && sd.texture ? sd.texture.type : '없음'}, features ${JSON.stringify(R.features)}` });

    // 2. HDR target / output convention / shadows
    const rt = R.pipeline.sceneRT;
    checks.push({ name: 'HDR 타깃: HalfFloat·MSAA·깊이 텍스처, 렌더러 출력 Linear·NoToneMapping(톤은 합성 패스), 그림자 PCFShadowMap', pass: rt.texture.type === THREE.HalfFloatType && rt.samples >= 2 && !!rt.depthTexture && R.renderer.outputColorSpace === THREE.LinearSRGBColorSpace && R.renderer.toneMapping === THREE.NoToneMapping && R.renderer.shadowMap.type === THREE.PCFShadowMap, detail: `type ${rt.texture.type} samples ${rt.samples} cs ${R.renderer.outputColorSpace} tm ${R.renderer.toneMapping} shadow ${R.renderer.shadowMap.type}` });

    // 3. pixel response of the screen fx (manual frames, same frame index → same grain)
    const base = grab(R, {});
    const dmg = grab(R, { damage: 1 });
    const low = grab(R, { lowHealth: 1 });
    const hit = grab(R, { hitFlash: 1 });
    const ward = grab(R, { ward: 0.6 });
    const ratio = (v, a, b) => v[a] / Math.max(v[b], 1e-3);
    const fxOk = base.finite && base.lumC > 0.03
      && ratio(dmg.e, 0, 1) > ratio(base.e, 0, 1) * 1.5
      && low.sat < base.sat * 0.8 && low.lumE < base.lumE
      && hit.lumC > base.lumC * 1.2
      && ratio(ward.e, 2, 0) > ratio(base.e, 2, 0) * 1.15;
    checks.push({ name: '화면 효과 픽셀: 피해→가장자리 붉게, 저체력→채도·가장자리 감소, 히트→과노출, 워드→가장자리 푸르게', pass: fxOk, detail: `lumC ${f3(base.lumC)} | dmg edge r/g ${f3(ratio(base.e, 0, 1))}→${f3(ratio(dmg.e, 0, 1))} | low sat ${f3(base.sat)}→${f3(low.sat)} | hit lumC ${f3(hit.lumC)} | ward edge b/r ${f3(ratio(base.e, 2, 0))}→${f3(ratio(ward.e, 2, 0))}` });

    // 4. distortion projection (front → 1 at screen centre, behind → culled)
    const cam = R.camera, dir = cam.getWorldDirection(new THREE.Vector3());
    const U = R.pipeline.materials.compMat.uniforms;
    grab(R, { distortions: [{ position: cam.position.clone().addScaledVector(dir, 6), radius: 1, strength: 1 }] });
    const nFront = U.uDistN.value, d0 = U.uDist.value[0].clone();
    grab(R, { distortions: [{ position: cam.position.clone().addScaledVector(dir, -6), radius: 1, strength: 1 }] });
    const nBack = U.uDistN.value;
    checks.push({ name: '왜곡 투영: 카메라 앞 구 → 화면 중앙 1개, 뒤쪽 구 → 제외', pass: nFront === 1 && Math.abs(d0.x - 0.5) < 0.02 && Math.abs(d0.y - 0.5) < 0.02 && d0.z > 0.02 && nBack === 0, detail: `front ${nFront} uv (${f3(d0.x)}, ${f3(d0.y)}) r ${f3(d0.z)} | back ${nBack}` });

    // 5. LUT tone curve shape
    const tf = makeTransform(R.grade);
    const o = [0, 0, 0];
    const Y = (x) => { tf([x, x, x], o); return 0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2]; };
    let mono = true, prev = -1;
    for (let k = -12; k <= 6; k += 0.25) { const y = Y(2 ** k); if (y < prev - 1e-4) mono = false; prev = y; }
    const y0 = Y(0), yMid = Y(0.18), yHi = Y(16);
    tf([0.004, 0.004, 0.004], o); const sh = o.slice();
    tf([1.5, 1.5, 1.5], o); const hl = o.slice();
    checks.push({ name: 'LUT 톤 곡선: 단조 증가·검정 0·18% 회색 중간톤·하이라이트 롤오프·그림자 차갑게/하이라이트 따뜻하게', pass: mono && y0 < 0.01 && yMid > 0.3 && yMid < 0.65 && yHi > 0.9 && yHi <= 1 && sh[2] > sh[0] && hl[0] > hl[2], detail: `0→${f3(y0)} 0.18→${f3(yMid)} 16→${f3(yHi)} shadow rgb ${sh.map(f3).join(',')} hi rgb ${hl.map(f3).join(',')}` });

    // 6. programs: nothing compiled after boot prewarm (ticks with fx / toggles / debug / re-bake, then manual frames)
    const progsEnd = R.renderer.info.programs.length;
    checks.push({ name: '프로그램: 부트 prewarm 이후 fx·패스 토글·디버그 뷰·LUT 재베이크·수동 프레임 동안 새 컴파일 0', pass: progsTicks === st.programs0 && progsEnd === st.programs0, detail: `boot ${st.programs0} → ticks ${progsTicks} → end ${progsEnd}` });

    // 7. pipeline draw calls
    const pc = [...st.passCalls].sort((a, b) => a - b);
    checks.push({ name: '패스 드로우 콜: AO 2 + 블룸 11 + 합성 1 (+뷰모델 복사 1) ≤ 15, AO/블룸 끄면 감소', pass: R.stats.passCalls === 15 && pc[pc.length - 1] <= 15 && pc[0] <= 2, detail: `now ${R.stats.passCalls}, seen ${pc.join(',')}` });

    R.setGrade(st.grade);
    return checks;
  },
}];
