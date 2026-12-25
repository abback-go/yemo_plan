// OWNER: duel/motion. The promises of the arm behind the hand, of the hand on the hilt, and of what the hands do when he falls:
// the elbow never flips, the thumb never lets go, the ring stays at the eye for as long as it is asked to, and nothing is
// performed over his fall or in front of a blow. Collected by playtest.js.
import * as THREE from 'three';
import { DEV } from '../events.js';
import { V, Q } from './math.js';
import { CH, PoseV, arrayToFingers, sampleClip } from './clip.js';
import { createHold } from './hold.js';
import { play, wait } from './playtest-flourish.js';

const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const DEG = 180 / Math.PI, FAR = 1e6, WAYS = ['forward', 'back', 'left', 'right'];
const _p = new THREE.Vector3();
/** Screen position (1280 x 720) of a point of the view. */
const px = (ctx, v) => { _p.copy(v).applyMatrix4(ctx.render.viewmodel.camera.projectionMatrix); return [640 + 640 * _p.x, 360 - 360 * _p.y]; };

/** The right arm as it is drawn: steps of the elbow (m) and of the forearm (degrees) for each tick, and where the sleeve is. */
export function armMeter(ctx) {
  const M = ctx.duel.motion, a = { e: V(), f: V(), t: -1 }, w = V(), f = V();
  return () => {
    const E = M.pose.R.elbow, S = ctx.duel.arms.hands.right.mesh, r = { elbow: 0, fore: 0, x: 1280, below: true };
    w.copy(S.position); f.subVectors(E, w).normalize();
    const n = ctx.time.tick - a.t;
    if (a.t >= 0 && E.distanceToSquared(a.e) === 0 && f.distanceToSquared(a.f) === 0 && n < 3) return null;              // this tick was not drawn
    if (a.t >= 0 && n < 5) { r.elbow = E.distanceTo(a.e) / n; r.fore = (Math.acos(Math.max(-1, Math.min(1, f.dot(a.f)))) * DEG) / n; }
    a.e.copy(E); a.f.copy(f); a.t = ctx.time.tick;
    // the sleeve runs from the wrist to the elbow and on: where its axis leaves the picture
    for (let i = 0; i <= 24; i++) { const p = V().lerpVectors(w, E, i / 24); if (p.z > -0.04) break; const q = px(ctx, p); if (q[0] < 0 || q[0] > 1280 || q[1] > 720) break; r.x = Math.min(r.x, q[0]); }
    r.below = E.y < w.y + 0.02;
    return r;
  };
}
const worst = () => ({ elbow: [0, ''], fore: [0, ''], x: [1280, ''], up: 0, n: 0 });
function note(W, r, id) { if (!r) return; W.n++; if (r.elbow > W.elbow[0]) W.elbow = [r.elbow, id]; if (r.fore > W.fore[0]) W.fore = [r.fore, id]; if (r.x < W.x[0]) W.x = [r.x, id]; if (!r.below) W.up++; }
const say = (W, k, d) => `${W[k][0].toFixed(d)} (${W[k][1]})`;

