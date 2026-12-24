<!-- 전투 시연 설계용 코드 조사 보고(2026-12-24, 커밋 5ae658f 기준). 읽기 전용 조사 에이전트가 작성. -->
# Tools / harness report: capture, single HTML, video, film strips, measurement

I ran no browser or build. "Est." marks an estimate, "UNVERIFIED" marks something I did not test. Frame costs measured afterwards by the orchestrator (one browser, idle machine, `env_library_nave`): 1280x720 8.6 s, 960x540 7.7 s, 640x360 4.8 s per full frame; viewmodel only 0.24 s / 0.08 s; ticks ~0 ms; with EXT_texture_filter_anisotropic hidden from the page 1.5 s at 640x360, plus MAX_SAMPLES=0 1.0 s; shadow redraw is only ~5 %; the cost is texture sampling in the triplanar world material.

## 1. How it works today

**Boot and modes**
- `src/main.js:13-68` reads `?mode=play|capture|playtest|audio|list` and exposes `window.__wand = {status, metrics, pendingFrame, resume(), game, ctx}`.
- `ctx.mode==='play'` gates DOM input, menus, live audio, the mission and HUD pointer lock. Everything else sets `deterministic=true`.
- **Do not add a `mode=duel`.** The determinism guard in `index.html:9-30` only covers capture/playtest/audio. Make duel an orthogonal param or flag (`?duel=1`, menu button, shot `setup`).

**Clock** (`src/engine/game.js`)
- `tick()` is 1/120 s. `frame(dt, doRender=true)` runs every `preRender`, then renders. Harness modes use exactly 2 ticks per 1/60 s frame.
- There is no time-scale hook. Slow motion must live inside `tick()` or duel code. If it is put in `startLive()`, captures, playtests and the video will not show it.

**Shots** (`src/debug/runner.js`)
- `src/*/shots.js` and `src/*/playtest.js` are globbed, so `src/duel/` is picked up with no edit. A duplicate name throws at boot.
- `runShot` runs setup, `prewarm()`, then N frames. Only `captureFrames` and the last `renderFrames` are drawn.
- Never `await` inside the frame loop. The capture handshake relies on it being synchronous between captures.

**Capture** (`tools/capture.mjs`)
- `captureShots({shots,items,out,jobs,seed,timeout,server})` opens a fresh context per shot, takes a PNG `page.screenshot` (includes the DOM HUD) and polls every 100 ms.
- More than one capture frame also writes `<shot>__sheet.png` (max 4 columns, 640 px cells, no labels).

**Playtest** (`tools/playtest.mjs`)
- Never renders unless `renderEvery>0`. Textures are at 1/8 quality, and HUD compass/minimap drawing is skipped.

**Review** (`tools/review.mjs --item duel --round N --swap 0|1`)
- Works unchanged for shots tagged `items:['duel']`. Keeps rounds N-1 and N, and uses the sheet as the A/B image.

**Audio** (`tools/audio.mjs`)
- One full boot per sound, about 30 s each (WAV timestamps).
- Faster: boot once and call `__wand.ctx.audio.renderOffline(name,{variation})` in a loop. Add `&texq=0.125`.

**Playwright** 1.63.0 is global through `NODE_PATH`. Chromium is 158.

## 2. Measured cost (4 CPUs, SwiftShader, logs mostly contended)

| Item | Value |
|---|---|
| Playtest scenario | 12-18 s, nearly all boot |
| Full suite, 63 scenarios, `--jobs 3` | 9 m 45 s (63/63 pass) |
| Simulation only | 19,472 ticks in 18.5 s vs 900 ticks in 14.8 s: ~0.2 ms/tick, so a 90 s fight fast-forwards in ~2-3 s |
| One capture shot, current build | 40-165 s; library nave 47-133 s |
| 10 post shots | 4 m 33 s wall |
| Extra captured frame (sim + render + PNG + poll) | light scenes 1.0-1.9 s; 2.1-2.3 M triangle scenes 2.8-4.3 s |
| Vite build | 0.8 s (2.5 s including npx) |
| `env_library_nave` | 290 calls, 2.46 M triangles, 50 programs, 24 lights |

Budgets are 450 calls, 2.5 M triangles and 90 programs. **The nave already uses 98 % of the triangle budget**, so duel must hide the courtyard, cloister and unused props. That also speeds up the video. The moon shadow is 4096 px, fitted to the whole castle, and `shadowMap.autoUpdate` is left on.

