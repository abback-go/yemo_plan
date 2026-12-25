#!/usr/bin/env node
// Deterministic video of a clip or a shot. Every engine frame (1/60 s) is simulated,
// the wanted ones are drawn, so the result does not depend on how slow this machine is.
//   node tools/record.mjs --clip duel_fight --fast --fps 30 --size 640x360 --jobs 2 --out DIR/fight.mp4
//
// Several browsers share the work: each simulates from tick 0 (fast, nothing is drawn)
// and draws the next free chunk of frames. Frames are kept in <out>.work/, so an
// interrupted run continues where it stopped when the same command is given again.
// See tools/README.md.
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { build, buildAndServe } from './lib/server.mjs';
import { launch, parseSize, VIEWPORT, FAST_VIEWPORT } from './lib/browser.mjs';
import { readPng, writePng, diffPng } from './lib/png.mjs';
import { ffmpeg, h264 } from './lib/ffmpeg.mjs';
import { parseArgs, mkdirp, SHOTS_ROOT } from './lib/env.mjs';
import { fetchClips, selectClips, ClipPage } from './lib/clips.mjs';
import { stripSheets } from './lib/sheet.mjs';

const HELP = `결정론 녹화 — node tools/record.mjs --clip 이름 | --shot 이름 [옵션] --out 파일.mp4
  --fps 30|60 (기본 60)   --size WxH (기본 1280x720)   --fast   --from 초 --to 초   --jobs N (기본 2)
  --wav 파일 (소리 합치기: 0초 = 동작 시작)   --sheet 0.25 (이 간격으로 시각을 새긴 대조표)   --crf 17   --quality 93 (JPEG)
  --vm --stage --cam … --no-hud (strip.mjs와 같음)   --seed N
  --resume (저장된 빌드로 이어서)   --fresh (처음부터)   --keep (프레임 보관)   --chunk N (한 번에 맡는 프레임, 기본은 자동 10~60)`;

const fpad = (k) => `f${String(k).padStart(6, '0')}.jpg`;
const save = (file, buf) => { fs.writeFileSync(file + '.part', buf); fs.renameSync(file + '.part', file); };
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

function hashDir(dir) {
  const h = crypto.createHash('sha1');
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { h.update(path.relative(dir, p)); h.update(fs.readFileSync(p)); } } };
  walk(dir);
  return h.digest('hex').slice(0, 16);
}

/** What must be equal for two pages to be in the same simulated moment. */
const stateOf = (r) => JSON.stringify([r.t, r.player, r.foe, r.cam, r.act]);

