// OWNER: duel/arena. The floor holds and never snags; the hall stays inside its drawing budget;
// quality can change at any moment; the automatic resolution settles instead of pumping.
import * as THREE from 'three';
import { ARENA } from './boot.js';
import { Scaler, STEPS } from './scaler.js';
import { rngFor } from '../../engine/rng.js';

const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const lightsOf = (scene) => { let n = 0; scene.traverse((o) => { if (o.isLight) n++; }); return n; };
let R = {};

// ---------------------------------------------------------------- walls
const TRIAL = 84;                          // ticks per run (0.7 s)
const DIRS = 64;
function wallTrial(ctx, k) {
  // every heading in turn, from a random place; three out of four start close to an edge
  const r = R.rng, p = ctx.player;
  const yaw = ((k % DIRS) + r.float(-0.4, 0.4)) / DIRS * Math.PI * 2;
  const x = r.float(ARENA.minX, ARENA.maxX), z = r.float(ARENA.minZ, ARENA.maxZ), side = k % 4;
  const at = new THREE.Vector3(side === 0 ? ARENA.minX + r.float(0, 1) : side === 1 ? ARENA.maxX - r.float(0, 1) : x, ARENA.floorY,
    side === 2 ? (r.float(0, 1) < 0.5 ? ARENA.minZ + r.float(0, 1) : ARENA.maxZ - r.float(0, 1)) : z);
  p.teleport(at, yaw, 0);
  R.trial = { k, t: 0, dash: k % 3 === 2 ? 34 + (k % 7) : -1, slow: 0 };
  R.last.copy(p.position);
}

// ---------------------------------------------------------------- simulated graphics card
/** Frame times of a machine: cost(scale, t) ms on the graphics card, cpu ms, a display at hz, buffered presents. */
function simulate({ seconds, gpu, cpu = 6, hz = 60, timer = false, hitch = 0, start = 1 }) {
  const s = new Scaler({ start }), rng = rngFor('duel:scaler-sim'), v = 1000 / hz;
  let t = 0, debt = 0, changes = 0, starved = 0, late = 0, n = 0, lastChange = 0, flips = 0, dir = 0;
  const log = [];
  while (t < seconds * 1000) {
    const g = gpu(s.scale, t / 1000) * (1 + rng.float(-0.03, 0.03));
    let c = Math.max(cpu, g);
    if (hitch && n % (hitch * 60) === 59) c += 45;
    // the display shows whole refreshes; the queue of the driver evens the rest out
    let ms = Math.max(v, c); debt += ms / v - Math.round(ms / v); ms = Math.round(ms / v) * v;
    if (debt >= 1) { ms += v; debt -= 1; } else if (debt <= -1) { ms = Math.max(v, ms - v); debt += 1; }
    t += ms; n++;
    if (t > (seconds * 1000) / 2 && ms > v * 1.5 && !hitch) late++;
    const d = s.push(Math.min(100, ms), timer ? g : null);         // (the engine clamps at 0.1 s)
    if (d && d.starved) starved++;
    if (d && d.scale) {
      const to = Math.sign(d.scale - (log.length ? log[log.length - 1][1] : start));
      if (dir && to !== dir) flips++;
      dir = to; changes++; lastChange = t / 1000; log.push([+(t / 1000).toFixed(1), d.scale]);
    }
  }
  return { scale: s.scale, changes, flips, starved, lastChange, latePct: (late / (n / 2)) * 100, log: log.slice(0, 12).map((l) => l.join(':')).join(' ') };
}
/** 30 % of the cost does not depend on the resolution. */
const card = (ms) => (scale) => ms * (0.3 + 0.7 * scale * scale);