**Determinism is strong.** `env_library_nave`, `env_library_dais` and `env_courtyard_hero` have identical MD5s across six separate capture runs. Those are 24-frame shots; long-run pixel identity is UNVERIFIED.

## 3. (a) Single HTML file

`dist/` is 1.84 MB main JS, a 67 KB worker, a 0.6 KB fallback chunk and 1.8 KB HTML. One file is about 1.9 MB (gzip ~0.6 MB). There are no external assets, webfonts, `fetch`, `localStorage` or AudioWorklet. CSS is already inline.

**What breaks on file://**
1. `<script type="module" src>` is blocked by CORS. An *inline* module script works.
2. `new Worker(file URL)` throws synchronously inside `runPool` (`src/materials/textures.js:55`). The rejection has no `workerBoot`, so line 124 rethrows and **boot fails instead of falling back**.
3. The fallback's `import('./gen/worker.js')` is a separate chunk that imports the main one. It would also be single-threaded, ~15 s (sum of the COST table).

**Recipe: new `tools/single.mjs`, no src edit**
- Call Vite's JS API `build()`. The duplicate-build lock exists only in the CLI.
- Set `build.rolldownOptions.output.codeSplitting=false` (`inlineDynamicImports` is deprecated).
- Add a `enforce:'pre'` plugin that rewrites `textures.js` to use `import TexWorker from './gen/worker.js?worker&inline'` and `new TexWorker()`. Vite 8.4.3 then emits a Blob worker with a data: URL fallback. The worker is already a self-contained IIFE.
- Make the plugin throw if the source pattern is missing.
- Inline the JS as `<script type="module">`. Use a **function** replacer (the bundle may contain `$&`) and escape `</script` (0 occurrences today).
- Assert the output has no `src=`, `./assets/` or `import(`.
- Test with Playwright `page.goto('file:///…')` until `__wand.status==='running'`, with zero console errors.

**Other file:// points** (browser behaviour from general knowledge, UNVERIFIED here)
- Pointer lock and AudioContext need a click. `hud:start` already does both (`src/hud/index.js:150-156`).
- Chrome rejects re-locking for about 1 s after Esc. The HUD handles this with `lockError`; `input.requestLock()` does not.
- **Ctrl+W closes the tab**, and left Ctrl is bound to `crouchHold`. Use C for slide in duel and do not advertise Ctrl.
- `location.reload()` and `?query` work on file://.

**Menu:** the whole title layer is one click target (`src/hud/menus.js:63`). A "전투 시연" button needs `stopPropagation()` and a new `menuAction` case.

## 4. (b) Fight video

**Rejected or limited**
- MediaRecorder follows wall-clock time, so it is unusable at under 1 fps.
- `canvas.toBlob`, `readPixels` and WebCodecs miss the DOM HUD. WebCodecs also needs a muxer. Encoding is not the bottleneck; rendering is.

**Recommended: new `tools/record.mjs`**
1. Build once and pass `{dist}` to `buildAndServe`, or share its URL.
2. Launch K browsers on `?mode=capture&shot=duel_fight` (`frames:1, captureFrames:[0]`, scripted player). At status `capture` the runner is parked, and the tool can drive `__wand.game.tick()/frame()` itself. The input script stays installed. **No engine hook is needed.**
3. Each browser fast-forwards from tick 0 with `frame(1/60,false)`, then renders its own segment. This is the path every existing shot uses.
4. Per frame: one `page.evaluate` (2 ticks + frame), then a JPEG screenshot at quality ~92. This drops the 100 ms poll.
5. Pipe JPEGs to `ffmpeg -f image2pipe -c:v mjpeg -framerate 60 -i -`, one file per segment. Join, then do one final libx264 pass, which avoids concat timestamp problems.
6. Overlap neighbours by one frame and check it with `diffPng`. Also compare tick, player position and enemy health.

Use the same viewport and texture quality in every segment. `?scale=` is ignored in capture mode, so change the viewport to lower resolution. The HUD scales down to 0.5.

**ffmpeg 6.1.1** has libx264, aac, libopus, libvpx, libvpx-vp9 and the `tile`, `drawtext`, `select` and `loudnorm` filters. Use H.264 yuv420p + AAC in MP4. 58 GB of disk is free.

**Wall time (est., 75 s fight)**

| Output | Frames | at 1.5 s/frame | at 3 s/frame |
|---|---|---|---|
| 60 fps | 4,500 | 1.9 h | 3.8 h |
| 30 fps | 2,250 | 0.9 h | 1.9 h |

