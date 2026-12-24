<!-- 전투 시연 설계용 코드 조사 보고(2026-12-24, 커밋 5ae658f 기준). 읽기 전용 조사 에이전트가 작성. -->
# Player / physics / engine report for `src/duel/`

Everything here comes from reading code. Nothing was run, except that the slide and sprint numbers marked (calc) are my integration of the formulas. Paths are under `/home/user/yemo_plan/wand-fps/src/`.

## 1. Engine loop
- **`Game.tick()`** (engine/game.js:75-86) does `time.tick++`, `time.t = tick*SIM_DT` (1/120), `input.beginTick`, then `s.update(SIM_DT)` in SYSTEMS order.
- **`Game.frame(frameDt, doRender)`** (:89-109) runs `preRender(frameDt)` in the same order, then `render.render`, then `postRender`.
- **Order** (engine/systems.js:21-37): render, materials, sky, lighting, physics, world, props, player, weapons, spells, ai, mission, vfx, hud, audio.
- **`startLive`** (:111-129): rAF, dt clamped to 0.1 s, at most 12 ticks per frame, `time.alpha = acc/SIM_DT`. Deterministic modes keep `alpha = 1` and run exactly 2 ticks per frame (debug/runner.js:61, 87-92).
- **`s.disabled`** is only an inline check that skips update/preRender/postRender. Its only current use is `player.disabled` in sky/shots.js:22. A disabled system:
  - still gets `start()` and still receives its event subscriptions;
  - keeps its meshes visible and its last-written outputs frozen.

**Consequences of `ctx.weapons.disabled = true` (needed, because weapons overwrites these):**
- Reset once: `player.viewPunch.*`, `player.fovScale=1`, `player.speedScale=1`, `ctx.weapons.ads=0`, `fx.ads/flash/blink/ward=0` (weapons/index.js:382-383, 445-447, 458-461).
- The viewmodel lights freeze at their last world position. `vm:key`/`vm:rim` are repositioned every frame by `lights()` (weapons/viewmodel.js:817-841), so duel must drive them. `vmScene` holds hemi + 2 directional lights + a point light.
- **Trap:** `weapons.viewmodel.rig.visible=false` also hides `vm:tip`, a PointLight child of `rig` (:374-376). The visible light count then changes and viewmodel shaders recompile. Hide the implements, hands and sleeves instead, or reparent the light.
- The `vm:sprites` mesh sits outside the rig (:379-380), so hide it separately.

## 2. Input
- `held/pressed/released(action)` are sampled per tick. `pressed` is true for exactly one tick, and sub-tick taps are kept in `pendingPress` (input.js:50-56, 105-111).
- **Trap:** keydown does not check pointer lock, so keys pressed in a paused menu fire on the first tick after resume. Mouse buttons do require lock.
- `consumeLook()` is called once per frame, in `player.preRender`. `input.sensitivity` (0.0022 rad/count) is mutable; there is no scope scaling.
- **New actions, no player edit needed:**
  - Add names to `ACTIONS` (exported mutable array, input.js:5) and remap `ctx.input.bindings[code]`, which is read at event time.
  - Use new names for attack and aim, e.g. `Mouse0:'slash'`, `Mouse2:'aim'`. player/index.js:386-387 breaks sprint whenever `fire` or `ads` is held, so new names allow attacking while sprinting.
- Left Ctrl is `crouchHold`. Ctrl+W closes browser tabs (general knowledge, not checked here), so prefer C for slide.

## 3. Movement (player/tuning.js, player/index.js)

| Item | Current values |
|---|---|
| Speed (m/s) | walk 4.6, sprint 6.6, crouch 2.6; back ×0.82, strafe ×0.92, ADS ×0.62 |
| Accel (m/s²) | ground 46, decel 34, sprint ramp 14 (above 4.37 m/s), air 7.5 (capped at takeoff speed) |
| Jump | apex 1.0 m, gravity 20 (v0 6.32), coyote 0.1 s, buffer 0.12 s; landing over 8.5 m/s ×0.72 horizontal speed |
| Capsule | r 0.34, h 1.8 / 1.2; eye 1.62 / 1.08 / slide 0.9 |
| Slide | entry = min(9.2, max(v, sprintSpeed)+1.9); 0.9 s; decel 3.4+7.4u; ends at ≤2.4 m/s; steer 70°/s; cooldown 0.4 s counted from slide start |
| Sprint | latched; needs forward cone cos ≥0.64, standing, grounded to start |
| Health | 100; regen 45/s after 4 s (probably too generous for a duel) |

