// OWNER: mission. Autopilot that plays the mission through ctx.input (the same
// action interface a human uses): it follows nav paths toward the mission's
// current goal (ctx.mission.goal()), aims at the nearest visible enemy with a
// smoothed look (player.setLook), fires / ADS / reloads / switches implements
// by range, throws a shockwave at groups or sentinels, raises a ward under
// heavy fire, blinks away from melee, holds F for interactions, and unsticks
// itself (jump, blink, re-path).
//
//   const bot = createBot(ctx, { equipment: true });
//   ctx.input.setScript((tick, s) => bot.drive(tick, s));
//   bot.stats -> { shots, switches, reloads, equipment{}, engaged, stuck, maxStall, travelled }
//
// Deterministic: ctx.time + ctx.rng('mission:bot') only.
import * as THREE from 'three';

const V = () => new THREE.Vector3();
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const SPEED = { firefly: 220, starlance: 450, hailstone: 165 };

export function createBot(ctx, opts = {}) {
  const rng = ctx.rng('mission:bot');
  const useEquipment = opts.equipment !== false;
  const dt = ctx.time.dt || 1 / 120;
  const st = {
    path: [], pathI: 0, pathGoal: null, planT: -99,
    target: null, targetT: 0, lostT: -99, aimErr: 1,
    lastProgressT: 0, bestD: Infinity, stallRef: null,
    weaponWantT: 0, lastSwitchT: -99, want: 'firefly',
    tapT: 0, eqT: { shockwave: -99, ward: -99, blink: -99 },
    strafe: null, strafeT: 0,
    visCache: new Map(), visT: 0,
    lastPos: null,
  };
  const stats = { shots: 0, switches: 0, reloads: 0, equipment: { shockwave: 0, ward: 0, blink: 0 }, engaged: 0, stuck: 0, maxStall: 0, travelled: 0, interacts: 0, jumps: 0, stuckAt: [] };
  const off = [ctx.events.on(ctx.EV.WEAPON_FIRE, () => { stats.shots++; })];
  const _a = V(), _b = V(), _c = V();

  // ------------------------------------------------------------------ perception
  function visible(e) {
    const c = st.visCache.get(e);
    if (c && ctx.time.t - c.t < 0.1) return c.v;
    const p = ctx.player;
    e.getAimPoint(_a);
    const d = _a.distanceTo(p.eye);
    const v = d < 55 && ctx.physics.lineOfSight(p.eye, _a);
    st.visCache.set(e, { t: ctx.time.t, v, d });
    return v;
  }
  function candidates() {
    const out = [];
    if (!ctx.ai) return out;
    const p = ctx.player;
    for (const e of ctx.ai.enemies) {
      if (!e.alive) continue;
      if (e.tag === 'inf_guardian' && e.state !== 'combat') continue;     // let sleeping statues lie
      const d = e.position.distanceTo(p.position);
      if (d > 55) continue;
      if (!visible(e)) continue;
      out.push({ e, d });
    }
    return out;
  }
  function pickTarget(list) {
    let best = null, bs = Infinity;
    for (const c of list) {
      let s = c.d;
      if (c.e.type === 'wraith' && c.d < 9) s -= 6;
      if (c.e === st.target) s -= 4;
      if (s < bs) { bs = s; best = c; }
    }
    return best;
  }

  // ------------------------------------------------------------------ navigation
  function plan(goal) {
    const nav = ctx.world.nav;
    st.path = nav.findPath(ctx.player.position, goal, { smooth: true });
    if (!st.path.length) st.path = [goal.clone()];
    st.pathI = 0;
    // remaining length after each waypoint (progress metric that survives re-plans)
    st.suffix = new Array(st.path.length).fill(0);
    for (let i = st.path.length - 2; i >= 0; i--) st.suffix[i] = st.suffix[i + 1] + st.path[i].distanceTo(st.path[i + 1]);
    if (!st.pathGoal || st.pathGoal.distanceTo(goal) > 1.0) { st.bestD = Infinity; st.lastProgressT = ctx.time.t; }
    st.pathGoal = goal.clone();
    st.planT = ctx.time.t;
  }
  function remaining() {
    const w = st.path[st.pathI];
    if (!w) return 0;
    const p = ctx.player.position;
    return Math.hypot(w.x - p.x, w.z - p.z) + (st.suffix ? st.suffix[st.pathI] || 0 : 0);
  }
  function nextWaypoint() {
    const p = ctx.player.position;
    while (st.pathI < st.path.length - 1) {
      const w = st.path[st.pathI];
      if (Math.hypot(w.x - p.x, w.z - p.z) < 0.6 && Math.abs(w.y - p.y) < 1.4) st.pathI++;
      else break;
    }
    return st.path[st.pathI] || null;
  }

  // ------------------------------------------------------------------ input helpers
  function moveToward(s, dirX, dirZ) {
    const len = Math.hypot(dirX, dirZ);
    if (len < 1e-4) return { fwd: 0, rgt: 0 };
    dirX /= len; dirZ /= len;
    const y = ctx.player.yaw;
    const fx = -Math.sin(y), fz = -Math.cos(y), rx = Math.cos(y), rz = -Math.sin(y);
    const fwd = dirX * fx + dirZ * fz, rgt = dirX * rx + dirZ * rz;
    if (fwd > 0.3) s.hold('forward'); else if (fwd < -0.3) s.hold('back');
    if (rgt > 0.3) s.hold('right'); else if (rgt < -0.3) s.hold('left');
    return { fwd, rgt };
  }
  function lookToward(yaw, pitch, rate = 14, maxRate = 7) {
    const p = ctx.player;
    const k = 1 - Math.exp(-rate * dt);
    const dy = clamp(wrap(yaw - p.yaw) * k, -maxRate * dt, maxRate * dt);
    const dp = clamp((pitch - p.pitch) * k, -maxRate * dt, maxRate * dt);
    p.setLook(p.yaw + dy, p.pitch + dp);
  }
  function aimAngles(point) {
    const eye = ctx.player.eye;
    const dx = point.x - eye.x, dy = point.y - eye.y, dz = point.z - eye.z;
    return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)), dist: Math.hypot(dx, dy, dz) };
  }

  // ------------------------------------------------------------------ weapons
  function weaponFor(d, e) {
    if (e && e.type === 'sentinel') return d > 16 ? 'starlance' : 'firefly';
    if (d > 24) return 'starlance';
    if (d < 6.5) return 'hailstone';
    return 'firefly';
  }
  function chooseWeapon(s, want) {
    const W = ctx.weapons;
    if (!W || !W.current) return;
    const t = ctx.time.t;
    if (want !== st.want) { st.want = want; st.weaponWantT = t; }
    if (W.current.id === want || t - st.weaponWantT < 0.45 || t - st.lastSwitchT < 2.2) return;
    const key = { firefly: 'weapon1', starlance: 'weapon2', hailstone: 'weapon3' }[want];
    if (key) { s.tap(key); st.lastSwitchT = t; stats.switches++; }
  }

  // ------------------------------------------------------------------ main
  function drive(tick, s) {
    s.clear();
    const p = ctx.player, M = ctx.mission, t = ctx.time.t;
    if (!p || !p.alive) return;
    if (st.lastPos) stats.travelled += Math.hypot(p.position.x - st.lastPos.x, p.position.z - st.lastPos.z);
    st.lastPos = (st.lastPos || V()).copy(p.position);
    const goal = M && M.goal ? M.goal() : null;
    const W = ctx.weapons;
    const cur = W && W.current;

    // ---- target selection (10 Hz)
    if (tick % 12 === 0 || (st.target && !st.target.alive)) {
      const list = candidates();
      const pick = pickTarget(list);
      const prev = st.target;
      st.target = pick ? pick.e : null;
      if (st.target && st.target !== prev) { st.targetT = t; stats.engaged++; }
      if (!st.target && prev) st.lostT = t;
      st.nearby = list;
    }
    const tgt = st.target && st.target.alive ? st.target : null;
    let tgtDist = Infinity;

    // ---- aim
    if (tgt) {
      tgt.getAimPoint(_b);
      const d0 = _b.distanceTo(p.eye);
      const sp = (cur && SPEED[cur.id]) || 220;
      _b.addScaledVector(_c.copy(tgt.velocity || _c.set(0, 0, 0)).setY(0), d0 / sp);
      const a = aimAngles(_b);
      tgtDist = a.dist;
      lookToward(a.yaw, a.pitch);
      const ey = Math.abs(wrap(a.yaw - p.yaw)), ep = Math.abs(a.pitch - p.pitch);
      st.aimErr = Math.hypot(ey, ep);
      chooseWeapon(s, weaponFor(tgtDist, tgt));
    } else {
      st.aimErr = 1;
    }

    // ---- movement
    let moving = false, wantSprint = false;
    if (goal && goal.position) {
      const gp = goal.position;
      const dGoal = Math.hypot(gp.x - p.position.x, gp.z - p.position.z);
      const radius = goal.radius || 1.5;
      const itNow = M.interaction;
      const notInRange = goal.interact && itNow && itNow.id === goal.interact && !itNow.inRange;
      const needMove = dGoal > radius || Math.abs(gp.y - p.position.y) > 1.6 || notInRange;
      if (needMove) {
        if (!st.pathGoal || st.pathGoal.distanceTo(gp) > 1.0 || t - st.planT > 1.2) plan(gp);
        const w = nextWaypoint();
        if (w) {
          const dx = w.x - p.position.x, dz = w.z - p.position.z;
          // fighting in 'push' mode: keep advancing, but walk (sprinting blocks casting)
          moveToward(s, dx, dz);
          moving = true;
          if (!tgt) lookToward(Math.atan2(-dx, -dz), clamp((w.y - p.position.y) * 0.15, -0.3, 0.3), 9, 5);
          const far = dGoal > 6;
          wantSprint = far && (!tgt || (goal.sprint && tgtDist > 14));
        }
        // progress / stall tracking
        const rem = remaining();
        if (rem < st.bestD - 0.3) { st.bestD = rem; st.lastProgressT = t; }
      } else {
        st.bestD = Infinity; st.lastProgressT = t;
        if (goal.mode === 'hold' && tgt) {
          // small strafes on the dais while fighting
          if (!st.strafe || t > st.strafeT) {
            const a = rng.float(0, Math.PI * 2), r = rng.float(0.3, Math.max(0.4, radius * 0.6));
            st.strafe = new THREE.Vector3(gp.x + Math.cos(a) * r, gp.y, gp.z + Math.sin(a) * r);
            st.strafeT = t + rng.float(1.2, 2.4);
          }
          const dx = st.strafe.x - p.position.x, dz = st.strafe.z - p.position.z;
          if (Math.hypot(dx, dz) > 0.35) { moveToward(s, dx, dz); moving = true; }
        }
      }
      // interaction
      const it = M.interaction;
      if (goal.interact && it && it.id === goal.interact && it.inRange) {
        s.hold('interact');
        if (!st.interacting) { st.interacting = true; stats.interacts++; }
        if (!tgt) {
          const a = aimAngles(it.position.clone().setY(it.position.y + 1.2));
          lookToward(a.yaw, a.pitch * 0.5, 8, 4);
        }
      } else st.interacting = false;
      // stuck handling
      const stall = moving ? t - st.lastProgressT : 0;
      stats.maxStall = Math.max(stats.maxStall, stall);
      if (moving && stall > 1.6 && tick % 60 === 0) { s.tap('jump'); stats.jumps++; }
      if (moving && stall > 3.2 && t - st.eqT.blink > 4) {
        st.eqT.blink = t;
        plan(gp);
        if (useEquipment) { s.tap('blink'); stats.equipment.blink++; }
        stats.stuck++;
        if (stats.stuckAt.length < 12) stats.stuckAt.push(`${M.beat}@${Math.round(p.position.x)},${Math.round(p.position.y)},${Math.round(p.position.z)}->${Math.round(gp.x)},${Math.round(gp.z)}`);
        st.lastProgressT = t - 1.6;
      }
    }
    if (wantSprint && !tgt) s.hold('sprint');

    // ---- shooting
    if (tgt && cur && p.canFire && p.canFire()) {
      const tol = Math.max(0.018, Math.atan2(0.32, Math.max(1, tgtDist)));
      const settled = t - st.targetT > 0.16;
      const id = cur.id;
      if (id === 'starlance' && tgtDist > 10) s.hold('ads');
      if (id === 'firefly' && tgtDist > 22) s.hold('ads');
      if (settled && st.aimErr < tol * 1.6 && cur.charges > 0 && !cur.reloading) {
        if (id === 'firefly') s.hold('fire');
        else if (t >= st.tapT) { s.tap('fire'); st.tapT = t + (id === 'starlance' ? 0.42 : 0.9); }
      }
    }

    // ---- reload
    if (cur && !cur.reloading && W.state === 'ready') {
      const frac = cur.maxCharges ? cur.charges / cur.maxCharges : 1;
      if (cur.charges === 0 || (!tgt && t - st.lostT > 1.2 && frac < 0.45)) { s.tap('reload'); stats.reloads++; }
    }

    // ---- equipment
    if (useEquipment && W && W.equipment) {
      const eq = W.equipment;
      const ready = (k) => eq[k] && eq[k].charges > 0 && t - st.eqT[k] > ({ shockwave: 9, ward: 22, blink: 5 })[k];
      if (tgt && ready('shockwave') && tgtDist > 7 && tgtDist < 22 && st.aimErr < 0.08) {
        let group = 0;
        for (const c of st.nearby || []) if (c.e !== tgt && c.e.position.distanceTo(tgt.position) < 4.5) group++;
        if (group >= 1 || tgt.type === 'sentinel') { s.tap('shockwave'); st.eqT.shockwave = t; stats.equipment.shockwave++; }
      }
      if (ready('ward')) {
        let combat = 0;
        for (const c of st.nearby || []) if (c.e.state === 'combat' && c.d < 25) combat++;
        if (combat >= 3) { s.tap('ward'); st.eqT.ward = t; stats.equipment.ward++; }
      }
      if (ready('blink') && tgt && (tgt.type === 'wraith' || tgt.type === 'sentinel') && tgtDist < 3.6) {
        s.release('forward'); s.hold('back'); s.tap('blink'); st.eqT.blink = t; stats.equipment.blink++;
      }
    }
  }

  return {
    drive,
    stats,
    state: st,
    dispose() { for (const f of off) f(); },
  };
}
