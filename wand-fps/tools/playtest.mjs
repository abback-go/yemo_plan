#!/usr/bin/env node
// Scripted playtest: runs every scenario from src/*/playtest.js, engine clock only (no rendering
// unless the scenario asks).
//   node tools/playtest.mjs [--scenarios a,b] [--owner ai] [--jobs N] [--fresh] [--out report.json]
// Every scenario gets a fresh page, except: with a filter (--scenarios / --owner) the duel scenarios
// that draw nothing run one after another on one booted page (src/debug/shared.js), because the boot
// takes ten times longer than the scenario. One that fails there is repeated on a fresh page and that
// result counts. A full run (no filter) and --fresh use fresh pages only: use one of them as the final gate.
// --jobs N runs N browsers at once (one shared browser would serialize on its GPU
// process). Scenarios use the engine clock, so results do not depend on N. SERIAL ones report wall-clock ms and run alone at the end.
import fs from 'node:fs';
import path from 'node:path';
import { buildAndServe } from './lib/server.mjs';
import { launch, openPage, waitStatus } from './lib/browser.mjs';
import { listAll } from './capture.mjs';
import { parseArgs, list, PROJECT_DIR, mkdirp } from './lib/env.mjs';

const SERIAL = new Set(['ai_budget']);
const MIN_SHARED = 3;             // fewer than this: a fresh page each costs about the same

export async function runPlaytests({ scenarios = null, owner = null, jobs = 1, timeout = 900000, quiet = false, fresh = false } = {}) {
  const srv = await buildAndServe();
  const browser = await launch();
  const results = [];
  try {
    const all = (await listAll(srv.url, browser)).scenarios;
    const sel = all.filter((s) => (!scenarios || scenarios.includes(s.name)) && (!owner || owner.includes(s.owner)));
    const record = (r, s, seconds, errors) => {
      if (errors.length) { r.pass = false; r.consoleErrors = errors.slice(0, 10); }
      r.seconds = seconds;
      results.push(r);
      if (quiet) return;
      console.log(`${r.pass ? 'PASS' : 'FAIL'} ${s.name.padEnd(32)} (${s.owner}) ${r.ticks ?? '-'} ticks, ${r.seconds.toFixed(1)}s${r.shared ? ' shared' : ''}`);
      for (const c of r.checks || []) console.log(`     ${c.pass ? '✓' : '✗'} ${c.name}${c.detail ? ' — ' + c.detail : ''}`);
      if (r.sharedFailure) console.log(`     ! 공유 페이지에서는 실패: ${r.sharedFailure}`);
      if (r.error) console.log('     error: ' + String(r.error).split('\n').slice(0, 3).join(' / '));
      if (r.consoleErrors) console.log('     console: ' + r.consoleErrors[0]);
    };
    const runOne = async (s, br) => {
      const t0 = Date.now();
      const p = await openPage(br, `${srv.url}?mode=playtest&scenario=${encodeURIComponent(s.name)}&seed=1`);
      const st = await waitStatus(p.page, ['done'], timeout);
      let r;
      if (st.status === 'done') r = await p.page.evaluate(() => window.__wand.result);
      else r = { name: s.name, owner: s.owner, pass: false, checks: [], error: st.error || st.status };
      await p.close();
      if (s.sharedFailure) r.sharedFailure = s.sharedFailure;
      record(r, s, (Date.now() - t0) / 1000, p.log.errors);
    };
    const pool = sel.filter((s) => !SERIAL.has(s.name));
    const together = !fresh && (scenarios || owner) ? pool.filter((s) => s.shareable) : [];
    if (together.length >= MIN_SHARED) for (const s of together) pool.splice(pool.indexOf(s), 1); else together.length = 0;
    /** One page, one scenario after another. Whatever does not pass goes to the fresh pages. */
    const runShared = async (br) => {
      const again = (s, why) => { s.sharedFailure = why; pool.push(s); };
      let p = null, k = 0;
      try {
        p = await openPage(br, `${srv.url}?mode=playtest&shared=1&duel=1&seed=1`);
        const st = await waitStatus(p.page, ['shared'], timeout);
        if (st.status !== 'shared') throw new Error(st.error || st.status);
        for (; k < together.length; k++) {
          const s = together[k], t0 = Date.now(), seen = p.log.errors.length;
          let timer;
          const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`timeout after ${timeout} ms`)), timeout); });
          const r = await Promise.race([p.page.evaluate((n) => window.__wand.shared.run(n), s.name), late]).finally(() => clearTimeout(timer));
          const errors = p.log.errors.slice(seen);
          if (r.pass && !errors.length) { r.shared = true; record(r, s, (Date.now() - t0) / 1000, errors); }
          else again(s, String(r.error || errors[0] || r.checks.filter((c) => !c.pass).map((c) => `${c.name} (${c.detail})`).join('; ') || '검사 없음').split('\n')[0]);
        }
      } catch (e) {
        for (; k < together.length; k++) again(together[k], String((e && e.message) || e).split('\n')[0]);
      } finally { if (p) await p.close().catch(() => {}); }
    };
    let idx = 0, sharing = together.length > 0;
    const worker = async (_, k) => {
      const br = k ? await launch({ extra: () => idx < pool.length }) : browser;
      if (!br) return;
      try {
        if (!k && sharing) { await runShared(br); sharing = false; }
        while (idx < pool.length) await runOne(pool[idx++], br);
      } finally { if (k) await br.close(); }
    };
    await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker));
    for (const s of sel) if (SERIAL.has(s.name)) await runOne(s, browser);
    results.sort((x, y) => sel.findIndex((s) => s.name === x.name) - sel.findIndex((s) => s.name === y.name));
  } finally { await browser.close(); await srv.close(); }
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs();
  const res = await runPlaytests({ scenarios: list(a.scenarios), owner: list(a.owner), jobs: +(a.jobs || 1), fresh: !!a.fresh });
  const out = path.resolve(a.out || path.join(PROJECT_DIR, 'shots', 'playtest-report.json'));
  mkdirp(path.dirname(out));
  fs.writeFileSync(out, JSON.stringify(res, null, 1));
  const bad = res.filter((r) => !r.pass);
  console.log(`\n${res.length - bad.length}/${res.length} scenarios passed -> ${out}`);
  process.exit(bad.length || !res.length ? 1 : 0);
}