- **Slide input:** needs `sprinting`, or ≥5 m/s moving forward. Jump works after 0.05 s and C cancels after 0.12 s; both keep momentum. Sprint resumes automatically if still latched.
- **Mantle/vault:** ledges 0.55-2.0 m, vault 0.45-1.15 m, 0.44-0.56 s. It also triggers automatically in the air while holding forward, and it blocks dash. It will hijack jumps near desks. `tuning.mantle.max = -1` disables both (mantle.js:42-43).
- **`dash(dir, distance=8, duration=0.15)`** (:173-186, 302-321):
  - y clamped to -0.2..0.25; swept with `moveCapsule` and stops on walls; exit speed capped at 7.5.
  - Invulnerable for duration + 0.1 s. Returns false only when dead or mantling. Restartable; cancels a slide.
  - It has **no cooldown**. The 5 s / 2 charges live in weapons/defs.js:80, so with weapons disabled duel owns the cooldown.
  - Called after `player.update`, it starts moving on the next tick.
  - It ignores enemies. There is no player-enemy collision anywhere, so clip the distance and add push-out in duel.
  - If you move `p.position` after `player.update`, add the same delta to `p.eye`. The camera uses `eye - position` (:663).
- **`canFire()`** (:226-230) is false when dead, sprinting, mantling, dashing, or in the first 0.18 s of a slide. Only weapons and the mission bot/shots call it. Duel should ignore it and use `alive && state!=='mantle'`.

**Per-mode speed override needs no hook.** `ctx.player.tuning` is the live `TUNING` object, read at use time by both index.js and mantle.js. Snapshot it, mutate on duel start, restore on exit. Suggested values:
- `sprintSpeed 8.5`, `sprintAccel 26`: 0→8.5 in 0.25 s, versus 0.38 s at 14 (calc).
- `slide.boost 2.5`, `maxEntry 11.5` (**must be raised**, else capped at 9.2), `decel0 1.5`, `decel1 4`: 11→7.8 m/s over 0.9 s, 8.7 m, above 8.5 for 0.77 s. With the old decel it ends at 4.6 (calc).
- `dash.exitSpeedMax ≥ 8.5`, `camera.sprintStep` ≈2.6 (else footsteps about 4.1/s), `adsMul` ≈0.85.
- Hard-coded 6.6 remains in hud/center.js:204 (crosshair fallback only).
- `fovScale` below 0.9 also counts as ADS >0.3 (`(1-fovScale)*3`, :95). Scope zoom therefore slows the player and drops sprint.

## 4. Camera pipeline (`player.preRender`, :658-700)
1. Consume look into yaw/pitch, **after** this frame's ticks. A tick therefore aims with the last displayed view.
2. Position = `lerp(prevPosition, position, alpha) + (eye - position)` + bob. Lean is already in `eye`.
3. Trauma shake = `shake²` × noise at `time.t`×19; decays 1.5/s in ticks.
4. Rotation YXZ = look + viewPunch + shake + flinch + landing/mantle/bob pitch. Roll = lean, strafe, slide, punch, shake.
5. FOV = `baseFov(72 vertical)*fovScale + fovKick*clamp(fovScale)`. Kicks: sprint +6, slide +5, dash +8.
6. `updateMatrixWorld`, write `fx.shake`, then call `p.frameHooks[]`.

- **`p.frameHooks` is the ready-made hook for camera kick.** It runs before all later viewmodel/vfx preRender. Call `camera.updateMatrixWorld(true)` afterwards.
- `getAimRay()` starts at tick-space `eye` and includes viewPunch, but not shake, flinch, landing or bob. The aim ray therefore differs from screen centre during those; keep them small while scoped.
- viewPunch moves aim. For kick that does not move aim, use `addShake(trauma)` or frameHooks.
- The viewmodel camera has its own FOV. World tether and blade origins need the `viewToWorld` tan-ratio mapping (weapons/viewmodel.js:442-447).
- `EV.EXPLOSION` shakes the player for any team, and knocks back if `team !== 'player'` (:703-717).

## 5. Input-to-photon, live
DOM event → next rAF → first tick: `pressed`=true → `player.update` and every later system in that **same tick** → `frame()` in the same rAF.

- State changes on the 1st tick and shows in the **first rendered frame after the event**. Displays above 120 Hz can have a 0-tick frame, adding up to 8.3 ms.
- Existing shot path: fire, `spells.cast`, first projectile step and `viewPunch` all happen in that tick.
- **Trap 1:** at render the action's age is only 0 to 1 ticks at 60 Hz. A pose curve starting at zero shows nothing in frame 1, so give it an immediate offset or lead it by one frame.
- **Trap 2:** the old viewmodel low-passes its pose at 30/s, giving 39% on the first 60 Hz frame (viewmodel.js:580). Evaluate duel poses directly from action age.
- 0.1 s to hit = 12 ticks.

## 6. Time scale: recommended hook
Keep real 120 Hz ticks and scale dt. In `Game.tick`:
```js
const k = time.scale ?? 1;
time.tick++;
time.lag = (time.lag || 0) + (1 - k) * SIM_DT;
time.t = time.tick * SIM_DT - time.lag;   // k=1: bit-identical
time.dt = SIM_DT * k;
// loop: s.update(s.realtime ? SIM_DT : time.dt)
```
Set `duel.realtime = true`, optionally `player.realtime`.

