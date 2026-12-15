#!/usr/bin/env node
// Exact per-pixel image diff between two capture directories.
//   node tools/diff.mjs <dirA> <dirB> [--out DIFFDIR]
// Exit 0 only if every PNG exists in both and is pixel-identical.
import fs from 'node:fs';
import path from 'node:path';
import { readPng, writePng, diffPng } from './lib/png.mjs';
import { parseArgs, mkdirp } from './lib/env.mjs';

export function diffDirs(a, b, out = null) {
  const pngs = (d) => new Set(fs.readdirSync(d).filter((f) => f.endsWith('.png') && !f.includes('__sheet')));
  const A = pngs(a), B = pngs(b);
  const names = [...new Set([...A, ...B])].sort();
  const rows = [];
  for (const n of names) {
    if (!A.has(n) || !B.has(n)) { rows.push({ file: n, missing: !A.has(n) ? 'A' : 'B' }); continue; }
    const r = diffPng(readPng(path.join(a, n)), readPng(path.join(b, n)), { makeImage: !!out });
    if (out && r.differing) writePng(path.join(mkdirp(out), n), r.image);
    rows.push({ file: n, differing: r.differing, total: r.total, maxDelta: r.maxDelta, meanDelta: +r.meanDelta.toFixed(2), sizeMismatch: !!r.sizeMismatch });
  }
  const identical = rows.every((r) => !r.missing && r.differing === 0);
  return { identical, rows };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs();
  const [da, db] = a._;
  if (!da || !db) { console.error('usage: diff.mjs <dirA> <dirB> [--out DIR]'); process.exit(2); }
  const r = diffDirs(path.resolve(da), path.resolve(db), a.out ? path.resolve(a.out) : null);
  for (const row of r.rows) {
    if (row.missing) console.log(`MISSING in ${row.missing}: ${row.file}`);
    else console.log(`${row.differing ? 'DIFF' : 'same'} ${row.file.padEnd(44)} ${row.differing}/${row.total} px  max=${row.maxDelta} mean=${row.meanDelta}`);
  }
  console.log(r.identical ? '\nIDENTICAL: 0 pixels changed' : '\nDIFFERENT');
  process.exit(r.identical ? 0 : 1);
}
