// OWNER: core (physics). Physics playtests: ragdoll settling, query
// correctness for every primitive type, and broadphase scaling.
import * as THREE from 'three';
import { buildCourse, SPOTS } from '../player/course.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const f2 = (x) => (typeof x === 'number' ? x.toFixed(2) : String(x));

function ragdollScenario(name, desc, makeAt, opts = {}) {
  let rd = null, t0 = 0, minClear = Infinity, nan = false, settleT = null, maxStretch = 0, impacts = 0;
  return {
    name, desc, maxTicks: 600,
    setup(ctx) {
      buildCourse(ctx);
      ctx.flags.ai = false;
      ctx.player.teleport(SPOTS.ragdoll.clone().add(v3(0, 0, 8)), 0, 0);
      ctx.events.on('physics:impact', () => impacts++);
      const at = makeAt();
      const def = ctx.physics.humanoidRagdollDef({ position: at, yaw: opts.yaw || 0.4, velocity: opts.velocity || v3(0, 0, 0), impulse: opts.impulse ? { point: at.clone().add(opts.impulse.at), vector: opts.impulse.vec } : undefined });
      rd = ctx.physics.createRagdoll(def);
      t0 = ctx.time.t;
    },
    script(tick, s, ctx) {
      if (!rd) return;
      for (const p of rd.particles) {
        if (!Number.isFinite(p.position.x + p.position.y + p.position.z)) nan = true;
        const floor = opts.floorAt ? opts.floorAt(p.position) : 0;
        minClear = Math.min(minClear, p.position.y - floor - p.radius);
      }
      for (const c of rd.constraints) {
        if (c.min !== null) continue;
        const d = rd.particles[c.a].position.distanceTo(rd.particles[c.b].position);
        maxStretch = Math.max(maxStretch, Math.abs(d - c.rest) / c.rest);
      }
      if (rd.asleep && settleT === null) settleT = ctx.time.t - t0;
    },
    assert() {
      const head = rd && rd.particle('head');
      return [
        { name: '랙돌 생성', pass: !!rd, detail: rd ? `${rd.particles.length} particles / ${rd.constraints.length} constraints` : 'null' },
        { name: '4 s 안에 정지(sleep)', pass: settleT !== null && settleT <= 4, detail: settleT === null ? '정지 안 함' : `${f2(settleT)} s` },
        { name: '바닥 위에 유지 (관통 ≤ 3 cm)', pass: minClear > -0.03, detail: `최소 여유 ${f2(minClear * 100)} cm` },
        { name: 'NaN 없음', pass: !nan, detail: String(!nan) },
        { name: '뼈 길이 유지(늘어남 ≤ 12%)', pass: maxStretch <= 0.12, detail: `${(maxStretch * 100).toFixed(1)}%` },
        { name: '머리가 바닥 근처로 쓰러짐', pass: head && head.position.y < (opts.headMax ?? 0.6), detail: head ? `head y=${f2(head.position.y)}` : '' },
        { name: '충돌 이벤트(physics:impact)', pass: impacts >= 1, detail: `${impacts}건` },
      ];
    },
  };
}

