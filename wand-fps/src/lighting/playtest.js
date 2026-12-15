// OWNER: lighting. API / budget playtest on the real castle (no rendering).
//  - lighting_api: fixed light count across mood changes and flash spam (R3),
//    flash pool envelope, mood blending, sampleAt warm/cool, boot products
//    (hero lights, baked grid, glass map, shafts, moon shadow, environment).
import * as THREE from 'three';

const f2 = (x) => (typeof x === 'number' ? x.toFixed(2) : String(x));
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

function countLights(scene) {
  let n = 0;
  scene.traverse((o) => { if (o.isLight) n++; });
  return n;
}

export default [{
  name: 'lighting_api',
  desc: '조명 API: 부팅 후 광원 수 고정(분위기 전환·섬광 남발), 섬광 풀 감쇠, 분위기 블렌드, sampleAt 따뜻/차가움, 부팅 산출물',
  maxTicks: 900,
  renderEvery: 0,
  setup(ctx) {
    ctx.flags.ai = false;
    const L = ctx.lighting;
    const st = { counts: [], flashPeak: 0, flashAfter: null, blendMid: null, blendEnd: null, ritualI: 0, steal: null };
    ctx.__lightingTest = st;
    st.base = countLights(ctx.render.scene);
    L.setMood('night');
    L.snapMood();
  },
  script(tick, s, ctx) {
    const L = ctx.lighting;
    const st = ctx.__lightingTest;
    s.clear();
    if (tick === 10) {
      // 20 flashes into a 6-light pool: must steal, never allocate
      for (let i = 0; i < 20; i++) L.flash(v3(i * 0.5, 1.5, 10), 0xffaa66, 6, 8, 0.2);
      st.flashPeak = Math.max(...L.pool.map((l) => l.intensity));
      st.counts.push(countLights(ctx.render.scene));
    }
    if (tick === 10 + 72) {   // 0.6 s later: every 0.2 s flash has decayed
      st.flashAfter = Math.max(...L.pool.map((l) => l.intensity));
    }
    if (tick === 120) { L.setMood('ritual'); st.counts.push(countLights(ctx.render.scene)); }
    if (tick === 120 + 54) st.blendMid = L.moodState.ritual;     // 0.45 s into the blend
    if (tick === 120 + 480) { st.blendEnd = L.moodState.ritual; st.ritualI = L.ritual.intensity; }
    if (tick === 610) { L.setMood('alarm'); L.snapMood(); st.alarmFire = L.moodState.fire.slice(); st.counts.push(countLights(ctx.render.scene)); }
    if (tick === 620) { L.setMood('night'); L.snapMood(); st.counts.push(countLights(ctx.render.scene)); }
  },
  until(ctx, t) { return t >= 700; },
  assert(ctx) {
    const L = ctx.lighting;
    const st = ctx.__lightingTest;
    const S = L.stats;
    const checks = [];
    const all = st.counts.concat([countLights(ctx.render.scene)]);
    checks.push({ name: '광원 수 고정 (16–24, 섬광·분위기 전환 후 불변)', pass: st.base >= 16 && st.base <= 24 && all.every((n) => n === st.base), detail: `boot ${st.base}, later ${all.join(',')}` });
    const shadowSpots = [];
    ctx.render.scene.traverse((o) => { if (o.isSpotLight && o.castShadow) shadowSpots.push(o.name); });
    checks.push({ name: '그림자 스포트 ≤ 2', pass: shadowSpots.length <= 2, detail: shadowSpots.join(',') });
    checks.push({ name: '섬광 풀: 즉시 점등 후 감쇠 소멸', pass: st.flashPeak > 3 && st.flashAfter === 0, detail: `peak ${f2(st.flashPeak)}, +0.6 s ${f2(st.flashAfter)}` });
    checks.push({ name: '분위기 블렌드 (0.45 s 중간값, 4 s 후 수렴)', pass: st.blendMid > 0.2 && st.blendMid < 0.8 && st.blendEnd > 0.95 && st.ritualI > 10, detail: `mid ${f2(st.blendMid)}, end ${f2(st.blendEnd)}, ritual ${f2(st.ritualI)} cd` });
    checks.push({ name: '경보 분위기: 불빛 붉게', pass: !!st.alarmFire && st.alarmFire[0] > st.alarmFire[2] * 1.5, detail: (st.alarmFire || []).map(f2).join(',') });
    // sampleAt: warm beside a courtyard brazier, cool moonlit courtyard, warm library
    const br = L.sampleAt(v3(4.6, 1.6, 22.0));
    const court = L.sampleAt(v3(4.0, 1.6, 18.0));   // moonlit south half of the courtyard
    const lib = L.sampleAt(v3(0, 1.6, -60));
    checks.push({ name: 'sampleAt: 화로 옆은 따뜻한 키', pass: br.key.r > br.key.b * 2 && br.keyIntensity > 0.5, detail: `key ${f2(br.key.r)},${f2(br.key.g)},${f2(br.key.b)} x${f2(br.keyIntensity)}` });
    checks.push({ name: 'sampleAt: 달빛 안뜰은 차가운 키·하늘 앰비언트', pass: court.key.b > court.key.r && court.ambient.b > court.ambient.r && court.skyVisibility > 0.4 && court.moonVisibility > 0.5, detail: `key ${f2(court.key.r)},${f2(court.key.b)} amb ${f2(court.ambient.r)},${f2(court.ambient.b)} sky ${f2(court.skyVisibility)} moon ${f2(court.moonVisibility)}` });
    checks.push({ name: 'sampleAt: 도서관 내부는 따뜻하고 하늘 가림', pass: lib.key.r > lib.key.b && lib.skyVisibility < 0.25, detail: `key ${f2(lib.key.r)},${f2(lib.key.b)} sky ${f2(lib.skyVisibility)}` });
    checks.push({ name: '부팅 산출물: 월드 앵커 사용·히어로 12·구운 조명·스테인드글라스 맵·광선', pass: L.usesWorldAnchors === true && S.heroLights === 12 && S.bakedFixtures > 50 && S.glassCovered > 0 && S.shafts > 0, detail: `hero ${S.heroLights}, baked ${S.bakedFixtures}, halos ${S.haloCount}, glass ${S.glassCovered}, shafts ${S.shafts}` });
    const ms = L.moon.shadow;
    checks.push({ name: '달 그림자: 성 전체 맞춤·바이어스', pass: L.moon.castShadow && ms.mapSize.x >= 2048 && ms.bias < 0 && ms.normalBias > 0 && S.moonShadow && S.moonShadow.extent[0] > 100, detail: JSON.stringify(S.moonShadow) });
    checks.push({ name: '환경맵(PMREM) 설정', pass: !!ctx.render.scene.environment && ctx.render.scene.environment === L.envMap, detail: L.envMap ? `PMREM ${L.envMap.isRenderTargetTexture ? 'RT' : 'texture'}` : '없음' });
    return checks;
  },
}];
