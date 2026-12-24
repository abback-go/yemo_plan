// Recording of everything the sound system would have done (owner: duel/sound, hook in audio).
//
// A deterministic run (capture / playtest) has no AudioContext. While a Tape is running, the
// Director hands it out in place of the engine: it takes the same calls (play, duck, setRate …),
// makes no sound and writes them down with their time. src/duel/sound/mixdown.js plays a tape into
// a file with the real engine; playtests read it to check cues.
//
//   tape = ctx.audio.director.startTape();  …run…  ctx.audio.director.stopTape();  tape.toJSON()
//
// Times are seconds of REAL time since the start (ticks / 120): slow motion stretches what happens,
// never this axis. Entry of `events`:
//   { t, tick, name, variation, volume, pitch, pan, send, bus, loop, fadeIn, position: {x,y,z}|null,
//     track: [[t,x,y,z]], env: [[t,volume,tau]], bend: [[t,pitch,tau]], occl: [[t,0|1]], stop: {t,fade}|null }
// `mix`: [t, op, ...args] with op duck | concuss | lowHealth | reverb | rate | mood | intensity | cue.
// `view`: [t, position xyz, forward xyz, up xyz] of the listener, one per rendered frame.

const HZ = 120;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const xyz = (p) => (p ? { x: p.x, y: p.y, z: p.z } : null);

export class Tape {
  constructor(director) {
    this.director = director;
    this.time = director.ctx.time;
    this.t0 = this.time.tick;
    this.events = []; this.mix = []; this.view = [];
    this.rate = 1; this.concussUntil = 0;
    this._live = [];
    this._last = {};
    const tape = this;
    this.music = {
      cue(name) { tape.op('cue', name); return null; },
      setMood(m) { tape.change('mood', m); },
      setIntensity(x) { const v = Math.round(x * 50) / 50; tape.change('intensity', v); },
    };
  }
  get now() { return (this.time.tick - this.t0) / HZ; }

  // ---- what the engine offers to the game side
  play(name, o = {}) {
    const d = this.director, def = d.sounds[name];
    if (!def) return null;
    const ev = {
      t: r4(this.now), tick: this.time.tick, name, variation: o.variation != null ? o.variation : d.pickVariation(name, def),
      volume: o.volume != null ? o.volume : 1, pitch: o.pitch || 1, pan: o.pan || 0, send: o.send != null ? o.send : null, bus: o.bus || null,
      loop: !!(o.loop || def.loop), fadeIn: o.fadeIn || 0, position: xyz(o.position || (o.follow && o.follow())), track: [], env: [], bend: [], occl: [], stop: null,
    };
    this.events.push(ev);
    const tape = this, span = ev.loop ? Infinity : def.dur / (ev.pitch * 0.4);
    const h = {
      name, alive: true, started: true, position: xyz(ev.position), follow: o.follow || null, ev, end: this.now + span, occlT: -1,
      stop(fade = 0.05) { if (!h.alive) return; h.alive = false; ev.stop = { t: r4(tape.now), fade }; },
      setVolume(x, tau = 0.05) { if (h.alive) ev.env.push([r4(tape.now), r4(x), tau]); },
      setPitch(x, tau = 0.03) { if (h.alive) ev.bend.push([r4(tape.now), r4(x), tau]); },
      setPosition(p) { if (h.alive) ev.track.push([r4(tape.now), r4(p.x), r4(p.y), r4(p.z)]); },
    };
    if (ev.position) { this._hear(h); this._live.push(h); }
    return h;
  }
  op(name, ...a) { this.mix.push([r4(this.now), name, ...a]); }
  change(name, v) { if (this._last[name] !== v) { this._last[name] = v; this.op(name, v); } }
  duck(db, hold, rel) { this.op('duck', db, hold, rel); }
  concuss(amount, seconds) { this.op('concuss', amount, seconds); }
  setLowHealth(x) { this.change('lowHealth', Math.round(x * 100) / 100); }
  setReverb(type, fade) { this._last.reverb !== type && (this._last.reverb = type, this.op('reverb', type, fade)); }
  setRate(r, tau) { if (r !== this.rate) { this.rate = r; this.op('rate', r4(r), tau); } }

  _hear(h) {
    const occluded = this.director.occluded;
    h.occlT = this.now;
    const o = occluded && h.position && occluded(h.position) ? 1 : 0, L = h.ev.occl;
    if (!L.length ? o : L[L.length - 1][1] !== o) L.push([r4(this.now), o]);
  }
  /** Once per rendered frame, after the camera is final. */
  frame(l) {
    const p = l.position, f = l.forward, u = l.up;
    this.view.push([this.now, p.x, p.y, p.z, f.x, f.y, f.z, u.x, u.y, u.z].map(r4));
    const now = this.now;
    this._live = this._live.filter((h) => h.alive && h.end > now);
    for (const h of this._live) {
      if (h.follow) { const q = h.follow(); if (q) { h.setPosition(q); h.position.x = q.x; h.position.y = q.y; h.position.z = q.z; } }
      if (now - h.occlT >= 0.12) this._hear(h);
    }
  }
  toJSON() { return { seconds: r4(this.now), events: this.events, mix: this.mix, view: this.view }; }
}
