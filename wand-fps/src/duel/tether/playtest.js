// OWNER: duel/tether. DUEL.md §9 in numbers, measured on the real stone: the test poses the triangles of
// the statue itself (not the radius maps the coils are made from) and asks how far every point lies off it.
import * as THREE from 'three';
import { DEV } from '../events.js';

const ok = (name, pass, detail = '') => ({ name, pass: !!pass, detail: String(detail) });
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ahead = (ctx, dist) => {
  const p = ctx.player, q = p.position.clone(); q.x -= Math.sin(p.yaw) * dist; q.z -= Math.cos(p.yaw) * dist;
  return { position: ctx.duel.arena.clamp(q), yaw: p.yaw + Math.PI };
};
const face = (ctx) => { const e = ctx.duel.foe.enemy, p = ctx.player; if (!e) return; const d = V().subVectors(e.position, p.position); p.yaw = Math.atan2(-d.x, -d.z); p.pitch = 0; };
const legs = (ctx, want, dir) => { const b = ctx.duel.foe.brain.state; b.rest = 99; b.since = 0; b.want = want; b.dir = dir; b.dirT = 9; };
const kill = (ctx) => {
  const e = ctx.duel.foe.enemy, d = V().subVectors(e.position, ctx.player.position).setY(0).normalize();
  ctx.spells.dealDamage(e, 99999, { part: 'body', kind: 'slash1', position: e.getAimPoint(V()), direction: d, normal: d.clone().negate(), attacker: ctx.player, multiplied: true, strength: 0.6 });
};
const lightsIn = (scene) => { let n = 0; scene.traverse((o) => { if (o.isLight && o.visible) n++; }); return n; };
const pct = (a, q) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : 0);
let R = {};

/** The stone of the statue under each coil, posed as it stands now. */
const PARTS = { trunk: ['chest', 'spine', 'hips'], arm_r: ['upperarm_r', 'forearm_r', 'twist_r', 'blade0'], arm_l: ['upperarm_l', 'forearm_l', 'twist_l'], leg_r: ['thigh_r', 'shin_r'], leg_l: ['thigh_l', 'shin_l'] };
export class Stone {
  constructor(e, parts = PARTS) {
    const G = e.inst.meshes[0].geometry, P = G.attributes.position.array, S = G.attributes.skinIndex.array, I = G.index.array, tpl = e.inst.tpl.tpl;
    this.rig = e.rig; this.sets = {};
    for (const k in parts) {
      const T = [];
      for (const bone of parts[k]) {
        const id = tpl.index.get(bone), o = tpl.rest(bone), v = [];
        for (let t = 0; t < I.length; t += 3) if (S[I[t] * 4] === id) for (let c = 0; c < 3; c++) v.push(P[I[t + c] * 3] - o.x, P[I[t + c] * 3 + 1] - o.y, P[I[t + c] * 3 + 2] - o.z);
        T.push({ bone, rest: v, tri: [], box: new THREE.Box3() });
      }
      this.sets[k] = T;
    }
  }
  pose() {
    for (const k in this.sets) for (const T of this.sets[k]) {
      const m = this.rig.b(T.bone).matrixWorld; T.tri.length = 0; T.box.makeEmpty();
      for (let i = 0; i < T.rest.length; i += 9) {
        const t = [0, 3, 6].map((j) => V(T.rest[i + j], T.rest[i + j + 1], T.rest[i + j + 2]).applyMatrix4(m));
        t.forEach((q) => T.box.expandByPoint(q)); T.tri.push(new THREE.Triangle(...t));
      }
    }
  }
  /** Metres off the stone; negative inside (the way out crosses a face from behind). */
  gap(k, x, out) {
    let best = 9; const q = V(), ray = new THREE.Ray(x, out); let inside = false;
    for (const T of this.sets[k]) {
      if (T.box.distanceToPoint(x) > 0.3) continue;
      for (const t of T.tri) {
        t.closestPointToPoint(x, q); best = Math.min(best, q.distanceTo(x));
        if (!inside && ray.intersectTriangle(t.a, t.b, t.c, false, q) && q.distanceTo(x) < 0.3 && t.getNormal(_n).dot(out) > 0) inside = true;
      }
    }
    return inside ? -best : best;
  }
}
const _n = V();
const JOINTS = { trunk: ['hips', 'spine', 'chest', 'neck'] };
for (const s of ['r', 'l']) { JOINTS['arm_' + s] = ['upperarm_', 'forearm_', 'hand_'].map((n) => n + s); JOINTS['leg_' + s] = ['thigh_', 'shin_', 'foot_'].map((n) => n + s); }
export const coilSet = (s, name) => (name === 'trunk' ? 'trunk' : name + (s.sign > 0 ? '_r' : '_l'));

