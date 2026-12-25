<!-- 전투 시연 설계용 코드 조사 보고(2026-12-24, 커밋 5ae658f 기준). 읽기 전용 조사 에이전트가 작성. -->
# Library nave and props: reader report for the duel mode

Everything below was read in code. Items marked **[measured]** come from a Node harness on a scratch copy, using the real world, nav, physics and bake code with stub materials. No browser was run. Units are metres, Y-up; yaw 0 = −Z (north), yaw π = south. Paths are under `/home/user/yemo_plan/wand-fps/src/`.

## 1. Nave geometry (`world/layout.js:27-41`, `world/regions/library.js`)

**Floor**
- y = **0.6** (`FL.lib`), flat, two box colliders (library.js:45-46).
- Nave is z −44 (south wall) to −92 (apse chord), 8 bays of 6 m.
- Pier lines are at z = −44−6k. Bay centres are at z = −47, −53, −59, −65, −71, −77, −83, −89.

**Piers**
- 14 solid piers at (±8.2, z = −50, −56, −62, −68, −74, −80, −86).
- Collider is a square box of half-width 0.62, y 0.6–4.0 (library.js:209), so the clear width at piers is x ±7.58 (**[measured]** by ray).
- The visible plinth reaches about r 0.82 and the capital about r 0.97, so both stick out of the collider. Use **|x| ≤ 7.3** for play.
- The half-piers at z −44 and −92 have **no collider** (lines 207-212).

**Arcade and vault**
- Openings between piers are 4.76 m wide. The arches visually rise to 6.4.
- A solid collider band fills y 4.0–7.0 along the whole arcade (line 222), so shots above y 4 "through" an arch hit an invisible slab.
- The vault (y 20–26) has **no collider**: upward rays return null **[measured]**. Limit projectile lifetime.

**Aisles, galleries, stairs**
- Aisles span |x| 8.65–15.4.
- Gallery floor is y 7.0; its rail collider is 1.05 m high, on the arcade line at |x| 8.05–8.35.
- Stairs are at |x| 13–15.4, z −70.4 to −80.

**North end**
- Dais centre (0, −92.6), step radii 4.6 / 4.05 / 3.5 / 2.95, 0.3 m each, top y 1.8, first step at z ≈ −88.
- The orrery stands on the dais.

**Doors** (`world/doors.js`; both closed by default)
- `library_main`: (0, 0.6, −43), 3.4 m wide.
- `library_west`: x −16.3, z −59, in the west aisle.
- API: `ctx.world.doors.<id>.setOpen(v, instant)`.

## 2. Nave props (library.js:393-483)

| Prop | Position | Collider |
|---|---|---|
| 10 long tables | (±3.8, z −53/−59/−65/−71/−77), 1.1 × 4.0, long axis z | box, h 0.82 |
| 40 chairs | table x ±0.95, z ±1.2 | 0.5 × 0.46, h 0.46, **no navBlock** |
| 5 rugs | (0, same z), 3 × 5 | none |
| 10 candle sets, 5 book piles | on the tables | none |
| Grand lectern | (0, −84.8) | ±0.62, h 1.4 |
| 2 candelabra | (±3.1, −88) | ±0.3 |
| 7 chandeliers | (0, 12.6, bays 0–6) | none |
| 14 sconces | pier faces, y 3.3 | none |
| 8 banners | gallery front | none |

**Effect on movement**
- With furniture, the free lane is only |x| < ~2.5.
- The step limit is 0.45, so chairs (0.46) stop the player.
- Tables are 1.1 deep and the vault limit is 1.0 (`player/tuning.js`), so they cannot be vaulted, only mantled.
- For 8.5 m/s sprint, slide and dash: remove tables, chairs, table candles, book piles and lectern. Rugs are harmless.

**Aisle props** (outside the arena): double shelves |x| 11.5–15.4 at pier lines k = 1, 2, 3, 6, 7; desks at |x| 12.9; low shelves; globes.

## 3. Recommended arena