- SwiftShader is multi-threaded, so expect 2-3 browsers to give well under a linear speed-up. Measure K=1, 2, 3 on 20 frames first.
- 960×540 has 56 % of the pixels.
- Background commands stop at 2 h at most, so **make segments resumable** (skip finished files). Use ~5 s segments, with drafts at 854×480 and 30 fps.
- Browser slots are machine-wide (`WAND_BROWSERS`, default 6). Avoid running other captures at the same time.

**Audio track (needs a hook)**
- No engine exists outside play mode. `director.cue()` (`src/audio/director.js:104`) only counts, and `stats.recent` keeps 64 entries with name and time.
- Smallest hook: in `cue()`, if `this.tape` is set, push `{t, name, opts}` with positions cloned. Return a handle whose `stop()` is also recorded, because loops currently get `null`. Also log the listener pose per frame.
- Mix in one `OfflineAudioContext(2, 48000*T, 48000)` from `renderOffline` buffers. Follow `AudioEngine._start` (gain, panner, send) and `BUS_LEVELS` (sfx −1, music −9, ambience −4, ui −3 dB).
- `AudioEngine` hard-codes `new AudioContext`, so it cannot be reused offline without an injected context.
- Cue times are on the engine clock, so sync is exact by construction. If live slow motion bends pitch, record the pitch in `opts`.

## 5. (c) Film strips
- Works now: consecutive `captureFrames:[30,31,…,53]`. 24 frames cost ~25-100 s plus boot and give a 4×6 sheet of about 2578×2190.
- Better: record one reel covering every attack and flourish, then cut strips per move, e.g. `ffmpeg -ss T -i reel.mp4 -vf "drawtext=…%{n},scale=426:-1,tile=6x4" -frames:v 1`. This costs no extra render.
- Label cells with frame number and ms since the press. Existing sheets have none, so critics cannot judge timing from them.
- For hands and blade, add a cropped strip as well as the full frame.

## 6. (d) Measuring latency, time-to-hit and speed
- **Resolution** is 8.33 ms per tick. Input pressed on tick N is visible to `update` on tick N. "Next frame" means a pose change within 2 ticks.
- **Latency:** on the press tick store hand and blade bone transforms, then compare in `until(ctx,t)`, which runs after each tick. `preRender` runs every 2 ticks even without drawing. Compare against a no-press control run, because idle sway also moves the hand.
- **Time-to-hit:** (first `combat:damage` tick − press tick) × 8.33 ms. The 0.1 s target is ≤ 12 ticks. Test at several distances and while sprinting.
- **Events:** use `ctx.events.on` with a closure, as in `src/player/playtest.js:14-18`. `trace` logs only type and tick, max 400.
- **Speed:** `ctx.player.moveSpeed`, as in `move_speeds`. Current sprint is 6.6 m/s and slide entry is capped at 9.2 (`src/player/tuning.js`). The old-mode test asserts 6.6 ±0.15, so 8.5 must be a duel-only override.
- **Real input path:** in playtest mode with no script, set `ctx.input.raw.fire=true` and `pendingPress.fire=true`. Wall-clock latency on SwiftShader is meaningless; say so in the report to the user.
- **Hit-stop:** log enemy and blade speed per tick, plus camera yaw while `s.look()` is applied, to prove the view does not freeze.

## 7. Traps
- **New input actions** must be added to `ACTIONS` and `DEFAULT_BINDINGS` (`src/engine/input.js:5-24`). Otherwise `s.hold('x')` and `s.tap('x')` are silently ignored.
- **`lateProgramCompiles: 0` can hide live hitches.** `runShot` prewarms again after `setup`, so anything created there passes. Add a duel playtest that records `renderer.info.programs.length` after boot, renders through the whole fight and requires no increase (pattern: `src/render/playtest.js:52,126`).
- **Parallel CLI builds** from one checkout can fail with "Found another Vite build process". Build once and share.
- **Playtest visuals** use low-quality textures. Never judge looks from them.
- **CSS animation** is disabled in capture and banned by R6.

## 8. Smallest hooks
1. `input.js`: duel actions and bindings.
2. `menus.js` / `hud/index.js`: title button and action.
3. `director.js`: `tape` in `cue()`.
4. `capture.mjs` / `png.mjs`: optional sheet columns, crop and labels (skip if strips come from the reel).
5. New `tools/single.mjs` and `tools/record.mjs`.
