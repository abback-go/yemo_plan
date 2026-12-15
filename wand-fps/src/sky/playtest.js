// OWNER: sky. API / contract playtest on the real castle (no rendering).
//  - sky_api: moon direction (unit, elevation, matches lighting's moon), no
//    lights added (R3), dome draw state, fog = horizon sky colour, per-zone
//    fog + terrain hidden in the halls, mood blend through mission events,
//    plateau heights (under the world's ground, gorge open, cliffs into fog).
import * as THREE from 'three';

const f3 = (x) => (typeof x === 'number' ? x.toFixed(3) : String(x));
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

function countLights(scene) {
  let n = 0;
  scene.traverse((o) => { if (o.isLight) n++; });
  return n;
}

export default [{
  name: 'sky_api',
  desc: '하늘 API: 달 방향(단위·고도·조명 달과 일치), 광원 추가 없음, 돔 드로우 상태, 안개색=지평선 하늘색, 구역별 안개·실내 지형 숨김, 임무 단계 분위기 블렌드, 고원 높이',
  maxTicks: 900,
  renderEvery: 0,
  setup(ctx) {
    ctx.flags.ai = false;
    const st = { lights: [countLights(ctx.render.scene)] };
    ctx.__skyTest = st;
    ctx.sky.setMood('night'); ctx.sky.snapMood();
    if (ctx.lighting) { ctx.lighting.setMood('night'); ctx.lighting.snapMood(); }
  },
  script(tick, s, ctx) {
    const S = ctx.sky;
    const st = ctx.__skyTest;
    s.clear();
    if (tick === 5) {
      const cam = { position: v3(4, 1.65, 18) };
      S.updateFog(cam);
      st.court = { ...S.fog, terrain: S.terrain ? S.terrain.visible : null };
      cam.position.set(0, 1.65, -60);
      S.updateFog(cam);
      st.lib = { ...S.fog, terrain: S.terrain ? S.terrain.visible : null };
      cam.position.set(0.8, 1.65, 49.5);
      S.updateFog(cam);
      st.bridge = { ...S.fog, terrain: S.terrain ? S.terrain.visible : null };
      S.snapMood();
      const H = S.skyColor(v3(1, 0, 0));
      st.nightHor = [H.r, H.g, H.b];
      const A = [0, 0, 0];
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const c = S.skyColor(v3(Math.cos(a), 0, Math.sin(a))); A[0] += c.r / 8; A[1] += c.g / 8; A[2] += c.b / 8; }
      st.meanHor = A;
    }
    if (tick === 20) {
      ctx.events.emit(ctx.EV.MISSION_STAGE, { id: 'escape' });
      st.lights.push(countLights(ctx.render.scene));
    }
    if (tick === 20 + 54) st.mid = S.moodState.alarm;            // 0.45 s into the blend
    if (tick === 20 + 480) {
      st.end = S.moodState.alarm;
      S.snapMood();
      const H = S.skyColor(v3(1, 0, 0));
      st.alarmHor = [H.r, H.g, H.b];
      st.alarmMood = S.mood;
    }
    if (tick === 520) {
      ctx.events.emit(ctx.EV.MISSION_STAGE, { id: 'defend' });
      S.snapMood();
      st.ritual = S.moodState.ritual;
      st.lights.push(countLights(ctx.render.scene));
    }
    if (tick === 530) { S.setMood('night'); S.snapMood(); st.lights.push(countLights(ctx.render.scene)); }
  },
  until(ctx, t) { return t >= 560; },
  assert(ctx) {
    const S = ctx.sky;
    const st = ctx.__skyTest;
    const scene = ctx.render.scene;
    const checks = [];
    const m = S.moonDirection;
    const el = THREE.MathUtils.radToDeg(Math.asin(m.y));
    let dot = null;
    const L = ctx.lighting;
    if (L && L.moon) {
      const d = L.moon.position.clone().sub(L.moon.target.position).normalize();
      dot = d.dot(m);
    }
    checks.push({ name: '달 방향: 단위 벡터·고도 30–50°·조명 달과 일치', pass: Math.abs(m.length() - 1) < 1e-4 && el > 30 && el < 50 && (dot === null || dot > 0.999), detail: `(${f3(m.x)}, ${f3(m.y)}, ${f3(m.z)}) el ${el.toFixed(1)}°, light·sky ${dot === null ? '조명 없음' : f3(dot)}` });
    checks.push({ name: '광원 수 불변 (하늘은 광원을 추가하지 않음)', pass: st.lights.every((n) => n === st.lights[0]), detail: st.lights.join(',') });
    const dm = S.dome;
    checks.push({ name: '돔: 원평면·깊이 쓰기 없음·마지막 불투명·안개 없음·배경 없음', pass: !!dm && dm.renderOrder >= 1e5 && dm.material.depthWrite === false && dm.material.fog === false && dm.frustumCulled === false && scene.background === null, detail: dm ? `order ${dm.renderOrder}, depthWrite ${dm.material.depthWrite}, fog ${dm.material.fog}` : '없음' });
    const fc = scene.fog ? scene.fog.color : null;
    const nh = st.nightHor || [0, 0, 0];
    const mh = st.meanHor || [0, 0, 0];
    checks.push({ name: '안개: FogExp2·명목 색 = 지평선 하늘색 평균 (셰이더는 방향별 skyBase)', pass: !!scene.fog && scene.fog.isFogExp2 && !!fc && Math.abs(fc.r - mh[0]) < 1e-3 && Math.abs(fc.g - mh[1]) < 1e-3 && Math.abs(fc.b - mh[2]) < 1e-3, detail: fc ? `fog ${f3(fc.r)},${f3(fc.g)},${f3(fc.b)} sky ${mh.map(f3).join(',')}` : '없음' });
    const c = st.court, lb = st.lib, br = st.bridge;
    checks.push({ name: '구역별 안개: 안뜰 야외 / 도서관 실내 연무 짙음·지형 숨김 / 다리 지형 보임', pass: c.zone === 'courtyard' && lb.zone === 'library' && lb.sigma > c.sigma && lb.indoor > 0.99 && c.indoor < 0.01 && lb.terrain === false && br.terrain === true && c.mist > 0.5 && lb.mist < 0.01, detail: `court σ${f3(c.sigma)} mist ${f3(c.mist)} | lib σ${f3(lb.sigma)} in ${f3(lb.indoor)} terrain ${lb.terrain} | bridge ${br.zone} terrain ${br.terrain}` });
    const ah = st.alarmHor || [0, 0, 1];
    checks.push({ name: '임무 단계 → 분위기: 탈출=경보 블렌드(0.45 s 중간, 4 s 수렴)·지평선 붉게, 방어=의식', pass: st.mid > 0.2 && st.mid < 0.8 && st.end > 0.95 && st.alarmMood === 'alarm' && ah[0] / ah[2] > (nh[0] / nh[2]) * 2 && st.ritual > 0.99, detail: `mid ${f3(st.mid)} end ${f3(st.end)} hor r/b night ${f3(nh[0] / nh[2])} alarm ${f3(ah[0] / ah[2])} ritual ${f3(st.ritual)}` });
    const hc = S.heightAt(0, 10), hg = S.heightAt(0, 45), hp = S.heightAt(-40, 110), hr = S.heightAt(0, 420);
    const T = S.stats;
    checks.push({ name: '고원: 안뜰 아래·다리 밑 협곡 열림·남쪽 고원·절벽 아래 안개바다', pass: hc !== null && hc <= 0 && hg < -20 && hp > -6 && hp < 25 && hr < -100 && T.terrainTriangles > 10000 && T.terrainTriangles < 150000 && T.trees > 200, detail: `courtyard ${f3(hc)} gorge ${f3(hg)} plateau ${f3(hp)} beyond ${f3(hr)} tris ${T.terrainTriangles} trees ${T.trees}` });
    return checks;
  },
}];
