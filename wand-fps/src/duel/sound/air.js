// OWNER: duel/sound. The air a flourish moves: one held whistle per family whose loudness and pitch
// follow the tip of the blade as it is SEEN, read from the clip that is playing (motion/clip.js). A new
// clip, a changed key or a new time in motion/clips/ therefore changes the sound by itself.
//
//   speed   px per 60 Hz picture at 720 lines (the measure of tools/strip.mjs), smoothed over 25 ms
//   level   grows with the speed, 0 below FLOOR; the whole curve is bent to one height per family,
//           so that a slow figure (circle) is as present as a fast one (wrist)
//   ring    between the beats 'write' and 'close' every round is a swell of its own (0 … 1 … 0), the later
//           one louder and higher, silent before the ring closes: then only the closing tap is heard
//   dart    a dart or a snap after the last beat of a figure has its own one-shot (index.js BEATS): no whistle
import { PoseV, CH, sampleClip } from '../motion/clip.js';
import * as THREE from 'three';

const HZ = 120, AHEAD = 0.014;                             // s the curve is read ahead: the smoothing of a volume change and the slope of the loop
const PX = 720 / 2 / Math.tan(28 * Math.PI / 180) / 60;    // rad/s → px per picture (vmFov 56)
const FLOOR = 7;                                           // px per picture: slower than this moves no air
const SWELL = [0.4, 0.93, 0.022, 0.06], EARLY = 0.01;           // a round comes up until its tip is fastest (at least and at most this share of its way), is gone in so many s (between two rounds slower), so long before the ring is whole
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x) => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); };

/**
 * One voice per family. vol: loudness of the fastest moment, pow: how steeply loudness follows speed, bite: how much a
 * swing stands out from what is around it, f: [slowest, fastest] playback rate, rise: how much quieter and lower the
 * figure begins than it ends, until: beats after which it has no whistle left, ring: a cue on top of every swing.
 */
export const VOICES = {
  wrist: { name: 'duel_air_wrist', vol: 1, pow: 1.4, bite: 1.8, f: [0.6, 1.3], until: ['stop'], rise: 0.4, ring: 'duel_wrist_ring' },
  circle: { name: 'duel_air_circle', vol: 1, pow: 0.7, bite: 0, f: [0.72, 1.24], until: ['close'], rise: 0.3 },
  reverse: { name: 'duel_air_reverse', vol: 1, pow: 1.1, bite: 0.6, f: [0.75, 1.25], until: [], rise: 0 },
  salute: { name: 'duel_air_salute', vol: 1, pow: 1.1, bite: 0.6, f: [0.6, 1.25], until: [], rise: 0 },
  roll: { name: 'duel_air_wrist', vol: 0.7, pow: 1.3, bite: 1.2, f: [0.66, 1.12], until: [], rise: 0.2 },
  arc: { name: 'duel_air_circle', vol: 0.7, pow: 1.2, bite: 0.3, f: [0.8, 1.2], until: [], rise: 0.2 },
  snap: { name: 'duel_air_wrist', vol: 0.75, pow: 1.4, bite: 1, f: [0.8, 1.45], until: [], rise: 0 },
};

/** Tip of the blade as a direction from the eye. */
const _p = new THREE.Vector3(), _o = new THREE.Vector3();
export function tipAt(clip, t, gripToTip, pose, out) {
  sampleClip(clip, t, pose);
  const x = pose.x;
  _p.set(0, 0, -gripToTip).applyQuaternion(pose.qS).add(_o.set(x[CH.Sp], x[CH.Sp + 1], x[CH.Sp + 2]));
  return out.copy(_p.applyQuaternion(pose.qR).add(_o.set(x[CH.Rp], x[CH.Rp + 1], x[CH.Rp + 2]))).normalize();
}

