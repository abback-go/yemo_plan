#!/usr/bin/env node
// Offline audio render of named procedural sounds -> WAV + spectrogram PNG + metrics.
//   node tools/audio.mjs [--sounds a,b] [--out DIR]
// Critics cannot listen; they judge spectrograms, envelopes and the metrics.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { buildAndServe } from './lib/server.mjs';
import { launch, openPage, waitStatus } from './lib/browser.mjs';
import { parseArgs, list, mkdirp, PROJECT_DIR } from './lib/env.mjs';
const require = createRequire(import.meta.url);
const { PNG } = require('pngjs');

function wav(channels, sr) {
  const n = channels[0].length, ch = channels.length;
  const buf = Buffer.alloc(44 + n * ch * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * ch * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(ch, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * ch * 2, 28); buf.writeUInt16LE(ch * 2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * ch * 2, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(channels[c][i] * 32767))), 44 + (i * ch + c) * 2);
  return buf;
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = i + k, b = a + len / 2; const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr; } }
  }
}

function analyse(mono, sr) {
  let peak = 0, sum = 0, clip = 0, dc = 0, peakIdx = 0;
  for (let i = 0; i < mono.length; i++) { const v = mono[i], a = Math.abs(v); if (a > peak) { peak = a; peakIdx = i; } if (a >= 0.999) clip++; sum += v * v; dc += v; }
  const rms = Math.sqrt(sum / Math.max(1, mono.length));
  const db = (x) => +(20 * Math.log10(Math.max(1e-9, x))).toFixed(1);
  // spectrogram + centroid
  const N = 1024, hop = 256, frames = Math.max(1, Math.floor((mono.length - N) / hop));
  const H = 256, W = Math.min(1200, frames);
  const img = new PNG({ width: W, height: H });
  let cNum = 0, cDen = 0;
  for (let x = 0; x < W; x++) {
    const f = Math.floor(x * frames / W);
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = (mono[f * hop + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
    fft(re, im);
    const mags = new Float64Array(N / 2);
    for (let k = 0; k < N / 2; k++) { mags[k] = Math.hypot(re[k], im[k]); cNum += mags[k] * k * sr / N; cDen += mags[k]; }
    for (let y = 0; y < H; y++) {
      // log-frequency axis 30 Hz .. sr/2
      const fr = 30 * Math.pow((sr / 2) / 30, (H - 1 - y) / (H - 1));
      const k = Math.min(N / 2 - 1, Math.round(fr * N / sr));
      const v = Math.max(0, Math.min(1, (20 * Math.log10(mags[k] + 1e-9) + 90) / 90));
      const o = (y * W + x) * 4;
      img.data[o] = Math.round(255 * Math.min(1, v * 1.6)); img.data[o + 1] = Math.round(255 * Math.max(0, v * 1.6 - 0.6)); img.data[o + 2] = Math.round(255 * (v > 0.8 ? (v - 0.8) * 5 : 0.25 * v)); img.data[o + 3] = 255;
    }
  }
  return { img, metrics: { seconds: +(mono.length / sr).toFixed(3), peakDb: db(peak), rmsDb: db(rms), crestDb: +(db(peak) - db(rms)).toFixed(1), attackMs: +(peakIdx / sr * 1000).toFixed(1), clippedSamples: clip, dcOffset: +(dc / mono.length).toFixed(5), centroidHz: Math.round(cNum / Math.max(1e-9, cDen)) } };
}

export async function renderSounds({ sounds = null, out }) {
mkdirp(out);
const srv = await buildAndServe(); const browser = await launch();
const report = {};
let failed = 0;
try {
  const p0 = await openPage(browser, `${srv.url}?mode=audio&seed=1`);
  const st0 = await waitStatus(p0.page, ['done'], 300000);
  if (st0.status !== 'done') throw new Error(st0.error || st0.status);
  const names = sounds || await p0.page.evaluate(() => window.__wand.listSounds());
  await p0.close();
  for (const name of names) {
    const p = await openPage(browser, `${srv.url}?mode=audio&sound=${encodeURIComponent(name)}&seed=1`);
    const st = await waitStatus(p.page, ['done'], 300000);
    if (st.status !== 'done') { failed++; report[name] = { error: st.error || st.status }; console.log(`FAIL ${name}: ${(st.error || '').split('\n')[0]}`); await p.close(); continue; }
    const r = await p.page.evaluate(() => window.__wand.audio);
    await p.close();
    const chans = r.channels.map((c) => Float32Array.from(c));
    const mono = new Float32Array(chans[0].length);
    for (const c of chans) for (let i = 0; i < mono.length; i++) mono[i] += c[i] / chans.length;
    fs.writeFileSync(path.join(out, `${name}.wav`), wav(chans, r.sampleRate));
    const { img, metrics } = analyse(mono, r.sampleRate);
    fs.writeFileSync(path.join(out, `${name}.spec.png`), PNG.sync.write(img));
    report[name] = metrics;
    console.log(`ok   ${name.padEnd(28)} ${JSON.stringify(metrics)}`);
  }
} finally { await browser.close(); await srv.close(); }
fs.writeFileSync(path.join(out, 'audio-report.json'), JSON.stringify(report, null, 1));
return { report, failed };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs();
  const { failed } = await renderSounds({ sounds: list(a.sounds), out: path.resolve(a.out || path.join(PROJECT_DIR, 'shots', 'audio')) });
  process.exit(failed ? 1 : 0);
}