- **x ∈ [−7.3, 7.3], z ∈ [−84, −45]: 14.6 × 39 m**, floor y 0.6.
- **[measured]** World colliders alone block 0 of 2291 standing-capsule samples over x ±7, z −45…−84.
- Suggested starts (mine, not existing spawns): player (0, 0.6, −50) yaw 0, facing the apse; sentinel (0, 0.6, −72) yaw π.

**Closing it**
- No existing walls do this. Add `ctx.physics.addBox(min, max, 'stone')` in the arcade openings plus a north wall at z ≈ −84.5.
- The south wall and closed door already seal that end.
- Rays and projectiles hit these boxes too. Pass `{ignoreStatic: wallsArray}` to `raycast` (`physics/index.js:522`; I confirmed the option only for the static filter). `moveCapsule` has no ignore option.
- Boxes placed in the pier line leave the real pier colliders hittable.

## 4. Hiding props only in duel mode

**Why runtime hiding is unsuitable**
- Props are not individual objects. `props/index.js` `stamp()` merges them into one mesh per (zone, material, cast): `props:library:<mat>[:cast]`. Tables, chairs and shelves share meshes.
- Books are 2 InstancedMeshes per zone. All flames are one InstancedMesh, `props:fx`.
- `place()` returns an empty marker, not the prop.
- **Trap:** `props.preRender` rewrites `.visible` on every culled mesh each frame (index.js:443), so setting it from duel code is undone.
- Table candles are also baked into the light grid and halos, which cannot be undone after boot.

**Smallest hook: filter at boot, in `world/index.js`**
- Place it after `buildScriptorium(W)` (~line 82) and before `defineMeta`/`buildNav`.
- `if (duel) filterDuel({lightAnchors, propAnchors, navBlocks})`, a pure function in `src/duel/`, splicing the arrays in place.
- This removes meshes, colliders, flames, halos, baked light, nav obstacles and cover points together.
- **[measured]** It works: the nav path (0,−50) → (6,−80) becomes a straight line.
- Predicate I tested: |x| < 7, −86 < z < −44, y < 2, type ≠ `sconce_torch`; for lights, type `candles` only. It also removes the rugs.

**Traps**
- Filter **after** authoring; do not skip `W.prop()` calls. Ids come from a counter shared by lights and props, and they seed each prop's RNG.
- Filter by type and position, not id. The unmerged branch `wt/architecture-r1` adds sconces and statues to the apse. It also replaces the checker floor with inlays 6–12 mm proud (z-fight risk for cracks and decals) and adds bench colliders. Nave dimensions are unchanged.

**Mode flag**
- Systems are created before the title menu shows, so the flag must exist at boot: `ctx.params.get('duel')`.
- "전투 시연" in the title should navigate to `?duel=1`. The HUD already uses `location.reload()` for restart (`hud/index.js`). This costs a second boot; behaviour under `file://` is unverified.
- `tools/capture.mjs:31` and `tools/playtest.mjs:25` pass only the shot/scenario name and seed. Either extend them, or also switch duel mode on when the name starts with `duel_`.

## 5. Skipping the other regions

All regions are always built. In the same hook, wrap `buildCourtyard`, `buildGate`, `buildCloister` and `buildScriptorium` in `if (!duel)`. World, nav, meta and cover all still build. **[measured in Node]**

| | Full | Library only + filter |
|---|---|---|
| World triangles | 435,945 | 186,313 |
| World meshes (excl. doors) | 62 | 16 |
| World colliders | 422 | 134 |
| Nav nodes | 1764 | 744 |
| Prop anchors | 337 | 126 |
| Light anchors | 166 | 102 |
| World build | 335 ms | 229 ms |
| Light bake (CPU) | ~1.72 s | ~1.50 s |

- Missing hero-light anchors are handled: the light stays at intensity 0, so the **light count is unchanged** (`lighting/index.js:234`). A full browser boot without these regions is **unverified**.
- Alternative: set `visible=false` on `ctx.world.root` children by `userData.region` (`court|gate|cloister|script`). Nothing resets world meshes.
- Why it matters: the moon shadow map covers the whole castle and redraws every frame. Cloister and garth props are also not in the interior-hide list, so they still draw from the nave within 46 m.
- Existing `env_library_nave` capture: **290 draw calls, 2.46M triangles, 50 programs, lateProgramCompiles 0**. The triangle budget is 2.5M, so there is almost no room unless this is trimmed.

