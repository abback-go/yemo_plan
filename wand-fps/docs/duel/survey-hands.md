<!-- 전투 시연 설계용 코드 조사 보고(2026-12-24, 커밋 5ae658f 기준). 읽기 전용 조사 에이전트가 작성. -->
# Report: hands / viewmodel (paths relative to /home/user/yemo_plan/wand-fps/src; line numbers = main tree)

Checked by reading the code, plus read-only node runs that imported hands.js and textures.js. I ran no browser, build or playtest. Items marked (U) are unverified.

## Verdict
- **Reuse:** hand rig, grip solver, glove, `geo.js`, `SpriteBatch`. Drive them from new code in `src/duel/`.
- **Do not extend `createViewmodel`.** Its CFG, state and `frame()` are hard-wired to 3 implements.
- **Merge grip2 first.** It is the better hand base, but not a 9/10 hand.

## Hand rig (weapons/hands.js, anatomy.js)
`buildHand(side:'right'|'left', material)` (:391) → `{mesh, root, cuff, bones[], setPose(pose), pose, side, sign, tips[5]}`.
- It makes one `SkinnedMesh`, so one draw call per hand. It is callable from any module, any number of times; the rest model is cached.
- **Hand frame** (= `mesh` transform): metres, wrist joint at origin, fingers −Z, back of hand +Y, thumb −X on the right hand and +X on the left. The left hand is real mirrored geometry with shared pose values.
- **19 bones**, named `side:name`: wrist, cuff, metaRing, metaPinky, `{index,middle,ring,pinky}0-2`, `thumb0-2`. Grip2 adds 15 helper bones (34 total), driven inside `setPose`.
- **Pose:** `{f:[[mcp,pip,dip,spread]×4], t:[flex0,yaw,roll,flex1,flex2], c:cup}`, radians, flexion positive toward the palm.
- **Solver limits:** MCP 1.62–1.8, PIP 1.92, DIP 1.4. `setPose` itself does not clamp.
- `POSES` (:44) has relaxed, flat, cast, claw, cup, ember, fist, release, plant and others. Use `lerpPose(a,b,t,out)` and `copyPose`.
- `setPose` costs about 2 µs (grip2 about 4 µs), so arbitrary per-frame poses are fine.
- **There is no wrist joint and no forearm mesh.**
  - Wrist motion means rotating `hand.mesh`; the gauntlet follows through `hand.cuff.quaternion`.
  - `placeArm` (viewmodel.js:789, private closure) bends the cuff toward an elbow hint, view space (±0.34, −0.52, 0.12), max 0.75 rad. It hangs the sleeve 5 cm behind the wrist. Copy its ~25 lines.
- `buildSleeve(side, material)` (:809): 0.44 m long, hem bounding box about 16×17 cm. That is too wide for the ring sight. Scale x/y in your own `placeArm`, or add an optional `opts` radius (hook).

## Grip solver
`solveGrip({rc, dir, through:[x,z], cup, seat, thumb:{pref,win,…}})` (:611) → `{pose, axis, point, rc, fit}`.
- Hand space, RIGHT hand only; use `mirrorGrip(g)` for the left. `dir` points toward the blade tip.
- Deterministic, 30–200 ms per solve in node: **boot only**.
- `measureGrip(hand, C, d, rc)` (:763) returns penetration and gaps in mm. The existing test limits are pen ≤1.5 and gap ≤2.0 (playtest.js:286).

**Solves I ran at rc 9 mm** (`oblique(deg)=[-cos,0.08,-sin]`):

| Hand | Settings | Result |
|---|---|---|
| grip2 | oblique 35°, through [0,−0.063], cup 0.25, grip2 firefly `thumb` spec (wrap) | best: every digit touches, pen ≤0.75 mm |
| grip2 | same, 25° | middle finger gap 2.2 mm: fails |
| grip2 | same, 45° | passes, pen 1.27 mm |
| main | oblique 10–55°, old thumb spec | all pass |

**Hilt sizing** (grip2, 35° case, origin = grip point, + toward tip):
- Digits span −29…+66 mm along the axis, within 46 mm radius. Knuckles reach 49 mm.
- So a knuckle ring needs ≥ ~52 mm inner radius, and the guard plate should start ≥ ~+65 mm.