export default [
  play('duel_arm_dash_cut', '두 번째 베기를 0~24틱 어디에서든 네 방향의 순보로 끊어도 팔꿈치는 짧은 쪽으로만 돌고 손 아래, 화면 오른쪽에 남는다', 14000, function* (ctx, k, checks) {
    const W = worst(), D = ctx.duel;
    D.start({ ready: FAR, foe: false }); yield* wait(40);
    for (let at = 0; at <= 24; at++) for (const way of WAYS) {
      D.combat.reset(); D.motion.reset(); yield* wait(3);
      const see = armMeter(ctx); see();
      D.combat.force('slash1'); yield* wait(20);
      D.combat.force('slash2'); yield* wait(at);
      k.hold(way); k.tap('d_dash'); see();
      for (let i = 0; i < 40; i++) { yield; note(W, see(), `slash2+${at}>${way}+${i}`); }
      k.free(); yield* wait(4);
    }
    checks.push(
      ok('100가지를 모두 그려진 화면에서 쟀다', W.n > 1500, W.n),
      ok('팔꿈치 ≤ 0.09 m/틱', W.elbow[0] <= 0.09, say(W, 'elbow', 3)),
      ok('팔뚝 방향 ≤ 30°/틱', W.fore[0] <= 30, say(W, 'fore', 1)),
      ok('팔뚝은 화면 가운데를 넘지 않는다(가로 ≥ 640)', W.x[0] >= 640, say(W, 'x', 0)),
      ok('팔꿈치는 언제나 손보다 아래', W.up === 0, W.up),
    );
  }),
  play('duel_arm_to_aim', '어떤 동작에서 조준으로 넘어가도 팔꿈치가 뒤집히지 않고 소매가 고리 앞을 지나지 않는다', 16000, function* (ctx, k, checks) {
    const W = worst(), D = ctx.duel, from = ['slash1', 'slash2', 'thrust', 'parry', 'parry_hit', 'dash', 'lance_fire', 'flourish', 'hurt'];
    let near = 90; const at0 = [2, 6, 11, 16, 24, 34];
    D.start({ ready: FAR, foe: false }); yield* wait(40);
    for (const id of from) for (const at of at0) {
      D.combat.reset(); D.motion.reset(); yield* wait(3);
      const see = armMeter(ctx); see();
      D.combat.force(id); yield* wait(at);
      k.hold('d_aim'); see();
      let aim = 0;
      for (let i = 0; i < 46; i++) {
        yield; const r = see(); aim = D.act.id === 'lance_aim' ? aim + 1 : 0; if (aim < 2) continue;                    // frames that lie wholly after the change
        note(W, r, `${id}+${at}>aim+${i}`);
        if (r) for (let j = 6; j <= 24; j++) { const p = V().lerpVectors(ctx.duel.arms.hands.right.mesh.position, D.motion.pose.R.elbow, j / 24); if (p.z < -0.05) near = Math.min(near, Math.atan(Math.hypot(p.x, p.y) / -p.z) * DEG); }
      }
      k.free(); yield* wait(6);
    }
    checks.push(
      ok('54가지를 쟀다', W.n > 1000, W.n),
      ok('팔꿈치 ≤ 0.06 m/틱', W.elbow[0] <= 0.06, say(W, 'elbow', 3)),
      ok('팔뚝 방향 ≤ 30°/틱', W.fore[0] <= 30, say(W, 'fore', 1)),
      ok('팔뚝의 축은 조준점에서 6° 밖', near >= 6, near.toFixed(1)),
    );
  }),
  play('duel_reverse_fingers', '역수로 돌리는 동안에도 엄지와 다른 손가락 하나는 손잡이에서 1 cm 안에 있다', 60, function* (ctx, k, checks) {
    const { motion: M, arms } = ctx.duel, hold = createHold(arms.grip.handInSword), o = new PoseV(), out = [];
    let thumb = 0, other = 0, n = 0;
    for (const name of ['reverse', 'reverse_b']) {
      const c = M.clips.get(name), at = c.beats.filter((b) => b[1] === 'release' || b[1] === 'catch').map((b) => b[0]);
      for (let i = 0; i + 1 < at.length; i += 2) for (let t = at[i]; t <= at[i + 1] + 1e-6; t += 1 / 120) {
        sampleClip(c, t, o);
        const g = hold.gaps({ p: [o.x[CH.Sp], o.x[CH.Sp + 1], o.x[CH.Sp + 2]], q: o.qS }, arrayToFingers(o.x, CH.Rf, { f: [[], [], [], []], t: [], c: 0 })), near = Math.min(...g.slice(0, 4));
        thumb = Math.max(thumb, g[4]); other = Math.max(other, near); n++;
        if (g[4] > 0.01 || near > 0.01) out.push(`${name}@${t.toFixed(3)}`);
      }
    }
    checks.push(ok('놓고 받는 모든 틱에서 엄지 ≤ 10 mm', thumb <= 0.01, `${(thumb * 1000).toFixed(1)} mm, ${n}틱 ${out.slice(0, 3)}`), ok('다른 손가락 하나 ≤ 10 mm', other <= 0.01, `${(other * 1000).toFixed(1)} mm`));
    yield;
  }),
  play('duel_point_short_way', '베기를 끊고 찌르거나 막거나 순보할 때 칼끝은 짧은 길로 간다: 머리 위를 돌아 뒤늦게 닿지 않는다', 6000, function* (ctx, k, checks) {
    const D = ctx.duel, d = V(), last = V(), first = V(); let more = [0, ''], n = 0;
    const dir = (o) => { const A = D.arms.anchorsView; return o.subVectors(A.tip, A.guard).normalize(); };
    D.start({ ready: FAR, foe: false }); yield* wait(40);
    for (const from of ['slash1', 'slash2', 'thrust']) for (const to of ['thrust', 'parry', 'dash', 'hurt']) for (const at of [3, 7, 12, 18, 26]) {
      D.combat.reset(); D.motion.reset(); yield* wait(3);
      D.combat.force(from); yield* wait(at);
      dir(last); first.copy(last); D.combat.force(to, to === 'dash' ? { dir: V(0, 0, -1) } : undefined);
      let way = 0;
      for (let i = 0; i < 10; i++) { yield; way += dir(d).angleTo(last); last.copy(d); }
      const over = (way - first.angleTo(last)) * DEG; n++;
      if (over > more[0]) more = [over, `${from}+${at}>${to}`];
      yield* wait(4);
    }
    checks.push(ok('60가지를 쟀다', n === 60, n), ok('곧은 길보다 85° 넘게 돌지 않는다', more[0] <= 85, `${more[0].toFixed(0)}° (${more[1]})`));
  }),
  play('duel_volley_three_ways', '한 번 눌러 되받는 돌 셋은 서로 다른 세 동작이고, 칼은 닿는 순간 이미 달리고 있다. 돌이 틱의 어디에 오든', 4000, function* (ctx, k, checks) {
    const D = ctx.duel, hits = k.on(DEV.PARRY), all = [], lean = (l) => (Math.atan2(l[3] - l[1], l[0] - l[2]) * DEG + 360) % 360, turn = (a, b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); };
    for (const far of [10, 9.94, 9.88, 9.82]) {
      D.start({ ready: FAR, foe: true, playerAt: { position: V(0, 0.6, -52), yaw: 0 }, foeAt: { position: V(0, 0.6, -52 - far), yaw: Math.PI } }); yield* wait(60);
      D.foe.force('shards');
      const out = []; let pressed = false, seen = hits.length, line = [0, 0, 0, 0], was = 0, run = 0, drawn = ctx.time.frame;
      for (let i = 0; i < 700 && out.length < 3; i++) {
        yield;
        if (!pressed && D.foe.shards.list.some((s) => s.state === 'fly' && s.position.distanceTo(ctx.player.eye) < 0.74 + D.foe.ATTACKS.shards.speed * 0.06)) { pressed = true; k.tap('d_parry'); }
        if (ctx.time.frame === drawn) continue;
        const A = D.arms.anchorsView, a = line; drawn = ctx.time.frame; line = [...px(ctx, A.tip), ...px(ctx, A.guard)]; was = run; run = Math.hypot(line[0] - a[0], line[1] - a[1]);      // picture by picture: the one that shows the contact, and the one before it
        if (hits.length === seen) continue;
        seen = hits.length; const b = line;
        out.push({ name: D.motion.playing ? D.motion.playing.name : 'none', run: out.length ? run : Math.max(was, run), at: hits[seen - 1].tick < ctx.time.tick ? (lean(a) + lean(b)) / 2 : lean(b) });      // between two pictures: the mean of both
      }
      all.push(out); yield* wait(20);
    }
    const told = all.map((o) => o.map((h) => `${h.name} ${h.run.toFixed(0)}px ${h.at.toFixed(0)}°`).join(', ')).join(' / '), full = all.every((o) => o.length === 3);
    checks.push(ok('한 번 눌러 셋을 받았다', full, told), ok('세 동작이 서로 다르다', all.every((o) => new Set(o.map((h) => h.name)).size === 3), told),
      ok('닿는 프레임에 칼끝은 100px 넘게 달린다(세상이 멎는 첫 돌은 멎기 전 프레임까지)', full && all.every((o) => o.every((h) => h.run >= 100)), told),
      ok('화면에 놓인 검날의 기울기가 서로 25° 넘게 다르다', full && all.every(([a, b, c]) => turn(a.at, b.at) >= 25 && turn(b.at, c.at) >= 25 && turn(a.at, c.at) >= 25), told));
  }),
  play('duel_volley_last_instant', '돌이 코앞일 때 눌러도 손은 순간이동하지 않는다: 1~10틱 전, 쉬다가도 묘기 중에도. 코앞에서 던진 다음 돌에도', 24000, function* (ctx, k, checks) {
    const D = ctx.duel, hits = k.on(DEV.PARRY); let worst = [0, ''], met = 0, n = 0;
    for (const show of [null, 'wrist', 'circle_c']) for (let lead = 1; lead <= 10; lead++) {
      D.start({ ready: FAR, foe: true, playerAt: { position: V(0, 0.6, -52), yaw: 0 }, foeAt: { position: V(0, 0.6, -62), yaw: Math.PI } }); yield* wait(30);
      D.foe.force('shards'); if (show) D.motion.show(show);
      const seen = hits.length, last = V(), now = V(), at = (v) => v.fromArray(D.motion.tickPose.x, CH.Rp); let pressed = -1; n++;
      for (let i = 0; i < 260 && (pressed < 0 || i < pressed + 30); i++) {
        const s = D.motion.blows.stones[0];
        if (pressed < 0 && s && s.due <= (lead + 0.5) / 120) { pressed = i; k.tap('d_parry'); }
        at(last); yield; const d = at(now).distanceTo(last); if (pressed >= 0 && d > worst[0]) worst = [d, `${show || 'idle'} ${lead}틱 전`];
      }
      if (hits.length > seen) met++;
    }
    // thrown from close by, the next stone is on its way for less time than its beat takes, and the first parry's slow motion makes the ticks short
    let close = [0, ''], beats = 0;
    for (const gap of [2.2, 2.6, 3, 3.5, 4]) for (const lead of [3, 8, 12]) {
      D.start({ ready: FAR, foe: true, playerAt: { position: V(0, 0.6, -52), yaw: 0 }, foeAt: { position: V(0, 0.6, -52 - gap), yaw: Math.PI } }); yield* wait(30);
      D.foe.force('shards');
      const last = V(), now = V(), at = (v) => v.fromArray(D.motion.tickPose.x, CH.Rp); let pressed = -1, was = '';
      for (let i = 0; i < 400 && (pressed < 0 || i < pressed + 130); i++) {
        const s = D.motion.blows.stones[0];
        if (pressed < 0 && s && s.due <= (lead + 0.5) / 120) { pressed = i; k.tap('d_parry'); }
        at(last); yield; const d = at(now).distanceTo(last), c = D.motion.playing ? D.motion.playing.name : ''; if (pressed >= 0 && d > close[0]) close = [d, `${gap} m ${lead}틱 전 ${c}`];
        if (c !== was && /^parry_s[23]$/.test(c)) beats++; was = c;
      }
    }
    checks.push(ok('모두 받아 냈다', met === n, `${met}/${n}`), ok('손 ≤ 0.09 m/틱', worst[0] <= 0.09, `${worst[0].toFixed(3)} (${worst[1]})`),
      ok('코앞에서 던진 다음 돌에도 손 ≤ 0.09 m/틱', close[0] <= 0.09 && beats >= 10, `${close[0].toFixed(3)} (${close[1]}), 박자 ${beats}번`));
  }),
  play('duel_sight_kept', '조준 키를 누르고 있는 동안은 쏘아도 고리가 눈앞에 남고, 놓아야 검을 내린다', 900, function* (ctx, k, checks) {
    const D = ctx.duel, M = D.motion; let low = 1, back = [], shots = 0;
    const off = ctx.events.on(DEV.RELEASE, (p) => { if (p.id === 'lance_fire') shots++; });
    D.start({ ready: FAR, foe: false }); yield* wait(40);
    k.hold('d_aim'); yield* wait(40);
    for (let s = 0; s < 2; s++) {
      const rest = M.pose.R.q.clone(); k.tap('d_attack'); let hit = -1, thrown = false;
      for (let i = 0; i < 70; i++) { yield; low = Math.min(low, M.pose.scope01); if (hit < 0 && D.act.id === 'lance_fire') hit = i; const a = M.pose.R.q.angleTo(rest) * DEG; if (hit >= 0 && a > 8) thrown = true; else if (thrown && back.length === s && a < 2) back.push(i - hit); }
    }
    const kept = low; k.free(); yield* wait(50);
    if (typeof off === 'function') off();
    checks.push(ok('두 발을 쏘았고 손목이 8° 넘게 튀었다', shots === 2 && back.length === 2, shots), ok('그동안 고리가 눈에서 떨어지지 않았다', kept >= 0.99, kept.toFixed(2)),
      ok('0.15초 안에 같은 조준 그림으로 돌아온다', back.length === 2 && Math.max(...back) <= 24, back.map((t) => `${(t / 120).toFixed(3)} s`).join()), ok('놓으면 내린다', M.pose.scope01 < 0.02, M.pose.scope01.toFixed(2)));
  }),
  play('duel_blade_beside', '가만히 서 있을 때 검날은 조준선의 오른쪽 12° 안으로 들어오지 않는다. 그의 앞에서도', 2600, function* (ctx, k, checks) {
    const D = ctx.duel, out = [];
    for (const near of [false, true]) {
      D.start({ ready: FAR, foe: near, ...(near ? { foeAt: { position: V(0, 0.6, -52.4), yaw: Math.PI } } : {}) }); yield* wait(50);
      let least = 90;
      for (let i = 0; i < (near ? 500 : 1100); i++) {
        yield; const A = D.arms.anchorsView;
        for (let j = 0; j <= 20; j++) { const p = V().lerpVectors(A.guard, A.tip, j / 20); if (p.x > 0) least = Math.min(least, Math.atan(Math.hypot(p.x, p.y) / -p.z) * DEG); else least = 0; }
      }
      out.push(least);
    }
    checks.push(ok('혼자 9초', out[0] >= 12, out[0].toFixed(1)), ok('그의 앞에서 4초', out[1] >= 12, out[1].toFixed(1)));
  }),
  play('duel_last_blow_stands', '죽이는 타격은 그가 부서질 때까지 그 자리에서 버틴다: 저절로 나오는 묘기도, 빈 자세도 없다', 3000, function* (ctx, k, checks) {
    const D = ctx.duel, M = D.motion, seen = []; let auto = 0, fell = -1, broke = -1, moved = 0, away = 0;
    const off = ctx.events.on(DEV.FLOURISH, (p) => { if (p.auto) auto++; });
    D.start({ ready: FAR, foe: true, foeAt: { position: V(0, 0.6, -52), yaw: Math.PI } }); yield* wait(60);
    const e = D.foe.enemy; e.health = 1; D.combat.force('thrust');
    const tip = V(), last = V();
    for (let i = 0; i < 260 && broke < 0; i++) {
      yield; if (fell < 0 && e.dying) fell = i; if (fell >= 0 && !e.alive) broke = i;
      if (fell < 0 || broke >= 0) continue;
      const now = M.playing ? M.playing.name : 'none'; if (!seen.includes(now)) seen.push(now);
      tip.set(M.tickPose.x[CH.Rp], M.tickPose.x[CH.Rp + 1], M.tickPose.x[CH.Rp + 2]);
      if (i > fell + 60) { moved = Math.max(moved, tip.distanceTo(last)); away = Math.max(away, V(tip.x - 0.168, tip.y + 0.172, tip.z + 0.404).length()); } last.copy(tip);
    }
    yield* wait(30); if (typeof off === 'function') off();
    checks.push(ok('그가 쓰러지고 부서졌다', fell >= 0 && broke > fell + 30, `${fell} → ${broke}틱`), ok('그사이 찌른 자세 하나뿐이다', seen.length === 1 && seen[0] === 'thrust', seen.join()),
      ok('뻗은 팔은 거의 멈춰 있다(≤ 2 mm/틱)', moved <= 0.002, `${(moved * 1000).toFixed(2)} mm, 가드에서 ${away.toFixed(2)} m`), ok('저절로 나온 묘기 0', auto === 0, auto));
    // a stone he gets back, or a wave of light, kills him while the arm is already on its way home
    const late = [0, ''];
    for (const id of ['slash1', 'slash2', 'thrust', 'parry_hit', 'lance_fire']) for (const n of [8, 14, 20, 26, 34, 44]) {
      D.start({ ready: FAR, foe: true, foeAt: { position: V(0, 0.6, -52), yaw: Math.PI } }); yield* wait(8);
      D.combat.force(id); yield* wait(n); D.foe.enemy.damage(1e5, {}); const x = M.tickPose.x; last.set(x[CH.Rp], x[CH.Rp + 1], x[CH.Rp + 2]);
      for (let i = 0; i < 24; i++) { yield; tip.set(M.tickPose.x[CH.Rp], M.tickPose.x[CH.Rp + 1], M.tickPose.x[CH.Rp + 2]); const d = tip.distanceTo(last); if (d > late[0]) { late[0] = d; late[1] = `${id}+${n}+${i}`; } last.copy(tip); }
    }
    checks.push(ok('늦게 죽어도(돌아간 돌, 검기) 손은 튀지 않는다(≤ 0.09 m/틱)', late[0] <= 0.09, `${late[0].toFixed(3)} (${late[1]})`));
  }),
  play('duel_flourish_gives_way', '그가 치려고 할 때는 묘기가 저절로 시작되지 않고, 돌던 묘기는 오른쪽으로 비켜 그를 가리지 않는다', 900, function* (ctx, k, checks) {
    const D = ctx.duel, M = D.motion; let auto = 0; const off = ctx.events.on(DEV.FLOURISH, (p) => { if (p.auto) auto++; });
    D.start({ ready: FAR, foe: true, foeAt: { position: V(0, 0.6, -52.6), yaw: Math.PI } }); yield* wait(60);
    const x = [];
    for (const threat of [false, true]) {
      D.combat.reset(); M.reset(); yield* wait(4); D.combat.force('flourish'); yield* wait(12);
      if (threat) ctx.events.emit(DEV.FOE, { phase: 'tell', attack: 'combo', duration: 0.6, level: 0, position: V(0, 1.6, -52.6) });
      yield* wait(34); x.push(M.tickPose.x[CH.Rp]);
      yield* wait(80);
    }
    ctx.events.emit(DEV.FOE, { phase: 'tell', attack: 'combo', duration: 0.6, level: 0, position: V(0, 1.6, -52.6) });
    const was = auto; D.combat.force('thrust'); yield* wait(70);
    if (typeof off === 'function') off();
    checks.push(ok('예고가 오면 손이 3 cm 넘게 비킨다', x[1] - x[0] > 0.03, (x[1] - x[0]).toFixed(3)), ok('예고 중에는 저절로 시작하지 않는다', auto === was, auto - was));
  }),
  play('duel_parry_meets', '그의 진짜 칼을 막을 때 두 날은 닿는 틱에 맞닿아 있다: 3연격의 하나하나(네 자세)와 돌진, 닿기 1~19틱 전에 눌러서. 막는 자세가 선 뒤(9틱부터)는 날과 날, 그보다 늦게 누르면 손이 따라가는 데까지', 30000, function* (ctx, k, checks) {
    const D = ctx.duel, C = ctx.render.camera, A = D.arms.anchors, H = D.foe.anchors, a = V(), b = V(), h = V(), W = { early: { m: [0, ''], px: [0, ''] }, late: { m: [0, ''], px: [0, ''] } }, sides = {}; let count = 0;
    const flat = (v) => { _p.copy(v).project(C); return [360 * C.aspect * _p.x, -360 * _p.y]; };
    /** The two blades now: the smallest gap in metres and in pixels (720 high) between the forte-to-foible of mine and his, as far as it is in front of the lens. */
    const gap = () => {
      C.updateMatrixWorld(); b.copy(H.tip); const f = V(0, 0, -1).applyQuaternion(C.quaternion), z0 = h.copy(H.blade).sub(C.position).dot(f), z1 = h.copy(b).sub(C.position).dot(f);
      if (z1 < 0.15 && z0 > 0.15) b.lerpVectors(H.blade, H.tip, (z0 - 0.15) / (z0 - z1));
      const p = flat(H.blade), q = flat(b), dx = q[0] - p[0], dy = q[1] - p[1]; let m = 9, s = 1e9;
      for (let u = 0.18; u <= 0.801; u += 0.02) {
        a.lerpVectors(A.base, A.tip, u); const [x, y] = flat(a), t = Math.min(1, Math.max(0, ((x - p[0]) * dx + (y - p[1]) * dy) / Math.max(1e-6, dx * dx + dy * dy)));
        s = Math.min(s, Math.hypot(p[0] + t * dx - x, p[1] + t * dy - y)); for (let v = 0; v <= 1.001; v += 0.05) m = Math.min(m, a.distanceTo(h.lerpVectors(H.blade, H.tip, v)));
      }
      return [m, s];
    };
    const begin = function* (id) {
      D.start({ ready: 99, playerAt: { position: V(0, 0.6, -46), yaw: 0 }, foeAt: { position: V(0, 0.6, -46 - (id === 'dash' ? 9.5 : 3.4)), yaw: Math.PI } });
      yield* wait(4); D.combat.refresh(); ctx.player.health = ctx.player.maxHealth; D.foe.force(id); return ctx.time.tick;
    };
    for (const id of ['combo', 'dash']) {
      const t0 = yield* begin(id); yield* wait(230); const lands = D.foe.stats.offers.map((o) => o.tick - t0);
      for (let i = 0; i < lands.length; i++) for (let lead = 1; lead <= 19; lead += 2) {
        const at = yield* begin(id); let met = false, on = -1; const stop = ctx.events.on(DEV.PARRY, (p) => { met = p.source === 'melee'; });
        for (let n = 0; n < lands[i] + 14 && !met; n++) { ctx.player.health = ctx.player.maxHealth; if (ctx.time.tick - at === lands[i] - lead) { k.tap('d_parry'); on = n; } yield; }
        if (met && on >= 0) { const [m, s] = gap(), say = `${id}${i + 1} ${lead}틱 전`, w = lead >= 9 ? W.early : W.late; count++; if (m > w.m[0]) w.m = [m, say]; if (s > w.px[0]) w.px = [s, say]; (sides[`${id}${i + 1}`] ||= new Set()).add(D.motion.playing.name); }
        if (typeof stop === 'function') stop();
      }
    }
    const tell = (w) => `${(w.m[0] * 100).toFixed(1)} cm (${w.m[1]}), ${w.px[0].toFixed(0)} px (${w.px[1]})`;
    checks.push(ok('네 타격을 서른 번 넘게, 저마다의 자세로 쳐냈다', count >= 30 && new Set(Object.values(sides).map((v) => [...v].join())).size === 4, `${count}번, ${Object.entries(sides).map(([n, v]) => `${n} ${[...v].join('/')}`).join(', ')}`),
      ok('9틱 전부터 눌렀으면 두 날 사이 ≤ 6 cm, 화면에서 ≤ 20 px(720 높이)', W.early.m[0] <= 0.06 && W.early.px[0] <= 20, tell(W.early)),
      ok('더 늦게 눌러도 ≤ 14 cm, ≤ 70 px', W.late.m[0] <= 0.14 && W.late.px[0] <= 70, tell(W.late)));
  }),
];
