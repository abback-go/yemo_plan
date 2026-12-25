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
        const st = k(A) * w0 + k(B) * w1 + k(D) * w2;
        sum[g] += lum * st * look(kind, u(A) * w0 + u(B) * w1 + u(D) * w2, v(A) * w0 + v(B) * w1 + v(D) * w2, D13[c0 + 6], st);
        if (kind === KIND.STONE) sum[g] += 2 * lim * st * dust(u(A) * w0 + u(B) * w1 + u(D) * w2);      // dark dust hides as well as light does: half opaque counts as hidden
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
function look(kind, u, v, p = 0, a = 1) {
  const r2 = u * u + v * v;
  switch (kind) {
    case KIND.BLADE: { const f = Math.pow(Math.max(0, 1 - u), 1.15), d = Math.abs(1 - v), x = Math.min(1, d / (0.012 + 0.40 * p * Math.sqrt(Math.min(1, Math.max(0, a))))); return f * (1.7 * Math.exp(-d * 120) + 0.9 * p * (1 - x) ** 3); }
    case KIND.STONE: { const f = Math.pow(Math.max(0, 1 - u), 0.9), d = Math.abs(1 - v); return f * (1.5 * Math.exp(-d * (26 - 15 * p)) + 0.75); }
    case KIND.SHELL: { const e = 1 - Math.abs(v); return Math.exp(-(((e - 0.1) / 0.075) ** 2)) + 0.16; }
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
/** The veil of the statue's arc: how much it covers, upper bound. */
const dust = (u) => Math.pow(Math.max(0, 1 - u), 0.9) * 0.75;

/** Every quad of `kind` drawn this frame: [youngest age, strongest corner, how many]. */
function quads(batch, kind, young = 1) {
  const D = batch.data; let k = 0, n = 0;
  for (let i = 0; i < batch.n; i++) {
    const o = i * 52; if (Math.round(D[o + 5]) !== kind) continue;
    n++;
    for (let j = 0; j < 4; j++) if (D[o + j * 13 + 3] <= young) k = Math.max(k, D[o + j * 13 + 12]);
  }
  return { k, n };
}
/** Pixels of a 720 high picture. */
const px = (ctx, p) => { const q = p.clone().project(ctx.render.camera); return V((q.x + 1) * 360 * ctx.render.camera.aspect, (1 - q.y) * 360, q.z); };
/** The part of a segment in front of the lens. */
const ahead = (ctx, a, b) => {
  const c = ctx.render.camera, f = V(0, 0, -1).applyQuaternion(c.quaternion), za = a.clone().sub(c.position).dot(f), zb = b.clone().sub(c.position).dot(f), z = 0.15;
  return zb < z && za > z ? [a, a.clone().lerp(b, (za - z) / (za - zb))] : [a, b];
};
const gapTo = (p, a, b) => { const d = b.clone().sub(a).setZ(0), w = p.clone().sub(a).setZ(0), k = Math.min(1, Math.max(0, w.dot(d) / Math.max(1e-6, d.lengthSq()))); return w.addScaledVector(d, -k).length(); };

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
  {
    name: 'duel_fx_stroke',
    desc: '칼날의 빛 막은 베는 동안에만 온전하다: 치켜드는 동안 15% 이하의 실, 찌르기와 맞은 뒤에는 없음. 튕기는 순간 두 프레임 안에 사라진다',
    maxTicks: 1200,
    renderEvery: 60,
    setup(ctx) { start(ctx, 2.6); R = { t0: ctx.time.tick, max: {}, after: 9, met: -1 }; ctx.events.on(DEV.PARRY, () => { if (R.met < 0) R.met = ctx.time.tick; }); },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      if (n === 60) s.tap('d_attack');
      for (const k of [200, 221, 242]) if (n === k) s.tap('d_attack');
      if (n === 420) blow(ctx);
      if (n === 600) s.tap('d_parry');
      if (n === 608) blow(ctx);
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0; if (n % 2 === 0) return false;
      const a = ctx.duel.act, B = ctx.duel.fx.batches.vm, q = quads(B, KIND.BLADE, 0.12), id = a.id + (/^slash|^thrust/.test(a.id) ? '.' + a.phase : '');
      R.max[id] = Math.max(R.max[id] || 0, q.k);
      if (R.met > 0 && ctx.time.tick - R.met > 4 && ctx.time.tick - R.met < 40) R.after = Math.max(R.after === 9 ? 0 : R.after, quads(B, KIND.BLADE).n);
      return n >= 720;
    },
    assert() {
      const m = R.max, f = Object.entries(m).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(', ');
      return [
        ok('베는 동안 온전하다', m['slash1.active'] > 0.8 && m['slash2.active'] > 0.8, f),
        ok('치켜들 때와 거둘 때는 15% 이하', ['slash1.windup', 'slash2.windup'].every((k) => m[k] !== undefined && m[k] <= 0.15), f),
        ok('찌르기에는 막이 없다', (m['thrust.windup'] || 0) <= 0.15 && (m['thrust.active'] || 0) <= 0.02, f),
        ok('맞은 뒤에는 없다', m.hurt !== undefined && m.hurt <= 0.02, f),
        ok('쳐낸 뒤 두 프레임이면 사라진다', R.met > 0 && R.after === 0, `남은 조각 ${R.after}`),
      ];
    },
  },
  {
    name: 'duel_fx_meet',
    desc: '쳐내기의 별은 두 날이 만난 자리에 있다: 진짜 3연격과 돌진을 쳐낼 때 접촉 뒤 네 프레임 동안 내 검에서 15 px, 돌검에서 40 px 안(720 높이)',
    maxTicks: 1900,
    renderEvery: 60,
    setup(ctx) {
      start(ctx, 3.4); R = { t0: ctx.time.tick, runs: [], cur: null, arcs: [], strikes: [] };
      ctx.events.on(DEV.PARRY, (e) => { if (e.source === 'melee') { R.cur = { t: ctx.time.tick, perfect: e.perfect, own: 0, his: [], n: 0 }; R.runs.push(R.cur); } });
      ctx.events.on(DEV.FOE, (e) => { if (e.phase === 'strike') R.strikes.push(ctx.time.tick); });
      // measured on the picture that is drawn, right after fx drew it: one tick later his blade, a hand's width from the lens, is already hundreds of pixels on
      const F = ctx.duel.fx, frame = F.frame, half = (v) => 0.075 / Math.max(0.15, v.distanceTo(ctx.player.eye)) / Math.tan(ctx.render.camera.fov * Math.PI / 360) * 360;
      F.frame = (f) => {
        frame(f);
        const c = R.cur, m = F.last.meet; if (!c || !m || ctx.time.tick - c.t > 8) return;
        ctx.render.camera.updateMatrixWorld();
        // the drawn star: a point of the viewmodel camera
        const vc = ctx.render.viewmodel.camera, p = m.pin.w.clone().project(vc), q = V((p.x + 1) * 360 * vc.aspect, (1 - p.y) * 360, 0), A = ctx.duel.arms.anchors, H = ctx.duel.foe.anchors;
        const [ha, hb] = ahead(ctx, H.blade, H.tip), a = px(ctx, ha), b = px(ctx, hb);
        c.own = Math.max(c.own, gapTo(q, px(ctx, A.base), px(ctx, A.tip)));
        c.his.push(Math.max(0, gapTo(q, a, b) - Math.min(half(ha), half(hb)))); c.n++;      // to its edge: the slab is at least 0.15 m wide
      };
      R.off = () => { F.frame = frame; };
    },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      if (n === 60) ctx.duel.foe.force('combo');
      for (const k of [94, 142, 215]) if (n === k) s.tap('d_parry');
      if (n === 700) { const at = (z) => ctx.duel.arena.clamp(V(0, 0.6, z)); ctx.player.teleport(at(-46), 0, 0); const e = ctx.duel.foe.enemy; e.position.copy(at(-56)); ctx.duel.foe.force('dash'); }
      if (n === 820) s.tap('d_parry');
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0; if (n % 2 === 0) return false;
      const F = ctx.duel.fx, w = F.batches.world, arc = quads(w, KIND.STONE);
      if (arc.k > 0.4) R.arcs.push(ctx.time.tick);
      if (n >= 1149) R.off();
      return n >= 1150;
    },
    assert() {
      const late = R.arcs.filter((a) => !R.strikes.some((k) => a >= k - 14 && a <= k + 30));
      const f = R.runs.map((r) => `${r.perfect ? '정확' : '보통'} 내 검 ${r.own.toFixed(0)} 돌검 ${r.his.map((x) => x.toFixed(0)).join(',')} px`).join(' / ');
      return [
        ok('세 번 넘게 쳐냈다', R.runs.length >= 3, f),
        ok('별은 내 검 위에(15 px 안)', R.runs.length > 0 && R.runs.every((r) => r.n > 0 && r.own <= 15), f),
        ok('닿은 순간의 별은 돌검 곁에(40 px 안)', R.runs.length > 0 && R.runs.every((r) => r.his[0] <= 40), f),
        ok('돌검의 호가 타격마다 보이고 0.25초 안에 걷힌다', R.strikes.length >= 4 && R.strikes.every((k) => R.arcs.some((a) => a >= k && a <= k + 6)) && late.length === 0, `타격 ${R.strikes.length}, 호가 보인 프레임 ${R.arcs.length}, 늦게 남은 프레임 ${late.length} [${late.map((a) => a - R.strikes.reduce((b, k) => Math.abs(a - k) < Math.abs(a - b) ? k : b, 1e9)).join(' ')}]`),
      ];
    },
  },
  {
    name: 'duel_fx_lance_line',
    desc: '별창의 줄기는 하나다: 쏜 뒤 0.1초 동안 가까운 끝이 화면의 검끝에 붙어 있고(20 px), 양 끝이 잘린 판이 아니라 폭 0에서 시작한다. 날아오는 돌은 모두 720 높이에서 12 px가 넘는 밝은 꼬리를 단다',
    maxTicks: 1500,
    renderEvery: 60,
    setup(ctx) { start(ctx, 12); R = { t0: ctx.time.tick, off: 0, n: 0, most: 0, blunt: 0, fire: -1, shard: 0, small: 1e9 }; ctx.events.on(DEV.LANCE, (e) => { if (e.phase === 'fire') R.fire = ctx.time.tick; }); },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      s.hold('d_aim', n >= 60 && n < 330); s.hold('d_attack', n >= 95 && n < 215); s.hold('left', n > 200 && n < 260);
      if (n === 620) ctx.duel.foe.force('shards');
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0; if (n % 2 === 0) return false;
      const F = ctx.duel.fx, since = R.fire > 0 ? ctx.time.tick - R.fire : 1e9;
      if (since <= 11 && F.spears.length && F.spears[0].first === false) {      // drawn at least once
        const s = F.spears[0], w = F.batches.world, D = w.data; R.n++; R.most = Math.max(R.most, F.spears.length);
        R.off = Math.max(R.off, px(ctx, s.pts[0]).setZ(0).distanceTo(px(ctx, ctx.duel.arms.anchors.tip).setZ(0)));
        for (let i = 0; i < w.n; i++) { const o = i * 52; if (Math.round(D[o + 5]) !== KIND.BEAM) continue; const a = V(D[o], D[o + 1], D[o + 2]), b = V(D[o + 13], D[o + 14], D[o + 15]); if (a.clone().lerp(b, 0.5).distanceTo(s.pts[0]) < 0.004) R.blunt = Math.max(R.blunt, px(ctx, a).setZ(0).distanceTo(px(ctx, b).setZ(0)) * D[o + 12]); }
      }
      const fly = ctx.duel.foe.shards.list.filter((s) => s.state === 'fly');
      if (fly.length) { R.shard++; for (const s of fly) { const r = F.foe.trails[s.i]; if (r && r.size && r.on) R.small = Math.min(R.small, r.size); } }
      return n >= 900;
    },
    assert() {
      return [
        ok('줄기는 하나, 가까운 끝은 검끝에서 20 px 안', R.n >= 5 && R.most === 1 && R.off <= 20, `${R.n}프레임, 줄기 ${R.most}, 최대 ${R.off.toFixed(1)} px`),
        ok('가까운 끝은 뾰족하다', R.blunt <= 3, `${R.blunt.toFixed(2)} px`),
        ok('날아오는 돌마다 12 px 넘는 빛', R.shard >= 10 && R.small >= 12 && R.small < 1e9, `돌이 난 프레임 ${R.shard}, 가장 작을 때 ${R.small.toFixed(0)} px`),
      ];
    },
  },
  {
    name: 'duel_fx_dash_stop',
    desc: '순보: 화면 가운데 12도는 비고 바깥에 선이 흐르며, 멈추는 틱에 바닥이 먼지와 긁힌 자국으로 답한다. 벽에 막히면 돌가루와 짧은 되튐',
    maxTicks: 900,
    renderEvery: 60,
    setup(ctx) { start(ctx, 0); R = { t0: ctx.time.tick, lines: 0, inner: 0, seen: 0, stops: [], marks: 0 }; },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear(); s.hold('forward', (n > 56 && n < 90) || (n > 300 && n < 330) || (n > 640 && n < 670));
      if (n === 60 || n === 304 || n === 644) s.tap('d_dash');
      if (n === 580) ctx.player.teleport(V(4.4, 0.6, -55), -Math.PI / 2, 0);      // a pillar met with the shoulder
      if (n === 240) { const P = ctx.player, h = ctx.physics.raycast(P.position.clone().add(V(0, 1, 0)), V(-1, 0, 0), 40, { hitboxes: false }); P.teleport(h.point.clone().setY(P.position.y).add(V(1.6, 0, 0)), Math.PI / 2, 0); }
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, F = ctx.duel.fx; if (n % 2 === 0) return false;
      const w = F.batches.world, D = w.data, cam = ctx.render.camera, look = V(0, 0, -1).applyQuaternion(cam.quaternion);
      let k = 0;
      for (let i = 0; i < w.n; i++) {
        const o = i * 52; if (Math.round(D[o + 5]) !== KIND.STREAK || n < 60 || n > 90) continue;
        for (let j = 0; j < 4; j++) if (D[o + j * 13 + 12] > 0.05) { const a = V(D[o + j * 13], D[o + j * 13 + 1], D[o + j * 13 + 2]).sub(cam.position).normalize().angleTo(look) * 180 / Math.PI; if (a < 12) R.inner++; }
        if (Math.max(D[o + 12], D[o + 25], D[o + 38], D[o + 51]) > 0.08) k++;
      }
      R.lines = Math.max(R.lines, k / 2);
      const s = F.last.dashStop; if (s && s.tick !== R.seen) { R.seen = s.tick; R.stops.push({ at: s.tick - R.t0, went: s.went, wall: s.wall, high: s.high }); }
      return n >= 720;
    },
    assert() {
      const f = R.stops.map((x) => `${x.at}틱 ${x.went.toFixed(2)} m${x.wall ? ` 벽(${x.high.toFixed(2)} m)` : ''}`).join(', ');
      return [
        ok('선은 20개가 넘고 가운데 12도에는 없다', R.lines >= 20 && R.inner === 0, `한꺼번에 ${R.lines}개, 가운데 ${R.inner}`),
        ok('세 번 멈추고 세 번 다 바닥이 답한다', R.stops.length === 3, f),
        ok('벽에 막힌 것을 안다: 정면 벽도, 어깨로 만난 기둥도', R.stops.length === 3 && !R.stops[0].wall && R.stops[1].wall && R.stops[2].wall, f),
        ok('막히면 움직임이 끝나기 전에, 막힌 때에 답한다', R.stops.length === 3 && R.stops[1].at - 304 < 16 && R.stops[2].at - 644 < 16, f),
      ];
    },
  },
];