export async function record(o) {
  const out = path.resolve(o.out), work = `${out}.work`, frames = path.join(work, 'frames');
  const t0 = Date.now(), say = (s) => { if (!o.quiet) console.log(s); };
  const dist0 = path.join(work, 'dist'), planFile = path.join(work, 'plan.json');
  const viewport = o.viewport || (o.fast ? FAST_VIEWPORT : VIEWPORT);
  if (o.fresh) fs.rmSync(work, { recursive: true, force: true });
  // ---- build, and decide whether earlier frames belong to the same picture
  const old = readJson(planFile);
  let dist = null;
  if (!(o.resume && old && fs.existsSync(dist0))) dist = build();
  const plan = { clip: o.clip, size: [viewport.width, viewport.height], fast: !!o.fast, view: [!!o.vm, o.stage ?? null, o.cam || null, o.hud !== false], seed: o.seed || 1, quality: o.quality || 93, build: hashDir(dist || dist0) };
  const same = old && JSON.stringify(old) === JSON.stringify(plan);
  if (!same) {
    if (old) say(`     ${o.resume ? 'different options' : 'the game or the options changed'}: starting over`);
    if (o.resume && old && !dist) { dist = path.join(path.dirname(work), `.${path.basename(work)}-dist-${process.pid}`); fs.cpSync(dist0, dist, { recursive: true }); }
    fs.rmSync(work, { recursive: true, force: true });
    mkdirp(frames); fs.cpSync(dist, dist0, { recursive: true });
    fs.writeFileSync(planFile, JSON.stringify(plan));
  }
  if (dist) fs.rmSync(dist, { recursive: true, force: true });
  mkdirp(frames);
  const srv = await buildAndServe({ dist: dist0 }), first = await launch();
  const step = 60 / (o.fps || 60);
  if (!Number.isInteger(step)) throw new Error('--fps must divide 60 (60, 30, 20, 15 …)');
  try {
    const [clip] = selectClips(await fetchClips(first, srv.url), [o.clip]);
    const opts = { vm: o.vm, stage: o.stage, cam: o.cam, hud: o.hud };
    const open = (br, light) => ClipPage.open(br, srv.url, light
      ? { duel: clip.duel, fast: true, viewport: { width: 320, height: 180 }, texq: 0.125, seed: plan.seed }
      : { duel: clip.duel, fast: o.fast, viewport, texq: o.vm || o.stage ? 0.125 : null, seed: plan.seed });
    // ---- scout: the whole clip without drawing gives its real length, the timeline and a reference state per frame
    const scoutFile = path.join(work, 'scout.json');
    let scout = readJson(scoutFile);
    if (!scout) {
      const cp = await open(first, true);
      await cp.start(clip.name, { ...opts, vm: true, stage: false });
      const total = Math.ceil((clip.pressTick + clip.ms * 0.12) / 2), t = Date.now();
      const recs = await cp.step(total, false);
      scout = { frames: recs.length, ended: cp.ended, simMs: Date.now() - t, recs, timeline: await cp.timeline() };
      await cp.close();
      save(scoutFile, JSON.stringify(scout));
      say(`     simulated ${(scout.frames / 60).toFixed(2)} s of ${clip.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (boot ${(cp.bootMs / 1000).toFixed(1)} s)${scout.ended ? '' : clip.open ? ' — until() never became true: the full length is recorded' : ''}`);
    }
    // ---- what is still missing
    const k0 = Math.max(0, Math.round((o.from || 0) * 60)), k1 = Math.min(scout.frames, o.to != null ? Math.round(o.to * 60) : scout.frames) - 1;
    const all = []; for (let k = Math.ceil(k0 / step) * step; k <= k1; k += step) all.push(k);
    if (!all.length) throw new Error(`nothing to record between ${o.from || 0} and ${o.to ?? scout.frames / 60} s (length ${(scout.frames / 60).toFixed(2)} s)`);
    const has = (k) => fs.existsSync(path.join(frames, fpad(k)));
    const wantJobs = Math.max(1, o.jobs || 2), CH = o.chunk || Math.max(10, Math.min(60, Math.ceil(all.length / (wantJobs * 3)))), chunks = [];
    for (let i = 0; i < all.length; i += CH) { const ks = all.slice(i, i + CH), todo = ks.filter((k) => !has(k)); if (todo.length) chunks.push({ todo, next: all[i + CH] ?? null }); }
    const need = chunks.reduce((a, c) => a + c.todo.length, 0);
    say(`     ${all.length} frames (${(all.length * step / 60).toFixed(2)} s at ${60 / step} fps, ${viewport.width}x${viewport.height}${o.fast ? ' fast' : ''}), ${all.length - need} already there`);
    let done = 0, late = 0, seams = 0, drift = null, lastSay = Date.now(), tDraw = null;
    const seamFiles = [];
    const queue = chunks.slice(), jobs = Math.max(1, Math.min(wantJobs, queue.length));
    const worker = async (_, w) => {
      const br = w ? await launch({ extra: () => queue.length > 0 }) : first;
      if (!br) return;
      let cp = null, fails = 0;
      try {
        while (queue.length) {
          const ch = queue.shift();
          try {
            if (!cp || cp.k > ch.todo[0]) { if (cp) await cp.close(); cp = await open(br, false); await cp.start(clip.name, opts); tDraw ??= Date.now(); if (ch.todo[0] > 0) await cp.step(ch.todo[0], true); }   // one throw-away draw: the very first picture of a page differs by a few dust specks
            const shoot = async (k, file) => {
              const r = await cp.step(k + 1 - cp.k, true), e = r[r.length - 1], ref = scout.recs[k];
              if (!e || !e.drawn) throw new Error(`frame ${k} was not drawn`);
              if (ref && stateOf(ref) !== stateOf(e) && !drift) drift = { frame: k, scout: stateOf(ref), page: stateOf(e) };
              late = Math.max(late, e.gpu.late);
              save(file, await cp.photo({ jpeg: plan.quality }));
            };
            while (ch.todo.length) {
              const k = ch.todo[0];
              await shoot(k, path.join(frames, fpad(k)));
              ch.todo.shift(); done++;
              if (Date.now() - lastSay > 20000) { lastSay = Date.now(); const per = (Date.now() - tDraw) / done; say(`     ${done}/${need}  ${(per / 1000).toFixed(2)} s/frame  ~${Math.ceil(per * (need - done) / 60000)} min left`); }
            }
            // when another browser has the next chunk, draw its first frame here too, for a few chunks
            if (jobs > 1 && ch.next != null && seams < 3 && !queue.some((c) => c.todo[0] === ch.next)) { seams++; const f = path.join(work, `seam-${ch.next}.jpg`); await shoot(ch.next, f); seamFiles.push([ch.next, f]); }
          } catch (e) {
            say(`     page lost at frame ${ch.todo[0]}: ${String(e.message || e).split('\n')[0]}`);
            if (cp) { await cp.close().catch(() => {}); cp = null; }
            if (ch.todo.length) queue.unshift(ch);
            if (++fails > 3) throw e;
          }
        }
      } finally { if (cp) await cp.close().catch(() => {}); if (w) await br.close(); }
    };
    await Promise.all(Array.from({ length: jobs }, worker));
    const drawS = tDraw ? (Date.now() - tDraw) / 1000 : 0;
    // ---- do frames drawn by different browsers really match?
    let seamDiff = 0;
    for (const [k, f] of seamFiles) {
      const g = path.join(frames, fpad(k));
      if (fs.readFileSync(f).equals(fs.readFileSync(g))) continue;
      const pa = f.replace('.jpg', '.a.png'), pb = f.replace('.jpg', '.b.png');
      await ffmpeg(['-i', f, pa]); await ffmpeg(['-i', g, pb]);
      const d = diffPng(readPng(pa), readPng(pb), { makeImage: false });
      seamDiff = Math.max(seamDiff, d.maxDelta);
      say(`     seam at frame ${k}: ${d.differing} px differ, max ${d.maxDelta}`);
    }
    // ---- encode
    const video = out.endsWith('.mp4') ? out : out + '.mp4';
    mkdirp(path.dirname(video));
    const feed = async (stdin) => { for (const k of all) if (!stdin.write(fs.readFileSync(path.join(frames, fpad(k))))) await new Promise((r) => { const f = () => { stdin.off('drain', f); stdin.off('close', f); r(); }; stdin.on('drain', f); stdin.on('close', f); }); };
    const audio = o.wav ? ['-ss', String(all[0] / 60), '-i', path.resolve(o.wav)] : [];
    await ffmpeg(['-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(60 / step), '-i', '-', ...audio, ...h264({ crf: o.crf || 17, jpeg: true }), ...(o.wav ? ['-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', '-map', '0:v', '-map', '1:a'] : []), video], { stdin: feed });
    const files = [video];
    // ---- timeline: seconds are video seconds
    const vt = (ms) => (ms * 0.12 + clip.pressTick) / 120 - all[0] / 60;
    const inRange = scout.timeline.map((e) => ({ s: +vt(e.ms).toFixed(3), type: e.type, d: e.d })).filter((e) => e.s >= 0 && e.s <= all.length * step / 60);
    const tl = video.replace(/\.mp4$/, '.timeline.json');
    fs.writeFileSync(tl, JSON.stringify({ clip: clip.name, fps: 60 / step, from: all[0] / 60, seconds: all.length * step / 60, size: plan.size, events: inRange }, null, 0).replace(/\{"s":/g, '\n{"s":'));
    files.push(tl);
    // ---- contact sheets with times
    if (o.sheet) {
      const pick = []; for (let i = 0, n; (n = Math.round(i * o.sheet * 60 / step)) < all.length; i++) if (n !== pick.at(-1)) pick.push(n);
      const tmp = mkdirp(path.join(work, 'sheet')), images = new Map();
      for (const i of pick) { const f = path.join(tmp, 's.png'); await ffmpeg(['-i', path.join(frames, fpad(all[i])), f]); images.set(all[i], readPng(f)); }
      const pages = stripSheets({ title: `${clip.name}  video`, meta: [`one frame per ${o.sheet}s`, `${plan.size.join('x')}${o.fast ? ' FAST: no AA, no aniso' : ''}`], recs: scout.recs, images, timeline: scout.timeline, summary: {}, f0: 0, seconds: vt, cellW: o.cell || 314 });
      pages.forEach((p, i) => { const f = video.replace(/\.mp4$/, `__sheet${pages.length > 1 ? String(i + 1).padStart(2, '0') : ''}.png`); writePng(f, p); files.push(f); });
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    if (!o.keep) fs.rmSync(work, { recursive: true, force: true });
    if (drift) say(`WARN drawn run and undrawn run differ from frame ${drift.frame}:\n     ${drift.scout}\n     ${drift.page}`);
    if (late > 0) say(`WARN ${late} programs were compiled after boot`);
    const res = { video, files, frames: all.length, drawn: need, jobs, secondsPerFrame: need ? +(drawS / need).toFixed(2) : 0, seconds: Math.round((Date.now() - t0) / 1000), late, seamDiff, drift };
    say(`ok   ${video}  ${(fs.statSync(video).size / 1e6).toFixed(1)} MB  ${need} frames in ${Math.round(drawS)} s (${res.secondsPerFrame} s/frame with ${jobs} browser${jobs > 1 ? 's' : ''}), ${res.seconds} s in all, seams ${seamFiles.length ? (seamDiff ? 'max delta ' + seamDiff : 'identical') : 'not needed'}`);
    return res;
  } finally { await first.close(); await srv.close(); }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs();
  if (a.help || (!a.clip && !a.shot)) { console.log(HELP); process.exit(a.help ? 0 : 2); }
  const clip = a.clip ? String(a.clip) : `shot:${a.shot}`;
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { console.log('stopped: the finished frames are kept, give the same command again to continue'); process.exit(130); });
  const r = await record({
    clip, out: a.out && a.out !== true ? a.out : path.join(SHOTS_ROOT, 'duel', 'video', `${clip.replace(/[^\w.-]+/g, '_')}.mp4`),
    fps: +(a.fps || 60), viewport: parseSize(a.size), fast: !!a.fast, from: a.from !== undefined ? +a.from : 0, to: a.to !== undefined ? +a.to : null, jobs: +(a.jobs || 2),
    wav: a.wav && a.wav !== true ? a.wav : null, sheet: a.sheet ? (a.sheet === true ? 0.25 : +a.sheet) : 0, cell: +(a.cell || 0), crf: +(a.crf || 17), quality: +(a.quality || 93), chunk: +(a.chunk || 0),
    vm: !!a.vm, stage: a.stage === undefined ? undefined : a.stage !== false, cam: a.cam && a.cam !== true ? String(a.cam) : null, hud: a.hud === undefined ? undefined : a.hud !== false,
    seed: +(a.seed || 1), resume: !!a.resume, fresh: !!a.fresh, keep: !!a.keep,
  });
  process.exit(r.drift || r.late > 0 ? 1 : 0);
}
