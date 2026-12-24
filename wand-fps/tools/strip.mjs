#!/usr/bin/env node
// Consecutive-frame film strips of named clips (src/duel/*/clips.js). One boot, many clips.
//   node tools/strip.mjs --clips slash1,slash2,parry* --fast --out DIR
//   node tools/strip.mjs --list
// See tools/README.md for every option and the clip format.
import path from 'node:path';
import fs from 'node:fs';
import { buildAndServe } from './lib/server.mjs';
import { launch, parseSize, VIEWPORT, FAST_VIEWPORT } from './lib/browser.mjs';
import { PNG, writePng } from './lib/png.mjs';
import { ffmpeg, h264 } from './lib/ffmpeg.mjs';
import { parseArgs, list, mkdirp, SHOTS_ROOT } from './lib/env.mjs';
import { fetchClips, selectClips, ClipPage, frameMs, pressFrame, frameAtOrAfter, frameAtOrBefore } from './lib/clips.mjs';
import { addSpeeds, summarise, stripSheets, pathChart, sign } from './lib/sheet.mjs';

const HELP = `연속 프레임 띠 — node tools/strip.mjs --clips a,b* [옵션] --out DIR
  --clips a,b*,shot:<샷>   동작(와일드카드 가능), 기존 샷은 shot:이름, 전부는 all   --owner motion,foe  담당 모듈로 고르기
  --list                   동작 목록만
 보기   --fast   이방성·MSAA 끔 640x360    --vm  손과 검만(진회색 배경, --fast 포함. --no-fast로 해제)
        --stage  도서관을 숨기고 격자 바닥에 적·이펙트·손
        --cam side|side2|front|back|quarter|top[:거리][:foe|player|mid][:fixed]   3인칭 확인 카메라
        --size WxH   --no-hud / --hud   --texq 0..1
 구간   --from ms --to ms   --every N   --dense ms (누르기 직전 프레임부터 이 시간까지는 모든 프레임)
 배치   --cols K  --cell 폭  --rows N  --crop x,y,w,h | @guard,w,h (추적: tip base guard palmL palmR)
 분석   --path [tip,palmL,...]   궤적·속도 겹쳐 그리기 + <동작>__path.png     --events duel:,combat:  기록할 이벤트 접두어(* 전부)
 출력   --out DIR  --frames (프레임별 PNG)  --mp4 (60fps + 4배 느린 영상)  --tag 이름
 실행   --jobs N   --isolate (동작마다 새 페이지)   --seed N   --dist DIR (이미 만든 빌드)   --timeout ms`;

const safe = (n) => n.replace(/[^\w.-]+/g, '_');
const flag = (v, d) => (v === undefined ? d : v !== false && v !== 'false' && v !== '0');

function parseCrop(v) {
  if (!v) return null;
  const m = String(v).split(',').map((s) => s.trim());
  if (m[0].startsWith('@')) { const w = +(m[1] || 200); return { track: m[0].slice(1), w, h: +(m[2] || w) }; }
  const n = m.map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x))) throw new Error('--crop x,y,w,h (px, or 0..1 fractions) or @track,w,h');
  return { x: n[0], y: n[1], w: n[2], h: n[3], frac: n.every((x) => x <= 1) };
}