/** Curves of a clip, one value per tick: { voice, level[], rate[], px[] }, or null when it has no whistle. */
export function score(clip, gripToTip) {
  const voice = VOICES[clip.family] || VOICES[clip.name] || VOICES[(clip.name || '').split('_')[0]];
  if (!voice || !clip.tracks || !clip.tracks.R) return null;
  const n = Math.ceil(Math.min(clip.end || clip.dur || 1, 3) * HZ) + 2, pose = new PoseV(), at = [];
  for (let i = 0; i <= n; i++) at.push(tipAt(clip, i / HZ, gripToTip, pose, new THREE.Vector3()));
  const raw = at.map((v, i) => (i ? v.angleTo(at[i - 1]) * HZ * PX : 0)); raw[0] = raw[1];
  const soften = (r) => raw.map((_, i) => { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const v = raw[i + k]; if (v !== undefined) { const g = r + 1 - Math.abs(k); s += v * g; w += g; } } return s / w; });
  const px = soften(2), slow = soften(4);                   // what the eye sees; the same without its small jerks, for the ear
  const beat = (name) => { const b = (clip.beats || []).filter((x) => x[1] === name).map((x) => x[0]); return b.length ? b : null; };
  const out = clip.out || [clip.dur, clip.dur], win = new Array(n + 1), lift = new Array(n + 1).fill(0);
  let last = Infinity; for (const u of voice.until) { const b = beat(u); if (b) last = Math.min(last, b[b.length - 1]); }
  const write = beat('write'), close = beat('close');
  let phase = null;
  if (write && close) {                                    // how far round the ring the tip is: heading seen from the ring's middle
    const a = Math.round(write[0] * HZ), b = Math.min(n, Math.round(close[0] * HZ)), run = [0];
    let sum = 0;
    for (let i = a + 1; i <= b; i++) { sum += Math.max(0.2, raw[i]); run.push(sum); }
    const rounds = Math.max(1, Math.round(clip.rounds || turns(at, a, b)));
    phase = (i) => (i < a ? -1 : i >= b ? rounds : run[i - a] / sum * rounds);
    phase.rounds = rounds;
    phase.up = Array.from({ length: rounds }, (_, k) => { let top = -1; for (let i = a; i < b; i++) if (Math.floor(phase(i)) === k && (top < 0 || px[i] > px[top])) top = i; return clamp(phase(top) - k, SWELL[0], SWELL[1]); });
    phase.end = Array.from({ length: rounds }, (_, k) => { if (k === rounds - 1) return close[0] - EARLY; let i = a; while (i < b && phase(i) < k + 1) i++; return i / HZ; });
  }
  let top = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / HZ;
    let w = smooth((last - t) / 0.03) * (1 - smooth((t - out[0]) / Math.max(0.02, out[1] - out[0])));
    if (phase) {
      const r = phase(i), k = Math.floor(r);
      if (r < 0) w *= 0.3; else if (r >= phase.rounds) w = 0;
      else {
        const late = phase.rounds > 1 ? k / (phase.rounds - 1) : 1;
        w *= smooth((r - k) / phase.up[k]) * smooth((phase.end[k] - t) / SWELL[k === phase.rounds - 1 ? 2 : 3]) * (0.62 + 0.38 * late);
        lift[i] = phase.rounds > 1 ? 0.26 * late : 0;
      }
    }
    win[i] = w;
    if (w > 0.05) top = Math.max(top, px[i]);
  }
  const level = [], rate = [], mean = (i) => { let v = 0, w = 0; for (let k = -7; k <= 7; k++) if (px[i + k] !== undefined) { v += px[i + k]; w++; } return Math.max(FLOOR, v / w); };
  // rounds and passes climb: the second swing of a figure is the louder and the higher one
  for (let i = 0; i <= n; i++) {
    const u = clamp((Math.min(px[i], slow[i]) - FLOOR) / Math.max(12, top - FLOOR), 0, 1), late = clamp(i / HZ / Math.min(last, out[0]), 0, 1);
    level.push(voice.vol * win[i] * Math.pow(u, voice.pow) * Math.min(1.5, Math.pow(slow[i] / mean(i), voice.bite)) * (1 - voice.rise * (1 - late)));
    rate.push(voice.f[0] + (voice.f[1] - voice.f[0]) * Math.pow(u, 0.8) * (1 - 0.35 * voice.rise * (1 - late)) + lift[i]);
  }
  const loud = Math.max(...level) || 1; if (voice.bite) for (let i = 0; i <= n; i++) level[i] *= voice.vol / loud;      // however fast this clip is
  const swings = [];                                       // its separate strokes: a top with a dip of a tenth on both sides
  for (let i = 1, low = level[0], top1 = -1; i <= n; i++) {
    if (top1 < 0 || level[i] > level[top1]) { if (level[i] - low > 0.1 * voice.vol) top1 = i; else low = Math.min(low, level[i]); }
    if (top1 >= 0 && level[top1] - level[i] > 0.1 * voice.vol) { swings.push({ t: top1 / HZ, level: level[top1] }); low = level[i]; top1 = -1; }
  }
  return { voice, level, rate, px, swings, end: n / HZ };
}
/** Turns the tip makes about the middle of what it draws. */
function turns(at, a, b) {
  const m = new THREE.Vector3(); for (let i = a; i <= b; i++) m.add(at[i]); m.normalize();
  const x = new THREE.Vector3(0, 1, 0).cross(m).normalize(), y = m.clone().cross(x);
  let sum = 0, was = null;
  for (let i = a; i <= b; i++) { const h = Math.atan2(at[i].dot(y), at[i].dot(x)); if (was !== null) { let d = h - was; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; sum += d; } was = h; }
  return Math.abs(sum) / (2 * Math.PI);
}

