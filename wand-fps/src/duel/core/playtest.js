// OWNER: duel/core. Skeleton scenarios: the duel boots, starts and compiles nothing late; the
// ordinary game carries nothing of it; the clock and the ground speeds are what DUEL.md says.
import * as THREE from 'three';
import { DEV } from '../events.js';

const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const flat = (v) => Math.hypot(v.x, v.z);
let R = {};

/** Count what a scene holds. */
function census(scene) {
  const n = { meshes: 0, lights: 0, duel: [] };
  scene.traverse((o) => {
    if (o.isLight) n.lights++; else if (o.isMesh || o.isPoints || o.isLine) n.meshes++;
    if (/^duel/.test(o.name)) n.duel.push(o.name);
  });
  return n;
}

export default [
  {
    name: 'duel_boot',
    desc: '「전투 시연」 부팅 → 시작 → 모든 동작을 한 번씩 → 다시 시작 → 종료: 석상 생성, 늦은 셰이더 컴파일 0, 끝나면 옛 게임 상태로 복원',
    maxTicks: 1400,
    renderEvery: 60,
    trace: ['duel:state', 'duel:action'],
    setup(ctx) {
      const P = ctx.player;
      R = {
        progs: ctx.render.renderer.info.programs.length, lights: census(ctx.render.scene).lights, vmLights: census(ctx.render.viewmodel.scene).lights,
        bindings: ctx.input.bindings, sprint: P.tuning.sprintSpeed, regen: P.tuning.health.regenRate, mantle: P.tuning.mantle.max,
        apart: 0, acts: new Set(), states: [], maxProgs: 0, minDist: 99, bad: 0,
      };
      ctx.events.on(DEV.ACTION, (p) => R.acts.add(p.id));
      ctx.events.on(DEV.STATE, (p) => R.states.push(p.state));
      ctx.duel.start({ ready: 0.4 });
      R.during = { sprint: P.tuning.sprintSpeed, weaponsOff: ctx.weapons.disabled, hidden: ctx.weapons.viewmodel.rig.visible };
      R.t0 = ctx.time.tick;
    },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      s.hold('forward', n > 20 && n < 90);
      for (const at of [120, 150, 180]) if (n === at) s.tap('d_attack');
      if (n === 270) s.tap('d_parry');
      if (n === 330) s.tap('d_dash');
      s.hold('d_aim', n > 390 && n < 560);
      s.hold('d_attack', n > 430 && n < 545);
      if (n === 640) s.tap('d_tether');
      if (n === 740) s.tap('d_flourish');
      if (n === 900) ctx.duel.restart();
    },
    until(ctx) {
      const a = ctx.duel.arms.anchors, e = ctx.duel.foe.enemy;
      if (ctx.player.dashing) R.apart = ctx.time.tick + 24;      // a dash may pass through; 0.2 s later they are apart
      R.maxProgs = Math.max(R.maxProgs, ctx.render.renderer.info.programs.length);
      for (const k in a) if (![a[k].x, a[k].y, a[k].z].every(Number.isFinite)) R.bad++;
      if (e && !ctx.player.dashing && ctx.time.tick > R.apart) R.minDist = Math.min(R.minDist, flat(new THREE.Vector3().subVectors(e.position, ctx.player.position)));
      return ctx.time.tick - R.t0 >= 1100;
    },
    assert(ctx) {
      const P = ctx.player, e = ctx.duel.foe.enemy, live = ctx.ai.enemies.filter((x) => x.alive).length;
      const L1 = census(ctx.render.scene).lights, V1 = census(ctx.render.viewmodel.scene).lights;
      const out = [
        ok('석상 1체 생성·생존', e && e.alive && live === 1, `alive=${live} hp=${e && e.health}`),
        ok('상대가 걸어서 다가오고 몸이 겹치지 않는다', R.minDist < 4 && R.minDist > 0.9, `최소 거리 ${R.minDist.toFixed(2)} m`),
        ok('동작이 모두 한 번씩 시작', ['slash1', 'slash2', 'thrust', 'parry', 'dash', 'lance_aim', 'lance_fire', 'tether', 'flourish'].every((k) => R.acts.has(k)), [...R.acts].join(' ')),
        ok('ready → fight → (재시작) ready → fight', R.states.join(' ') === 'ready fight ready fight', R.states.join(' ')),
        ok('늦은 셰이더 컴파일 0', R.maxProgs === R.progs, `${R.progs} → ${R.maxProgs}`),
        ok('조명 수 불변', L1 === R.lights && V1 === R.vmLights, `${R.lights}/${R.vmLights} → ${L1}/${V1}`),
        ok('앵커가 항상 유한한 값', R.bad === 0, R.bad),
        ok('지팡이 무기 정지, vm:tip 이 든 rig 는 유지', R.during.weaponsOff && R.during.hidden),
      ];
      ctx.duel.stop();
      out.push(ok('종료 후 복원(입력·조작감·무기·시간)', ctx.input.bindings === R.bindings && P.tuning.sprintSpeed === R.sprint && P.tuning.health.regenRate === R.regen
        && P.tuning.mantle.max === R.mantle && !ctx.weapons.disabled && ctx.time.slow === 1 && ctx.time.stop === 1 && P.timeDomain === undefined && !P.freeAttack && P.adsSlow,
      `sprint ${R.during.sprint} → ${P.tuning.sprintSpeed}`));
      return out;
    },
  },
  {
    name: 'duel_oldmode_inert',
    desc: '보통 부팅에는 결투의 메시·재질·조명·리스너·사운드가 하나도 없다',
    maxTicks: 240,
    renderEvery: 60,
    setup(ctx) { R = { progs: ctx.render.renderer.info.programs.length }; },
    script(tick, s) { s.clear(); s.hold('forward'); },
    assert(ctx) {
      const a = census(ctx.render.scene), b = census(ctx.render.viewmodel.scene);
      const mats = new Set();
      for (const sc of [ctx.render.scene, ctx.render.viewmodel.scene]) sc.traverse((o) => { for (const m of [].concat(o.material || [])) if (/^duel/.test(m.name)) mats.add(m.name); });
      const L = ctx.events.listeners || ctx.events.map || ctx.events._l;
      let heard = 0, known = false;
      if (L && L.forEach) { known = true; L.forEach((v, k) => { if (/^duel:/.test(k) && (v.size || v.length)) heard++; }); }
      return [
        ok('duelBoot 아님, 껍데기만 있음', ctx.duelBoot === false && ctx.duel.active === false && ctx.duel.disabled === true && !ctx.duel.arms),
        ok('결투 메시·조명 0', a.duel.length + b.duel.length === 0, [...a.duel, ...b.duel].join(' ')),
        ok('결투 재질 0', mats.size === 0, [...mats].join(' ')),
        ok('결투 이벤트 리스너 0', known && heard === 0, known ? heard : '리스너 목록을 찾지 못함'),
        ok('시간 배율 1, tick 시간이 옛 식과 같은 값', ctx.time.dt === 1 / 120 && ctx.time.t === ctx.time.tick * (1 / 120), `${ctx.time.dt} ${ctx.time.t}`),
        ok('옛 무기·조작·적이 그대로', !ctx.weapons.disabled && ctx.player.tuning.sprintSpeed === 6.6 && ctx.input.bindings.Mouse0 === 'fire' && ctx.render.fx.radial === undefined),
        ok('늦은 셰이더 컴파일 0', ctx.render.renderer.info.programs.length === R.progs, `${R.progs}`),
      ];
    },
  },
  {
    name: 'duel_clock',
    desc: '히트스톱·슬로 모션: 실제 시간으로 끝나고, 0 이 되지 않으며, 멈춘 동안에도 시선은 움직인다',
    maxTicks: 700,
    setup(ctx) {
      ctx.duel.start({ ready: 0, foe: false });
      R = { t0: ctx.time.tick, stop: 0, minK: 9, slow: [], yaw: [], stepBack: 0, lastT: ctx.time.t, ev: [], jump: 0, lastK: 1 };
      ctx.events.on(DEV.SLOW, (p) => R.ev.push([p.on, ctx.time.tick - R.t0]));
    },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      if (n === 60) { R.yaw0 = ctx.player.yaw; ctx.duel.clock.stop(0.08); }
      if (n > 60 && n < 72) s.look(6, 0);
      if (n === 200) ctx.duel.clock.slow(0.3, 0.5, 'test');
      if (n === 450) { ctx.duel.clock.stop(0.08); ctx.duel.clock.slow(0.35, 0.22, 'test2', { afterStop: true }); }
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, k = ctx.time.dt * 120;
      R.minK = Math.min(R.minK, k);
      if (ctx.time.t < R.lastT) R.stepBack++;
      R.lastT = ctx.time.t;
      if (n >= 60 && n < 120 && ctx.time.stop < 0.05) R.stop++;
      if (n === 70) R.yaw1 = ctx.player.yaw;
      if (n >= 200 && n < 330 && k < 0.999) R.slow.push(k);
      if (n > 200 && n < 330) R.jump = Math.max(R.jump, Math.abs(k - R.lastK));
      R.lastK = k;
      return n >= 640;
    },
    assert(ctx) {
      const full = R.slow.filter((k) => Math.abs(k - 0.3) < 0.005).length;
      return [
        ok('히트스톱 0.08 s = 10틱', R.stop >= 9 && R.stop <= 11, `${R.stop}틱`),
        ok('시간이 0 이 되지 않고 뒤로 가지 않는다', R.minK > 0.005 && R.stepBack === 0, `min ${R.minK.toFixed(3)}`),
        ok('멈춘 동안 시선이 움직인다', Math.abs(R.yaw1 - R.yaw0) > 0.02, `Δyaw ${(R.yaw1 - R.yaw0).toFixed(3)} rad`),
        ok('슬로 0.3 배가 실제 0.5 s 안에 끝난다', full >= 48 && full <= 60 && R.slow.length <= 84, `0.3배 ${full}틱, 전체 ${R.slow.length}틱`),
        ok('배율이 튀지 않는다(틱당 변화)', R.jump < 0.25, R.jump.toFixed(3)),
        ok('히트스톱 뒤에 이어지는 슬로', R.ev.length === 4 && R.ev[2][0] && R.ev[2][1] >= 458 && R.ev[2][1] <= 464, JSON.stringify(R.ev)),
        ok('끝나면 정확히 1', ctx.time.slow === 1 && ctx.time.stop === 1 && ctx.time.dt === 1 / 120),
      ];
    },
  },
  {
    name: 'duel_clock_chain',
    desc: '정지에서 느린 구간으로: 정상 속도의 틱 없이 0.03 → 0.35 로 올라가 0.22 s 머물고 0.11 s 에 걸쳐 돌아온다. 느린 구간이 없는 정지는 0.3 → 0.7 → 1. 되찌르기가 끊어도 뒤로 가지 않는다',
    maxTicks: 520,
    setup(ctx) { ctx.duel.start({ ready: 0, foe: false }); R = { t0: ctx.time.tick, k: [], view: [] }; },
    script(tick, s, ctx) {
      const n = tick - R.t0, c = ctx.duel.clock; s.clear();
      if (n === 40) c.stop(0.08);
      if (n === 120 || n === 260) { c.stop(0.08); c.slow(0.35, 0.22, 'test', { afterStop: true }); }
      if (n === 260 + 14) c.cancelSlow(0.08);               // pressed while the two scales are still handing over
      if (n === 400) { c.slow(0.32, 0.5, 'test'); c.stop(0.09); }                                          // the last blow: both at once
    },
    until(ctx) { const n = ctx.time.tick - R.t0; R.k[n] = ctx.time.dt * 120; R.view[n] = ctx.time.slow; return n >= 500; },
    assert() {
      const f = (a) => a.map((x) => x.toFixed(2)).join(' '), up = (a) => a.every((x, i) => !i || x >= a[i - 1] - 1e-9);
      const open = (from) => { let i = from + 1; while (R.k[i] < 0.05) i++; return i; };                 // first tick after the stop
      const plain = R.k.slice(open(40), open(40) + 4), a = open(120), held = R.k.slice(a, a + 60).findIndex((x) => x > 0.3501), tail = R.k.slice(a + held, a + held + 20), full = tail.findIndex((x) => x === 1) + 1;
      const flat = R.k.slice(a, a + held).filter((x) => x > 0.3499).length, cut = R.k.slice(open(260), open(260) + 24), kill = R.k.slice(open(400), open(400) + 30);
      return [
        ok('느린 구간이 없는 정지의 해제: 0.3, 0.7, 1', Math.abs(plain[0] - 0.3) < 1e-9 && Math.abs(plain[1] - 0.7) < 1e-9 && plain[2] === 1 && plain[3] === 1, f(plain)),
        ok('정지 → 느린 구간: 단조롭게 올라가고 0.35 를 넘는 틱이 없다', up(R.k.slice(a - 1, a + held + 20)) && a - 121 === 10 && held > 0, f(R.k.slice(a - 1, a + 6))),
        ok('0.35 배가 실제 0.22 s 머문다', flat >= 26 && flat <= 28, `${flat}틱`),
        ok('0.10~0.12 s 에 걸쳐 정확히 1 로', full >= 12 && full <= 15 && tail[19] === 1, `${full}틱: ${f(tail.slice(0, 15))}`),
        ok('시점과 다리의 배율은 한 틱에 0.25 넘게 변하지 않는다', R.view.every((x, i) => !i || R.view[i - 1] === undefined || Math.abs(x - R.view[i - 1]) < 0.25)),
        ok('넘어가는 도중에 끊어도 느려지지 않고 1 로', up(cut) && cut[23] === 1, f(cut.slice(0, 16))),
        ok('마지막 타격(정지와 느린 구간이 함께)도 0.32 를 넘지 않는다', up(kill.slice(0, 20)) && Math.max(...kill.slice(0, 20)) <= 0.3201, f(kill.slice(0, 5))),
      ];
    },
  },
  {
    name: 'duel_lens',
    desc: '손과 검에는 색수차와 충격파의 굴절이 걸리지 않는다(화소를 읽어 비교). 배경의 번짐은 평소에는 약하고 충격에만 커진다. 조준경의 빛은 손으로 세지 않는다',
    maxTicks: 200, fresh: true,
    setup(ctx) { ctx.duel.start({ ready: 99, foe: false }); R = { t0: ctx.time.tick, progs: ctx.render.renderer.info.programs.length }; },
    script(tick, s, ctx) { const n = tick - R.t0; s.clear(); s.hold('d_aim', n >= 70); },
    until(ctx) {
      const n = ctx.time.tick - R.t0, G = ctx.render, S = G.settings, rt = G.pipeline.sceneRT, gl = G.renderer.getContext();
      const cover = () => { const px = new Uint16Array(rt.width * rt.height * 4); G.renderer.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, px); return px; };
      if (n === 60) {
        const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, c0 = S.chroma;
        const shoot = (chroma, over = {}) => {
          S.chroma = chroma; G.fxOverride = { shake: 0, chroma: 0, distortions: [], ...over }; G.render(); G.fxOverride = null; S.chroma = c0;
          const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); return b;
        };
        const ref = shoot(0), A = cover(), at = (i) => { const x = Math.min(rt.width - 1, Math.floor(((i % W) + 0.5) * rt.width / W)), y = Math.min(rt.height - 1, Math.floor((Math.floor(i / W) + 0.5) * rt.height / H)); return A[(y * rt.width + x) * 4 + 3]; };
        const diff = (b) => { const o = { hand: 0, handN: 0, world: 0, worldN: 0 }; for (let i = 0; i < W * H; i++) { const a = at(i), d = Math.max(Math.abs(b[i * 4] - ref[i * 4]), Math.abs(b[i * 4 + 1] - ref[i * 4 + 1]), Math.abs(b[i * 4 + 2] - ref[i * 4 + 2])); if (a >= 0x3bff) { o.handN++; o.hand = Math.max(o.hand, d); } else if (a === 0) { o.worldN++; o.world += d; } } o.world /= o.worldN; return o; };
        const p = G.camera.position.clone().add(ctx.duel.arms.anchors.guard.clone().sub(G.camera.position).normalize().multiplyScalar(4));
        R.rest = diff(shoot(c0)); R.hit = diff(shoot(c0, { shake: 1 })); R.pulse = diff(shoot(0, { chroma: 0.42 })); R.wave = diff(shoot(0, { distortions: [{ position: p, radius: 1.6, strength: 1 }] }));
      }
      if (n === 130) {
        G.render(); const A = cover(), r = Math.round(rt.height * 0.05); let hit = 0, all = 0;          // inside the ring, over the crosshair: world, not hand
        for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { all++; if (A[(((rt.height >> 1) + y) * rt.width + (rt.width >> 1) + x) * 4 + 3] > 0) hit++; }
        R.sight = hit / all; R.aim = ctx.duel.act.aim01;
      }
      return n >= 130;
    },
    assert(ctx) {
      const j = (o) => `손 최대 ${o.hand}/255 (${o.handN} px), 배경 평균 ${o.world.toFixed(2)}`;
      return [
        ok('평소의 색수차는 손과 검을 한 화소도 바꾸지 않는다', R.rest.handN > 2000 && R.rest.hand <= 1, j(R.rest)),
        ok('타격의 흔들림에서도 손은 그대로, 배경은 세 배 넘게 번진다', R.hit.hand <= 1 && R.hit.world > R.rest.world * 3 && R.rest.world > 0, j(R.hit)),
        ok('충전한 별창의 짧은 번짐은 손까지 덮는다', R.pulse.hand > 8 && R.pulse.world > R.rest.world, j(R.pulse)),
        ok('손 뒤의 충격파는 배경만 굽힌다', R.wave.hand <= 1 && R.wave.world > 0.05, j(R.wave)),
        ok('조준경 안은 손이 아니라 배경이다', R.aim > 0.99 && R.sight < 0.02, `조준 ${R.aim}, 손으로 센 화소 ${(R.sight * 100).toFixed(1)} %`),
        ok('늦은 셰이더 컴파일 0', ctx.render.renderer.info.programs.length === R.progs, R.progs),
      ];
    },
  },
  {
    name: 'duel_speeds',
    desc: '자동 질주 8.5 m/s, 슬라이드가 질주보다 빠름, 순보 재사용 2초, 보이지 않는 벽이 몸만 막음',
    maxTicks: 1500,
    setup(ctx) {
      ctx.duel.start({ ready: 0, foe: false, playerAt: { position: new THREE.Vector3(0, 0.6, -47), yaw: 0 } });
      R = { t0: ctx.time.tick, sprint: 0, slide: 0, dashes: [], maxX: 0, minZ: 0, from: null, dashLen: 0 };
      ctx.events.on(DEV.DASH, () => { R.dashes.push(ctx.time.tick); if (!R.from) R.from = ctx.player.position.clone(); });
    },
    script(tick, s, ctx) {
      const n = tick - R.t0; s.clear();
      if (n < 330) s.hold('forward');
      if (n === 200) s.tap('crouch');
      if (n === 360) ctx.player.teleport(new THREE.Vector3(0, 0.6, -60), Math.PI / 2, 0);
      if (n > 400 && n < 900) s.tap('d_dash');           // hammering the key
      if (n >= 900) s.hold('forward');                    // into the west wall
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, v = flat(ctx.player.velocity);
      if (n > 150 && n < 200) R.sprint = Math.max(R.sprint, v);
      if (ctx.player.state === 'slide' && n < 330) R.slide = Math.max(R.slide, v);
      if (R.from && !R.dashLen && !ctx.player.dashing && n > 405) R.dashLen = flat(new THREE.Vector3().subVectors(ctx.player.position, R.from));
      R.maxX = Math.max(R.maxX, Math.abs(ctx.player.position.x));
      return n >= 1080;
    },
    assert(ctx) {
      const gap = R.dashes.length > 1 ? (R.dashes[1] - R.dashes[0]) / 120 : 99;
      const o = ctx.player.eye.clone(), d = new THREE.Vector3(-1, 0, 0);
      const h = ctx.physics.raycast(o, d, 40, { hitboxes: false });
      return [
        ok('질주 8.5 ± 0.3 m/s (키를 누르지 않고)', Math.abs(R.sprint - 8.5) <= 0.3, `${R.sprint.toFixed(2)} m/s`),
        ok('슬라이드 최고 속도 > 질주', R.slide > R.sprint + 0.5, `${R.slide.toFixed(2)} m/s`),
        ok('순보 재사용 ≤ 2.5 s', gap <= 2.5 && gap >= 1.5, `${gap.toFixed(2)} s, ${R.dashes.length}회`),
        ok('순보 거리 5 m 이상', R.dashLen > 5, `${R.dashLen.toFixed(2)} m`),
        ok('보이지 않는 벽이 몸을 막는다', R.maxX <= 7.45 && R.maxX > 7.1, `|x| 최대 ${R.maxX.toFixed(2)}`),
        ok('같은 벽을 시선은 통과한다', !h || h.point.x < -7.8, h ? `x=${h.point.x.toFixed(2)}` : '맞은 것 없음'),
      ];
    },
  },
  {
    name: 'duel_core_blows',
    desc: '타격 경로: 근접 1타는 12틱 안에 적중, 찌르기만 히트스톱, 멀면 검기, 별창 관통 피해, 쳐내기 정확/보통/회피/피격 판정',
    maxTicks: 1400,
    setup(ctx) {
      const V3 = THREE.Vector3;
      ctx.duel.start({ ready: 99, playerAt: { position: new V3(0, 0.6, -60), yaw: 0 }, foeAt: { position: new V3(0, 0.6, -62.6), yaw: Math.PI } });
      R = { t0: ctx.time.tick, hits: [], press: {}, stops: {}, parry: [], light: 0, lance: null, minD: 9 };
      ctx.events.on(DEV.HIT, (p) => R.hits.push({ id: p.id, n: ctx.time.tick - R.t0, ranged: p.ranged, amount: p.amount }));
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, d = ctx.duel; s.clear();
      for (const at of [30, 48, 66]) if (n === at) { s.tap('d_attack'); R.press[at] = n; }
      if (n === 200) ctx.player.teleport(new THREE.Vector3(0, 0.6, -50), 0, 0);
      if (n === 230) s.tap('d_attack');
      s.hold('d_aim', n >= 330 && n < 520);
      s.hold('d_attack', n >= 360 && n < 480);
      const blow = (amount) => d.combat.receive({ attack: 'test', source: 'melee', amount, position: ctx.player.eye.clone(), direction: new THREE.Vector3(0, 0, 1), attacker: d.foe.enemy });
      if (n === 600) s.tap('d_parry');
      if (n === 606) R.parry.push(blow(10));
      if (n === 760) s.tap('d_parry');
      if (n === 778) R.parry.push(blow(10));
      if (n === 900) s.tap('d_dash');
      if (n === 908) R.parry.push(blow(10));
      if (n === 1000) { R.hp = ctx.player.health; R.parry.push(blow(10)); R.hp -= ctx.player.health; }
      if (n === 1100) { s.tap('d_parry'); }
      if (n === 1104) R.parry.push(d.combat.receive({ attack: 'test', source: 'melee', amount: 10, position: ctx.player.eye.clone(), direction: new THREE.Vector3(0, 0, -1), attacker: d.foe.enemy }));
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, id = ctx.duel.act.id;
      if (ctx.time.stop < 0.05) R.stops[id] = (R.stops[id] || 0) + 1;
      R.light = Math.max(R.light, ctx.duel.combat.lights.length);
      return n >= 1200;
    },
    assert(ctx) {
      const h = R.hits, near = h.filter((x) => !x.ranged), dt1 = near.length ? near[0].n - 30 : 99;
      const lance = h.find((x) => x.id === 'lance_fire'), light = h.find((x) => x.ranged && x.id !== 'lance_fire');
      return [
        ok('근접 1타 적중 ≤ 12틱', dt1 <= 12, `${dt1}틱`),
        ok('베기 → 되베기 → 찌르기가 이어진다', near.map((x) => x.id).join(' ').startsWith('slash1 slash2 thrust'), near.map((x) => `${x.id}@${x.n}`).join(' ')),
        ok('히트스톱은 찌르기·충전샷·정확한 쳐내기에만', !R.stops.slash1 && !R.stops.slash2 && R.stops.thrust >= 5 && R.stops.thrust <= 11 && R.stops.lance_fire >= 9, JSON.stringify(R.stops)),
        ok('멀면 검기가 날아가 맞는다', R.light === 1 && light && light.id === 'slash1', light ? `${light.amount.toFixed(0)} 피해` : '없음'),
        ok('충전한 별창 피해', lance && lance.amount >= 200, lance ? lance.amount.toFixed(0) : '없음'),
        ok('쳐내기 정확 → 보통 → 순보 회피 → 피격 → 뒤에서 온 공격은 못 막음', R.parry.join(' ') === 'perfect parry dodge hit hit', R.parry.join(' ')),
        ok('피격 피해 10', Math.abs(R.hp - 10) < 0.01, R.hp),
      ];
    },
  },
  {
    name: 'duel_menu_flow',
    desc: '타이틀 「전투 시연」 클릭 → 결투 시작, 일시정지에서 다시 겨루기, 쓰러진 뒤 다시 도전 (진짜 메뉴 요소를 클릭)',
    maxTicks: 1000,
    setup(ctx) {
      R = { t0: ctx.time.tick, log: {} };
      ctx.flags.menus = true;
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, d = ctx.duel; s.clear();
      const click = (sel, text) => {
        const e = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim() === text);
        if (e) e.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return !!e;
      };
      const note = (k) => { R.log[k] = [ctx.hud.menuState, d.state, d.act.serial, ctx.player.health, Math.round(ctx.player.position.z)]; };
      if (n === 20) { R.items = [...document.querySelectorAll('.wm-mode')].map((x) => x.textContent.trim() + (x.classList.contains('on') ? '*' : '')); note('title'); R.c0 = click('.wm-mode', '전투 시연'); }
      if (n === 24) { note('start'); R.foe0 = !!d.foe.enemy; }
      s.hold('forward', n > 30 && n < 200);
      if (n === 210) ctx.hud.menu('pause');
      if (n === 230) { note('pause'); R.c1 = click('.wm-item', '처음부터 다시 겨루기'); }
      if (n === 232) note('restart');
      if (n === 300) ctx.player.damage(500, { kind: 'melee' });
      if (n === 303) note('lost');
      if (n === 560) { note('death'); document.querySelector('.wm-death').dispatchEvent(new MouseEvent('click', { bubbles: true })); }
      if (n === 563) note('retry');
    },
    until(ctx) { return ctx.time.tick - R.t0 >= 580; },
    assert() {
      const L = R.log, is = (k, menu, state) => L[k] && L[k][0] === menu && L[k][1] === state;
      return [
        ok('타이틀에 두 항목, 전투 시연이 기본', R.items && R.items.join(' ') === '임무 시작 전투 시연*', String(R.items)),
        ok('클릭하면 바로 시작', is('title', 'title', 'off') && R.c0 && is('start', null, 'ready') && R.foe0, JSON.stringify([L.title, L.start])),
        ok('일시정지 → 처음부터 다시: 시작 위치로', is('pause', 'pause', 'fight') && L.pause[4] < -52 && R.c1 && is('restart', null, 'ready') && L.restart[4] === -50, JSON.stringify([L.pause, L.restart])),
        ok('쓰러지면 lost → 사망 메뉴 → 다시 도전', is('lost', null, 'lost') && is('death', 'death', 'lost') && is('retry', null, 'ready') && L.retry[3] === 100, JSON.stringify([L.lost, L.death, L.retry])),
      ];
    },
  },
  {
    name: 'duel_win_restart',
    desc: '석상이 부서지면 승리 → 예를 갖춤, 곧바로 세 번 다시 겨뤄도 새 몸이 온전하게 나온다. 느린 시간에는 돌 더미도 느리게 무너진다',
    maxTicks: 1600,
    trace: ['duel:state'],
    setup(ctx) {
      ctx.duel.start({ ready: 0 });
      R = { t0: ctx.time.tick, states: [], acts: new Set(), bodies: [], fall: [] };
      ctx.events.on(DEV.STATE, (p) => R.states.push(p.state));
      ctx.events.on(DEV.ACTION, (p) => R.acts.add(p.id));
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, d = ctx.duel; s.clear();
      const kill = () => { const e = d.foe.enemy; ctx.spells.dealDamage(e, 9000, { part: 'body', kind: 'slash1', position: e.position.clone().setY(1.6), direction: new THREE.Vector3(0, 0, -1), attacker: ctx.player, poise: 0, strength: 1 }); };
      if (n === 60) kill();
      if (n === 340 || n === 460 || n === 580) d.restart();
      if (n === 400 || n === 520) kill();
      if (n === 700) { const e = d.foe.enemy; R.bodies.push(e.alive && e.health === e.maxHealth); }
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, d = ctx.duel;
      if (n === 330) R.after = d.state;
      if ([345, 465, 585].includes(n)) R.bodies.push(!!d.foe.enemy && d.foe.enemy.alive && d.foe.enemy.health === d.foe.FOE.health && d.state === 'fight');
      return n >= 720;
    },
    assert(ctx) {
      return [
        ok('체력 0 → won, 결투는 끝난 상태로 남는다', R.after === 'won' && R.states[0] === 'won', R.states.join(' ')),
        ok('승리하면 예를 갖춘다', R.acts.has('salute'), [...R.acts].join(' ')),
        ok('연속 재시작마다 온전한 새 몸', R.bodies.length === 4 && R.bodies.every(Boolean), String(R.bodies)),
        ok('살아 있는 적은 항상 하나', ctx.ai.enemies.filter((e) => e.alive).length === 1),
      ];
    },
  },
  {
    name: 'duel_tape',
    desc: '녹음 테이프: 소리 엔진 없이도 모든 큐가 시각·위치·음량과 함께 기록되고, 멈추면 더 쌓이지 않는다',
    maxTicks: 300,
    setup(ctx) { ctx.duel.start({ ready: 99, foe: false }); R = { t0: ctx.time.tick, h: null }; },
    script(tick, s, ctx) {
      const n = tick - R.t0, D = ctx.audio.director; s.clear();
      if (n === 10) { R.tape = D.startTape(); R.names = Object.keys(D.sounds); }
      if (n === 40) R.h = D.cue(R.names[0], { position: new THREE.Vector3(1, 2, 3), volume: 0.5 });
      if (n === 70 && R.h) { R.h.setVolume(0.2); R.h.stop(0.1); }
      s.hold('forward', n > 80 && n < 200);
      if (n === 220) { R.count = R.tape.events.length; D.stopTape(); D.cue(R.names[0], {}); }
    },
    until(ctx) { return ctx.time.tick - R.t0 >= 240; },
    assert() {
      const e = R.tape.events.find((x) => x.name === R.names[0]) || {};
      return [
        ok('큐 기록(시각·위치·음량)', Math.abs(e.t - 0.25) < 0.02 && e.position && e.position.x === 1 && e.volume === 0.5, JSON.stringify(e).slice(0, 160)),
        ok('음량 변화와 정지 기록', e.env && e.env.length === 1 && e.stop && Math.abs(e.stop.t - 0.5) < 0.02, JSON.stringify([e.env, e.stop])),
        ok('게임 소리도 담긴다(발소리)', R.tape.events.some((x) => /^fs_/.test(x.name)), [...new Set(R.tape.events.map((x) => x.name))].join(' ')),
        ok('멈춘 뒤에는 쌓이지 않는다', R.tape.events.length === R.count, `${R.count} → ${R.tape.events.length}`),
      ];
    },
  },
];
