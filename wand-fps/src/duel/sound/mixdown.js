// OWNER: duel/sound. Turns a tape (src/audio/tape.js) into sound: the game's own engine and music
// scheduler run on an OfflineAudioContext and get the recorded calls at their recorded times, so
// panning, distance, occlusion, hall reverb, ducking, slow motion and bus levels are the game's.
// Page side of tools/soundtrack.mjs; the game never imports it.
import { SOUNDS } from '../../audio/sounds/index.js';
import { BakeCache, bakeChannels } from '../../audio/bake.js';
import { AudioEngine } from '../../audio/engine.js';
import { Music } from '../../audio/music.js';
import { irBufferFor } from '../../audio/dsp.js';

const RATE = 48000, QUANTUM = 128 / RATE;
const LATENCY = 576;                    // samples (12 ms): look-ahead of the two compressors on the master bus; cut off, so that 0 s is 0 s

/**
 * Chromium loads its head model with the first HRTF panner, on another thread; an OFFLINE render that meets
 * a panner before that is done can stall for ever. A realtime panner stays silent until the model is there:
 * listen to one, and keep it (the model is dropped with its last user).
 */
let ears = null;
async function loadEars() {
  if (ears) return;
  const c = ears = new AudioContext({ sampleRate: RATE }), an = new AnalyserNode(c), x = new Float32Array(an.fftSize), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const o = new OscillatorNode(c), p = new PannerNode(c, { panningModel: 'HRTF', positionX: 1 });
  o.connect(p); p.connect(an); an.connect(new GainNode(c, { gain: 0 })).connect(c.destination); o.start();
  await Promise.race([c.resume(), wait(1000)]);
  for (let i = 0; i < 1000; i++) { an.getFloatTimeDomainData(x); if (x.some((v) => v !== 0)) break; await wait(20); if (c.state !== 'running' && i > 100) break; }
  o.stop();
}

/**
 * tape: what Tape.toJSON() gave. opts: { seconds (default: length of the tape), tail (s), music, ambience: bool,
 * levels: { sfx, music, ambience, ui } linear }. Returns { sampleRate, channels: [Float32Array, Float32Array], voices }.
 */