const note = (J, k, d, where) => { if (d > J[k]) { J[k] = d; J.where[k] = `${where} @${J.now}`; } };
/**
 * Once per picture: did anything the player sees jump? Movement of the body and the hands themselves
 * does not count: a point on the stone has jumped by what it moved beyond both the bone it lies on and
 * the joints of that limb (a limb may roll over inside its coil), a point in the air by what it moved beyond its ends.
 */
function watchJumps(ctx, J) {
  const T = ctx.duel.tether; if (!T.bound) { J.last = null; return; }
  T.shape();
  const now = { nodes: new Map(), span: [], ends: [], touch: [] }, rig = ctx.duel.foe.enemy.rig, inv = {};
  const local = (bone, p) => { const m = inv[bone] || (inv[bone] = rig.b(bone).matrixWorld.clone().invert()); return p.clone().applyMatrix4(m); };
  const joints = {}; for (const k in JOINTS) joints[k] = JOINTS[k].map((b) => rig.worldPos(b, V()));
  T.eachWrapped((s, path, p, n, j) => now.nodes.set(`${s.i}${path.name}${j}`, { p: p.clone(), on: local(path.links[path.link[j]][0], p), limb: coilSet(s, path.name) }));
  for (const s of T.sides) {
    const pts = []; for (let i = 0; i <= 20; i++) pts.push(T.air(s.i, i / 20, V()));
    now.span.push(pts); now.ends.push([s.from.clone(), s.end.clone()]);
    now.touch.push(local('chest', s.end));
  }
  now.joints = joints;
  if (J.last) {
    const moved = {}; for (const k in joints) moved[k] = Math.max(...joints[k].map((q, i) => q.distanceTo(J.last.joints[k][i])));
    for (const [k, p] of now.nodes) { const o = J.last.nodes.get(k); if (o) note(J, 'node', Math.min(o.on.distanceTo(p.on), o.p.distanceTo(p.p) - moved[p.limb]), `${k} ${T.state} ${T.t.toFixed(2)}`); }
    now.span.forEach((pts, i) => pts.forEach((p, k) => {
      const u = k / 20, e = J.last.ends[i], c = V().lerpVectors(V().subVectors(now.ends[i][0], e[0]), V().subVectors(now.ends[i][1], e[1]), u), d = V().subVectors(p, J.last.span[i][k]).sub(c).length();
      note(J, 'span', d, `${i}:${u} ${T.state} ${T.t.toFixed(2)}`); if (d > 0.15) J.bad++;
    }));
    now.touch.forEach((p, i) => { const d = p.distanceTo(J.last.touch[i]); note(J, 'touch', d, `${i} ${T.state} ${T.t.toFixed(2)} psi ${T.sides[i].psi.trunk.toFixed(0)}`); if (d > 0.15) J.bad++; });
    J.frames++;
  }
  J.last = now;
}

// ---------------------------------------------------------------------- the strands in the air, as the player sees them
/** Everything of him a strand in the air could cut through, one set per bone. */
const SOLID = {}; for (const b of ['head', 'chest', 'spine', 'hips', 'pauld_r', 'pauld_l', 'upperarm_r', 'upperarm_l', 'thigh_r', 'thigh_l']) SOLID[b] = [b];
SOLID.forearm_r = ['forearm_r', 'twist_r']; SOLID.forearm_l = ['forearm_l', 'twist_l'];
/** The picture plane square to the line of sight: x right, y up, in tangents (1 = 45 degrees). */
function eyeOf(ctx, at) {
  const o = ctx.player.eye.clone(), f = V().subVectors(at, o).normalize(), r = V().crossVectors(f, V(0, 1, 0)).normalize(), u = V().crossVectors(r, f), d = V();
  return (p) => { d.subVectors(p, o); const z = Math.max(0.05, d.dot(f)); return { x: d.dot(r) / z, y: d.dot(u) / z, z }; };
}
/** Share of the disc (centre c, radius r in tangents) hidden by the cords (the threads round them let the stone through): 8.5 mm and a pixel to either side. */
function hidden(c, r, strips) {
  let hit = 0, n = 0;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    if (i * i + j * j > 16) continue;
    const x = c.x + (i / 4) * r, y = c.y + (j / 4) * r; n++;
    cover: for (const q of strips) for (let k = 1; k < q.length; k++) {
      const a = q[k - 1], b = q[k]; if (a.z > c.z && b.z > c.z) continue;
      const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
      if (Math.hypot(a.x + dx * t - x, a.y + dy * t - y) < 0.002 + 0.0085 / Math.max(0.5, a.z + (b.z - a.z) * t)) { hit++; break cover; }
    }
  }
  return hit / n;
}
/** Largest turn a drawn line makes on the picture, first one way (degrees): 360 is a whole curl. A fold straight back has no side: it counts the way that undoes. */
function curl(q) {
  let sum = 0, lo = 0, hi = 0, last = null, from = q[0];
  for (let k = 1; k < q.length; k++) {
    const dx = q[k].x - from.x, dy = q[k].y - from.y; if (Math.hypot(dx, dy) < 0.012) continue; from = q[k];      // steps of 6 pixels: what turns within less is a thick spot, not a curl
    const a = Math.atan2(dy, dx); if (last !== null) { let d = a - last; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > 2.6 && d * sum > 0) d -= Math.sign(d) * 2 * Math.PI; sum += d; lo = Math.min(lo, sum); hi = Math.max(hi, sum); }
    last = a;
  }
  return (hi - lo) * 180 / Math.PI;
}
const CASTS = [['멀리', 15], ['중간', 9], ['가까이', 5], ['돌진', 11, 'dash', 110], ['연격', 5, 'combo', 24], ['코앞', 2.6]];
const HAULS = [6.5, 5, 8.5, 7, 5.5, 6.2];
const AFOOT = 4;                                   // from this cast on he is walking away when they catch him: a foot of his is in the air
const flat = (ctx) => { const p = ctx.player.position, e = ctx.duel.foe.enemy.position; return Math.hypot(p.x - e.x, p.z - e.z); };

