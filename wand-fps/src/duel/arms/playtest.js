// OWNER: duel/arms. Measured facts of the grip and of the aim view (DUEL.md §0: neither fingers nor
// sleeve may enter the sight or cover the picture).
import * as THREE from 'three';
import { measureGrip } from './hands.js';
import { BLADE, BOW, SOLID } from './rapier.js';
import { deepen } from './index.js';
import { MOVES, TINT } from '../moves.js';
import { DEV } from '../events.js';

const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const V = () => new THREE.Vector3();
let R = {};

/** Every vertex of a (skinned) mesh in world space. */
function* skin(mesh, out = V()) {
  const P = mesh.geometry.attributes.position;
  mesh.updateMatrixWorld(true);
  for (let i = 0; i < P.count; i++) {
    out.fromBufferAttribute(P, i);
    if (mesh.isSkinnedMesh) mesh.applyBoneTransform(i, out);
    yield out.applyMatrix4(mesh.matrixWorld);
  }
}
/** How deep (m) a point lies in a turned solid: rows { z, r, ry } from the tip side back. */
function inside(rows, p) {
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1]; if (p.z > a.z || p.z < b.z || a.z === b.z) continue;
    const t = (a.z - p.z) / (a.z - b.z), rx = a.r + (b.r - a.r) * t, k = (a.ry ?? 1) + ((b.ry ?? 1) - (a.ry ?? 1)) * t;
    return (1 - Math.hypot(p.x / rx, p.y / (rx * k))) * rx * k;
  }
  return 0;
}
/** Deepest reach (mm) of the hand into the solid parts of the hilt behind and beside the handle. */
function hiltPenetration(A) {
  const inv = A.rapier.group.matrixWorld.clone().invert(), bow = BOW.getSpacedPoints(80), d = { pommel: 0, guard: 0, bow: 0 };
  for (const p of skin(A.hands.right.mesh)) {
    p.applyMatrix4(inv);
    d.pommel = Math.max(d.pommel, inside(SOLID.collar, p), inside(SOLID.pommel, p)); d.guard = Math.max(d.guard, inside(SOLID.guard, p));
    for (const b of bow) { const q = p.distanceTo(b); if (q < 0.0026) d.bow = Math.max(d.bow, 0.0026 - q); }
  }
  for (const k in d) d[k] = +(d[k] * 1000).toFixed(2);
  return d;
}

