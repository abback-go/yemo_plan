// OWNER: duel/sound. The hand on the faders. Every voice of the duel is started here, so that all of them can be
// pressed down for a moment around the one that matters. engine.duck() does the same for music and ambience only.
//
//   cue(name, { …ctx.audio.play options, keep })   keep: stays at its own level whatever the others do
//   hush(dB, hold, rel, all)  everything that is not kept goes down at once, stays for `hold` s, comes back with time constant `rel`;
//                           with `all` also what was kept until now (the ring of a clean parry gives way to the blow that ends it)
//   press(dB, tau)          a lasting level under which the others stay until the next press (a charge that fills)
//
// A voice that starts while the others are down starts low and comes up with them.
import { DUEL_SOUNDS } from './sounds.js';

const HZ = 120, lin = (dB) => Math.pow(10, -dB / 20);

export function createDesk(ctx) {
  let voices = [], down = 1, until = -1, back = 0.2, held = 1;
  const now = () => ctx.time.tick;
  const gain = () => Math.min(held, now() < until ? down : 1);
  let at = 1;                                                 // gain the voices were last told
  function tell(tau) {
    const g = gain(), t = now();
    voices = voices.filter((v) => v.h.alive !== false && t < v.end);
    if (g === at) return;
    at = g;
    for (const v of voices) if (!v.keep) v.h.setVolume(v.volume * g, tau);
  }
  return {
    get gain() { return at; },
    cue(name, o = {}) {
      if (!ctx.audio) return null;
      const { keep = false, ...opts } = o, volume = opts.volume === undefined ? 1 : opts.volume, g = keep ? 1 : at;
      const h = ctx.audio.play(name, g === 1 ? opts : { ...opts, volume: volume * g });
      if (!h) return null;
      const d = DUEL_SOUNDS[name], long = !d || d.loop || opts.loop ? Infinity : d.dur / ((opts.pitch || 1) * 0.5);
      const v = { h, volume, keep, end: now() + Math.ceil(long * HZ) };
      voices.push(v);
      return {
        name,
        get alive() { return h.alive; },
        stop(fade) { h.stop(fade); },
        setPitch(x, tau) { if (h.setPitch) h.setPitch(x, tau); },
        setPosition(p) { if (h.setPosition) h.setPosition(p); },
        setVolume(x, tau) { v.volume = x; h.setVolume(x * (v.keep ? 1 : at), tau); },
      };
    },
    hush(dB, hold, rel = 0.2, all = false) {
      if (all) for (const v of voices) if (v.keep) { v.keep = false; if (at !== 1) v.h.setVolume(v.volume * at, 0.007); }
      const g = lin(dB), t = now() + Math.round(hold * HZ);
      if (now() < until && g > down) { until = Math.max(until, t); return; }      // a deeper one is running
      down = g; until = t; back = rel; tell(0.007);
    },
    press(dB, tau = 0.15) { held = lin(dB); tell(tau); },
    /** Once per tick. */
    update() { if (until >= 0 && now() >= until) { until = -1; tell(back); } },
    clear() { voices = []; down = held = at = 1; until = -1; },
  };
}