**Reverse grip:** do not solve with `dir` negated, because the thumb cost pushes toward `dir`. Reuse the same pose and flip the sword 180° in the hand. This works because the handle is a cylinder.

**Attachment:** in the old rig the hand is a child of the implement (`handInImpl`, viewmodel.js:248, private). For toss-and-catch and grip flips, make hand and sword siblings, with a `swordInHand` matrix built from `axis`/`point` and a detach weight. In-between finger poses are not contact-solved.

## Viewmodel scene, camera, order
- `ctx.render.viewmodel = {scene, camera}`. The camera is created with near 0.01, far 20 (render/index.js:35). Old vertical FOV is 56 hip, 46–52 ADS. World camera is 72 vertical × `player.fovScale`.
- `vmCam` copies the world camera transform each frame. `rig` sits on it, so children are authored in view space (m, −Z forward).
- The viewmodel is drawn after the world with depth cleared, in the same HDR MSAA target.
  - **The blade never hides behind or inside the enemy.** A thrust will look pasted on top. Possible fix: fade or discard in the blade shader against `ctx.render.sceneDepth` {texture, near, far, width, height} (U).
  - Tethers, trails and lances that must wrap or be occluded belong in the WORLD scene. Hands always cover them.
- **View→world mapping** (`viewToWorld`, :442, private): `k = tan(worldFov/2)/tan(vmFov/2)` (1.37 at 72/56); `world = cam.matrixWorld · (x·k, y·k, z)`. Reimplement it for blade tip, blade base and left palm (the old palm point is hand-local (0,−0.025,−0.06)). Old anchors are written in `preRender`, so tick code reads last frame's values.
- **Update order:** `tick()` runs all `update(1/120)`, then `frame()` runs `preRender(frameDt)` in SYSTEMS order. The player sets the camera in its `preRender`, so duel must come after `player`. Placing it after `weapons` also gives access to its materials.

## Motion layering (old frame(), :478)
- Pivot = hip/ADS lerp + sprint/slide/mantle/dash/equip/reload offsets → exponential smoothing (rate 30/s, 60 in ADS) → kick springs (k 220–300, ζ 0.5–0.62).
- Body = look sway + breathing + bob + landing. Pose evaluation is analytic from `ctx.time.t`.
- **Reuse the pattern, not the code.** Rate 30 moves only ~39% per 60 Hz frame, so attack curves must bypass it to react on the next frame.
- `ctx.time` has no time scale. Hit-stop and slow motion need a duel-owned pose clock; leave the look/camera path unscaled.

## Lighting the viewmodel
- 4 fixed lights: `vm:hemi`, `vm:key`, `vm:rim` (scene children) and `vm:tip` (PointLight, range 2 m, child of `rig`).
- `lights()` (:817) sets them from `ctx.lighting.sampleAt(eye)`, with an ambient floor and key clamped to 1.3–3.2. `sampleAt` includes the 6-light `lighting.flash()` pool, but a flash changes the key only when fire-type light (which includes the pool) outweighs moonlight.
- The baked grid is off for the viewmodel; `ctx.lighting.setViewmodelGrid(true)` enables it.
- World flashes light the floor, pillars and enemy, not the hands. For magic on the hands, reuse `vm:tip` for the blade and add one left-palm PointLight at boot (intensity 0 when idle).
- Reflections: `vmScene.environment`, a procedural PMREM set in `weapons.start()`, intensity 0.85.

## Materials (`ctx.weapons.viewmodel.materials`, available after weapons is created)
- glove, sleeve, silver, brass, steel, wrap, ebony, crystalGold/Blue/Ice, lens (transparent), reticle (additive). Reusing them adds no program.
- `silver` is 256² with a generic scroll engraved everywhere and tarnish: fine for a small-tile guard, wrong for a clean blade.
- `buildSet`, `paintMetal`, `fbm` and `makeMaterials` are private. Smallest hook: add `export` to the first three (textures.js:45, 143, 27). Then paint a blade set: low engraving, fuller, rune emissive mask.
- **Runes:** use one emissive material with a boot-compiled `uCharge`/colour uniform. The old pips cost one draw call and one material clone each.
- **Guard:** `geo.js` exports `lathe`, `torusArc`, `crystalGeo`, `merge`, `place`, `faceted`. The staff sight (implements.js, `buildStaff`) is a working ring-sight example. `lathe` tiles in metres (`uTile`/`vTile`). There is no blade-section builder; write one.
- **Glows:** `SpriteBatch` + `spriteMaterial` (spells/sprites.js), one draw call per batch, 8 rune glyphs. Additive sprites in the vm scene probably raise the alpha coverage mask, which suppresses AO behind them (U).

