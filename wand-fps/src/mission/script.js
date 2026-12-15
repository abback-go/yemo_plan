// OWNER: mission. Beat scripts for "별의 색인" (CoD-campaign pacing:
// quiet approach → firefight → breather → set piece → hold → timed run).
//
//   infiltrate: gate (cp) → cloister (cp) → doors
//   defend:     approach (cp) → ritual (80 s hold, 5 waves, sentinel mini-climax)
//   escape:     run (cp) — 150 s timer, ambushes ahead, wraith pursuers behind
//
// Every beat may define: checkpoint ({spawn, yaw}), enter(opts), update(dt).
// `H` is the helper surface from index.js (timers, spawns, dialogue, FX …).
import * as THREE from 'three';
import { OBJ, PROMPT, NOTE, FAIL } from './lines.js';
import { buildPedestal } from './pedestal.js';

const PI = Math.PI;
const RITUAL_SECONDS = 80;
const ESCAPE_SECONDS = 150;
const DOOR_HOLD = 2.5;
const ORRERY_HOLD = 1.2;

export function buildScript(H) {
  const { ctx, V } = H;
  const C = (r, g, b) => new THREE.Color(r, g, b);

  // ------------------------------------------------------------------ key places (world layout, ARCHITECTURE §3.world)
  const P = {
    pedestal: V(0, 0, -3.6),
    portal: V(0, 0, -11.5),
    garthMist: [V(-4.5, 0, -24.5), V(5.5, 0, -29.5), V(-2.0, 0, -33.5), V(4.0, 0, -22.5), V(0.5, 0, -35.5)],
    doorFront: V(0, 0.3, -41.4),
    doorCenter: V(0, 2.6, -43.2),
    libraryIn: V(0, 0.6, -52),
    orrery: V(0, 1.8, -92.6),
    orreryTop: V(0, 3.4, -92.6),
    daisStand: V(0, 1.8, -90.2),
    westDoor: V(-16.3, 1.6, -59),
    westDoorIn: V(-14.2, 0.6, -59),
    bellTower: V(0, 22, -12),
    fleche: V(0, 33, -72),
  };
  const ext = () => H.triggerCenter('extraction_gate') || V(0, 1, 44);

  // ------------------------------------------------------------------ shared runtime state
  const R = {
    sentinel: null,          // dormant courtyard guardian { e, mode:'sleep'|'waking'|'awake', t }
    pedestal: null,
    courtAlarm: false,
    courtAlarmT: null,
    ritual: { active: false, rt: 0, waves: null, pausedWarnT: -99, fxT: 0, done: false, pulses: 0 },
    escape: { active: false, left: ESCAPE_SECONDS, route: null, routeS: null, routeI: 0, warned: {}, pursuitT: 0, bellT: 0, bells: 0 },
    goal: null,
  };

  // ------------------------------------------------------------------ boot: scene objects (prewarmed with everything else)
  function build() {
    R.pedestal = buildPedestal(ctx, P.pedestal);
  }

  // ------------------------------------------------------------------ checkpoints
  const CHECKPOINTS = {
    'infiltrate:gate': () => sp('player_infiltrate', V(0, 0, 47), 0),
    'infiltrate:cloister': () => ({ position: V(0, 0, -9.2), yaw: 0, pitch: 0 }),
    'defend:approach': () => sp('player_defend', V(0, 0.6, -84), PI),
    'escape:run': () => sp('player_escape', V(-3.5, 0.6, -84), PI / 2),
  };
  function sp(name, fallback, yaw) {
    const s = H.spawnPoint(name);
    return s ? { position: s.position, yaw: s.yaw, pitch: 0 } : { position: fallback, yaw, pitch: 0 };
  }
  function checkpointFor(stage, beat) {
    const list = STAGES_BEATS[stage];
    let b = list.find((x) => x.id === beat);
    if (!b || !b.checkpoint) {
      // nearest checkpoint at or before this beat
      const i = Math.max(0, list.indexOf(b));
      for (let k = i; k >= 0; k--) if (list[k].checkpoint) { b = list[k]; break; }
    }
    const f = CHECKPOINTS[`${stage}:${b.id}`];
    return f ? f() : null;
  }

  /** World state for (re)starting at a stage/beat: doors, pedestal, ritual/escape state. */
  function resetWorld(stage, beat) {
    R.ritual.active = false; R.ritual.done = false;
    R.escape.active = false;
    R.courtAlarm = false; R.courtAlarmT = null;
    R.sentinel = null;
    setPedestalBound(true);
    if (stage === 'infiltrate') H.setDoors({ library_main: 0, library_west: 0, gate_portcullis: 1 }, true);
    else if (stage === 'defend') H.setDoors({ library_main: 1, library_west: 0, gate_portcullis: 1 }, true);
    else if (stage === 'escape') H.setDoors({ library_main: 0, library_west: 1, gate_portcullis: 1 }, true);
    void beat;
  }

  function stageEnter(stage, opts = {}) {
    if (stage === 'infiltrate') H.mood('explore', { snap: !!(opts.restart || opts.skip) });
    else if (stage === 'defend') H.mood('explore', { snap: !!(opts.restart || opts.skip) });   // ritual mood starts with the ritual
    else if (stage === 'escape') {
      H.mood('alarm', { snap: !!(opts.restart || opts.skip) });
      if (!opts.restart && !opts.skip) H.setDoors({ library_main: 0, library_west: 1 });
    }
  }

  // ------------------------------------------------------------------ the dormant guardian (courtyard sentinel)
  function setPedestalBound(bound) {
    const pd = R.pedestal;
    if (!pd) return;
    pd.shackles.visible = bound;
    pd.runes.visible = bound;
  }
  function spawnGuardian() {
    const e = H.spawn('sentinel', V(P.pedestal.x, R.pedestal ? R.pedestal.top : 0.44, P.pedestal.z), { yaw: PI, tag: 'inf_guardian' });
    if (!e) return null;
    R.sentinel = { e, mode: 'sleep', t: H.t };
    dormantTick(true);
    return R.sentinel;
  }
  function glowOf(e, v) {
    if (e.shared && e.shared.aiGlowCh) e.shared.aiGlowCh.value.x = v;
    if (e.inst && e.inst.mats) for (const m of e.inst.mats) if (m.userData && m.userData.ai && m.userData.ai.aiGlow) m.userData.ai.aiGlow.value.x = Math.max(0.04, v);
  }
  /** Runs after ai.update every tick (mission updates after ai). */
  function dormantTick(force = false) {
    const g = R.sentinel;
    if (!g) return;
    const e = g.e, t = H.t;
    if (!e.alive) { if (g.mode !== 'dead') { g.mode = 'dead'; setPedestalBound(false); } return; }
    if (g.mode === 'sleep') {
      e.losT = 1e9;                                   // blind while dormant
      if (e.state === 'investigate') { e.state = 'idle'; e.path = null; e.aware = 0; e.velocity.set(0, 0, 0); }
      if (e.state === 'combat') wakeGuardian();       // alarm / ally call-out / damage / loud spell
      else glowOf(e, 0.06);
    } else if (g.mode === 'waking') {
      const u = Math.min(1, (t - g.t) / 2.6);
      glowOf(e, 0.06 + u * u * 1.6);
      if (u >= 1) { g.mode = 'awake'; glowOf(e, 1); }
    }
    void force;
  }
  function wakeGuardian() {
    const g = R.sentinel;
    if (!g || g.mode !== 'sleep') return;
    const e = g.e;
    g.mode = 'waking'; g.t = H.t;
    e.losT = 0;
    e.reactT = Math.max(e.reactT || 0, H.t + 2.6);   // stays on the plinth while it wakes
    if (ctx.player) e.lastKnown.copy(ctx.player.position);
    const base = V(P.pedestal.x, R.pedestal.top, P.pedestal.z);
    H.sound('amb_creak', base, 1);
    H.vfx('dust', { position: V(base.x, base.y + 0.2, base.z), count: 8, size: 1.5, speed: 0.8 });
    H.after(1.1, () => {
      // the iron shackles snap
      setPedestalBound(false);
      // each of the four chains tears out of its staple at the cap edge (outside the statue's silhouette)
      for (let k = 0; k < 4; k++) {
        const a = PI / 4 + k * PI / 2, dx = Math.sin(a), dz = Math.cos(a);
        const at = V(base.x + dx * 0.95, base.y + 0.05, base.z + dz * 0.95), n = V(dx, 0.7, dz).normalize();
        H.vfx('sparks', { position: at, normal: n, count: 16, speed: 8, cone: 0.9 });
        H.vfx('embers', { position: at, count: 12, color: [6, 2.4, 0.7], spread: 0.4, speed: 2.6 });
        H.vfx('debris', { position: at, normal: n, count: 5, surface: 'metal', hot: 1, speed: 5 });
      }
      H.vfx('dust', { position: V(base.x, base.y + 0.1, base.z), count: 8, size: 1.8, speed: 1.1 });
      H.sound('imp_metal', base, 1);
      H.flash(V(base.x, base.y + 1.6, base.z), C(1, 0.45, 0.15), 18, 9, 0.35);
      H.shake(0.12);
    });
    H.after(2.3, () => {
      H.vfx('shockwave', { position: base.clone(), radius: 3.2, color: [3.2, 1.2, 0.35] });
      H.sound('en_sentinel_roar', V(base.x, base.y + 2, base.z), 1);
      H.shake(0.3);
      H.say('sentinelWake');
      H.notify(NOTE.sentinel);
    });
  }
  function onCourtAlarm() {
    if (R.courtAlarm) return;
    R.courtAlarm = true; R.courtAlarmT = H.t;
    H.sayNow('spotted');
    H.music('combat');
    // the guardian wakes a moment after the alarm
    H.after(1.6, () => {
      const g = R.sentinel;
      if (g && g.mode === 'sleep' && g.e.alive && ctx.ai) ctx.ai.alarm(g.e.position, 0.6);
    });
  }

  // ------------------------------------------------------------------ infiltrate
  const courtyardPatrols = () => [
    ['battlemage', 'courtyard_patrol_1', { patrol: [V(-12.5, 0, 14.5), V(-6.5, 0, 18.5), V(-6.8, 0, 7.0), V(-14.5, 0, 7.5)] }],
    ['battlemage', 'courtyard_patrol_2', { patrol: [V(12.5, 0, 8.5), V(13.5, 0, 16.5), V(6.8, 0, 17.5), V(7.2, 0, 6.2)] }],
    ['battlemage', 'courtyard_loggia', { yaw: PI / 4 }],
  ];

  const infiltrate = [
    {
      id: 'gate', checkpoint: true,
      enter(opts) {
        H.objective(OBJ.courtyard, P.portal);
        H.wave(courtyardPatrols(), 'inf_court');
        spawnGuardian();
        R.goal = { position: H.navSnap(V(0, 0.3, -14.5), 2), radius: 1.2, mode: 'push' };   // through the portal into the cloister
        if (!opts.restart) H.after(1.2, () => H.say('intro'));
        H.on(ctx.EV.ENEMY_ALERT, (p) => { if (p && p.enemy && p.enemy.tag === 'inf_court') onCourtAlarm(); });
        H.onTrigger('cloister_enter', () => {
          if (!R.courtAlarm) H.say('stealthPass');
          H.nextBeat();
        });
      },
      update() {
        // courtyard fight over -> breather line, back to exploration music
        if (R.courtAlarm && R.courtAlarmT != null && H.t - R.courtAlarmT > 4 && H.alive('inf_court') === 0) {
          R.courtAlarmT = null;
          H.say('courtyardClear');
          H.music('explore');
        }
      },
    },
    {
      id: 'cloister', checkpoint: true,
      enter(opts) {
        H.objective(OBJ.cloister, P.doorFront);
        R.goal = { position: P.doorFront.clone(), radius: 1.6, mode: 'push' };
        if (opts.restart) { R.courtAlarm = true; }
        // door guards on the north walk, looking over the garth
        H.wave([
          ['battlemage', 'cloister_walk_n', { face: V(0, 0, -28) }],
          ['battlemage', V(-8, 0.3, -39.8), { face: V(0, 0, -28) }],
        ], 'inf_cloister');
        H.say('cloister');
        // the garth mist stirs: wraiths rise one by one
        H.after(2.2, () => {
          H.music('combat');
          for (let i = 0; i < 3; i++) H.spawn('wraith', P.garthMist[i], { alerted: true, fx: 'mist', delay: i * 0.9, tag: 'inf_cloister' });
        });
        H.after(9, () => { if (H.alive('inf_cloister') > 0) H.say('cloisterPush'); });
        H.onTrigger('library_door', () => H.nextBeat());
      },
    },
    {
      id: 'doors',
      enter() {
        H.objective(OBJ.doors, P.doorCenter);
        R.goal = { position: P.doorFront.clone(), radius: 1.4, mode: 'interact', interact: 'library_doors' };
        H.say('doors');
        let held = false;
        H.interact({
          id: 'library_doors', position: P.doorFront, radius: 2.8, height: 2.0, hold: DOOR_HOLD, label: PROMPT.doors,
          onStart() {
            if (held) return;
            held = true;
            H.say('doorsHold');
            // they come for the seal-breaker
            H.wave([
              ['wraith', P.garthMist[4], { alerted: true, fx: 'mist' }],
              ['wraith', P.garthMist[1], { alerted: true, fx: 'mist', delay: 0.7 }],
              ['battlemage', 'cloister_walk_e', { alerted: true, delay: 1.1 }],
            ], 'inf_door');
          },
          onDone() {
            H.setDoors({ library_main: 1 });
            H.sound('amb_creak', P.doorCenter, 1);
            H.sound('imp_wood', P.doorCenter, 0.8);
            H.vfx('dust', { position: V(0, 1.0, -43.6), count: 10, size: 1.6, speed: 0.7 });
            H.vfx('embers', { position: V(0, 2.4, -43.3), count: 24, color: [1.5, 2.4, 4.0], spread: 1.4, speed: 1.0 });
            H.flash(V(0, 2.5, -42.6), C(0.6, 0.8, 1.0), 10, 10, 0.5);
            H.shake(0.12);
            H.sayNow('doorsOpen');
            H.objective(OBJ.enter, P.libraryIn);
            R.goal = { position: P.libraryIn.clone(), radius: 2.0, mode: 'push' };
            H.onTrigger('library_inside', () => H.nextStage());
          },
        });
      },
    },
  ];

  // ------------------------------------------------------------------ defend
  function ritualWaves() {
    return [
      { at: 2.5, fn() {
        H.say('wave1');
        H.wave([
          ['battlemage', 'library_main_inside', { alerted: true, offset: [-2.2, 0.5] }],
          ['battlemage', 'library_main_doors', { alerted: true, offset: [1.2, 0], delay: 0.8 }],
          ['wraith', 'library_main_inside', { alerted: true, offset: [2.6, -1.5], fx: 'mist', delay: 1.4 }],
        ], 'def_w1');
      } },
      { at: 9, fn() { H.say('taunt1'); } },
      { at: 18, hold: () => H.alive('def_w1') >= 3, maxDelay: 6, fn() {
        H.say('wave2');
        H.wave([
          ['battlemage', 'library_gallery_east', { alerted: true }],
          ['battlemage', 'library_gallery_west', { alerted: true, delay: 0.6 }],
          ['wraith', 'library_stairs_east', { alerted: true, fx: 'mist', delay: 1.2 }],
          ['wraith', 'library_stairs_west', { alerted: true, fx: 'mist', delay: 1.9 }],
        ], 'def_w2');
      } },
      { at: 36, fn() { if (H.aliveWithPrefix('def_') <= 2) H.say('half'); } },
      { at: 40, fn() { H.say('westStrain'); westThud(0.6); } },
      { at: 41.4, fn() { westThud(0.85); } },
      { at: 42.6, fn() { westThud(1.0); } },
      { at: 44, fn() { westBurst(); } },
      { at: 60, fn() {
        H.say('final');
        H.wave([
          ['battlemage', 'library_main_inside', { alerted: true, offset: [1.8, 0] }],
          ['battlemage', 'library_gallery_east', { alerted: true, delay: 0.7 }],
          ['wraith', 'library_west_inside', { alerted: true, fx: 'mist', delay: 1.0 }],
          ['wraith', 'library_main_inside', { alerted: true, fx: 'mist', offset: [-2.4, -1.0], delay: 1.6 }],
        ], 'def_w5');
      } },
      { at: 70, fn() {
        if (H.aliveWithPrefix('def_') < 3) H.wave([
          ['wraith', 'library_stairs_west', { alerted: true, fx: 'mist' }],
          ['wraith', 'library_stairs_east', { alerted: true, fx: 'mist', delay: 0.8 }],
        ], 'def_w6');
      } },
    ];
  }
  function westThud(k) {
    const d = P.westDoor;
    H.sound('imp_wood', d, 0.7 + 0.3 * k);
    H.vfx('dust', { position: V(d.x + 1.0, 1.4, d.z), count: Math.round(3 + 4 * k), size: 1.0 + 0.5 * k, speed: 0.6, normal: V(1, 0, 0) });
    H.flash(V(d.x + 0.6, 2.0, d.z), C(1, 0.5, 0.2), 3 + 5 * k, 7, 0.18);
    const dist = ctx.player.position.distanceTo(d);
    H.shake(Math.max(0.02, 0.14 * k * (1 - Math.min(1, dist / 30))));
  }
  function westBurst() {
    const d = P.westDoor;
    H.setDoors({ library_west: 1 });
    H.sound('exp_orb_small', d, 1);
    H.sound('imp_wood', d, 1);
    // the blast throws splinters, embers and smoke out across the aisle toward the nave
    H.vfx('debris', { position: V(d.x + 0.8, 1.6, d.z), count: 26, surface: 'wood', normal: V(1, 0, 0), speed: 9 });
    H.vfx('debris', { position: V(d.x + 4.2, 1.4, d.z), count: 12, surface: 'wood', hot: 1, speed: 6, normal: V(1, 0, 0) });
    H.vfx('dust', { position: V(d.x + 1.4, 1.2, d.z), count: 14, size: 2.2, speed: 1.6, normal: V(1, 0, 0) });
    H.vfx('dust', { position: V(d.x + 4.6, 1.0, d.z), count: 12, size: 2.8, speed: 2.6, normal: V(1, 0, 0) });
    H.vfx('sparks', { position: V(d.x + 0.6, 1.8, d.z), count: 40, normal: V(1, 0, 0), speed: 11 });
    H.vfx('embers', { position: V(d.x + 4.0, 1.8, d.z), count: 40, color: [6, 2.2, 0.6], spread: 1.4, speed: 3.5 });
    H.vfx('shockwave', { position: V(d.x + 1.6, 0.62, d.z), radius: 3.4, color: [3.4, 1.3, 0.4] });
    H.flash(V(d.x + 1.5, 2.2, d.z), C(1, 0.45, 0.15), 30, 14, 0.45);
    H.flash(V(d.x + 6.0, 2.6, d.z), C(1, 0.55, 0.25), 24, 16, 0.5);
    H.shake(Math.max(0.12, 0.45 * (1 - Math.min(1, ctx.player.position.distanceTo(d) / 40))));
    H.sayNow('westBurst');
    H.notify(NOTE.sentinel);
    H.wave([
      ['sentinel', 'library_west_inside', { alerted: true, offset: [0.6, 0], delay: 0.35 }],
      ['battlemage', 'library_west_door', { alerted: true, delay: 1.3 }],
      ['battlemage', 'library_west_door', { alerted: true, offset: [0, 1.6], delay: 2.1 }],
    ], 'def_w3');
  }
  function ritualPulse(strength = 1) {
    const c = P.orreryTop;
    H.vfx('shockwave', { position: V(c.x, P.orrery.y + 0.05, c.z), radius: 3 + 2 * strength, color: [0.9, 1.6, 3.4], decal: 'runeBurn', warm: false });
    H.flash(c, C(0.45, 0.7, 1.0), 14 + 14 * strength, 16, 0.6);
    H.sound('exp_shockwave', c, 0.35 + 0.3 * strength);
  }

  const defend = [
    {
      id: 'approach', checkpoint: true,
      enter(opts) {
        H.objective(OBJ.dais, P.orreryTop);
        R.goal = { position: P.daisStand.clone(), radius: 0.8, mode: 'interact', interact: 'orrery' };
        if (!opts.restart && !opts.skip) H.after(0.6, () => H.say('library'));
        let told = false;
        H.interact({
          id: 'orrery', position: P.orrery, radius: 3.3, height: 2.6, hold: ORRERY_HOLD, label: PROMPT.orrery, showProgress: false,
          onDone() { H.nextBeat(); },
        });
        H.after(0.5, function near() {
          const it = H.interaction;
          if (it && it.inRange && !told) { told = true; H.say('orreryReady'); H.objective(OBJ.ritualStart, P.orreryTop); return; }
          if (it) H.after(0.5, near);
        });
      },
    },
    {
      id: 'ritual',
      enter(opts) {
        const r = R.ritual;
        r.active = true; r.done = false;
        r.rt = Math.max(0, opts.at || 0);
        r.waves = ritualWaves().map((w) => ({ ...w, fired: w.at < r.rt - 1e-6, delayed: 0 }));
        r.pulses = Math.floor(r.rt / (RITUAL_SECONDS / 4));
        r.pausedWarnT = -99; r.wasIn = true;
        H.mood('ritual', { snap: !!opts.skip });
        H.objective(OBJ.ritual, P.orreryTop, r.rt / RITUAL_SECONDS);
        R.goal = { position: P.daisStand.clone(), radius: 3.0, mode: 'hold' };
        H.sayNow('ritualStart');
        ritualPulse(0.6);
        emitRitual('start');
      },
      update(dt) {
        const r = R.ritual;
        if (!r.active || r.done) return;
        const inside = H.inTrigger('defend_area');
        if (inside) {
          r.rt += dt;
          if (!r.wasIn) { H.objective(OBJ.ritual, P.orreryTop, r.rt / RITUAL_SECONDS); r.wasIn = true; }
        } else if (r.wasIn) {
          r.wasIn = false;
          H.objective(OBJ.ritualPaused, P.orreryTop, r.rt / RITUAL_SECONDS);
          if (H.t - r.pausedWarnT > 8) { r.pausedWarnT = H.t; H.sayNow('ritualPaused'); H.notify(NOTE.ritualPaused); }
        }
        // waves on ritual time (escalation follows progress)
        for (const w of r.waves) {
          if (w.fired || r.rt < w.at) continue;
          if (w.hold && w.hold() && w.delayed < (w.maxDelay || 0)) { w.delayed += dt; continue; }
          w.fired = true; w.fn();
        }
        // quarter pulses + ambient ritual motes (faster as the seal closes)
        const q = Math.floor(r.rt / (RITUAL_SECONDS / 4));
        if (q > r.pulses && q < 4) { r.pulses = q; ritualPulse(0.5 + q * 0.25); if (q === 2) H.notify(NOTE.ritualHalf); emitRitual('pulse'); }
        r.fxT -= dt;
        if (r.fxT <= 0) {
          const u = r.rt / RITUAL_SECONDS;
          r.fxT = 0.55 - 0.3 * u;
          const a = H.rng.float(0, PI * 2), rad = H.rng.float(0.6, 2.3);
          H.vfx('embers', { position: V(P.orrery.x + Math.cos(a) * rad, P.orrery.y + H.rng.float(0.2, 2.6), P.orrery.z + Math.sin(a) * rad), count: Math.round(6 + 10 * u), color: [1.0, 1.8, 4.2], spread: 0.35, speed: 1.0 + u });
        }
        H.progress(Math.min(1, r.rt / RITUAL_SECONDS));
        if (r.rt >= RITUAL_SECONDS) finishRitual();
      },
    },
  ];
  function emitRitual(phase) { H.emit('mission:ritual', { phase, progress: Math.min(1, R.ritual.rt / RITUAL_SECONDS) }); }
  function finishRitual() {
    const r = R.ritual;
    r.done = true; r.active = false;
    H.progress(1);
    emitRitual('complete');
    // the seal's pulse purges the library
    ritualPulse(1.6);
    H.vfx('embers', { position: P.orreryTop.clone(), count: 60, color: [1.4, 2.2, 5.0], spread: 2.4, speed: 3.5 });
    H.shake(0.35);
    const lib = new Set(['library', 'gallery']);
    for (const e of H.enemies()) {
      if (!lib.has(H.zoneOf(e.position))) continue;
      const dir = e.position.clone().sub(P.orrery).setY(0).normalize();
      ctx.ai.kill(e, { explosion: true, position: e.position.clone(), dir, amount: 120, kind: 'seal' });
    }
    H.sayNow('ritualDone');
    H.notify(NOTE.sealed);
    R.goal = { position: P.daisStand.clone(), radius: 3.0, mode: 'hold' };
    H.after(3.2, () => H.nextStage());
  }

  // ------------------------------------------------------------------ escape
  function bell(i) {
    const p = i % 2 ? P.fleche : P.bellTower;
    H.sound('amb_bells', p, 1);
  }
  function computeRoute(from) {
    const nav = ctx.world.nav;
    const pts = nav.findPath(from, ext(), { smooth: false });
    if (!pts.length) return null;
    const s = [0];
    for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + pts[i].distanceTo(pts[i - 1]));
    return { pts, s };
  }
  function routeAhead(dist) {
    const E = R.escape, rt = E.route;
    if (!rt) return null;
    const p = ctx.player.position;
    // advance the closest index monotonically (look a few points ahead)
    let best = E.routeI, bd = Infinity;
    for (let i = E.routeI; i < Math.min(rt.pts.length, E.routeI + 12); i++) {
      const d = Math.hypot(rt.pts[i].x - p.x, rt.pts[i].z - p.z) + Math.abs(rt.pts[i].y - p.y) * 2;
      if (d < bd) { bd = d; best = i; }
    }
    E.routeI = best;
    const target = rt.s[best] + dist;
    let k = best;
    while (k < rt.pts.length - 1 && rt.s[k] < target) k++;
    return rt.pts[k].clone();
  }
  function routeBehind(dist) {
    const E = R.escape, rt = E.route;
    if (!rt) return null;
    const target = rt.s[E.routeI] - dist;
    let k = E.routeI;
    while (k > 0 && rt.s[k] > target) k--;
    return rt.pts[k].clone();
  }
  function spawnPursuer(n = 1) {
    for (let i = 0; i < n; i++) {
      let p = routeBehind(16 + i * 3);
      if (!p || p.distanceTo(ctx.player.position) < 9) p = H.spawnPoint('library_main_inside').position;
      H.spawn('wraith', p, { alerted: true, fx: 'mist', delay: i * 0.8, tag: 'esc_pursuit', offset: [i ? 1.2 : -0.8, 0] });
    }
  }

  const escape = [
    {
      id: 'run', checkpoint: true,
      enter(opts) {
        const E = R.escape;
        E.active = true;
        E.left = ESCAPE_SECONDS - Math.max(0, opts.at || 0);
        E.warned = { 60: E.left <= 60, 30: E.left <= 30, 10: E.left <= 10 };
        E.route = null; E.routeI = 0; E.pursuitT = 7; E.bellT = 0.4; E.bells = 0;
        H.objective(OBJ.escape, P.westDoor, E.left / ESCAPE_SECONDS);
        R.goal = { position: ext(), radius: 2.0, mode: 'push', sprint: true };
        H.sayNow('escape');
        if (!opts.restart && !opts.skip) { H.shake(0.25); H.sound('amb_creak', P.doorCenter, 1); }
        // route through the west door once the great doors have swung shut
        const plan = () => { E.route = computeRoute(ctx.player.position.clone()); E.routeI = 0; if (!E.route) H.after(0.5, plan); };
        H.after(opts.restart || opts.skip ? 0 : 2.2, plan);
        // ambushes laid ahead: passage + scriptorium, cloister south-west walk
        H.wave([
          ['battlemage', 'escape_passage_ambush', { face: V(-19.4, 0.3, -58) }],
          ['battlemage', 'escape_scriptorium', { face: V(-19.4, 0.3, -52) }],
          ['battlemage', 'escape_cloister_sw', { face: V(-15, 0.3, -30) }],
          ['wraith', 'escape_cloister_garth', {}],
        ], 'esc_ambush');
        H.onTrigger('escape_passage', () => { if (H.alive('esc_ambush') > 0) H.say('ambush'); });
        H.onZone('cloister', () => {
          H.say('cloisterOut');
          H.wave([
            ['battlemage', 'escape_courtyard_nw', { face: V(-14.5, 0, -10) }],
            ['battlemage', 'escape_courtyard_gate_w', { face: V(-6, 0, 0) }],
            ['battlemage', 'escape_courtyard_gate_e', { face: V(6, 0, 0) }],
          ], 'esc_court');
        });
        H.onZone('courtyard', () => { H.say('courtyardOut'); spawnPursuer(2); });
        H.onTrigger('extraction_gate', () => {
          H.sayNow('extracted');
          H.after(0.8, () => H.setDoors({ gate_portcullis: 0 }));
          R.goal = null;
          H.complete();
        });
      },
      update(dt) {
        const E = R.escape;
        if (!E.active) return;
        E.left -= dt;
        for (const k of [60, 30, 10]) if (!E.warned[k] && E.left <= k) { E.warned[k] = true; H.notify(NOTE['time' + k]); if (k === 10) H.sound('amb_bells', P.bellTower, 1); }
        // bells: rapid peal at first, then a steady toll
        E.bellT -= dt;
        if (E.bellT <= 0) { bell(E.bells++); E.bellT = E.bells < 4 ? 3.2 : 11; }
        // pursuers (wraiths) while we are still inside
        E.pursuitT -= dt;
        if (E.pursuitT <= 0) {
          E.pursuitT = 22;
          const z = H.zoneOf(ctx.player.position);
          if (z !== 'courtyard' && z !== 'gatehouse' && z !== 'bridge' && H.alive('esc_pursuit') < 2) {
            if (E.bells < 99 && !E.pursuedOnce) { E.pursuedOnce = true; H.say('pursuit'); }
            spawnPursuer(2 - H.alive('esc_pursuit'));
          }
        }
        const tgt = routeAhead(14);
        H.progress(Math.max(0, E.left / ESCAPE_SECONDS), tgt || undefined);
        if (E.left <= 0) { E.active = false; H.fail(FAIL.gate); }
      },
    },
  ];

  const STAGES_BEATS = { infiltrate, defend, escape };

  // ------------------------------------------------------------------ per tick (after the beat)
  function update(dt, idle) {
    if (!idle) dormantTick();
    void dt;
  }

  function onComplete() {
    R.escape.active = false;
  }

  return {
    stages: STAGES_BEATS,
    build, stageEnter, checkpointFor, resetWorld, update, onComplete,
    ritual01: () => Math.min(1, R.ritual.rt / RITUAL_SECONDS),
    timeLeft: () => (R.escape.active ? Math.max(0, R.escape.left) : null),
    goal: () => R.goal,
    debug: () => ({
      guardian: R.sentinel ? R.sentinel.mode : null,
      courtAlarm: R.courtAlarm,
      ritual: { active: R.ritual.active, rt: +R.ritual.rt.toFixed(2), done: R.ritual.done },
      escape: { active: R.escape.active, left: +R.escape.left.toFixed(2), route: R.escape.route ? R.escape.route.pts.length : 0, routeI: R.escape.routeI },
    }),
    places: P,
    constants: { RITUAL_SECONDS, ESCAPE_SECONDS, DOOR_HOLD, ORRERY_HOLD },
  };
}