export default [
  {
    name: 'duel_tether_wrap',
    desc: '§9: 석상이 5 m/s 넘게 움직이고 공격하는 동안 감긴 점의 95% 이상이 실제 돌 표면에서 −1..+6 cm, 한 프레임에 15 cm 넘는 튐 0, 줄기마다 2.5바퀴 이상, 60 m/s 비행, 0.35초 감기',
    maxTicks: 4400,
    renderEvery: 60,
    setup(ctx) {
      ctx.flags.godMode = true;
      ctx.duel.start({ ready: 0, foe: 'fight', foeAt: ahead(ctx, 14) });
      R = { t0: ctx.time.tick, gap: [], byCoil: {}, turns: 9, fast: 0, vmax: 0, ev: [], attacks: new Set(), casts: 0, J: { node: 0, span: 0, touch: 0, bad: 0, frames: 0, last: null, where: {}, now: 0 }, stone: null, load: [0, 0], sim: 0, worst: [] };
      ctx.events.on(DEV.TETHER, (p) => R.ev.push({ phase: p.phase, t: ctx.time.tick - R.t0, sim: R.sim, dist: ctx.duel.tether.S.dist }));
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, F = ctx.duel.foe, T = ctx.duel.tether; s.clear();
      if (!F.enemy) return;
      F.enemy.health = F.enemy.maxHealth;
      if (n > 2) face(ctx);
      // five throws, 6 s apart: he runs in, circles, cuts, charges, circles the other way
      const k = Math.floor((n - 90) / 720), m = (n - 90) - k * 720;
      if (k < 0 || k > 5) return;
      if (m === -1 || m === 700) { const e = F.enemy.position, z = k % 2 ? -44 : -58, y = k % 2 ? -58 : -44, x = k % 2 ? 3 : -3; ctx.player.teleport(V(x, 0.6, Math.hypot(e.x - x, e.z - z) > 4 ? z : y), 0, 0); }      // not into his arms: a throw needs air
      const mode = ['run', 'circle', 'combo', 'dash', 'back', 'combo'][k];
      if (mode !== 'combo' && mode !== 'dash') legs(ctx, mode === 'run' ? 2.6 : mode === 'back' ? 9 : 6, k % 2 ? 1 : -1); else if (m < 40) legs(ctx, 5, 1);
      if (m === 30 || (m > 30 && m < 200 && m % 20 === 0 && !T.bound && T.state === 'idle' && T.show === 'none')) { s.tap('d_tether'); }
      if (mode === 'combo' && (m === 100 || m === 290)) F.force('combo');
      if (mode === 'dash' && (m === 110 || m === 280)) F.force('dash');
      s.hold('right', mode === 'back' && m > 60);
      if (F.attack && T.bound) R.attacks.add(F.attack);
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, T = ctx.duel.tether, e = ctx.duel.foe.enemy;
      R.sim += ctx.duel.clock.dtA;                                         // the time the streams live in: hit-stop and slow motion taken out
      if (T.bound && e) {
        const v = Math.hypot(e.velocity.x, e.velocity.z); R.vmax = Math.max(R.vmax, v); if (v >= 5) R.fast++;
        if (T.state === 'taut') { R.turns = Math.min(R.turns, T.turns(0), T.turns(1)); R.load[0] = Math.max(R.load[0], T.load); }
        if (n % 2 === 0) { R.J.now = n; watchJumps(ctx, R.J); }
        if (n % 17 === 0) {
          R.stone = R.stone || new Stone(e); R.stone.rig = e.rig; R.stone.pose();
          T.eachWrapped((s, path, p, out, j) => {
            const coil = path.name, g = R.stone.gap(coilSet(s, coil), p, out); R.gap.push(g); (R.byCoil[coil] = R.byCoil[coil] || []).push(g);
            if (g < -0.01 || g > 0.06) R.worst.push(`${coil}${s.i} ${j}${g < 0 ? '-' : '+'}`);
          });
        }
      } else R.J.last = null;
      return n >= 4300;
    },
    assert(ctx) {
      const good = R.gap.filter((g) => g >= -0.01 && g <= 0.06).length / Math.max(1, R.gap.length), at = (p) => R.ev.filter((e) => e.phase === p).map((e) => e.t);
      const latch = at('latch'), taut = at('taut'), cast = at('cast'), before = (e, p) => R.ev.filter((x) => x.phase === p && x.t < e.t).pop();
      const wind = R.ev.filter((e) => e.phase === 'taut').map((e) => e.sim - before(e, 'latch').sim), real = R.ev.filter((e) => e.phase === 'taut').map((e) => (e.t - before(e, 'latch').t) / 120);
      const fly = R.ev.filter((e) => e.phase === 'latch').map((e) => e.dist / (e.sim - before(e, 'cast').sim));
      const cm = (x) => (x * 100).toFixed(1), tally = {}; for (const w of R.worst) { const k = w; tally[k] = (tally[k] || 0) + 1; }
      return [
        ok('여섯 번 던져 모두 감겼다', latch.length >= 6 && taut.length >= 6, `던짐 ${cast.length} 물림 ${latch.length} 팽팽 ${taut.length}`),
        ok('묶인 채 5 m/s 넘게 움직이고 공격했다', R.fast > 30 && R.vmax >= 5 && R.attacks.size >= 2, `최고 ${R.vmax.toFixed(1)} m/s, 5 m/s 이상 ${(R.fast / 120).toFixed(2)}초, 공격 ${[...R.attacks].join(' ')}`),
        ok('감긴 점의 95% 이상이 돌 표면에서 −1..+6 cm', good >= 0.95 && R.gap.length > 2000, `${(good * 100).toFixed(1)}% (점 ${R.gap.length}), 1% ${cm(pct(R.gap, 0.01))} 중앙 ${cm(pct(R.gap, 0.5))} 99% ${cm(pct(R.gap, 0.99))} cm; ` + Object.entries(R.byCoil).map(([k, a]) => `${k} ${(a.filter((g) => g >= -0.01 && g <= 0.06).length / a.length * 100).toFixed(1)}%`).join(', ') + '; 벗어난 곳 ' + ['trunk', 'arm', 'leg'].map((c) => Object.entries(tally).filter(([k]) => k.startsWith(c)).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, v]) => `${k}×${v}`).join(' ')).join(' | ')),
        ok('한 프레임에 15 cm 넘게 튀지 않는다 (몸·손의 움직임을 뺀 값)', R.J.bad === 0 && R.J.node <= 0.15 && R.J.frames > 500, `감긴 점 ${cm(R.J.node)} 공중 ${cm(R.J.span)} 첫 접점 ${cm(R.J.touch)} cm, 튐 ${R.J.bad}, 프레임 ${R.J.frames}; 가장 큰 곳 ${JSON.stringify(R.J.where)}`),
        ok('줄기마다 2.5바퀴 이상', R.turns >= 2.5 && R.turns < 9, R.turns.toFixed(2)),
        ok('물고 나서 0.33~0.37초(시연 시간) 뒤 팽팽', wind.length >= 6 && wind.every((w) => w >= 0.33 && w <= 0.37), `${wind.map((w) => w.toFixed(3)).join(' ')} (히트스톱을 넣은 실제 시간 ${real.map((w) => w.toFixed(3)).join(' ')})`),
        ok('60 m/s로 날아간다 (틱 단위라 ±20%)', fly.length >= 6 && fly.every((v) => v >= 48 && v <= 72), fly.map((v) => v.toFixed(0)).join(' ')),
        ok('버티는 힘이 석상의 움직임에 반응', R.load[0] > 0.7, R.load[0].toFixed(2)),
      ];
    },
  },
  {
    name: 'duel_tether_states',
    desc: '허공에 던지기, 대상이 쓰러짐, 순보로 끊기, 두 번째 누름, 재시작, 모두에서 상태와 화면이 깨끗이 끝난다. 늦은 컴파일 0, 빛 수 불변, 드로우콜 1',
    maxTicks: 4200,
    renderEvery: 60,
    setup(ctx) {
      ctx.flags.godMode = true;
      const progs = ctx.render.renderer.info.programs.map((p) => p.name);
      ctx.duel.start({ ready: 0, foe: false });
      R = { t0: ctx.time.tick, ev: [], prog0: progs.length, progs: progs.length, mine: progs.filter((n) => /^duel:tether/.test(n)).length, lights: lightsIn(ctx.render.scene), lightsBad: 0, held: 0, nan: 0, peak: 0, marks: {}, mesh: 0 };
      ctx.render.scene.traverse((o) => { if (o.name === 'duel:tether') R.mesh++; });
      ctx.events.on(DEV.TETHER, (p) => R.ev.push({ phase: p.phase, t: ctx.time.tick - R.t0, p: p.position, st: ctx.duel.tether.state }));
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, D = ctx.duel; s.clear();
      const idleFoe = (d) => { D.start({ ready: 0, foe: false }); D.start({ ready: 0, foe: 'idle', foeAt: ahead(ctx, d) }); };      // start() puts the player on his mark
      if (n === 40) s.tap('d_tether');                                    // into the air
      if (n === 400) idleFoe(5);
      if (n === 440) s.tap('d_tether');
      if (n === 500) R.leant = D.tether.sides.map((x) => Math.abs(x.lean) + Math.abs(x.edge));
      if (n === 560) kill(ctx);                                           // he falls while bound
      if (n === 900) { idleFoe(5); R.left = D.tether.sides.map((x) => Math.abs(x.lean) + Math.abs(x.leanTo) + Math.abs(x.edge)); }
      if (n === 940) s.tap('d_tether');
      if (n > 1480 && n < 1510) face(ctx);
      s.hold('right', n > 1040 && n < 1090);
      if (n === 1050) s.tap('d_dash');                                    // dash cuts it
      if (n === 1500) s.tap('d_tether');
      if (n === 1620) s.tap('d_tether');                                  // second press lets go
      if (n === 2000) s.tap('d_tether');
      if (n === 2030) D.restart();                                        // restart in the middle of the winding
      if (n === 2400) s.tap('d_tether');                                  // the full hold: ends by itself
      if (n === 3300) idleFoe(24);
      if (n === 3340) s.tap('d_tether');
      if (n === 3352) kill(ctx);                                          // he falls while the streams are still in the air
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, T = ctx.duel.tether, r = ctx.render.renderer;
      R.progs = Math.max(R.progs, r.info.programs.length);
      if (lightsIn(ctx.render.scene) !== R.lights) R.lightsBad++;
      R.held = Math.max(R.held, T.lights.held + (ctx.duel.fx.lights.slots.palm.l ? 1 : 0));
      if (n % 2) { const b = T.draw.batch; R.peak = Math.max(R.peak, b.n); for (let i = 0; i < b.n * 52; i += 13) if (!Number.isFinite(b.data[i] + b.data[i + 1] + b.data[i + 2])) { R.nan++; break; } }
      const snap = () => `${T.state}/${T.show}/${T.draw.batch.n}`;
      for (const [k, t] of Object.entries({ air: 390, dead: 700, dash: 1140, second: 1720, restart: 2034, held: 2850, late: 3460 })) if (n === t) R.marks[k] = snap();
      if (n === 1053) R.dashAct = `${ctx.duel.act.id} ${T.state}`;
      if (n === 2100) R.restartT = ctx.duel.state;
      return n >= 3700;
    },
    assert(ctx) {
      const near = (a, b, p) => R.ev.filter((e) => e.t >= a && e.t < b).map((e) => e.phase).filter((x) => x !== 'strain').join(' ') === p, seq = (a, b) => R.ev.filter((e) => e.t >= a && e.t < b).map((e) => `${e.phase}@${e.t}`).join(' ');
      const T = ctx.duel.tether, clean = (k) => R.marks[k] === 'idle/none/0';
      const held = R.ev.filter((e) => e.t >= 2400 && e.t < 3300), a = held.find((e) => e.phase === 'taut'), b = held.find((e) => e.phase === 'release');
      return [
        ok('허공: 던지고 물지 않은 채 거두어들인다', near(0, 400, 'cast release') && clean('air'), `${seq(0, 400)} | ${R.marks.air}`),
        ok('묶인 석상이 쓰러지면 끊어진다', near(400, 900, 'cast latch taut break') && clean('dead'), `${seq(400, 900)} | ${R.marks.dead}`),
        ok('순보가 끊는다', near(900, 1500, 'cast latch taut release') && clean('dash') && /^dash idle/.test(R.dashAct || ''), `${seq(900, 1500)} | ${R.dashAct} | ${R.marks.dash}`),
        ok('두 번째 누름은 놓는다', near(1500, 2000, 'cast latch taut release') && clean('second'), `${seq(1500, 2000)} | ${R.marks.second}`),
        ok('감는 중에 재시작하면 같은 틱에 사라진다', clean('restart'), `${seq(2000, 2400)} | ${R.marks.restart} ${R.restartT}`),
        ok('다시 시작하면 지난번 첫 접점의 각도를 잊는다(같은 씨앗은 같은 싸움)', R.leant.some((x) => x > 0) && R.left.every((x) => x === 0), `전 ${R.leant.map((x) => x.toFixed(1)).join(' ')}, 뒤 ${R.left.map((x) => x.toFixed(1)).join(' ')}`),
        ok('끝까지 버티면 스스로 놓는다', a && b && (b.t - a.t) / 120 > 2 && (b.t - a.t) / 120 < 3.4 && clean('held'), `${seq(2400, 3300)} | ${R.marks.held}`),
        ok('나는 동안 쓰러져도 깨끗이 끝난다', R.ev.some((e) => e.t >= 3340 && (e.phase === 'break' || e.phase === 'release')) && clean('late'), `${seq(3300, 3800)} | ${R.marks.late}`),
        ok('신호가 나갈 때 위치는 유한하고 상태가 이미 바뀌어 있다', R.ev.every((e) => Number.isFinite(e.p.x + e.p.y + e.p.z) && ({ cast: 'reach', latch: 'wrap', taut: 'taut', strain: 'taut', release: 'idle', break: 'idle' })[e.phase] === e.st), R.ev.filter((e) => ({ cast: 'reach', latch: 'wrap', taut: 'taut', strain: 'taut', release: 'idle', break: 'idle' })[e.phase] !== e.st).map((e) => e.phase + e.st).join(' ') || 'ok'),
        ok('프로그램 1, 메시 1, 늦은 컴파일 0', R.mine === 1 && R.mesh === 1 && R.progs === R.prog0, `프로그램 ${R.mine} 메시 ${R.mesh}, 전체 ${R.prog0} → ${R.progs}`),
        ok('빛 수 불변, 잡은 빛 2개 이하, 사각형 풀 안', R.lightsBad === 0 && R.held <= 2 && R.nan === 0 && T.draw.batch.dropped === 0 && R.peak > 100, `잡은 빛 ${R.held}, 사각형 최대 ${R.peak}/${T.draw.batch.cap}, 버림 ${T.draw.batch.dropped}, NaN ${R.nan}`),
      ];
    },
  },
  {
    name: 'duel_tether_air',
    desc: '§9: 공중의 두 줄기가 1인칭에서 읽힌다. 머리는 매 프레임 멀어지고, 엮임은 석상 앞에서 어깨너비의 40% 이하로 좁아지고, 나는 동안과 감는 동안 머리와 두 어깨가 보인다. 가까이에서 줄이 견갑·팔·몸을 1 cm 넘게 뚫지 않고 접점에서 말리지 않는다',
    maxTicks: 3000,
    renderEvery: 60,
    setup(ctx) {
      ctx.flags.godMode = true;
      ctx.duel.start({ ready: 0, foe: 'fight', foeAt: ahead(ctx, CASTS[0][1]) });
      R = { t0: ctx.time.tick, k: -1, rows: CASTS.map(([name]) => ({ name, frames: 0, away: 1e9, back: 0, ratio: 0, head: 0, shoulder: 0, headS: 0, shoulderS: 0, seen: 0, over: 0, tail: -9, deep: 0, cut: 0, far: 0, pts: 0, curl: 0, at: '' })) };
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, D = ctx.duel, k = Math.floor(n / 420), m = n - k * 420; s.clear();
      if (k >= CASTS.length) return;
      const [, dist, act, when] = CASTS[k];
      if (m === 0 || k !== R.k) { R.k = k; D.start({ ready: 0, foe: false }); D.start({ ready: 0, foe: 'fight', foeAt: ahead(ctx, dist) }); return; }
      const b = D.foe.brain.state; b.rest = 99; b.quiet = 0; b.since = 0; b.want = dist; b.dirT = 9;
      if (m > 2) face(ctx);
      if (m === 60) s.tap('d_tether');
      if (act && m === 60 + when) D.foe.force(act);
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, T = ctx.duel.tether, e = ctx.duel.foe.enemy, W = R.rows[R.k];
      if (n >= CASTS.length * 420) return true;
      if (n % 2 || !e || !W || !(T.bound || T.state === 'reach')) return false;
      T.shape();
      const bone = (b, y = 0) => V(0, y, 0).applyMatrix4(e.rig.b(b).matrixWorld), see = eyeOf(ctx, bone('chest')), eye = ctx.player.eye;
      const strips = T.sides.map((s) => s.P.slice(0, s.n).map(see)), m = n - R.k * 420; W.frames++;
      if (T.state === 'reach') {
        const d = Math.min(...T.sides.map((s) => s.tip.distanceTo(eye))); if (W.last && d <= W.last + 0.3) W.back++; W.last = d;            // m farther from the eye than a picture ago: the head shrinks
        for (const s of T.sides) for (let i = 0; i < s.n; i++) if (s.K[i] > 0.05 && s.S[s.n - 1] - s.S[i] > 3.2) W.tail = Math.max(W.tail, s.H[i]);          // three pictures behind the head only a thread is left
      }
      if (T.state === 'reach' || T.state === 'wrap') {
        const H = see(bone('head', 0.14)), h = hidden(H, 0.17 / H.z, strips); let over = h > 0.15; W.headS += h; W.seen++; if (h > W.head) { W.head = h; W.at = `${m} ${T.state}`; }
        for (const b of ['pauld_r', 'pauld_l']) { const S = see(bone(b)), g = hidden(S, 0.2 / S.z, strips); W.shoulder = Math.max(W.shoulder, g); W.shoulderS += g / 2; if (g > 0.35) over = true; }
        if (over) W.over++;
        // the weave where it reaches him, before the two part for his sides
        const L = T.pair.len, u = 1 - T.pair.n1 / L, a = see(T.air(0, u, V())), b = see(T.air(1, u, V())), l = see(bone('pauld_l')), r = see(bone('pauld_r'));
        if (L > 3) W.ratio = Math.max(W.ratio, Math.hypot(a.x - b.x, a.y - b.y) / (Math.hypot(l.x - r.x, l.y - r.y) + 0.4 / l.z));
      }
      if (T.bound) for (const s of T.sides) {
        const L = T.pair.len, q = []; for (let i = 0; i <= 60; i++) q.push(see(T.air(s.i, 1 - (Math.min(1.9, L) / L) * (1 - i / 60), V()))); const w = curl(q); if (w > W.curl) { W.curl = w; W.curlAt = `${m} ${s.i}`; }
      }
      if (T.bound && n % 6 === 0 && ctx.player.eye.distanceTo(bone('chest')) < 5.5) {
        if (!W.stone) W.stone = new Stone(e, SOLID); W.stone.rig = e.rig; W.stone.pose();
        for (const s of T.sides) for (let i = 1; i <= 40; i++) {
          const p = T.air(s.i, i / 40, V()); if (p.distanceTo(s.end) < 0.05 || p.distanceTo(s.from) < 0.25) continue; W.pts++;
          for (const b in SOLID) { const T0 = W.stone.sets[b][0]; if (T0.box.distanceToPoint(p) > 0) continue; const g = W.stone.gap(b, p, V().subVectors(p, T0.box.getCenter(V())).normalize()); if (g < -0.01) { W.cut++; W.by = W.by || {}; W.by[`${b}${s.i}@${m}`] = (W.by[`${b}${s.i}@${m}`] || 0) + 1; } if (g < -0.06) W.far++; if (-g > W.deep) { W.deep = -g; W.deepAt = `${b} ${s.i}:${i} ${m}`; } }
        }
      }
      return false;
    },
    assert() {
      const all = R.rows, fly = all.slice(0, 3), close = all.slice(3), pc = (x) => (x * 100).toFixed(0) + '%', cm = (x) => (x * 100).toFixed(1);
      const pts = close.reduce((a, r) => a + r.pts, 0), cut = close.reduce((a, r) => a + r.cut, 0), far = close.reduce((a, r) => a + r.far, 0);
      return [
        ok('여섯 번 모두 던져 감았다', all.every((r) => r.frames > 40), all.map((r) => `${r.name} ${r.frames}`).join(', ')),
        ok('나는 머리는 매 프레임 멀어진다', all.every((r) => r.back === 0), all.map((r) => r.back).join(' ')),
        ok('머리 뒤 3.2 m(세 프레임)의 꼬리는 가는 실', fly.every((r) => r.tail <= -0.9), fly.map((r) => r.tail.toFixed(2)).join(' ')),
        ok('엮임의 폭은 석상 앞에서 어깨너비의 40% 이하', fly.every((r) => r.ratio > 0 && r.ratio <= 0.4), fly.map((r) => `${r.name} ${pc(r.ratio)}`).join(', ')),
        ok('나는 동안과 감는 동안 머리와 두 어깨가 보인다 (평균 머리 5%, 어깨 15% 이하로 가리고, 머리 15%나 어깨 35%를 넘는 화면은 한 번 던질 때 셋 이하: 칼끝이 그 앞을 지날 때)', all.slice(0, 5).every((r) => r.headS / r.seen <= 0.05 && r.shoulderS / r.seen <= 0.15 && r.over <= 3), all.map((r) => `${r.name} 머리 ${pc(r.headS / r.seen)} (최대 ${pc(r.head)}, ${r.at}) 어깨 ${pc(r.shoulderS / r.seen)} (최대 ${pc(r.shoulder)}) 넘은 화면 ${r.over}/${r.seen}`).join(', ')),
        ok('접점 앞 1.9 m에서 한 바퀴로 말리지 않는다', all.every((r) => r.curl < 360), all.map((r) => `${r.name} ${r.curl.toFixed(0)}도 ${r.curlAt || ''}`).join(', ')),
        ok('가까이에서 줄은 돌을 1 cm 넘게 뚫지 않는다 (표본의 98%), 6 cm보다 깊은 점은 0.5% 이하', pts > 1500 && cut / pts <= 0.02 && far / pts <= 0.005, `${pts}점 가운데 1 cm ${(cut / Math.max(1, pts) * 100).toFixed(2)}%, 6 cm ${(far / Math.max(1, pts) * 100).toFixed(2)}%; ` + close.map((r) => `${r.name} 최대 ${cm(r.deep)} cm ${r.deepAt || ''} ${JSON.stringify(r.by || {})}`).join(', ')),
      ];
    },
  },
  {
    name: 'duel_tether_haul',
    desc: '§9: 팽팽해지는 순간 두 줄기가 석상을 끌어온다. 물고 나서 0.6초 안에 1.5 m 이상 다가오고, 걸음 도중에 물려도 몸이 한 틱에 튀지 않으며, 물린 뒤 1.2초 동안 새 공격을 시작하지 못한다',
    maxTicks: 3200,
    renderEvery: 60,
    setup(ctx) {
      ctx.flags.godMode = true;
      ctx.duel.start({ ready: 0, foe: 'fight', foeAt: ahead(ctx, HAULS[0]) });
      R = { t0: ctx.time.tick, k: -1, rows: HAULS.map((d) => ({ d, from: 0, near: 9e9, step: 0, jerk: 0, latch: 0, began: 0, id: '' })) };
      ctx.events.on(DEV.TETHER, (p) => { if (p.phase !== 'latch' || R.k < 0) return; const W = R.rows[R.k]; W.latch = ctx.time.tick; W.from = flat(ctx); ctx.duel.foe.brain.state.rest = 0; });
    },
    script(tick, s, ctx) {
      const n = tick - R.t0, D = ctx.duel, k = Math.floor(n / 480), m = n - k * 480; s.clear();
      if (k >= HAULS.length) return;
      if (m === 0 || k !== R.k) { R.k = k; D.start({ ready: 0, foe: false }); D.start({ ready: 0, foe: 'fight', foeAt: ahead(ctx, HAULS[k]) }); return; }
      const b = D.foe.brain.state; if (!R.rows[k].latch) { b.rest = 99; b.quiet = 0; b.since = 0; b.want = HAULS[k] + (k >= AFOOT ? 4 : 0); b.dirT = 9; }        // he bides his time until he is caught; from then on he would strike at once if he could
      if (m > 2) face(ctx);
      if (m === 60) s.tap('d_tether');
    },
    until(ctx) {
      const n = ctx.time.tick - R.t0, W = R.rows[R.k], F = ctx.duel.foe;
      if (n >= HAULS.length * 480) return true;
      if (!W || !W.latch || !F.enemy) return false;
      const t = ctx.time.tick - W.latch, d = flat(ctx);
      if (t <= 72) W.near = Math.min(W.near, d);
      if (W.last && t <= 144) W.step = Math.max(W.step, F.enemy.position.distanceTo(W.last)); W.last = F.enemy.position.clone();
      const body = ['head', 'chest'].map((a) => F.anchors[a].clone().sub(F.enemy.position)); if (W.body && t <= 144) W.jerk = Math.max(W.jerk, ...body.map((a, i) => a.distanceTo(W.body[i]))); W.body = body;
      if (F.attack && !W.began) { W.began = t; W.id = F.attack; }
      return false;
    },
    assert() {
      return [
        ok('여섯 번 모두 물었다', R.rows.every((r) => r.latch > 0), R.rows.map((r) => r.from.toFixed(1)).join(' ') + ' m에서'),
        ok('물고 나서 0.6초 안에 1.5 m 이상 끌려온다', R.rows.every((r) => r.from - r.near >= 1.5), R.rows.map((r) => `${r.from.toFixed(2)}→${r.near.toFixed(2)}`).join(', ')),
        ok('한 틱에 14 cm 넘게 옮겨 가지 않는다', R.rows.every((r) => r.step <= 0.14), R.rows.map((r) => (r.step * 100).toFixed(1)).join(' ') + ' cm'),
        ok('머리와 가슴이 그의 몸에 대해 한 틱에 0.3 m 넘게 튀지 않는다', R.rows.every((r) => r.jerk <= 0.3), R.rows.map((r) => (r.jerk * 100).toFixed(1)).join(' ') + ' cm'),
        ok('물린 뒤 1.2초 동안 새 공격을 시작하지 못한다', R.rows.every((r) => !r.began || r.began >= 144), R.rows.map((r) => (r.began ? `${r.id} ${(r.began / 120).toFixed(2)}초` : '없음')).join(', ')),
      ];
    },
  },
];
