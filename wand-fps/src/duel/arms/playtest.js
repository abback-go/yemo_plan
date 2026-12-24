// OWNER: duel/arms. Measured facts of the grip and of the aim view (DUEL.md §0: neither fingers nor
// sleeve may enter the sight or cover the picture).
import * as THREE from 'three';
import { measureGrip } from './hands.js';
import { BLADE, BOW, SOLID } from './rapier.js';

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
      const outer = (rad * (BLADE.scopeRadius + 0.0062)) / BLADE.scopeRadius;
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
];
