// Realtime WebAudio engine (owner: audio). Created ONLY in play mode, after a
// user gesture, while ctx.flags.audio is true (see index.js). Never imported
// into a code path that runs in capture/playtest/audio modes.
//
// Graph:
//   voice ─ gain ─ [occlusion LP] ─ [HRTF panner | stereo panner] ─▶ bus in
//                └─ send ───────────────────────────────────────────▶ reverb in
//   sfx in ─ sfxFilter(low health / concussion LP) ─ sfx gain ─┐
//   reverb in ─ HP ─ convolver A/B (zone crossfade) ─ return ──┘(into sfxFilter)
//   music in ─ duck ─ gain ─┐   ambience in ─ duck ─ gain ─┐   ui in ─ gain ─┐
//   master ◀────────────────┴──────────────────────────────┴───────────────┘
//   master ─ pause LP ─ glue compressor ─ limiter ─ trim ─ destination
//
// Buffers come from the shared BakeCache (bake.js): baked lazily with
// OfflineAudioContext through a single-flight queue.

import { irBufferFor } from './dsp.js';

const dB = (d) => Math.pow(10, d / 20);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const BAKE_RATE = 48000;
export const BUS_LEVELS = { sfx: dB(-1), music: dB(-9), ambience: dB(-4), ui: dB(-3) };
const MAX_VOICES = 56;
const OCCLUDED_HZ = 900;
const OPEN_HZ = 20000;

function setParam(p, v, now, tau = 0) {
  if (!p) return;
  if (tau <= 0) { p.cancelScheduledValues(now); p.setValueAtTime(v, now); } else p.setTargetAtTime(v, now, tau);
}
function holdParam(p, now) {
  if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(now);
  else { const v = p.value; p.cancelScheduledValues(now); p.setValueAtTime(v, now); }
}

export class AudioEngine {
  /**
   * @param {object} sounds  name -> def catalogue
   * @param {BakeCache} cache shared buffer cache (bake.js)
   * @param {object} hooks   { pickVariation(name, def) -> int, occluded(pos, voice) -> bool, warn(msg),
   *                           ac: an OfflineAudioContext to play into (soundtracks) instead of the speakers }
   */
  constructor(sounds, cache, hooks) {
    this.sounds = sounds;
    this.cache = cache;
    this.hooks = hooks;
    let ac = hooks.ac || null;
    this.offline = !!ac;
    if (!ac) {
      try { ac = new AudioContext({ latencyHint: 'interactive', sampleRate: BAKE_RATE }); }
      catch (e) { ac = new AudioContext({ latencyHint: 'interactive' }); }
    }
    this.ac = ac;
    this.sr = ac.sampleRate;
    this.voices = [];
    this.paused = false;
    this._occlusionCursor = 0;
    this._lastNow = 0;
    this._build();
    // the browser loads its head model on a thread with the first such panner, which is silent until then: ask now, not with the first placed sound
    this.ears = new PannerNode(ac, { panningModel: 'HRTF' });
  }

