// OWNER: core (player controller + camera + health). Modern-CoD movement for a
// robed wizard: walk / sprint (latched) / crouch (toggle + hold) / slide /
// jump / mantle / vault / lean / blink-dash, spring-based camera (landing dip,
// step-phase head bob, strafe roll, sprint FOV kick, trauma shake, weapon view
// punch) and CoD-style health regeneration. Contract: ARCHITECTURE.md §3.player.
// Tuning in ./tuning.js, design notes in ./NOTES.md.
import * as THREE from 'three';
import { TUNING as T } from './tuning.js';
import { detectLedge, mantlePath, mantleDuration } from './mantle.js';

const V = () => new THREE.Vector3();
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const UP = new THREE.Vector3(0, 1, 0);

function spring(s, target, k, zeta, dt) {
  const c = 2 * zeta * Math.sqrt(k);
  s.v += (k * (target - s.x) - c * s.v) * dt;
  s.x += s.v * dt;
}
function hash1(i, seed) {
  let h = Math.imul((i | 0) ^ Math.imul(seed, 0x9e3779b1), 0x27d4eb2d);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}
/** 1D gradient (Perlin-style) noise in ~[-1,1]. */
export function noise1(x, seed) {
  const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10);
  const a = hash1(i, seed) * f, b = hash1(i + 1, seed) * (f - 1);
  return (a + (b - a) * u) * 2;
}

