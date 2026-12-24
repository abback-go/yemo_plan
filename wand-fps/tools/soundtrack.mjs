#!/usr/bin/env node
// Soundtrack of a deterministic run, and a fast bench for single sounds (owner: duel/sound).
//   node tools/soundtrack.mjs --clip duel_fight --out DIR/fight.wav [--sheet]        then: record.mjs --wav DIR/fight.wav
//   node tools/soundtrack.mjs --sounds 'duel_hit*,duel_parry*' --out DIR             spectrogram sheet + numbers
//
// The run is simulated without drawing (the same clip runner as record.mjs) while the Director writes
// every cue to a tape; the tape is then played through the game's own engine on an OfflineAudioContext
// (src/duel/sound/mixdown.js) on a page that never boots the game. 0 s in the file is tick 0 of the clip.
import fs from 'node:fs';
import path from 'node:path';
import { buildAndServe, serve } from './lib/server.mjs';
import { launch } from './lib/browser.mjs';
import { parseArgs, mkdirp, PROJECT_DIR, SHOTS_ROOT } from './lib/env.mjs';
import { fetchClips, selectClips, ClipPage } from './lib/clips.mjs';
import { blank, writePng } from './lib/png.mjs';
import { text, box, line } from './lib/draw.mjs';

const HELP = `녹화용 사운드트랙 — node tools/soundtrack.mjs --clip 이름 | --shot 이름 --out 파일.wav [옵션]
  --seconds S (앞에서부터 이만큼)   --tail S (끝난 뒤 잔향)   --seed N   --gain dB
  --no-music   --no-ambience   --only 정규식 (그 소리만)   --levels sfx=1,music=0.5
  --tape 파일.json (저장된 테이프를 다시 섞기)   --save-tape   --sheet (스펙트로그램과 큐 시각)
소리 점검대 — node tools/soundtrack.mjs --sounds 'duel_*' --out 폴더
  --vars all|N (기본: 첫 변주)   --wav (소리마다 WAV)   --like (서로 얼마나 닮았는지)   --cols N`;

// ------------------------------------------------------------------ files
export function wavBytes(channels, sr, gain = 1) {
  const n = channels[0].length, ch = channels.length, buf = Buffer.alloc(44 + n * ch * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * ch * 2, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(ch, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * ch * 2, 28); buf.writeUInt16LE(ch * 2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * ch * 2, 40);
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(channels[c][i] * gain * 32767))), o);
  return buf;
}
const floats = (b64) => { const b = Buffer.from(b64, 'base64'); return new Float32Array(b.buffer, b.byteOffset, b.length / 4).slice(); };

/** A page with the audio sources as native modules: no build, no game. */
async function benchPage(browser) {
  const srv = await serve(PROJECT_DIR), context = await browser.newContext(), page = await context.newPage(), errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/__bench', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>bench</title><link rel="icon" href="data:,">' }));
  await page.goto(srv.url + '__bench');
  await page.evaluate(async () => {
    window.M = await import('/src/duel/sound/mixdown.js');
    window.b64 = (f) => { const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  });
  page.on('crash', () => errors.push('page crashed'));
  return { page, errors, close: async () => { await context.close().catch(() => {}); await srv.close(); } };
}

// ------------------------------------------------------------------ analysis
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), h = len / 2;
    for (let i = 0; i < n; i += len) for (let k = 0, cr = 1, ci = 0; k < h; k++) {
      const a = i + k, b = a + h, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      const c = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = c;
    }
  }
}
const db = (x) => 20 * Math.log10(Math.max(1e-9, x));
const mixMono = (ch) => (ch.length === 1 ? ch[0] : ch[0].map((v, i) => (v + ch[1][i]) / 2));