**Boot cost drivers**
- World build and bake are small.
- Texture generation dominates: `materials/NOTES.md` says ~4.3–4.5 s with 4 workers, later +5 s single-threaded.
- Shader compilation adds to that; I did not measure it.
- Skipping regions saves frame cost more than boot time.

## 6. Lights in the nave

- **Real lights:** 20 fixed in total.
  - Point lights at chandeliers (0, 12.25, −47) and (0, 12.25, −83).
  - One merged candelabra light near the dais.
  - A shadow spot at (0, ~11.15, −65) pointing down, half-angle 64°, 1024 map. It covers about z −43 to −87, so enemy and pier shadows work across the arena.
  - The ritual light (0, 2.7, −89.4), blue, off at night.
  - The moon, with shafts through the west clerestory.
- **Baked only:** the other 4 chandeliers, sconces and candles (static irradiance grid applied to all lit materials).
- **Dynamic light:** only `ctx.lighting.flash(pos, color, intensity, distance, duration)`.
  - Pool of **6** shadowless points, shared with old VFX.
  - With duration ≥ 1e8 it stays on until you change it; move `light.position` yourself. One for the blade leaves 5.
- Never add lights after boot. If duel mode needs its own, create them during `create()`.
- Moods: `setMood('night'|'alarm'|'ritual')`, `snapMood()`.

## 7. Spawns, cameras, zones, nav

- **Spawns** (`ctx.world.spawns`): `library_main_inside` (0, 0.6, −47, yaw 0); `player_defend` (0, 0.6, −84, π); `library_dais` (0, 1.8, −90.2, π).
- **Cameras**, eye position (`ctx.world.cameras`):
  - `library_nave` (0, 2.25, −46.6), yaw 0, pitch 0.16
  - `library_dais` (−3.2, 2.25, −79.5), yaw −0.24
  - `library_gallery` (−9.2, 8.65, −53.4)
- **Zone** `library` has reverb `hall`. `ZONE_ENTER` and `TRIGGER_ENTER` still fire and the HUD listens to zone changes; suppress the banner if unwanted.
- **Nav:** 1.5 m grid, agent radius 0.38. The existing sentinel is radius 0.5, height 2.4 (`ai/tuning.js`), so smoothed paths can clip corners.
  - In an empty arena, steer directly and use `nav.clear(a, b, 0.55)` for piers.
  - Nav obstacles are fixed at build; there is no removal API.

## 8. Stage 3 destruction

**Piers**
- Merged into `world:stone_column|library` and `world:stone_trim|library`. Each pier's collider is separate: a `ctx.world.solids` record with `cover:'high'`, `zone:'library'`, `max[1]===4`, and `.collider` for `physics.setEnabled` or `removeStatic`.
- Visual hook option A: at library.js:208 use a separate `mesh.setRegion()` per destructible pier. This gives its own meshes but adds draws in every shadow pass.
- Option B (cheaper, untested): record each pier's index range at stamp time and zero it on destruction.
- Piers carry the arcade above y 4, so swap to a broken stump or outer shell; do not remove them whole.

**Tables**
- Filtered out by the hook, so duel code can own them.
- `ctx.props.create('reading_desk', {length:4, width:1.1, long:true}, {seed})` returns a standalone Group. Register it with `ctx.physics.addObjectColliders(group)`.
- It uses world-space triplanar materials, so textures slide if the object moves. Moving pieces need `ctx.materials.variant(name, {space:'object'})`.
- Create all intact and broken pieces at boot, before `render.prewarm()`. Use a small number or InstancedMesh.

**General rules**
- `renderer.compile` visits hidden meshes too, but shadow-depth programs only compile for objects actually drawn in the prewarm frame. Keep new alpha-tested or instanced casters visible during prewarm.
- Use `ctx.rng('duel:…')` at runtime, `rngFor(key)` for generation, and `ctx.time` only.
