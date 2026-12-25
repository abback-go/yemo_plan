<!-- 전투 시연 설계용 코드 조사 보고(2026-12-24, 커밋 5ae658f 기준). 읽기 전용 조사 에이전트가 작성. -->
# spells / weapons report for duel mode
Read from source at 5ae658f. Nothing was run, seen or heard. "Wrong look/sound" calls are my inference from the code. Units are m, s, rad. Yaw 0 = -Z, forward = (-sin yaw, 0, -cos yaw).

## 1. Damage pipeline
**Single entry point:** `ctx.spells.dealDamage(target, amount, info)` → `{applied, killed}` (spells/index.js:110). It is public, reads `target.damage` dynamically, and no-ops if amount ≤ 0 or `target.alive === false`.

**Info fields:**
- `part` 'head'|'body'|'limb', `kind`, `position` (Vector3, needed), `direction` (unit), `attacker`
- `sourcePosition`, `weaponId`, `headMul`
- `multiplied:true` = head bonus already applied; otherwise ai multiplies again
- `explosion:true` = always counts as heavy for stagger
- `projectile`, `distance`

**Synchronous order:**
1. `target.damage()`. Inside it the player emits PLAYER_DAMAGED then PLAYER_DEATH; an enemy emits ENEMY_DEATH.
2. DAMAGE, then HIT_CONFIRM (attacker is player side), then KILL.
3. For projectiles: `visual.impact`, SPELL_IMPACT, `visual.dispose`.

Returning `{applied:0, killed:false}` suppresses DAMAGE, HIT_CONFIRM and KILL (:116).

**Callers:**
- `hitActor` (:131): damage × distance falloff × headMul × limbMul, ×0.65 after a pierce
- `radialDamage`
- ai wraith dash (brain.js:468)

**`radialDamage(pos, radius, damage, {team, owner, kind, impulse, minFactor=0.2, weaponId})`** (:152):
- One hit per actor, always part 'body', linear falloff.
- Needs static line of sight to the aim point or feet+0.4.
- Knockback via `actor.impulse(vec)`. It skips the player, whose knockback comes only from EXPLOSION.
- It does not emit EXPLOSION.

**Sentinel numbers** (ai/tuning.js:41-51):
- 900 HP; taken damage head ×1.6, body ×0.7, limb ×0.55
- Stagger on one hit ≥70 or 130 within 1 s, with a 4 s stagger cooldown

**Player** (player/index.js:187-212):
- `damage(amount, info)` returns 0 if dead, `flags.godMode`, or `invulnerable` (dash + 0.1 s tail). It adds flinch and trauma min(0.32, 0.06+0.006·amount).
- `heal(n)` clamps and emits PLAYER_HEAL. 100 HP; regen 45/s after 4 s.

## 2. Projectiles
**`spells.cast({kind, origin, direction, team, owner, speed, damage, gravity, radius, headMul, visualOrigin, weaponId, fuse, velocity, pierce, maxRange})`** emits SPELL_CAST.

**Tick order** is player → weapons → spells → ai → mission → vfx → hud → audio. A cast made before spells steps the same tick; ai casts first step on the next tick.

**`step()`** (:213): fuse → homing → gravity → up to 4 sub-segments of `raycast` (radius 0) or `sphereCast`, then `testWards`. It is continuous and depends only on `dt`.

**Flight:** it starts at the eye. `visualOrigin` only offsets the visual, converging over `def.visual.converge` metres.

**Team rule:** `opts.team` skips hitboxes whose `actor.team` is equal (physics:556). `p.hitActors` is the ignore set and includes the owner.

**Kinds:** `ctx.spells.kinds` is a mutable plain object, so duel can register kinds in `start()` without edits. Look params do not follow: an unknown kind gets the gold firefly palette and streak, with no trail particles (vfx/palette.js:40, projectiles.js:20-29).

**Smallest hook for a custom look:** line 66 → `p.visual = o.visual !== undefined ? o.visual : makeVisual(o.kind)`. Null visuals are already guarded.

**Recommendation:**
- Keep enemy shards in spells.
- Let duel own its light blades, lance and fireball: own objects, `physics.sphereCast`, then `spells.dealDamage`. That gives damage events without the wrong fx in §5.

**Melee query:** `physics.sphereCast(origin, dir, r, reach, {team:'player', statics:false})` plus `lineOfSight`. It returns distance 0 if it starts inside a hitbox. The hit is `{point, normal, center, distance, surface, actor, part, hitbox}`.

**No actor collision:** `player.dash` and `moveCapsule` test statics only, so a lunge passes through the enemy.