/** cue(name, opts) → handle. update() once per tick, after motion. */
export function createAir(duel, cue) {
  const scores = new Map();
  let live = null;                                          // { clip, serial, h, level, rate }
  const at = (list, t) => { const x = clamp(t * HZ, 0, list.length - 1.001), i = Math.floor(x); return list[i] + (list[i + 1] - list[i]) * (x - i); };
  const drop = (fade = 0.045) => { if (live) { if (live.h) live.h.stop(fade); live = null; } };
  const of = (name) => {
    if (!scores.has(name)) { const c = duel.motion.clips && duel.motion.clips.get(name); scores.set(name, c && c.beats ? score(c, duel.arms.BLADE.gripToTip) : null); }
    return scores.get(name);
  };
  return {
    get live() { return live; },
    of, stop: drop,
    /** gain: loudness of the whole figure (links are quieter). */
    update(gain = 1) {
      const p = duel.motion && duel.motion.playing, sc = p && !p.tail ? of(p.name) : null;
      if (!sc || (live && (live.name !== p.name || p.t < live.t - 0.02))) drop();
      if (!sc) return;
      const t = p.t + AHEAD, lv = at(sc.level, t), rt = at(sc.rate, t);
      if (!live) { if (lv < 0.004 || t > sc.end) return; live = { name: p.name, t: p.t, h: cue(sc.voice.name, { volume: lv * gain, pitch: rt, fadeIn: 0.01 }), level: lv, rate: rt }; return; }
      if (sc.voice.ring) for (const s of sc.swings) if (s.t > live.t + AHEAD && s.t <= t) cue(sc.voice.ring, { volume: s.level * gain, pitch: 0.7 + 0.4 * s.level / sc.voice.vol, pan: 0.2 });
      live.t = p.t;
      if (!live.h) return;
      if (Math.abs(lv - live.level) > 0.004) { live.level = lv; live.h.setVolume(lv * gain, 0.007); }
      if (lv > 0.004 && Math.abs(rt - live.rate) > 0.004) { live.rate = rt; live.h.setPitch(rt, 0.01); }
      if (t > sc.end) drop();
    },
  };
}
