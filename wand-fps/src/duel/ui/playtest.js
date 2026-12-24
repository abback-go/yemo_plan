// OWNER: duel/ui. What the player is shown and what the menus really do.
import * as THREE from 'three';
import { DEV } from '../events.js';
import { RANGE, KEY } from './options.js';

const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HZ = 120;
let R = {};
const check = (name, pass, detail) => { R.checks.push(ok(name, pass, detail)); };

/** Runs a generator as the input script: one step per tick, `yield* wait(n)` lets n ticks pass. */
function play(body) {
  return {
    script(tick, s, ctx) {
      s.clear(); R.s = s; R.tick = tick;
      for (const k in R.hold || {}) s.hold(k, R.hold[k]);
      if (!R.it) R.it = body(ctx);
      if (!R.done) R.done = !!R.it.next().done;
    },
    until: () => R.done,
    assert(ctx, ticks) { if (!R.done) check('시나리오가 끝까지 돌았다', false, `${ticks}틱에서 멈춤`); return R.checks; },
  };
}
function* wait(n) { for (let i = 0; i < n; i++) yield; }
function* until(fn, max) { for (let i = 0; i < max; i++) { if (fn()) return i; yield; } return -1; }
const init = () => { R = { checks: [], hold: {}, it: null, done: false }; };

const shown = (sel) => { const n = document.querySelector(sel); return !!n && n.getClientRects().length > 0; };
const down = (n, init2 = {}) => n.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, ...init2 }));
const click = (n) => n.dispatchEvent(new MouseEvent('click', { bubbles: true }));
/** Every text the panel holds fits its box and stays inside the picture. */
function misfits(sel) {
  const bad = [], W = window.innerWidth, H = window.innerHeight;
  for (const n of document.querySelectorAll(`${sel} *`)) {
    if (!n.getClientRects().length || n.tagName === 'svg' || n.closest('svg')) continue;
    const b = n.getBoundingClientRect(), own = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    if (own && (b.left < -1 || b.top < -1 || b.right > W + 1 || b.bottom > H + 1)) bad.push(`${n.textContent.slice(0, 12)} 화면 밖`);
    if (own && n.scrollWidth > n.clientWidth + 2 && getComputedStyle(n).display !== 'inline') bad.push(`${n.textContent.slice(0, 12)} 넘침 ${n.scrollWidth}>${n.clientWidth}`);
  }
  return bad;
}

