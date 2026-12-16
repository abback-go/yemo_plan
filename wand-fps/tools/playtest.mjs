#!/usr/bin/env node
// Scripted playtest: runs every scenario from src/*/playtest.js in a fresh
// page, engine clock only (no rendering unless the scenario asks).
//   node tools/playtest.mjs [--scenarios a,b] [--owner ai] [--out report.json]
import fs from 'node:fs';
import path from 'node:path';
import { buildAndServe } from './lib/server.mjs';
import { launch, openPage, waitStatus } from './lib/browser.mjs';
import { listAll } from './capture.mjs';
import { parseArgs, list, PROJECT_DIR, mkdirp } from './lib/env.mjs';

export async function runPlaytests({ scenarios = null, owner = null, timeout = 900000, quiet = false } = {}) {
  const srv = await buildAndServe();
  const browser = await launch();
  const results = [];
  try {
    const all = (await listAll(srv.url, browser)).scenarios;
    const sel = all.filter((s) => (!scenarios || scenarios.includes(s.name)) && (!owner || owner.includes(s.owner)));
    for (const s of sel) {
      const t0 = Date.now();
      const p = await openPage(browser, `${srv.url}?mode=playtest&scenario=${encodeURIComponent(s.name)}&seed=1`);
      const st = await waitStatus(p.page, ['done'], timeout);
      let r;
      if (st.status === 'done') r = await p.page.evaluate(() => window.__wand.result);
      else r = { name: s.name, owner: s.owner, pass: false, checks: [], error: st.error || st.status };
      if (p.log.errors.length) { r.pass = false; r.consoleErrors = p.log.errors.slice(0, 10); }
      r.seconds = (Date.now() - t0) / 1000;
      await p.close();
      results.push(r);
      if (!quiet) {
        console.log(`${r.pass ? 'PASS' : 'FAIL'} ${s.name.padEnd(32)} (${s.owner}) ${r.ticks ?? '-'} ticks, ${r.seconds.toFixed(1)}s`);
        for (const c of r.checks || []) console.log(`     ${c.pass ? '✓' : '✗'} ${c.name}${c.detail ? ' — ' + c.detail : ''}`);
        if (r.error) console.log('     error: ' + String(r.error).split('\n').slice(0, 3).join(' / '));
        if (r.consoleErrors) console.log('     console: ' + r.consoleErrors[0]);
      }
    }
  } finally { await browser.close(); await srv.close(); }
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs();
  const res = await runPlaytests({ scenarios: list(a.scenarios), owner: list(a.owner) });
  const out = path.resolve(a.out || path.join(PROJECT_DIR, 'shots', 'playtest-report.json'));
  mkdirp(path.dirname(out));
  fs.writeFileSync(out, JSON.stringify(res, null, 1));
  const bad = res.filter((r) => !r.pass);
  console.log(`\n${res.length - bad.length}/${res.length} scenarios passed -> ${out}`);
  process.exit(bad.length || !res.length ? 1 : 0);
}