function queriesScenario() {
  const checks = [];
  return {
    name: 'physics_queries', desc: 'raycast / sphereCast / overlapSphere / lineOfSight / setEnabled — 상자·OBB·메시·히트박스', maxTicks: 4,
    setup(ctx) {
      const P = ctx.physics;
      const base = v3(900, 0, 900);
      const ok = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail: String(detail) });
      // statics
      const box = P.addBox(base.clone().add(v3(-1, 0, -6)), base.clone().add(v3(1, 2, -5)), 'stone');
      const q = new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), Math.PI / 4);
      const obb = P.addOrientedBox(base.clone().add(v3(6, 1, -5.5)), v3(1, 1, 0.25), q, 'wood');
      const tri = new THREE.PlaneGeometry(2, 2); // facing +Z
      const m = new THREE.Matrix4().makeTranslation(base.x - 6, base.y + 1, base.z - 5.5);
      const mesh = P.addMesh(tri, m, 'glass');
      const fwd = v3(0, 0, -1);
      let h = P.raycast(base.clone().add(v3(0, 1, 0)), fwd, 50, { hitboxes: false });
      ok('ray → AABB', h && h.static === box && Math.abs(h.distance - 5) < 1e-6 && h.normal.z > 0.99 && h.surface === 'stone', h && `${f2(h.distance)} ${h.surface}`);
      h = P.raycast(base.clone().add(v3(6, 1, 0)), fwd, 50, { hitboxes: false });
      const expect = 5.5 - 0.25 * Math.SQRT2;
      ok('ray → OBB(45°)', h && h.static === obb && Math.abs(h.distance - expect) < 1e-4 && h.surface === 'wood', h && `${f2(h.distance)} vs ${f2(expect)}`);
      h = P.raycast(base.clone().add(v3(-6, 1, 0)), fwd, 50, { hitboxes: false });
      ok('ray → 삼각형 메시', h && h.static === mesh && Math.abs(h.distance - 5.5) < 1e-6 && h.normal.z > 0.99, h && f2(h.distance));
      h = P.raycast(base.clone().add(v3(-6, 1, -8)), v3(0, 0, 1), 50, { hitboxes: false });
      ok('ray → 메시 뒷면(양면)', h && Math.abs(h.distance - 2.5) < 1e-6 && h.normal.z < -0.99, h && f2(h.distance));
      h = P.sphereCast(base.clone().add(v3(0, 1, 0)), fwd, 0.3, 50, { hitboxes: false });
      ok('sphereCast → AABB 면', h && Math.abs(h.distance - 4.7) < 1e-3, h && f2(h.distance));
      h = P.sphereCast(base.clone().add(v3(1.2, 2.2, 0)), fwd, 0.3, 50, { hitboxes: false });
      const edgeExpect = 5 - Math.sqrt(0.09 - 0.2 * 0.2 - 0.2 * 0.2 > 0 ? 0.09 - 0.08 : 0);
      ok('sphereCast → AABB 모서리(둥근 판정)', h && Math.abs(h.distance - edgeExpect) < 2e-3, h && `${f2(h.distance)} vs ${f2(edgeExpect)}`);
      h = P.sphereCast(base.clone().add(v3(-6, 1, 0)), fwd, 0.25, 50, { hitboxes: false });
      ok('sphereCast → 메시', h && Math.abs(h.distance - 5.25) < 2e-3, h && f2(h.distance));
      // hitboxes: sphere on an Object3D + capsule
      const actorA = { team: 'enemy', alive: true, name: 'A' }, actorB = { team: 'enemy', alive: true, name: 'B' };
      const obj = new THREE.Object3D(); obj.position.copy(base).add(v3(0, 1.5, 3)); obj.updateMatrixWorld(true);
      P.addHitbox({ actor: actorA, part: 'head', object: obj, radius: 0.2, offset: v3(0, 0.1, 0) });
      const capObj = new THREE.Object3D(); capObj.position.copy(base).add(v3(3, 1, 3)); capObj.updateMatrixWorld(true);
      P.addHitbox({ actor: actorB, part: 'body', object: capObj, radius: 0.3, height: 1.8 });
      h = P.raycast(base.clone().add(v3(0, 1.6, 8)), fwd, 50);
      ok('ray → 구 히트박스(offset)', h && h.actor === actorA && h.part === 'head' && Math.abs(h.distance - 4.8) < 1e-4, h && `${h.part} ${f2(h.distance)}`);
      h = P.raycast(base.clone().add(v3(3, 1.5, 8)), fwd, 50);
      ok('ray → 캡슐 히트박스', h && h.actor === actorB && Math.abs(h.distance - 4.7) < 1e-4, h && f2(h.distance));
      h = P.raycast(base.clone().add(v3(3, 1.7, 8)), fwd, 50, { team: 'enemy' });
      ok('team 필터(아군 무시)', h && h.static === box ? true : !h || !h.actor, h && (h.actor ? 'actor' : 'static'));
      h = P.raycast(base.clone().add(v3(3, 1.7, 8)), fwd, 50, { ignore: actorB });
      ok('ignore 필터', !h || h.actor !== actorB, h && (h.actor ? h.actor.name : 'static'));
      h = P.sphereCast(base.clone().add(v3(2.5, 1, 8)), fwd, 0.25, 50);
      ok('sphereCast → 캡슐 히트박스', h && h.actor === actorB, h && (h.actor ? h.actor.name : 'none'));
      const ov = P.overlapSphere(base.clone().add(v3(1.5, 1.4, 3)), 1.4);
      ok('overlapSphere → 두 액터', ov.length === 2 && ov.includes(actorA) && ov.includes(actorB), ov.map((a) => a.name).join(','));
      ok('overlapSphere team 필터', P.overlapSphere(base.clone().add(v3(1.5, 1.4, 3)), 1.4, { team: 'enemy' }).length === 0);
      actorA.alive = false;
      ok('죽은 액터 무시', !P.overlapSphere(obj.position, 0.1).includes(actorA));
      // line of sight + setEnabled (door)
      const a = base.clone().add(v3(0, 1, 0)), b = base.clone().add(v3(0, 1, -10));
      ok('lineOfSight 차단', P.lineOfSight(a, b) === false);
      P.setEnabled(box, false);
      ok('setEnabled(false) → 통과', P.lineOfSight(a, b) === true);
      P.setEnabled(box, true);
      ok('setEnabled(true) → 다시 차단', P.lineOfSight(a, b) === false);
      P.removeStatic(box);
      ok('removeStatic → 통과', P.lineOfSight(a, b) === true);
      // capsule tests
      ok('testCapsule 겹침', P.testCapsule(base.clone().add(v3(6, 0, -5.5)), 0.3, 1.8) === true);
      ok('testCapsule 빈 공간', P.testCapsule(base.clone().add(v3(0, 0.01, 10)), 0.3, 1.8) === false);
      // addObjectColliders (props convention)
      const prop = new THREE.Group(); prop.position.copy(base).add(v3(12, 0, -5)); prop.rotation.y = 0.5;
      prop.userData.colliders = [{ center: [0, 0.5, 0], size: [1, 1, 2], surface: 'wood' }];
      prop.updateMatrixWorld(true);
      const cs = P.addObjectColliders(prop);
      h = P.raycast(base.clone().add(v3(12, 0.5, 0)), fwd, 50, { hitboxes: false });
      ok('addObjectColliders (userData.colliders)', cs.length === 1 && h && h.surface === 'wood', h && f2(h.distance));
    },
    assert() { return checks; },
  };
}