function* states(ctx) {
  const d = ctx.duel, U = d.ui, P = ctx.player, F = d.foe, st = () => U.state();
  const sandbag = (dist, foe = 'idle') => d.start({ ready: 0, foe, playerAt: { position: V(0, 0.6, -60), yaw: 0 }, foeAt: { position: V(0, 0.6, -60 - dist), yaw: Math.PI } });
  U.hints.forget();

  // ---------------------------------------------------------------- opening: the card never holds the keys
  d.start();
  yield* wait(10);
  R.s.tap('d_parry');
  yield; yield;
  check('제목 카드가 떠 있는 동안에도 누른 즉시 움직인다', d.act.id === 'parry' && st().card, `${d.act.id}, 카드 ${st().card}`);
  const cardT = yield* until(() => !st().card, 600);
  check('제목 카드는 2~3초 안에 물러난다', cardT > 0 && (cardT + 12) / HZ >= 1.5 && (cardT + 12) / HZ <= 3, `${((cardT + 12) / HZ).toFixed(2)}초`);
  yield* wait(60);
  const old = ['.wh-mm', '.wh-wpn', '.wh-cmp', '.wh-xh', '.wh-hm', '.wh-dmg', '.wh-obj', '.wh-feed', '.wh-warn'].filter(shown);
  check('옛 HUD는 하나도 보이지 않는다', old.length === 0, old.join(' ') || '없음');
  check('결투 HUD가 보인다(이름, 체력, 체간, 내 체력)', shown('.wd-foe-n') && shown('.wd-fb') && shown('.wd-poise') && shown('.wd-hp-b'), '');
  d.stop();
  check('결투가 끝나면 결투 HUD도 사라진다', !shown('.wd-root'), '');
  d.start(); yield* wait(40); R.s.tap('d_attack');
  const early = yield* until(() => !st().card, 200);
  check('첫 타격이 들어가면 카드는 바로 비켜 준다', early > 0 && early / HZ < 1.2 && st().run.hits > 0, `누른 뒤 ${(early / HZ).toFixed(2)}초`);
  d.stop();

  // ---------------------------------------------------------------- dot and sight
  sandbag(2.6);
  yield* wait(30);
  const dot0 = st().dot;
  check('두 번째 싸움부터는 카드 없이 막대가 바로 있다', !st().card && shown('.wd-fb'), `카드 ${st().card}`);
  // at rest the page is left alone: whatever is written has to be laid out and painted by the browser
  yield* wait(240);
  const writes = {}, eye = new MutationObserver(() => {}), note = () => { for (const m of eye.takeRecords()) { const n = m.target.nodeType === 1 ? m.target : m.target.parentElement, k = `${n.getAttribute('class') || n.tagName}.${m.attributeName || m.type}`; writes[k] = (writes[k] || 0) + 1; } };
  eye.observe(document.querySelector('.wd-root'), { subtree: true, childList: true, characterData: true, attributes: true });
  yield* wait(120); note(); eye.disconnect();
  const many = Object.values(writes).reduce((a, b) => a + b, 0);
  check('가만히 서 있으면 HUD는 화면을 다시 쓰지 않는다', many <= 12, `120틱에 ${many}번 ${JSON.stringify(writes)}`);
  R.hold.d_aim = true; yield* wait(30);
  const dotAim = st().dot;
  R.hold.d_aim = false; yield* wait(60);
  check('가운데 점은 평소에 보이고 조준 0.25초 안에 사라졌다가 돌아온다', dot0 > 0.95 && dotAim < 0.02 && st().dot > 0.95, `${dot0.toFixed(2)} → ${dotAim.toFixed(2)} → ${st().dot.toFixed(2)}`);

  // ---------------------------------------------------------------- blows given
  const hits = [];
  const off = ctx.events.on(DEV.HIT, (p) => hits.push({ id: p.id, tick: ctx.time.tick, mark: null }));
  d.restart(); yield* wait(30);
  for (let k = 0; k < 3; k++) { R.s.tap('d_attack'); yield* until(() => hits.length > k, 60); yield; yield; if (hits[k]) hits[k].mark = { ...st().last }; yield* wait(12); }
  const kinds = hits.map((h) => `${h.id}:${h.mark && h.mark.mark}`);
  check('적중 표시가 동작마다 다르다: 베기는 베인 방향의 획, 찌르기는 갈라지는 마름모', kinds.join(' ') === 'slash1:cut slash2:cut thrust:split', kinds.join(' '));
  const turn = hits.length > 1 ? Math.abs((((hits[0].mark.rot - hits[1].mark.rot) % 360) + 540) % 360 - 180) : 0;
  check('되베기의 획은 첫 베기와 반대쪽으로 달린다', turn > 120, `${turn.toFixed(0)}도`);
  check('적중 표시는 적중 뒤 두 틱 안에 화면에 있다', hits.every((h) => h.mark && st().now - h.mark.t < 5), '');
  const F0 = st().foe, lost = d.tally.damage / d.foe.enemy.maxHealth;
  check('석상 체력 막대: 맞은 만큼 줄고 잔상은 뒤따라 줄어든다', lost > 0.015 && Math.abs(1 - F0.hp - lost) < 0.002 && F0.ghost > F0.hp + 0.5 * lost, `준 피해 ${(lost * 100).toFixed(1)}%, 체력 ${F0.hp.toFixed(3)}, 잔상 ${F0.ghost.toFixed(3)}`);
  yield* wait(200);
  check('잔상은 1.7초 안에 체력까지 내려온다', Math.abs(st().foe.ghost - st().foe.hp) < 0.004, `${st().foe.ghost.toFixed(3)}`);
  check('기록: 적중 3, 연격 3', U.record().hits === 3 && U.record().combo === 3, JSON.stringify(U.record()));
  off();

  // ---------------------------------------------------------------- cooldown pips
  d.combat.refresh();
  R.hold.back = true; yield; R.s.tap('d_dash'); yield; R.hold.back = false; yield* wait(48);
  const cd = d.combat.cooldowns.dash.k, shownCd = st().me.dash.k;
  check('순보 표시는 실제 재사용 시간과 같다', cd < 0.5 && Math.abs(cd - shownCd) < 0.02, `${cd.toFixed(2)} / ${shownCd.toFixed(2)}`);
  R.s.tap('d_dash'); yield; yield; yield;
  check('아직 쓸 수 없는 순보를 누르면 표시가 거절한다', st().me.dash.denied, '');

  // ---------------------------------------------------------------- blows taken and stopped
  sandbag(2.4); P.setLook(Math.PI / 2, 0); yield* wait(20);     // he stands on the right hand
  const blow = (o = {}) => d.combat.incoming({ attack: 'combo', source: 'melee', damage: 24, position: P.position.clone().setY(1.7), direction: V(0, 0, 1), attacker: F.enemy, ...o });
  blow(); yield; yield;
  const w = st().wounds[0];
  check('맞은 쪽을 가리킨다(오른쪽에서 온 타격 → 오른쪽)', w > 60 && w < 120, `${w === undefined ? '없음' : w.toFixed(0)}도`);
  check('내 체력 막대와 붉은 가장자리', st().me.health < 0.8 && ctx.render.fx.damage > 0.2, `${st().me.health.toFixed(2)}, ${ctx.render.fx.damage.toFixed(2)}`);
  P.setLook(0, 0); yield* wait(60);
  R.s.tap('d_parry'); yield; yield; blow(); yield; yield;
  const good = st().last.mark; yield* wait(120);
  R.s.tap('d_parry'); yield; yield* wait(18); blow(); yield; yield;
  check('정확한 쳐내기와 보통 쳐내기의 표시가 다르다', good === 'perfect' && st().last.mark === 'parry', `${good} / ${st().last.mark}`);
  check('기록: 정확한 쳐내기 1, 받은 피해 24', U.record().perfect === 1 && U.record().taken === 24, JSON.stringify(U.record()));
  F.react('stagger', V(0, 0, -1)); ctx.events.emit(DEV.FOE, { phase: 'stagger', duration: 1.4, position: V(0, 1, 0), attack: null, level: 1 }); yield* wait(12);
  check('흐트러지면 체간 칸이 열린 틈으로 바뀐다', st().foe.open, '');

  // ---------------------------------------------------------------- out of sight
  U.hints.forget();
  sandbag(6, 'idle'); yield* wait(20);
  const e0 = st().edge.alpha;
  P.setLook(Math.PI * 0.75, 0); yield* wait(4);           // he is now behind the right shoulder
  F.force('dash'); ctx.events.emit(DEV.FOE, { phase: 'tell', attack: 'dash', duration: 0.55, position: F.enemy.position.clone(), level: 1 });
  yield* wait(12);
  const E = st().edge;
  check('눈앞의 석상에는 가장자리 표시가 없다', e0 < 0.05, e0.toFixed(2));
  check('등 뒤에서 시작한 공격은 0.1초 안에 가장자리에서 불붙는다', E.alpha > 0.85 && E.heat > 0.85 && shown('.wd-edge'), `보임 ${E.alpha.toFixed(2)}, 열 ${E.heat.toFixed(2)}`);
  check('돌아서야 하는 쪽에 뜬다', E.side === 1, `side ${E.side}`);
  P.setLook(0, 0); yield* wait(40);
  check('돌아서면 사라진다', st().edge.alpha < 0.1, st().edge.alpha.toFixed(2));

  // ---------------------------------------------------------------- hints
  U.hints.forget();
  sandbag(3); yield* wait(4);
  const tell = (phase, attack = 'combo') => ctx.events.emit(DEV.FOE, { phase, attack, duration: 0.42, position: F.enemy.position.clone(), level: 1 });
  tell('tell'); yield* wait(4);
  const h1 = st().hint.id;
  R.s.tap('d_parry'); yield; yield; blow(); yield* wait(40);
  const h2 = st().hint.id;
  tell('end'); yield* wait(10); tell('tell'); yield* wait(6);
  check('첫 예고에 쳐내기 [F]를 알리고, 해내면 사라져 다시 나오지 않는다', h1 === 'parry' && h2 !== 'parry' && st().hint.id !== 'parry', `${h1} → ${h2} → ${st().hint.id}`);
  tell('end'); tell('tell', 'beam'); yield* wait(6);
  check('광선의 첫 예고에는 순보를 알린다', st().hint.id === 'beam', st().hint.id);
  tell('end', 'beam'); sandbag(5); R.hold.d_aim = true; yield* wait(60);
  const c1 = st().hint.id; R.hold.d_aim = false; yield* wait(12);
  check('조준하고 가만히 있으면 충전을 알리고, 조준을 풀면 바로 거둔다', c1 === 'charge' && st().hint.id !== 'charge', `${c1} → ${st().hint.id}`);

  // ---------------------------------------------------------------- record panel
  sandbag(2.6); yield* wait(20);
  ctx.spells.dealDamage(F.enemy, 99999, { part: 'body', kind: 'thrust', position: F.enemy.position.clone().setY(1.8), direction: V(0, 0, -1), attacker: P });
  const fall = yield* until(() => d.state === 'won', 240);
  U.showResults(); yield* wait(150);
  check('기록 화면이 열리고 결투 HUD는 물러난다', fall >= 0 && shown('.wd-res') && !shown('.wd-foe'), `${d.state}, ${fall}틱`);
  const bad = misfits('.wd-res');
  check('기록 화면의 글자가 칸을 넘지 않는다', bad.length === 0, bad.join(', ') || '넘침 없음');
  ctx.hud.menu(null); yield; yield;
  const anim = document.getAnimations ? document.getAnimations().length : 0;
  check('CSS 애니메이션이 없다', anim === 0 && ![...document.styleSheets].some((s) => { try { return s.ownerNode.id === 'wd-style' && [...s.cssRules].some((r) => r.type === 7 || (r.style && (r.style.transitionDuration || r.style.animationName))); } catch { return false; } }), `${anim}개`);
}