## 3. Parry and reflect
**Zero-hook option (preferred).** In `duel.update`, before spells, scan `spells.projectiles` for `team==='enemy'`. Sweep `[position, position+velocity·dt]` against a ~1.2 m sphere plus a front cone, then mutate:
```
p.team='player'; p.owner=player; p.target=null;
p.hitActors.clear(); p.hitActors.add(player);
p.origin.copy(p.position); p.traveled=0; p.age=0; p.gravity=0;
p.velocity → toward enemy.getAimPoint(); p.damage=…
```
- The owner must leave `hitActors`, or the shard passes through the sentinel.
- The visual stays ember. To recolour: `p.visual.dispose(); p.visual = ctx.vfx.createProjectileVisual('starlance_bolt')`.
- `sentinel_shard` is 55 m/s = 0.46 m/tick, so judge "perfect" by contact time minus press time, not distance.

**Do not use `addWard` as the parry.** vfx/ward.js:71 draws a full bubble, takes a held light, and audio plays `eq_ward_hit`.

**Slam, melee and beam are not projectiles.** Wrap `ctx.player.damage` on enter, return zero when parried, and restore on exit. This also catches missed shards via `info.projectile`.

**Trap:** the old slam emits EXPLOSION before its damage (brain.js:597). Knockback and shake (player:703) therefore still land on a parried slam. The duel enemy should decide the parry before emitting.

## 4. Beams (nothing exists)
- Each tick: `raycast` for length and visuals. `spells.testWards(origin, dir, maxDist, team)` works for beams.
- Deal damage in 8-12 Hz packets through `dealDamage`. At 120 Hz each player hit adds ≥0.06 trauma, which saturates shake; it also restarts the hitmarker every tick.
- Tethers can bind to `enemy.getAimPoint()` or hitbox `object.matrixWorld`.

## 5. Reactions to events

| Event | What you get | For a rapier |
|---|---|---|
| WEAPON_FIRE | rune circle, `wpn_firefly_fire` for unknown ids, crosshair bloom, accuracy stats | **Wrong; never emit** |
| WEAPON_EQUIP / ADS / DRY / RELOAD | wand sounds, HUD name glow | Wrong |
| SPELL_CAST (player) | ai hearing; vfx only for `shockwave_orb`; no sound | Harmless |
| SPELL_IMPACT | palette impact, decal, light, stone chips; `imp_stone` on the sentinel | Chips fine; colour wrong for unknown kinds |
| EXPLOSION | blue dome and runes (`mage_orb` = ember plus green wisps); `exp_orb_small`; duck; deafening and tinnitus if the player is within 1.1R, **own blasts too**; shake within 1.8R; knockback if team ≠ 'player' | Wrong for the ember bomb and ground cracks |
| DAMAGE | nothing for a sentinel | – |
| HIT_CONFIRM | X hitmarker, `ui_hitmarker` / `ui_headshot` | Usable, shooter-like |
| KILL | `ui_kill`, kill feed; unknown `weaponId` leaves the label blank, omitting it shows '주문' | Tolerable |
| ENEMY_DEATH | vfx death, sentinel death sound | Reusable |
| PLAYER_DAMAGED | direction arcs, vignette, hurt sound | Good |
| EQUIP_USE 'blink' | afterimage, path sparkles, arrival burst, `eq_blink` | Reusable for 순보; sound is generic |

- For duel spells emit private `duel:*` events and call `vfx.spawn(...)`, `lighting.flash(...)`, `player.addShake(...)` and `radialDamage` directly.
- If a duel projectile must go through spells, add a skip on `e.projectile?.def.ownFx` in vfx/index.js:143, audio/director.js:245 and both EXPLOSION handlers. The EXPLOSION payload has no `projectile`, so add a flag in `explode()` (:187).

## 6. Weapons input, viewmodel and takeover
**Input**
- `weapons.update` (:339) polls `ctx.input.pressed/held` each tick and buffers fire for 0.15 s.
- Every tick it writes `player.fovScale`, `speedScale` and `viewPunch`. `preRender` writes `fx.ads/flash/blink/ward`.
- Animation is evaluated in `vm.frame` (preRender), so a press shows in the same rendered frame.

**Enter (no edits needed)**
1. `ctx.weapons.disabled = true`. game.js:84,97 already skips `update` and `preRender`.
2. Hide meshes: `vm = ctx.weapons.viewmodel`; set `visible=false` on the **non-light** children of `vm.rig`, and on `ctx.render.viewmodel.scene.getObjectByName('vm:sprites')`. **Never hide `vm.rig` itself:** it parents the PointLight `vm:tip`, so the light count changes and shaders recompile.
3. Set `weapons.ads=0`, `player.fovScale=1`, `speedScale=1`, `viewPunch` to 0. All of them freeze at their last value otherwise.