  _build() {
    const ac = this.ac;
    const G = (v = 1) => new GainNode(ac, { gain: v });
    // master chain
    this.master = G(1);
    this.pauseLP = new BiquadFilterNode(ac, { type: 'lowpass', frequency: OPEN_HZ, Q: 0.6 });
    this.glue = new DynamicsCompressorNode(ac, { threshold: -14, knee: 8, ratio: 2.5, attack: 0.01, release: 0.25 });
    this.limiter = new DynamicsCompressorNode(ac, { threshold: -2.5, knee: 0, ratio: 20, attack: 0.001, release: 0.09 });
    this.trim = G(dB(-0.5));
    this.master.connect(this.pauseLP); this.pauseLP.connect(this.glue); this.glue.connect(this.limiter);
    this.limiter.connect(this.trim); this.trim.connect(ac.destination);
    // buses
    this.bus = {};
    // sfx: in -> filter -> gain -> master
    const sfxIn = G(1), sfxFilter = new BiquadFilterNode(ac, { type: 'lowpass', frequency: OPEN_HZ, Q: 0.5 }), sfxGain = G(BUS_LEVELS.sfx);
    sfxIn.connect(sfxFilter); sfxFilter.connect(sfxGain); sfxGain.connect(this.master);
    this.bus.sfx = { in: sfxIn, gain: sfxGain, filter: sfxFilter };
    for (const name of ['music', 'ambience']) {
      const i = G(1), duck = G(1), g = G(BUS_LEVELS[name]);
      i.connect(duck); duck.connect(g); g.connect(this.master);
      this.bus[name] = { in: i, duck, gain: g };
    }
    // ambience shares the sfx filter (low health / concussion muffles the world)
    this.bus.ambience.gain.disconnect(); this.bus.ambience.gain.connect(sfxFilter);
    const uiIn = G(1), uiGain = G(BUS_LEVELS.ui); uiIn.connect(uiGain); uiGain.connect(this.master);
    this.bus.ui = { in: uiIn, gain: uiGain };
    // zone reverb: send bus -> HP -> convolver(s) -> return -> sfx filter
    this.revIn = G(1);
    this.revHP = new BiquadFilterNode(ac, { type: 'highpass', frequency: 170, Q: 0.6 });
    this.revLP = new BiquadFilterNode(ac, { type: 'lowpass', frequency: 9000, Q: 0.6 });
    this.revOut = G(dB(-3));
    this.revIn.connect(this.revHP); this.revHP.connect(this.revLP);
    this.revOut.connect(sfxFilter);
    this.reverb = null;     // { type, conv, gain }
    this.setReverb('open', 0);
    // ducking state
    this.duckUntil = 0; this.duckDepth = 1;
    this.lowHealth = 0; this.concussUntil = 0;
    this.rate = 1;                 // setRate()
  }

  get now() { return this.ac.currentTime; }
  get running() { return this.offline || this.ac.state === 'running'; }
  resume() { if (this.ac.state !== 'running' && this.ac.state !== 'closed') return this.ac.resume().catch(() => {}); return Promise.resolve(); }
  suspend() { if (this.ac.state === 'running') return this.ac.suspend().catch(() => {}); return Promise.resolve(); }

  // ------------------------------------------------------------- baking
  bake(name, v, prio = 0) { return this.cache.bake(name, v, prio); }
  prebake(names, prio = -1) { this.cache.prebake(names, prio); }
  has(name, v) { return this.cache.has(name, v); }

  // ------------------------------------------------------------- voices
  /**
   * Start a voice. opts: { position(Vector3-like), follow()->pos, volume(linear),
   * pitch, loop, bus, send, pan, at(ctx seconds), variation, fadeIn, maxLate }
   * Returns a handle immediately (the buffer may still be baking).
   */
  play(name, opts = {}) {
    const def = this.sounds[name];
    if (!def) return null;
    let v = opts.variation != null ? opts.variation : this.hooks.pickVariation(name, def);
    if (opts.variation == null && !this.cache.has(name, v)) {
      // not baked yet: fall back to any ready variation, bake the wanted one in the background
      for (let k = 1; k < (def.vars || 1); k++) { const w = (v + k) % def.vars; if (this.cache.has(name, w)) { this.cache.bake(name, v, 1).catch(() => {}); v = w; break; } }
    }
    const h = { name, def, alive: true, started: false, nodes: null, position: opts.position ? { x: opts.position.x, y: opts.position.y, z: opts.position.z } : null, follow: opts.follow || null, occl: 0, occlT: 0, prio: def.prio || 1, t0: this.now, loop: !!(opts.loop || def.loop), stopAt: 0, opts };
    h.stop = (fade) => this.stop(h, fade);
    h.setVolume = (x, tau = 0.05) => { h.opts.volume = x; if (h.nodes) setParam(h.nodes.gain.gain, dB(def.vol || 0) * x, this.now, tau); };
    h.setPitch = (x, tau = 0.03) => { h.opts.pitch = x; if (h.nodes) setParam(h.nodes.src.playbackRate, x * (this._rated(h) ? this.rate : 1), this.now, tau); };
    h.setPosition = (p) => { if (!h.position) h.position = { x: 0, y: 0, z: 0 }; h.position.x = p.x; h.position.y = p.y; h.position.z = p.z; };
    const buf = this.cache.get(name, v);
    const requested = this.now;
    if (buf) this._start(h, buf, opts.at);
    else {
      const maxLate = opts.maxLate != null ? opts.maxLate : (h.loop || def.cat === 'music' ? 1e9 : 0.12);
      this.bake(name, v, 5).then((b) => {
        if (!h.alive) return;
        const late = this.now - requested;
        if (late > maxLate) { h.alive = false; return; }
        this._start(h, b, opts.at && opts.at > this.now ? opts.at : undefined);
      }).catch(() => { h.alive = false; });
    }
    this.voices.push(h);
    this._enforceLimits(h);
    return h;
  }