function* optionsApply(ctx) {
  const d = ctx.duel, O = d.ui.options, P = ctx.player, base = { sens: 0.0022, shake: 0 };
  const sent = {}, setVolume = ctx.audio.setVolume, getEngine = ctx.audio.director.getEngine, engine = new Proxy(() => 0, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : engine), set: () => true, apply: () => engine });
  ctx.audio.setVolume = (bus, v) => { sent[bus] = v; };
  ctx.audio.director.getEngine = () => engine;
  d.start({ ready: 99, foe: 'idle' });
  yield* wait(10);
  base.shake = P.tuning.camera.shakeYaw; base.sens = ctx.input.sensitivity; const fov0 = ctx.render.camera.fov;
  check('소리 엔진이 늦게 떠도 음량이 전해진다', sent.master === 1 && sent.sfx === 1 && sent.music === 1, JSON.stringify(sent));

  O.set('shake', 50); O.set('flash', 0);
  check('화면 흔들림 50%: 카메라 흔들림이 절반', Math.abs(P.tuning.camera.shakeYaw - base.shake * 0.5) < 1e-9 && d.opts.shake === 0.5, `${base.shake} → ${P.tuning.camera.shakeYaw}`);
  check('번쩍임 0%가 duel.opts로 전해진다', d.opts.flash === 0, d.opts.flash);
  O.set('sensitivity', 2); yield; yield;
  check('마우스 감도 2배', Math.abs(ctx.input.sensitivity / base.sens - 2) < 1e-6, (ctx.input.sensitivity / base.sens).toFixed(3));
  const yaw0 = P.yaw; R.s.look(100, 0); yield; yield; yield;
  check('같은 손놀림에 시점이 두 배로 돈다', Math.abs(Math.abs(P.yaw - yaw0) - 100 * 0.0044) < 1e-4, `${Math.abs(P.yaw - yaw0).toFixed(4)} rad`);
  R.hold.d_aim = true; yield* wait(60);
  const a1 = ctx.input.sensitivity; O.set('aimSensitivity', 0.5); yield; yield;
  check('조준 감도는 조준 중에만 곱해진다', Math.abs(ctx.input.sensitivity / a1 - 0.5) < 0.01, (ctx.input.sensitivity / a1).toFixed(3));
  O.set('sensitivity', 1); yield; yield;
  check('조준하는 동안 바꾼 마우스 감도도 옳게 들어간다', Math.abs(ctx.input.sensitivity / a1 - 0.25) < 0.01, (ctx.input.sensitivity / a1).toFixed(3));
  R.hold.d_aim = false; yield* wait(60);
  check('조준을 풀면 원래 감도로 돌아온다', Math.abs(ctx.input.sensitivity - base.sens) < 1e-9, ctx.input.sensitivity);
  O.set('fov', 85); yield* wait(6);
  check('시야각이 바로 바뀐다', Math.abs(ctx.render.camera.fov - fov0 - 13) < 0.6, `${fov0.toFixed(1)} → ${ctx.render.camera.fov.toFixed(1)}`);
  O.set('sfx', 50); O.set('music', 0); O.set('master', 80);
  check('음량: 효과음 50% = 1/4, 음악 0, 전체 80%', Math.abs(sent.sfx - 0.25) < 1e-6 && sent.music === 0 && Math.abs(sent.master - 0.64) < 1e-6, JSON.stringify(sent));
  sent.sfx = -1; ctx.game.setPaused(true); yield; yield; yield; yield; const quiet = sent.sfx;
  ctx.game.setPaused(false); yield; yield; yield; yield;
  check('일시정지가 효과음 음량을 되돌려 놓지 못한다', quiet > 0 && quiet < 0.1 && Math.abs(sent.sfx - 0.25) < 1e-6, `${quiet.toFixed(3)} → ${sent.sfx}`);

  // ---------------------------------------------------------------- memory
  const box = new Map(), store = { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => { box.set(k, v); } };
  O.use(store); O.set('shake', 35); O.set('fov', 66);
  const kept = JSON.parse(box.get(KEY));
  O.reset(); box.set(KEY, JSON.stringify({ ...kept, sfx: 1e9, music: 'x', junk: 1 }));
  const had = O.use(store);
  check('저장한 값이 돌아오고, 이상한 값은 범위 안으로', had && O.get('shake') === 35 && O.get('fov') === 66 && O.get('sfx') === 100 && O.get('music') === RANGE.music[3] && d.opts.shake === 0.35, JSON.stringify(O.values));
  box.set(KEY, '{깨진'); let threw = false;
  try { O.use(store); O.use({ getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } }); O.set('shake', 60); O.use(null); O.set('shake', 65); } catch { threw = true; }
  check('저장소가 없거나 거절하거나 깨져 있어도 설정은 듣는다', !threw && d.opts.shake === 0.65, `${threw ? '예외' : '예외 없음'}, ${d.opts.shake}`);

  // ---------------------------------------------------------------- the page itself
  O.reset(); ctx.flags.menus = true; ctx.hud.menu('pause'); yield* wait(40);
  check('일시정지 화면: 설정 아홉 줄과 조작표', document.querySelectorAll('.wd-opt').length === 9 && document.querySelectorAll('.wd-ctls .wm-c').length >= 10, `${document.querySelectorAll('.wd-opt').length}줄`);
  const bad = [...misfits('.wd-panel'), ...misfits('.wd-pause')];
  check('글자가 칸을 넘지 않는다', bad.length === 0, bad.join(', ') || '넘침 없음');
  const rail = document.querySelector('.wd-sl-r').getBoundingClientRect(), track = document.querySelector('.wd-sl');
  const at = (u) => ({ bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: rail.left + rail.width * u, clientY: rail.top });
  track.dispatchEvent(new PointerEvent('pointerdown', at(0.25))); const s1 = O.get('shake');
  track.dispatchEvent(new PointerEvent('pointermove', at(0.7))); const s2 = O.get('shake');
  track.dispatchEvent(new PointerEvent('pointerup', at(0.7))); track.dispatchEvent(new PointerEvent('pointermove', at(0.1)));
  check('막대를 누르고 끌면 값이 따라오고 놓으면 멈춘다', s1 === 25 && s2 === 70 && O.get('shake') === 70, `${s1} → ${s2} → ${O.get('shake')}`);
  O.reset(); const K = d.ui.key; K('ArrowDown'); K('ArrowDown'); K('ArrowDown'); K('ArrowLeft'); K('ArrowLeft');
  check('키보드로도 고르고 바꾼다', O.get('shake') === 90, O.get('shake'));
  const Q = d.arena.quality, was = Q.setting, seg = [...document.querySelectorAll('.wd-seg span')];
  down(seg[Q.tiers.indexOf('low')]); yield; yield;
  const low = Q.setting; Q.set(was);
  check('화질: 자동, 높음, 중간, 낮음이 arena의 단계를 바꾼다', seg.map((n) => n.textContent).join(' ') === '자동 높음 중간 낮음' && low === 'low' && Q.setting === was, `${seg.map((n) => n.textContent).join(' ')} / ${low}`);
  down(document.querySelector('.wd-reset')); yield;
  check('기본값으로', O.untouched, JSON.stringify(O.values));
  Q.set(was); ctx.hud.menu(null); ctx.flags.menus = false;
  ctx.audio.setVolume = setVolume; ctx.audio.director.getEngine = getEngine;
}