export default [
  {
    name: 'duel_arena_walls',
    desc: '결투장 가장자리: 모든 방향에서 초속 8.5 m로 달리고 대시해도 밖으로 나가지 않고 0.1초 넘게 걸리지 않는다',
    maxTicks: 192 * TRIAL + 20,
    setup(ctx) {
      ctx.duel.start({ ready: 999, foe: false });
      R = { rng: rngFor('duel:walls'), last: new THREE.Vector3(), out: 0, worst: 0, worstAt: '', stuck: 0, free: 99, freeAt: '', dashes: 0, dash: [], floor: 0, t0: ctx.time.tick, bumps: 0, trial: null };
      wallTrial(ctx, 0);
    },
    script(tick, s) {
      s.clear(); s.hold('forward');
      if (R.trial && R.trial.t === R.trial.dash) { s.tap('d_dash'); R.dashes++; }
    },
    until(ctx) {
      const p = ctx.player, q = R.trial, pos = p.position, e = 0.012;
      q.t++;
      const over = Math.max(ARENA.minX - pos.x, pos.x - ARENA.maxX, ARENA.minZ - pos.z, pos.z - ARENA.maxZ);
      R.out = Math.max(R.out, over);
      R.floor = Math.max(R.floor, Math.abs(pos.y - ARENA.floorY));
      const vx = (pos.x - R.last.x) * 120, vz = (pos.z - R.last.z) * 120;
      R.last.copy(pos);
      if (q.t > 30 && !p.dashing) {
        // where the legs want to go, minus what a wall takes away
        const wx = -Math.sin(p.yaw) * 8.5, wz = -Math.cos(p.yaw) * 8.5;
        const atX = (wx < 0 && pos.x < ARENA.minX + e) || (wx > 0 && pos.x > ARENA.maxX - e), atZ = (wz < 0 && pos.z < ARENA.minZ + e) || (wz > 0 && pos.z > ARENA.maxZ - e);
        const want = Math.hypot(atX ? 0 : wx, atZ ? 0 : wz), got = Math.hypot(vx, vz);
        if (!atX && !atZ && got < R.free) { R.free = got; R.freeAt = `#${q.k} (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)})`; }
        if (want > 1.5 && got < want * 0.6) {
          if (++q.slow > R.worst) { R.worst = q.slow; R.worstAt = `#${q.k} yaw ${(p.yaw * 57.3).toFixed(0)}° (${pos.x.toFixed(2)}, ${pos.z.toFixed(2)}) ${got.toFixed(1)}/${want.toFixed(1)} m/s`; }
        } else q.slow = 0;
      }
      if (q.t >= TRIAL) { if (q.k >= 191) return true; wallTrial(ctx, q.k + 1); }
      return false;
    },
    assert() {
      return [
        ok('밖으로 나가지 않는다', R.out < 0.02, `최대 ${(R.out * 1000).toFixed(1)} mm`),
        ok('벽을 따라 0.1초 넘게 걸리지 않는다', R.worst <= 12, `최장 ${(R.worst / 120).toFixed(3)}초 ${R.worstAt}`),
        ok('빈 바닥에서는 어디서나 제 속도(보이지 않는 장애물 없음)', R.free > 8, `최저 ${R.free.toFixed(2)} m/s ${R.freeAt}`),
        ok('바닥 높이가 일정', R.floor < 0.02, `${(R.floor * 1000).toFixed(1)} mm`),
        ok('대시 64번 포함', R.dashes >= 60, `${R.dashes}번, 192회 달리기`),
      ];
    },
  },
  {
    name: 'duel_budget',
    desc: '싸우는 동안 세 자리에서: 그리기 300번·삼각형 160만 개 이하, 늦은 셰이더 0, 홀 그림자는 한 번만 그린다',
    maxTicks: 900,
    renderEvery: 15,
    setup(ctx) {
      R = { t0: ctx.time.tick, progs: ctx.render.renderer.info.programs.length, late: 0, max: [], lights: lightsOf(ctx.render.scene), view: -1, lean: true };
      ctx.render.setQuality({ scale: 0.3 });           // (counts do not depend on the resolution, the time of this test does)
      const V = THREE.Vector3;
      R.views = [
        { playerAt: { position: new V(0, 0.6, -50), yaw: 0, pitch: 0 }, foeAt: { position: new V(0, 0.6, -55), yaw: Math.PI } },
        { playerAt: { position: new V(6, 0.6, -63), yaw: Math.PI / 2, pitch: 0.1 }, foeAt: { position: new V(1.5, 0.6, -63), yaw: Math.PI / 2 } },
        { playerAt: { position: new V(-3, 0.6, -80), yaw: Math.PI * 0.95, pitch: 0.05 }, foeAt: { position: new V(-2, 0.6, -75), yaw: -0.1 } },
      ];
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, v = Math.floor(n / 290), m = n % 290;
      s.clear();
      if (v !== R.view && R.views[v]) { R.view = v; ctx.duel.start({ ...R.views[v], ready: 0 }); }
      if (m === 30 || m === 70 || m === 110) s.tap('d_attack');
      if (m === 150) s.tap('d_parry');
      s.hold('d_aim', m > 170 && m < 270); s.hold('d_attack', m > 180 && m < 262);
    },
    until(ctx) {
      const i = ctx.render.renderer.info, v = Math.max(0, R.view), e = R.max[v] || (R.max[v] = { calls: 0, tris: 0 });
      e.calls = Math.max(e.calls, i.render.calls); e.tris = Math.max(e.tris, i.render.triangles);
      R.late = Math.max(R.late, i.programs.length - R.progs);
      R.lean = R.lean && ctx.duel.arena.optimizer.stats.lean;
      return ctx.time.tick - R.t0 >= 868;
    },
    assert(ctx) {
      const O = ctx.duel.arena.optimizer, loose = [];
      ctx.render.setQuality({ scale: 1 });
      ctx.render.scene.traverse((o) => { if (o.isMesh && o.castShadow && !(o.layers.mask & ((1 << 29) | (1 << 30)))) loose.push(o.name); });
      const seen = R.max.map((m) => `${m.calls}번/${(m.tris / 1e6).toFixed(2)}M`).join(', ');
      return [
        ok('세 자리 모두 그렸다', R.max.length >= 3 && R.max.every((m) => m.calls > 40), seen),
        ok('그리기 300번 이하', R.max.every((m) => m.calls <= 300), seen),
        ok('삼각형 160만 개 이하', R.max.every((m) => m.tris <= 1.6e6), seen),
        ok('늦은 셰이더 컴파일 0', R.late === 0, `${R.progs} +${R.late}`),
        ok('조명 수 불변, 10개 이하', lightsOf(ctx.render.scene) === R.lights && R.lights <= 10, R.lights),
        ok('홀의 그림자는 한 번만 그렸다', O.stats.staticRenders === 1, O.stats.staticRenders),
        ok('그림자를 드리우는 모든 물체가 분류되어 있다', loose.length === 0, loose.slice(0, 5).join(' ')),
        ok('눈이 결투장 안에 있는 동안 줄인 메시만 쓴다', R.lean, `${O.stats.fullTriangles} → ${O.stats.leanTriangles}, 깊이 선그리기 ${O.stats.occluderTriangles}`),
      ];
    },
  },
  {
    name: 'duel_quality_switch',
    desc: '싸우는 중에 화질을 바꿔도 셰이더를 새로 만들지 않고, 해상도·그림자·안티앨리어싱이 바로 바뀌며, 되돌리면 처음과 같다',
    maxTicks: 700,
    renderEvery: 15,
    setup(ctx) {
      ctx.duel.start({ ready: 0 });
      const Q = ctx.duel.arena.quality;
      R = { t0: ctx.time.tick, progs: ctx.render.renderer.info.programs.length, late: 0, lights: lightsOf(ctx.render.scene), seen: {}, heard: 0, first: this.read(ctx) };
      R.off = Q.onChange(() => { R.heard++; });
    },
    read(ctx) {
      const r = ctx.render, L = ctx.duel.arena.optimizer.lights, f = ctx.materials.params('stone_floor_flag');
      return {
        tier: ctx.duel.arena.quality.tier, samples: r.pipeline.sceneRT.samples, ao: r.enabled.ao, moon: L.moon.shadow.mapSize.x, spot: L.spots[0].shadow.mapSize.x,
        map: L.spots[0].shadow.map ? L.spots[0].shadow.map.width : 0, pom: f.tpPOM.value.x, metal: f.tpPBR.value.z, aniso: ctx.materials.texture('stone_marble_checker').anisotropy, sharpen: r.settings.sharpen, w: r.pipeline.sceneRT.width, scale: r.renderScale,
      };
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, Q = ctx.duel.arena.quality;
      s.clear();
      if (n % 60 === 20) s.tap('d_attack');
      if (n === 100) Q.set('medium');
      if (n === 220) Q.set('low');
      if (n === 300) ctx.render.setQuality({ scale: 0.55 });
      if (n === 360) ctx.render.setQuality({ scale: 1 });
      if (n === 440) Q.set('high');
      if (n === 520) R.bad = Q.set('ultra');
      if (n === 540) Q.set('auto');
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0;
      if (n === 200) R.seen.medium = this.read(ctx);
      if (n === 290) R.seen.low = this.read(ctx);
      if (n === 350) R.seen.small = this.read(ctx);
      if (n === 500) R.seen.high = this.read(ctx);
      R.late = Math.max(R.late, ctx.render.renderer.info.programs.length - R.progs);
      return n >= 620;
    },
    assert(ctx) {
      R.off();
      const { medium: m, low: l, small: s, high: h } = R.seen, a = R.first, end = this.read(ctx), J = JSON.stringify;
      return [
        ok('늦은 셰이더 컴파일 0', R.late === 0, `${R.progs} +${R.late}`),
        ok('조명 수 불변', lightsOf(ctx.render.scene) === R.lights, R.lights),
        ok('보통: MSAA 2, 달 그림자 절반', m.samples === 2 && m.moon === a.moon / 2 && m.aniso === 4, J(m)),
        ok('낮음: MSAA 0, 그림자 1/4·절반, 시차·AO 끔', l.samples === 0 && l.moon === a.moon / 4 && l.spot === a.spot / 2 && l.map === l.spot && l.pom === 0 && l.metal === 0 && !l.ao && l.aniso === 2, J(l)),
        ok('해상도 0.55배', Math.abs(s.w - Math.round(a.w * 0.55)) <= 1 && s.scale === 0.55, `${a.w} → ${s.w}`),
        ok('되돌리면 처음과 같다', J({ ...h, map: 0 }) === J({ ...a, map: 0 }) && J({ ...end, map: 0 }) === J({ ...a, map: 0 }), J(h)),
        ok('없는 이름은 거절, 바뀔 때마다 알림', R.bad === false && R.heard >= 3, R.heard),
        ok('시험 모드에서는 자동 조절이 꺼져 있다', ctx.duel.arena.quality.scaler === null && ctx.render.renderScale === 1),
      ];
    },
  },
  {
    name: 'duel_autoscale',
    desc: '자동 해상도(모의 그래픽 카드): 60프레임을 지키는 단계에 2초 안에 앉고, 오르내리기를 되풀이하지 않는다',
    maxTicks: 4,
    setup() {},
    script(tick, s) { s.clear(); },
    assert() {
      const out = [];
      const fast = simulate({ seconds: 60, gpu: card(9) });
      out.push(ok('여유 있는 기계: 60초 동안 한 번도 바꾸지 않는다', fast.changes === 0 && fast.scale === 1, `${fast.scale} ${fast.log}`));
      const spikes = simulate({ seconds: 60, gpu: card(9), hitch: 2 });
      out.push(ok('2초마다 한 번 튀는 프레임에는 반응하지 않는다', spikes.changes === 0, `${spikes.changes}번 ${spikes.log}`));
      for (const timer of [false, true]) {
        const tag = timer ? 'GPU 시계 있음' : 'GPU 시계 없음';
        for (const ms of [20, 24, 30]) {
          const r = simulate({ seconds: 180, gpu: card(ms), timer });
          const fits = STEPS.find((k) => card(ms)(k) < 16);
          out.push(ok(`${ms} ms 기계(${tag}): 60프레임, 화질을 필요 이상 버리지 않는다`, r.latePct < 3 && r.scale >= fits - 0.11 && r.scale <= fits + 1e-6, `단계 ${r.scale}(맞는 값 ${fits}) 늦은 프레임 ${r.latePct.toFixed(1)}% ${r.log}`));
          out.push(ok(`${ms} ms 기계(${tag}): 오르내림 3분에 ${timer ? 1 : 12}번 이하`, r.flips <= (timer ? 1 : 12), `변경 ${r.changes} 방향 전환 ${r.flips}`));
        }
        const busy = simulate({ seconds: 120, gpu: (s, t) => card(17 + 4 * Math.sin(t * 0.7))(s), timer });
        out.push(ok(`장면에 따라 13~21 ms 로 흔들리는 기계(${tag}): 분당 변경 6번 이하`, busy.changes <= 12, `${busy.changes}번 ${busy.log}`));
        const cpu = simulate({ seconds: 60, gpu: card(8), cpu: 24, timer });
        out.push(ok(`프로세서가 느린 기계(${tag}): 화질을 버리지 않는다`, cpu.scale === 1 && cpu.changes <= 8, `${cpu.scale} ${cpu.log}`));
        const half = simulate({ seconds: 60, gpu: card(8), hz: 30, timer });
        out.push(ok(`30 Hz 화면(${tag}): 화질을 버리지 않는다`, half.scale === 1 && half.changes <= 8, `${half.scale} ${half.log}`));
      }
      const crawl = simulate({ seconds: 40, gpu: card(150) });
      out.push(ok('프레임마다 0.1초가 넘는 기계도 알아챈다', crawl.scale === 0.55 && crawl.starved > 0, `${crawl.scale} 알림 ${crawl.starved}`));
      const weak = simulate({ seconds: 20, gpu: card(70) });
      out.push(ok('가장 작은 단계로도 모자라면 화질 단계를 내리라고 알린다', weak.scale === 0.55 && weak.starved >= 1, `${weak.scale} 알림 ${weak.starved}`));
      out.push(ok('느린 기계일수록 빨리: 2.5초 안에 첫 조절', [weak, crawl].every((r) => parseFloat(r.log) <= 2.5), `70 ms ${weak.log} | 150 ms ${crawl.log}`));
      return out;
    },
  },
];
