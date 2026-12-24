// OWNER: duel/ui. What the player may set, how it is kept between visits and where it goes.
//
//   opts.get(key) / opts.set(key, value)   clamps, applies at once, saves     opts.reset()
//   opts.values                            the numbers as shown in the menu
//   opts.tick()                            every frame: the sound engine appears late and forgets on pause
//
// Storage may be missing or refuse (file://, private windows): everything still works, nothing is kept.
// Deterministic modes neither read nor write it (captures must not depend on the machine).
// The picture quality is kept by its owner (duel.arena.quality); this list only shows and sets it.

export const KEY = 'wandfps.duel.options';

/** key: [least, most, step, default, how the number is written] */
export const RANGE = {
  shake: [0, 100, 5, 100, (v) => `${v}%`],
  flash: [0, 100, 5, 100, (v) => `${v}%`],
  sensitivity: [0.2, 3, 0.05, 1, (v) => v.toFixed(2)],
  aimSensitivity: [0.2, 2, 0.05, 1, (v) => v.toFixed(2)],
  master: [0, 100, 5, 100, (v) => `${v}%`],
  sfx: [0, 100, 5, 100, (v) => `${v}%`],
  music: [0, 100, 5, 100, (v) => `${v}%`],
  fov: [60, 95, 1, 72, (v) => `${v}도`],
};
/** Loudness is heard on a curve: half way down the slider should sound half as loud. */
const gain = (v) => (v / 100) ** 2;
const PAUSED = 10 ** (-10 / 20);               // the engine holds effects 10 dB down while the game is paused

export function createOptions(ctx, duel) {
  const I = ctx.input, baseSensitivity = I.sensitivity;
  const keep = ctx.mode === 'play';
  const values = Object.fromEntries(Object.entries(RANGE).map(([k, r]) => [k, r[3]]));
  let store = null, engine = null, dirty = 0;

  const clean = (k, v) => {
    const [lo, hi, step] = RANGE[k], n = Number(v);
    if (!Number.isFinite(n)) return RANGE[k][3];
    return Math.min(hi, Math.max(lo, +(Math.round(n / step) * step).toFixed(3)));
  };
  function volumes() {
    const A = ctx.audio;
    if (!A || !A.setVolume) return;
    A.setVolume('master', gain(values.master));
    A.setVolume('sfx', gain(values.sfx) * (ctx.game && ctx.game.paused ? PAUSED : 1));
    A.setVolume('ambience', gain(values.sfx));
    A.setVolume('ui', gain(values.sfx));
    A.setVolume('music', gain(values.music));
  }
  const APPLY = {
    shake: (v) => duel.setOpts({ shake: v / 100 }),
    flash: (v) => duel.setOpts({ flash: v / 100 }),
    sensitivity: (v) => { I.sensitivity = baseSensitivity * v; },
    aimSensitivity: (v) => duel.setOpts({ aimSensitivity: v }),
    fov: (v) => { ctx.player.baseFov = v; },
    master: volumes, sfx: volumes, music: volumes,
  };

  function save() {
    if (!store) return false;
    try { store.setItem(KEY, JSON.stringify(values)); return true; } catch { return false; }
  }
  function load() {
    if (!store) return false;
    try {
      const o = JSON.parse(store.getItem(KEY));
      if (!o || typeof o !== 'object') return false;
      for (const k in RANGE) if (k in o) values[k] = clean(k, o[k]);
      return true;
    } catch { return false; }
  }
  const apply = () => { for (const k in RANGE) APPLY[k](values[k]); };

  const api = {
    values,
    get: (k) => values[k],
    set(k, v) {
      const n = clean(k, v);
      if (n === values[k]) return n;
      values[k] = n; APPLY[k](n); save();
      return n;
    },
    step: (k, n) => api.set(k, values[k] + n * RANGE[k][2]),
    text: (k) => RANGE[k][4](values[k]),
    /** 0..1 along the slider. */
    at: (k) => (values[k] - RANGE[k][0]) / (RANGE[k][1] - RANGE[k][0]),
    setAt: (k, u) => api.set(k, RANGE[k][0] + (RANGE[k][1] - RANGE[k][0]) * Math.min(1, Math.max(0, u))),
    get untouched() { return Object.keys(RANGE).every((k) => values[k] === RANGE[k][3]); },
    reset() { for (const k in RANGE) values[k] = RANGE[k][3]; apply(); save(); },
    /** Use another storage (playtests); returns what it already held. */
    use(s) { store = s; const had = load(); apply(); return had; },
    apply,
    tick() {
      const d = ctx.audio && ctx.audio.director, e = d && d.getEngine ? d.getEngine() : null;
      if (e !== engine) { engine = e; dirty = 1; }
      if (dirty > 0 && --dirty === 0) volumes();
    },
  };
  // pausing makes the engine write its own effects level: ours goes on top one frame later
  ctx.events.on(ctx.EV.GAME_PAUSE, () => { dirty = 2; });
  ctx.events.on(ctx.EV.GAME_RESUME, () => { dirty = 2; });
  if (keep) { try { store = window.localStorage; } catch { store = null; } load(); }
  return api;
}