- `startLive` and `runner.js` need **no change**. Slow motion then appears in captures and playtests exactly as live.
- Look is per frame, so it never freezes.
- Do **not** implement it as `acc += dt*scale`. Enemies are not alpha-interpolated (only player, spells and vfx are), so 0.25× would step at 30 Hz. Input latency would grow, and the runner would show no slow motion.

**What breaks, and the rules:**
- **Never use k=0; use 0.02-0.05 for hit-stop.** dt=0 gives 0/0 in `moveSpeed` (:572), and the NaN persists in bob and camera. Skipping `player.update` instead leaves `prevPosition≠position`, so the camera jitters by up to one tick of motion (7 cm at 8.5 m/s). That appears only in live, because captures have alpha=1.
- Expire hit-stop on `time.tick`, not `time.t` (0.04-0.09 s = 5-11 ticks).
- **Ragdolls:** Verlet velocity is per step (ragdoll.js:41, 76, 110, 167; ai/death.js:45, 73), so scaled dt does not slow them. Smallest fix, in physics/index.js:771: accumulate dt and call `ragdollSys.step(SIM_DT)` when full. Without interpolation debris looks steppy, so use duel-owned debris for the finale.
- **Slow correctly from `time.t`/dt:** spells, vfx particles and chunks, light flashes, ai, props, most HUD.
- **Stay real time:** anything on `frameDt`/`frameT` (menus, sky mood, old viewmodel springs) and all WebAudio.
- `invulnUntil` compares `time.t`, so invulnerability stretches in real time if the player is `realtime`.
- `runScenario.simSeconds = t*time.dt` is wrong if a scenario ends in slow motion (cosmetic).

## 7. Physics API (physics/index.js)
- **`raycast(origin, dir, maxDist=1000, opts)`** (:584): `dir` need not be unit. Returns the closest hit only: `{point, normal, distance, surface, static? | actor, part, hitbox}` or null.
  - opts: `statics`, `hitboxes`, `ignore` (actor/array/Set), `team` (skips the same team), `ignoreStatic`.
  - Starting inside a shape returns distance 0. Triangles are two-sided.
- **`sphereCast(origin, dir, radius, maxDist=100, opts)`** (:651): same plus `center`. For blade arcs, use several per tick.
- **`overlapSphere(center, radius, {team, ignore})`** returns **actors only**: no part, no statics, no line of sight. Also `overlapStatics`, `lineOfSight(a,b)` (statics only), `groundAt(pos, maxDrop, radius)`, `testCapsule` (true = blocked).
- **`moveCapsule(feet, r, h, delta, {stepHeight, snap})`** returns `{position, grounded, groundNormal, groundSurface, hitWall, wallNormals[], hitCeiling…}`. Statics only.
- **`addHitbox({actor, part, object, offset, radius, height?, axis?, surface})`**: sphere, or capsule when `height>2r`.
  - `height` includes the caps; `offset` and `axis` are object-local.
  - It reads `object.matrixWorld` at query time, so call `updateMatrixWorld()` in your `update`.
  - `enabled=false` or `actor.alive===false` disables it. Radius is not scaled by the object.
- **No dynamic colliders.** Statics can only be toggled with `setEnabled` or removed with `removeStatic`; moving means remove + add. Breakable desks and pillars: `setEnabled(c,false)` plus an effect.
- **`createRagdoll({particles, constraints, limits, segments, velocity, impulse, …})`**, then `rd.attach(segment, object3d)`. Max 10 awake, forced asleep at 7 s. The sentinel already shatters into one 3-particle body per bone (ai/death.js:63-105).

## 8. Integration traps
- **Placement:** put `['duel', duel]` after `vfx`, before `hud`. It must follow `player` to get the camera. `vfx.preRender` empties and refills `fx.distortions` (vfx/core.js:204-208; max 16), so entries pushed earlier are lost. Cost: spells cast by duel take their first step on the next tick.
- **Prewarm:** live prewarm runs once, at boot. `compile` covers invisible objects, but shadow-depth programs compile only for objects visible during the prewarm render, so show everything once. Building lazily and then awaiting `ctx.render.prewarm()` behind the menu works too; `runShot` does the same after `setup` (runner.js:52-54).
- **Lights:** fixed count. `lighting.flash()` has a pool of 6, shared with vfx. For a moving light, call it with duration 1e9 and move it, as `holdLight`/`moveLight` do (vfx/core.js:150-163).
- **Mission:** the title's `hud:start` starts it when `flags.mission` is true (mission/index.js:458). Set the flag false before emitting.
- **Tests:** `src/duel/shots.js` and `playtest.js` are picked up by glob. Names must be globally unique.
- **Determinism:** use `ctx.time` and `ctx.rng('duel:…')` only, never `Math.random`/`performance.now`.