export default [
  {
    name: 'duel_grip_contact',
    desc: '레이피어를 쥔 손: 모든 손가락이 손잡이에 닿고(틈 2 mm 이하) 파고들지 않는다(1.5 mm 이하). 역수도 같다. 폼멜·가드·너클 보와 겹치지 않는다',
    maxTicks: 400,
    setup(ctx) { ctx.duel.start({ ready: 99, foe: false }); R = { t0: ctx.time.tick }; },
    until(ctx) { return ctx.time.tick - R.t0 > 60; },
    assert(ctx) {
      const A = ctx.duel.arms, G = A.grip, out = [];
      const pose = ctx.duel.motion.pose, keep = pose.R.flip, fingers = pose.R.fingers;
      for (const [label, flip, f] of [['정수', 0, 'grip'], ['역수', 1, 'gripReverse']]) {
        pose.R.flip = flip; pose.R.fingers = A.POSES[f];
        A.apply(pose); A.rig.updateMatrixWorld(true);
        // where the handle really is in the hand, from the drawn transforms
        const inv = A.hands.right.mesh.matrixWorld.clone().invert().multiply(A.rapier.group.matrixWorld);
        const C = V().applyMatrix4(inv), d = new THREE.Vector3(0, 0, -1).transformDirection(inv);
        const m = measureGrip(A.hands.right, C, d, G.rc), gap = Math.max(m.palmGap, ...m.digits.map((x) => x.gap)), pen = Math.max(m.palmPen, ...m.digits.map((x) => x.pen));
        const digits = m.digits.map((x) => `${x.name} ${x.gap}/${x.pen}`).join(', ');
        out.push(ok(`${label}: 틈 2 mm 이하`, gap <= 2, `${gap.toFixed(2)} mm (틈/침투: 손바닥 ${m.palmGap}/${m.palmPen}, ${digits})`));
        out.push(ok(`${label}: 침투 1.5 mm 이하`, pen <= 1.5, `${pen.toFixed(2)} mm`));
        const h = hiltPenetration(A);
        out.push(ok(`${label}: 폼멜·가드·너클 보와 겹침 1.5 mm 이하`, Math.max(h.pommel, h.guard, h.bow) <= 1.5, JSON.stringify(h)));
      }
      pose.R.flip = keep; pose.R.fingers = fingers;
      let tris = 0, calls = 0; A.rig.traverse((o) => { if (o.isMesh) { calls++; tris += (o.geometry.index || o.geometry.attributes.position).count / 3; } });
      out.push(ok('검과 두 팔: 삼각형 90,000 이하, 드로 콜 12 이하', tris <= 90000 && calls <= 12, `${tris}, ${calls}`));
      return out;
    },
  },
  {
    name: 'duel_sight_clear',
    desc: '별창 조준 자세: 고리 안지름 13도 이상, 고리 안에 손·소매·가드 없음, 오른팔은 고리 아래와 오른쪽 아래에만, 왼팔은 화면 아래에만',
    maxTicks: 600,
    setup(ctx) { ctx.duel.start({ ready: 99, foe: false }); R = { t0: ctx.time.tick, open: Infinity }; },
    script(tick, s, ctx) { s.clear(); s.hold('d_aim', ctx.time.tick - R.t0 > 40); },
    until(ctx) { return ctx.time.tick - R.t0 > 200; },
    assert(ctx) {
      const A = ctx.duel.arms;
      // the sword stands exactly where arms.AIM asks for it; everything else is the live pose
      A.lookdev = (pose) => ({ ...pose, R: { ...pose.R, p: A.AIM.p, q: A.AIM.q } });
      A.apply(ctx.duel.motion.pose); A.rig.updateMatrixWorld(true);
      const cam = ctx.render.viewmodel.camera, aspect = 16 / 9;
      cam.updateMatrixWorld();
      const t = Math.tan((cam.fov * Math.PI) / 360), inv = cam.matrixWorld.clone().invert();
      /** Screen position: x -aspect..aspect, y -1..1 (half heights), null behind the eye. */
      const project = (p) => { const v = p.clone().applyMatrix4(inv); return v.z > -0.012 ? null : { x: v.x / -v.z / t, y: v.y / -v.z / t, d: -v.z }; };
      const centre = BLADE.scopeCenter.clone().applyMatrix4(A.rapier.group.matrixWorld);
      const c = project(centre), edge = project(centre.clone().add(new THREE.Vector3(BLADE.scopeRadius, 0, 0).applyQuaternion(cam.quaternion)));
      const rad = Math.hypot(edge.x - c.x, edge.y - c.y), deg = (2 * Math.atan((BLADE.scopeRadius) / c.d) * 180) / Math.PI;
      const box = () => ({ x0: 9, x1: -9, y0: 9, y1: -9, inside: 0 });
      const scan = (meshes, filter) => {
        const b = box();
        for (const m of meshes) { let i = -1; for (const p of skin(m)) {
          i++; if (filter && !filter(i)) continue;
          const s = project(p); if (!s || Math.abs(s.x) > aspect || Math.abs(s.y) > 1) continue;
          b.x0 = Math.min(b.x0, s.x); b.x1 = Math.max(b.x1, s.x); b.y0 = Math.min(b.y0, s.y); b.y1 = Math.max(b.y1, s.y);
          if (Math.hypot(s.x - c.x, s.y - c.y) < rad) b.inside++;
        } }
        return b;
      };
      const right = scan([A.hands.right.mesh, A.sleeves.right]), left = scan([A.hands.left.mesh, A.sleeves.left]);
      const si = A.rapier.mesh.geometry.attributes.skinIndex, P = A.rapier.mesh.geometry.attributes.position;
      const onBlade = (i) => si.getX(i) === 0 && P.getZ(i) < -0.13, hilt = scan([A.rapier.mesh], (i) => si.getX(i) === 0 && !onBlade(i));
      // the blade runs out toward the target: a needle in the foot of the sight (its runes must be seen while charging)
      const blade = scan([A.rapier.mesh], onBlade), needle = Math.atan((c.y - blade.y1) * t) * 57.3;
      const f = (b) => `x ${b.x0.toFixed(2)}..${b.x1.toFixed(2)}, y ${b.y0.toFixed(2)}..${b.y1.toFixed(2)}`;
      const outer = (rad * BLADE.scopeOuter) / BLADE.scopeRadius;
      return [
        ok('조준 완성', ctx.duel.act.id === 'lance_aim' && ctx.duel.act.aim01 > 0.99, `${ctx.duel.act.id} ${ctx.duel.act.aim01}`),
        ok('고리가 조준점에 있다(중심 오차 0.3도 이하)', Math.atan(Math.hypot(c.x, c.y) * t) * 57.3 < 0.3, `${(Math.atan(Math.hypot(c.x, c.y) * t) * 57.3).toFixed(2)}도`),
        ok('고리 안쪽이 13도 이상', deg >= 13, `${deg.toFixed(2)}도, 눈에서 ${(c.d * 1000).toFixed(0)} mm`),
        ok('고리 안에 오른손·소매 없음', right.inside === 0, `${right.inside}점`),
        ok('고리 안에 왼손·소매 없음', left.inside === 0, `${left.inside}점`),
        ok('고리 안에 가드 없음', hilt.inside === 0, `${hilt.inside}점`),
        ok('검신은 조준점에서 3.5도 넘게 아래에 머문다', needle > 3.5, `${needle.toFixed(2)}도 아래`),
        ok('오른팔은 화면 위 절반에 없다', right.y1 < 0, f(right)),
        ok('오른팔은 화면 왼쪽 40%에 없다(주먹은 고리 바로 아래까지만)', right.x0 > -0.2 * aspect, `${f(right)}, 한계 ${(-0.2 * aspect).toFixed(2)}`),
        ok('왼팔은 화면 아래 1/4, 고리보다 왼쪽에만', left.y1 < -0.5 && left.x1 < c.x - outer, f(left)),
      ];
    },
  },
  {
    name: 'duel_rune_steps',
    desc: '별창 충전: 단계마다 룬이 정확히 하나씩, 켜진 프레임에 번쩍이고 0.1초 안에 가라앉는다. 가득 차면 일곱이 한 번 맥동하고 고리가 조였다 돌아온다',
    maxTicks: 900,
    setup(ctx) { ctx.duel.start({ ready: 99, foe: false }); R = { t0: ctx.time.tick, wrong: 0, seen: new Set(), flare: 0, after: 0, pulse: 0, tight: 0, order: 0, last: {} }; },
    script(tick, s, ctx) { const n = ctx.time.tick - R.t0; s.clear(); s.hold('d_aim', n > 10); s.hold('d_attack', n > 60); },
    until(ctx) {
      const D = ctx.duel, U = D.arms.rapier.metal.U, act = D.act, n = ctx.time.tick - R.t0;
      if (act.id === 'lance_aim' && act.charge > 0) {
        const step = Math.floor(act.charge * MOVES.lance_aim.pips + 1e-6), on = U.uRune.value.map((v) => v.x);
        const frame = ctx.time.frame;
        if (frame !== R.frame) {
          R.frame = frame;
          // the picture is one frame old at most: the count belongs to this step or, at the change, to the one before
          const lit = on.filter((x) => x > 0.99).length;
          if (lit !== step && lit !== R.step) R.wrong++;
          for (let k = 0; k < on.length; k++) if (on[k] > 0.99 !== k < lit) R.order++;
          if (lit > (R.lit || 0)) { R.flare = Math.min(R.flare || 9, U.uRune.value[lit - 1].y); R.at = n; }
          if (n - R.at >= 12 && lit) R.after = Math.max(R.after, U.uRune.value[lit - 1].y);
          R.lit = lit; R.step = step; R.seen.add(lit); R.pulse = Math.max(R.pulse, U.uPulse.value);
        }
      }
      return n > 330;
    },
    assert() {
      return [
        ok('0에서 7까지 모든 단계가 보인다', R.seen.size === BLADE.runes + 1, [...R.seen].join(' ')),
        ok('켜진 수 = 단계', R.wrong === 0, `어긋난 프레임 ${R.wrong}`),
        ok('밑동에서 끝으로 차례대로', R.order === 0, `${R.order}`),
        ok('켜지는 프레임에 번쩍인다', R.flare > 0.7, R.flare.toFixed(2)),
        ok('0.1초 뒤에는 고른 빛', R.after < 0.05, R.after.toFixed(2)),
        ok('가득 차면 한 번 맥동', R.pulse > 0.8, R.pulse.toFixed(2)),
      ];
    },
  },
  {
    name: 'duel_sight_fold',
    desc: '조준 중 순보: 십자선은 첫 프레임에 사라지고 고리는 50 ms 안에 가드로 접힌다. 다시 조준하면 250 ms 안에 펼쳐진다',
    maxTicks: 900,
    setup(ctx) { ctx.duel.start({ ready: 99, foe: false }); R = { t0: ctx.time.tick }; },
    script(tick, s, ctx) { const n = ctx.time.tick - R.t0; s.clear(); s.hold('d_aim', (n > 10 && n < 80) || n > 200); if (n === 80) s.tap('d_dash'); },
    until(ctx) {
      const D = ctx.duel, A = D.arms, n = ctx.time.tick - R.t0, open = A.rapier.scope01, light = A.rapier.light.visible, ms = (n0) => ((n - n0) * 1000) / 120;
      if (n === 78) R.ready = open >= 0.995 && light;
      if (D.act.id === 'dash' && R.dash === undefined) R.dash = n;
      if (R.dash !== undefined && n < 200) {
        if (R.dark === undefined && !light) R.dark = ms(R.dash);
        if (R.shut === undefined && open < 0.02) R.shut = ms(R.dash);
      }
      if (n > 200 && D.act.id === 'lance_aim' && R.again === undefined) R.again = n;
      if (R.again !== undefined && R.open === undefined && open >= 0.995) R.open = ms(R.again);
      return n > 280;
    },
    assert() {
      return [
        ok('조준 완성에서 시작', R.ready),
        ok('십자선이 첫 프레임에 사라진다(16.7 ms 이하)', R.dark <= 16.7, `${(+R.dark).toFixed(1)} ms`),
        ok('고리가 50 ms 안에 접힌다', R.shut <= 50.1, `${(+R.shut).toFixed(1)} ms`),
        ok('다시 펼치기 250 ms 이하', R.open <= 250, `${(+R.open).toFixed(1)} ms`),
      ];
    },
  },
  {
    name: 'duel_light_on_hands',
    desc: '완벽한 쳐내기의 빛이 두 손에 호박색으로 닿고 0.12초쯤에 식는다. 주문의 룬 색은 저마다의 색상 범위에 있다',
    maxTicks: 400,
    setup(ctx) { ctx.duel.start({ ready: 99, foe: false }); R = { t0: ctx.time.tick, log: [] }; },
    until(ctx) {
      const n = ctx.time.tick - R.t0, tip = ctx.render.viewmodel.scene.getObjectByName('vm:tip'), left = ctx.render.viewmodel.scene.getObjectByName('duel:vm:left');
      if (n >= 60 && n <= 100) R.log.push({ n, tip: tip.color.toArray(), left: left.color.toArray() });
      if (n === 63) ctx.events.emit(DEV.PARRY, { perfect: true, position: V(), direction: new THREE.Vector3(0, 0, 1), source: 'melee', attack: 'test' });
      return n > 100;
    },
    assert() {
      const hot = (k) => R.log.reduce((a, b) => (b[k][0] > a[k][0] ? b : a)), at = (k, n) => R.log.find((x) => x.n >= n)[k], base = R.log[0];
      const out = [];
      for (const [k, name] of [['tip', '오른손'], ['left', '왼손']]) {
        const h = hot(k), late = at(k, h.n + 16);
        out.push(ok(`${name}: 첫 두 프레임 안에 켜진다`, h.n - 63 <= 4, `${h.n - 63}틱`));
        out.push(ok(`${name}: 호박색(R > G > B)`, h[k][0] > h[k][1] && h[k][1] > 2 * h[k][2], h[k].map((x) => x.toFixed(2)).join(' ')));
        out.push(ok(`${name}: 0.13초 뒤 1/4 이하`, late[0] - base[k][0] < 0.25 * (h[k][0] - base[k][0]), `${h[k][0].toFixed(2)} → ${late[0].toFixed(2)}`));
      }
      const c = new THREE.Color();
      for (const [id, lo, hi] of [['dash', 245, 285], ['parry', 30, 55], ['tetherR', 25, 50], ['lance', 200, 225], ['steel', 200, 225]]) {
        const v = TINT[id]; deepen(c.setRGB(v[0] ?? v.x, v[1] ?? v.y, v[2] ?? v.z), c); c.convertLinearToSRGB();
        const M = Math.max(c.r, c.g, c.b), m = Math.min(c.r, c.g, c.b);
        const mx = M, d = mx - m, h = d === 0 ? 0 : (mx === c.r ? ((c.g - c.b) / d + 6) % 6 : mx === c.g ? (c.b - c.r) / d + 2 : (c.r - c.g) / d + 4) * 60;
        out.push(ok(`룬 색 ${id}: 색상 ${lo}..${hi}도, 채도 0.35 이상`, h >= lo && h <= hi && d / mx >= 0.35, `${h.toFixed(0)}도 ${(d / mx).toFixed(2)}`));
      }
      return out;
    },
  },
];
