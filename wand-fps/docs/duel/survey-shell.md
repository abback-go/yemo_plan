<!-- 전투 시연 설계용 코드 조사 보고(2026-12-24, 커밋 5ae658f 기준). 읽기 전용 조사 에이전트가 작성. -->
# HUD / audio / mission report for `src/duel/`

Paths are relative to `wand-fps/src`. I read the code only and ran nothing. Points I could not verify are marked (unverified).

## 1. Title → gameplay flow

- **Boot.** In `mode=play` the flags are `hud, viewmodel, ai, mission, audio, menus = true` (engine/game.js:46-54). In every other mode `mission, audio, menus` are false.
- **Title opens.** The first `hud.preRender` runs `menuLogic()` (hud/index.js:179). It calls `setMenu('title')`, which also sets `flags.viewmodel=false`, then `setPaused(true)`. Paused means no ticks; `frame()` and `ctx.time.frameT` keep running.
- **Title layout.** It is one full-screen DOM layer: crest, name, "클릭하여 시작", controls grid. There is no item list. A click anywhere calls `S.menuAction('start')` (hud/menus.js:63).
- **`'start'`** (hud/index.js:151): `setMenu(null)`, `S.started=true`, `setPaused(false)`, `lock()` (requestPointerLock on `ctx.container`), then `events.emit('hud:start', {})`.
- **Mission** listens to `hud:start` (mission/index.js:458). If `flags.mission && state==='idle'` it auto-starts next tick with `skipTo('infiltrate')`.
- **Audio** creates its AudioContext on the preceding `pointerdown` (audio/index.js:45).

**Smallest "전투 시연" hook (2 files):**
- `hud/menus.js`: add an element in the title column. Its click handler must call `e.stopPropagation()`, or the campaign starts too, then `S.menuAction('duel')`. Fade it in `layers.title.update`. The CSS classes `.wm-item` and `.wm-start` are reusable.
- `hud/index.js`: add `case 'duel'`, same body as `'start'`, plus `S.mode='duel'; ctx.flags.mission=false` **before** `emit('hud:start', {mode:'duel'})`. The duel subscribes to `hud:start` and checks `p.mode`.
- Mission stays inert while idle (its `update` returns at once).
- **Trap:** `flags.menus=false` with `flags.mission=true` auto-starts the campaign (mission/index.js:499). Always clear `flags.mission` first.
- Shots and playtests already have both flags false, so they can call `ctx.duel.start()` directly.

## 2. Pause, death, restart, results

| Case | Current behaviour | For the duel |
|---|---|---|
| Pause | Opens when pointer lock is lost, if `flags.menus && S.menu===null && S.started && player.alive` (index.js:191) | Reusable as is. The recap shows `hud.setStageLabel()` and `hud.objective()` text |
| Pause controls list | Static `CONTROLS` from theme.js, built once (menus.js:92) | Needs a second grid toggled by `S.mode` |
| 처음부터 | `location.reload()` (index.js:164) | Hook: in duel mode close the menu, emit `hud:restart {mode:'duel'}`, unpause, lock |
| Death | Menu opens 1.4 s (frameT) after `PLAYER_DEATH`; the sim is **not** paused. Shows "석상 파수병에게 쓰러졌다" if `killer.type==='sentinel'` | Works without a hook, see below |
| Results | `hud.showResults({time,kills,accuracy,headshots,failed})`; click reloads (index.js:171). Text is campaign wording ("작전 보고", "별의 색인", 헤드샷) | Build your own results panel |

- **Death retry.** A click emits `hud:restart {mode:'checkpoint'}` synchronously, **then** calls `mission.restartFromCheckpoint()`. With mission idle that respawns a dead player in the courtyard (mission/index.js:400). If the duel handles `hud:restart` and calls `ctx.player.respawn(pos,yaw,pitch)` there, the player is already alive and both fallbacks are no-ops. Only the prompt text ("마지막 체크포인트") is wrong.
- **Own results panel.** Do not exit pointer lock while `S.menu===null`, or the pause menu pops up. Keep the lock and read keys/clicks through `ctx.input`.
- Do not emit `MISSION_COMPLETE`: it opens the campaign results.
- **Trap:** with `flags.menus=false` but `S.started=true`, pressing pause while unlocked calls `setPaused(true)`; the menu is then closed next frame and the game stays frozen (index.js:334 with 181). Keep `flags.menus=true`.
- After a failed re-lock the game runs unlocked until the user clicks the canvas (index.js:196).

**No options screen exists**, and there is no `localStorage` use or quality setting. Available knobs:
- `ctx.input.sensitivity` (0.0022 rad/count).
- `ctx.audio.setVolume('master'|'sfx'|'music'|'ambience'|'ui', linear)`. It has no callers and is ignored before the engine exists.
- **Trap:** `engine.setPaused` rewrites the sfx bus to its default level (engine.js:316). Re-apply sfx volume after `GAME_RESUME`.
- Shake and flash reduction must be written from scratch.

## 3. HUD per mode