**While active, duel must do what `vm.frame` did**
- Copy `render.camera` pose to `viewmodel.camera` every preRender, after player.
- Set the viewmodel FOV (existing hip value 56°).
- Drive `vm:hemi`, `vm:key`, `vm:rim`, `vm:tip` from `lighting.sampleAt(eye)`. That sample includes flash lights, so hands pick up spell light.
- Write `fx.ads/flash/blink/ward`.
- View → world: `x,y *= tan(worldFov/2)/tan(vmFov/2)`, then `camera.matrixWorld` (viewmodel.js:442).

**Exit**
- `disabled=false`, restore visibility, `vm.setWeapon(weapons.id, true)`, `weapons.refill()`. The other player fields rewrite themselves.
- The HUD's restart and results actions reload the page anyway.

**Reusable parts**
- `buildHand(side, vm.materials.glove)`, `buildSleeve`, `solveGrip`, `POSES`, `lerpPose` (hands.js)
- `lathe`, `torusArc`, `merge` (geo.js)
- `SpriteBatch`, `spriteMaterial`, rune atlas (sprites.js); `fovScaleFor(mag)` (defs.js)
- Punch spring pattern k=520, ζ=0.62 (:229, :442)
- `buildRange` / `lightRange` (range.js): test lane at x=-900, yaw π. Its dummies are static colliders, not actors.

**Unsuitable:** the weapon state machine, charges and reload; `equipment.blink` (6 m in 0.18 s, 5 s cooldown); the ward dome. Call `player.dash(dir, dist, dur)` directly; it can restart mid-dash and fails only when mantling or dead.

## 7. Hooks needed in other files
- **Attack while sprinting:** player/index.js:386-387 cancels sprint on fire, ads, or `ads > 0.3`, which also triggers when `fovScale < 0.9`. Add a flag, e.g. `p.freeSprint`. Ignore `player.canFire()`, which is false while sprinting, dashing, or in the first 0.18 s of a slide.
- **Speed:** `player.tuning` is the live mutable TUNING (sprint 6.6, slide `maxEntry` 9.2). Set 8.5 on enter and restore on exit.
- **Flourish key:** `ACTIONS` (engine/input.js:5) is a mutable exported array and `input.bindings` a per-instance copy; push and rebind at runtime. Q/E are read directly as lean.
- **Title button:** the whole title layer is a click target for 'start' (menus.js:63), so call `stopPropagation`. Set `flags.mission=false`; `hud:start` otherwise starts the mission. Audio also listens to `hud:start` (audio/index.js:62).
- **HUD:** it still reads `weapons.current` and shows 반딧불 with charges. Use `ctx.hud.visible=false` plus own DOM (`fx.damage/lowHealth` still update, but hitmarker and arcs go), or hide bottom.js only.
- **Death:** 1.4 s after PLAYER_DEATH the death menu opens. Its action respawns at the courtyard when the mission is idle. Handle `hud:restart` (emitted first) and respawn synchronously.

## 8. Aim
- There is no aim assist or magnetism anywhere in src. If wanted, bend the direction in duel.
- `player.getAimRay()` starts at the eye and **includes `viewPunch`**, so camera kick deflects shots. Sample aim before adding kick.
- Look sensitivity is not scaled by zoom. Set `ctx.input.sensitivity` (0.0022) while scoped, then restore it.

## 9. Traps
- **System order:** insert `['duel', …]` in engine/systems.js after `weapons` and before `spells`. `ctx.spells/ai/vfx` do not exist in `create`; link them in `start()`.
- **Distortions:** vfx.preRender clears `fx.distortions` (max 16), so pushes from an earlier system are lost. Use a second system entry after `vfx`.
- **Prewarm:** create every mesh, material and light in `create`/`start`, attached to the scene. `compile` covers invisible meshes, but only visible lights count.
- **Program budget:** 90, with 80-85 reported in older NOTES (not re-measured). Share existing material variants.
- **Lights:** the flash pool is 6 and vfx can hold 3. For blade light use `lighting.flash(pos, color, I, dist, 1e9)`, then move `l.position` and set `l.userData.peak`. Hold at most 2. Release with `ttl=0, life=1, intensity=0`.
- **Slow motion:** `spells.update(dt)` tolerates scaled dt. `weapons` and vfx use `ctx.time.t` and do not.
- **RNG:** use new streams such as `ctx.rng('duel:…')`, never the `weapons*` ones. No `Math.random` or wall clock.
