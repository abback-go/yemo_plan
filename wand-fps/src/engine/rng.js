// Seeded, stream-separated RNG. Every subsystem takes its own stream via
// ctx.rng('name') so adding random calls in one subsystem never shifts the
// sequence seen by another (keeps captures stable across unrelated edits).

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rng object with helpers. */
export class Rng {
  constructor(seed) { this.next = mulberry32(seed); }
  float(min = 0, max = 1) { return min + (max - min) * this.next(); }
  int(min, maxInclusive) { return min + Math.floor(this.next() * (maxInclusive - min + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  /** Approximately normal(0,1). */
  gauss() { let u = 0; for (let i = 0; i < 4; i++) u += this.next(); return (u - 2) * 1.7320508; }
}

export function createRngFactory(seed) {
  const cache = new Map();
  /** ctx.rng(stream) -> Rng. Same stream name returns the same Rng instance. */
  return function rng(stream = 'default') {
    let r = cache.get(stream);
    if (!r) { r = new Rng((seed ^ hashString(stream)) >>> 0 || 1); cache.set(stream, r); }
    return r;
  };
}

/** Fresh Rng for deterministic procedural generation (textures, meshes). */
export function rngFor(key, seed = 1) { return new Rng((seed ^ hashString(String(key))) >>> 0 || 1); }