function* restartFlow(ctx) {
  const d = ctx.duel, P = ctx.player, F = d.foe;
  const layer = (sel) => [...document.querySelectorAll('.wm-layer')].find((n) => n.querySelector(sel));
  const listeners = () => [...ctx.events.map.values()].reduce((n, l) => n + l.length, 0);
  const nodes = () => document.querySelectorAll('#hud *, #ui *').length;
  const programs = () => ctx.render.renderer.info.programs.length;
  let dom = 0; const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (...a) { dom++; return add.apply(this, a); };
  EventTarget.prototype.removeEventListener = function (...a) { dom--; return rem.apply(this, a); };

  // ---------------------------------------------------------------- title -> fight
  ctx.flags.menus = true;
  yield* until(() => ctx.hud.menuState === 'title', 20);
  const progs = programs();
  click([...document.querySelectorAll('.wm-mode')].pop());
  yield* until(() => d.state === 'ready', 10);
  check('타이틀의 「전투 시연」이 바로 결투를 연다', d.active && ctx.hud.menuState === null, `${d.state}, 메뉴 ${ctx.hud.menuState}`);
  yield* wait(30);
  /** Is the fight at its opening again? Asked on the tick after the answer. */
  const opening = (label, t0) => {
    const e = F.enemy, S = d.ui.state();
    const good = d.active && ctx.hud.menuState === null && P.alive && P.health === P.maxHealth && P.position.distanceTo(V(0, 0.6, -50)) < 0.3
      && e && e.alive && e.health === e.maxHealth && F.poise === F.maxPoise && ctx.ai.enemies.filter((x) => x.alive).length === 1
      && d.act.id === 'idle' && ctx.time.slow === 1 && ctx.time.stop === 1 && S.run.hits === 0 && S.run.taken === 0 && d.fightT < 0.1;
    check(`${label}: 플레이어와 석상이 처음 상태`, good, `체력 ${P.health}/${e && e.health}, 체간 ${F.poise}, 석상 ${ctx.ai.enemies.length}, ${d.state}, 메뉴 ${ctx.hud.menuState}`);
    return ctx.time.tick - t0;
  };
  /** From the answer to a sword that obeys, and to a foe that acts. */
  function* back(label, answer) {
    yield* wait(1);
    const t0 = ctx.time.tick; answer(); yield; yield;
    opening(label, t0);
    R.s.tap('d_attack'); yield; yield;
    const cut = d.act.id === 'slash1' ? ctx.time.tick - t0 : 999;
    yield* until(() => d.state === 'fight', 240);
    const t = (ctx.time.tick - t0) / HZ;
    check(`${label}: 1초 안에 다시 싸움`, cut <= 6 && t < 1, `검은 ${(cut * 1000 / HZ).toFixed(0)} ms, 석상은 ${t.toFixed(2)}초 뒤`);
    yield* wait(20);
  }
  const kill = () => ctx.spells.dealDamage(F.enemy, 99999, { part: 'body', kind: 'thrust', position: F.enemy.position.clone().setY(1.8), direction: V(0, 0, -1), attacker: P });

  // ---------------------------------------------------------------- win -> the record -> again
  yield* until(() => d.state === 'fight', 400);
  kill(); const tw = ctx.time.tick; let saluted = false;
  const tr = yield* until(() => { saluted = saluted || d.act.id === 'salute'; return ctx.hud.menuState === 'results'; }, 900);
  check('이기면 예를 갖춘 뒤 4초 안에 기록이 열린다', saluted && tr > 0 && (ctx.time.tick - tw) / HZ < 4, `${((ctx.time.tick - tw) / HZ).toFixed(2)}초, 예 ${saluted}`);
  down(layer('.wd-res')); yield* wait(4);
  check('싸움의 마지막 클릭이 기록을 넘기지 않는다', ctx.hud.menuState === 'results', ctx.hud.menuState);
  yield* wait(120);
  yield* back('승리 뒤 다시 하기', () => down(layer('.wd-res')));

  // ---------------------------------------------------------------- death -> again
  P.damage(500, { kind: 'combo', attacker: F.enemy, position: P.position.clone(), direction: V(0, 0, 1) });
  const td = yield* until(() => ctx.hud.menuState === 'death', 240);
  check('쓰러지면 0.5초 안에 다시 도전할 수 있는 화면', td >= 0 && td / HZ <= 0.5, `${(td / HZ).toFixed(2)}초`);
  yield* wait(54);
  yield* back('쓰러진 뒤 다시 도전', () => down(layer('.wm-death-t')));

  // ---------------------------------------------------------------- pause -> again, five more rounds for leaks
  const before = { bus: listeners(), dom, nodes: nodes(), scene: ctx.render.scene.children.length };
  yield* back('일시정지에서 처음부터', () => { ctx.hud.menu('pause'); down([...document.querySelectorAll('.wd-pause .wm-item')][1]); });
  for (let k = 0; k < 5; k++) {
    d.combat.force('thrust'); yield* wait(40);
    if (k % 2) { P.damage(500, { kind: 'combo', attacker: F.enemy, direction: V(0, 0, 1) }); yield* until(() => ctx.hud.menuState === 'death', 240); yield* wait(60); down(layer('.wm-death-t')); } else { ctx.hud.menu('pause'); yield; d.ui.key('ArrowDown'); d.ui.key('Enter'); }
    yield* wait(60);
  }
  const after = { bus: listeners(), dom, nodes: nodes(), scene: ctx.render.scene.children.length };
  check('다시 시작을 되풀이해도 구독과 화면 요소가 늘지 않는다', JSON.stringify(before) === JSON.stringify(after), `${JSON.stringify(before)} → ${JSON.stringify(after)}`);

  // ---------------------------------------------------------------- to the title and in again
  ctx.hud.menu('pause'); yield; down([...document.querySelectorAll('.wd-pause .wm-item')][2]); yield* wait(4);
  check('타이틀로: 결투를 접고 첫 화면으로', ctx.hud.menuState === 'title' && !d.active && !ctx.flags.viewmodel && ctx.ai.enemies.length === 0, `${ctx.hud.menuState}, 결투 ${d.active}`);
  yield* wait(120);
  click([...document.querySelectorAll('.wm-mode')].pop()); yield* wait(6);
  check('타이틀에서 다시 들어가면 새 결투', d.active && ctx.flags.viewmodel && F.enemy && F.enemy.health === F.enemy.maxHealth && d.ui.state().card, d.state);
  yield* wait(240);
  check('그동안 새 셰이더 0개', programs() === progs, `${progs} → ${programs()}`);
  EventTarget.prototype.addEventListener = add; EventTarget.prototype.removeEventListener = rem;
  ctx.flags.menus = false;
}

export default [
  { name: 'duel_ui_states', desc: '결투 HUD의 모든 상태: 제목 카드, 가운데 점, 적중·쳐내기 표시, 피격 방향, 막대와 잔상, 재사용 표시, 화면 밖 경고, 안내, 기록', maxTicks: 6000, setup: init, ...play(states) },
  { name: 'duel_options_apply', desc: '설정이 바로 듣고 저장되며, 저장소가 거절해도 멈추지 않는다', maxTicks: 1500, setup: init, ...play(optionsApply) },
  { name: 'duel_restart_flow', desc: '승리·쓰러짐·일시정지에서 다시 시작, 타이틀로 갔다가 다시: 모두 처음 상태, 1초 안에 재개, 새는 것 없음', maxTicks: 6000, renderEvery: 200, setup: init, ...play(restartFlow) },
];