- The HUD is DOM/SVG plus two Canvas2D widgets, in 9 anchors authored at 1280×720 and scaled by `max(0.5, min(W/1280, H/720))`.
- `ctx.hud.visible=false` hides all HUD widgets, including hitmarker, damage arcs, banner and subtitles. Menus still work.
- **Selective hide, no code edit:** add a class to `ctx.hudRoot` and inject CSS such as `.duel .wh-mm,.duel .wh-wpn,.duel .wh-cmp,.duel .wh-xh,.duel .wh-warn{display:none!important}`. `!important` is needed because `fade()` writes inline `display`. This keeps `.wh-hm` (hitmarker), `.wh-dmg` (arcs), `.wh-ban`, `.wh-sub`. The health bar sits **inside** `.wh-mm`, so the duel needs its own.
- `ctx.hud.debug.weapon = {}` (truthy, no `id`) makes `readWeapon()` return null. That turns off crosshair, weapon panel and mana warning (index.js:89, center.js:220). Otherwise the HUD keeps reading `ctx.weapons.current`, even with `ctx.weapons.disabled=true`.
- **Crosshair:** no public API; geometry comes from `ctx.weapons.spread` (radians) and weapon id. Unsuitable for the ring sight; draw your own.
- **Hitmarker:** event-driven only. Emit `EV.HIT_CONFIRM {target, part, headshot, killed, amount}`. White lasts 0.3 s; headshot gold and kill red last 0.52 s.
- **Reusable API:** `banner(title, sub, s)`, `subtitle`, `notify`, `prompt('[F] …')`, `objective`, `state()`.
  - The banner's small top line is always "별의 색인"; the API does not expose it.
- **New widgets:** append your own root to `ctx.hudRoot`. Import `el, svg, css, txt, attr, fade` from hud/dom.js and `C, FONT, SERIF, smooth, easeOutCubic` from hud/theme.js.
  - No CSS animation or transition (R6). Animate from `ctx.time.t`, or `frameT` while paused. Korean text only.
  - Clickable elements belong in `ctx.uiRoot` with `pointer-events:auto`.
- **Trap:** `hud.preRender` writes `fx.damage` and `fx.lowHealth` every frame, even when hidden (center.js:308). A system earlier in the order cannot own them.

## 4. Existing listeners the duel will trigger

Subscriptions stay active even when a system has `disabled=true`, which only skips update/preRender/postRender (game.js:84, 97, 106).

| Event | Audio reaction |
|---|---|
| `EXPLOSION` | `exp_shockwave` or `exp_orb_small`, 6-9 dB duck; within 1.1×radius of the player also muffling and tinnitus. ai, vfx and player shake/knockback react too |
| `WEAPON_FIRE`, `EQUIP_USE`, `SPELL_IMPACT` | Old weapon/impact sounds; vfx reacts too |
| `HIT_CONFIRM` / `KILL` | `ui_hitmarker` or `ui_headshot` / `ui_kill` |
| `ENEMY_CAST` / `ENEMY_DEATH`, type sentinel | `en_sentinel_slam` / `en_sentinel_death` |
| `PLAYER_DEATH` | `pl_death`, mood 'death', `mus_fail` |
| `PLAYER_RESPAWN` | Mood back to 'explore'; set 'combat' **after** respawn |

- Use private `duel:*` events for the new attacks, and emit shared events only where the old reaction is wanted.
- Sentinel footsteps play automatically (every 1.7 m, within 40 m) only if the enemy is in `ctx.ai.enemies` with `type:'sentinel'`.

## 5. Sounds