const biquad = (s, b0, b1, b2, a1, a2) => { const y = new Float32Array(s.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < s.length; i++) { const v = b0 * s[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = s[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
/** What a laptop or phone speaker leaves of it: 24 dB/oct below 300 Hz (48 kHz). */
function small(x) {
  const w = 2 * Math.PI * 300 / 48000, c = Math.cos(w);
  for (const Q of [0.5412, 1.3066]) { const a = Math.sin(w) / 2 / Q, n = 1 + a; x = biquad(x, (1 + c) / 2 / n, -(1 + c) / n, (1 + c) / 2 / n, -2 * c / n, (1 - a) / n); }
  return x;
}
/** ITU-R BS.1770 weighting (48 kHz). */
function weigh(x) {
  return biquad(biquad(x, 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), 1, -2, 1, -1.99004745483398, 0.99007225036621);
}
/** Loudest window of `ms` (LUFS-like, both channels). */
export function loudest(ch, sr, ms) {
  const W = Math.max(1, Math.round(ms * sr / 1000)), K = ch.map(weigh), n = ch[0].length;
  let sum = 0, best = 0, where = 0;
  for (let i = 0; i < n + W; i++) {
    for (const k of K) { if (i < n) sum += k[i] * k[i]; if (i >= W && i - W < n) sum -= k[i - W] * k[i - W]; }
    if (sum > best) { best = sum; where = i; }
  }
  return { lufs: -0.691 + 10 * Math.log10(Math.max(1e-12, best / W / (ch.length === 1 ? 0.5 : 1))), at: Math.max(0, where - W / 2) / sr };   // a mono voice reaches both ears
}

const BANDS = 96, F0 = 40, F1 = 20000;
/** Log-frequency spectrogram: frames × BANDS in dB (0 = full-scale sine). */
function spectrum(x, sr, hop, N = 2048) {
  const frames = Math.max(1, Math.ceil(x.length / hop)), out = [], win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  const edge = (b) => F0 * Math.pow(F1 / F0, b / BANDS) * N / sr;
  for (let f = 0; f < frames; f++) {
    const re = new Float64Array(N), im = new Float64Array(N), o = f * hop - N / 2;
    for (let i = 0; i < N; i++) re[i] = (x[o + i] || 0) * win[i];
    fft(re, im);
    const row = new Float32Array(BANDS);
    for (let b = 0; b < BANDS; b++) {
      const a = edge(b), z = edge(b + 1), k0 = Math.max(1, Math.floor(a)), k1 = Math.min(N / 2 - 1, Math.max(k0, Math.ceil(z) - 1));
      let m = 0; for (let k = k0; k <= k1; k++) m = Math.max(m, re[k] * re[k] + im[k] * im[k]);
      row[b] = 10 * Math.log10(m / (N * N / 16) + 1e-12);
    }
    out.push(row);
  }
  return out;
}

export function measure(ch, sr, vol = 0) {
  const x = mixMono(ch); let peak = 0, sum = 0, at = 0;
  for (const c of ch) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > peak) { peak = a; at = i; } sum += c[i] * c[i]; }
  // 1 ms envelope: rise from -20 dB to the top, time until it stays 40 dB down
  const B = Math.round(sr / 1000), env = []; for (let i = 0; i < x.length; i += B) { let m = 0; for (let k = i; k < i + B && k < x.length; k++) m = Math.max(m, Math.abs(x[k])); env.push(m); }
  const top = Math.max(...env), ti = env.indexOf(top); let rise = ti; while (rise > 0 && env[rise - 1] > top * 0.1) rise--;
  let end = env.length - 1; while (end > 0 && env[end] < top * 0.01) end--;
  // long-term spectrum: centroid, share of 2-5 kHz, sharpest narrow peak above its surroundings
  const S = spectrum(x, sr, 480, 4096), mean = new Float64Array(BANDS); for (const r of S) for (let b = 0; b < BANDS; b++) mean[b] += Math.pow(10, r[b] / 10) / S.length;
  const f = (b) => F0 * Math.pow(F1 / F0, (b + 0.5) / BANDS); let num = 0, den = 0, bite = 0;
  for (let b = 0; b < BANDS; b++) { const e = mean[b]; num += e * f(b); den += e; if (f(b) > 2000 && f(b) < 5000) bite += e; }
  let ring = 0, ringF = 0; for (let b = 6; b < BANDS - 6; b++) { let s = 0, n = 0; for (let k = -6; k <= 6; k++) if (Math.abs(k) > 1) { s += mean[b + k]; n++; } const r = 10 * Math.log10(mean[b] / (s / n + 1e-14)); if (r > ring && mean[b] > den * 0.02) { ring = r; ringF = f(b); } }
  const L100 = loudest(ch, sr, 100), L400 = loudest(ch, sr, 400), S100 = loudest(ch.map(small), sr, 100);
  const r1 = (v) => Math.round(v * 10) / 10;
  return { s: +(x.length / sr).toFixed(2), peak: r1(db(peak)), rms: r1(db(Math.sqrt(sum / ch.length / x.length))), L100: r1(L100.lufs + vol), L400: r1(L400.lufs + vol), small: r1(S100.lufs + vol), peakMs: Math.round(at / sr * 1000), riseMs: ti - rise, endMs: end, centroid: Math.round(num / den), bite: Math.round(bite / den * 100), ring: r1(ring), ringHz: Math.round(ringF) };
}

const HEAT = [[0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99], [212, 72, 66], [245, 125, 21], [250, 193, 39], [252, 255, 164]];
const heat = (u) => { const x = Math.max(0, Math.min(0.9999, u)) * (HEAT.length - 1), i = x | 0, f = x - i; return HEAT[i].map((v, k) => v + (HEAT[i + 1][k] - v) * f); };

/** Spectrogram over a waveform, axis in seconds; `marks`: [[t, label]]. */
export function panel(img, ox, oy, w, h, ch, sr, { title = '', sub = '', marks = [], floor = -78, seconds = 0 } = {}) {
  const x = mixMono(ch), W = w - 34, wave = 40, H = h - 34 - wave, X = ox + 30, Y = oy + 22, span = seconds || x.length / sr;
  const S = spectrum(x, sr, Math.max(32, Math.round(span * sr / W)), span < 1 ? 1024 : 2048);
  box(img, ox, oy, w, h, [18, 18, 22]);
  text(img, title, ox + 4, oy + 3, [255, 255, 255], 1); text(img, sub, ox + 4, oy + 12, [160, 165, 175], 1);
  for (let px = 0; px < W; px++) { const r = S[px]; for (let py = 0; py < H; py++) { const b = Math.min(BANDS - 1, Math.floor((1 - (py + 0.5) / H) * BANDS)), c = r ? heat((r[b] - floor) / -floor) : [0, 0, 4], o = ((Y + py) * img.width + X + px) * 4; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255; } }
  for (const f of [100, 1000, 10000]) { const y = Y + H - Math.log(f / F0) / Math.log(F1 / F0) * H; line(img, X - 4, y, X, y, [200, 200, 200], 1); text(img, f >= 1000 ? f / 1000 + 'k' : f, ox + 3, y - 4, [150, 150, 150], 1); }
  const mid = Y + H + wave / 2 + 2, B = span * sr / W;
  for (let px = 0; px < W; px++) { let lo = 0, hi = 0; for (let i = Math.floor(px * B); i < (px + 1) * B && i < x.length; i++) { lo = Math.min(lo, x[i]); hi = Math.max(hi, x[i]); } box(img, X + px, mid - hi * wave / 2, 1, Math.max(1, (hi - lo) * wave / 2), [120, 190, 240]); }
  const step = [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].find((s) => span / s <= 10) || 20;
  for (let t = 0; t <= span + 1e-6; t += step) { const px = X + t / span * W; line(img, px, Y + H, px, Y + H + 3, [220, 220, 220], 1); text(img, +t.toFixed(2), px - 6, oy + h - 9, [150, 150, 150], 1); }
  marks.forEach(([t, s], i) => { const px = X + t / span * W; line(img, px, Y, px, Y + H, [90, 255, 200], 1, 0.45); text(img, s, Math.min(px + 2, ox + w - s.length * 6), Y + 2 + (i % 14) * 9, [130, 255, 215], 1); });
}

// ------------------------------------------------------------------ bench
async function bench(a) {
  const out = mkdirp(path.resolve(a.out && a.out !== true ? a.out : path.join(SHOTS_ROOT, 'duel', 'sound'))), browser = await launch(), res = [];
  try {
    const { page, errors, close } = await benchPage(browser), all = await page.evaluate(() => window.M.catalogue());
    const pats = String(a.sounds === true ? 'duel_*' : a.sounds).split(',').map((p) => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'));
    const defs = pats.flatMap((re) => all.filter((d) => re.test(d.name))).filter((d, i, l) => l.indexOf(d) === i);
    if (!defs.length) throw new Error(`no sound matches ${a.sounds}`);
    const vars = (d) => (a.vars === 'all' ? d.vars : Math.min(d.vars, +(a.vars || 1)));
    let bake = 0;
    for (const d of defs) for (let v = 0; v < vars(d); v++) {
      const r = await page.evaluate(async ([n, k]) => { const t = performance.now(), ch = await window.M.audition(n, k); return { ms: performance.now() - t, ch: ch.map(window.b64) }; }, [d.name, v]);
      const ch = r.ch.map(floats), m = measure(ch, 48000, d.vol); bake += r.ms;
      res.push({ d, v, ch, m, id: d.name + (vars(d) > 1 ? ':' + v : '') });
      if (a.wav) fs.writeFileSync(path.join(out, `${d.name}_${v}.wav`), wavBytes(ch.length === 1 ? [ch[0], ch[0]] : ch, 48000));
      console.log(`${(d.name + ':' + v).padEnd(30)} ${String(m.s).padStart(5)}s pk${String(m.peak).padStart(6)} L100${String(m.L100).padStart(6)} L400${String(m.L400).padStart(6)} small${String(m.small).padStart(6)} peak@${String(m.peakMs).padStart(4)} rise${String(m.riseMs).padStart(4)} -40dB@${String(m.endMs).padStart(5)} cen${String(m.centroid).padStart(5)} bite${String(m.bite).padStart(3)}% ring${String(m.ring).padStart(5)}@${m.ringHz} ${Math.round(r.ms)}ms`);
    }
    await close();
    console.log(`${res.length} buffers baked in ${(bake / 1000).toFixed(1)} s, ${(res.reduce((s, r) => s + r.ch.length * r.ch[0].length * 4, 0) / 1e6).toFixed(1)} MB${errors.length ? '\nERRORS ' + errors.join('\n') : ''}`);
    const cols = +(a.cols || 4), pw = +(a.cell || 400), ph = 230, per = cols * 5;
    for (let p = 0; p * per < res.length; p++) {
      const part = res.slice(p * per, (p + 1) * per), img = blank(cols * (pw + 4), Math.ceil(part.length / cols) * (ph + 4), [50, 50, 56, 255]);
      part.forEach((r, i) => panel(img, (i % cols) * (pw + 4), Math.floor(i / cols) * (ph + 4), pw, ph, r.ch, 48000, { title: r.id, sub: `vol ${r.d.vol} L100 ${r.m.L100} small ${r.m.small} cen ${r.m.centroid} bite ${r.m.bite}% ring ${r.m.ring}@${r.m.ringHz}` }));
      const f = path.join(out, `sheet${p ? p + 1 : ''}.png`); writePng(f, img); console.log(f);
    }
    if (a.like) alike(res);
    fs.writeFileSync(path.join(out, 'sounds.json'), JSON.stringify(res.map((r) => ({ name: r.d.name, variation: r.v, ...r.m })), null, 1));
    return errors.length ? 1 : 0;
  } finally { await browser.close(); }
}

/** How far apart two sounds are for an ear that only remembers shape: 16 bands × 24 steps of the first 1.2 s, level removed, the bass (which all blows share) held back by 9 dB. */
function alike(res) {
  const vec = res.map((r) => {
    const x = mixMono(r.ch), S = spectrum(small(x).map((v, i) => v + 0.35 * x[i]), 48000, 2400, 4096).slice(0, 24), v = [];
    let top = -200; for (const row of S) for (const x of row) top = Math.max(top, x);
    for (let f = 0; f < 24; f++) for (let b = 0; b < 16; b++) { let m = -200; if (S[f]) for (let k = 0; k < 6; k++) m = Math.max(m, S[f][b * 6 + k]); v.push(Math.max(0, (m - top + 48) / 48)); }
    const L = Math.hypot(...v); return v.map((x) => x / L);
  });
  const pairs = [];
  for (let i = 0; i < res.length; i++) for (let j = i + 1; j < res.length; j++) if (res[i].d !== res[j].d) pairs.push([vec[i].reduce((s, x, k) => s + x * vec[j][k], 0), res[i].id, res[j].id]);
  pairs.sort((x, y) => y[0] - x[0]);
  console.log('most alike (1 = same shape):\n' + pairs.slice(0, 24).map((p) => `  ${p[0].toFixed(3)}  ${p[1]}  ${p[2]}`).join('\n'));
}

// ------------------------------------------------------------------ soundtrack
/** Simulate a clip (or 'shot:name') undrawn and return { tape, timeline, clip }. */
export async function recordTape(browser, url, name, { seed = 1 } = {}) {
  const [clip] = selectClips(await fetchClips(browser, url), [name]);
  const cp = await ClipPage.open(browser, url, { duel: clip.duel, fast: true, viewport: { width: 320, height: 180 }, texq: 0.125, seed });
  try {
    await cp.page.evaluate(() => { window.__tape = window.__wand.ctx.audio.director.startTape(); });
    await cp.start(clip.name, { vm: true, stage: false });
    const frames = await cp.step(Math.ceil((clip.pressTick + clip.ms * 0.12) / 2), false);
    const json = await cp.page.evaluate(() => { const c = window.__wand.ctx; c.audio.director.stopTape(); return JSON.stringify({ ...window.__tape.toJSON(), errors: c.audio.stats.errors, unknown: c.audio.stats.unknown }); });
    const tape = JSON.parse(json);
    tape.seconds = frames.length / 60;
    return { tape, clip, timeline: await cp.timeline() };
  } finally { await cp.close(); }
}

export async function soundtrack({ clip, out, tapeFile = null, saveTape = false, seed = 1, seconds, tail = 0, music = true, ambience = true, only = null, levels = {}, gain = 0, sheet = false, quiet = false }) {
  const say = (s) => { if (!quiet) console.log(s); }, file = path.resolve(out), browser = await launch(), t0 = Date.now();
  let srv = null, bp = null;
  try {
    let tape, name = clip;
    if (tapeFile) { ({ tape, clip: name } = JSON.parse(fs.readFileSync(tapeFile, 'utf8'))); } else {
      srv = await buildAndServe();
      const r = await recordTape(browser, srv.url, clip, { seed }); tape = r.tape; name = r.clip.name;
      say(`     ${name}: ${tape.seconds.toFixed(2)} s, ${tape.events.length} cues (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      if (tape.errors.length || tape.unknown.length) say(`WARN ${[...tape.errors, ...tape.unknown.map((n) => 'unknown sound ' + n)].join(' | ')}`);
    }
    mkdirp(path.dirname(file));
    if (saveTape) fs.writeFileSync(file.replace(/\.wav$/, '') + '.tape.json', JSON.stringify({ clip: name, tape }));
    bp = await benchPage(browser);
    const t1 = Date.now();
    const r = await bp.page.evaluate(async ([tp, o]) => {
      const m = await window.M.mixdown(tp, { ...o, only: o.only ? new RegExp(o.only) : null });
      return { ...m, channels: m.channels.map(window.b64) };
    }, [tape, { seconds, tail, music, ambience, levels, only }]);
    const ch = r.channels.map(floats), m = measure(ch, r.sampleRate);
    fs.writeFileSync(file, wavBytes(ch, r.sampleRate, Math.pow(10, gain / 20)));
    if (bp.errors.length) say('WARN ' + bp.errors.join(' | '));
    if (sheet) {
      const w = Math.max(900, Math.min(2000, Math.round(tape.seconds * 420))), img = blank(w, 560, [0, 0, 0, 255]);
      const marks = tape.events.filter((e) => /^duel_/.test(e.name) && !e.loop).map((e) => [e.t, e.name.slice(5)]);
      panel(img, 0, 0, w, 560, ch, r.sampleRate, { title: name, sub: `peak ${m.peak} dB  loudest 0.1 s ${m.L100}  0.4 s ${m.L400}`, marks });
      writePng(file.replace(/\.wav$/, '') + '.png', img);
    }
    say(`ok   ${file}  ${(ch[0].length / r.sampleRate).toFixed(2)} s, peak ${m.peak} dBFS, loudest 0.4 s ${m.L400} LUFS, ${r.sounds} cues, at most ${r.voices} voices, mixed in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
    return { file, tape, measure: m, channels: ch, errors: bp.errors };
  } finally { if (bp) await bp.close(); await browser.close(); if (srv) await srv.close(); }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs();
  if (a.help || !(a.sounds || a.clip || a.shot || a.tape)) { console.log(HELP); process.exit(a.help ? 0 : 2); }
  if (a.sounds) process.exit(await bench(a));
  const clip = a.clip ? String(a.clip) : a.shot ? `shot:${a.shot}` : null;
  const levels = {}; if (a.levels) for (const p of String(a.levels).split(',')) { const [k, v] = p.split('='); levels[k] = +v; }
  const r = await soundtrack({
    clip, tapeFile: a.tape && a.tape !== true ? a.tape : null, saveTape: !!a['save-tape'],
    out: a.out && a.out !== true ? a.out : path.join(SHOTS_ROOT, 'duel', 'video', `${(clip || 'tape').replace(/[^\w.-]+/g, '_')}.wav`),
    seed: +(a.seed || 1), seconds: a.seconds ? +a.seconds : undefined, tail: +(a.tail || 0), gain: +(a.gain || 0),
    music: a.music !== false && !a['no-music'], ambience: a.ambience !== false && !a['no-ambience'], only: a.only || null, levels, sheet: !!a.sheet,
  });
  process.exit(r.errors.length || (r.tape.errors && r.tape.errors.length) ? 1 : 0);
}
