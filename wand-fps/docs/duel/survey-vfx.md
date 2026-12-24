<!-- 전투 시연 설계용 코드 조사 보고(2026-12-24, 커밋 5ae658f 기준). 읽기 전용 조사 에이전트가 작성. -->
# VFX / render / lighting report for `src/duel/` (read from code, nothing executed)

Paths are relative to `/home/user/yemo_plan/wand-fps`.

## 1. VFX core (`src/vfx`)

**Access.** `ctx.vfx._debug = {core, fx, proj, wards, ambient}` (index.js:222) exposes everything. `CELL`/`CURVES` come from `atlas.js`; `Pool, F, quadGeometry, chunkGeometry` from `pool.js`. The public `spawn(name, params)` covers impact, cast, explosion, shockwave, debris, blink, death, embers, sparks, dust, decal.

**Pools** (`CAPS`, core.js:12). One draw call each.

| Pool | Cap | Behaviour |
|---|---|---|
| add | 3072 | GPU-evaluated |
| smoke | 640 | lit, sorted back to front |
| dyn | 3072 | rewritten every frame |
| decal | 96 | ring, oldest overwritten |
| chunk | 64 | 3D debris; CPU sim max 48, bounces on one floor height only |
| shells | 8 | sphere meshes |
| ambient | 900/520/260 | static loops |

When add, smoke, dyn or chunk is full, `begin()` returns null, so always null-check.

**Writer.** `pool.begin(birthT)` then a chain:
- `.pos/.posV .vel .life(s)`
- `.phys(gravity, drag, flowAmp, flowFreq)`
- `.size(s0, s1, rot, rotVel)` (half-extent, m)
- `.col(r,g,b,a)` (linear HDR)
- `.tex(cell, curve, flags, seed)`
- `.axis .tan .plane(n,d)`
- `.extra(opacity 0 additive..1 over, flipbookFrames, softPlaneDist, nearFadeDist)`

Modes: BILL, STRETCH, PLANAR, SEGMENT. Flags: LIT, LOOP, GLOW_INDEP, VEL_ROT, COLLIDE, TWINKLE. Blending is premultiplied, so additive and alpha share a draw; destination alpha is untouched.

**Recipes** (`_debug.fx`, fx.js:60-533): `glow, planar, sparks, smoke, chips, motes, flipbook, spawnChunks, decal, impact, shockwave, explosion, debris, death`. These are the best reuse. `decal` raycasts its four corners and shrinks or refuses at edges.

**Atlas.** 2048², 8×8 cells of 256 px: glow, core, star, flare, spark, ring, shockRing, 4 smoke, chips, splinter, diamond, 3 rune circles, 5 glyphs, 8 decals, ribbons (`ribEnergy ribSmoke ribSpectral speedLine arc ribSparkle ribFire ribFrost`), 8-frame arcane burst and 8-frame fireball. All 64 cells are assigned.

**Ribbon segment** (projectiles.js:231). `seg`/`bill` are private closures, so copy them:
`dyn.begin(t-1e-3).posV(a).vel(tangentB).life(1e5).size(uA,uB,alphaA,alphaB).col(..).tex(cell,CURVES.flat,F.SEGMENT,0).axis(b.x,b.y,b.z,widthB).tan(tangentA.x,.y,.z,widthA).extra(opaq,1,0,whiteHot)`
- Good for tethers, spear trails and thrown blades.
- Always camera-facing: it cannot draw the flat sheet swept by a blade.
- `u` is clamped to one cell (shaders.js:261). There is no tiling or scroll; animate `uA/uB` by hand.
- Ribbons seen end-on stack into a blob. Copy the fades at projectiles.js:254-300.

**Own pools, no new program and no edit.** Follow ambient.js:20: `new Pool(name, cap, quadGeometry(), core.particleMaterial('duel:x', 0), 'dynamic')`, set `mesh.onBeforeRender = (r,s,c)=>core.setOut(r,c)`, add to the scene in create/start. You then call `reset / cull(t) / sort / flush` yourself and set `mesh.visible = instanceCount>0`. For big debris, use `chunkGeometry(rng)` with `uGeom` 1 and the opaque options at core.js:87.

**Blade sheet.** Needs a new fixed-size dynamic strip (hilt edge, tip edge) with a `RawShaderMaterial` (GLSL3): +1 program, valid in both scenes. Output linear HDR. The tone-map/fog chunk in shaders.js is not exported and tone mapping is not needed.