## Cost
| Item | Vertices | Triangles | Draw calls |
|---|---|---|---|
| Hand, main | 12,960 | 24,372 | 1 |
| Hand, grip2 | 13,052 | 24,548 | 1 |
| Sleeve | 6,480 | 2,160 | 1 |
| Wand | – | 13,656 | 12 |

Two arms are about 53k triangles and 4 calls. Budget: 450 calls, 2.5M triangles, 90 programs. Existing grip2 metrics show 50 programs and `lateProgramCompiles` 0.

## Traps when switching modes
1. `ctx.weapons.disabled = true` stops its `update` and `preRender` (engine/game.js:84,97) with no edit. Everything it writes then freezes: `player.fovScale/speedScale/viewPunch`, `render.fx.ads/flash/blink/ward`, `weapons.ads/spread` (read by player and hud), `vmCam` pose/FOV and vm lights. Duel must own or reset all of them.
2. **Never set the old `rig.visible=false`.** It contains `vm:tip`; hiding it changes the point-light count and recompiles every lit vm material. Hide `vm:body` and the two `vm:sleeve:*` meshes.
3. `vm:sprites` sits directly in the vm scene and keeps its last draw range. Hide it by name.
4. The old `frame()` sets hand and sleeve visibility every frame.
5. `prewarm()` compiles invisible meshes, but only gathers visible lights. Add all duel meshes, materials and lights in `create`/`start`, and keep the lights visible.
6. A separate duel viewmodel scene would need edits in render (closed-over `vmScene`), prewarm and lighting's `hookScenes`. Use the existing scene.
7. `fx.ads` applies peripheral blur to the whole image, including hands and hilt.
8. Use only `ctx.time`, `ctx.rng('duel:…')`, `rngFor`. Textures are quarter size in playtest mode.

## grip2 worktree
**State:** 7 files, uncommitted, +292/−109. It loads in node, and its base is still current for `weapons/`; `git apply --check` onto main passes. The code looks finished. Its NOTES has no grip2 verification section, and I found no playtest result for it. Captures exist in shots/weapons/tmp-weapons-grip2.

**Adds:**
- Joint helper bones, new finger/thumb profiles, taller knuckles, longer thumb.
- Solver thumb `wrap` mode.
- 1536² rougher glove with wear and creases.
- Staff ADS hand slide, sprint/throw framing, 11-frame close-up shot.

**Merging changes the old mode's look** (glove, wand sprint, throw, staff wrap). It also raises viewmodel texture generation from 2.1 s to 3.2 s (node). With its own specs, my measurement of the three old static grips stays inside test limits, but the staff left thumb is at 1.45 of 1.5 mm. The old thumb spec at wand radius now fails (1.98 mm), so use `wrap`. **Run the full playtest suite before committing.**

**The 12 defects in grip.json, judged from code and the captures I opened:**

| Defect | Status |
|---|---|
| Metallic grain, wear and creases, grey palm, missing sprint/throw frames | addressed |
| Mitten back of hand, hose-bent index | clearly improved |
| Pill fingers | partial: still straight tubes in the front view (f035) |
| Thumb gap, thumb not over fingers | partial: thumb tip hangs below the fist; slits between fingers show |
| Staff ADS right hand | changed in code; no ADS capture, unconfirmed |
| Straight open fingers | partial: `claw` still tube-like, per its NOTES |
| Wand idle thumb/roll | not addressed |

**Extra defect:** NOTES says the star-shaped grain at fingertips is gone, but f063 still shows it on the thumb and fingertip. This matters because the bare left hand will be prominent.

## Smallest hook list
1. Merge grip2 after playtests.
2. `export` on `buildSet`, `paintMetal`, `fbm` (textures.js).
3. Optional `opts` on `buildSleeve` for a slim sleeve.
4. Optional `export` on `handInImpl` and `quatFromBasis` (viewmodel.js), or copy them.
5. One SYSTEMS entry for duel after `weapons`.