  _start(h, buf, at) {
    const ac = this.ac, def = h.def, o = h.opts;
    const t = at != null ? Math.max(at, ac.currentTime) : ac.currentTime;
    const src = new AudioBufferSourceNode(ac, { buffer: buf, loop: h.loop, playbackRate: (o.pitch || 1) * (this._rated(h) ? this.rate : 1) });
    const gain = new GainNode(ac, { gain: 0 });
    const level = dB(def.vol || 0) * (o.volume != null ? o.volume : 1);
    if (o.fadeIn) { gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + o.fadeIn); }
    else gain.gain.setValueAtTime(level, t);
    src.connect(gain);
    let tail = gain, panner = null, lp = null, sp = null;
    const busName = o.bus || def.bus || 'sfx';
    const bus = this.bus[busName] || this.bus.sfx;
    if (h.position || h.follow) {
      lp = new BiquadFilterNode(ac, { type: 'lowpass', frequency: OPEN_HZ, Q: 0.5 });
      panner = new PannerNode(ac, {
        panningModel: def.hrtf === false ? 'equalpower' : 'HRTF', distanceModel: 'inverse',
        refDistance: def.ref || 2, maxDistance: 10000, rolloffFactor: def.rolloff || 1,
        coneInnerAngle: 360, coneOuterAngle: 360, coneOuterGain: 1,
      });
      const p = h.follow ? h.follow() : h.position;
      if (p) { if (!h.position) h.position = { x: p.x, y: p.y, z: p.z }; else { h.position.x = p.x; h.position.y = p.y; h.position.z = p.z; } }
      this._placePanner(panner, h.position, true);
      // initial occlusion state (no sweep on the first frame)
      h.occl = this.hooks.occluded && this.hooks.occluded(h.position, h) ? 1 : 0;
      h.occlT = this.now;
      lp.frequency.value = h.occl ? OCCLUDED_HZ : OPEN_HZ;
      tail.connect(lp); lp.connect(panner); panner.connect(bus.in);
      tail = panner;
    } else if (o.pan) {
      sp = new StereoPannerNode(ac, { pan: clamp(o.pan, -1, 1) });
      gain.connect(sp); sp.connect(o.dest || bus.in);
    } else gain.connect(o.dest || bus.in);
    let send = null;
    const sendAmt = o.send != null ? o.send : (def.send || 0);
    if (sendAmt > 0 && busName !== 'ui' && busName !== 'music') {
      send = new GainNode(ac, { gain: sendAmt * this._distSend(h) });
      (lp || gain).connect(send); send.connect(this.revIn);
    }
    src.start(t, 0);
    h.nodes = { src, gain, lp, panner, sp, send };
    h.started = true;
    h.startTime = t;
    src.onended = () => { h.alive = false; this._release(h); };
    if (h.stopAt) this.stop(h, h.stopFade || 0.05);
  }

  /** Slow motion: pitch and speed of every world voice (music, ui and defs with `steady` keep theirs). 1 = normal. */
  setRate(r, tau = 0.03) {
    if (r === this.rate) return;
    this.rate = r;
    for (const h of this.voices) if (h.alive && h.nodes && this._rated(h)) setParam(h.nodes.src.playbackRate, (h.opts.pitch || 1) * r, this.now, tau);
  }
  _rated(h) { const b = h.opts.bus || h.def.bus || 'sfx'; return !h.def.steady && b !== 'music' && b !== 'ui'; }

  _distSend(h) {
    if (!h.position || !this.listenerPos) return 1;
    const d = Math.hypot(h.position.x - this.listenerPos.x, h.position.y - this.listenerPos.y, h.position.z - this.listenerPos.z);
    return 1 / (1 + d / 25);
  }

  _placePanner(pn, p, immediate) {
    const now = this.now;
    if (pn.positionX) {
      if (immediate) { pn.positionX.value = p.x; pn.positionY.value = p.y; pn.positionZ.value = p.z; }
      else { pn.positionX.setTargetAtTime(p.x, now, 0.02); pn.positionY.setTargetAtTime(p.y, now, 0.02); pn.positionZ.setTargetAtTime(p.z, now, 0.02); }
    } else if (pn.setPosition) pn.setPosition(p.x, p.y, p.z);
  }

  stop(h, fade = 0.05) {
    if (!h || !h.alive) return;
    if (!h.started) { h.stopAt = this.now; h.stopFade = fade; if (!h.nodes) { h.alive = false; } return; }
    const now = this.now, g = h.nodes.gain.gain;
    holdParam(g, now);
    g.setTargetAtTime(0, now, Math.max(0.005, fade / 4));
    try { h.nodes.src.stop(now + fade + 0.05); } catch (e) { /* already stopped */ }
    h.alive = false;
  }

  _release(h) {
    const n = h.nodes; if (!n) return;
    for (const k of ['src', 'gain', 'lp', 'panner', 'sp', 'send']) if (n[k]) { try { n[k].disconnect(); } catch (e) { /* ignore */ } }
    h.nodes = null;
  }

  _enforceLimits(h) {
    const def = h.def;
    const poly = def.poly || 8;
    const same = this.voices.filter((x) => x.alive && x.name === h.name);
    for (let i = 0; i < same.length - poly; i++) this.stop(same[i], 0.03);
    const live = this.voices.filter((x) => x.alive && !x.loop && x.def.bus !== 'music');
    if (live.length > MAX_VOICES) {
      live.sort((a, b) => a.prio - b.prio || a.t0 - b.t0);
      for (let i = 0; i < live.length - MAX_VOICES; i++) if (live[i] !== h) this.stop(live[i], 0.03);
    }
  }

  // ------------------------------------------------------------- per frame
  /**
   * listener: { position, forward, up } (plain xyz objects).
   */
  update(listener) {
    const ac = this.ac, now = ac.currentTime, L = ac.listener;
    this.listenerPos = listener.position;
    const p = listener.position, f = listener.forward, u = listener.up;
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
      L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z;
      L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z;
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
    }
    // voices: follow + occlusion (round-robin, at most 6 ray tests per frame)
    let rays = 0;
    const vs = this.voices;
    for (let i = vs.length - 1; i >= 0; i--) {
      const h = vs[i];
      if (!h.alive && !h.nodes) { vs.splice(i, 1); continue; }
      if (!h.nodes || !h.nodes.panner) continue;
      if (h.follow) { const q = h.follow(); if (q) { h.position.x = q.x; h.position.y = q.y; h.position.z = q.z; } }
      this._placePanner(h.nodes.panner, h.position, false);
    }
    const n = vs.length;
    for (let k = 0; k < n && rays < 6; k++) {
      const h = vs[(this._occlusionCursor + k) % n];
      if (!h || !h.alive || !h.nodes || !h.nodes.lp) continue;
      if (now - h.occlT < 0.12) continue;
      h.occlT = now; rays++;
      const occ = this.hooks.occluded && this.hooks.occluded(h.position, h) ? 1 : 0;
      if (occ !== h.occl) {
        h.occl = occ;
        h.nodes.lp.frequency.setTargetAtTime(occ ? OCCLUDED_HZ : OPEN_HZ, now, 0.06);
        const lvl = dB(h.def.vol || 0) * (h.opts.volume != null ? h.opts.volume : 1) * (occ ? dB(-5) : 1);
        h.nodes.gain.gain.setTargetAtTime(lvl, now, 0.06);
      }
    }
    this._occlusionCursor = (this._occlusionCursor + 6) % Math.max(1, n);
    this._updateFilters(now);
  }

  _updateFilters(now) {
    // world muffling: low health (sustained) and concussion (transient)
    const conc = now < this.concussUntil ? clamp((this.concussUntil - now) / this.concussLen, 0, 1) : 0;
    const lh = this.lowHealth;
    const fLow = 20000 * Math.pow(2200 / 20000, lh);
    const fConc = 20000 * Math.pow(500 / 20000, Math.pow(conc, 0.6) * this.concussAmt);
    const target = Math.min(fLow, fConc);
    if (Math.abs(target - (this._sfxF || 20000)) > 30) {
      this._sfxF = target;
      this.bus.sfx.filter.frequency.setTargetAtTime(target, now, 0.08);
    }
  }

  // ------------------------------------------------------------- mix controls
  /** Duck music + ambience by `depthDb` for `hold` s, release time constant `rel`. */
  duck(depthDb, hold = 0.08, rel = 0.35) {
    const now = this.now, target = dB(-depthDb);
    if (now < this.duckUntil && target >= this.duckDepth) { this.duckUntil = Math.max(this.duckUntil, now + hold); return; }
    this.duckDepth = target; this.duckUntil = now + hold;
    for (const b of [this.bus.music, this.bus.ambience]) {
      const g = b.duck.gain;
      holdParam(g, now);
      g.setTargetAtTime(target, now, 0.012);
      g.setTargetAtTime(1, now + hold, rel);
    }
    this._duckReset = now + hold + rel * 4;
  }
  /** Concussion: world muffled for `seconds`, amount 0..1. */
  concuss(amount, seconds) {
    const now = this.now;
    this.concussAmt = clamp(amount, 0, 1);
    this.concussLen = seconds;
    this.concussUntil = now + seconds;
    this._sfxF = 0; // force refresh
  }
  setLowHealth(x) { this.lowHealth = clamp(x, 0, 1); }
  setPaused(p) {
    if (this.paused === p) return;
    this.paused = p;
    const now = this.now;
    this.pauseLP.frequency.setTargetAtTime(p ? 700 : OPEN_HZ, now, 0.08);
    this.bus.sfx.gain.gain.setTargetAtTime(BUS_LEVELS.sfx * (p ? dB(-10) : 1), now, 0.08);
  }
  setBusLevel(name, linear) {
    const b = this.bus[name]; if (!b) return;
    b.gain.gain.setTargetAtTime(BUS_LEVELS[name] * linear, this.now, 0.05);
  }

  /** Crossfade the zone reverb to `type` over `fade` seconds. */
  setReverb(type, fade = 1.2) {
    if (this.reverb && this.reverb.type === type) return;
    const ac = this.ac, now = ac.currentTime;
    const conv = new ConvolverNode(ac, { buffer: irBufferFor(type, this.sr), disableNormalization: true });
    const gain = new GainNode(ac, { gain: fade > 0 ? 0 : 1 });
    this.revLP.connect(conv); conv.connect(gain); gain.connect(this.revOut);
    if (fade > 0) gain.gain.setTargetAtTime(1, now, fade / 3);
    const old = this.reverb;
    if (old) {
      old.gain.gain.setTargetAtTime(0, now, Math.max(0.01, fade / 3));
      if (!this.offline) setTimeout(() => { try { this.revLP.disconnect(old.conv); old.conv.disconnect(); old.gain.disconnect(); } catch (e) { /* ignore */ } }, (fade * 2 + 0.5) * 1000);
    }
    this.reverb = { type, conv, gain };
  }

  activeVoices() { return this.voices.filter((h) => h.alive).length; }
  close() { try { this.ac.close(); } catch (e) { /* ignore */ } }
}
