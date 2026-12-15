// OWNER: weapons. Casting implements (firefly wand / starlance staff /
// hailstone focus) with modern-CoD gunplay: fire cadence, mana charges as a
// magazine, channelled reloads (magazine-style and charge-by-charge), ADS with
// optical zoom, deterministic recoil (camera climb + recovery via addLook,
// view punch springs, viewmodel kick), hip spread bloom, sprint-out delay,
// weapon switching, and the equipment (shockwave orb, ward, blink).
// Viewmodel (hands + implements) lives in ./viewmodel.js.
// Contract: ARCHITECTURE.md §3.weapons. Notes: ./NOTES.md.
import * as THREE from 'three';
import { WEAPON_DEFS, WEAPON_ORDER, EQUIPMENT_DEFS, WALK_SPEED, fovScaleFor } from './defs.js';
import { createViewmodel } from './viewmodel.js';
import { createEquipmentVisuals } from './equipment.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth01 = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const V = () => new THREE.Vector3();

function springStep(s, target, k, zeta, dt) {
  const c = 2 * zeta * Math.sqrt(k);
  s.v += (k * (target - s.x) - c * s.v) * dt;
  s.x += s.v * dt;
}

export default function createWeapons(ctx) {
  const EV = ctx.EV;
  const emit = (t, p) => ctx.events.emit(t, p);
  const rng = ctx.rng('weapons');
  const rngSpread = ctx.rng('weapons:spread');

  // ------------------------------------------------------------------ slots
  const defs = {};
  const slots = {};
  for (const id of WEAPON_ORDER) {
    const d = WEAPON_DEFS[id];
    defs[id] = Object.assign({}, d, { fovScale: fovScaleFor(d.zoom), interval: 60 / d.rpm, charges: d.maxCharges });
    slots[id] = { id, def: defs[id], charges: d.maxCharges, maxCharges: d.maxCharges, reloading: false, reloadProgress: 0, ads01: 0, state: 'ready' };
  }

  // ------------------------------------------------------------------ equipment state
  const equipment = {};
  for (const [kind, d] of Object.entries(EQUIPMENT_DEFS)) {
    equipment[kind] = { kind, name: d.name, charges: d.charges, maxCharges: d.charges, cooldown: 0, cooldownMax: d.cooldown, ready: true, active: false };
  }
  equipment.ward.remaining = 0;
  equipment.ward.duration = EQUIPMENT_DEFS.ward.duration;
  equipment.ward.ward = null;

  // ------------------------------------------------------------------ runtime state
  const S = {
    cur: 'firefly', state: 'ready', stateT: 0, stateDur: 0, pending: null,
    nextFire: 0, pressT: -9, lastFireT: -9, burst: 0, dryLatch: false, emptyT: -1,
    adsLin: 0, adsTarget: false, adsEvent: false,
    bloom: 0, spread: 0,
    reload: null,
    rec: { pendYaw: 0, pendPitch: 0, climbYaw: 0, climbPitch: 0, recYaw: 0, recPitch: 0, recovering: false },
    punch: { pitch: { x: 0, v: 0 }, yaw: { x: 0, v: 0 }, roll: { x: 0, v: 0 } },
    lookAdded: { yaw: 0, pitch: 0 },
    throwAt: -1, throwDir: null,
    shots: 0,
  };

  const api = {
    name: 'weapons',
    list: WEAPON_ORDER.slice(),
    defs, slots, equipment,
    ads: 0,
    spread: defs.firefly.spread.hip,
    get current() { return slots[S.cur]; },
    get state() { return S.state; },
    get id() { return S.cur; },
  };

  // ------------------------------------------------------------------ helpers
  const p = () => ctx.player;
  const cur = () => slots[S.cur];
  const def = () => defs[S.cur];

  function setState(st, dur = 0) { S.state = st; S.stateT = 0; S.stateDur = dur; for (const id in slots) slots[id].state = id === S.cur ? st : 'ready'; }

  function addLook(dy, dp) {
    const pl = p();
    pl.addLook(dy, dp);
    S.lookAdded.yaw += dy; S.lookAdded.pitch += dp;
  }

  // ------------------------------------------------------------------ equip / switch
  function equip(id, { instant = false } = {}) {
    if (!slots[id]) return false;
    if (id === S.cur && S.state !== 'holster') return false;
    if (S.state === 'reload') cancelReload();
    if (instant) {
      S.cur = id; S.pending = null;
      setState('ready');
      vm.setWeapon(id, true);
      emit(EV.WEAPON_EQUIP, { id, def: defs[id] });
      return true;
    }
    if (S.state === 'equip' && S.stateT < 0.08) {
      // switching again right after a raise started: swap directly
      S.cur = id; S.pending = null; raise();
      return true;
    }
    S.pending = id;
    if (S.state !== 'holster') setState('holster', def().holsterTime);
    return true;
  }
  function raise() {
    setState('equip', def().equipTime);
    vm.setWeapon(S.cur, false);
    S.nextFire = ctx.time.t + 0.0;
    S.bloom = 0; S.burst = 0;
    emit(EV.WEAPON_EQUIP, { id: S.cur, def: def() });
  }

  // ------------------------------------------------------------------ reload
  function startReload() {
    const s = cur(), d = def();
    if (s.charges >= s.maxCharges) return false;
    const R = d.reload;
    let dur;
    if (R.type === 'charge') dur = R.start + R.per * (s.maxCharges - s.charges) + R.end;
    else dur = s.charges > 0 ? R.tactical : R.time;
    S.reload = { type: R.type, t: 0, dur, from: s.charges, inserted: false, phase: R.type === 'charge' ? 'start' : 'channel', phaseT: 0, added: 0 };
    s.reloading = true; s.reloadProgress = 0;
    setState('reload', dur);
    vm.onReload('start', S.reload);
    emit(EV.WEAPON_RELOAD, { id: S.cur, phase: 'start', duration: dur, from: s.charges, type: R.type });
    return true;
  }
  function finishReload(phase = 'end') {
    const s = cur();
    s.reloading = false; s.reloadProgress = phase === 'end' ? 1 : s.reloadProgress;
    S.reload = null;
    setState('ready');
    vm.onReload(phase);
    emit(EV.WEAPON_RELOAD, { id: S.cur, phase });
  }
  function cancelReload() {
    if (S.state !== 'reload' || !S.reload) return;
    const r = S.reload;
    const s = cur();
    s.reloading = false;
    S.reload = null;
    vm.onReload('cancel');
    emit(EV.WEAPON_RELOAD, { id: S.cur, phase: (r.type === 'charge' && r.added > 0) || r.inserted ? 'end' : 'cancel' });
    setState('ready');
  }
  function updateReload(dt) {
    const r = S.reload, s = cur(), d = def(), R = d.reload;
    r.t += dt;
    if (r.type === 'channel') {
      const u = r.t / r.dur;
      s.reloadProgress = clamp(u, 0, 1);
      if (!r.inserted && u >= R.insert) { r.inserted = true; s.charges = s.maxCharges; vm.onReload('insert', r); }
      if (u >= 1) finishReload('end');
      return;
    }
    // charge-by-charge (hailstone)
    r.phaseT += dt;
    if (r.phase === 'start' && r.phaseT >= R.start) { r.phase = 'loop'; r.phaseT = 0; r.loopInserted = false; }
    if (r.phase === 'loop') {
      if (!r.loopInserted && r.phaseT >= R.per * R.insert) {
        r.loopInserted = true; s.charges = Math.min(s.maxCharges, s.charges + 1); r.added++;
        vm.onReload('insert', r);
        emit('weapons:charge', { id: S.cur, charges: s.charges });
      }
      if (r.phaseT >= R.per) {
        r.phaseT = 0; r.loopInserted = false;
        if (s.charges >= s.maxCharges) { r.phase = 'end'; vm.onReload('endPhase', r); }
      }
    }
    const total = R.start + R.per * Math.max(1, s.maxCharges - r.from) + R.end;
    const done = r.phase === 'end' ? R.start + R.per * (s.maxCharges - r.from) + r.phaseT : (r.phase === 'start' ? r.phaseT : R.start + R.per * r.added + r.phaseT);
    s.reloadProgress = clamp(done / total, 0, 1);
    if (r.phase === 'end' && r.phaseT >= R.end) finishReload('end');
  }

  // ------------------------------------------------------------------ fire
  const _dir = V(), _a = V(), _b = V(), _m = V();
  function coneDir(base, angle, phi, out) {
    // orthonormal basis around base
    if (Math.abs(base.y) < 0.95) _a.set(0, 1, 0).cross(base).normalize(); else _a.set(1, 0, 0).cross(base).normalize();
    _b.crossVectors(base, _a);
    const s = Math.sin(angle);
    return out.copy(base).multiplyScalar(Math.cos(angle)).addScaledVector(_a, s * Math.cos(phi)).addScaledVector(_b, s * Math.sin(phi)).normalize();
  }

  function fire() {
    const s = cur(), d = def(), pl = p();
    const t = ctx.time.t, dt = ctx.time.dt;
    s.charges--;
    S.burst = t - S.lastFireT > Math.max(0.28, d.interval * 1.6) ? 0 : S.burst + 1;
    S.lastFireT = t;
    S.shots++;
    const base = t - S.nextFire < dt * 1.01 ? S.nextFire : t;
    S.nextFire = base + d.interval;
    const ray = pl.getAimRay();
    const muzzle = vm.muzzleWorld(_m);
    const ads = api.ads;
    const spread = S.spread;
    const pellets = d.pellets || 1;
    const ringRot = rngSpread.float(0, Math.PI * 2);
    for (let i = 0; i < pellets; i++) {
      let ang, phi;
      if (pellets === 1) { ang = spread * Math.sqrt(rngSpread.next()); phi = rngSpread.float(0, Math.PI * 2); }
      else if (i === 0) { ang = spread * 0.12 * rngSpread.next(); phi = rngSpread.float(0, Math.PI * 2); }
      else { ang = spread * (0.5 + 0.5 * rngSpread.next()); phi = ringRot + ((i - 1) / (pellets - 1)) * Math.PI * 2 + rngSpread.float(-0.25, 0.25); }
      coneDir(ray.direction, ang, phi, _dir);
      ctx.spells.cast({
        kind: d.projectile, origin: ray.origin, direction: _dir, team: 'player', owner: pl,
        visualOrigin: muzzle, weaponId: d.id, damage: d.damage, speed: d.speed, headMul: d.headMul, pierce: d.pierce || 0,
      });
    }
    emit(EV.WEAPON_FIRE, { id: d.id, origin: ray.origin.clone(), direction: ray.direction.clone(), ads: ads > 0.5, charges: s.charges, maxCharges: s.maxCharges, muzzle: muzzle.clone(), pellets });
    if (ctx.lighting && ctx.lighting.flash) {
      const f = d.flash;
      ctx.lighting.flash(muzzle, new THREE.Color(f.color[0], f.color[1], f.color[2]), f.intensity, f.distance, f.life);
    }
    // ---- recoil (deterministic pattern + small rng)
    const R = d.recoil;
    const i = S.burst;
    let mul = 1 + (R.adsMul - 1) * ads;
    if (pl.crouched && pl.state === 'ground') mul *= R.crouchMul;
    const pitchK = R.pitch * (1 + R.ramp * Math.min(i, 10) / 10) * (1 + R.rand * 0.5 * rng.gauss() * 0.5);
    const yawK = R.yaw * (R.pattern(i) + R.rand * rng.float(-1, 1));
    S.rec.pendPitch += pitchK * mul;
    S.rec.pendYaw -= yawK * mul;               // positive pattern drifts right (yaw is CCW)
    if (S.rec.recovering) { S.rec.recovering = false; S.rec.recYaw = 0; S.rec.recPitch = 0; }
    const P = R.punch, w = Math.sqrt(520);
    const pm = 1 - 0.45 * ads;
    S.punch.pitch.v += P.pitch * w * 1.7 * pm * (0.85 + 0.3 * rng.next());
    S.punch.yaw.v += P.yaw * w * 1.7 * pm * rng.float(-1, 1);
    S.punch.roll.v += P.roll * w * 1.7 * pm * rng.float(-1, 1);
    pl.addShake(R.shake * (1 - 0.5 * ads));
    S.bloom = Math.min(d.spread.bloomMax, S.bloom + d.spread.bloom);
    vm.onFire(d, i, rng);
    if (s.charges <= 0) S.emptyT = t;
  }

  function canShoot() {
    const pl = p();
    if (!pl.alive) return false;
    if (typeof pl.canFire === 'function' && !pl.canFire()) return false;
    if ((pl.sinceSprint ?? 99) < def().sprintOut) return false;
    if (S.throwAt >= 0) return false;
    return true;
  }

  // ------------------------------------------------------------------ equipment
  const eqVis = createEquipmentVisuals(ctx);
  function consume(kind) {
    const e = equipment[kind];
    e.charges--;
    if (e.cooldown <= 0) e.cooldown = e.cooldownMax;
  }
  function updateEquipment(dt) {
    const inp = ctx.input, pl = p();
    const t = ctx.time.t;
    for (const kind in equipment) {
      const e = equipment[kind];
      if (e.charges < e.maxCharges) {
        e.cooldown = Math.max(0, e.cooldown - dt);
        if (e.cooldown <= 0) {
          e.charges++;
          e.cooldown = e.charges < e.maxCharges ? e.cooldownMax : 0;
          emit(EV.EQUIP_READY, { kind });
        }
      }
    }
    // ward lifetime
    const W = equipment.ward;
    if (W.active) {
      W.remaining = Math.max(0, W.remaining - dt);
      if (W.remaining <= 0) {
        W.active = false;
        if (W.ward) { W.ward.active = false; ctx.spells.removeWard(W.ward); }
        eqVis.wardEnd(W.ward);
        W.ward = null;
      }
    }
    // pending throw release
    if (S.throwAt >= 0 && t >= S.throwAt) {
      S.throwAt = -1;
      const D = EQUIPMENT_DEFS.shockwave;
      const ray = pl.getAimRay();
      const dir = ray.direction.clone();
      // lob: lift the throw above the crosshair
      const right = new THREE.Vector3(Math.cos(pl.yaw), 0, -Math.sin(pl.yaw));
      dir.applyAxisAngle(right, D.lift).normalize();
      const origin = ray.origin.clone().addScaledVector(right, -0.12).add(new THREE.Vector3(0, -0.06, 0));
      const carry = pl.velocity.clone().multiplyScalar(D.carry);
      ctx.spells.cast({ kind: 'shockwave_orb', origin, direction: dir, team: 'player', owner: pl, speed: D.speed, velocity: carry, visualOrigin: vm.handWorld('left', V()), weaponId: 'shockwave' });
      emit(EV.EQUIP_USE, { kind: 'shockwave', position: origin.clone(), direction: dir.clone() });
    }
    if (!pl.alive) return;
    const busy = pl.state === 'mantle' || pl.dashing;
    // shockwave (G)
    if (inp.pressed('shockwave') && equipment.shockwave.charges > 0 && !busy && S.throwAt < 0) {
      consume('shockwave');
      if (S.state === 'reload') cancelReload();
      S.throwAt = t + EQUIPMENT_DEFS.shockwave.windup;
      vm.onEquipment('shockwave');
    }
    // ward (X)
    if (inp.pressed('ward') && W.charges > 0 && !W.active && !busy) {
      const D = EQUIPMENT_DEFS.ward;
      consume('ward');
      const fwd = new THREE.Vector3(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw));
      const center = pl.position.clone().addScaledVector(fwd, D.distance);
      center.y += D.height;
      W.ward = ctx.spells.addWard({ team: 'player', center, axis: fwd.clone(), radius: D.radius, owner: pl, active: true, born: t });
      W.active = true; W.remaining = D.duration;
      eqVis.wardStart(W.ward);
      vm.onEquipment('ward');
      emit(EV.EQUIP_USE, { kind: 'ward', position: center.clone(), direction: fwd.clone() });
    }
    // blink (V)
    if (inp.pressed('blink') && equipment.blink.charges > 0 && !busy) {
      const D = EQUIPMENT_DEFS.blink;
      const fx = (inp.held('right') ? 1 : 0) - (inp.held('left') ? 1 : 0);
      const fz = (inp.held('forward') ? 1 : 0) - (inp.held('back') ? 1 : 0);
      const dir = new THREE.Vector3();
      if (fx || fz) {
        const f = new THREE.Vector3(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw));
        const r = new THREE.Vector3(Math.cos(pl.yaw), 0, -Math.sin(pl.yaw));
        dir.addScaledVector(f, fz).addScaledVector(r, fx).normalize();
      } else pl.forward(dir);
      const from = pl.position.clone();
      if (pl.dash(dir, D.distance, D.duration)) {
        consume('blink');
        vm.onEquipment('blink', dir);
        emit(EV.EQUIP_USE, { kind: 'blink', position: from, direction: dir.clone() });
      }
    }
    for (const kind in equipment) { const e = equipment[kind]; e.ready = e.charges > 0 && !(kind === 'ward' && e.active); }
  }

  // ------------------------------------------------------------------ tick
  function update(dt) {
    const inp = ctx.input, pl = p();
    const t = ctx.time.t;
    S.stateT += dt;

    updateEquipment(dt);

    // ---- weapon switching
    if (pl.alive) {
      let want = null;
      if (inp.pressed('weapon1')) want = WEAPON_ORDER[0];
      if (inp.pressed('weapon2')) want = WEAPON_ORDER[1];
      if (inp.pressed('weapon3')) want = WEAPON_ORDER[2];
      const base = S.pending || S.cur;
      const bi = WEAPON_ORDER.indexOf(base);
      if (inp.pressed('weaponNext')) want = WEAPON_ORDER[(bi + 1) % WEAPON_ORDER.length];
      if (inp.pressed('weaponPrev')) want = WEAPON_ORDER[(bi + WEAPON_ORDER.length - 1) % WEAPON_ORDER.length];
      if (want && want !== base) equip(want);
    }

    // ---- state timers
    if (S.state === 'holster' && S.stateT >= S.stateDur) {
      if (S.pending) { S.cur = S.pending; S.pending = null; }
      raise();
    } else if (S.state === 'equip' && S.stateT >= S.stateDur) setState('ready');
    else if (S.state === 'reload') {
      // hailstone: firing interrupts the charge-by-charge channel
      if (S.reload && S.reload.type === 'charge' && inp.pressed('fire') && cur().charges > 0 && S.reload.phase !== 'start') {
        cancelReload();
        S.nextFire = t + 0.12;
        S.pressT = t;
      } else updateReload(dt);
    }

    // ---- ADS
    const d = def(), s = cur();
    const adsAllowed = pl.alive && S.state !== 'reload' && S.state !== 'holster' && !pl.sprinting && pl.state !== 'mantle' && !pl.dashing && S.throwAt < 0;
    const adsWant = inp.held('ads') && adsAllowed;
    if (adsWant !== S.adsEvent) { S.adsEvent = adsWant; emit(EV.WEAPON_ADS, { id: S.cur, active: adsWant }); }
    const rate = adsWant ? 1 / d.adsIn : 1 / d.adsOut;
    S.adsLin = clamp(S.adsLin + (adsWant ? rate : -rate) * dt, 0, 1);
    api.ads = smooth01(S.adsLin);
    for (const id in slots) slots[id].ads01 = id === S.cur ? api.ads : 0;
    pl.fovScale = 1 + (d.fovScale - 1) * api.ads;
    pl.speedScale = d.speedScale;

    // ---- fire
    if (inp.pressed('fire')) { S.pressT = t; S.dryLatch = false; }
    const buffered = t - S.pressT <= 0.15;
    const wantFire = d.mode === 'semi' ? buffered : (inp.held('fire') || buffered);
    if (wantFire && S.state === 'ready' && canShoot() && t + 1e-6 >= S.nextFire) {
      if (s.charges > 0) {
        fire();
        if (d.mode === 'semi') S.pressT = -9;
      } else if (!S.dryLatch) {
        S.dryLatch = true; S.pressT = -9;
        vm.onDry();
        emit(EV.WEAPON_DRY, { id: S.cur });
        S.emptyT = t - 0.2;
      }
    }
    // reload: manual (R) or automatic shortly after running dry
    if (S.state === 'ready' && pl.alive && s.charges < s.maxCharges && S.throwAt < 0) {
      if (inp.pressed('reload') || (s.charges <= 0 && S.emptyT >= 0 && t - S.emptyT > 0.32)) { S.emptyT = -1; startReload(); }
    }

    // ---- spread (half-angle, radians)
    const SP = d.spread;
    if (t - S.lastFireT > 0.06) S.bloom *= Math.exp(-SP.bloomDecay * dt);
    const speed = Math.hypot(pl.velocity.x, pl.velocity.z);
    const moveK = clamp(speed / WALK_SPEED, 0, 1.45);
    let hip = SP.hip + SP.move * moveK + S.bloom;
    if (pl.state === 'air') hip += SP.air;
    if (pl.state === 'slide') hip += SP.slide;
    if (pl.crouched && pl.state === 'ground') hip *= SP.crouch;
    const adsS = SP.ads + SP.move * moveK * 0.12 + S.bloom * SP.adsBloom;
    const target = hip + (adsS - hip) * api.ads;
    S.spread += (target - S.spread) * (1 - Math.exp(-18 * dt));
    api.spread = S.spread;

    // ---- recoil climb + recovery (permanent aim change)
    const R = d.recoil;
    const k = 1 - Math.exp(-R.climbRate * dt);
    if (Math.abs(S.rec.pendPitch) > 1e-7 || Math.abs(S.rec.pendYaw) > 1e-7) {
      const dp = S.rec.pendPitch * k, dy = S.rec.pendYaw * k;
      S.rec.pendPitch -= dp; S.rec.pendYaw -= dy;
      addLook(dy, dp);
      S.rec.climbPitch += dp; S.rec.climbYaw += dy;
    }
    if (!S.rec.recovering && t - S.lastFireT > R.recoverDelay && (Math.abs(S.rec.climbPitch) > 1e-6 || Math.abs(S.rec.climbYaw) > 1e-6) && !(inp.held('fire') && s.charges > 0 && S.state === 'ready')) {
      S.rec.recovering = true;
      S.rec.recPitch = S.rec.climbPitch * R.recover; S.rec.recYaw = S.rec.climbYaw * R.recover;
      S.rec.climbPitch = 0; S.rec.climbYaw = 0;
    }
    if (S.rec.recovering) {
      const kr = 1 - Math.exp(-R.recoverRate * dt);
      const rp = S.rec.recPitch * kr, ry = S.rec.recYaw * kr;
      S.rec.recPitch -= rp; S.rec.recYaw -= ry;
      addLook(-ry, -rp);
      if (Math.abs(S.rec.recPitch) < 1e-6 && Math.abs(S.rec.recYaw) < 1e-6) S.rec.recovering = false;
    }

    // ---- view punch springs (transient)
    springStep(S.punch.pitch, 0, 520, 0.62, dt);
    springStep(S.punch.yaw, 0, 520, 0.62, dt);
    springStep(S.punch.roll, 0, 420, 0.55, dt);
    pl.viewPunch.pitch = S.punch.pitch.x;
    pl.viewPunch.yaw = S.punch.yaw.x;
    pl.viewPunch.roll = S.punch.roll.x;

    vm.tick(dt);
    eqVis.tick(dt);
  }

  function preRender(frameDt) {
    vm.frame(frameDt);
    eqVis.frame(frameDt);
    const fx = ctx.render.fx;
    if (fx) {
      fx.ads = api.ads * (def().scope ? 1 : 0.45);
      fx.flash = vm.flash01();
      fx.blink = p().dashing ? Math.sin(Math.PI * (p().dash01 || 0)) : 0;
      fx.ward = equipment.ward.active ? Math.min(1, equipment.ward.remaining * 2, (EQUIPMENT_DEFS.ward.duration - equipment.ward.remaining) * 4) * 0.6 : 0;
    }
  }

  // viewmodel (hands + implements) — reads S / api through this accessor
  const vm = createViewmodel(ctx, {
    api, S, slots, defs,
    get cur() { return S.cur; },
    get state() { return S.state; },
    get stateT() { return S.stateT; },
    get stateDur() { return S.stateDur; },
    get reload() { return S.reload; },
    get throwing() { return S.throwAt >= 0; },
    consumeLookAdded() { const r = { yaw: S.lookAdded.yaw, pitch: S.lookAdded.pitch }; S.lookAdded.yaw = 0; S.lookAdded.pitch = 0; return r; },
  });

  Object.assign(api, {
    update, preRender,
    /** Switch implement (holster + raise). opts.instant skips the animation. */
    equip,
    /** Start a reload channel on the current implement (returns false if full/busy). */
    reload() { return S.state === 'ready' ? startReload() : false; },
    /** Debug / shots: set charges of an implement. */
    setCharges(id, n) { const s = slots[id || S.cur]; if (s) s.charges = clamp(Math.round(n), 0, s.maxCharges); },
    /** Refill every implement and equipment charge (checkpoints, shots). */
    refill() {
      for (const id in slots) { slots[id].charges = slots[id].maxCharges; }
      for (const k in equipment) { const e = equipment[k]; e.charges = e.maxCharges; e.cooldown = 0; e.ready = true; }
    },
    /** World-space position of the casting focus tip (where bolts appear). */
    muzzleWorld(out = V()) { return vm.muzzleWorld(out); },
    viewmodel: vm,
    debug() {
      return { id: S.cur, state: S.state, charges: cur().charges, ads: api.ads, spread: api.spread, burst: S.burst, shots: S.shots, nextFire: S.nextFire, reload: S.reload ? { ...S.reload } : null, punch: { ...p().viewPunch }, fovScale: p().fovScale };
    },
    start() { vm.start(); eqVis.start(); },
  });
  return api;
}
