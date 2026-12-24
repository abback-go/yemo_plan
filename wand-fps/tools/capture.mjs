#!/usr/bin/env node
// Deterministic capture of named shots. Each shot runs in a FRESH browser
// context, advanced by the engine clock for a fixed number of frames.
//
//   node tools/capture.mjs [--shots a,b] [--items lighting,post] [--out DIR]
//                          [--jobs N] [--seed 1] [--timeout 600000] [--list]
//                          [--fast] [--size WxH]
//
// --fast: tools-only quick look (no anisotropy, no MSAA, 640x360 unless --size).
// Never compare --fast images with normal ones, and never judge jaggies or floor
// sharpness from them.
//
// Writes DIR/<shot>.png (or <shot>__fNNN.png + <shot>__sheet.png for multi-
// frame shots), DIR/metrics.json and DIR/log.json. Exit code 1 on any error.
import path from 'node:path';
import fs from 'node:fs';
import { buildAndServe } from './lib/server.mjs';
import { launch, openPage, waitStatus, parseSize } from './lib/browser.mjs';
import { readPng, writePng, contactSheet } from './lib/png.mjs';
import { parseArgs, list, mkdirp, PROJECT_DIR } from './lib/env.mjs';

export async function listAll(url, browser) {
  const p = await openPage(browser, `${url}?mode=list`);
  await waitStatus(p.page, ['done'], 60000);
  const r = await p.page.evaluate(() => ({ shots: window.__wand.listShots(), scenarios: window.__wand.listScenarios() }));
  await p.close();
  return r;
}

export function selectShots(all, { shots, items }) {
  return all.filter((s) => (!shots || shots.includes(s.name)) && (!items || s.items.some((i) => items.includes(i))));
}

async function captureOne(browser, url, shot, outDir, seed, timeout, pageOpts) {
  const t0 = Date.now();
  const p = await openPage(browser, `${url}?mode=capture&shot=${encodeURIComponent(shot.name)}&seed=${seed}`, pageOpts);
  const files = [];
  let error = null;
  let metrics = [];
  try {
    for (;;) {
      const st = await waitStatus(p.page, ['capture', 'done'], timeout);
      if (st.status === 'capture') {
        await p.page.evaluate(() => document.fonts.ready.then(() => true));
        const multi = shot.captureFrames && shot.captureFrames.length > 1;
        const file = path.join(outDir, multi ? `${shot.name}__f${String(st.frame).padStart(3, '0')}.png` : `${shot.name}.png`);
        await p.page.screenshot({ path: file, animations: 'disabled', caret: 'hide' });
        files.push(file);
        await p.page.evaluate(() => window.__wand.resume());
        continue;
      }
      if (st.status === 'done') { metrics = await p.page.evaluate(() => window.__wand.metrics); break; }
      error = st.error || st.status; break;
    }
  } catch (e) { error = String(e && e.stack || e); }
  const log = { ...p.log };
  await p.close();
  if (!error && log.errors.length) error = 'console errors: ' + log.errors.slice(0, 5).join(' | ');
  if (files.length > 1) {
    const sheet = contactSheet(files.map(readPng), Math.min(4, files.length));
    const sf = path.join(outDir, `${shot.name}__sheet.png`);
    writePng(sf, sheet); files.push(sf);
  }
  return { name: shot.name, items: shot.items, files, metrics, error, warnings: log.warnings.slice(0, 20), seconds: (Date.now() - t0) / 1000 };
}

export async function captureShots({ shots = null, items = null, out, jobs = 1, seed = 1, timeout = 600000, server = null, quiet = false, fast = false, viewport = null } = {}) {
  mkdirp(out);
  const srv = server || await buildAndServe();
  const browser = await launch();
  const results = [];
  try {
    const { shots: all } = await listAll(srv.url, browser);
    const sel = selectShots(all, { shots, items });
    if (!sel.length) throw new Error(`no shots matched (shots=${shots} items=${items}); available: ${all.map((s) => s.name).join(', ')}`);
    let idx = 0;
    const one = async (br, s) => {
      const r = await captureOne(br, srv.url, s, out, seed, timeout, { fast, viewport });
      results.push(r);
      if (!quiet) {
        const m = r.metrics[r.metrics.length - 1] || {};
        console.log(`${r.error ? 'FAIL' : 'ok  '} ${s.name.padEnd(34)} ${r.seconds.toFixed(1).padStart(6)}s  calls=${m.calls ?? '-'} tris=${m.triangles ?? '-'} progs=${m.programs ?? '-'} late=${m.lateProgramCompiles ?? '-'}${r.error ? '\n     ' + r.error.split('\n')[0] : ''}`);
      }
    };
    // one browser per worker: pages of one browser would serialize on its GPU process
    const worker = async (_, k) => {
      const br = k ? await launch({ extra: () => idx < sel.length }) : browser;
      if (!br) return;
      try { while (idx < sel.length) await one(br, sel[idx++]); } finally { if (k) await br.close(); }
    };
    await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker));
  } finally {
    await browser.close();
    if (!server) await srv.close();
  }
  results.sort((a, b) => a.name.localeCompare(b.name));
  const metrics = Object.fromEntries(results.map((r) => [r.name, r.metrics]));
  fs.writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(metrics, null, 1));
  fs.writeFileSync(path.join(out, 'log.json'), JSON.stringify(results.map(({ metrics: _m, ...r }) => r), null, 1));
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs();
  if (a.list) {
    const srv = await buildAndServe(); const b = await launch();
    const r = await listAll(srv.url, b); await b.close(); await srv.close();
    for (const s of r.shots) console.log(`${s.name.padEnd(34)} [${s.items.join(',')}] ${s.desc}`);
    process.exit(0);
  }
  const out = path.resolve(a.out || path.join(PROJECT_DIR, 'shots', 'adhoc'));
  const res = await captureShots({ shots: list(a.shots), items: list(a.items), out, jobs: +(a.jobs || 1), seed: +(a.seed || 1), timeout: +(a.timeout || 600000), fast: !!a.fast, viewport: parseSize(a.size) });
  const bad = res.filter((r) => r.error);
  console.log(`\n${res.length - bad.length}/${res.length} shots OK -> ${out}`);
  process.exit(bad.length ? 1 : 0);
}