async function strip(cp, clip, o) {
  const t0 = Date.now();
  const info = await cp.start(clip.name, { vm: o.vm, stage: o.stage, cam: o.cam, hud: o.hud, events: o.events });
  const lo = o.from ?? -clip.pre, hi = o.to ?? clip.ms;
  const k0 = frameAtOrAfter(clip, lo), k1 = frameAtOrBefore(clip, hi), f0 = pressFrame(clip);
  const want = (k) => { const f = k - f0; return ((f % o.every) + o.every) % o.every === 0 || (o.dense > 0 && f >= -1 && frameMs(clip, k) <= o.dense); };
  const ks = []; for (let k = k0; k <= k1; k++) if (want(k)) ks.push(k);
  if (!ks.length) throw new Error(`empty range ${lo}..${hi} ms`);
  const recs = [], images = new Map(), raw = [];
  let drawMs = 0;
  if (k0 > 0) recs.push(...(await cp.step(k0, false)).slice(-1));         // one frame of history for the first speed
  for (const k of ks) {
    if (cp.ended) break;
    const t = Date.now();
    const r = await cp.step(k + 1 - cp.k, true);
    recs.push(...r);
    if (!r.length || !r[r.length - 1].drawn) break;                       // ended before the drawn frame
    const buf = await cp.photo();
    drawMs += Date.now() - t;
    images.set(recs.length - 1, PNG.sync.read(buf)); raw.push([k, buf]);
  }
  if (!images.size) throw new Error('the clip ended before the first drawn frame');
  const timeline = await cp.timeline();
  cp._check();
  addSpeeds(recs);
  const { width: W, height: H } = images.values().next().value;
  const summary = summarise(recs, W / H, o.every);
  const late = Math.max(...recs.filter((r) => r.gpu).map((r) => r.gpu.late));
  const gpu = recs.filter((r) => r.gpu), peak = (k) => Math.max(...gpu.map((r) => r.gpu[k]));
  const view = [info.vm && 'vm', info.stage && 'stage', info.cam !== 'eye' && info.cam.split(':')[0], o.tag].filter(Boolean);
  const base = safe(clip.name) + view.map((v) => '.' + safe(v)).join('');
  const title = `${clip.name}${view.length ? '  [' + view.join(' ') + ']' : ''}`;
  const meta = [`${clip.owner}`, `${sign(lo)}..${sign(hi)}ms`, `every ${o.every}${o.dense ? ` (all to ${o.dense}ms)` : ''}`, `${W}x${H}${o.fast ? ' FAST: no AA, no aniso' : ''}`, `press at tick ${clip.pressTick}${clip.press ? ' ' + [].concat(clip.press).join('+') : ''}`, `calls ${peak('calls')} tris ${(peak('tris') / 1e6).toFixed(2)}M late ${late}`];
  let cropSpec = o.crop;
  if (cropSpec && cropSpec.frac) cropSpec = { x: Math.round(cropSpec.x * W), y: Math.round(cropSpec.y * H), w: Math.round(cropSpec.w * W), h: Math.round(cropSpec.h * H) };
  const tracks = o.path, files = [];
  const pages = stripSheets({ title, meta, recs, images, timeline, summary, tracks, cropSpec, cols: o.cols, cellW: o.cell, rows: o.rows, f0 });
  pages.forEach((p, i) => { const f = path.join(o.out, `${base}${pages.length > 1 ? `__p${i + 1}` : ''}.png`); writePng(f, p); files.push(f); });
  if (tracks) {
    const f = path.join(o.out, `${base}__path.png`);
    if (recs.some((r) => tracks.some((t) => r.pts[t]))) { writePng(f, pathChart({ title, recs, images, timeline, summary, tracks, onion: info.vm })); files.push(f); } else console.log(`     ${clip.name}: no track ${tracks.join(',')} to draw (ctx.duel.arms.anchors missing?)`);
  }
  const jf = path.join(o.out, `${base}.json`);
  fs.writeFileSync(jf, JSON.stringify({
    clip: clip.name, desc: clip.desc, owner: clip.owner, view, size: [W, H], fast: o.fast,
    units: 'pts and speed: pixels of a 720-high frame (speed per 1/60 s); ms: real time since the press; cam: degrees; act.t: action clock s',
    summary, timeline, frames: recs.map((r) => ({ f: r.k - f0, ...r })),
  }, null, 0).replace(/\{"f":/g, '\n{"f":'));
  files.push(jf);
  if (o.frames || o.mp4) {
    const dir = mkdirp(path.join(o.out, `${base}_frames`));
    for (const f of fs.readdirSync(dir)) if (/^f[-+]\d+\.png$|^s\d+\.png$/.test(f)) fs.rmSync(path.join(dir, f));
    if (o.frames) for (const [k, b] of raw) { const f = k - f0; fs.writeFileSync(path.join(dir, `f${f < 0 ? '-' : '+'}${String(Math.abs(f)).padStart(3, '0')}.png`), b); }
    if (o.mp4) {
      raw.forEach(([, b], i) => fs.writeFileSync(path.join(dir, `s${String(i).padStart(4, '0')}.png`), b));
      const inp = (fps) => ['-framerate', String(fps), '-i', path.join(dir, 's%04d.png')], enc = h264({ crf: 14, preset: 'veryfast' });
      const fps = 60 / o.every, a = path.join(o.out, `${base}.mp4`), b = path.join(o.out, `${base}_slow4x.mp4`);
      if (o.dense && o.every > 1) console.log('     --mp4 with --dense: frame spacing is uneven, playback speed is approximate');
      await ffmpeg([...inp(fps), ...enc, '-r', '60', a]); await ffmpeg([...inp(fps / 4), ...enc, '-r', '60', b]);
      files.push(a, b);
      for (const f of fs.readdirSync(dir)) if (/^s\d+\.png$/.test(f)) fs.rmSync(path.join(dir, f));
    }
    if (o.frames) files.push(dir); else fs.rmSync(dir, { recursive: true, force: true });
  }
  const res = { clip: clip.name, view, files, frames: images.size, msPerFrame: Math.round(drawMs / images.size), seconds: +((Date.now() - t0) / 1000).toFixed(1), late, calls: peak('calls'), tris: peak('tris'), warnings: cp.log.warnings.splice(0).slice(0, 5), summary };
  const s = summary.tip;
  console.log(`${late > 0 ? 'LATE' : 'ok  '} ${title.padEnd(30)} ${String(images.size).padStart(3)} frames  ${String(res.msPerFrame).padStart(5)} ms/frame  ${res.seconds}s  late=${late}${s ? `  tip first ${s.firstFramePx}px peak ${s.peakPx}px@${sign(s.peakMs)}ms` : ''}\n     ${files.filter((f) => f.endsWith('.png'))[0]}`);
  return res;
}

export async function runStrips(a) {
  const o = {
    out: path.resolve(a.out || path.join(SHOTS_ROOT, 'duel', 'strips')), vm: flag(a.vm, false), fast: flag(a.fast, flag(a.vm, false)), stage: a.stage === undefined ? undefined : flag(a.stage, false),
    cam: a.cam && a.cam !== true ? String(a.cam) : null, every: Math.max(1, +(a.every || 1)), dense: +(a.dense || 0),
    from: a.from !== undefined ? +a.from : null, to: a.to !== undefined ? +a.to : null, cols: +(a.cols || 0), cell: +(a.cell || 0), rows: +(a.rows || 0),
    crop: parseCrop(a.crop), path: a.path ? (a.path === true ? ['tip'] : list(a.path)) : null, events: list(a.events) || [], frames: !!a.frames, mp4: !!a.mp4, tag: a.tag && a.tag !== true ? String(a.tag) : null,
  };
  if (o.vm && o.stage) throw new Error('--vm and --stage exclude each other');
  if (o.vm && o.cam) throw new Error('--vm shows the first-person viewmodel only; use --stage --cam … for a side view');
  o.hud = a.hud === undefined ? undefined : flag(a.hud, true);
  // the place is not visible in --vm / --stage: small world textures save ~5 s of boot
  const bare = (clip) => o.vm || (o.stage ?? clip.stage);
  const pageOpts = (clip) => ({
    duel: clip.duel, fast: o.fast, viewport: parseSize(a.size) || (o.fast || bare(clip) ? FAST_VIEWPORT : VIEWPORT),
    texq: a.texq !== undefined ? +a.texq : bare(clip) ? 0.125 : null, seed: +(a.seed || 1), timeout: +(a.timeout || 600000),
  });
  mkdirp(o.out);
  const srv = await buildAndServe(a.dist ? { dist: path.resolve(a.dist) } : {});
  const first = await launch();
  const results = [];
  try {
    const sel = selectClips(await fetchClips(first, srv.url), list(a.clips), list(a.owner)).sort((x, y) => bare(x) - bare(y));
    const queue = sel.slice(), jobs = Math.max(1, Math.min(+(a.jobs || 1), sel.length));
    const worker = async (_, w) => {
      const br = w ? await launch({ extra: () => queue.length > 0 }) : first;
      if (!br) return;
      let cp = null, kind = null;
      try {
        while (queue.length) {
          const clip = queue.shift(), want = pageOpts(clip);
          try {
            if (cp && (a.isolate || !cp.accepts(clip) || JSON.stringify(want) !== kind)) { await cp.close(); cp = null; }
            if (!cp) { cp = await ClipPage.open(br, srv.url, want); kind = JSON.stringify(want); console.log(`     boot ${(cp.bootMs / 1000).toFixed(1)}s`); }
            results.push(await strip(cp, clip, o));
          } catch (e) {
            results.push({ clip: clip.name, error: String(e && e.message || e) });
            console.log(`FAIL ${clip.name}\n     ${String(e && e.stack || e).split('\n').slice(0, 4).join('\n     ')}`);
            if (cp) { await cp.close().catch(() => {}); cp = null; }
          }
        }
      } finally { if (cp) await cp.close().catch(() => {}); if (w) await br.close(); }
    };
    await Promise.all(Array.from({ length: jobs }, worker));
  } finally { await first.close(); await srv.close(); }
  // index.json collects every run into the same directory
  const idx = path.join(o.out, 'index.json');
  let old = []; try { old = JSON.parse(fs.readFileSync(idx, 'utf8')); } catch { /* first run */ }
  const key = (r) => r.clip + '|' + (r.view || []).join('.');
  const fresh = new Set(results.map(key));
  fs.writeFileSync(idx, JSON.stringify([...old.filter((r) => !fresh.has(key(r))), ...results], null, 1));
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs();
  if (a.help || a.h) { console.log(HELP); process.exit(0); }
  if (a.list) {
    const srv = await buildAndServe(a.dist ? { dist: path.resolve(a.dist) } : {}), b = await launch();
    const { clips } = await fetchClips(b, srv.url); await b.close(); await srv.close();
    for (const c of clips) console.log(`${c.name.padEnd(28)} ${c.owner.padEnd(9)} ${String(-c.pre).padStart(5)}..${String(Math.round(c.ms)).padEnd(6)} ${c.press ? '[' + [].concat(c.press).join('+') + '] ' : ''}${c.desc}`);
    process.exit(0);
  }
  if (!a.clips && !a.owner) { console.log(HELP); process.exit(2); }
  const t0 = Date.now();
  const res = await runStrips(a), bad = res.filter((r) => r.error || r.late > 0);
  console.log(`\n${res.length - bad.length}/${res.length} clips OK, ${((Date.now() - t0) / 1000).toFixed(0)}s${bad.length ? ' — problems: ' + bad.map((r) => r.clip + (r.error ? ' (error)' : ' (late programs)')).join(', ') : ''}`);
  process.exit(bad.length || !res.length ? 1 : 0);
}