**Definition** (audio/sounds/*.js), a plain object:
`{cat, bus:'sfx'|'music'|'ambience'|'ui', dur, ch:1|2, vars, norm:{peak}|{rms}|{fixedDb,ceil}, vol(dB), ref, rolloff, send, prio, poly, loop?:{len,mode:'xfade',x}, transient?, rate?, fadeOut?, desc, recipe(S, variation)}`

**Synth `S`** (audio/dsp.js:142):
- Voices: `osc, pw, noise, noise2, thump, burst, fm, am, modal, grains, crackle, creak, voice, reverb, echo`.
- Envelopes: `lin, exp, perc, ahr, wander, lfo`. Routing: `g, f, ws, sp, bus, to`. Randomness: `S.r, S.j, S.pick, S.rng` only.
- `crack` and `fizz` are exported from sounds/weapons.js. `anvil, drum, brass, strings, choir, bell` are in sounds/inst.js.

**Baked, not realtime.** Each (name, variation) is rendered once by OfflineAudioContext at 48 kHz, seeded `audio:<name>:<v>`, so new sounds never change old ones.

**Adding ~25 sounds.** `SOUNDS` is frozen (sounds/index.js:12). Smallest hook: one import plus one spread there, from `src/duel/sounds.js`. That file must not import sounds/index.js. Prefix names `duel_`. Every def needs `desc`, `dur`, `bus` (checked by playtest `audio_offline_render`). Review with `node tools/audio.mjs --sounds duel_a,duel_b`.

**Playback.** `ctx.audio.play(name, {position, follow:()=>pos, volume, pitch, loop, pan, send, at, variation, fadeIn, maxLate, dest, bus})` → handle `{stop(fade), setVolume(x,tau), setPosition(p), alive}`, or null when no engine exists (all deterministic modes). Always null-check.
- `position` or `follow` gives an HRTF panner, inverse distance, and occlusion (900 Hz low-pass; −5 dB on change).
- The player's own sounds should omit `position` and use `pan`.
- 56 voices maximum; `poly` per name, default 8.

**Reverb** follows the zone. 'library' is `hall` (3.4 s), triggered by `ZONE_ENTER` on teleport. The hall impulse response is computed synchronously on first use, so call `irBufferFor('hall', 48000)` (audio/dsp.js:581) behind the loading fade.

**Latency.** No scheduling delay: a baked sound starts at `ac.currentTime` inside the tick that called it (engine.js:143). What remains is up to one frame of input sampling plus device latency; read `ctx.audio.context.baseLatency/outputLatency`. The master chain has two compressors in series, whose look-ahead adds a few ms (unverified).

**Trap: unbaked sounds.** A one-shot not baked within 0.12 s is silently dropped. New sounds land last in the title-screen queue of about 300 jobs. At duel start get `const e = ctx.audio.director.getEngine()` and await `e.cache.bake(name, v, 6)` for every duel sound before the fight. NOTES records slow baking under SwiftShader; real-GPU time is unmeasured.

**Mix control via `director.getEngine()`, no edits needed:**
- `duck(dB, hold, rel)` affects music and ambience only.
- `concuss(0..1, s)` muffles the world.
- `bus.sfx.in.gain` and `bus.music.in.gain` are never written by the engine, so they are safe for a pre-boom dropout.
- `setLowHealth` is overwritten every tick.

**Slow motion.** Audio has no time scale, and neither does the clock (`time.t = tick/120`). Pitch is fixed at start. Without edits: loop over `engine.voices` and ramp `h.nodes.src.playbackRate`, and pass `pitch` to new cues. Cleaner: an additive `engine.setRate(r, tau)` applied there and in `_start`, skipping the music and ui buses.

## 6. Music

- 90 BPM, D minor, 10.67 s phrases, layers `bed` and `combat` (audio/music.js).
- `ctx.audio.setMood('explore'|'combat'|'ritual'|'alarm'|'victory'|'death'|'silent')`. Combat intensity also rises automatically for 6-14 s after shots or damage.
- **Trap:** a layer is scheduled only if audible when its phrase starts, so moving from 'explore' or 'silent' to 'combat' can take up to about 10.7 s. Set 'combat' during the intro.
- Stinger with proper ducking: `ctx.audio.director.getMusic()?.cue('mus_stinger')`.
- For a faster duel score: `setMood('silent')`, define `cat:'music', bus:'music'` stems in `duel/sounds.js`, and schedule them with `at: engine.now + …` and `dest: yourGain`, as `Music._schedule` does.

## 7. Soundtrack for a recorded deterministic fight

**No path exists today.** `renderOffline(name,{variation})` renders one sound. In capture and playtest the director only counts cues; `stats.recent` keeps the last 64 as `{name, t}`, without position or volume. Loop handles are null there, so loop stops are never recorded.

What is needed:
1. **Recorder, no audio edit.** Replace `ctx.audio.director.getEngine` with a function returning a fake engine. It implements `play, duck, concuss, setLowHealth, setReverb` and `concussUntil`, and returns real handles `{alive, stop, setVolume, setPosition}`. It logs each call with options, occlusion and per-frame listener pose. Then call `director.onEngineStart()` for ambience and torches. Log **video time** (`ctx.time.frameT` plus tick offset), not `time.t`, if slow motion changes ticks per frame.
2. **Mixer.** `AudioEngine` always creates an `AudioContext` (engine.js:47). One-line hook: accept `hooks.ac`. Pass an OfflineAudioContext, bake every logged (name, variation) first with a new `BakeCache(ctx.audio.sounds)`, then replay the log with `oac.suspend(t)/resume()` per frame. `Music.update` returns when the context is not 'running', so pre-schedule music with `at`. HRTF in offline rendering is unverified.
3. **Export.** `window.__wand.ctx` is exposed, so a tool can call the mixer through `page.evaluate` after status 'done'. Transfer Int16 as base64; the current `Array.from` path is too heavy for 90 s stereo. `wav()` in tools/audio.mjs is not exported. `/usr/bin/ffmpeg` with libx264 and aac is installed for muxing.

## 8. Mission: what to reuse

- The duel does not need mission code. Patterns worth copying: scoped timers and listeners dropped on restart, and the reset order `ai.clear()`, `spells.clear()`, `physics.clearRagdolls()`, `player.respawn()` (mission/index.js:379).
- Mood helper (index.js:134): `lighting.setMood('night'|'ritual'|'alarm')` plus `snapMood()`, and `sky.setMood`.
- Useful spawns: `library_main_inside` (0, 0.6, −47), `player_defend` (0, 0.6, −84, yaw π). Close both doors with `ctx.world.doors.library_main.setOpen(0, true)` and the same for `library_west`.
- `vite build` currently emits separate asset files. The single-HTML deliverable needs an inlining step without a new npm package (R11).
