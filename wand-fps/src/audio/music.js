// Adaptive music scheduler (owner: audio). Runtime only (needs the engine).
//
// The score is built from baked stems on a fixed grid (90 BPM, 4/4):
//   mus_bed     variation = chord (Dm, B♭, Gm, A) — 4-bar choir + low strings phrase with release tail
//   mus_combat  variation = chord — 2-bar percussion + string ostinato, played twice per phrase
//   mus_stinger / mus_complete / mus_fail — one-shots over a music duck
// Stems are scheduled ~1 s ahead on the AudioContext clock into per-layer
// gains, so layers can be crossfaded by mood/intensity without breaking sync.

export const BPM = 90;
export const BAR = 4 * 60 / BPM;                 // 2.6667 s
export const PHRASE = 4 * BAR;                   // 10.667 s
export const CHORDS = ['Dm', 'B♭', 'Gm', 'A'];
const ORDER = [0, 1, 2, 3, 0, 1, 2, 3, 0, 2, 1, 3];   // slight variation on every third cycle

const MOODS = {
  explore: { bed: 1, combatFloor: 0, combatCap: 1 },
  combat: { bed: 0.85, combatFloor: 1, combatCap: 1 },
  ritual: { bed: 1, combatFloor: 0.45, combatCap: 1 },
  alarm: { bed: 0.8, combatFloor: 0.8, combatCap: 1 },
  victory: { bed: 0, combatFloor: 0, combatCap: 0 },
  death: { bed: 0, combatFloor: 0, combatCap: 0 },
  silent: { bed: 0, combatFloor: 0, combatCap: 0 },
};
export const MOOD_ALIASES = { night: 'explore', infiltrate: 'explore', stealth: 'explore', defend: 'ritual', escape: 'alarm', fail: 'death', complete: 'victory' };
export function normMood(m) { const k = MOOD_ALIASES[m] || m; return MOODS[k] ? k : 'explore'; }

export class Music {
  constructor(engine) {
    this.e = engine;
    const ac = engine.ac;
    this.layers = {
      bed: new GainNode(ac, { gain: 0 }),
      combat: new GainNode(ac, { gain: 0 }),
    };
    for (const g of Object.values(this.layers)) g.connect(engine.bus.music.in);
    this.mood = 'explore';
    this.intensity = 0;
    this.nextT = 0;
    this.step = 0;
    this.started = false;
    this._applied = { bed: -1, combat: -1 };
  }

  setMood(m) { this.mood = normMood(m); }
  setIntensity(x) { this.intensity = Math.max(0, Math.min(1, x)); }

  levels() {
    const M = MOODS[this.mood];
    const combat = Math.min(M.combatCap, Math.max(M.combatFloor, this.intensity));
    return { bed: M.bed * (1 - 0.25 * combat), combat };
  }

  update() {
    const e = this.e, now = e.now;
    if (!e.running) return;
    // keep stems baking in priority order
    if (!this._prebaked) { this._prebaked = true; e.prebake(['mus_bed'], 3); e.prebake(['mus_combat'], 2); e.prebake(['mus_stinger', 'mus_complete', 'mus_fail'], 1); }
    const L = this.levels();
    const ducked = this._restoreAt && now < this._restoreAt;
    for (const k of ['bed', 'combat']) {
      if (ducked) break;
      if (Math.abs(L[k] - this._applied[k]) > 0.01) {
        this._applied[k] = L[k];
        const tau = k === 'combat' ? (L[k] > 0.5 ? 0.6 : 1.6) : 1.2;
        this.layers[k].gain.setTargetAtTime(L[k], now, tau);
      }
    }
    if (!this.started) {
      if (!e.has('mus_bed', 0)) return;      // wait for the first stem
      this.started = true;
      this.nextT = now + 0.15;
    }
    if (this.nextT < now - 0.5) this.nextT = now + 0.1;   // resumed after a long stall
    while (this.nextT - now < 1.2) this._schedule(this.nextT);
  }

  _schedule(t) {
    const e = this.e;
    const chord = ORDER[this.step % ORDER.length];
    this.step++;
    const L = this.levels();
    if (L.bed > 0.001 && e.has('mus_bed', chord)) e.play('mus_bed', { variation: chord, at: t, dest: this.layers.bed, maxLate: 0 });
    if (L.combat > 0.001 && e.has('mus_combat', chord)) {
      e.play('mus_combat', { variation: chord, at: t, dest: this.layers.combat, maxLate: 0 });
      e.play('mus_combat', { variation: chord, at: t + PHRASE / 2, dest: this.layers.combat, maxLate: 0 });
    }
    this.nextT = t + PHRASE;
  }

  /** One-shot cue over a short music duck (stinger, complete, fail). */
  cue(name) {
    const e = this.e;
    const now = e.now;
    for (const g of Object.values(this.layers)) {
      const p = g.gain;
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(now); else { const v = p.value; p.cancelScheduledValues(now); p.setValueAtTime(v, now); }
      p.setTargetAtTime(p.value * 0.35, now, 0.05);
    }
    this._applied = { bed: -1, combat: -1 };   // let update() restore the mood levels
    this._restoreAt = now + 2.5;
    return e.play(name, { bus: 'music', maxLate: 0.4 });
  }
}