**Ordering trap.** `vfx.preRender` runs `beginFrame` (clears dyn, chunk, distortions), then writers, then `endFrame` (uploads). Outside writes to the shared `dyn` pool are lost. Smallest hook: call a `frameHooks` array after `fx.frame(t)` in index.js:181. Own pools need no hook. `fx.*` spawns from `update()` show the same frame; from a preRender after vfx, one frame late.

## 2. Time base

- `uTime = ctx.time.t - (1-alpha)*dt` (index.js:177); births use `ctx.time.t`. Flash decay and chunks use tick dt.
- **Global slow-mo (fewer ticks)** slows all of these. Mouse look continues because it is applied in preRender. At zero ticks `ctx.time` freezes, so time hit-stop with `ctx.time.frameT` or a frame count. Code using `frameDt` (ward glints, viewmodel) keeps running.
- There is no time scale today. Hooks are needed in `Game.startLive` (`acc += dt`) and in both deterministic loops of `src/debug/runner.js`, which hard-code 2 ticks per frame. Deterministic mode keeps `alpha = 1`, so thinned ticks will step visibly in captures unless alpha is also set. `time.t = tick*SIM_DT`, so do not scale dt.
- **Duel-only clock:** own pools can override per material: `mat.uniforms.uTime = {value: duelT}`. `createFx(ctx, core)` only needs `ctx.time/rng/physics/player` and core's pools and helpers, so a second instance with a ctx wrapper and duel pools should put every recipe on the duel clock. Untested.

## 3. World layer vs viewmodel layer

- `vmCamera` copies the world camera pose each frame (viewmodel.js:490), so vmScene is in **world coordinates**, with FOV 56 (ADS 46-52) against the world's 72 default.
- Viewmodel is drawn after the world with depth cleared: vm effects are never hidden by walls or enemies, and world effects sit behind the hands.
- To start a world tether or trail at the visible sword tip, copy `viewToWorld` (viewmodel.js:442): scale view x,y by `tan(worldFov/2)/tan(vmFov/2)`, keep z. The exported `muzzleWorld/handWorld` only know the old implements.
- Particle pools work in vmScene with the same program, but set `mat.uniforms.uSoft = {value:0}`. `setOut` puts the vm near/far into the soft-depth maths while the texture holds world depth, so sprites would fade wrongly near walls.
- `SpriteBatch` (spells/sprites.js) is an alternative: billboards, axial quads, 8 runes. In vmScene its material already exists (`vm:sprites`).

## 4. Lighting

- `ctx.lighting.flash(pos, color, cd=4, distance=8, duration=.15) → PointLight`. Pool of **6** (fixtures.js:52), decay 2, no shadows (leaks through pillars). When full it steals the dimmest finite flash.
- **Held light, movable every frame:** `core.holdLight(pos,[r,g,b],cd,dist)`, `moveLight(l,pos,cd)`, `releaseLight(l)`. Cap 3, shared with projectiles and wards. `moveLight` changes `userData.peak`, applied on the next tick; also write `l.intensity` for same-frame response. Color and distance can be written directly.
- If all 6 are held, `flash` steals `pool[0]`. Budget 2 held (sword, left hand) and 4 transient. One EXPLOSION already uses 2 (spells .32 s, vfx .9 s).
- Flash lights reach floor, pillars and enemy (all lit world materials). They **do not light the hands**, because vmScene has its own lights: `vm:hemi`, `vm:key`, `vm:rim`, `vm:tip`. The old viewmodel gets a weak effect only: `sampleAt(eye)` includes the pool, and key intensity is clamped to 1.3-3.2.
- For sword glow on hands, drive `vm:tip` (PointLight, rig space, range 2 m) after `weapons.preRender`, or add one more vm PointLight at boot.
- **Trap:** `vm:tip` is a child of `vm:rig`. Hiding the rig changes the light count and recompiles every lit vm material late. Hide the hand, sleeve and implement meshes instead. The same applies to any group containing a light.
- More pool lights: change `FLASH_POOL`. The count stays fixed at boot, but every lit fragment pays. Whether old-mode pixels stay identical is unverified.
- Nave real lights: chandeliers at z -47 and -83, a shadow-casting spot at (0, ~11.5, -65), altar candles, and a ritual light near z -89 (off at night).
- `setMood('night'|'alarm'|'ritual')` blends with τ 0.9 s; `snapMood()` jumps. `sampleAt(p)` returns ambient, key and direction, allocates, and raycasts per light: call about once a frame.

## 5. `ctx.render.fx` (clamped 0..1 except `exposureBias`)

