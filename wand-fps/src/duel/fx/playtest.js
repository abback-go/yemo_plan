// OWNER: duel/fx. The effects start on the tick of the blow, stay inside their pools and draw budget,
// compile nothing late, and never hide the middle of the screen for long (DUEL.md D6).
import * as THREE from 'three';
import { DEV } from '../events.js';
import { KIND } from './shaders.js';

const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const at = (ctx, dist) => {
  const p = ctx.player, q = p.position.clone(); q.x -= Math.sin(p.yaw) * dist; q.z -= Math.cos(p.yaw) * dist;
  return { position: ctx.duel.arena.clamp(q), yaw: p.yaw + Math.PI };
};
const start = (ctx, dist, o = {}) => ctx.duel.start({ ready: 0, foeAt: dist ? at(ctx, dist) : null, foe: dist ? 'idle' : false, ...o });
const blow = (ctx, source = 'melee') => {
  const P = ctx.player, e = ctx.duel.foe.enemy, d = P.position.clone().sub(e.position).setY(0).normalize();
  return ctx.duel.combat.receive({ attack: 'combo', source, amount: 14, position: P.eye.clone().addScaledVector(d, -0.6), direction: d, attacker: e });
};
let R = {};

/**
 * Share of the disc of 6 degrees around the aim that a batch covers "opaquely" this frame, on a grid:
 * additive light hides something once it adds more than `lim` to the picture (linear, exposure 1).
 */
const GRID = 9;
function coverage(batch, cam, worldFov, lim = 0.55, deg = 6) {
  const D13 = batch.data, n = batch.n, q = [V(), V(), V(), V()], m = cam.matrixWorldInverse, sum = new Float32Array(GRID * GRID);
  const half = (f) => Math.tan(f * Math.PI / 360), tan6 = Math.tan(deg * Math.PI / 180) * half(cam.fov) / half(worldFov);      // same disc on screen for both cameras
  for (let i = 0; i < n; i++) {
    let behind = false;
    for (let k = 0; k < 4; k++) { const j = (i * 4 + k) * 13; q[k].set(D13[j], D13[j + 1], D13[j + 2]).applyMatrix4(m); if (q[k].z > -0.05) { behind = true; break; } q[k].set(q[k].x / -q[k].z, q[k].y / -q[k].z, 0); }
    if (behind) continue;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of q) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    if (x0 > tan6 || x1 < -tan6 || y0 > tan6 || y1 < -tan6) continue;
    const c0 = i * 52, lum = Math.max(D13[c0 + 9], D13[c0 + 10], D13[c0 + 11]), kind = Math.round(D13[c0 + 5]);
    for (let g = 0; g < GRID * GRID; g++) {
      const x = ((g % GRID) / (GRID - 1) * 2 - 1) * tan6, y = (Math.floor(g / GRID) / (GRID - 1) * 2 - 1) * tan6;
      if (x * x + y * y > tan6 * tan6) continue;
      // inside one of the two triangles? then the look of the kind at that uv
      for (const [A, B, D] of [[0, 1, 2], [0, 2, 3]]) {
        const p = q[A], r = q[B], s = q[D], den = (r.y - s.y) * (p.x - s.x) + (s.x - r.x) * (p.y - s.y);
        if (Math.abs(den) < 1e-12) continue;
        const w0 = ((r.y - s.y) * (x - s.x) + (s.x - r.x) * (y - s.y)) / den, w1 = ((s.y - p.y) * (x - s.x) + (p.x - s.x) * (y - s.y)) / den, w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const u = (j) => D13[c0 + j * 13 + 3], v = (j) => D13[c0 + j * 13 + 4], k = (j) => D13[c0 + j * 13 + 12];
        sum[g] += lum * (k(A) * w0 + k(B) * w1 + k(D) * w2) * look(kind, u(A) * w0 + u(B) * w1 + u(D) * w2, v(A) * w0 + v(B) * w1 + v(D) * w2);
        break;
      }
    }
  }
  let hid = 0, all = 0;
  for (let g = 0; g < GRID * GRID; g++) {
    const x = (g % GRID) / (GRID - 1) * 2 - 1, y = Math.floor(g / GRID) / (GRID - 1) * 2 - 1;
    if (x * x + y * y > 1) continue; all++;
    if (sum[g] > lim) hid++;
  }
  return hid / all;
}
/** Upper bound of the shader's intensity per kind (same shapes as SHEET_FRAG, without the noise). */
function look(kind, u, v) {
  const r2 = u * u + v * v;
  switch (kind) {
    case KIND.BLADE: { const f = Math.pow(Math.max(0, 1 - u), 1.35), d = Math.max(0, 1 - v); return f * (0.38 * v ** 4 + 0.24 * Math.exp(-d * 11) + 1.5 * Math.exp(-d * 62)) + 0.42 * Math.exp(-u * 15); }
    case KIND.SPARK: return (1 - v * v) ** 2 * Math.max(0, u);
    case KIND.CRESCENT: return Math.exp(-(1 - v) * 16) * 1.7 + 0.5 * v ** 3;
    case KIND.WAKE: return Math.max(0, 1 - u) ** 2;
    case KIND.BEAM: return Math.exp(-((v / 0.35) ** 2) * 2) * 1.6 + 0.28 * Math.exp(-Math.abs(v) * 4.5);
    case KIND.LINGER: return 1.7 * Math.exp(-((v / 0.2) ** 2));
    case KIND.STAR: { const ray = (a, b, W) => { const l = Math.abs(a); return l >= 1 ? 0 : (1 - l) ** 2 * Math.exp(-Math.abs(b) / (W * (1 - l) + 0.0015)); }; return ray(u, v, 0.055) * 1.5 + ray(v, u, 0.045) * 1.35 + 1.2 * Math.exp(-r2 * 70) + 0.07 * Math.exp(-r2 * 7); }
    case KIND.RING: { const r = Math.sqrt(r2); return 1.15 * Math.exp(-(((r - 0.88) / 0.05) ** 2)) + (r < 0.88 ? 0.16 * Math.exp(-(0.88 - r) * 9) : 0); }
    case KIND.GLOW: return Math.exp(-r2 * 4.6) * Math.max(0, 1 - r2) ** 2;
    default: return 0.6 * Math.exp(-((v / 0.3) ** 2));
  }
}