export async function mixdown(tape, { seconds = tape.seconds, tail = 0, music = true, ambience = true, levels = {}, only = null, warn = () => {} } = {}) {
  const total = seconds + tail + LATENCY / RATE;
  await loadEars();
  const oac = new OfflineAudioContext({ numberOfChannels: 2, length: Math.ceil(total * RATE), sampleRate: RATE });
  const cache = new BakeCache(SOUNDS, { sampleRate: RATE, warn });
  const wanted = (ev) => SOUNDS[ev.name] && (ambience || (SOUNDS[ev.name].bus || 'sfx') !== 'ambience') && (!only || only.test(ev.name));
  const events = tape.events.filter(wanted);

  // ---- everything is baked before the first sample
  for (const ev of events) await cache.bake(ev.name, ev.variation);
  if (music) for (const [n, k] of [['mus_bed', 4], ['mus_combat', 4]]) for (let v = 0; v < k; v++) await cache.bake(n, v);
  for (const m of tape.mix) { if (m[1] === 'reverb') irBufferFor(m[2], RATE); if (m[1] === 'cue' && SOUNDS[m[2]]) await cache.bake(m[2], 0); }

  const engine = new AudioEngine(SOUNDS, cache, { ac: oac, pickVariation: () => 0, occluded: (p, h) => (h && h.ear ? h.ear.occluded : 0), warn });
  for (const k in levels) engine.setBusLevel(k, levels[k]);
  const score = music ? new Music(engine) : null;

  // ---- the tape as one list of calls in time
  const jobs = [];
  const at = (t, fn, order = 1) => jobs.push({ t: Math.max(0, t), fn, order, i: jobs.length });
  for (const ev of events) {
    const ear = { occluded: 0, p: ev.position ? { ...ev.position } : null };
    let h = null;
    for (const [t, o] of ev.occl) at(t, () => { ear.occluded = o; }, 0);
    for (const [t, x, y, z] of ev.track) at(t, () => { ear.p.x = x; ear.p.y = y; ear.p.z = z; }, 0);
    at(ev.t, () => {
      const o = { variation: ev.variation, volume: ev.volume, pitch: ev.pitch, pan: ev.pan, loop: ev.loop, fadeIn: ev.fadeIn, at: ev.t };
      if (ev.send != null) o.send = ev.send;
      if (ev.bus) o.bus = ev.bus;
      if (ear.p) o.follow = () => ear.p;
      h = engine.play(ev.name, o);
      if (h) h.ear = ear;
    });
    for (const [t, v, tau] of ev.env) at(t, () => h && h.setVolume(v, tau), 2);
    for (const [t, v, tau] of ev.bend) at(t, () => h && h.setPitch(v, tau), 2);
    if (ev.stop) at(ev.stop.t, () => h && h.stop(ev.stop.fade), 3);
  }
  for (const [t, op, ...a] of tape.mix) {
    at(t, () => {
      if (op === 'duck') engine.duck(...a); else if (op === 'concuss') engine.concuss(...a);
      else if (op === 'lowHealth') engine.setLowHealth(a[0]); else if (op === 'reverb') engine.setReverb(a[0], a[1]); else if (op === 'rate') engine.setRate(a[0], a[1]);
      else if (score && op === 'mood') score.setMood(a[0]); else if (score && op === 'intensity') score.setIntensity(a[0]); else if (score && op === 'cue') score.cue(a[0]);
    }, 0);
  }
  for (const v of tape.view) {
    at(v[0], () => {
      const now = oac.currentTime;
      // 'ended' events arrive late in an offline render: retire finished voices by the clock
      for (const h of engine.voices) if (h.alive && h.started && !h.loop && h.nodes && now > h.startTime + h.nodes.src.buffer.duration / (h.opts.pitch || 1) / 0.4) h.alive = false;
      engine.update({ position: { x: v[1], y: v[2], z: v[3] }, forward: { x: v[4], y: v[5], z: v[6] }, up: { x: v[7], y: v[8], z: v[9] } });
      if (score) score.update();
    }, 4);
  }
  // the music has to keep looking ahead after the tape ran out
  const end = tape.view.length ? tape.view[tape.view.length - 1][0] : 0;
  if (score) for (let t = end + 0.5; t < total; t += 0.5) at(t, () => score.update(), 4);
  jobs.sort((a, b) => a.t - b.t || a.order - b.order || a.i - b.i);

  // ---- replay: stop the offline clock one quantum before each group of calls
  let k = 0, peakVoices = 0, fail = null;
  const run = (until) => { while (k < jobs.length && jobs[k].t <= until + 1e-9) jobs[k++].fn(); peakVoices = Math.max(peakVoices, engine.activeVoices()); };
  const next = () => {
    if (k >= jobs.length) return;
    const t = Math.max(oac.currentTime + QUANTUM, jobs[k].t - QUANTUM);
    if (t >= total - QUANTUM) return;
    oac.suspend(t).then(() => { run(t + QUANTUM * 1.01); next(); oac.resume(); }).catch((e) => { fail = e; });
  };
  run(0);
  next();
  const buf = await oac.startRendering();
  if (fail) throw fail;
  return { sampleRate: RATE, channels: [buf.getChannelData(0).slice(LATENCY), buf.getChannelData(1).slice(LATENCY)], voices: peakVoices, jobs: jobs.length, sounds: events.length };
}

/** One variation of a sound, exactly as the game bakes it. */
export const audition = (name, variation) => bakeChannels(name, SOUNDS[name], variation, RATE);
export function catalogue() {
  return Object.keys(SOUNDS).map((name) => { const d = SOUNDS[name]; return { name, cat: d.cat, bus: d.bus || 'sfx', dur: d.dur, vars: d.vars || 1, vol: d.vol || 0, loop: !!d.loop, desc: d.desc }; });
}
