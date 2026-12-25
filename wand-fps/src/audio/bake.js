// Offline baking of recipe defs into AudioBuffers (owner: audio).
//
// Every named sound is a recipe that builds a WebAudio graph on an
// OfflineAudioContext. The same function serves tools/audio.mjs
// (renderOffline, 48 kHz stereo) and the runtime cache (context sample rate).
// Variation i of sound `name` always uses rngFor(`audio:<name>:<i>`), so a
// bake is bit-for-bit reproducible and independent of call order (R2).

import { rngFor } from '../engine/rng.js';
import { Synth, finish } from './dsp.js';

/** Total rendered length (seconds) for a def (loops render the crossfade tail too). */
export function renderLength(def) {
  if (def.loop && def.loop.mode === 'xfade') return Math.max(def.dur, def.loop.len + (def.loop.x || 1));
  return def.dur;
}

/**
 * Render one variation of a def. Returns finished Float32Array channels
 * (mono when def.ch === 1), DC-blocked, faded and normalised per def.norm.
 */
export async function bakeChannels(name, def, variation, sampleRate) {
  const len = Math.max(1, Math.ceil(renderLength(def) * sampleRate));
  const oac = new OfflineAudioContext({ numberOfChannels: 2, length: len, sampleRate });
  const out = new GainNode(oac, { gain: 1 });
  out.connect(oac.destination);
  const S = new Synth(oac, out, rngFor(`audio:${name}:${variation}`), { variation, name });
  await def.recipe(S, variation);
  const buf = await oac.startRendering();
  const channels = [buf.getChannelData(0).slice(), buf.getChannelData(1).slice()];
  return finish(channels, sampleRate, def);
}

/**
 * Preview render (tools/audio.mjs): defs with `preview` sequence several
 * variations on a timeline (music phrases, ambience one-shot clusters).
 * preview: { seq: [[variation, offsetSeconds, gainDb?], ...], dur }
 */
export async function bakePreview(name, def, sampleRate) {
  const pv = def.preview;
  if (!pv) return bakeChannels(name, def, 0, sampleRate);
  const parts = [];
  for (const [v] of pv.seq) if (!parts[v]) parts[v] = await bakeChannels(name, def, v, sampleRate);
  const n = Math.ceil(pv.dur * sampleRate);
  const out = [new Float32Array(n), new Float32Array(n)];
  for (const [v, off, gdb = 0] of pv.seq) {
    const p = parts[v], o = Math.floor(off * sampleRate), g = Math.pow(10, gdb / 20);
    for (let c = 0; c < 2; c++) {
      const src = p[Math.min(c, p.length - 1)], dst = out[c];
      for (let i = 0; i < src.length && o + i < n; i++) dst[o + i] += src[i] * g;
    }
  }
  // fade the cut end so the preview never ends on a click
  const fo = Math.min(n, Math.round(0.05 * sampleRate));
  for (const c of out) for (let i = 0; i < fo; i++) c[n - 1 - i] *= i / fo;
  // keep the requested ceiling after summing overlapping tails
  const ceil = Math.pow(10, ((def.norm && def.norm.peak) ?? -1) / 20);
  let peak = 0;
  for (const c of out) for (let i = 0; i < n; i++) { const a = Math.abs(c[i]); if (a > peak) peak = a; }
  if (peak > ceil) { const g = ceil / peak; for (const c of out) for (let i = 0; i < n; i++) c[i] *= g; }
  return out;
}

/**
 * Runtime buffer cache with a prioritised bake queue (play mode only). One bake at a
 * time while someone plays; `lanes` > 1 renders side by side behind a loading screen. Exists before the AudioContext so baking can start during the title
 * screen; AudioBuffers are context-independent.
 */
export class BakeCache {
  constructor(sounds, { sampleRate = 48000, warn = null } = {}) {
    this.sounds = sounds; this.sr = sampleRate; this.warn = warn;
    this.buffers = new Map(); this.pending = new Map(); this.queue = [];
    this.busy = 0; this.lanes = 1; this.seq = 0; this.failed = 0;
  }
  has(name, v) { return this.buffers.has(`${name}:${v}`); }
  get(name, v) { return this.buffers.get(`${name}:${v}`); }
  /** Promise<AudioBuffer> for (name, variation). Higher prio jumps the queue. */
  bake(name, v, prio = 0) {
    const key = `${name}:${v}`;
    const have = this.buffers.get(key);
    if (have) return Promise.resolve(have);
    let p = this.pending.get(key);
    if (p) {
      const job = this.queue.find((j) => j.key === key);
      if (job && job.prio < prio) { job.prio = prio; this._sort(); }
      return p;
    }
    p = new Promise((resolve, reject) => { this.queue.push({ key, name, v, prio, resolve, reject, seq: ++this.seq }); });
    this.pending.set(key, p);
    this._sort();
    this._pump();
    return p;
  }
  prebake(names, prio = -1) {
    for (const n of names) {
      const def = this.sounds[n]; if (!def) continue;
      for (let v = 0; v < (def.vars || 1); v++) this.bake(n, v, prio).catch(() => {});
    }
  }
  _sort() { this.queue.sort((a, b) => b.prio - a.prio || a.seq - b.seq); }
  async _pump() {
    if (this.busy >= this.lanes) return;
    this.busy++;
    while (this.queue.length && this.busy <= this.lanes) {
      const job = this.queue.shift();
      try {
        // def.rate: runtime bake rate for band-limited material (music, dark beds): half the memory
        const def = this.sounds[job.name], sr = def.rate || this.sr;
        const ch = await bakeChannels(job.name, def, job.v, sr);
        const buf = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: sr });
        ch.forEach((c, i) => buf.copyToChannel(c, i));
        this.buffers.set(job.key, buf);
        job.resolve(buf);
      } catch (e) {
        this.failed++;
        if (this.warn) this.warn(`bake ${job.key} failed: ${e && e.message}`);
        job.reject(e);
      }
      this.pending.delete(job.key);
      await new Promise((r) => setTimeout(r, 0));   // yield between bakes
    }
    this.busy--;
  }
  /** How many bakes may run side by side. */
  setLanes(n) { this.lanes = n; for (let i = this.busy; i < n; i++) this._pump(); }
}