export default [
  {
    name: 'duel_fx_sync',
    desc: '적중 신호와 같은 틱에 섬광·불꽃·파편·자국·빛이 모두 시작하고, 강한 타격은 약한 타격보다 확실히 크다. 쳐내기·별창·순보도 같은 틱',
    maxTicks: 1500,
    renderEvery: 60,
    setup(ctx) {
      start(ctx, 2.6);
      R = { t0: ctx.time.tick, hits: [], parry: [], lance: [], dash: [], expo: 0, expoOk: 0 };
      const F = ctx.duel.fx;
      // these listeners were added after the module's own: they see what it did during the same emit
      ctx.events.on(DEV.HIT, (e) => { const h = F.last.hit; R.hits.push({ id: e.id, strength: e.strength, ...h, now: ctx.time.tick, held: F.lights.slots.blow.l ? F.lights.slots.blow.l.intensity : 0, stoneAge: ctx.time.t - (F.stones.list.length ? F.stones.list[F.stones.list.length - 1].born : -9) }); });
      ctx.events.on(DEV.PARRY, (e) => R.parry.push({ perfect: !!e.perfect, tick: ctx.time.tick, fx: F.last.parry && F.last.parry.tick, light: F.last.parry.light }));
      ctx.events.on(DEV.LANCE, (e) => { if (e.phase === 'fire') R.lance.push({ charge: e.charge, tick: ctx.time.tick, fx: F.last.lance && F.last.lance.tick }); });
      ctx.events.on(DEV.DASH, () => R.dash.push({ tick: ctx.time.tick, fx: F.last.dash && F.last.dash.tick }));
    },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      for (const k of [60, 81, 102]) if (n === k) s.tap('d_attack');
      if (n === 300) s.tap('d_parry');
      if (n === 306) blow(ctx);
      if (n === 520) s.tap('d_parry');
      if (n === 538) blow(ctx);
      s.hold('d_aim', n > 640 && n < 880);
      s.hold('d_attack', n > 700 && n < 830);
      s.hold('right', n > 990 && n < 1030);
      if (n === 1000) s.tap('d_dash');
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, e = ctx.render.fx.exposureBias;
      if (n > 306 && n < 420) R.expo = Math.max(R.expo, e);
      if (n > 538 && n < 630) R.expoOk = Math.max(R.expoOk, e);
      return n >= 1080;
    },
    assert(ctx) {
      const h = R.hits, by = (id) => h.find((x) => x.id === id), a = by('slash1'), c = by('thrust'), l = by('lance_fire');
      return [
        ok('세 번 베고 찌른 것과 별창이 모두 적중', a && by('slash2') && c && l, h.map((x) => x.id).join(' ')),
        ok('적중마다 같은 틱에 섬광·불꽃·파편·자국·빛', h.length >= 4 && h.every((x) => x.tick === x.now && x.flash > 0 && x.sparks > 0 && x.stones > 0 && x.mark && x.light > 0 && x.held > 0), h.map((x) => `${x.id}: 불꽃 ${x.sparks} 파편 ${x.stones} 빛 ${x.light.toFixed(1)}/${x.held.toFixed(1)} cd`).join(' | ')),
        ok('파편은 그 틱에 태어난다', h.every((x) => Math.abs(x.stoneAge) < 1e-6), h.map((x) => x.stoneAge.toFixed(4)).join(' ')),
        ok('충전 별창 > 찌르기 > 첫 베기 (불꽃·파편·빛)', l && c && a && l.sparks > c.sparks * 1.3 && c.sparks > a.sparks * 1.8 && l.stones > c.stones && c.stones > a.stones * 1.3 && l.light > c.light * 1.5 && c.light > a.light * 1.5, a && c && l ? `${a.sparks}/${c.sparks}/${l.sparks}, ${a.stones}/${c.stones}/${l.stones}, ${a.light.toFixed(1)}/${c.light.toFixed(1)}/${l.light.toFixed(1)}` : ''),
        ok('쳐내기 두 번(정확·보통)도 같은 틱, 정확할 때 더 밝다', R.parry.length === 2 && R.parry.every((p) => p.tick === p.fx) && R.parry[0].perfect && !R.parry[1].perfect && R.parry[0].light > R.parry[1].light * 2, JSON.stringify(R.parry)),
        ok('화면 밝기는 정확한 쳐내기에서만 살짝 오른다', R.expo > 0.05 && R.expo < 0.6 && R.expoOk === 0, `${R.expo.toFixed(2)} EV / ${R.expoOk}`),
        ok('별창과 순보도 같은 틱', R.lance.length === 1 && R.lance[0].tick === R.lance[0].fx && R.dash.length >= 1 && R.dash.every((d) => d.tick === d.fx), JSON.stringify([R.lance, R.dash])),
      ];
    },
  },
  {
    name: 'duel_fx_budget',
    desc: '쉬지 않고 모든 공격·쳐내기·순보·검기·별창을 쏟아부어도 풀이 넘치지 않고 추가 드로우콜 14 이하, 프로그램 4 이하, 늦은 컴파일 0, 빛 6개 풀 안, 끝나면 다 꺼진다',
    maxTicks: 3200,
    renderEvery: 60,
    setup(ctx) {
      const names = ctx.render.renderer.info.programs.map((p) => p.name);
      start(ctx, 3);
      R = { t0: ctx.time.tick, progs: ctx.render.renderer.info.programs.length, mine: names.filter((n) => /^duel:(sheet|mark|stones)/.test(n)), maxProgs: 0, held: 0, calls: 0, bad: 0, lights: [0, 0], fxAfter: null };
      const count = (sc) => { let n = 0; sc.traverse((o) => { if (o.isLight) n++; }); return n; };
      R.count = count; R.lights0 = count(ctx.render.scene);
    },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      if (n > 1900) return;
      if (n % 300 === 299) ctx.player.teleport(V((n / 300) % 2 < 1 ? -2 : 3, 0.6, -52), 0, 0);
      const e = ctx.duel.foe.enemy; if (e) e.health = e.maxHealth;
      if (n % 9 === 0) s.tap('d_attack');
      if (n % 41 === 0) blow(ctx);
      if (n % 47 === 0) s.tap('d_parry');
      if (n % 190 === 0) s.tap('d_dash');
      s.hold('d_aim', n % 420 > 250 && n % 420 < 400);
      s.hold('d_attack', n % 420 > 270 && n % 420 < 385);
      // blows of every kind on top, more than the rules of combat allow
      if (n % 13 === 0 && e) {
        const P = e.getAimPoint(), d = P.clone().sub(ctx.player.eye).normalize(), id = ['slash1', 'slash2', 'thrust', 'lance_fire'][(n / 13) % 4 | 0];
        ctx.duel.fx.burst('hit', { id, target: e, part: 'body', position: P, normal: d.clone().negate(), direction: d, strength: id === 'lance_fire' ? 1 : 0.6, weak: n % 26 === 0 });
      }
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, F = ctx.duel.fx;
      R.maxProgs = Math.max(R.maxProgs, ctx.render.renderer.info.programs.length);
      R.held = Math.max(R.held, F.lights.held);
      let c = 0; for (const m of [F.batches.world.mesh, F.batches.vm.mesh, F.marks.mesh, F.stones.mesh]) if (m.visible) c++;
      R.calls = Math.max(R.calls, c);
      R.pool = Math.max(R.pool || 0, ctx.lighting.pool.length);
      const st = F.stats(); if (!Number.isFinite(st.world)) R.bad++;
      return n >= 2300;
    },
    assert(ctx) {
      const F = ctx.duel.fx, s = F.stats(), X = ctx.render.fx, w = F.batches;
      let c = 0; ctx.render.scene.traverse((o) => { if (/^duel:(light|marks?|stones)/.test(o.name)) c++; }); ctx.render.viewmodel.scene.traverse((o) => { if (/^duel:light/.test(o.name)) c++; });
      return [
        ok('사각형 풀이 넘치지 않음', s.dropped === 0 && s.worldPeak < w.world.cap && s.vmPeak < w.vm.cap, `월드 ${s.worldPeak}/${w.world.cap}, 뷰모델 ${s.vmPeak}/${w.vm.cap}, 버림 ${s.dropped}`),
        ok('불꽃·파편·자국 풀 상한', s.sparksPeak <= F.sparks.CAP && s.stonesPeak <= F.stones.CAP, `불꽃 ${s.sparksPeak}/${F.sparks.CAP}, 파편 ${s.stonesPeak}/${F.stones.CAP}, 자국 ${s.marks}`),
        ok('추가 드로우콜 14 이하', R.calls <= 14 && c <= 14, `동시에 보인 메시 ${R.calls}, 만든 메시 ${c}`),
        ok('늦은 셰이더 컴파일 0', R.maxProgs === R.progs, `${R.progs} → ${R.maxProgs}`),
        ok('새 프로그램 4 이하', R.mine.length <= 4, R.mine.join(' ')),
        ok('빛은 6개 풀 안에서, 조명 수 불변', R.pool === 6 && R.held <= 4 && R.count(ctx.render.scene) === R.lights0, `잡은 빛 최대 ${R.held}, 풀 ${R.pool}`),
        ok('그치면 화면효과·불꽃·검기·별창 자취가 모두 사라진다', s.pops === 0 && s.sparks === 0 && F.bolts.length === 0 && F.spears.length === 0 && X.radial === 0 && X.chroma === 0 && X.exposureBias === 0 && R.bad === 0, JSON.stringify(s)),
      ];
    },
  },
  {
    name: 'duel_fx_no_cover',
    desc: 'D6: 조준점 둘레 6도 안에서 이펙트가 절반 넘게 덮는 시간이 한 번에 0.12초를 넘지 않는다(별창 발사 순간은 예외로 따로 잰다)',
    maxTicks: 1900,
    renderEvery: 60,
    setup(ctx) { start(ctx, 2.6); R = { t0: ctx.time.tick, runs: {}, cur: 0, peak: {}, wide: 0, wideMax: 0, wideAct: '', shot: 0 }; },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      for (const k of [60, 81, 102, 220, 241, 262]) if (n === k) s.tap('d_attack');
      if (n === 420) s.tap('d_parry');
      if (n === 426) blow(ctx);
      if (n === 620) s.tap('d_dash');
      if (n === 780) ctx.player.teleport(V(0, 0.6, -50), 0, 0);
      for (const k of [800, 821, 842]) if (n === k) s.tap('d_attack');
      // one full lance down the hall, one into the foe from four metres
      if (n === 1230) { const e = ctx.duel.foe.enemy.position; ctx.player.teleport(ctx.duel.arena.clamp(V(e.x, 0.6, e.z + 4)), 0, 0); }
      s.hold('d_aim', (n > 940 && n < 1200) || (n > 1250 && n < 1500));
      s.hold('d_attack', (n > 990 && n < 1120) || (n > 1300 && n < 1430));
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, F = ctx.duel.fx;
      if (n % 2 === 0) return false;                       // frames are drawn every second tick
      const act = ctx.duel.act.id, lance = /^lance/.test(act), cov = Math.max(coverage(F.batches.world, ctx.render.camera, ctx.render.camera.fov), coverage(F.batches.vm, ctx.render.viewmodel.camera, ctx.render.camera.fov));
      R.peak[act] = Math.max(R.peak[act] || 0, cov);
      if (cov > 0.5) { R.cur += 2 / 120; R.runs[act] = Math.max(R.runs[act] || 0, R.cur); } else R.cur = 0;
      // the whole view: no blow may turn the screen into one white sheet, not even a full lance point-blank
      const wide = coverage(F.batches.world, ctx.render.camera, ctx.render.camera.fov, 0.55, 22);
      if (wide > 0.5) { R.wide += 2 / 120; if (R.wide > R.wideMax) { R.wideMax = R.wide; R.wideAct = act; } } else R.wide = 0;
      R.widePeak = Math.max(R.widePeak || 0, wide);
      if (F.last.lance && F.last.hit && F.last.hit.id === 'lance_fire') R.shot = ctx.player.eye.distanceTo(ctx.duel.foe.enemy.position);
      return n >= 1640;
    },
    assert() {
      const fight = Object.entries(R.runs).filter(([k]) => !/^lance/.test(k)), lance = Object.entries(R.runs).filter(([k]) => /^lance/.test(k));
      const f = (x) => x.map(([k, v]) => `${k} ${(v * 1000).toFixed(0)}ms`).join(', ') || '없음';
      return [
        ok('베기·찌르기·쳐내기·순보: 절반 넘게 덮는 구간 0.12초 이하', fight.every(([, v]) => v <= 0.12), f(fight)),
        ok('별창 발사도 0.2초 이하', lance.every(([, v]) => v <= 0.2), f(lance)),
        ok('화면 전체(둘레 22도)가 하얗게 덮이는 시간 두 프레임(0.034초) 이하, 코앞에서 쏜 충전 별창 포함', R.wideMax <= 0.034 && R.shot > 0 && R.shot < 6, `${(R.wideMax * 1000).toFixed(0)}ms ${R.wideAct}, 가장 넓게 ${((R.widePeak || 0) * 100).toFixed(0)}%, 별창 거리 ${R.shot.toFixed(1)}m`),
        ok('측정이 살아 있다(이펙트가 중앙을 스친 적이 있다)', Object.values(R.peak).some((v) => v > 0.02), Object.entries(R.peak).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(', ')),
      ];
    },
  },
];