export default function createPlayer(ctx) {
  const { camera } = ctx.render;
  const EV = ctx.EV;
  const phys = ctx.physics;
  const rng = ctx.rng('player');
  const C = T.camera;

  // scratch
  const _f = V(), _r = V(), _w = V(), _t = V(), _u = V(), _probe = V();

  const p = {
    name: 'player',
    team: 'player', alive: true, health: T.health.max, maxHealth: T.health.max,
    position: V(), velocity: V(), prevPosition: V(),
    yaw: 0, pitch: 0,
    eye: V(), eyeHeight: T.standEye,
    state: 'ground', sprinting: false, crouched: false, lean: 0, grounded: true, moveSpeed: 0,
    radius: T.radius, height: T.standHeight,
    capsule: { radius: T.radius, height: T.standHeight },
    groundNormal: new THREE.Vector3(0, 1, 0), groundSurface: 'stone',
    /** Weapons write transient view punch (radians) every frame. */
    viewPunch: { pitch: 0, yaw: 0, roll: 0 },
    shake: 0,              // trauma 0..1 (shake magnitude = trauma²)
    shakeT: null,          // time its noise reads, null = the engine clock (duel: its own clock, so the same bout shakes the same)
    fovScale: 1,           // weapons write ADS zoom (1 = hip fire)
    baseFov: C.baseFov,    // vertical FOV, degrees
    speedScale: 1,         // weapons may write (weapon weight)
    invulnerable: false,
    dashing: false, dash01: 0,
    sprintBlend: 0,        // smoothed 0..1, for viewmodel sprint pose
    sinceSprint: 99,       // seconds since sprint ended (weapons: sprint-out time)
    slideTime: 0,          // seconds into the current slide
    mantle01: 0,           // progress of the current mantle (0 when none)
    mantleKind: null,
    timeSinceDamage: 99, regenerating: false,
    /** Step-cycle info for viewmodel sync: phase (steps), amount 0..1, x/y offsets (m). */
    bob: { phase: 0, amount: 0, x: 0, y: 0 },
    kills: 0, deaths: 0,
    // movement switches (duel mode flips them while it runs; defaults = the campaign)
    freeAttack: false,     // casting / aiming does not break the sprint
    autoSprint: false,     // moving forward sprints without the sprint key
    adsSlow: true,         // aiming (weapons.ads or a narrowed fovScale) slows movement and calms the bob
  };

  // internal state
  const S = {
    crouchToggle: false, sprintLatch: false,
    coyote: 0, jumpBuffer: 0, airTime: 0, airSpeedCap: T.walkSpeed, lastGroundY: 0,
    jumpedThisTick: false, slideCooldown: 0, slideDir: V(), slideSpeed: 0,
    mantle: null, dash: null, invulnUntil: 0, deathT: 0,
    eye: { x: T.standEye, v: 0 }, land: { x: 0, v: 0 }, landPitch: { x: 0, v: 0 },
    leanS: { x: 0, v: 0 }, stepOffset: 0, strafeRoll: 0, slideRoll: 0, fovKick: 0,
    bobAmt: 0, stepIndex: 0, mantleSign: 1, flinch: { x: 0, v: 0 }, flinchYaw: { x: 0, v: 0 },
    regenAnnounced: false,
    cam: { pitch: 0, roll: 0, yaw: 0 },
  };

  // player hitboxes (enemy spells ray-test these)
  const hbBody = phys.addHitbox({ actor: p, part: 'body', position: V(), radius: 0.3, height: 1.5, surface: 'flesh' });
  const hbHead = phys.addHitbox({ actor: p, part: 'head', position: V(), radius: 0.13, surface: 'flesh' });

  // ------------------------------------------------------------------ helpers
  const flatForward = (out) => out.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
  const flatRight = (out) => out.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
  const emit = (type, payload) => ctx.events.emit(type, payload);
  const adsAmount = () => {
    if (!p.adsSlow) return 0;
    const w = ctx.weapons;
    const a = w && typeof w.ads === 'number' ? w.ads : 0;
    return clamp(Math.max(a, (1 - p.fovScale) * 3), 0, 1);
  };

  function setSprinting(on) {
    if (p.sprinting === on) return;
    p.sprinting = on;
    if (!on) p.sinceSprint = 0;
    emit(EV.PLAYER_SPRINT, { start: on });
  }

  function syncEye() {
    flatRight(_r);
    const lean = p.lean;
    const h = S.eye.x + S.land.x + S.stepOffset + mantleDip();
    p.eyeHeight = S.eye.x;
    p.eye.set(p.position.x, p.position.y + h - Math.abs(lean) * T.lean.drop, p.position.z).addScaledVector(_r, lean * T.lean.offset);
  }
  function mantleDip() {
    const m = S.mantle;
    if (!m) return 0;
    return -T.mantle.dip * (m.kind === 'vault' ? 0.6 : 1) * Math.sin(Math.PI * Math.min(1, m.t));
  }

  function updateHitboxes() {
    const h = p.height;
    hbBody.position.set(p.position.x, p.position.y + (h - 0.22) * 0.5, p.position.z);
    hbBody.height = Math.max(0.7, h - 0.22);
    flatForward(_f);
    hbHead.position.copy(p.eye).addScaledVector(_f, -0.04); hbHead.position.y += 0.03;
  }

  function resetMotionState() {
    p.velocity.set(0, 0, 0);
    S.mantle = null; S.dash = null; p.dashing = false; p.dash01 = 0; p.mantle01 = 0; p.mantleKind = null;
    S.coyote = 0; S.jumpBuffer = 0; S.airTime = 0; S.slideCooldown = 0;
    S.land.x = S.land.v = 0; S.landPitch.x = S.landPitch.v = 0; S.stepOffset = 0;
    S.leanS.x = S.leanS.v = 0; p.lean = 0; S.strafeRoll = 0; S.slideRoll = 0; S.fovKick = 0;
    S.flinch.x = S.flinch.v = 0; S.flinchYaw.x = S.flinchYaw.v = 0;
    S.crouchToggle = false; S.sprintLatch = false;
    if (p.sprinting) { p.sprinting = false; }
    p.sprintBlend = 0; p.state = 'ground'; p.slideTime = 0;
    p.height = T.standHeight; p.crouched = false;
    S.eye.x = T.standEye; S.eye.v = 0;
    S.bobAmt = 0; p.bob.amount = 0; p.bob.x = 0; p.bob.y = 0;
  }

  // --------------------------------------------------------------- public API
  Object.assign(p, {
    teleport(pos, yaw = p.yaw, pitch = p.pitch) {
      p.position.copy(pos); p.prevPosition.copy(pos);
      p.yaw = yaw; p.pitch = clamp(pitch, -1.55, 1.55);
      resetMotionState();
      // settle onto ground if standing on something
      const g = phys.moveCapsule(p.position, T.radius, p.height, _t.set(0, 0, 0), { stepHeight: 0, snap: 0.05 });
      p.grounded = g.grounded; p.state = g.grounded ? 'ground' : 'air';
      if (g.grounded) { p.position.copy(g.position); p.groundSurface = g.groundSurface || p.groundSurface; S.lastGroundY = p.position.y; }
      p.prevPosition.copy(p.position);
      syncEye(); updateHitboxes();
    },
    respawn(pos, yaw = 0, pitch = 0) {
      p.alive = true; p.health = p.maxHealth; p.timeSinceDamage = 99; p.regenerating = false;
      S.deathT = 0; p.invulnerable = false; p.shake = 0;
      p.teleport(pos, yaw, pitch);
      emit(EV.PLAYER_RESPAWN, { position: p.position.clone() });
    },
    setLook(yaw, pitch) { p.yaw = yaw; p.pitch = clamp(pitch, -1.55, 1.55); },
    /** Permanent aim change (recoil climb). */
    addLook(dyaw, dpitch) { p.setLook(p.yaw + dyaw, p.pitch + dpitch); },
    addShake(trauma) { p.shake = clamp(p.shake + trauma, 0, 1); },
    impulse(vec) {
      p.velocity.add(vec);
      if (vec.y > 0.5 && p.state !== 'mantle') {
        if (p.state === 'slide') endSlide(false);
        p.state = 'air'; p.grounded = false; S.coyote = 0;
        S.airSpeedCap = Math.max(S.airSpeedCap, Math.hypot(p.velocity.x, p.velocity.z));
      }
    },
    /** Blink dash. dir: world direction (flattened), distance m, duration s. */
    dash(dir, distance = 8, duration = 0.15) {
      if (!p.alive || S.mantle) return false;
      const d = V().copy(dir);
      d.y = clamp(d.y, -0.2, 0.25);
      if (d.lengthSq() < 1e-8) flatForward(d);
      d.normalize();
      if (p.state === 'slide') endSlide(false);
      const dur = Math.max(1 / 120, duration);
      S.dash = { t: 0, dur, dir: d, speed: distance / dur, start: p.position.clone() };
      p.dashing = true; p.dash01 = 0;
      p.invulnerable = true; S.invulnUntil = ctx.time.t + dur + T.dash.invulnTail;
      setSprinting(false);
      return true;
    },
    damage(amount, info = {}) {
      if (!p.alive || amount <= 0) return { applied: 0, killed: false };
      if (ctx.flags.godMode || p.invulnerable) return { applied: 0, killed: false };
      const applied = Math.min(p.health, amount);
      p.health -= applied;
      p.timeSinceDamage = 0; p.regenerating = false; S.regenAnnounced = false;
      // flinch + trauma
      p.addShake(Math.min(0.32, 0.06 + amount * 0.006));
      S.flinch.v += (0.6 + rng.float(0, 0.6)) * Math.min(1, amount / 30);
      S.flinchYaw.v += rng.sign() * rng.float(0.3, 0.7) * Math.min(1, amount / 30);
      let src = null;
      if (info.attacker && info.attacker.position) src = info.attacker.position.clone();
      else if (info.sourcePosition) src = info.sourcePosition.clone();
      else if (info.position && info.direction) src = info.position.clone().addScaledVector(info.direction, -6);
      else if (info.position) src = info.position.clone();
      const dir = info.direction ? info.direction.clone() : (src ? p.eye.clone().sub(src).normalize() : null);
      const killed = p.health <= 0;
      emit(EV.PLAYER_DAMAGED, { amount: applied, health: p.health, sourcePosition: src, type: info.kind || 'spell', direction: dir, part: info.part || 'body', attacker: info.attacker || null });
      if (killed) die(info);
      return { applied, killed };
    },
    heal(n) {
      if (!p.alive || n <= 0) return;
      p.health = Math.min(p.maxHealth, p.health + n);
      emit(EV.PLAYER_HEAL, { health: p.health });
    },
    forward(out = V()) {
      return out.set(-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch));
    },
    /** Aim ray from the eye along the view direction (includes weapon view punch). */
    getAimRay() {
      const yaw = p.yaw + p.viewPunch.yaw, pitch = p.pitch + p.viewPunch.pitch;
      return {
        origin: p.eye.clone(),
        direction: new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)),
      };
    },
    /** Centre-mass point enemies aim at. */
    getAimPoint(out = V()) { return out.set(p.position.x, p.position.y + p.height * 0.68, p.position.z); },
    canFire() {
      if (!p.alive || p.sprinting || S.mantle || S.dash) return false;
      if (p.state === 'slide' && p.slideTime < T.slide.fireLock) return false;
      return true;
    },
  });

  function die(info) {
    p.alive = false; p.deaths++;
    S.deathT = 0;
    setSprinting(false);
    if (p.state === 'slide') endSlide(false);
    S.mantle = null; S.dash = null; p.dashing = false;
    emit(EV.PLAYER_DEATH, { killer: info.attacker || null });
  }

  // ------------------------------------------------------------------- slide
  function startSlide() {
    const vh = Math.hypot(p.velocity.x, p.velocity.z);
    if (vh > 0.5) S.slideDir.set(p.velocity.x / vh, 0, p.velocity.z / vh); else flatForward(S.slideDir);
    S.slideSpeed = Math.min(T.slide.maxEntry, Math.max(vh, T.sprintSpeed) + T.slide.boost);
    p.state = 'slide'; p.slideTime = 0;
    S.slideCooldown = T.slide.cooldown;
    S.sprintLatch = false; setSprinting(false);
    p.height = T.crouchHeight;
    // roll away from the slide direction relative to view (right-leg-forward feel)
    flatRight(_r);
    const side = _r.dot(S.slideDir);
    S.slideRollTarget = -T.slide.roll * (Math.abs(side) > 0.3 ? Math.sign(side) : 1);
    p.addShake(0.06);
    emit(EV.PLAYER_SLIDE, { position: p.position.clone(), start: true });
  }
  function endSlide(toCrouch) {
    if (p.state !== 'slide') return;
    p.state = p.grounded ? 'ground' : 'air';
    S.crouchToggle = !!toCrouch;
    p.slideTime = 0;
    emit(EV.PLAYER_SLIDE, { position: p.position.clone(), start: false });
  }

  // ----------------------------------------------------------------- mantle
  function startMantle(info) {
    const dur = mantleDuration(info);
    S.mantle = { kind: info.kind, t: 0, dur, start: p.position.clone(), end: info.end.clone(), ledgeY: info.ledgeY, apex: info.apex ?? info.ledgeY, height: info.height, crouch: info.crouch, entrySpeed: Math.hypot(p.velocity.x, p.velocity.z), wasSprint: p.sprinting };
    S.mantleSign = -S.mantleSign;
    if (p.state === 'slide') endSlide(false);
    p.state = 'mantle'; p.mantleKind = info.kind; p.mantle01 = 0;
    if (info.kind !== 'vault') { S.sprintLatch = false; setSprinting(false); }
    else setSprinting(false);
    p.velocity.set(0, 0, 0);
    S.jumpBuffer = 0;
    emit(EV.PLAYER_MANTLE, { position: p.position.clone(), height: info.height, kind: info.kind, ledge: info.end.clone() });
  }
  function updateMantle(dt) {
    const m = S.mantle;
    m.t += dt / m.dur;
    const u = Math.min(1, m.t);
    mantlePath(m, u, _t);
    p.velocity.subVectors(_t, p.position).multiplyScalar(1 / dt);
    p.position.copy(_t);
    p.mantle01 = u;
    if (u >= 1) {
      S.mantle = null; p.mantle01 = 0; p.mantleKind = null;
      p.state = 'ground'; p.grounded = true;
      flatForward(_f);
      const exit = m.kind === 'vault' ? Math.max(m.entrySpeed * 0.92, T.walkSpeed) : T.mantle.exitSpeed;
      p.velocity.set(_f.x * exit, 0, _f.z * exit);
      if (m.crouch) { S.crouchToggle = true; p.height = T.crouchHeight; }
      if (m.kind === 'vault' && m.wasSprint && S.sprintLatch) setSprinting(true);
      S.lastGroundY = p.position.y;
      S.land.v -= 0.5;
      emit(EV.PLAYER_LAND, { position: p.position.clone(), surface: p.groundSurface, impactSpeed: m.kind === 'vault' ? 3 : 1.5 });
    }
  }

  // ------------------------------------------------------------------- dash
  function updateDash(dt) {
    const d = S.dash;
    const step = Math.min(dt, d.dur - d.t);
    d.t += dt;
    _t.copy(d.dir).multiplyScalar(d.speed * step);
    const res = phys.moveCapsule(p.position, T.radius, p.height, _t, { stepHeight: T.stepHeight, snap: 0 });
    p.position.copy(res.position);
    p.velocity.copy(d.dir).multiplyScalar(d.speed);
    p.dash01 = Math.min(1, d.t / d.dur);
    const blocked = res.hitWall && res.wallNormals.some((n) => n.x * d.dir.x + n.z * d.dir.z < -0.5);
    if (d.t >= d.dur - 1e-9 || blocked) {
      S.dash = null; p.dashing = false; p.dash01 = 0;
      const sp = Math.min(T.dash.exitSpeedMax, d.speed);
      p.velocity.set(d.dir.x * sp, Math.max(0, d.dir.y) * sp * 0.3, d.dir.z * sp);
      if (blocked) { for (const n of res.wallNormals) { const vn = p.velocity.x * n.x + p.velocity.z * n.z; if (vn < 0) { p.velocity.x -= n.x * vn; p.velocity.z -= n.z * vn; } } }
      p.grounded = res.grounded;
      p.state = res.grounded ? 'ground' : 'air';
      if (!res.grounded) S.airSpeedCap = Math.max(T.walkSpeed, Math.hypot(p.velocity.x, p.velocity.z));
    }
  }

  // --------------------------------------------------------------- per tick
  function update(dt) {
    const inp = ctx.input;
    p.prevPosition.copy(p.position);
    S.jumpedThisTick = false;
    p.sinceSprint += dt;
    p.timeSinceDamage += dt;
    p.shake = Math.max(0, p.shake - C.shakeDecay * dt);
    if (p.invulnerable && !S.dash && ctx.time.t >= S.invulnUntil - 1e-6) p.invulnerable = false;

    if (!p.alive) { updateDead(dt); finishTick(dt); return; }

    // regeneration (CoD-style: delay, then fast refill)
    if (p.health < p.maxHealth && p.timeSinceDamage >= T.health.regenDelay) {
      if (!p.regenerating) { p.regenerating = true; emit(EV.PLAYER_HEAL, { health: p.health, regen: 'start' }); }
      p.health = Math.min(p.maxHealth, p.health + T.health.regenRate * dt);
      if (p.health >= p.maxHealth) { p.regenerating = false; emit(EV.PLAYER_HEAL, { health: p.health, regen: 'end' }); }
    }

    S.jumpBuffer = inp.pressed('jump') ? T.jumpBuffer : Math.max(0, S.jumpBuffer - dt);
    S.slideCooldown = Math.max(0, S.slideCooldown - dt);

    if (S.mantle) { updateMantle(dt); finishTick(dt); return; }
    if (S.dash) { updateDash(dt); finishTick(dt); return; }

    // ---- wish direction
    const fx = (inp.held('right') ? 1 : 0) - (inp.held('left') ? 1 : 0);
    const fz = (inp.held('forward') ? 1 : 0) - (inp.held('back') ? 1 : 0);
    const wlen = Math.hypot(fx, fz);
    flatForward(_f); flatRight(_r);
    _w.set(0, 0, 0);
    if (wlen > 0) _w.addScaledVector(_f, fz / wlen).addScaledVector(_r, fx / wlen);
    const forwardish = wlen > 0 && fz / wlen >= T.sprintCone;
    const ads = adsAmount();

    // ---- crouch / slide input
    const crouchPress = inp.pressed('crouch') || inp.pressed('crouchHold');
    if (p.state === 'slide') {
      if (inp.pressed('crouch') && p.slideTime > T.slide.cancelAfter) {
        // slide cancel: pop up, keep momentum
        endSlide(false);
        if (!phys.testCapsule(p.position, T.radius, T.standHeight)) p.height = T.standHeight; else S.crouchToggle = true;
        if (forwardish && (inp.held('sprint') || S.sprintLatchBeforeSlide)) S.sprintLatch = true;
      }
    } else if (crouchPress && p.grounded && p.state === 'ground' && S.slideCooldown <= 0 &&
               (p.sprinting || (Math.hypot(p.velocity.x, p.velocity.z) >= T.slide.minEntry && forwardish))) {
      S.sprintLatchBeforeSlide = S.sprintLatch;
      startSlide();
    } else if (inp.pressed('crouch')) {
      S.crouchToggle = !(S.crouchToggle || (p.crouched && !inp.held('crouchHold')));
      if (S.crouchToggle) { S.sprintLatch = false; }
    }
    if (inp.pressed('crouchHold') && p.state !== 'slide') S.sprintLatch = false;
    const wantCrouch = S.crouchToggle || inp.held('crouchHold');

    // ---- sprint (latched like CoD "toggle sprint"; holding also works)
    if ((inp.pressed('sprint') || inp.held('sprint') || p.autoSprint) && forwardish && p.state !== 'slide') {
      if (!S.sprintLatch && (S.crouchToggle || p.crouched)) {
        // sprint from crouch stands up (if there is room)
        if (!phys.testCapsule(p.position, T.radius, T.standHeight)) { S.crouchToggle = false; p.height = T.standHeight; }
      }
      if (!(inp.held('crouchHold'))) S.sprintLatch = true;
    }
    const fireHeld = !p.freeAttack && (inp.held('fire') || inp.pressed('fire'));
    if (!forwardish || fireHeld || !p.freeAttack && inp.held('ads') || ads > 0.3 || wantCrouch && p.state !== 'slide') S.sprintLatch = false;
    const canSprint = S.sprintLatch && forwardish && p.state !== 'slide' && p.height >= T.standHeight - 1e-3 && (p.state === 'ground' || p.sprinting);
    setSprinting(canSprint);

    // ---- jump / mantle / vault
    const wasGrounded = p.grounded;
    if (S.jumpBuffer > 0) {
      let done = false;
      if (p.state === 'slide') {
        if (p.slideTime > 0.05) {
          endSlide(false);
          if (!phys.testCapsule(p.position, T.radius, T.standHeight)) { p.height = T.standHeight; doJump(); }
          else S.crouchToggle = true;
          done = true;
        }
      } else {
        const info = detectLedge(phys, p.position, _f, { airborne: !p.grounded, lastGroundY: S.lastGroundY });
        if (info && (p.grounded || S.coyote > 0 || p.state === 'air')) { startMantle(info); finishTick(dt); return; }
        if (p.grounded || S.coyote > 0) {
          if (p.crouched && p.state !== 'slide') {
            // CoD: jump from crouch stands up first
            if (!phys.testCapsule(p.position, T.radius, T.standHeight)) { S.crouchToggle = false; p.height = T.standHeight; }
            done = true;
          } else { doJump(); done = true; }
        }
      }
      if (done) S.jumpBuffer = 0;
    }
    // air mantle: holding forward into a ledge while airborne
    if (p.state === 'air' && inp.held('forward') && p.velocity.y < 3.2 && S.airTime > 0.06) {
      const info = detectLedge(phys, p.position, _f, { airborne: true, lastGroundY: S.lastGroundY });
      if (info && info.kind === 'mantle' && info.ledgeY - p.position.y > 0.12) { startMantle(info); finishTick(dt); return; }
    }

    // ---- capsule height (crouch with ceiling check)
    if (p.state === 'slide' || wantCrouch) p.height = T.crouchHeight;
    else if (p.height < T.standHeight && !phys.testCapsule(p.position, T.radius, T.standHeight)) p.height = T.standHeight;
    p.crouched = p.height < T.standHeight - 1e-3;

    // ---- velocity
    if (p.state === 'slide') slideVelocity(dt);
    else if (p.grounded && !S.jumpedThisTick) groundVelocity(dt, wlen, fz, ads);
    else airVelocity(dt);

    // ---- move
    _t.copy(p.velocity).multiplyScalar(dt);
    const groundedMove = p.grounded && !S.jumpedThisTick && p.velocity.y <= 0;
    const res = phys.moveCapsule(p.position, T.radius, p.height, _t, {
      stepHeight: groundedMove ? T.stepHeight : 0,
      snap: groundedMove ? T.snap : 0,
    });
    if (groundedMove && res.grounded) {
      const unexpected = (res.position.y - p.position.y) - _t.y;
      if (Math.abs(unexpected) > 1e-4) S.stepOffset = clamp(S.stepOffset - unexpected, -0.5, 0.5);
    }
    p.position.copy(res.position);
    if (res.hitWall) {
      for (const n of res.wallNormals) {
        const vn = p.velocity.x * n.x + p.velocity.z * n.z;
        if (vn < 0) { p.velocity.x -= n.x * vn; p.velocity.z -= n.z * vn; }
      }
      if (p.state === 'slide') { const vh = Math.hypot(p.velocity.x, p.velocity.z); S.slideSpeed = Math.min(S.slideSpeed, vh); if (vh > 0.1) S.slideDir.set(p.velocity.x / vh, 0, p.velocity.z / vh); }
    }
    if (res.hitCeiling && p.velocity.y > 0) p.velocity.y = 0;

    // ---- ground transitions
    if (res.grounded && !S.jumpedThisTick) {
      if (!wasGrounded) land(-p.velocity.y);
      p.velocity.y = 0;
      p.groundNormal.copy(res.groundNormal);
      p.groundSurface = res.groundSurface || p.groundSurface;
      S.coyote = T.coyote; S.lastGroundY = p.position.y; S.airTime = 0;
      if (p.state === 'air') p.state = 'ground';
    } else {
      if (wasGrounded && !S.jumpedThisTick) {
        // walked / slid off an edge
        if (p.state === 'slide') endSlide(false);
        S.airSpeedCap = Math.max(T.walkSpeed * 0.6, Math.hypot(p.velocity.x, p.velocity.z));
      }
      if (p.state !== 'slide') p.state = 'air';
      S.coyote = Math.max(0, S.coyote - dt);
      S.airTime += dt;
    }
    p.grounded = res.grounded && !S.jumpedThisTick;
    finishTick(dt);
  }

  function doJump() {
    const v0 = Math.sqrt(2 * T.gravity * T.jumpApex);
    p.velocity.y = v0;
    S.jumpedThisTick = true;
    p.state = 'air'; p.grounded = false; S.coyote = 0; S.airTime = 0;
    S.airSpeedCap = Math.max(T.walkSpeed * 0.6, Math.hypot(p.velocity.x, p.velocity.z));
    emit(EV.PLAYER_JUMP, { position: p.position.clone() });
  }

  function land(impact) {
    const imp = Math.max(0, impact);
    if (S.airTime > 0.06 || imp > 1.5) {
      emit(EV.PLAYER_LAND, { position: p.position.clone(), surface: p.groundSurface, impactSpeed: imp });
      S.land.v -= Math.min(C.landMax, imp * C.landGain);
      S.landPitch.v -= imp * C.landPitchGain;
      if (imp > 11) p.addShake(Math.min(0.45, (imp - 11) * 0.06));
      if (imp > T.hardLanding) { p.velocity.x *= 0.72; p.velocity.z *= 0.72; }
    }
  }

  function groundVelocity(dt, wlen, fz, ads) {
    let target = p.crouched ? T.crouchSpeed : p.sprinting ? T.sprintSpeed : T.walkSpeed;
    if (wlen > 0) {
      const fwd = fz / wlen;
      target *= fwd < -0.1 ? T.backMul : T.strafeMul + (1 - T.strafeMul) * Math.max(0, fwd);
    }
    target *= (1 + (T.adsMul - 1) * ads) * p.speedScale;
    const tx = _w.x * target, tz = _w.z * target;
    const vx = p.velocity.x, vz = p.velocity.z;
    const dx = tx - vx, dz = tz - vz;
    const dl = Math.hypot(dx, dz);
    if (dl < 1e-9) return;
    const cur = Math.hypot(vx, vz), tl = Math.hypot(tx, tz);
    let rate;
    if (tl + 1e-3 < cur && (tx * vx + tz * vz) >= 0) rate = T.groundDecel;             // slowing down
    else if (wlen === 0) rate = T.groundDecel;
    else if (p.sprinting && cur > T.walkSpeed * 0.95) rate = T.sprintAccel;            // sprint ramp
    else rate = T.groundAccel;
    const k = Math.min(1, (rate * dt) / dl);
    p.velocity.x += dx * k; p.velocity.z += dz * k;
    p.velocity.y = 0;
  }

  function airVelocity(dt) {
    p.velocity.x += _w.x * T.airAccel * dt;
    p.velocity.z += _w.z * T.airAccel * dt;
    const vh = Math.hypot(p.velocity.x, p.velocity.z);
    const cap = Math.max(S.airSpeedCap, 1.5);
    if (vh > cap) { p.velocity.x *= cap / vh; p.velocity.z *= cap / vh; }
    p.velocity.y = Math.max(-T.terminal, p.velocity.y - T.gravity * dt);
  }

  function slideVelocity(dt) {
    const SL = T.slide;
    p.slideTime += dt;
    const u = p.slideTime / SL.duration;
    let sp = S.slideSpeed - (SL.decel0 + SL.decel1 * u) * dt;
    // slopes: gravity along the ground plane
    const n = p.groundNormal;
    if (p.grounded && n.y < 0.999) sp += (n.x * S.slideDir.x + n.z * S.slideDir.z) * n.y * T.gravity * SL.slope * dt;
    // light steering toward wish direction
    if (_w.lengthSq() > 0.1) {
      const cross = S.slideDir.x * _w.z - S.slideDir.z * _w.x;
      const dot = S.slideDir.x * _w.x + S.slideDir.z * _w.z;
      if (dot > -0.2) {
        const ang = clamp(Math.atan2(cross, dot), -SL.steer * dt, SL.steer * dt);
        const c = Math.cos(ang), s = Math.sin(ang);
        const x = S.slideDir.x * c - S.slideDir.z * s, z = S.slideDir.x * s + S.slideDir.z * c;
        S.slideDir.set(x, 0, z);
      }
    }
    S.slideSpeed = Math.max(0, sp);
    p.velocity.x = S.slideDir.x * S.slideSpeed;
    p.velocity.z = S.slideDir.z * S.slideSpeed;
    p.velocity.y = p.grounded ? 0 : p.velocity.y - T.gravity * dt;
    if (p.slideTime >= SL.duration || S.slideSpeed <= SL.endSpeed) {
      const inp = ctx.input;
      const fwd = inp.held('forward') && !inp.held('back');
      const resume = fwd && (inp.held('sprint') || S.sprintLatchBeforeSlide) && !inp.held('crouchHold');
      if (resume && !phys.testCapsule(p.position, T.radius, T.standHeight)) {
        endSlide(false); p.height = T.standHeight; S.sprintLatch = true;
      } else endSlide(true);
    }
  }

  function updateDead(dt) {
    S.deathT += dt;
    p.velocity.x *= Math.exp(-4 * dt); p.velocity.z *= Math.exp(-4 * dt);
    p.velocity.y = p.grounded ? 0 : Math.max(-T.terminal, p.velocity.y - T.gravity * dt);
    _t.copy(p.velocity).multiplyScalar(dt);
    const res = phys.moveCapsule(p.position, T.radius, T.crouchHeight, _t, { stepHeight: 0, snap: p.grounded ? 0.3 : 0 });
    p.position.copy(res.position);
    p.grounded = res.grounded;
  }

  // ------------------------------------------------- per tick camera springs
  function finishTick(dt) {
    const inp = ctx.input;
    p.moveSpeed = Math.hypot(p.position.x - p.prevPosition.x, p.position.z - p.prevPosition.z) / dt;
    if (S.mantle || S.dash) p.moveSpeed = Math.hypot(p.velocity.x, p.velocity.z);

    // eye height spring
    let eyeT = p.state === 'slide' ? T.slideEye : p.height < T.standHeight - 1e-3 ? T.crouchEye : T.standEye;
    if (!p.alive) eyeT = 0.42 + 0.2 * Math.exp(-S.deathT * 3);
    spring(S.eye, eyeT, C.eyeK, C.eyeZeta, dt);
    spring(S.land, 0, C.landK, C.landZeta, dt);
    spring(S.landPitch, 0, C.landPitchK, C.landPitchZeta, dt);
    spring(S.flinch, 0, 160, 0.5, dt);
    spring(S.flinchYaw, 0, 160, 0.5, dt);
    S.stepOffset *= Math.exp(-C.stepSmooth * dt);

    // lean (with wall check)
    let leanT = 0;
    if (p.alive && !p.sprinting && p.state !== 'slide' && !S.mantle && !S.dash && p.state !== 'air') {
      leanT = (inp.held('leanRight') ? 1 : 0) - (inp.held('leanLeft') ? 1 : 0);
    }
    let allowed = 1;
    const side = leanT !== 0 ? Math.sign(leanT) : Math.sign(S.leanS.x);
    if (side !== 0) {
      flatRight(_r).multiplyScalar(side);
      _probe.set(p.position.x, p.position.y + S.eye.x, p.position.z);
      const hit = phys.sphereCast(_probe, _r, T.lean.probe, T.lean.offset + 0.05, { hitboxes: false });
      allowed = hit ? clamp((hit.distance - 0.03) / T.lean.offset, 0, 1) : 1;
    }
    spring(S.leanS, leanT * allowed, T.lean.k, T.lean.zeta, dt);
    if (Math.abs(S.leanS.x) > allowed) { S.leanS.x = Math.sign(S.leanS.x) * allowed; S.leanS.v = 0; }
    p.lean = S.leanS.x;
    p.leanAllowed = allowed;

    // sprint blend, strafe roll, slide roll, fov kick
    p.sprintBlend += ((p.sprinting ? 1 : 0) - p.sprintBlend) * (1 - Math.exp(-9 * dt));
    flatRight(_r);
    const lat = p.velocity.x * _r.x + p.velocity.z * _r.z;
    const rollT = p.grounded || p.state === 'slide' ? -(lat / T.sprintSpeed) * C.strafeRoll : 0;
    S.strafeRoll += (rollT - S.strafeRoll) * (1 - Math.exp(-C.rollRate * dt));
    const slideRollT = p.state === 'slide' ? (S.slideRollTarget || 0) * (1 - 0.35 * Math.min(1, p.slideTime / T.slide.duration)) : 0;
    S.slideRoll += (slideRollT - S.slideRoll) * (1 - Math.exp(-10 * dt));
    let kick = p.sprintBlend * C.sprintFov;
    if (p.state === 'slide') kick += C.slideFov * (1 - 0.5 * Math.min(1, p.slideTime / T.slide.duration));
    if (S.mantle) kick += C.mantleFov * Math.sin(Math.PI * Math.min(1, S.mantle.t));
    if (S.dash) kick += C.dashFov;
    S.fovKick += (kick - S.fovKick) * (1 - Math.exp(-(kick > S.fovKick ? 8 : 5) * dt));

    // step phase -> head bob + footsteps
    const onFoot = p.alive && p.grounded && p.state === 'ground' && !S.mantle && !S.dash;
    const sp = onFoot ? p.moveSpeed : 0;
    const bobT = onFoot ? clamp(sp / T.walkSpeed, 0, 1.4) : 0;
    S.bobAmt += (bobT - S.bobAmt) * (1 - Math.exp(-8 * dt));
    if (onFoot && sp > 0.4) {
      const stepLen = p.crouched ? C.crouchStep : C.walkStep + (C.sprintStep - C.walkStep) * clamp((sp - T.walkSpeed) / (T.sprintSpeed - T.walkSpeed), 0, 1);
      const before = Math.floor(p.bob.phase);
      p.bob.phase += (sp * dt) / stepLen;
      if (Math.floor(p.bob.phase) !== before) footstep(sp);
    }
    const ads = adsAmount();
    const sprintAmt = clamp((sp - T.walkSpeed) / (T.sprintSpeed - T.walkSpeed), 0, 1);
    const ampY = (p.crouched ? C.bobCrouch : C.bobWalk + (C.bobSprint - C.bobWalk) * sprintAmt) * (1 - 0.75 * ads);
    const ampX = (C.swayWalk + (C.swaySprint - C.swayWalk) * sprintAmt) * (p.crouched ? 0.6 : 1) * (1 - 0.75 * ads);
    const ph = p.bob.phase;
    const fr = ph - Math.floor(ph);
    p.bob.amount = S.bobAmt;
    p.bob.y = -ampY * S.bobAmt * (0.5 + 0.5 * Math.cos(2 * Math.PI * fr));
    p.bob.x = ampX * S.bobAmt * Math.sin(Math.PI * ph);
    p.bob.sprint = sprintAmt;

    syncEye();
    updateHitboxes();
    p.capsule.radius = T.radius; p.capsule.height = p.height;
  }

  function footstep(speed) {
    flatRight(_r);
    const foot = (Math.floor(p.bob.phase) & 1) ? 'right' : 'left';
    _u.copy(p.position).addScaledVector(_r, foot === 'right' ? 0.12 : -0.12);
    let surface = p.groundSurface;
    if (!surface) {
      const g = phys.groundAt(_probe.set(p.position.x, p.position.y + 0.3, p.position.z), 1);
      surface = g ? g.surface : 'stone';
    }
    emit(EV.PLAYER_FOOTSTEP, { position: _u.clone(), surface, speed, crouched: p.crouched, sprinting: p.sprinting, foot });
  }

  // --------------------------------------------------------------- per frame
  const _cam = V();
  function preRender() {
    const look = ctx.input.consumeLook();
    if (p.alive) p.setLook(p.yaw + look.yaw, p.pitch + look.pitch);
    const alpha = ctx.time.alpha ?? 1;
    // interpolated feet + tick-space eye offset
    _cam.lerpVectors(p.prevPosition, p.position, alpha).add(_u.subVectors(p.eye, p.position));
    flatRight(_r);
    _cam.addScaledVector(_r, p.bob.x);
    _cam.y += p.bob.y;
    // trauma shake (gradient noise on the engine clock)
    const tr = p.shake * p.shake;
    const tt = (p.shakeT === null ? ctx.time.t : p.shakeT) * C.shakeFreq;
    let sYaw = 0, sPitch = 0, sRoll = 0;
    if (tr > 0) {
      sYaw = C.shakeYaw * tr * noise1(tt, 11);
      sPitch = C.shakePitch * tr * noise1(tt, 23);
      sRoll = C.shakeRoll * tr * noise1(tt, 37);
      _cam.x += C.shakePos * tr * noise1(tt, 41); _cam.y += C.shakePos * tr * noise1(tt, 53);
    }
    camera.position.copy(_cam);
    // rotation composition (YXZ: yaw, pitch, roll)
    const ph = p.bob.phase;
    const bobRoll = -C.bobRoll * S.bobAmt * Math.sin(Math.PI * ph) * (1 - 0.75 * adsAmount());
    const bobPitch = C.bobPitch * S.bobAmt * (0.5 + 0.5 * Math.cos(2 * Math.PI * (ph - Math.floor(ph)))) * (1 - 0.75 * adsAmount());
    let mPitch = 0, mRoll = 0;
    if (S.mantle) {
      const s = Math.sin(Math.PI * Math.min(1, S.mantle.t));
      const k = S.mantle.kind === 'vault' ? 0.55 : 1;
      mPitch = -T.mantle.pitch * s * k; mRoll = T.mantle.roll * s * S.mantleSign;
    }
    let dRoll = 0, dPitch = 0;
    if (!p.alive) { const d = 1 - Math.exp(-S.deathT * 2.5); dRoll = 0.42 * d; dPitch = -0.25 * d; }
    camera.rotation.set(0, 0, 0, 'YXZ');
    camera.rotation.y = p.yaw + p.viewPunch.yaw + sYaw + S.flinchYaw.x * 0.02;
    camera.rotation.x = clamp(p.pitch + p.viewPunch.pitch + S.landPitch.x + mPitch + sPitch + bobPitch + S.flinch.x * 0.025 + dPitch, -1.56, 1.56);
    camera.rotation.z = -p.lean * T.lean.roll + S.strafeRoll + S.slideRoll + mRoll + bobRoll + p.viewPunch.roll + sRoll + dRoll;
    const fov = p.baseFov * p.fovScale + S.fovKick * clamp(p.fovScale, 0, 1);
    if (Math.abs(camera.fov - fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(true);
    if (ctx.render.fx) ctx.render.fx.shake = tr;
    S.cam.pitch = camera.rotation.x; S.cam.roll = camera.rotation.z; S.cam.yaw = camera.rotation.y;
    if (p.frameHooks) for (let i = 0; i < p.frameHooks.length; i++) p.frameHooks[i]();
  }

  // knockback + shake from explosions
  ctx.events.on(EV.EXPLOSION, (e) => {
    if (!p.alive || !e || !e.position) return;
    const R = e.radius || 4;
    p.getAimPoint(_t);
    const d = _t.distanceTo(e.position);
    if (d < R * 1.8) p.addShake(0.6 * (1 - d / (R * 1.8)));
    if (e.team !== 'player' && d < R) {
      const k = 1 - d / R;
      _u.subVectors(_t, e.position).setY(0);
      if (_u.lengthSq() < 1e-6) flatForward(_u).negate();
      _u.normalize().multiplyScalar(6.5 * k);
      _u.y = 2.6 * k;
      p.impulse(_u);
    }
  });

  Object.assign(p, {
    update, preRender,
    /** Debug/telemetry snapshot (shots, playtests). */
    debug() {
      return {
        state: p.state, speed: p.moveSpeed, eye: p.eye.y - p.position.y, fov: camera.fov,
        roll: S.cam.roll, pitch: S.cam.pitch, lean: p.lean, height: p.height, grounded: p.grounded,
        sprinting: p.sprinting, crouched: p.crouched, slideTime: p.slideTime, mantle01: p.mantle01,
        health: p.health, stepOffset: S.stepOffset, land: S.land.x, fovKick: S.fovKick,
      };
    },
    tuning: T,
  });

  const s = ctx.world.playerStart;
  p.teleport(s.position, s.yaw, s.pitch);
  return p;
}