| Input | Visible result |
|---|---|
| damage | blood-red edges, CA ×2.5 |
| lowHealth | desaturation .62, vignette +.38, pulsing red edge |
| blink | 8-tap radial blur from screen centre (up to 8.5% of the distance), desaturation .25, blue edge, CA ×7 |
| ward | cool tint, flowing blue rim |
| ads | vignette +.22, edge blur up to 7 px beyond 28% of the corner radius |
| flash | +0.18 EV |
| hitFlash | exposure ×3.2 plus 12% white veil |
| exposureBias | ±EV |
| shake | CA ×4 only; it does not move the camera |

- **Who overwrites what each frame:** weapons.preRender sets ads, flash, blink, ward; player sets shake; hud sets damage, lowHealth. The duel must write after them. `hitFlash` and `exposureBias` have no writer and no decay outside shots/tests, so they are free to use, but decay them yourself. `fxOverride` wins over all.
- **Distortions:** `fx.distortions.push({position, radius, strength})` after `vfx.preRender`. 16 on-screen max, circular only; band displacement ≈24% of radius at strength 1, with slight colour dispersion. Skipped when view depth < radius×0.6, so none centred on the camera. They also bend hand pixels.
- `ctx.render.settings` (chroma .0042, vignette .26, exposure 1.4, bloomIntensity .45, sharpen, grain) is read live each frame. `setGrade` takes ~0.1 s: never mid-fight.

**What to add.** Put one `uFxC` vec4 plus focus uniforms in the composite: uniform in pipeline.js, set near :280, defaults in render/index.js, GLSL in `COMPOSITE_FRAG`. Same single program, no count change. Guard with `if (x > 0.)` so the old mode is unchanged.
- **Colour-fringe burst:** no edit needed, spike `settings.chroma` briefly and restore it. It is weighted to the edges (`rr²`); a centred or uniform burst needs the uniform.
- **Radial blur:** exists only inside `blink`, with its tint and desaturation. Add a separate amount and a screen centre.
- **White silhouette:** no enemy mask exists (scene alpha means viewmodel coverage). Cheapest is a flash uniform on the enemy material; enemies already share per-enemy uniforms (`aiDissolve, aiGlowCh, aiDrift`, ai/assets.js:61). Full-screen alternative: `hitFlash`.
- **Aim depth of field:** `ads` blur is screen-radial, not depth-based, and also blurs the sword. Add `focusDist` to the existing 12-tap loop using `tDepth`, and exclude `vmMask`. Blink and ads blur are mutually exclusive (blink wins).

## 6. Programs and late compiles

- 50 programs in nearly every recorded shot, peak 54 (`move_lean_peek`), budget 90; late compiles 0 everywhere. About 36 free.
- `prewarm()` runs `compileAsync` on both scenes (traversing hidden objects too), then renders one full frame. Everything must be **in the scene** before boot prewarm.
- Raw shaders count once overall. Lit materials count once per scene, because light counts differ.
- **Shadow-depth programs** compile only for visible casters in that one rendered frame. A hidden shadow-casting mesh with a new variant (skinned, instanced, alpha-tested) can compile late.
- **Harness blind spot:** `runShot` prewarms again after `setup()`, so `lateProgramCompiles` is measured from there and can hide something missing from the boot prewarm. Also compare `renderer.info.programs.length` just after boot.
- Never create materials, toggle `visible` on lights, or add/remove lights at runtime. Randomness only from `ctx.rng('duel:…')`, so other streams are undisturbed.

## 7. Scene cost (shadow passes included)

Library shots have HUD, viewmodel and enemy off.

| Shot | Calls | Triangles |
|---|---|---|
| env_library_nave | 290 | 2.462 M |
| env_library_gallery | 288 | 2.492 M |
| env_library_dais | 253 | 2.311 M |
| props_library_closeup | 292 | 2.389 M |
| ai_sentinel_closeup (courtyard) | 300 | 2.202 M |
| vfx_shockwave_seq peak (firing range) | 147 | 0.929 M |

- Budget is 450 calls and 2.5 M triangles. Calls are fine; **triangles are nearly exhausted**: about 38k spare in the nave before adding sword, hands or enemy.
- **Best lever:** the moon shadow map redraws the whole castle every frame. Three r187 honours per-light `shadow.autoUpdate=false` (WebGLShadowMap.js:170). In duel mode, freeze `ctx.lighting.moon.shadow` and the escape-passage spot after one render, and restore on exit. Moving objects then lose moon shadows but keep the nave spot's. The saving is unmeasured; lighting NOTES credits the shadow passes with raising totals from 0.6-0.9 M to 1.4-1.7 M.
- Hiding courtyard and cloister meshes is a second option; not checked whether they can be toggled as groups.
- The post pipeline adds 15 calls with the viewmodel on.