function scaleScenario() {
  const out = {};
  return {
    name: 'physics_scale', desc: '상자 400개 + 삼각형 32k 브로드페이즈: 쿼리당 좁은 판정 수 제한', maxTicks: 2,
    setup(ctx) {
      const P = ctx.physics, rng = ctx.rng('physics:test');
      const base = v3(-900, 0, -900);
      // 32 768-triangle terrain mesh (128 x 128 quads) with gentle waves
      const g = new THREE.PlaneGeometry(128, 128, 128, 128);
      g.rotateX(-Math.PI / 2);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setY(i, Math.sin(pos.getX(i) * 0.2) * 0.3 + Math.cos(pos.getZ(i) * 0.15) * 0.3);
      P.addMesh(g, new THREE.Matrix4().makeTranslation(base.x, base.y, base.z), 'grass');
      for (let i = 0; i < 400; i++) {
        const x = base.x + rng.float(-60, 60), z = base.z + rng.float(-60, 60), s = rng.float(0.3, 2);
        P.addBox(v3(x - s, 0, z - s), v3(x + s, rng.float(0.5, 6), z + s), 'stone');
      }
      const st = P.stats;
      const n0 = st.narrow;
      let hits = 0, downOk = 0;
      for (let i = 0; i < 2000; i++) {
        const o = v3(base.x + rng.float(-60, 60), rng.float(0.5, 4), base.z + rng.float(-60, 60));
        const d = v3(rng.float(-1, 1), rng.float(-0.4, 0.2), rng.float(-1, 1));
        if (P.raycast(o, d, 80, { hitboxes: false })) hits++;
      }
      out.rayNarrow = (st.narrow - n0) / 2000;
      for (let i = 0; i < 300; i++) {
        const o = v3(base.x + rng.float(-60, 60), 10, base.z + rng.float(-60, 60));
        const h = P.raycast(o, v3(0, -1, 0), 20, { hitboxes: false });
        if (h) downOk++;
      }
      const n1 = st.narrow;
      for (let i = 0; i < 500; i++) {
        const o = v3(base.x + rng.float(-60, 60), rng.float(0.5, 3), base.z + rng.float(-60, 60));
        P.sphereCast(o, v3(rng.float(-1, 1), 0, rng.float(-1, 1)), 0.3, 20, { hitboxes: false });
      }
      out.sphereNarrow = (st.narrow - n1) / 500;
      const n2 = st.narrow;
      let fell = 0;
      for (let i = 0; i < 300; i++) {
        const o = v3(base.x + rng.float(-60, 60), 1.5, base.z + rng.float(-60, 60));
        const r = P.moveCapsule(o, 0.34, 1.8, v3(rng.float(-0.1, 0.1), -0.05, rng.float(-0.1, 0.1)), { stepHeight: 0.45, snap: 0.45 });
        if (r.position.y < -1) fell++;
      }
      out.moveNarrow = (st.narrow - n2) / 300;
      out.hits = hits; out.downOk = downOk; out.fell = fell;
    },
    assert() {
      return [
        { name: 'raycast 평균 좁은 판정 < 80', pass: out.rayNarrow < 80, detail: f2(out.rayNarrow) },
        { name: 'sphereCast 평균 좁은 판정 < 400', pass: out.sphereNarrow < 400, detail: f2(out.sphereNarrow) },
        { name: 'moveCapsule 평균 좁은 판정 < 1500', pass: out.moveNarrow < 1500, detail: f2(out.moveNarrow) },
        { name: '수직 레이 전부 지형 적중', pass: out.downOk === 300, detail: `${out.downOk}/300` },
        { name: '캡슐 지형 관통 없음', pass: out.fell === 0, detail: `${out.fell}` },
      ];
    },
  };
}

export default [
  ragdollScenario('physics_ragdoll_settle', '휴머노이드 랙돌: 1.5 m 낙하 + 측면 충격 → 4 s 내 정지, 바닥 위 유지',
    () => SPOTS.ragdoll.clone().add(v3(0, 1.5, 0)), { impulse: { at: v3(0, 1.4, 0), vec: v3(140, 60, -60) } }),
  ragdollScenario('physics_ragdoll_stairs', '휴머노이드 랙돌: 계단 위 쓰러짐(상자 계단 위), 정지',
    () => new THREE.Vector3(613, 1.62, -10.2), {
      yaw: 3.0, impulse: { at: v3(0, 1.5, 0), vec: v3(0, 20, -120) }, headMax: 1.9,
      floorAt: (p) => (p.x > 611.5 && p.x < 614.5 && p.z < -4 && p.z > -12) ? -10 : 0,
    }),
  queriesScenario(),
  scaleScenario(),
];
