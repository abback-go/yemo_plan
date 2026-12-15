#!/usr/bin/env node
// Critic-round capture + BLIND A/B pairs.
//   node tools/review.mjs --item <item> --round <N> --swap <0|1> [--shots a,b]
// 1. captures every shot tagged <item> into SHOTS_ROOT/<item>/r<N>/
// 2. if r<N-1> exists, writes REVIEW_ROOT/<item>/r<N>/<shot>/{A.png,B.png,pair.png}
//    swap=0: A=previous round, B=this round; swap=1: A=this round, B=previous.
//    The mapping is stored ONLY in SHOTS_ROOT/<item>/r<N>/.blind.json (critics
//    must not read it). Shots new this round get <shot>/single.png.
// 3. deletes shot rounds older than N-1 and review rounds older than N.
import fs from 'node:fs';
import path from 'node:path';
import { captureShots } from './capture.mjs';
import { readPng, writePng, sideBySide } from './lib/png.mjs';
import { parseArgs, list, mkdirp, SHOTS_ROOT, REVIEW_ROOT } from './lib/env.mjs';

const a = parseArgs();
const item = a.item;
const round = parseInt(a.round, 10);
const swap = String(a.swap ?? '0') === '1';
if (!item || Number.isNaN(round)) { console.error('usage: review.mjs --item X --round N --swap 0|1 [--shots a,b]'); process.exit(2); }

const out = path.join(SHOTS_ROOT, item, `r${round}`);
fs.rmSync(out, { recursive: true, force: true });
const res = await captureShots({ items: list(a.shots) ? null : [item], shots: list(a.shots), out, jobs: +(a.jobs || 1) });
const errors = res.filter((r) => r.error).map((r) => ({ shot: r.name, error: r.error.split('\n')[0] }));

// basis image per shot: the contact sheet for multi-frame shots, else the single png
const basis = (dir) => {
  const m = new Map();
  if (!fs.existsSync(dir)) return m;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.png')) continue;
    if (f.includes('__f')) continue;
    m.set(f.replace('__sheet.png', '').replace('.png', ''), path.join(dir, f));
  }
  return m;
};
const prevDir = path.join(SHOTS_ROOT, item, `r${round - 1}`);
const cur = basis(out), prev = basis(prevDir);
const revDir = path.join(REVIEW_ROOT, item, `r${round}`);
fs.rmSync(revDir, { recursive: true, force: true });
const pairs = [], singles = [];
for (const [name, file] of cur) {
  const d = mkdirp(path.join(revDir, name));
  if (prev.has(name)) {
    const pNew = readPng(file), pOld = readPng(prev.get(name));
    const A = swap ? pNew : pOld, B = swap ? pOld : pNew;
    writePng(path.join(d, 'A.png'), A);
    writePng(path.join(d, 'B.png'), B);
    if (A.width === B.width && A.height === B.height) writePng(path.join(d, 'pair.png'), sideBySide(A, B, Math.min(960, A.width)));
    pairs.push(d);
  } else {
    fs.copyFileSync(file, path.join(d, 'single.png'));
    singles.push(d);
  }
}
fs.writeFileSync(path.join(out, '.blind.json'), JSON.stringify({ item, round, swap, A: swap ? 'new' : 'old', B: swap ? 'old' : 'new' }));

// retention: keep shots r(N-1), r(N); review r(N) only
const prune = (root, keepFrom) => {
  if (!fs.existsSync(root)) return;
  for (const d of fs.readdirSync(root)) {
    const m = /^r(\d+)$/.exec(d);
    if (m && +m[1] < keepFrom) fs.rmSync(path.join(root, d), { recursive: true, force: true });
  }
};
prune(path.join(SHOTS_ROOT, item), round - 1);
prune(path.join(REVIEW_ROOT, item), round);

const metrics = {};
for (const r of res) { const m = r.metrics[r.metrics.length - 1]; if (m) metrics[r.name] = { calls: m.calls, triangles: m.triangles, programs: m.programs, lateProgramCompiles: m.lateProgramCompiles }; }
console.log(JSON.stringify({ item, round, shotsDir: out, reviewDir: revDir, pairs, singles, errors, metrics }, null, 1));
process.exit(errors.length ? 1 : 0);
